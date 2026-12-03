import { test } from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { createHash } from "node:crypto";
import * as core from "../lib/core.js";
import lead from "../api/lead.js";
import telegram from "../api/telegram.js";
import purchase from "../api/purchase.js";

Object.assign(process.env, {
  META_PIXEL_ID: "111", META_ACCESS_TOKEN: "tok", TELEGRAM_BOT_TOKEN: "bot", TELEGRAM_CHAT_ID: "42",
  APP_SECRET: "s3cret-very-long-random", SITE_URL: "https://targetpro.uz", META_API_VERSION: "v24.0",
});

function mkReq(method, body, headers = {}) {
  const r = Readable.from([Buffer.from(JSON.stringify(body))]);
  return Object.assign(r, { method, headers: { "user-agent": "UA", "x-forwarded-for": "1.2.3.4", ...headers }, url: "/" });
}
function mkRes() {
  return { statusCode: 0, headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(b) { this.body = JSON.parse(b); } };
}
function mockFetch() {
  const calls = [];
  const f = async (url, opt) => {
    const body = JSON.parse(opt.body);
    calls.push({ url, body });
    if (url.includes("graph.facebook.com")) return { ok: true, status: 200, json: async () => ({ events_received: 1 }) };
    if (url.endsWith("/sendMessage")) return { ok: true, json: async () => ({ ok: true, result: { message_id: 777 } }) };
    return { ok: true, json: async () => ({ ok: true, result: true }) };
  };
  return { f, calls };
}
const sha = (s) => createHash("sha256").update(s).digest("hex");

test("normalizatsiya", () => {
  assert.equal(core.normName(" O‘g‘iloy "), "ogiloy");
  assert.equal(core.normCity("Toshkent, Chilonzor 5"), "toshkent");
  assert.equal(core.normPhone("90 123 45 67"), "998901234567");
  assert.equal(core.normPhone("+998 (90) 123-45-67"), "998901234567");
  assert.equal(core.normPhone("12345"), null);
});

test("token imzosi buzilsa rad etiladi", () => {
  const t = core.signToken({ l: "X" }, "k");
  assert.deepEqual(core.verifyToken(t, "k"), { l: "X" });
  assert.equal(core.verifyToken(t.slice(0, -1) + (t.endsWith("A") ? "B" : "A"), "k"), null);
  assert.equal(core.verifyToken(t, "boshqa"), null);
});

test("chala forma 400 qaytaradi", async () => {
  const res = mkRes();
  await lead(mkReq("POST", { firstName: "A", phone: "123" }), res, { fetchImpl: mockFetch().f });
  assert.equal(res.statusCode, 400);
  assert.deepEqual(res.body.errors, ["firstName", "lastName", "phone", "address"]);
});

test("to‘liq oqim: Lead → Sifatli → Purchase", async () => {
  const { f, calls } = mockFetch();
  const res = mkRes();
  await lead(mkReq("POST", { firstName: "Dilnoza", lastName: "Karimova", phone: "90 123 45 67", address: "Toshkent, Chilonzor",
    eventId: "lead-abc12345", pageUrl: "https://targetpro.uz/" }, { cookie: "_fbp=fb.1.1700000000000.123456" }), res, { fetchImpl: f });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.meta, true);
  assert.equal(res.body.telegram, true);

  const capi = calls[0];
  assert.match(capi.url, /graph\.facebook\.com\/v24\.0\/111\/events/);
  const ev = capi.body.data[0];
  assert.equal(ev.event_name, "Lead");
  assert.equal(ev.event_id, "lead-abc12345");
  assert.equal(ev.action_source, "website");
  assert.deepEqual(ev.user_data.ph, [sha("998901234567")]);
  assert.deepEqual(ev.user_data.fn, [sha("dilnoza")]);
  assert.deepEqual(ev.user_data.ct, [sha("toshkent")]);
  assert.equal(ev.user_data.fbp, "fb.1.1700000000000.123456");
  assert.equal(ev.user_data.client_ip_address, "1.2.3.4");

  const msg = calls.find((c) => c.url.endsWith("/sendMessage")).body;
  assert.equal(msg.chat_id, "42");
  assert.match(msg.text, /Dilnoza Karimova/);
  assert.ok(msg.text.includes(sha("998901234567")), "hesh xabarda bor");
  const kb = calls.find((c) => c.url.endsWith("/editMessageReplyMarkup")).body.reply_markup;
  const saleUrl = kb.inline_keyboard[1][0].url;
  assert.match(saleUrl, /^https:\/\/targetpro\.uz\/sotuv\?t=/);

  // Telegram: "Sifatli" tugmasi
  const t2 = mockFetch();
  const r2 = mkRes();
  const cb = { callback_query: { id: "cb1", data: "q:1", message: { message_id: 777, chat: { id: 42 }, reply_markup: kb } } };
  await telegram(mkReq("POST", cb, { "x-telegram-bot-api-secret-token": "s3cret-very-long-random" }), r2, { fetchImpl: t2.f });
  assert.equal(r2.body.meta, true);
  const q = t2.calls[0].body.data[0];
  assert.equal(q.event_name, "QualifiedLead");
  assert.equal(q.action_source, "system_generated");
  assert.deepEqual(q.user_data.ph, [sha("998901234567")]);

  // Noto‘g‘ri webhook kaliti
  const r3 = mkRes();
  await telegram(mkReq("POST", cb, { "x-telegram-bot-api-secret-token": "xato" }), r3, { fetchImpl: t2.f });
  assert.equal(r3.statusCode, 401);

  // Sotuv sahifasidan summa
  const t4 = mockFetch();
  const r4 = mkRes();
  const tok = new URL(saleUrl).searchParams.get("t");
  await purchase(mkReq("POST", { t: tok, value: "2 500 000" }), r4, { fetchImpl: t4.f });
  assert.equal(r4.statusCode, 200);
  const p = t4.calls[0].body.data[0];
  assert.equal(p.event_name, "Purchase");
  assert.equal(p.custom_data.value, 2500000);
  assert.equal(p.custom_data.currency, "UZS");
  assert.match(p.event_id, /^purchase-L/);
  assert.ok(t4.calls.some((c) => c.url.endsWith("/sendMessage") && c.body.text.includes("2 500 000 so‘m")));

  // Soxta token
  const r5 = mkRes();
  await purchase(mkReq("POST", { t: tok + "x", value: 5000 }), r5, { fetchImpl: t4.f });
  assert.equal(r5.statusCode, 403);
});
