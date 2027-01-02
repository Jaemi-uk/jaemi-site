// jaemi-pay.js JaemiPay.speech (B1 thread 2 Jan): raw body + headers, {status, body} on any HTTP reply, rejects only on network/abort.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const src = readFileSync(new URL("../../../assets/jaemi-pay.js", import.meta.url), "utf8");
const m = src.match(/\n    async speech\(blob, meta = \{\}, signal\) \{[\s\S]*?\n    \},\n/);
function make(fetchImpl, { token = "tok", live = true } = {}) {
  const body = m[0].trim().replace(/^async speech/, "async function speech").replace(/\},$/, "}");
  return new Function("idToken", "API", "mockLive", "MOCK", "fetch", body + "\nreturn speech;")(async () => token, "https://api.test/v1", () => live, { pass: "PASS123" }, fetchImpl);
}
test("speech(): posts the blob raw with the agreed headers; mock pass only in a mock", async () => {
  assert.ok(m, "speech() found");
  let seen; const blob = new Blob([new Uint8Array(10)], { type: "audio/mp4" });
  const sp = make(async (u, o) => { seen = { u, o }; return { status: 200, json: async () => ({ text: "hi" }) }; });
  assert.deepEqual(await sp(blob, { type: "audio/mp4", ms: 4200.4, attempt: "l3s2b1:1", lesson: "l3", context: "lesson", token: "ab12" }), { status: 200, body: { text: "hi" } });
  assert.equal(seen.u, "https://api.test/v1/b1/speech"); assert.equal(seen.o.method, "POST"); assert.equal(seen.o.body, blob);
  assert.deepEqual(seen.o.headers, { authorization: "Bearer tok", "content-type": "audio/mp4", "x-jaemi-ms": "4200", "x-jaemi-attempt": "l3s2b1:1", "x-jaemi-lesson": "l3", "x-jaemi-speech-token": "ab12", "x-jaemi-context": "lesson" });
  await sp(blob, { ms: 5000, attempt: "t4:1", context: "mock" }); assert.equal(seen.o.headers["x-jaemi-mock-pass"], "PASS123");
});
test("speech(): 4xx/5xx resolve; network failure and abort reject; signed out = 401 without a call", async () => {
  const blob = new Blob([new Uint8Array(4)]);
  assert.deepEqual(await make(async () => ({ status: 503, json: async () => ({ error: "try_again" }) }))(blob, {}), { status: 503, body: { error: "try_again" } });
  assert.deepEqual(await make(async () => ({ status: 502, json: async () => { throw new Error("html"); } }))(blob, {}), { status: 502, body: {} });
  await assert.rejects(make(async () => { throw new TypeError("network"); })(blob, {}));
  const ac = new AbortController(); ac.abort();
  await assert.rejects(make((u, o) => new Promise((_, rej) => { if (o.signal.aborted) rej(new DOMException("a", "AbortError")); }))(blob, {}, ac.signal));
  let called = 0; assert.deepEqual(await make(async () => { called++; }, { token: null })(blob, {}), { status: 401, body: { error: "sign_in" } }); assert.equal(called, 0);
});
