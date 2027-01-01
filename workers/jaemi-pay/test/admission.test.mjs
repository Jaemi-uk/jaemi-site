// Jamie 26 Dec 14:59 point 2: starting a mock is ONE ledger step (account, day, month, network, free AI, voice),
// safe to retry; voice use and give-back are one step each. These checks fail on the old peek-then-take code.
import test from "node:test";
import assert from "node:assert/strict";
import { token, makeEnv, caller } from "./harness.mjs";

const env = makeEnv({ AZURE_SPEECH_KEY: "test-only", VOICE_RESERVE_CHARS: "1000", TTS_CHARS_PER_DAY: "3000", TTS_CHARS_PER_MONTH: "10000" });
const call = caller(env);
const A = (method, path, json) => call(method, path, { auth: env.ADMIN_KEY, json });
const L = env._ledger.inst;
const d = new Date().toISOString().slice(0, 10), mon = d.slice(0, 7);
const start = (t, ip, extra = {}) => call("POST", "/v1/mock/start", { auth: t, json: { course: "b1", ...extra }, headers: { "cf-connecting-ip": ip } });

test("setup", async () => { const r = await A("PUT", "/v1/admin/guard", { turnstile: false, mocks: { free: { day: 1, month: 3 } }, ip_mocks_per_day: 50, confirm_raise_cap: true }); assert.equal(r.status, 200, JSON.stringify(r.body)); });

test("two Starts at the same moment by one free learner: exactly one gets through (1 a day)", async () => {
  const t = await token("adm1", "adm1@example.com");
  const r = await Promise.all([start(t, "198.51.100.10"), start(t, "198.51.100.10"), start(t, "198.51.100.10")]);
  assert.deepEqual(r.map((x) => x.status).sort(), [200, 429, 429], JSON.stringify(r.map((x) => x.body)));
  assert.equal(L.peek({ key: `mock:day:adm1:${d}` }).n, 1);
  assert.equal(L.peek({ key: `mock:mon:adm1:${mon}` }).n, 1);
  assert.equal(L.peek({ key: "faim:" + d }).n, 1);
  assert.equal(L.peek({ key: `tts:adm1:${d}` }).n, 1000, "voice reserved once");
});

test("startMock itself, called three times at once (as Jamie's 14:59 check did): one passes", async () => {
  const { startMock } = await import("../src/guard.js");
  const req = new Request("https://api.test/v1/mock/start", { method: "POST", headers: { "cf-connecting-ip": "198.51.100.20", "user-agent": "Mozilla/5.0 Chrome/131" } });
  const user = { uid: "adm9", email: "adm9@example.com", verified: true };
  const r = await Promise.allSettled([1, 2, 3].map(() => startMock(env, req, user, { course: "b1" }, "place")));
  assert.equal(r.filter((x) => x.status === "fulfilled").length, 1, JSON.stringify(r.map((x) => x.reason && x.reason.code)));
  assert.equal(L.peek({ key: `mock:day:adm9:${d}` }).n, 1);
  assert.equal(L.peek({ key: `tts:adm9:${d}` }).n, 1000);
});

test("a retry of the same Start (same start id) gets the same mock and counts nothing more", async () => {
  const t = await token("adm2", "adm2@example.com"), sid = "start-abc-12345";
  const [a, b] = await Promise.all([start(t, "198.51.100.11", { start_id: sid }), start(t, "198.51.100.11", { start_id: sid })]);
  assert.equal(a.status, 200); assert.equal(b.status, 200);
  assert.equal(a.body.mock_pass, b.body.mock_pass);
  assert.equal(L.peek({ key: `mock:day:adm2:${d}` }).n, 1);
  assert.equal(L.peek({ key: `tts:adm2:${d}` }).n, 1000);
  assert.equal((await start(t, "198.51.100.11", { start_id: "another-start-1" })).status, 429); // a NEW start is still refused
});

test("nothing is counted when any part is full (free-AI day full): no day, month, network or voice count", async () => {
  const e2 = makeEnv({ AZURE_SPEECH_KEY: "test-only", FREE_AI_MOCKS_PER_DAY: "1" }), c2 = caller(e2), L2 = e2._ledger.inst;
  await c2("PUT", "/v1/admin/guard", { auth: e2.ADMIN_KEY, json: { turnstile: false, confirm_raise_cap: true } });
  const s = (t, ip) => c2("POST", "/v1/mock/start", { auth: t, json: { course: "b1" }, headers: { "cf-connecting-ip": ip } });
  assert.equal((await s(await token("adm3", "adm3@example.com"), "198.51.100.12")).status, 200);
  const r = await s(await token("adm4", "adm4@example.com"), "198.51.100.13");
  assert.equal(r.status, 503); assert.equal(r.body.error, "free_ai_full");
  for (const k of [`mock:day:adm4:${d}`, `mock:mon:adm4:${mon}`, `mock:ip:`, `tts:adm4:${d}`]) assert.equal(L2.peek({ key: k }).n, 0, k);
});

test("voice give-back twice at the same moment returns the unused voice once, to the day and month it came from", async () => {
  const mk = "voicetest1";
  L.take({ key: `tts:v1:${d}`, amount: 1000, limit: 1e9, ttl_s: 86400 }); L.take({ key: `tts:all:${mon}`, amount: 1000, limit: 1e9, ttl_s: 86400 });
  const m0 = L.peek({ key: `tts:all:${mon}` }).n;
  L.take({ key: "vres:" + mk, amount: 1000, limit: 1e9, ttl_s: 86400 }); L.take({ key: "vresd:" + mk, amount: Date.parse(d + "T00:00:00Z") / 86400000, limit: 1e12, ttl_s: 86400 });
  const { releaseVoice } = await import("../src/media.js");
  const r = await Promise.all([releaseVoice(env, { uid: "v1" }, mk), releaseVoice(env, { uid: "v1" }, mk)]);
  assert.deepEqual(r.sort(), [0, 1000]);
  assert.equal(L.peek({ key: `tts:v1:${d}` }).n, 0);
  assert.equal(L.peek({ key: `tts:all:${mon}` }).n, m0 - 1000);
});

test("two voice lines at once can't use the same reserved characters", async () => {
  const mk = "voicetest2", P = (await import("../src/ledger.js")).ledger(env); // through the async proxy, as the Worker calls it
  L.take({ key: "vres:" + mk, amount: 500, limit: 1e9, ttl_s: 86400 });
  const r = await Promise.all([P.useVoice({ mk, chars: 400 }), P.useVoice({ mk, chars: 400 })]);
  assert.deepEqual(r.map((x) => x.use).sort((a, b) => a - b), [100, 400]);
});

test("double Start from one page (Jamie 1 Jan): same start id = one mock; different ids on a 2-a-day account = two, and the page's cancel of the extra one gives it back", async () => {
  await A("PUT", "/v1/admin/guard", { turnstile: false, mocks: { free: { day: 2, month: 5 } }, ip_mocks_per_day: 50, confirm_raise_cap: true });
  const t = await token("dbl1", "dbl1@example.com");
  const same = await Promise.all([start(t, "198.51.100.30", { start_id: "sameid-0001" }), start(t, "198.51.100.30", { start_id: "sameid-0001" })]);
  assert.deepEqual(same.map((x) => x.status), [200, 200]); assert.equal(same[0].body.mock_pass, same[1].body.mock_pass);
  assert.equal(L.peek({ key: `mock:day:dbl1:${d}` }).n, 1, "same id counted once");
  const t2 = await token("dbl2", "dbl2@example.com");
  const two = await Promise.all([start(t2, "198.51.100.31", { start_id: "idA-000001" }), start(t2, "198.51.100.31", { start_id: "idB-000001" })]);
  assert.deepEqual(two.map((x) => x.status), [200, 200]);
  assert.equal(L.peek({ key: `mock:day:dbl2:${d}` }).n, 2);
  const c = await call("POST", "/v1/mock/cancel", { auth: t2, json: { course: "b1", reason: "service" }, headers: { "x-jaemi-mock-pass": two[1].body.mock_pass, "cf-connecting-ip": "198.51.100.31" } });
  assert.equal(c.status, 200, JSON.stringify(c.body)); assert.equal(c.body.refunded, true, JSON.stringify(c.body));
  assert.equal(L.peek({ key: `mock:day:dbl2:${d}` }).n, 1, "extra one given back");
  await A("PUT", "/v1/admin/guard", { turnstile: false, mocks: { free: { day: 1, month: 3 } }, ip_mocks_per_day: 50, confirm_raise_cap: true });
});
