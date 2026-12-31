// The newest films of our two YouTube channels, for the homepage TV and the Education home (Jaemi 31 Dec 2026: featured
// films must stay up to date by themselves, at no cost). Reads YouTube's public feeds: no key, no sign-in, no quota.
// Kept in the free edge cache only (no KV, no ledger). Any trouble gives an empty list, and the page keeps its own films.
const CHANNELS = { MinoAINews: "UCajbDh4ipG2RmixHU0iyGDA", JamiesJazzRooms: "UCLVrNY6hcyhk12RdCiyIOCw" };
// The same words as _home/seasonal.json (test/videos.test.mjs compares them). A seasonal film is only ever shown by hand, with dates.
export const SEASONAL_WORDS = "christmas|xmas|x-mas|santa|noel|festive|advent calendar|stocking filler|boxing day|black friday|cyber monday|new year|hogmanay|halloween|easter|valentine|mother'?s day|father'?s day|thanksgiving|winter|spring|summer|autumn|gifts? (under|for|guide|robot)|january sale|聖誕|圣诞|新年|農曆年|萬聖|復活節|情人節|母親節|父親節|黑色星期五|冬日|冬季|夏日|夏季|秋日|秋季|春日|春季";
const parts = SEASONAL_WORDS.split("|");
const SEASONAL = new RegExp("\\b(" + SEASONAL_WORDS.replace(/\|[^\x00-\x7f].*$/, "") + ")\\b|" + parts.filter((w) => /[^\x00-\x7f]/.test(w)).join("|"), "i");
const MAX_AGE_DAYS = 120, HOURS = 3600, SELF = "https://api.jaemispace.com";
const edge = () => (typeof caches !== "undefined" && caches.default) || null;
const plain = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&amp;/g, "&").replace(/<[^>]*>/g, "").replace(/[<>\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim();
const tag = (x, n) => { const m = x.match(new RegExp("<" + n + "(?: [^>]*)?>([\\s\\S]*?)</" + n + ">")); return m ? plain(m[1]) : ""; };

export function readFeed(xml, channel, now = Date.now()) {
  return xml.split("<entry>").slice(1).map((x) => ({
    id: tag(x, "yt:videoId"), channel, title: tag(x, "title").replace(/(\s*#[^\s#]+)+$/, "").slice(0, 120), published: tag(x, "published"),
    short: /<link [^>]*href="[^"]*\/shorts\//.test(x), about: tag(x, "title") + " " + tag(x, "media:description"),
  })).filter((v) => /^[\w-]{11}$/.test(v.id) && v.title && now - Date.parse(v.published) < MAX_AGE_DAYS * 864e5 && !SEASONAL.test(v.about))
    .map(({ about, ...v }) => ({ ...v, thumb: `${SELF}/v1/videos/${v.id}.jpg` }));
}

async function list(ctx) {
  const c = edge(), key = SELF + "/__cache/videos-v1", hit = c && await c.match(key).catch(() => null);
  if (hit) return hit.json();
  const got = await Promise.all(Object.entries(CHANNELS).map(async ([name, id]) => {
    try {
      const r = await fetch("https://www.youtube.com/feeds/videos.xml?channel_id=" + id, { signal: AbortSignal.timeout(5000) });
      return r.ok ? readFeed(await r.text(), name) : null;
    } catch { return null; }
  }));
  const out = { videos: got.flatMap((x) => x || []) };
  // both channels answered: keep for 3 hours; otherwise try again in 5 minutes
  if (c) { const put = c.put(key, new Response(JSON.stringify(out), { headers: { "cache-control": "public, max-age=" + (got.every(Boolean) ? 3 * HOURS : 300) } })).catch(() => {}); if (ctx && ctx.waitUntil) ctx.waitUntil(put); else await put; }
  return out;
}

export async function videos(req, env, ctx) {
  const out = await list(ctx);
  return new Response(JSON.stringify(out), { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=" + (out.videos.length ? 900 : 60) } });
}

// The picture of a film in our own list, passed on from here so that a reader's browser does not contact YouTube before
// pressing play. Only ids that are in the list; anything else is a 404 and nothing is fetched.
export async function videoPicture(id, ctx) {
  const none = () => new Response("Not found", { status: 404, headers: { "cache-control": "public, max-age=300" } });
  if (!(await list(ctx)).videos.some((v) => v.id === id)) return none();
  const c = edge(), key = SELF + "/__cache/video-picture/" + id, hit = c && await c.match(key).catch(() => null);
  if (hit) return new Response(hit.body, hit);
  for (const size of ["maxresdefault", "hqdefault"]) {
    try {
      const r = await fetch(`https://i.ytimg.com/vi/${id}/${size}.jpg`, { signal: AbortSignal.timeout(5000) });
      if (!r.ok || !/^image\//.test(r.headers.get("content-type") || "")) continue;
      const out = new Response(await r.arrayBuffer(), { headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=86400" } });
      if (c) { const put = c.put(key, out.clone()).catch(() => {}); if (ctx && ctx.waitUntil) ctx.waitUntil(put); else await put; }
      return out;
    } catch {}
  }
  return none();
}
