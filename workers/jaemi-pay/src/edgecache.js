// Cloudflare's free edge cache for things we can always make again (examiner voice audio, helper answers).
// KV's free plan allows only 1,000 writes a day, and every new AI examiner line used one (Kenny got the 50% warning
// on 23 Dec 2026). The edge cache costs nothing and has no daily limit; a miss just makes the item again.
// Where there is no edge cache (the offline tests), KV is used as before.
const edge = () => (typeof caches !== "undefined" && caches.default) || null;
const url = (key) => "https://api.jaemispace.com/__cache/" + encodeURIComponent(key);

export async function cacheGet(env, key, type = "json") {
  if (env && env._cold) return null; // the one-off real-model run: always a cold answer
  const c = edge();
  if (!c) return env.JPAY ? env.JPAY.get(key, type) : null;
  const r = await c.match(url(key)).catch(() => null);
  if (!r) return null;
  return type === "arrayBuffer" ? r.arrayBuffer() : type === "json" ? r.json() : r.text();
}
export async function cachePut(env, key, value, ttl_s, contentType = "application/json") {
  if (env && env._cold) return null;
  const c = edge();
  if (!c) return env.JPAY ? env.JPAY.put(key, typeof value === "string" || value instanceof ArrayBuffer ? value : JSON.stringify(value), { expirationTtl: ttl_s }) : null;
  const body = typeof value === "string" || value instanceof ArrayBuffer ? value : JSON.stringify(value);
  await c.put(url(key), new Response(body, { headers: { "content-type": contentType, "cache-control": "public, max-age=" + ttl_s } })).catch(() => {});
}
