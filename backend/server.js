import express from "express";
import { getStarLineStatus, requireStarLineAdapter } from "./starline.js";

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.get("/health", (_req, res) => {
  res.json({ ok: true, service: "bmw-f52-control" });
});

app.get("/api/starline/status", (_req, res) => {
  res.json({ ok: true, ...getStarLineStatus() });
});

app.get("/api/starline/vehicle", (_req, res) => {
  try {
    requireStarLineAdapter();
    // The adapter is intentionally not called until the approved StarLine
    // API specification and authorization flow have been verified.
    res.status(503).json({
      ok: false,
      code: "STARLINE_ADAPTER_PENDING",
      message: "StarLine vehicle data is not connected yet."
    });
  } catch (error) {
    res.status(error.statusCode || 503).json({
      ok: false,
      code: error.code || "STARLINE_UNAVAILABLE",
      message: error.message
    });
  }
});

app.listen(PORT, () => {
  console.log(`BMW F52 Control service listening on ${PORT}`);
});
