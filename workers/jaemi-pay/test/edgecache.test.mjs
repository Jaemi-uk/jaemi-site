// KV free plan: 1,000 writes a day. Voice audio and helper answers go to the free edge cache instead (23 Dec 2026).
import test from "node:test";
import assert from "node:assert/strict";
import { cacheGet, cachePut } from "../src/edgecache.js";

test("with an edge cache, nothing is written to KV", async () => {
  const store = new Map();
  globalThis.caches = { default: { match: async (u) => store.get(u) ? new Response(store.get(u)) : undefined, put: async (u, r) => { store.set(u, await r.arrayBuffer()); } } };
  try {
    const kv = { puts: 0, put: async () => { kv.puts++; }, get: async () => null };
    const env = { JPAY: kv };
    await cachePut(env, "tts:abc", new Uint8Array([1, 2, 3]).buffer, 60, "audio/mpeg");
    await cachePut(env, "help:x", { en: "hi" }, 60);
    assert.equal(kv.puts, 0);
    assert.deepEqual([...new Uint8Array(await cacheGet(env, "tts:abc", "arrayBuffer"))], [1, 2, 3]);
    assert.deepEqual(await cacheGet(env, "help:x", "json"), { en: "hi" });
    assert.equal(await cacheGet(env, "help:none", "json"), null);
  } finally { delete globalThis.caches; }
});
