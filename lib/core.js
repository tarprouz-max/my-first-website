// Umumiy funksiyalar: validatsiya, Meta uchun normalizatsiya va SHA-256 hesh,
// imzolangan token, Meta Conversions API va Telegram Bot API chaqiruvlari.
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const env = (k, d = "") => (process.env[k] ?? d).trim();

// ---------- Validatsiya ----------
export function normPhone(raw) {
  let d = String(raw ?? "").replace(/\D/g, "");
  if (d.length === 9) d = "998" + d;
  return /^998\d{9}$/.test(d) ? d : null;
}

export function validateLead(b = {}) {
  const s = (v, max) => String(v ?? "").trim().replace(/\s+/g, " ").slice(0, max);
  const lead = {
    firstName: s(b.firstName, 60),
    lastName: s(b.lastName, 60),
    phone: normPhone(b.phone),
    address: s(b.address, 160),
  };
  const errors = [];
  if (lead.firstName.length < 2) errors.push("firstName");
  if (lead.lastName.length < 2) errors.push("lastName");
  if (!lead.phone) errors.push("phone");
  if (lead.address.length < 3) errors.push("address");
  return { lead, errors };
}

// ---------- Meta normalizatsiya va hesh ----------
export const sha256 = (v) => createHash("sha256").update(v, "utf8").digest("hex");

// Ism/familiya: kichik harf, tinish belgilarisiz (o‘, g‘ dagi belgi ham olib tashlanadi)
export const normName = (v) =>
  String(v ?? "").toLowerCase().normalize("NFKC").replace(/[\s\p{P}\p{S}]/gu, "");
// Shahar: manzilning vergulgacha bo‘lgan birinchi qismi, bo‘sh joy va belgilarsiz
export const normCity = (addr) => normName(String(addr ?? "").split(",")[0]);

export function hashLead(lead, leadId) {
  const h = {
    fn: sha256(normName(lead.firstName)),
    ln: sha256(normName(lead.lastName)),
    ph: sha256(lead.phone),
    country: sha256("uz"),
    external_id: sha256(leadId),
  };
  const ct = normCity(lead.address);
  if (ct) h.ct = sha256(ct);
  return h;
}

// Meta hesh qiymatlarni massiv ko‘rinishida qabul qiladi
export function userData(h, extra = {}) {
  const u = {};
  for (const [k, v] of Object.entries(h)) if (v) u[k] = [v];
  for (const [k, v] of Object.entries(extra)) if (v) u[k] = v;
  return u;
}

export function newLeadId() {
  const t = Date.now().toString(36).slice(-5);
  return ("L" + t + randomBytes(3).toString("hex")).toUpperCase();
}

// fbc cookie bo‘lmasa, URLdagi fbclid dan yasaymiz (Meta formati)
export function fbcFrom(cookieFbc, fbclid) {
  if (cookieFbc) return cookieFbc;
  if (fbclid && /^[\w-]{10,500}$/.test(fbclid)) return `fb.1.${Date.now()}.${fbclid}`;
  return "";
}

export function parseCookies(header = "") {
  const out = {};
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

// ---------- Imzolangan token (sotuv havolasi uchun) ----------
const b64u = (buf) => Buffer.from(buf).toString("base64url");

export function signToken(payload, secret) {
  const body = b64u(JSON.stringify(payload));
  const sig = createHmac("sha256", secret).update(body).digest("base64url").slice(0, 32);
  return body + "." + sig;
}

export function verifyToken(token, secret) {
  const [body, sig] = String(token ?? "").split(".");
  if (!body || !sig || !secret) return null;
  const good = createHmac("sha256", secret).update(body).digest("base64url").slice(0, 32);
  const a = Buffer.from(sig), b = Buffer.from(good);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try { return JSON.parse(Buffer.from(body, "base64url").toString("utf8")); } catch { return null; }
}

// ---------- Meta Conversions API ----------
export async function sendMetaEvent(event, { fetchImpl = fetch } = {}) {
  const pixel = env("META_PIXEL_ID"), token = env("META_ACCESS_TOKEN");
  if (!pixel || !token) return { ok: false, skipped: true, error: "META_PIXEL_ID yoki META_ACCESS_TOKEN yo‘q" };
  const body = { data: [{ event_time: Math.floor(Date.now() / 1000), ...event }] };
  const test = env("META_TEST_EVENT_CODE");
  if (test) body.test_event_code = test;
  const url = `https://graph.facebook.com/${env("META_API_VERSION", "v24.0")}/${pixel}/events?access_token=${encodeURIComponent(token)}`;
  try {
    const r = await fetchImpl(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    return r.ok ? { ok: true, result: j } : { ok: false, error: j?.error?.message || `HTTP ${r.status}` };
  } catch (e) {
    return { ok: false, error: String(e?.message || e) };
  }
}

// ---------- Telegram ----------
export async function tg(method, params, { fetchImpl = fetch } = {}) {
  const token = env("TELEGRAM_BOT_TOKEN");
  if (!token) return { ok: false, description: "TELEGRAM_BOT_TOKEN yo‘q" };
  try {
    const r = await fetchImpl(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(params),
    });
    return await r.json();
  } catch (e) {
    return { ok: false, description: String(e?.message || e) };
  }
}

export const esc = (v) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export const fmtSum = (n) => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ") + " so‘m";

export function leadKeyboard(saleUrl) {
  return {
    inline_keyboard: [
      [{ text: "✅ Sifatli", callback_data: "q:1" }, { text: "❌ Sifatsiz", callback_data: "q:0" }],
      [{ text: "💰 Sotib oldi: summani kiritish", url: saleUrl }],
    ],
  };
}

// ---------- HTTP yordamchilari (Vercel va lokal server uchun bir xil) ----------
export async function readJson(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") { try { return JSON.parse(req.body); } catch { return {}; } }
  const chunks = [];
  let size = 0;
  for await (const c of req) { size += c.length; if (size > 20000) break; chunks.push(c); }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); } catch { return {}; }
}

export function send(res, status, obj) {
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "no-store");
  res.end(JSON.stringify(obj));
}

export const clientIp = (req) =>
  String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.socket?.remoteAddress || "";
