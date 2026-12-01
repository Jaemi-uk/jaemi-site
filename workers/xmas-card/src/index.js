// Jamcat's Christmas Jazz Card: the small server behind jaemi.uk/xmas/.
// See README.md in this folder for the 10-minute setup.
//
// It does three jobs:
// It runs at card.jaemi.uk (a Custom Domain on this Worker). The pages
// themselves live on the main site under jaemi.uk/xmas/ and are fetched from
// there, so the main website is never touched.
//
// 1. When a friend opens card.jaemi.uk/<their-code>, it fills the card
//    with their name, message, city and language (kept in Cloudflare KV,
//    never in the public GitHub repo).
// 2. It quietly records when a card is opened, the music played, the gift
//    seen, and which music button was tapped.
// 3. It powers the private control panel at card.jaemi.uk/studio/
//    (password protected with the STUDIO_PASSWORD secret).

const FROM = "Kenny";
const SITE = "https://jaemi.uk"; // where the card pages live (GitHub Pages)
const ALLOWED_ORIGINS = ["https://card.jaemi.uk", "https://jaemi.uk", "https://www.jaemi.uk"];
const EVENTS = ["open", "music", "gift", "video", "share", "spotify", "apple", "youtube", "netease", "qq"];
const CITIES = ["london", "paris", "newyork", "vienna", "tokyo", "taipei"];
const LANGS = ["en", "zh-Hant", "zh-Hans"];
const SONGS = ["tree", "jazzy", "silent"];
const ID_RE = /^[a-z0-9-]{3,48}$/;

const TITLES = {
  "en": (n, f) => (n ? n + ", a" : "A") + " Christmas card from " + f,
  "zh-Hant": (n, f) => (n ? n + "，" : "") + f + " 給你的聖誕卡",
  "zh-Hans": (n, f) => (n ? n + "，" : "") + f + " 给你的圣诞卡"
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    try {
      if (path.startsWith("/xmas/api/")) return await api(request, env, url);
      if (path === "/studio" || path === "/studio/") return page("/xmas/studio/");
      if (path.startsWith("/xmas/") || path.startsWith("/assets/")) {
        if ((path === "/xmas/" || path === "/xmas/index.html") && url.searchParams.get("for")) return await personalise(url.searchParams.get("for"), env);
        return page(path);
      }
      const code = path.slice(1).replace(/\/$/, "");
      if (code) return await personalise(code, env);
      if (url.searchParams.get("for")) return await personalise(url.searchParams.get("for"), env);
      return page("/xmas/");
    } catch (e) {
      if (path.startsWith("/xmas/api/")) return json({ error: "Something went wrong" }, 500);
      return page("/xmas/");
    }
  }
};

/* the card pages and their files come from the main site */
async function page(path) {
  const res = await fetch(SITE + path, { cf: { cacheTtl: 300 } });
  const out = new Response(res.body, res);
  out.headers.set("x-robots-tag", "noindex, nofollow");
  return out;
}

/* ---------- 1. fill in the card ---------- */
async function personalise(code, env) {
  const general = () => page("/xmas/");
  const id = String(code || "").toLowerCase();
  if (!ID_RE.test(id) || !env.XMAS) return general();
  const f = await env.XMAS.get("f:" + id, "json");
  if (!f) return general();
  const base = await fetch(SITE + "/xmas/");

  const from = f.from || FROM;
  const card = { id: f.id, name: f.name || "", msg: f.msg || "", city: f.city, lang: f.lang, song: f.song || "", cn: !!f.cn, from };
  const title = (TITLES[f.lang] || TITLES.en)(f.name, from);
  const out = new HTMLRewriter()
    .on("script#card-data", { element(e) { e.setInnerContent(safeJson(card), { html: true }); } })
    .on("title", { element(e) { e.setInnerContent(title); } })
    .on('meta[property="og:title"]', { element(e) { e.setAttribute("content", title); } })
    .on('meta[property="og:url"]', { element(e) { e.setAttribute("content", "https://card.jaemi.uk/" + f.id); } })
    .transform(base);
  const res = new Response(out.body, out);
  res.headers.set("cache-control", "private, no-store");
  res.headers.set("x-robots-tag", "noindex, nofollow");
  return res;
}

/* ---------- 2 and 3. the small API ---------- */
async function api(request, env, url) {
  if (!env.XMAS) return json({ error: "Storage not connected" }, 503);
  const path = url.pathname;
  const origin = request.headers.get("Origin");
  if (request.method === "POST" && origin && !ALLOWED_ORIGINS.includes(origin)) return json({ error: "Not allowed" }, 403);

  if (path === "/xmas/api/event" && request.method === "POST") return event(request, env);

  if (path.startsWith("/xmas/api/studio/")) {
    if (!(await authorised(request, env))) return json({ error: "Wrong password" }, 401);
    const action = path.slice("/xmas/api/studio/".length);
    if (action === "friends" && request.method === "GET") return json({ friends: await listFriends(env) });
    if (request.method !== "POST") return json({ error: "Use POST" }, 405);
    const body = await readJson(request, 12000);
    if (action === "save") return json({ friend: await saveFriend(env, body) });
    if (action === "delete") { if (ID_RE.test(body.id || "")) await env.XMAS.delete("f:" + body.id); return json({ ok: true }); }
    if (action === "sent") return json({ friend: await markSent(env, body) });
  }
  return json({ error: "Not found" }, 404);
}

async function event(request, env) {
  const body = await readJson(request, 500);
  const id = String(body.for || "").toLowerCase();
  const type = String(body.type || "");
  if (!ID_RE.test(id) || !EVENTS.includes(type)) return new Response(null, { status: 204 });
  const f = await env.XMAS.get("f:" + id, "json");
  if (!f) return new Response(null, { status: 204 });
  const now = new Date().toISOString();
  if (type === "open") {
    f.openCount = (f.openCount || 0) + 1;
    f.firstOpen = f.firstOpen || now;
    f.lastOpen = now;
    f.opens = (f.opens || []).concat(now).slice(-20);
  } else {
    f.events = f.events || {};
    f.events[type] = (f.events[type] || 0) + 1;
    f.lastEvent = now;
  }
  await env.XMAS.put("f:" + id, JSON.stringify(f));
  return new Response(null, { status: 204 });
}

async function listFriends(env) {
  const keys = [];
  let cursor;
  do {
    const page = await env.XMAS.list({ prefix: "f:", cursor });
    keys.push(...page.keys.map((k) => k.name));
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);
  const all = await Promise.all(keys.map((k) => env.XMAS.get(k, "json")));
  return all.filter(Boolean).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

async function saveFriend(env, b) {
  const clip = (v, n) => String(v == null ? "" : v).trim().slice(0, n);
  let existing = null;
  if (b.id && ID_RE.test(b.id)) existing = await env.XMAS.get("f:" + b.id, "json");
  let id = existing ? existing.id : "";
  if (!id) {
    const base = slug(b.slug || b.name);
    do { id = base + "-" + randomCode(); } while (await env.XMAS.get("f:" + id));
  }
  const f = Object.assign({}, existing || { createdAt: new Date().toISOString(), openCount: 0, events: {} }, {
    id,
    name: clip(b.name, 60),
    msg: clip(b.msg, 1200),
    chat: clip(b.chat, 400),
    city: CITIES.includes(b.city) ? b.city : "london",
    lang: LANGS.includes(b.lang) ? b.lang : "en",
    song: SONGS.includes(b.song) ? b.song : "tree",
    cn: !!b.cn,
    phone: clip(b.phone, 24).replace(/[^\d+]/g, ""),
    email: clip(b.email, 120),
    note: clip(b.note, 200),
    updatedAt: new Date().toISOString()
  });
  await env.XMAS.put("f:" + id, JSON.stringify(f));
  return f;
}

async function markSent(env, b) {
  if (!ID_RE.test(b.id || "")) return null;
  const f = await env.XMAS.get("f:" + b.id, "json");
  if (!f) return null;
  f.sentAt = new Date().toISOString();
  f.sentVia = String(b.via || "").slice(0, 20);
  await env.XMAS.put("f:" + f.id, JSON.stringify(f));
  return f;
}

/* ---------- helpers ---------- */
async function authorised(request, env) {
  if (!env.STUDIO_PASSWORD) return false;
  const given = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const enc = new TextEncoder();
  const a = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(given)));
  const b = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(env.STUDIO_PASSWORD)));
  return crypto.subtle.timingSafeEqual(a, b);
}

async function readJson(request, max) {
  const t = (await request.text()).slice(0, max);
  try { const v = JSON.parse(t); return v && typeof v === "object" ? v : {}; } catch (e) { return {}; }
}

function slug(s) {
  const out = String(s || "").normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 20);
  return out.length >= 2 ? out : "friend";
}

function randomCode() {
  const a = new Uint8Array(4);
  crypto.getRandomValues(a);
  return Array.from(a, (x) => "abcdefghjkmnpqrstuvwxyz23456789"[x % 31]).join("");
}

function safeJson(o) {
  return JSON.stringify(o).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

function json(data, status) {
  return new Response(JSON.stringify(data), { status: status || 200, headers: { "content-type": "application/json", "cache-control": "no-store" } });
}
