// POST /api/lead — formadan kelgan lead:
// 1) tekshiradi, 2) Meta CAPI ga "Lead" (brauzerdagi Pixel bilan bir xil event_id, dublikat bo‘lmaydi),
// 3) Telegram botga ma'lumot + hesh + tugmalar yuboradi.
import {
  env, validateLead, hashLead, userData, newLeadId, fbcFrom, parseCookies, signToken,
  sendMetaEvent, tg, esc, leadKeyboard, readJson, send, clientIp,
} from "../lib/core.js";

export default async function handler(req, res, deps = {}) {
  if (req.method !== "POST") return send(res, 405, { ok: false });
  const b = await readJson(req);
  if (b.website) return send(res, 200, { ok: true }); // spam-bot uchun yashirin maydon

  const { lead, errors } = validateLead(b);
  if (errors.length) return send(res, 400, { ok: false, errors });

  const leadId = newLeadId();
  const eventId = /^[\w-]{8,64}$/.test(b.eventId || "") ? b.eventId : "lead-" + leadId;
  const cookies = parseCookies(req.headers.cookie || "");
  const fbp = cookies._fbp || (/^fb\.\d\.\d+\.\d+$/.test(b.fbp || "") ? b.fbp : "");
  const fbc = fbcFrom(cookies._fbc || (/^fb\.\d\.\d+\./.test(b.fbc || "") ? b.fbc : ""), b.fbclid);
  const hashes = hashLead(lead, leadId);
  const site = env("SITE_URL");
  const pageUrl = typeof b.pageUrl === "string" && b.pageUrl.startsWith("http") ? b.pageUrl.slice(0, 500) : site + "/";

  const meta = await sendMetaEvent({
    event_name: "Lead",
    event_id: eventId,
    action_source: "website",
    event_source_url: pageUrl,
    user_data: userData(hashes, {
      client_ip_address: clientIp(req),
      client_user_agent: String(req.headers["user-agent"] || "").slice(0, 400),
      fbp, fbc,
    }),
    custom_data: { lead_id: leadId, content_name: "Target xizmati" },
  }, deps);

  // Keyingi bosqichlar (sifat, sotuv) uchun kerakli hamma narsa imzolangan tokenda saqlanadi:
  // baza kerak emas, token Telegram tugmasidagi havolada yuradi.
  const tokenBase = { l: leadId, h: hashes, fbp, fbc, t: Math.floor(Date.now() / 1000) };
  const text =
    `🆕 <b>Yangi lead</b> · <code>${leadId}</code>\n\n` +
    `👤 ${esc(lead.firstName)} ${esc(lead.lastName)}\n` +
    `📞 <a href="tel:+${lead.phone}">+${lead.phone}</a>\n` +
    `📍 ${esc(lead.address)}\n` +
    (b.utm ? `🔗 ${esc(String(b.utm).slice(0, 120))}\n` : "") +
    `Meta: ${meta.ok ? "✅ Lead yuborildi" : "⚠️ " + esc(meta.error)}\n\n` +
    `<b>Hesh (SHA-256), Meta'ga shu ko‘rinishda boradi:</b>\n` +
    Object.entries(hashes).map(([k, v]) => `${k}: <code>${v}</code>`).join("\n");

  const chat = env("TELEGRAM_CHAT_ID");
  const sent = await tg("sendMessage", { chat_id: chat, text, parse_mode: "HTML", disable_web_page_preview: true }, deps);
  let telegram = !!sent.ok;
  if (sent.ok) {
    // Xabar ID sini bilgach, tugmalarni qo‘shamiz (sotuv havolasi xabarni ham biladi)
    const token = signToken({ ...tokenBase, m: sent.result.message_id }, env("APP_SECRET"));
    const r = await tg("editMessageReplyMarkup", {
      chat_id: chat, message_id: sent.result.message_id,
      reply_markup: leadKeyboard(`${site}/sotuv?t=${token}`),
    }, deps);
    telegram = !!r.ok;
  }

  if (!meta.ok && !telegram) return send(res, 502, { ok: false, error: "Yuborib bo‘lmadi" });
  return send(res, 200, { ok: true, leadId, meta: meta.ok, telegram });
}
