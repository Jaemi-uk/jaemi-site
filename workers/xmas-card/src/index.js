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
// 3. It powers the private control panels: card.jaemispace.com/christmas/ and
//    card.jaemispace.com/birthday/ (see STUDIOS below to add more kinds of card)
//    (password protected with the STUDIO_PASSWORD secret).
//
// Birthday cards (from 8 December 2026) work the same way: pages under
// jaemi.uk/bday/, each friend's card at card.jaemispace.com/b-xxxxxxxx (kept in
// the same KV under "b:"), and their own panel at card.jaemispace.com/birthday/
// (same password).

const FROM = "Kenny";
const SITE = "https://jaemi.uk"; // where all pages live (GitHub Pages)

/* jaemispace.com: the same website as jaemi.uk, shown under the neutral .com name.
   Nothing is copied: each page is fetched from jaemi.uk and "jaemi.uk" is swapped
   for "jaemispace.com" on the way. Tylos and other private parts are never shown. */
const SPACE = "jaemispace.com";
const SPACE_HOSTS = ["jaemispace.com", "www.jaemispace.com"];
const BLOCKED = [/^\/tylos/i, /tylos/i, /^\/workers(\/|$)/i, /^\/readme\.md$/i, /^\/cname$/i, /^\/\.git/i];
const UNCHANGED = [/^\/games\/xmastnc/i]; // legal giveaway rules stay word-for-word
const ALLOWED_ORIGINS = ["https://card.jaemi.uk", "https://jaemi.uk", "https://www.jaemi.uk", "https://card.jaemispace.com", "https://jaemispace.com", "https://www.jaemispace.com"];
const EVENTS = ["open", "music", "gift", "video", "share", "spotify", "apple", "youtube", "netease", "qq"];
const CITIES = ["london", "paris", "newyork", "vienna", "tokyo", "taipei"];
const LANGS = ["en", "zh-Hant", "zh-Hans"];
const SONGS = ["tree", "jazzy", "silent"];
const ID_RE = /^[a-z0-9-]{3,48}$/;

/* birthday cards */
const B_EVENTS = ["open", "music", "wish", "gift", "video", "album", "youtube", "space"];
const B_CITIES = ["hongkong", "taipei", "shanghai", "tokyo", "singapore", "sydney", "london", "paris", "newyork", "anywhere"];
const B_SONGS = ["jazz", "bossa", "box"];
const B_ID_RE = /^b-[a-z0-9]{8}$/;
const B_TITLES = {
  "en": (n, f) => (n ? n + ", a" : "A") + " birthday card from " + f,
  "zh-Hant": (n, f) => (n ? n + "，" : "") + f + " 給你的生日卡",
  "zh-Hans": (n, f) => (n ? n + "，" : "") + f + " 给你的生日卡"
};
const MAX_FAILS = 10;      // wrong passwords from one device before a 15-minute lock-out
const MAX_FAILS_ALL = 40;  // wrong passwords from anywhere before the studio shuts for an hour

const TITLES = {
  "en": (n, f) => (n ? n + ", a" : "A") + " Christmas card from " + f,
  "zh-Hant": (n, f) => (n ? n + "，" : "") + f + " 給你的聖誕卡",
  "zh-Hans": (n, f) => (n ? n + "，" : "") + f + " 给你的圣诞卡"
};

const SECURITY_HEADERS = {
  "x-frame-options": "SAMEORIGIN",
  "x-content-type-options": "nosniff",
  // "same-origin", not "no-referrer": with "no-referrer" iPhones (Safari, and the
  // WhatsApp / LINE / WeChat browsers built on it) send "Origin: null" with the
  // card's quiet "opened" message, so the open was refused and never counted.
  // Other websites (Spotify, YouTube...) still get no address from us.
  "referrer-policy": "same-origin",
  "x-robots-tag": "noindex, nofollow"
};

export default {
  async fetch(request, env) {
    const res = await route(request, env);
    const out = new Response(res.body, res);
    const publicSite = SPACE_HOSTS.includes(new URL(request.url).hostname);
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) if (!(publicSite && k === "x-robots-tag")) out.headers.set(k, v);
    return out;
  }
};

/* Each kind of card has its own private panel at card.jaemispace.com/<name>.
   To launch a new kind later (e.g. New Year), add one line here. */
const STUDIOS = {
  christmas: "/xmas/studio/",
  birthday: "/bday/studio/"
};
const STUDIO_ALIASES = { studio: "christmas" }; // the old address keeps working

async function route(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (SPACE_HOSTS.includes(url.hostname)) return space(url);
    const host = url.hostname;
    if (path === "/robots.txt") return new Response("User-agent: *\nDisallow: /\n", { headers: { "content-type": "text/plain" } });
    try {
      if (path.startsWith("/xmas/api/")) return await api(request, env, url);
      if (path.startsWith("/bday/api/")) return await bdayApi(request, env, url);
      const name = path.replace(/^\/|\/$/g, "").toLowerCase();
      if (STUDIOS[name]) return page(STUDIOS[name], host);
      if (STUDIO_ALIASES[name]) return Response.redirect("https://" + host + "/" + STUDIO_ALIASES[name] + "/", 301);
      if (/^\/xmas\/studio/i.test(path)) return Response.redirect("https://" + host + "/christmas/", 302);
      if (path.startsWith("/bday/")) {
        if (/^\/bday\/studio/.test(path)) return Response.redirect("https://" + host + "/birthday/", 302);
        if ((path === "/bday/" || path === "/bday/index.html") && url.searchParams.get("for")) return await personaliseBday(url.searchParams.get("for"), env, host);
        return page(path, host);
      }
      if (path.startsWith("/xmas/") || path.startsWith("/assets/")) {
        if ((path === "/xmas/" || path === "/xmas/index.html") && url.searchParams.get("for")) return await personalise(url.searchParams.get("for"), env, host);
        return page(path, host);
      }
      const code = path.slice(1).replace(/\/$/, "");
      if (code && B_ID_RE.test(code.toLowerCase())) return await personaliseBday(code, env, host);
      if (code) return await personalise(code, env, host);
      if (url.searchParams.get("for")) return await personalise(url.searchParams.get("for"), env, host);
      return page("/xmas/", host);
    } catch (e) {
      if (path.startsWith("/xmas/api/")) return json({ error: "Something went wrong" }, 500);
      try { return await page("/xmas/", host); } catch (e2) { return new Response("Merry Christmas", { status: 503 }); }
    }
}

/* the card pages and their files come from the main site */
async function page(path, host) {
  const res = await fetch(SITE + path, { cf: { cacheTtl: 300 } });
  return isSpace(host) ? swapName(res, path) : new Response(res.body, res);
}

function isSpace(host) { return String(host || "").endsWith(SPACE); }

/* jaemispace.com: the website itself */
async function space(url) {
  if (url.hostname !== SPACE) return Response.redirect("https://" + SPACE + url.pathname + url.search, 301);
  const path = url.pathname;
  if (BLOCKED.some((r) => r.test(path))) return notFound(path);
  if (/^\/xmas\/studio/i.test(path)) return Response.redirect("https://card." + SPACE + "/christmas/", 302);
  if (/^\/bday\/studio/i.test(path)) return Response.redirect("https://card." + SPACE + "/birthday/", 302);
  const res = await fetch(SITE + path + url.search, { redirect: "manual", cf: { cacheTtl: 300 } });
  if (res.status >= 300 && res.status < 400) {
    const loc = (res.headers.get("location") || "/").replace(/^https?:\/\/(www\.)?jaemi\.uk/i, "https://" + SPACE);
    return Response.redirect(new URL(loc, "https://" + SPACE).toString(), res.status === 301 ? 301 : 302);
  }
  if (res.status === 404) return notFound(path);
  const out = await swapName(res, path);
  out.headers.delete("x-robots-tag"); // the public site may be found on Google
  return out;
}

async function notFound(path) {
  const res = await fetch(SITE + "/404.html", { cf: { cacheTtl: 300 } });
  const out = await swapName(res, path);
  return new Response(out.body, { status: 404, headers: out.headers });
}

/* swap "jaemi.uk" for "jaemispace.com" in pages, scripts and styles */
async function swapName(res, path) {
  const type = res.headers.get("content-type") || "";
  if (!/text\/|javascript|json|xml|svg/.test(type) || UNCHANGED.some((r) => r.test(path || ""))) return new Response(res.body, res);
  let t = await res.text();
  t = t.replace(/https?:\/\/(www\.)?jaemi\.uk/gi, "https://" + SPACE)
       .replace(/(?<![@\w.-])card\.jaemi\.uk/gi, "card." + SPACE)
       .replace(/(?<![@\w.-])jaemi\.uk(?![\w-])/gi, SPACE);
  const out = new Response(t, res);
  out.headers.delete("content-length");
  out.headers.delete("etag");
  return out;
}

/* ---------- 1. fill in the card ---------- */
async function personalise(code, env, host) {
  const general = () => page("/xmas/", host);
  const id = String(code || "").toLowerCase();
  if (!ID_RE.test(id) || !env.XMAS) return general();
  const f = await env.XMAS.get("f:" + id, "json");
  if (!f) return general();
  const base = await page("/xmas/", host);

  const from = f.from || FROM;
  const card = { id: f.id, name: f.name || "", msg: f.msg || "", city: f.city, lang: f.lang, song: f.song || "", cn: !!f.cn, from };
  const title = (TITLES[f.lang] || TITLES.en)(f.name, from);
  const out = new HTMLRewriter()
    .on("script#card-data", { element(e) { e.setInnerContent(safeJson(card), { html: true }); } })
    .on("title", { element(e) { e.setInnerContent(title); } })
    .on('meta[property="og:title"]', { element(e) { e.setAttribute("content", title); } })
    .on('meta[property="og:url"]', { element(e) { e.setAttribute("content", "https://" + (isSpace(host) ? "card." + SPACE : "card.jaemi.uk") + "/" + f.id); } })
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
  // The "opened / music played" messages are always accepted, even with no Origin
  // or "Origin: null" (some phone browsers send that). They only ever add a count
  // to a card that already exists, so they need no stronger check.
  if (path === "/xmas/api/event" && request.method === "POST") return event(request, env);
  if (request.method === "POST" && origin && !ALLOWED_ORIGINS.includes(origin)) return json({ error: "Not allowed" }, 403);

  if (path.startsWith("/xmas/api/studio/")) {
    const refused = await gate(request, env);
    if (refused) return refused;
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

/* the password check for both panels, with lock-outs after wrong tries */
async function gate(request, env) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const lockKey = "lock:ip:" + ip;
  const [fails, failsAll] = (await Promise.all([env.XMAS.get(lockKey), env.XMAS.get("lock:all")])).map((v) => Number(v || 0));
  if (fails >= MAX_FAILS || failsAll >= MAX_FAILS_ALL) return json({ error: "Too many tries. Wait and try later." }, 429);
  if (!(await authorised(request, env))) {
    await Promise.all([
      env.XMAS.put(lockKey, String(fails + 1), { expirationTtl: 900 }),
      env.XMAS.put("lock:all", String(failsAll + 1), { expirationTtl: 3600 })
    ]);
    return json({ error: "Wrong password" }, 401);
  }
  if (fails) await env.XMAS.delete(lockKey);
  return null;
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
    // Links never contain the friend's name, and are long enough not to be guessed.
    do { id = "friend-" + randomCode(8); } while (await env.XMAS.get("f:" + id));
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

/* ---------- birthday cards ---------- */
async function personaliseBday(code, env, host) {
  const general = () => page("/bday/", host);
  const id = String(code || "").toLowerCase();
  if (!B_ID_RE.test(id) || !env.XMAS) return general();
  const f = await env.XMAS.get("b:" + id, "json");
  if (!f) return general();
  const base = await page("/bday/", host);
  const from = f.from || FROM;
  const card = { id: f.id, name: f.name || "", msg: f.msg || "", city: f.city, lang: f.lang, song: f.song || "", sky: f.sky || "sunset",
    age: f.age || 0, bday: f.bday || "", cn: !!f.cn, gift: f.gift !== false, from };
  const title = (B_TITLES[f.lang] || B_TITLES.en)(f.name, from);
  const out = new HTMLRewriter()
    .on("script#card-data", { element(e) { e.setInnerContent(safeJson(card), { html: true }); } })
    .on("title", { element(e) { e.setInnerContent(title); } })
    .on('meta[property="og:title"]', { element(e) { e.setAttribute("content", title); } })
    .on('meta[property="og:url"]', { element(e) { e.setAttribute("content", "https://" + (isSpace(host) ? "card." + SPACE : "card.jaemi.uk") + "/" + f.id); } })
    .transform(base);
  const res = new Response(out.body, out);
  res.headers.set("cache-control", "private, no-store");
  res.headers.set("x-robots-tag", "noindex, nofollow");
  return res;
}

async function bdayApi(request, env, url) {
  if (!env.XMAS) return json({ error: "Storage not connected" }, 503);
  const path = url.pathname;
  const origin = request.headers.get("Origin");
  // Same as the Christmas card: "opened" messages are accepted even with "Origin: null".
  if (request.method === "POST" && origin && !ALLOWED_ORIGINS.includes(origin) && path !== "/bday/api/event") return json({ error: "Not allowed" }, 403);

  if (path === "/bday/api/event" && request.method === "POST") {
    const body = await readJson(request, 500);
    const id = String(body.for || "").toLowerCase();
    const type = String(body.type || "");
    if (!B_ID_RE.test(id) || !B_EVENTS.includes(type)) return new Response(null, { status: 204 });
    const f = await env.XMAS.get("b:" + id, "json");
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
    await env.XMAS.put("b:" + id, JSON.stringify(f));
    return new Response(null, { status: 204 });
  }

  if (path.startsWith("/bday/api/studio/")) {
    const refused = await gate(request, env);
    if (refused) return refused;
    const action = path.slice("/bday/api/studio/".length);
    if (action === "friends" && request.method === "GET") return json({ friends: await listPrefix(env, "b:") });
    if (request.method !== "POST") return json({ error: "Use POST" }, 405);
    const b = await readJson(request, 12000);
    if (action === "save") return json({ friend: await saveBday(env, b) });
    if (action === "delete") { if (B_ID_RE.test(b.id || "")) await env.XMAS.delete("b:" + b.id); return json({ ok: true }); }
    if (action === "sent") {
      if (!B_ID_RE.test(b.id || "")) return json({ friend: null });
      const f = await env.XMAS.get("b:" + b.id, "json");
      if (!f) return json({ friend: null });
      f.sentAt = new Date().toISOString();
      f.sentVia = String(b.via || "").slice(0, 20);
      await env.XMAS.put("b:" + f.id, JSON.stringify(f));
      return json({ friend: f });
    }
    if (action === "reset") { // new year, new card: clear the opened/sent marks, keep the friend
      if (!B_ID_RE.test(b.id || "")) return json({ friend: null });
      const f = await env.XMAS.get("b:" + b.id, "json");
      if (!f) return json({ friend: null });
      Object.assign(f, { openCount: 0, events: {}, opens: [], firstOpen: null, lastOpen: null, sentAt: null, sentVia: "", lastEvent: null });
      await env.XMAS.put("b:" + f.id, JSON.stringify(f));
      return json({ friend: f });
    }
  }
  return json({ error: "Not found" }, 404);
}

async function saveBday(env, b) {
  const clip = (v, n) => String(v == null ? "" : v).trim().slice(0, n);
  let existing = null;
  if (b.id && B_ID_RE.test(b.id)) existing = await env.XMAS.get("b:" + b.id, "json");
  let id = existing ? existing.id : "";
  if (!id) {
    // Links never contain the friend's name, and are long enough not to be guessed.
    do { id = "b-" + randomCode(8); } while (await env.XMAS.get("b:" + id));
  }
  const m = /^(\d{1,2})-(\d{1,2})$/.exec(String(b.bday || ""));
  const bday = m && Number(m[1]) >= 1 && Number(m[1]) <= 12 && Number(m[2]) >= 1 && Number(m[2]) <= 31 ? String(Number(m[1])).padStart(2, "0") + "-" + String(Number(m[2])).padStart(2, "0") : "";
  const age = Math.floor(Number(b.age));
  const f = Object.assign({}, existing || { createdAt: new Date().toISOString(), openCount: 0, events: {} }, {
    id,
    name: clip(b.name, 60),
    msg: clip(b.msg, 1200),
    chat: clip(b.chat, 400),
    city: B_CITIES.includes(b.city) ? b.city : "hongkong",
    lang: LANGS.includes(b.lang) ? b.lang : "en",
    song: B_SONGS.includes(b.song) ? b.song : "jazz",
    sky: b.sky === "night" ? "night" : "sunset",
    bday,
    age: age > 0 && age < 130 ? age : 0,
    cn: !!b.cn,
    gift: b.gift !== false,
    phone: clip(b.phone, 24).replace(/[^\d+]/g, ""),
    email: clip(b.email, 120),
    note: clip(b.note, 200),
    updatedAt: new Date().toISOString()
  });
  await env.XMAS.put("b:" + id, JSON.stringify(f));
  return f;
}

async function listPrefix(env, prefix) {
  const keys = [];
  let cursor;
  do {
    const page = await env.XMAS.list({ prefix, cursor });
    keys.push(...page.keys.map((k) => k.name));
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);
  const all = await Promise.all(keys.map((k) => env.XMAS.get(k, "json")));
  return all.filter(Boolean).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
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

function randomCode(n) {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789"; // no look-alikes (0/o, 1/l/i)
  const out = [];
  const a = new Uint8Array(1);
  while (out.length < n) { crypto.getRandomValues(a); if (a[0] < 248) out.push(alphabet[a[0] % 31]); } // no bias
  return out.join("");
}

function safeJson(o) {
  return JSON.stringify(o).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

function json(data, status) {
  return new Response(JSON.stringify(data), { status: status || 200, headers: { "content-type": "application/json", "cache-control": "no-store" } });
}
