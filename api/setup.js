// GET /api/setup?key=APP_SECRET — Telegram webhookni bir marta ulash uchun.
// Saytni joylagandan keyin brauzerda bir marta oching.
import { env, tg, send } from "../lib/core.js";

export default async function handler(req, res, deps = {}) {
  const key = new URL(req.url, "http://x").searchParams.get("key");
  const secret = env("APP_SECRET");
  if (!secret || key !== secret) return send(res, 401, { ok: false });
  const r = await tg("setWebhook", {
    url: `${env("SITE_URL")}/api/telegram`,
    secret_token: secret.slice(0, 64).replace(/[^\w-]/g, ""),
    allowed_updates: ["callback_query"],
  }, deps);
  return send(res, r.ok ? 200 : 502, { ok: !!r.ok, telegram: r.description || r.result });
}
