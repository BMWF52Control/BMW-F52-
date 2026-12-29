import express from "express";

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.get("/health", (_req, res) => {
  res.json({ ok: true, service: "bmw-f52-control" });
});

app.listen(PORT, () => {
  console.log(`BMW F52 Control service listening on ${PORT}`);
});
