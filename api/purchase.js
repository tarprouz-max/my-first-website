// POST /api/purchase — /sotuv sahifasidan summa keladi.
// Meta CAPI ga "Purchase" (value + UZS) yuboradi va Telegramdagi lead xabarini yangilaydi.
import { env, verifyToken, userData, sendMetaEvent, tg, fmtSum, readJson, send } from "../lib/core.js";

export default async function handler(req, res, deps = {}) {
  if (req.method !== "POST") return send(res, 405, { ok: false });
  const b = await readJson(req);
  const data = verifyToken(b.t, env("APP_SECRET"));
  if (!data) return send(res, 403, { ok: false, error: "Havola noto‘g‘ri yoki eskirgan" });

  const value = Number(String(b.value ?? "").replace(/[^\d.]/g, ""));
  if (!Number.isFinite(value) || value < 1000 || value > 10_000_000_000)
    return send(res, 400, { ok: false, error: "Summani to‘g‘ri kiriting (kamida 1 000 so‘m)" });

  const meta = await sendMetaEvent({
    event_name: "Purchase",
    // Bir lead uchun bitta xarid: qayta bosilsa Meta dublikatni o‘zi tashlab yuboradi
    event_id: `purchase-${data.l}`,
    action_source: "system_generated",
    user_data: userData(data.h, { fbp: data.fbp, fbc: data.fbc }),
    custom_data: { currency: "UZS", value, lead_id: data.l, content_name: "Target xizmati" },
  }, deps);
  if (!meta.ok) return send(res, 502, { ok: false, error: "Meta xatosi: " + meta.error });

  const chat = env("TELEGRAM_CHAT_ID");
  if (data.m) {
    await tg("editMessageReplyMarkup", {
      chat_id: chat, message_id: data.m,
      reply_markup: { inline_keyboard: [[{ text: `💰 Sotildi: ${fmtSum(value)}`, callback_data: "noop" }]] },
    }, deps);
    await tg("sendMessage", {
      chat_id: chat, reply_to_message_id: data.m, allow_sending_without_reply: true,
      text: `💰 Lead ${data.l} sotib oldi: ${fmtSum(value)}. Meta'ga Purchase yuborildi.`,
    }, deps);
  }
  return send(res, 200, { ok: true, value });
}
