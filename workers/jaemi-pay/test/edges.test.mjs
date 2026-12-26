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
