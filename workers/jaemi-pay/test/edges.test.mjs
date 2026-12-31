// Jamie 26 Dec 16:00 points 1-2 and Jaemi 16:04: midnight and month ends, late results after a mock ended, one model per mock.
import test from "node:test";
import assert from "node:assert/strict";
import { makeEnv, lastAI } from "./harness.mjs";
import { runChain } from "../src/ai.js";

const D1 = "2026-12-26", D2 = "2026-12-27", n = (L, k) => L.peek({ key: k }).n;
const reserve = (L, mk, day, amount) => L.admitMock({ uid: "e-" + mk, pass: "p" + mk, mk, passKey: "pass:x:" + mk, d: day, ttl_s: 3600, now_s: 1, kMon: "mock:mon:e-" + mk + ":x", kDay: "mock:day:e-" + mk + ":" + day, mon: 9, day: 9, ip: 9, units: { amount, day, poolLimit: 7000, dayLimit: 8500, buffer: 1000 } });

test("past midnight UTC a running mock's reservation moves to the new day, inside the new day's limits", () => {
  const L = makeEnv()._ledger.inst;
  assert.equal(reserve(L, "m1", D1, 300).ok, true);
  assert.equal(n(L, `waiu:mock:${D1}`), 300);
  const r = L.drawUnits({ mk: "m1", amount: 20, day: D2, poolLimit: 7000, dayLimit: 8500 });
  assert.equal(r.ok, true); assert.equal(r.day, D2); assert.equal(r.fromRes, 20);
  assert.equal(n(L, `waiu:mock:${D1}`), 0, "old day given back");
  assert.equal(n(L, `waiu:mock:${D2}`), 300, "new day holds the rest of the reservation (280) + this call (20)");
  // a full new day: the reservation can't move, and the call is refused rather than crossing the day's limit
  const L2 = makeEnv()._ledger.inst; reserve(L2, "m2", D1, 300);
  L2.takeUnits({ pool: "mock", day: D2, amount: 8500, poolLimit: 1e9, dayLimit: 1e9 });
  assert.equal(L2.drawUnits({ mk: "m2", amount: 20, day: D2, poolLimit: 7000, dayLimit: 8500 }).ok, false);
  assert.equal(n(L2, `waiu:all:${D2}`), 8500, "never past the new day's total");
});

test("a result that arrives after the mock ended goes back to the day's pool, never to the ended mock, and only once", () => {
  const L = makeEnv()._ledger.inst;
  reserve(L, "m3", D1, 300);
  const r = L.drawUnits({ mk: "m3", amount: 100, day: D1, poolLimit: 7000, dayLimit: 8500 });
  assert.equal(L.releaseUnits({ mk: "m3" }).left, 200);
  assert.equal(n(L, `waiu:mock:${D1}`), 100);
  L.settleMockUnits({ mk: "m3", day: D1, booked: 100, real: 13, fromRes: r.fromRes });
  assert.equal(n(L, `waiu:mock:${D1}`), 13, "only the real use stays booked");
  assert.equal(n(L, "mres:m3"), 0, "nothing revived on the ended mock");
  assert.equal(L.releaseUnits({ mk: "m3" }).left, 0);
  assert.equal(n(L, `waiu:mock:${D1}`), 13);
});

test("voice: a failed line after the mock ended goes back to the day and month; past the month end the reservation moves", () => {
  const L = makeEnv()._ledger.inst, mk = "v1";
  reserve(L, "v0", D1, 0);
  L.admitMock({ uid: "u", pass: "pv", mk, passKey: "pass:u:v", d: "2026-12-31", ttl_s: 3600, now_s: 1, kMon: "km", kDay: "kd", mon: 9, day: 9, ip: 9, voice: { chars: 1000, dayKey: "tts:u:2026-12-31", dayLimit: 3000, monKey: "tts:all:2026-12", monLimit: 300000 } });
  const u = L.useVoice({ mk, chars: 200, day: "2027-01-01", month: "2027-01", monLimit: 300000 });
  assert.equal(u.use, 200);
  assert.equal(n(L, "tts:all:2026-12"), 0, "December given back");
  assert.equal(n(L, "tts:all:2027-01"), 1000, "January holds the reservation");
  L.releaseVoice({ mk, uid: "u" });
  L.unuseVoice({ mk, chars: 200, uid: "u", day: "2027-01-01" });
  assert.equal(n(L, "vres:" + mk), 0, "nothing revived on the ended mock");
  assert.equal(n(L, "tts:all:2027-01"), 0, "the failed line's characters given back to January");
});

test("one model for the whole mock: after a real failure moves it to the second model, it stays there", async () => {
  const env = makeEnv(); const slot = "anthropic:claude-haiku-5-5, workers-ai:@cf/google/gemma-4-26b-a4b-it";
  const S = { type: "object", additionalProperties: false, properties: { say: { type: "string" } }, required: ["say"] };
  env.AI.run = async () => ({ choices: [{ message: { content: '{"say":"Hi."}' }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 3 } });
  globalThis.aiFailNext = 1; // Claude has one real failure (503) on the first turn
  await runChain(env, slot, { tier: "paid", kind: "turn", mock: "pin1" }, "s", "u", S, 50, "low");
  const a0 = lastAI.length, w0 = env.AI.calls ? env.AI.calls.length : 0;
  await runChain(env, slot, { tier: "paid", kind: "turn", mock: "pin1" }, "s", "u", S, 50, "low");
  assert.equal(lastAI.length, a0, "Claude not asked again in this mock");
  // a different mock starts on the first model again
  await runChain(env, slot, { tier: "paid", kind: "turn", mock: "pin2" }, "s", "u", S, 50, "low");
  assert.equal(lastAI.length, a0 + 1);
});

test("capacity with the live settings: 21 free mocks a day start, the 22nd is refused kindly, each can finish", () => {
  const L = makeEnv()._ledger.inst; let ok = 0;
  for (let i = 0; i < 25; i++) { const r = L.admitMock({ uid: "c" + i, pass: "pc" + i, mk: "mc" + i, passKey: "pass:c:" + i, d: D1, ttl_s: 3600, now_s: 1, kMon: "km" + i, kDay: "kd" + i, mon: 9, day: 9, ip: 99, faim: { limit: 25 }, units: { amount: 300, day: D1, poolLimit: 7500, dayLimit: 9000, buffer: 1000 } }); if (r.ok) ok++; else assert.equal(r.why, "free_ai"); }
  assert.equal(ok, 21);
  // every started mock can still use its whole 300, and the buffer lets one run over by a few calls
  for (let i = 0; i < 21; i++) assert.equal(L.drawUnits({ mk: "mc" + i, amount: 300, day: D1, poolLimit: 7500, dayLimit: 9000 }).ok, true);
  assert.equal(L.drawUnits({ mk: "mc0", amount: 200, day: D1, poolLimit: 7500, dayLimit: 9000 }).ok, true, "over its reservation: from the buffer");
});

test("a free-only course puts every learner with access (reviewers, grants, the owner) on the free-place route", async () => {
  const { learnerTier } = await import("../src/guard.js");
  const env = makeEnv(); const L = env._ledger.inst;
  L.grant({ uid: "rev1", courses: ["b1"], note: "reviewer", actor: "t" });
  assert.equal(await learnerTier(env, "rev1", "b1"), "paid");
  env.FREE_ONLY_COURSES = "b1";
  assert.equal(await learnerTier(env, "rev1", "b1"), "place");
  assert.equal(await learnerTier(env, "nobody", "b1"), "free");
});

test("test accounts get 3 mocks a day until the set date; learners keep 1; past the date everyone is back to normal", async () => {
  const { mockAllowance } = await import("../src/guard.js");
  const env = makeEnv(); const L = env._ledger.inst, req = new Request("https://x/", { headers: { "cf-connecting-ip": "203.0.113.9" } });
  L.grant({ uid: "rv", courses: ["b1"], reviewer: true, actor: "t" });
  const day = new Date().toISOString().slice(0, 10);
  env.TEST_MOCKS_PER_DAY = "3"; env.TEST_MOCKS_UNTIL = day;
  assert.equal((await mockAllowance(env, req, { uid: "rv" }, "place")).mocks_per_day, 3);
  assert.equal((await mockAllowance(env, req, { uid: "learner" }, "place")).mocks_per_day, 1);
  env.TEST_MOCKS_UNTIL = "2026-01-01";
  assert.equal((await mockAllowance(env, req, { uid: "rv" }, "place")).mocks_per_day, 1);
});

test("Workers AI: an answer cut off at max_tokens fails even if it parses (Jamie 19:59)", async () => {
  const env = makeEnv();
  env.AI.run = async () => ({ choices: [{ message: { content: '{"say":"Hi."}' }, finish_reason: "length" }], usage: { prompt_tokens: 10, completion_tokens: 50 } });
  const S = { type: "object", properties: { say: { type: "string" } }, required: ["say"] };
  await assert.rejects(runChain(env, "workers-ai:@cf/google/gemma-4-26b-a4b-it", { tier: "free", kind: "help" }, "s", "u", S, 50, "low"), (e) => e.code === "ai_max_tokens");
});

test("reload mid-mock: given back once per UK day whatever the turns, never after a report; then the normal rule", async () => {
  const { makeEnv: mk2, caller, token } = await import("./harness.mjs");
  const env = mk2(), call = caller(env), t = await token("rl1", "rl1@example.com"), ip = { "cf-connecting-ip": "198.51.100.61" };
  env.TEST_MOCKS_PER_DAY = "5"; env.TEST_MOCKS_UNTIL = new Date().toISOString().slice(0, 10); env.JPAY.put("tester:rl1", "1");
  const L = env._ledger.inst; L.grant({ uid: "rl1", courses: ["b1"], actor: "t" }); env.FREE_ONLY_COURSES = "b1"; // a place learner: 80 turns a day
  const run = async (turns, reason) => {
    const s = (await call("POST", "/v1/mock/start", { auth: t, json: {}, headers: ip })).body; assert.ok(s.mock_pass, JSON.stringify(s));
    const h = { ...ip, "x-jaemi-mock-pass": s.mock_pass };
    for (let i = 0; i < turns; i++) await call("POST", "/v1/examiner/turn", { auth: t, json: { said: "I like cooking because it is fun", phase: 1 }, headers: h });
    return (await call("POST", "/v1/mock/cancel", { auth: t, json: { reason }, headers: h })).body;
  };
  const r1 = await run(6, "reload"); assert.equal(r1.turns, 6); assert.equal(r1.refunded, true, "first reload of the day: given back");
  assert.equal((await run(6, "reload")).refunded, false, "second reload: normal rule (over 3 turns counts)");
  assert.equal((await run(2, "reload")).refunded, true, "3 turns or fewer: always given back");
});

test("a mock our service failed, then left without a cancel, is given back by the next status after 5 quiet minutes; once", async () => {
  const { makeEnv: mk3, caller, token } = await import("./harness.mjs");
  const env = mk3(), call = caller(env), t = await token("mf1", "mf1@example.com"), ip = { "cf-connecting-ip": "198.51.100.71" };
  const L = env._ledger.inst; L.grant({ uid: "mf1", courses: ["b1"], actor: "t" }); env.FREE_ONLY_COURSES = "b1";
  const s = (await call("POST", "/v1/mock/start", { auth: t, json: {}, headers: ip })).body; assert.ok(s.mock_pass);
  assert.equal(s.mocks_left_today, 0);
  const h = { ...ip, "x-jaemi-mock-pass": s.mock_pass };
  env.AI.run = async () => { throw new Error("upstream 500"); };
  const r = await call("POST", "/v1/examiner/turn", { auth: t, json: { said: "I like cooking because it is fun", phase: 1 }, headers: h });
  assert.ok(r.status >= 500, String(r.status));
  // tab closed. Straight away: still counted (it may still be running)
  assert.equal((await call("GET", "/v1/mock/status", { auth: t, headers: ip })).body.mocks_left_today, 0);
  L.run("UPDATE mock_fail SET t = t - 400000");
  assert.equal((await call("GET", "/v1/mock/status", { auth: t, headers: ip })).body.mocks_left_today, 1, "given back");
  const { sha256hex } = await import("../src/sha256.js");
  assert.equal(L.peek({ key: "pass:mf1:" + sha256hex(s.mock_pass) }).n, 0, "its pass ended");
  assert.equal((await call("GET", "/v1/mock/status", { auth: t, headers: ip })).body.mocks_left_today, 1, "only once");
});

// Jamie 26 Dec 22:01: healthy dialogue, voice-only failure (Azure 502, or the voice allowance used up), no cancel, re-entry
// after 5 minutes: exactly one attempt back, voice + AI reservations released, never twice, a completed result never revoked.
async function voiceFailCase(how, finish) {
  const { makeEnv: mk3, caller, token } = await import("./harness.mjs");
  const { sha256hex } = await import("../src/sha256.js");
  const uid = "vf-" + how + (finish ? "-done" : "");
  const env = mk3(), call = caller(env), t = await token(uid, uid + "@example.com"), ip = { "cf-connecting-ip": "198.51.100.72" };
  const L = env._ledger.inst; L.grant({ uid, courses: ["b1"], actor: "t" }); env.FREE_ONLY_COURSES = "b1";
  env.AZURE_SPEECH_KEY = "az-test"; env.TTS_RETRY_MS = "0"; env.TTS_RETRY_PACE_MS = "0";
  const s = (await call("POST", "/v1/mock/start", { auth: t, json: {}, headers: ip })).body; assert.ok(s.mock_pass, JSON.stringify(s));
  if (how === "used-up") { env.TTS_CHARS_PER_MONTH = "1"; env.VOICE_RESERVE_CHARS = "0"; L.run("DELETE FROM counters WHERE k LIKE 'vres%'"); }
  assert.equal(s.mocks_left_today, 0);
  const h = { ...ip, "x-jaemi-mock-pass": s.mock_pass }, mk = (await import("../src/guard.js")).mockKeyOf(s.mock_pass);
  const real = globalThis.fetch, azure = [];
  globalThis.fetch = async (url, init) => { if (/tts\.speech\.microsoft\.com/.test(String(url))) { azure.push(1); return new Response("bad gateway", { status: 502 }); } return real(url, init); };
  try {
    for (const said of ["I like cooking because it is quick", "I usually cook pasta at the weekend", "My mother taught me when I was young", "I would like to learn Thai food"]) {
      const r = await call("POST", "/v1/examiner/turn", { auth: t, json: { said, phase: 1 }, headers: h });
      assert.equal(r.status, 200, "healthy dialogue: " + JSON.stringify(r.body));
    }
    const v = await call("POST", "/v1/mock/tts", { auth: t, json: { text: "Thank you. Now let's talk about your hobby.", voice: "m" }, headers: h });
    assert.ok(v.status >= 400, "voice failed: " + v.status);
    if (how === "used-up") assert.equal(azure.length, 0, "used-up allowance never calls Azure");
    assert.ok(L.peek({ key: "mvx:" + mk }).n > 0);
    if (finish) { const rep = await call("POST", "/v1/examiner/report", { auth: t, json: { hist: [], phase: 2 }, headers: h }); assert.equal(rep.status, 200, "report"); assert.ok(!rep.body.mock_given_back, "a report after a voice failure counts"); }
  } finally { globalThis.fetch = real; }
  // tab closed, no cancel. At once: still counted (unless the report already gave it back)
  assert.equal((await call("GET", "/v1/mock/status", { auth: t, headers: ip })).body.mocks_left_today, 0);
  L.run("UPDATE mock_fail SET t = t - 400000");
  const back = finish ? 0 : 1;
  for (let i = 0; i < 3; i++) assert.equal((await call("GET", "/v1/mock/status", { auth: t, headers: ip })).body.mocks_left_today, back, "status " + i);
  assert.equal(L.one("SELECT COUNT(*) AS n FROM mock_fail").n, 0, "queue emptied");
  const d = new Date().toISOString().slice(0, 10);
  assert.equal(L.peek({ key: `mock:mon:${uid}:${d.slice(0, 7)}` }).n, back ? 0 : 1, back ? "given back exactly once (month count 0, not below)" : "still counted");
  if (finish) assert.ok(L.peek({ key: "mr:" + mk }).n > 0, "the result stands");
  if (!finish) {
    assert.equal(L.peek({ key: "pass:" + uid + ":" + sha256hex(s.mock_pass) }).n, 0, "pass ended");
    assert.ok(L.peek({ key: "mend:" + mk }).n > 0, "AI units released");
    assert.ok(L.peek({ key: "vend:" + mk }).n > 0, "voice released");
  }
}
test("voice-only failure (Azure 502), tab closed, no cancel: one attempt back after 5 quiet minutes, never twice", () => voiceFailCase("502"));
test("voice allowance used up, tab closed, no cancel: one attempt back after 5 quiet minutes, never twice", () => voiceFailCase("used-up"));
test("voice failed but the mock got its result: it counts, nothing gives it back later", () => voiceFailCase("502", true));

// B1 thread 27 Dec 00:29: the page stops only when no sound can play at all, with ONE cancel("service").
async function serviceStop(serverSaw, extra) {
  const { makeEnv: mk3, caller, token } = await import("./harness.mjs");
  const { sha256hex } = await import("../src/sha256.js");
  const uid = "ss-" + (serverSaw ? "saw" : "blind") + (extra || "");
  const env = mk3(), call = caller(env), t = await token(uid, uid + "@example.com"), ip = { "cf-connecting-ip": "198.51.100.73" };
  const L = env._ledger.inst; L.grant({ uid, courses: ["b1"], actor: "t" }); env.FREE_ONLY_COURSES = "b1";
  env.AZURE_SPEECH_KEY = "az-test"; env.TTS_RETRY_MS = "0"; env.TTS_RETRY_PACE_MS = "0";
  const s = (await call("POST", "/v1/mock/start", { auth: t, json: {}, headers: ip })).body; assert.ok(s.mock_pass);
  const h = { ...ip, "x-jaemi-mock-pass": s.mock_pass }, mk = (await import("../src/guard.js")).mockKeyOf(s.mock_pass);
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => /tts\.speech\.microsoft\.com/.test(String(url)) ? new Response("x", { status: 502 }) : real(url, init);
  try {
    for (const said of ["I like cooking because it is quick", "I usually cook pasta at the weekend", "My mother taught me when I was young", "I would like to learn Thai food", "I cook for my friends too"])
      assert.equal((await call("POST", "/v1/examiner/turn", { auth: t, json: { said, phase: 1 }, headers: h })).status, 200);
    if (serverSaw) assert.ok((await call("POST", "/v1/mock/tts", { auth: t, json: { text: "Thank you.", voice: "m" }, headers: h })).status >= 400);
  } finally { globalThis.fetch = real; }
  return { env, call, t, ip, h, L, uid, mk, pass: s.mock_pass, sha256hex };
}
test("cancel('service') after 5 turns, voice failure seen by the server: one attempt back, reservations released, never twice", async () => {
  const c = await serviceStop(true);
  const r = (await c.call("POST", "/v1/mock/cancel", { auth: c.t, json: { reason: "service" }, headers: c.h })).body;
  assert.equal(r.refunded, true); assert.equal(r.mocks_left_today, 1);
  assert.ok(c.L.peek({ key: "mend:" + c.mk }).n > 0 && c.L.peek({ key: "vend:" + c.mk }).n > 0, "AI + voice released");
  c.L.run("UPDATE mock_fail SET t = t - 400000");
  for (let i = 0; i < 3; i++) assert.equal((await c.call("GET", "/v1/mock/status", { auth: c.t, headers: c.ip })).body.mocks_left_today, 1);
  const d = new Date().toISOString().slice(0, 10);
  assert.equal(c.L.peek({ key: `mock:mon:${c.uid}:${d.slice(0, 7)}` }).n, 0, "exactly once");
  const again = (await c.call("POST", "/v1/mock/cancel", { auth: c.t, json: { reason: "service" }, headers: c.h })).body;
  assert.equal(again.refunded, false, "a repeated cancel never credits twice"); assert.equal(again.settled, true); assert.equal(again.mocks_left_today, 1);
});
test("cancel('service') the server didn't see (browser plays no sound): given back once a UK day, like a reload", async () => {
  const c = await serviceStop(false);
  const r = (await c.call("POST", "/v1/mock/cancel", { auth: c.t, json: { reason: "service" }, headers: c.h })).body;
  assert.equal(r.refunded, true);
});
test("a mock cancelled without a give-back is not given back later by the 5-minute recovery", async () => {
  const c = await serviceStop(true, "-used");
  const ukDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date());
  c.L.take({ key: `mreload:${c.uid}:${ukDay}`, limit: 1, ttl_s: 86400 }); // today's reload give-back already used
  c.L.run("DELETE FROM counters WHERE k = ?", "mvx:" + c.mk); // and not a server-seen failure
  const r = (await c.call("POST", "/v1/mock/cancel", { auth: c.t, json: { reason: "reload" }, headers: c.h })).body;
  assert.equal(r.refunded, false);
  c.L.run("UPDATE mock_fail SET t = t - 400000");
  assert.equal((await c.call("GET", "/v1/mock/status", { auth: c.t, headers: c.ip })).body.mocks_left_today, 0, "still counted");
});

// Jamie 27 Dec 02:57: a cancel the page saved is sent again later (same tab after a reload, a new tab, after the pass
// expired); a late voice failure after the cancel can't put the mock back in the queue or credit it twice.
test("a saved cancel sent again after the pass expired still settles once; a repeat answers settled", async () => {
  const c = await serviceStop(false, "-late");
  c.L.run("DELETE FROM counters WHERE k = ?", "pass:" + c.uid + ":" + c.sha256hex(c.pass)); // the 3-hour pass has expired
  const r = (await c.call("POST", "/v1/mock/cancel", { auth: c.t, json: { reason: "reload" }, headers: c.h })).body;
  assert.equal(r.refunded, true, JSON.stringify(r)); assert.equal(r.mocks_left_today, 1);
  const again = (await c.call("POST", "/v1/mock/cancel", { auth: c.t, json: { reason: "reload" }, headers: c.h })).body;
  assert.equal(again.refunded, false); assert.equal(again.settled, true); assert.equal(again.mocks_left_today, 1);
  const { token } = await import("./harness.mjs"); const other = await token("someone-else", "else@example.com");
  assert.equal((await c.call("POST", "/v1/mock/cancel", { auth: other, json: { reason: "reload" }, headers: c.h })).status, 403, "another account can't use the pass");
});
test("no-sound stop with today's reload give-back used: one more a month; after that answered (counted), nothing later gives it back", async () => {
  const c0 = await serviceStop(false, "-mon");
  const ukDay0 = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date());
  c0.L.take({ key: `mreload:${c0.uid}:${ukDay0}`, limit: 1, ttl_s: 86400 });
  assert.equal((await c0.call("POST", "/v1/mock/cancel", { auth: c0.t, json: { reason: "service" }, headers: c0.h })).body.refunded, true, "the month's one extra");
  const c = await serviceStop(false, "-used2");
  const ukDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date());
  c.L.take({ key: `mreload:${c.uid}:${ukDay}`, limit: 1, ttl_s: 86400 }); c.L.take({ key: `mserv:${c.uid}:${ukDay.slice(0, 7)}`, limit: 1, ttl_s: 86400 });
  const r = (await c.call("POST", "/v1/mock/cancel", { auth: c.t, json: { reason: "service" }, headers: c.h })).body;
  assert.equal(r.refunded, false); assert.equal(r.mocks_left_today, 0);
  c.L.run("UPDATE mock_fail SET t = t - 400000");
  assert.equal((await c.call("GET", "/v1/mock/status", { auth: c.t, headers: c.ip })).body.mocks_left_today, 0);
});
test("a live voice failure arriving after the cancel doesn't bring a settled mock back or credit it twice", async () => {
  for (const reloadUsed of [false, true]) {
    const c = await serviceStop(false, reloadUsed ? "-tts2" : "-tts1");
    if (reloadUsed) { const ukDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date()); c.L.take({ key: `mreload:${c.uid}:${ukDay}`, limit: 1, ttl_s: 86400 }); }
    const r = (await c.call("POST", "/v1/mock/cancel", { auth: c.t, json: { reason: "reload" }, headers: c.h })).body;
    assert.equal(r.refunded, !reloadUsed);
    // the voice request that was still in flight fails now
    assert.equal(c.L.noteMockFail({ mk: c.mk, uid: c.uid, passKey: "pass:" + c.uid + ":" + c.sha256hex(c.pass) }), false);
    assert.equal(c.L.one("SELECT COUNT(*) AS n FROM mock_fail").n, 0);
    c.L.run("UPDATE mock_fail SET t = t - 400000");
    for (let i = 0; i < 2; i++) assert.equal((await c.call("GET", "/v1/mock/status", { auth: c.t, headers: c.ip })).body.mocks_left_today, reloadUsed ? 0 : 1);
    const d = new Date().toISOString().slice(0, 10);
    assert.equal(c.L.peek({ key: `mock:mon:${c.uid}:${d.slice(0, 7)}` }).n, reloadUsed ? 1 : 0, "never credited twice");
  }
});
test("a Worker cut off in the middle of a cancel leaves nothing half done: the retry settles it fully, once", async () => {
  const c = await serviceStop(true, "-cut");
  const orig = c.L.refundMock.bind(c.L); let cut = true;
  c.L.refundMock = (a) => { if (cut) throw new Error("worker interrupted"); return orig(a); };
  const r1 = await c.call("POST", "/v1/mock/cancel", { auth: c.t, json: { reason: "service" }, headers: c.h });
  assert.ok(r1.status >= 500, "first try fails: " + r1.status);
  assert.equal(c.L.peek({ key: "mcx:" + c.mk }).n, 0, "not marked settled");
  assert.equal(c.L.peek({ key: "vend:" + c.mk }).n, 0, "voice not half released");
  assert.equal(c.L.peek({ key: "pass:" + c.uid + ":" + c.sha256hex(c.pass) }).n, 1, "pass still live");
  cut = false;
  const r2 = (await c.call("POST", "/v1/mock/cancel", { auth: c.t, json: { reason: "service" }, headers: c.h })).body;
  assert.equal(r2.refunded, true, JSON.stringify(r2)); assert.ok(!r2.settled);
  assert.ok(c.L.peek({ key: "vend:" + c.mk }).n > 0 && c.L.peek({ key: "mend:" + c.mk }).n > 0, "released");
  const r3 = (await c.call("POST", "/v1/mock/cancel", { auth: c.t, json: { reason: "service" }, headers: c.h })).body;
  assert.equal(r3.settled, true); assert.equal(r3.refunded, false); assert.equal(r3.mocks_left_today, 1);
});

// Jamie 29 Dec 14:59: a retry or late duplicate of a turn (same turn id) or of a report never runs the AI or settles twice.
async function onceSetup(tag) {
  const { makeEnv: mk3, caller, token } = await import("./harness.mjs");
  const env = mk3(), call = caller(env), uid = "once-" + tag, t = await token(uid, uid + "@example.com"), ip = { "cf-connecting-ip": "198.51.100.74" };
  const L = env._ledger.inst; L.grant({ uid, courses: ["b1"], actor: "t" }); env.FREE_ONLY_COURSES = "b1"; env.ONCE_WAIT_MS = "3000";
  const s = (await call("POST", "/v1/mock/start", { auth: t, json: {}, headers: ip })).body;
  const h = { ...ip, "x-jaemi-mock-pass": s.mock_pass };
  const run0 = env.AI.run.bind(env.AI); let n = 0, gate = null;
  env.AI.run = async (...a) => { n++; if (gate) await gate; return run0(...a); };
  return { env, call, t, ip, h, L, uid, calls: () => n, setGate: (g) => { gate = g; } };
}
test("the same turn id sent twice: one AI call, the second gets the first answer", async () => {
  const c = await onceSetup("seq");
  const j = { said: "I like cooking because it is quick", phase: 1, turn_id: "turn-0001" };
  const a = await c.call("POST", "/v1/examiner/turn", { auth: c.t, json: j, headers: c.h }); assert.equal(a.status, 200);
  const n1 = c.calls(); assert.ok(n1 >= 1);
  const b = await c.call("POST", "/v1/examiner/turn", { auth: c.t, json: j, headers: c.h });
  assert.equal(b.status, 200); assert.equal(b.body.repeat, true); assert.equal(c.calls(), n1, "no second AI call");
  assert.equal(b.body.say, a.body.say);
  const other = await c.call("POST", "/v1/examiner/turn", { auth: c.t, json: { ...j, turn_id: "turn-0002" }, headers: c.h });
  assert.equal(other.status, 200); assert.ok(!other.body.repeat); assert.ok(c.calls() > n1, "a new turn id is a new turn");
});
test("a late duplicate while the first is still running waits for it: still one AI call", async () => {
  const c = await onceSetup("race");
  let open; c.setGate(new Promise((r) => { open = r; }));
  const j = { said: "I usually cook pasta at the weekend", phase: 1, turn_id: "turn-race1" };
  const p1 = c.call("POST", "/v1/examiner/turn", { auth: c.t, json: j, headers: c.h });
  await new Promise((r) => setTimeout(r, 50));
  const p2 = c.call("POST", "/v1/examiner/turn", { auth: c.t, json: j, headers: c.h });
  await new Promise((r) => setTimeout(r, 400)); open(); c.setGate(null);
  const [a, b] = await Promise.all([p1, p2]);
  assert.equal(a.status, 200); assert.equal(b.status, 200); assert.equal(b.body.repeat, true);
  assert.equal(c.calls(), 1, "one AI call for both");
});
test("a duplicate that waits too long gets a quiet 'still working' (409), no AI call; a failed first run can be retried", async () => {
  const c = await onceSetup("busy");
  c.env.ONCE_WAIT_MS = "200";
  let open; c.setGate(new Promise((r) => { open = r; }));
  const j = { said: "My mother taught me when I was young", phase: 1, turn_id: "turn-busy1" };
  const p1 = c.call("POST", "/v1/examiner/turn", { auth: c.t, json: j, headers: c.h });
  await new Promise((r) => setTimeout(r, 50));
  const b = await c.call("POST", "/v1/examiner/turn", { auth: c.t, json: j, headers: c.h });
  assert.equal(b.status, 409); assert.equal(b.body.error, "turn_busy"); assert.equal(c.calls(), 1);
  open(); c.setGate(null); assert.equal((await p1).status, 200);
  // a run that fails is dropped, so the retry runs again
  const run1 = c.env.AI.run; let fail = true;
  c.env.AI.run = async (...a) => { if (fail) { fail = false; throw new Error("upstream 500"); } return run1(...a); };
  const j2 = { said: "I would like to learn Thai food", phase: 1, turn_id: "turn-fail1" };
  const f = await c.call("POST", "/v1/examiner/turn", { auth: c.t, json: j2, headers: c.h }); assert.ok(f.status >= 500 || f.status === 200);
  const r = await c.call("POST", "/v1/examiner/turn", { auth: c.t, json: j2, headers: c.h }); assert.equal(r.status, 200);
});
test("the same report sent twice (first answer lost): one settlement, the mock is never given back twice", async () => {
  const c = await onceSetup("rep");
  for (const said of ["I like cooking because it is quick", "I usually cook pasta at the weekend", "My mother taught me when I was young", "I would like to learn Thai food"])
    assert.equal((await c.call("POST", "/v1/examiner/turn", { auth: c.t, json: { said, phase: 1 }, headers: c.h })).status, 200);
  const mk = (await import("../src/guard.js")).mockKeyOf(c.h["x-jaemi-mock-pass"]);
  c.L.take({ key: "mfx:" + mk, limit: 1e9, ttl_s: 86400 }); // a failure on record: the report gives it back
  const body = { history: [{ r: "c", p: 1, t: "I like cooking" }], phase: 2 };
  const r1 = await c.call("POST", "/v1/examiner/report", { auth: c.t, json: body, headers: c.h });
  assert.equal(r1.status, 200); assert.equal(r1.body.mock_given_back, true);
  const r2 = await c.call("POST", "/v1/examiner/report", { auth: c.t, json: body, headers: c.h });
  assert.equal(r2.status, 200); assert.equal(r2.body.repeat, true); assert.ok(!r2.body.mock_given_back);
  const d = new Date().toISOString().slice(0, 10);
  assert.equal(c.L.peek({ key: `mock:mon:${c.uid}:${d.slice(0, 7)}` }).n, 0, "given back once, never below");
});

// Jamie 29 Dec 19:05: a Start whose answer never reached the page (or a mock left at once without a cancel) is given
// back after 20 quiet minutes, once; a mock that went past 3 turns stays counted.
test("a Start answer lost on the way: the mock is given back after 20 quiet minutes, once; a later cancel answers settled", async () => {
  const { makeEnv: mk3, caller, token } = await import("./harness.mjs");
  const env = mk3(), call = caller(env), uid = "lost-start", t = await token(uid, uid + "@example.com"), ip = { "cf-connecting-ip": "198.51.100.75" };
  const L = env._ledger.inst; L.grant({ uid, courses: ["b1"], actor: "t" }); env.FREE_ONLY_COURSES = "b1";
  const s = (await call("POST", "/v1/mock/start", { auth: t, json: { start_id: "start-lost-1" }, headers: ip })).body; assert.ok(s.mock_pass);
  // the page never got it; the same start id again gets the SAME pass and counts nothing more
  const s2 = (await call("POST", "/v1/mock/start", { auth: t, json: { start_id: "start-lost-1" }, headers: ip })).body;
  assert.equal(s2.mock_pass, s.mock_pass);
  assert.equal((await call("GET", "/v1/mock/status", { auth: t, headers: ip })).body.mocks_left_today, 0, "counted while it may still start");
  L.run("UPDATE mock_open SET t = t - 1000000");
  assert.equal((await call("GET", "/v1/mock/status", { auth: t, headers: ip })).body.mocks_left_today, 0, "not yet: under 20 minutes");
  L.run("UPDATE mock_open SET t = t - 300000");
  for (let i = 0; i < 3; i++) assert.equal((await call("GET", "/v1/mock/status", { auth: t, headers: ip })).body.mocks_left_today, 1, "given back " + i);
  const c = (await call("POST", "/v1/mock/cancel", { auth: t, json: { reason: "service" }, headers: { ...ip, "x-jaemi-mock-pass": s.mock_pass } })).body;
  assert.equal(c.refunded, false); assert.equal(c.settled, true); assert.equal(c.mocks_left_today, 1);
  const d = new Date().toISOString().slice(0, 10);
  assert.equal(L.peek({ key: `mock:mon:${uid}:${d.slice(0, 7)}` }).n, 0, "exactly once");
});
test("a mock that went past 3 turns and was then left stays counted after 20 minutes", async () => {
  const c = await serviceStop(false, "-open");
  c.L.run("UPDATE mock_open SET t = t - 1500000");
  assert.equal((await c.call("GET", "/v1/mock/status", { auth: c.t, headers: c.ip })).body.mocks_left_today, 0);
  assert.equal(c.L.one("SELECT COUNT(*) AS n FROM mock_open").n, 0, "row dropped");
});

test("an AI call that never answers fails after AI_TIMEOUT_MS as our failure (mfx): the turn doesn't hang", async () => {
  const c = await onceSetup("hang");
  c.env.AI_TIMEOUT_MS = "300";
  c.env.AI.run = () => new Promise(() => {});
  const t0 = Date.now();
  const r = await c.call("POST", "/v1/examiner/turn", { auth: c.t, json: { said: "I like cooking", phase: 1, turn_id: "turn-hang1" }, headers: c.h });
  assert.ok(r.status >= 500, String(r.status)); assert.ok(Date.now() - t0 < 5000, "answered in time");
  const mk = (await import("../src/guard.js")).mockKeyOf(c.h["x-jaemi-mock-pass"]);
  assert.ok(c.L.peek({ key: "mfx:" + mk }).n > 0, "recorded as our failure");
});

test("UAT test account (all-courses owner) gets 10 spoken mocks a day with voice for each; a learner keeps 1", async () => {
  const { makeEnv: mk3, caller, token } = await import("./harness.mjs");
  const env = mk3(), call = caller(env); env.FREE_ONLY_COURSES = "b1"; env.TEST_MOCKS_PER_DAY = "10"; env.TEST_MOCKS_UNTIL = "2099-01-01"; env.AZURE_SPEECH_KEY = "az-test";
  const L = env._ledger.inst, own = await token("own1", "own1@example.com"), lrn = await token("lrn1", "lrn1@example.com");
  L.grant({ uid: "own1", courses: ["*"], actor: "t" }); L.grant({ uid: "lrn1", courses: ["b1"], actor: "t" });
  const st = (await call("GET", "/v1/mock/status", { auth: own, headers: { "cf-connecting-ip": "203.0.113.9" } })).body;
  assert.equal(st.test_account, true); assert.equal(st.mocks_left_today, 10); assert.equal(st.voice_ready, true);
  for (let i = 0; i < 10; i++) {
    const s = await call("POST", "/v1/mock/start", { auth: own, json: {}, headers: { "cf-connecting-ip": "203.0.113.9" } });
    assert.equal(s.status, 200, i + ": " + JSON.stringify(s.body));
  }
  const s11 = await call("POST", "/v1/mock/start", { auth: own, json: {}, headers: { "cf-connecting-ip": "203.0.113.9" } });
  assert.equal(s11.status, 429);
  const sl = (await call("GET", "/v1/mock/status", { auth: lrn, headers: { "cf-connecting-ip": "203.0.113.10" } })).body;
  assert.equal(sl.test_account, false); assert.equal(sl.mocks_left_today, 1);
});

test("/v1/proof: lesson file check without content, AI by provider, no personal data; off without PROOF_UNTIL", async () => {
  const { makeEnv: mk3, caller, token } = await import("./harness.mjs");
  const env = mk3(), call = caller(env);
  assert.equal((await call("GET", "/v1/proof")).status, 404);
  env.PROOF_UNTIL = "2099-01-01";
  const lessons = JSON.stringify({ version: "v9", lessons: Object.fromEntries(Array.from({ length: 10 }, (_, i) => ["l" + (i + 3), { secret: "lesson text" }])) });
  await env.JPAY.put("c:b1/lessons.json", new TextEncoder().encode(lessons).buffer, { metadata: { type: "application/json", at: "2026-12-31T10:00:00Z", by: "owner" } });
  env.FREE_ONLY_COURSES = "b1"; env.TEST_MOCKS_PER_DAY = "10"; env.TEST_MOCKS_UNTIL = "2099-01-01";
  const L = env._ledger.inst, own = await token("ownp", "ownp@example.com"); L.grant({ uid: "ownp", courses: ["*"], actor: "t" });
  const s = await call("POST", "/v1/mock/start", { auth: own, json: {}, headers: { "cf-connecting-ip": "203.0.113.30" } });
  assert.equal(s.status, 200);
  await call("POST", "/v1/mock/cancel", { auth: own, json: { why: "user" }, headers: { "cf-connecting-ip": "203.0.113.30", "x-jaemi-mock-pass": s.body.mock_pass } });
  const r = await call("GET", "/v1/proof");
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const txt = JSON.stringify(r.body);
  assert.equal(r.body.lessons_b1.items, 10); assert.equal(r.body.lessons_b1.item_ids[0], "l3"); assert.equal(r.body.lessons_b1.version, "v9");
  assert.equal(r.body.lessons_b1.by, undefined);
  assert.ok(!txt.includes("lesson text") && !txt.includes("ownp") && !txt.includes("@"), "no content, ids or emails");
  assert.equal(r.body.test_accounts.length, 1); assert.equal(r.body.test_mock_events_today.length >= 1, true);
  assert.equal(r.body.paid_ai_gbp_booked_this_month, 0);
});

test("once places are open, a test account's mock leaves room for every real free place: today's mock and the month's voice", async () => {
  const env = makeEnv(); const L = env._ledger.inst;
  const R = (places) => ({ courses: ["b1"], places, perDay: 1, perMonth: 4, d: D1, m: D1.slice(0, 7) });
  const go = (i, reserve, extra = {}) => L.admitMock({ uid: "t" + i, pass: "pt" + i, mk: "mt" + i, passKey: "pass:t:" + i, d: D1, ttl_s: 3600, now_s: 1, kMon: "mock:mon:t" + i + ":" + D1.slice(0, 7), kDay: "mock:day:t" + i + ":" + D1, mon: 99, day: 99, ip: 99,
    faim: { limit: 25 }, units: { amount: 300, day: D1, poolLimit: 7500, dayLimit: 9000, buffer: 1000 }, reserve, ...extra });
  // 20 places, none claimed: the pool fits 21 mocks, so a test account gets 1 and the 20 real places keep theirs
  assert.equal(go(0, R(20)).ok, true);
  assert.equal(go(1, R(20)).why, "test_reserve");
  // real learners never meet the reserve: all 20 still start
  for (let i = 0; i < 20; i++) {
    L.claimPlace({ uid: "real" + i, email: "r" + i + "@example.com", course: "b1", limit: 20 });
    assert.equal(L.admitMock({ uid: "real" + i, pass: "pr" + i, mk: "mr" + i, passKey: "pass:r:" + i, d: D1, ttl_s: 3600, now_s: 1, kMon: "mock:mon:real" + i + ":" + D1.slice(0, 7), kDay: "mock:day:real" + i + ":" + D1, mon: 4, day: 1, ip: 99, faim: { limit: 25 }, units: { amount: 300, day: D1, poolLimit: 7500, dayLimit: 9000, buffer: 1000 } }).ok, true, "real learner " + i);
  }
  assert.deepEqual(L.placeReserve(R(20)), { day: 0, month: 60 });
  // claimed places only (TEST_RESERVE_UNCLAIMED false): a fresh day with 2 claimed places and 25 in the pool leaves 23 for tests
  const env2 = makeEnv(), L2 = env2._ledger.inst;
  L2.claimPlace({ uid: "a", email: "a@example.com", course: "b1", limit: 20 }); L2.claimPlace({ uid: "b", email: "b@example.com", course: "b1", limit: 20 });
  assert.deepEqual(L2.placeReserve(R(0)), { day: 2, month: 8 });
  // the month's voice: 20 places x 4 mocks x 3,000 chars stay for real learners
  const v = (i) => ({ chars: 3000, dayKey: "tts:t" + i + ":" + D1, dayLimit: 30000, monKey: "tts:all:" + D1.slice(0, 7), monLimit: 300000 });
  const L3 = makeEnv()._ledger.inst;
  L3.take({ key: "tts:all:" + D1.slice(0, 7), amount: 57000, limit: 1e12, ttl_s: 86400 });
  const g3 = (i) => L3.admitMock({ uid: "v" + i, pass: "pv" + i, mk: "mv" + i, passKey: "pass:v:" + i, d: D1, ttl_s: 3600, now_s: 1, kMon: "kmv" + i, kDay: "kdv" + i, mon: 99, day: 99, ip: 99, voice: v(i), reserve: R(20) });
  assert.equal(g3(0).ok, true, "57,000 + 3,000 + 240,000 = 300,000");
  assert.equal(g3(1).why, "test_reserve");
});

test("live settings + OPEN_PLACES: the owner's test mocks stop where real places need the pool; the learner still starts", async () => {
  const { makeEnv: mk3, caller, token } = await import("./harness.mjs");
  const env = mk3(), call = caller(env);
  Object.assign(env, { FREE_ONLY_COURSES: "b1", OPEN_PLACES: "b1", TEST_MOCKS_PER_DAY: "10", TEST_MOCKS_UNTIL: "2099-01-01", AZURE_SPEECH_KEY: "az-test",
    FREE_AI_MOCKS_PER_DAY: "25", WAI_UNITS_MOCK: "7500", WAI_UNITS_DAY: "9000", WAI_UNITS_PER_MOCK: "300" });
  const L = env._ledger.inst, own = await token("own2", "own2@example.com"), lrn = await token("lrn2", "lrn2@example.com");
  L.grant({ uid: "own2", courses: ["*"], actor: "t" });
  const H = (ip) => ({ "cf-connecting-ip": ip });
  // 20 places still open: the owner gets what's left after all 20 keep today's mock
  let ok = 0, last;
  for (let i = 0; i < 10; i++) { last = await call("POST", "/v1/mock/start", { auth: own, json: {}, headers: H("203.0.113.20") }); if (last.status === 200) ok++; else break; }
  assert.ok(ok >= 1 && ok < 10, "owner started " + ok);
  assert.equal(last.status, 503); assert.equal(last.body.error, "test_reserve");
  const st = (await call("GET", "/v1/mock/status", { auth: own, headers: H("203.0.113.20") })).body;
  assert.equal(st.can_start, false); assert.equal(st.why_not, "test_reserve");
  // a real learner claims a place and starts as normal
  const e = await call("POST", "/v1/enrol", { auth: lrn, json: { course: "b1", want: "free_places" } });
  assert.equal(e.status, 200, JSON.stringify(e.body));
  const s = await call("POST", "/v1/mock/start", { auth: lrn, json: { course: "b1" }, headers: H("203.0.113.21") });
  assert.equal(s.status, 200, JSON.stringify(s.body));
});

test("PLACES_RESERVE_OPEN 5 with today's live numbers: the UAT account can do 9 more test mocks; claimed places always keep theirs", async () => {
  const { makeEnv: mk3, caller, token } = await import("./harness.mjs");
  const env = mk3(), call = caller(env), d = new Date().toISOString().slice(0, 10);
  Object.assign(env, { FREE_ONLY_COURSES: "b1", OPEN_PLACES: "b1", PLACES_RESERVE_OPEN: "5", TEST_MOCKS_PER_DAY: "10", TEST_MOCKS_UNTIL: "2099-01-01", AZURE_SPEECH_KEY: "az-test",
    FREE_AI_MOCKS_PER_DAY: "25", WAI_UNITS_MOCK: "7500", WAI_UNITS_DAY: "9000", WAI_UNITS_PER_MOCK: "300" });
  const L = env._ledger.inst, own = await token("own5", "own5@example.com"); L.grant({ uid: "own5", courses: ["*"], actor: "t" });
  // live at 18:00: one test mock done, 404 units used, 1 free mock booked
  L.take({ key: "mock:day:own5:" + d, limit: 1e12, ttl_s: 86400 }); L.take({ key: "mock:mon:own5:" + d.slice(0, 7), limit: 1e12, ttl_s: 86400 });
  L.take({ key: "faim:" + d, limit: 1e12, ttl_s: 86400 }); L.take({ key: "waiu:mock:" + d, amount: 404, limit: 1e12, ttl_s: 86400 }); L.take({ key: "waiu:all:" + d, amount: 404, limit: 1e12, ttl_s: 86400 });
  const st = (await call("GET", "/v1/mock/status", { auth: own, headers: { "cf-connecting-ip": "203.0.113.40" } })).body;
  assert.equal(st.can_start, true, JSON.stringify(st)); assert.equal(st.mocks_left_today, 9);
  let ok = 0; for (let i = 0; i < 12; i++) { const s = await call("POST", "/v1/mock/start", { auth: own, json: {}, headers: { "cf-connecting-ip": "203.0.113.40" } }); if (s.status === 200) ok++; else { assert.equal(s.status, 429); break; } }
  assert.equal(ok, 9, "9 more, then the account's 10 a day");
  // 5 unclaimed still reserved: with 3 claimed, they and 5 more keep theirs
  assert.deepEqual(L.placeReserve({ courses: ["b1"], places: 20, openCap: 5, perDay: 1, perMonth: 4, d, m: d.slice(0, 7) }), { day: 5, month: 20 });
  for (const u of ["c1", "c2", "c3"]) L.claimPlace({ uid: u, email: u + "@example.com", course: "b1", limit: 20 });
  assert.deepEqual(L.placeReserve({ courses: ["b1"], places: 20, openCap: 5, perDay: 1, perMonth: 4, d, m: d.slice(0, 7) }), { day: 8, month: 32 });
});
