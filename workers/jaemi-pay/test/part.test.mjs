// Part practice (B1 design 31 Dec): tester accounts only behind PART_PRACTICE, its own counts, places first, no report.
import test from "node:test";
import assert from "node:assert/strict";
import { makeEnv, caller, token } from "./harness.mjs";
import { mockKeyOf } from "../src/guard.js";

const LIVE = { FREE_ONLY_COURSES: "b1", OPEN_PLACES: "b1", AZURE_SPEECH_KEY: "az-test", FREE_AI_MOCKS_PER_DAY: "25", WAI_UNITS_MOCK: "8500", WAI_UNITS_DAY: "9000", WAI_UNITS_PER_MOCK: "420", WAI_MOCK_FINISH_BUFFER: "600" };
const H = (ip = "203.0.113.50") => ({ "cf-connecting-ip": ip });
async function setup(extra = {}) {
  const env = makeEnv({ ...LIVE, ...extra }), call = caller(env), L = env._ledger.inst;
  const t = await token("pt1", "pt1@example.com"); L.grant({ uid: "pt1", courses: ["b1"], actor: "t" }); await env.JPAY.put("tester:pt1", "1");
  return { env, call, L, t, d: new Date().toISOString().slice(0, 10) };
}

test("part practice: off by default; \"test\" = tester-link, reviewer and owner accounts only; learners never", async () => {
  const a = await setup();
  const r = await a.call("POST", "/v1/mock/start", { auth: a.t, json: { course: "b1", part: "topic" }, headers: H() });
  assert.equal(r.status, 403); assert.equal(r.body.error, "part_off");
  assert.deepEqual((await a.call("GET", "/v1/mock/status?course=b1", { auth: a.t, headers: H() })).body.part, { on: false, left_today: 0 });
  const b = await setup({ PART_PRACTICE: "test" }), lt = await token("pl1", "pl1@example.com"); b.L.grant({ uid: "pl1", courses: ["b1"], actor: "t" });
  const r2 = await b.call("POST", "/v1/mock/start", { auth: lt, json: { course: "b1", part: "conv" }, headers: H() });
  assert.equal(r2.body.error, "part_off", "a learner without the tester link");
});

test("a part run has its own counts (3 a learner a day), never uses a full mock, books small and settles at part-end", async () => {
  const a = await setup({ PART_PRACTICE: "test" });
  const st0 = (await a.call("GET", "/v1/mock/status?course=b1", { auth: a.t, headers: H() })).body;
  assert.deepEqual(st0.part, { on: true, left_today: 3 }); assert.equal(st0.mocks_left_today, 1);
  const s = await a.call("POST", "/v1/mock/start", { auth: a.t, json: { course: "b1", part: "topic" }, headers: H() });
  assert.equal(s.status, 200, JSON.stringify(s.body)); assert.equal(s.body.part, "topic"); assert.equal(s.body.part_left_today, 2);
  const mk = mockKeyOf(s.body.mock_pass), n = (k) => a.L.peek({ key: k }).n;
  assert.equal(n(`mock:day:pt1:${a.d}`), 0, "no full mock used"); assert.equal(n("faim:" + a.d), 0);
  assert.equal(n("waiu:mock:" + a.d), 150); assert.equal(n("vres:" + mk), 500);
  const st1 = (await a.call("GET", "/v1/mock/status?course=b1", { auth: a.t, headers: H() })).body;
  assert.equal(st1.mocks_left_today, 1); assert.equal(st1.can_start, true, "the full mock is still there");
  // no report for a part run; at most 6 AI turns
  const P = { ...H(), "x-jaemi-mock-pass": s.body.mock_pass };
  const rep = await a.call("POST", "/v1/examiner/report", { auth: a.t, json: { course: "b1" }, headers: P });
  assert.equal(rep.status, 400); assert.equal(rep.body.error, "part_no_report");
  a.L.take({ key: "mt:" + mk, amount: 6, limit: 1e9, ttl_s: 3600 });
  const tn = await a.call("POST", "/v1/examiner/turn", { auth: a.t, json: { course: "b1", said: "I like it", phase: 1, turn_id: "partturn1" }, headers: P });
  assert.equal(tn.status, 429); assert.equal(tn.body.error, "part_turns_used");
  assert.equal(n("mfx:" + mk), 0, "not a service failure");
  // part-end: settled once, measured as kind part, unused units and voice back
  const e = await a.call("POST", "/v1/mock/part-end", { auth: a.t, json: {}, headers: P });
  assert.equal(e.status, 200, JSON.stringify(e.body)); assert.equal(e.body.part_left_today, 2);
  assert.equal(n("waiu:mock:" + a.d), 0, "unused units back"); assert.equal(n("vres:" + mk), 0);
  const ev = a.L.events({ type: "mock.measured" }).events; assert.equal(ev[0].data.kind, "part"); assert.equal(ev[0].data.turns, 6);
  assert.equal((await a.call("POST", "/v1/mock/part-end", { auth: a.t, json: {}, headers: P })).status, 200);
  assert.equal(a.L.events({ type: "mock.measured" }).events.length, 1, "measured once");
  // 2 more, then part_full_today
  for (let i = 0; i < 2; i++) assert.equal((await a.call("POST", "/v1/mock/start", { auth: a.t, json: { course: "b1", part: "conv" }, headers: H() })).status, 200);
  const r4 = await a.call("POST", "/v1/mock/start", { auth: a.t, json: { course: "b1", part: "conv" }, headers: H() });
  assert.equal(r4.status, 429); assert.equal(r4.body.error, "part_full_today");
  assert.ok(!/unit|420|150/.test(r4.body.message), "no unit numbers");
});

test("a cancelled part run gives back its own count, never a full mock's; reload/service rules don't apply", async () => {
  const a = await setup({ PART_PRACTICE: "test" });
  a.L.take({ key: `mock:day:pt1:${a.d}`, limit: 1e9, ttl_s: 86400 }); // today's full mock already done
  const s = await a.call("POST", "/v1/mock/start", { auth: a.t, json: { course: "b1", part: "topic" }, headers: H() });
  const c = await a.call("POST", "/v1/mock/cancel", { auth: a.t, json: { course: "b1" }, headers: { ...H(), "x-jaemi-mock-pass": s.body.mock_pass } });
  assert.equal(c.body.refunded, true);
  assert.equal(a.L.peek({ key: `part:day:pt1:${a.d}` }).n, 0); assert.equal(a.L.peek({ key: `mock:day:pt1:${a.d}` }).n, 1, "the full mock count is untouched");
  // a part run past 3 turns stopped by reload: counted (no reload give-back for part runs)
  const s2 = await a.call("POST", "/v1/mock/start", { auth: a.t, json: { course: "b1", part: "topic" }, headers: H() });
  a.L.take({ key: "mt:" + mockKeyOf(s2.body.mock_pass), amount: 4, limit: 1e9, ttl_s: 3600 });
  const c2 = await a.call("POST", "/v1/mock/cancel", { auth: a.t, json: { course: "b1", reason: "reload" }, headers: { ...H(), "x-jaemi-mock-pass": s2.body.mock_pass } });
  assert.equal(c2.body.refunded, false); assert.equal(a.L.peek({ key: `mreload:pt1:${new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date())}` }).n, 0, "the full mock's reload give-back is kept");
});

test("places first: a part run is refused when the pool must keep full mocks for place-holders who haven't had today's", async () => {
  const a = await setup({ PART_PRACTICE: "test" });
  for (let i = 0; i < 10; i++) a.L.claimPlace({ uid: "pl" + i, email: "pl" + i + "@example.com", course: "b1", limit: 20 });
  // 10 owed x 420 = 4,200 kept; pool 8,500 - 600 buffer = 7,900; fill to 3,600 used: 3,600 + 150 + 4,200 > 7,900
  a.L.take({ key: "waiu:mock:" + a.d, amount: 3600, limit: 1e12, ttl_s: 86400 }); a.L.take({ key: "waiu:all:" + a.d, amount: 3600, limit: 1e12, ttl_s: 86400 });
  const r = await a.call("POST", "/v1/mock/start", { auth: a.t, json: { course: "b1", part: "topic" }, headers: H() });
  assert.equal(r.status, 429); assert.equal(r.body.error, "part_full_today");
  // one place-holder does today's full mock: one less owed, the part run fits
  a.L.take({ key: `mock:day:pl0:${a.d}`, limit: 1e9, ttl_s: 86400 });
  assert.equal((await a.call("POST", "/v1/mock/start", { auth: a.t, json: { course: "b1", part: "topic" }, headers: H() })).status, 200);
  // real learners' full mocks never meet this check
  const lt = await token("pl1", "pl1@example.com");
  assert.equal((await a.call("POST", "/v1/mock/start", { auth: lt, json: { course: "b1" }, headers: H("203.0.113.51") })).status, 200);
});

test("PART_PRACTICE test: the owner's all-courses account sees it; \"on\" opens it to learners", async () => {
  const env = makeEnv({ ...LIVE, PART_PRACTICE: "test" }), call = caller(env), L = env._ledger.inst;
  const own = await token("ownx", "ownx@example.com"); L.grant({ uid: "ownx", courses: ["*"], actor: "t" });
  assert.deepEqual((await call("GET", "/v1/mock/status?course=b1", { auth: own, headers: H() })).body.part, { on: true, left_today: 3 });
  assert.equal((await call("POST", "/v1/mock/start", { auth: own, json: { course: "b1", part: "topic" }, headers: H() })).status, 200);
  const lt = await token("lx", "lx@example.com"); L.grant({ uid: "lx", courses: ["b1"], actor: "t" });
  assert.equal((await call("GET", "/v1/mock/status?course=b1", { auth: lt, headers: H("203.0.113.60") })).body.part.on, false);
  env.PART_PRACTICE = "on";
  assert.equal((await call("GET", "/v1/mock/status?course=b1", { auth: lt, headers: H("203.0.113.60") })).body.part.on, true);
});
