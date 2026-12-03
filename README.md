# TargetPro sotuv sayti

Shaxsiy portfolio + target xizmatini sotuvchi sahifa (PASO: Muammo → Agitatsiya → Yechim → Taklif).

## Sahifalar
| Manzil | Nima |
|---|---|
| `/` | Sotuv sahifasi va ariza formasi (ism, familiya, telefon, manzil) |
| `/targetpro-x` | Forma yuborilgandan keyin. 10 soniyadan so‘ng Telegram shaxsiy profilga o‘tkazadi |
| `/sotuv?t=…` | Telegram botdagi "💰 Sotib oldi" tugmasi ochadigan sahifa: summa kiritiladi |

## Ma’lumot oqimi
1. Mijoz formani to‘liq to‘ldiradi. Chala bo‘lsa yuborilmaydi, maydon tagida xato chiqadi.
2. Brauzer: Meta Pixel `Lead` (eventID bilan). Server `/api/lead`: Conversions API `Lead` (xuddi shu event_id, Meta dublikatni birlashtiradi).
   Ism, familiya, telefon, shahar, mamlakat SHA-256 bilan heshlanadi; `_fbp`, `_fbc`, IP va brauzer ma’lumoti ham qo‘shiladi.
3. Lead Telegram botga tushadi: ochiq ma’lumot, pastida heshlar, tugmalar:
   - ✅ Sifatli → CAPI `QualifiedLead`
   - ❌ Sifatsiz → CAPI `DisqualifiedLead`
   - 💰 Sotib oldi → brauzerda `/sotuv` ochiladi → summa → CAPI `Purchase` (`value`, `UZS`). Bot xabari "Sotildi: X so‘m" ga o‘zgaradi.
4. Mijoz `/targetpro-x` sahifasiga o‘tadi va 10 soniyadan keyin Telegram profilingizga.

Baza kerak emas: lead heshlari imzolangan (HMAC) tokenda, Telegram tugmasining havolasida saqlanadi.

## Ishga tushirish (Vercel)
1. Kodni GitHub’ga yuklang va Vercel’da import qiling (yoki `vercel deploy`).
2. Vercel → Settings → Environment Variables: `.env.example` dagi hamma qiymatlarni kiriting.
3. `public/config.js`: `pixelId` va `telegram` (username) ni yozing.
4. Bir marta oching: `https://SAYT/api/setup?key=APP_SECRET` → bot webhooki ulanadi.
5. Botga `/start` yozing (shaxsiy chat bo‘lsa) va `TELEGRAM_CHAT_ID` ni kiriting.
6. Sinov: `META_TEST_EVENT_CODE` qo‘yib, Events Manager → Test events’da hodisalarni tekshiring, keyin uni o‘chiring.

## Meta’da sozlash
- Events Manager → Custom conversions: `QualifiedLead` va `Purchase` asosida konversiyalar yarating.
- Ads Manager → Columns: Purchase conversion value → qaysi reklamadan qancha sotuv bo‘lgani ko‘rinadi.

## Lokal sinov
```
npm test        # avtomatik testlar
npm run dev     # http://localhost:3000
```

## Tahrirlash
- Matnlar: `public/index.html` (PASO bo‘limlari izohlar bilan belgilangan)
- Real keyslar: `public/config.js` ga `cases: [{title, text, kpi:[["9 500 so‘m","lid narxi"]]}]` qo‘shilsa, "Natijalar" bo‘limi chiqadi.
