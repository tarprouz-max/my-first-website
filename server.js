// Lokal sinov serveri: `npm run dev` → http://localhost:3000
// Vercel'dagi kabi: public/ dagi sahifalar (.html siz manzil bilan) va api/ funksiyalar.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const types = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml" };
const apis = { lead: "./api/lead.js", telegram: "./api/telegram.js", purchase: "./api/purchase.js", setup: "./api/setup.js" };

createServer(async (req, res) => {
  const path = new URL(req.url, "http://x").pathname;
  const api = /^\/api\/(\w+)$/.exec(path);
  if (api && apis[api[1]]) return (await import(apis[api[1]])).default(req, res);
  let file = path === "/" ? "/index.html" : path;
  if (!extname(file)) file += ".html";
  try {
    const body = await readFile(join("public", normalize(file).replace(/^(\.\.[/\\])+/, "")));
    res.writeHead(200, { "content-type": types[extname(file)] || "application/octet-stream" }).end(body);
  } catch { res.writeHead(404).end("Topilmadi"); }
}).listen(process.env.PORT || 3000, () => console.log("http://localhost:" + (process.env.PORT || 3000)));
