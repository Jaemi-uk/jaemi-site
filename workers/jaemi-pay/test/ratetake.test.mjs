import test from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./harness.mjs";

test("rateTake is a rolling window: 18 in any 60 s, never 18 + 18 across a minute boundary", () => {
  const L = makeEnv()._ledger.inst, k = { key: "tts:rate", limit: 18, window_ms: 60000 };
  for (let i = 0; i < 18; i++) assert.equal(L.rateTake({ ...k, now_ms: 59000 + i * 10 }).ok, true);
  const r = L.rateTake({ ...k, now_ms: 60500 }); // just after the clock minute: still refused
  assert.equal(r.ok, false); assert.equal(r.wait_ms, 59000 + 60000 - 60500);
  assert.equal(L.rateTake({ ...k, now_ms: 119000 }).ok, true, "the oldest has left the window");
  assert.equal(L.rateTake({ ...k, now_ms: 119001 }).ok, false);
  assert.equal(L.rateTake({ key: "other", limit: 1, window_ms: 1000, now_ms: 1 }).ok, true, "keys are separate");
});
