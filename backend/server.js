import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { createHash, createHmac, randomInt, timingSafeEqual } from "node:crypto";

const app = express();
const PORT = Number(process.env.PORT || 3000);
const SMSRU_API_ID = process.env.SMSRU_API_ID;
const JWT_SECRET = process.env.JWT_SECRET;
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || "https://bmwf52control.github.io";

if (JWT_SECRET && JWT_SECRET.length < 32) {
  console.error("JWT_SECRET must be at least 32 characters when configured.");
  process.exit(1);
}

app.set("trust proxy", 1);
app.use(helmet());
app.use(cors({
  origin(origin, callback) {
    if (!origin || origin === ALLOWED_ORIGIN) return callback(null, true);
    return callback(new Error("Origin not allowed"));
  },
  methods: ["GET", "POST"],
  allowedHeaders: ["Content-Type", "Authorization"]
}));
app.use(express.json({ limit: "10kb" }));

const otpStore = new Map();
const phoneCooldown = new Map();
const CODE_TTL_MS = 5 * 60 * 1000;
const RESEND_DELAY_MS = 60 * 1000;
const MAX_ATTEMPTS = 5;

const sendLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Слишком много запросов. Попробуйте позже." }
});
const verifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 15,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Слишком много попыток. Попробуйте позже." }
});

function normalizePhone(value) {
  const digits = String(value || "").replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("8")) return "7" + digits.slice(1);
  if (digits.length === 11 && digits.startsWith("7")) return digits;
  if (digits.length === 10) return "7" + digits;
  return null;
}

function signToken(payload) {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const unsigned = header + "." + body;
  const signature = createHmac("sha256", JWT_SECRET).update(unsigned).digest("base64url");
  return unsigned + "." + signature;
}

app.get("/health", (_req, res) => res.json({ ok: true, service: "bmw-f52-control-auth" }));

app.post("/api/auth/send-code", sendLimiter, async (req, res) => {
  if (!SMSRU_API_ID) {
    return res.status(503).json({ error: "Временный режим: отправка SMS пока не настроена." });
  }

  const phone = normalizePhone(req.body?.phone);
  if (!phone) return res.status(400).json({ error: "Введите корректный российский номер телефона." });

  const now = Date.now();
  const lastSent = phoneCooldown.get(phone) || 0;
  if (now - lastSent < RESEND_DELAY_MS) {
    return res.status(429).json({ error: "Повторная отправка доступна через минуту." });
  }

  const code = String(randomInt(100000, 1000000));
  const message = `BMW F52 Control. Код входа: ${code}. Действует 5 минут. Никому его не сообщайте.`;
  const form = new URLSearchParams({
    api_id: SMSRU_API_ID,
    to: phone,
    msg: message,
    json: "1"
  });

  try {
    const response = await fetch("https://sms.ru/sms/send", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form,
      signal: AbortSignal.timeout(15000)
    });
    if (!response.ok) throw new Error("SMS provider HTTP error");
    const result = await response.json();
    const delivery = result?.sms?.[phone];

    if (result?.status !== "OK" || delivery?.status !== "OK" || delivery?.status_code !== 100) {
      console.error("SMS.RU rejected request:", result?.status_code, delivery?.status_code);
      return res.status(502).json({ error: "SMS-провайдер не принял сообщение. Проверьте настройки SMS.RU и баланс." });
    }

    otpStore.set(phone, {
      hash: createHash("sha256").update(code).digest("hex"),
      expiresAt: now + CODE_TTL_MS,
      attempts: 0
    });
    phoneCooldown.set(phone, now);
    return res.json({ ok: true, message: "Код отправлен. Он действует 5 минут." });
  } catch (error) {
    console.error("SMS send failed:", error.message);
    return res.status(502).json({ error: "Не удалось связаться с SMS-провайдером. Попробуйте позже." });
  }
});

app.post("/api/auth/verify-code", verifyLimiter, (req, res) => {
  if (!JWT_SECRET) {
    return res.status(503).json({ error: "Авторизация временно отключена до настройки защищённых ключей." });
  }

  const phone = normalizePhone(req.body?.phone);
  const code = String(req.body?.code || "").trim();
  if (!phone || !/^\d{6}$/.test(code)) {
    return res.status(400).json({ error: "Проверьте номер телефона и шестизначный код." });
  }

  const record = otpStore.get(phone);
  if (!record || Date.now() > record.expiresAt) {
    otpStore.delete(phone);
    return res.status(400).json({ error: "Код истёк или не запрашивался. Запросите новый." });
  }

  record.attempts += 1;
  const submittedHash = createHash("sha256").update(code).digest();
  const expectedHash = Buffer.from(record.hash, "hex");
  const valid = timingSafeEqual(submittedHash, expectedHash);

  if (!valid) {
    if (record.attempts >= MAX_ATTEMPTS) otpStore.delete(phone);
    return res.status(400).json({ error: "Неверный код. Проверьте сообщение и попробуйте ещё раз." });
  }

  otpStore.delete(phone);
  const token = signToken({
    sub: phone,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60
  });
  return res.json({ ok: true, token, phone, expiresIn: 30 * 24 * 60 * 60 });
});

app.use((error, _req, res, _next) => {
  if (error.message === "Origin not allowed") return res.status(403).json({ error: "Origin not allowed" });
  console.error("Unhandled server error:", error.message);
  return res.status(500).json({ error: "Внутренняя ошибка сервера." });
});

app.listen(PORT, () => console.log(`BMW F52 Control auth API listening on ${PORT}`));
