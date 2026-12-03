// POST /api/telegram — Telegram bot webhooki.
// "Sifatli" / "Sifatsiz" tugmasi bosilganda Meta CAPI ga QualifiedLead yoki DisqualifiedLead yuboradi.
// Lead ma'lumotlari xabardagi "Sotib oldi" tugmasining imzolangan havolasidan olinadi.
import { env, verifyToken, userData, sendMetaEvent, tg, readJson, send } from "../lib/core.js";

export function tokenFromMarkup(markup) {
  for (const row of markup?.inline_keyboard || [])
    for (const btn of row)
      if (btn.url && btn.url.includes("/sotuv?t=")) return { token: new URL(btn.url).searchParams.get("t"), url: btn.url };
  return null;
}

export default async function handler(req, res, deps = {}) {
  if (req.method !== "POST") return send(res, 405, { ok: false });
  const secret = env("APP_SECRET");
  if (!secret || req.headers["x-telegram-bot-api-secret-token"] !== secret.slice(0, 64).replace(/[^\w-]/g, ""))
    return send(res, 401, { ok: false });

  const upd = await readJson(req);
  const cq = upd.callback_query;
  if (!cq) return send(res, 200, { ok: true });

  const answer = (text) => tg("answerCallbackQuery", { callback_query_id: cq.id, text, show_alert: false }, deps);
  const msg = cq.message;
  if (!msg || String(msg.chat?.id) !== env("TELEGRAM_CHAT_ID")) { await answer("Ruxsat yo‘q"); return send(res, 200, { ok: true }); }
  if (cq.data === "noop") { await answer("Allaqachon belgilangan"); return send(res, 200, { ok: true }); }

  const m = /^q:([01])$/.exec(cq.data || "");
  const found = tokenFromMarkup(msg.reply_markup);
  const data = found && verifyToken(found.token, secret);
  if (!m || !data) { await answer("Lead ma'lumoti topilmadi"); return send(res, 200, { ok: true }); }

  const good = m[1] === "1";
  const name = good ? "QualifiedLead" : "DisqualifiedLead";
  const meta = await sendMetaEvent({
    event_name: name,
    event_id: `${name}-${data.l}`,
    action_source: "system_generated",
    user_data: userData(data.h, { fbp: data.fbp, fbc: data.fbc }),
    custom_data: { lead_id: data.l, lead_status: good ? "sifatli" : "sifatsiz" },
  }, deps);

  if (meta.ok) {
    await tg("editMessageReplyMarkup", {
      chat_id: msg.chat.id, message_id: msg.message_id,
      reply_markup: { inline_keyboard: [
        [{ text: good ? "✅ Sifatli deb belgilandi" : "❌ Sifatsiz deb belgilandi", callback_data: "noop" }],
        ...(good ? [[{ text: "💰 Sotib oldi: summani kiritish", url: found.url }]] : []),
      ] },
    }, deps);
    await answer(`Meta'ga yuborildi: ${name}`);
  } else {
    await answer("Meta xatosi: " + meta.error);
  }
  return send(res, 200, { ok: true, meta: meta.ok });
}
