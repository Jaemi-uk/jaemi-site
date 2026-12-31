import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "../src/index.js";
import { readFeed, SEASONAL_WORDS } from "../src/videos.js";

const day = (n) => new Date(Date.now() - n * 864e5).toISOString();
const entry = (id, title, { days = 2, short = false, about = "" } = {}) => `<entry><id>yt:video:${id}</id><yt:videoId>${id}</yt:videoId><title>${title}</title><link rel="alternate" href="https://www.youtube.com/${short ? "shorts/" : "watch?v="}${id}"/><published>${day(days)}</published><media:group><media:title>${title}</media:title><media:description>${about}</media:description></media:group></entry>`;
const feed = (...x) => `<feed><title>Channel</title><published>2020-01-01T00:00:00+00:00</published>${x.join("")}</feed>`;
const call = (path) => worker.fetch(new Request("https://api.jaemispace.com" + path, { headers: { origin: "https://jaemispace.com" } }), {}, {});
async function withFetch(fn, run) { const old = globalThis.fetch; const seen = []; globalThis.fetch = async (u, i) => { seen.push(String(u)); return fn(String(u), i); }; try { return await run(seen); } finally { globalThis.fetch = old; } }

test("the seasonal words are the same here and in the page builders", () => {
  assert.equal(SEASONAL_WORDS, JSON.parse(readFileSync(new URL("../../../_home/seasonal.json", import.meta.url), "utf8")).words);
});

test("seasonal, old and broken films are left out; titles are plain text", () => {
  const v = readFeed(feed(
    entry("aaaaaaaaaa1", "Robots &amp; chips &lt;b&gt;now&lt;/b&gt; #ai #robots"), entry("aaaaaaaaaa2", "Robot gifts under $200"), entry("aaaaaaaaaa3", "聖誕爵士樂"),
    entry("aaaaaaaaaa4", "Loona", { about: "Christmas gift robot #3" }), entry("aaaaaaaaaa5", "Old film", { days: 200 }), entry("bad", "Bad id"), entry("aaaaaaaaaa6", "A Short", { short: true })), "MinoAINews");
  assert.deepEqual(v.map((x) => x.id), ["aaaaaaaaaa1", "aaaaaaaaaa6"]);
  assert.equal(v[0].title, "Robots & chips now");
  assert.deepEqual(v.map((x) => x.short), [false, true]);
  assert.deepEqual(Object.keys(v[0]).sort(), ["channel", "id", "published", "short", "thumb", "title"]);
});

test("the route reads only our two feeds, with CORS and no sign-in", () => withFetch(async () => new Response(feed(entry("aaaaaaaaaa1", "A film"))), async (seen) => {
  const r = await call("/v1/videos?channel_id=evil"), d = await r.json();
  assert.equal(r.status, 200); assert.equal(r.headers.get("access-control-allow-origin"), "https://jaemispace.com");
  assert.deepEqual(d.videos.map((v) => v.channel), ["MinoAINews", "JamiesJazzRooms"]);
  assert.equal(seen.length, 2); assert.ok(seen.every((u) => u.startsWith("https://www.youtube.com/feeds/videos.xml?channel_id=UC") && !u.includes("evil")));
}));

test("YouTube down: an empty list, kept only briefly", () => withFetch(async () => { throw new Error("down"); }, async () => {
  const r = await call("/v1/videos"); assert.equal(r.status, 200); assert.deepEqual(await r.json(), { videos: [] }); assert.equal(r.headers.get("cache-control"), "public, max-age=60");
}));

test("pictures: only films in our list, never an address from the request", () => withFetch(async (u) => u.includes("feeds") ? new Response(feed(entry("aaaaaaaaaa1", "A film"))) : u.includes("maxres") ? new Response("", { status: 404 }) : new Response(new Uint8Array([1, 2]), { headers: { "content-type": "image/jpeg" } }), async (seen) => {
  const ok = await call("/v1/videos/aaaaaaaaaa1.jpg"); assert.equal(ok.status, 200); assert.equal(ok.headers.get("content-type"), "image/jpeg");
  const n = seen.filter((u) => u.includes("ytimg")).length; assert.equal(n, 2);
  assert.equal((await call("/v1/videos/zzzzzzzzzzz.jpg")).status, 404); assert.equal(seen.filter((u) => u.includes("ytimg")).length, n);
}));
