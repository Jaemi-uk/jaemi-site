// Jamie 26 Dec 12:59: a learner never loses a mock because OUR service failed, and only the server's own record counts.
import test from "node:test";
import assert from "node:assert/strict";
import { token, makeEnv, caller } from "./harness.mjs";

const env = makeEnv();
const call = caller(env);
const A = (method, path, json) => call(method, path, { auth: env.ADMIN_KEY, json });
const L = env._ledger;
let n = 0;
async function mock(uid) {
  const t = await token(uid, uid + "@example.com"), ip = { "cf-connecting-ip": "198.51.100." + (++n) };
  await A("POST", "/v1/admin/grant", { uid, email: uid + "@example.com", courses: ["b1"], note: "test" });
  const s = (await call("POST", "/v1/mock/start", { auth: t, json: { course: "b1" }, headers: ip })).body;
  assert.ok(s.mock_pass, JSON.stringify(s));
  const h = { ...ip, "x-jaemi-mock-pass": s.mock_pass };
  const turn = () => call("POST", "/v1/examiner/turn", { auth: t, json: { course: "b1", said: "I like cooking with my family", phase: 1 }, headers: h });
  const cancel = (reason) => call("POST", "/v1/mock/cancel", { auth: t, json: { course: "b1", ...(reason ? { reason } : {}) }, headers: h });
  const report = () => call("POST", "/v1/examiner/report", { auth: t, json: { course: "b1", history: [{ r: "e", t: "Hello" }, { r: "c", t: "Hi" }] }, headers: h });
  const left = async () => (await call("GET", "/v1/mock/status?course=b1", { auth: t })).body.mocks_left_today;
  return { s, turn, cancel, report, left, mk: (await import("../src/guard.js")).mockKeyOf(s.mock_pass) };
}

test("setup", async () => { await A("PUT", "/v1/admin/guard", { turnstile: false, confirm_raise_cap: true }); });

test("5 good turns, then leaving: still counted (no failure on record)", async () => {
  const m = await mock("ms1"); const l0 = m.s.mocks_left_today;
  for (let i = 0; i < 5; i++) assert.equal((await m.turn()).status, 200);
  const c = (await m.cancel()).body; assert.equal(c.refunded, false); assert.equal(c.mocks_left_today, l0);
});

test("the page says 'service' but the server saw no failure: only the once-a-day reload and once-a-month extra give-backs apply", async () => {
  const m = await mock("ms2"); const l0 = m.s.mocks_left_today;
  for (let i = 0; i < 5; i++) assert.equal((await m.turn()).status, 200);
  const ukDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date());
  await L.inst.take({ key: `mreload:ms2:${ukDay}`, limit: 1, ttl_s: 86400 }); await L.inst.take({ key: `mserv:ms2:${ukDay.slice(0, 7)}`, limit: 1, ttl_s: 86400 }); // both used
  const c = (await m.cancel("service")).body; assert.equal(c.refunded, false); assert.equal(c.mocks_left_today, l0);
});

test("AI examiner fails after 5 turns, page stops with 'service': given back, once", async () => {
  const m = await mock("ms3"); const l0 = m.s.mocks_left_today;
  for (let i = 0; i < 5; i++) assert.equal((await m.turn()).status, 200);
  globalThis.aiFailNext = 5; const f = await m.turn(); globalThis.aiFailNext = 0;
  assert.ok(f.status >= 500, JSON.stringify(f.body));
  const c = (await m.cancel("service")).body; assert.equal(c.refunded, true, JSON.stringify(c)); assert.equal(c.mocks_left_today, l0 + 1);
  { const again = (await m.cancel("service")).body; assert.equal(again.refunded, false); assert.equal(again.settled, true); } // a repeat (saved cancel) is answered, no second give-back
  assert.equal(await m.left(), l0 + 1);
});

test("report fails, then 'Mark again' works: the mock isn't counted (failure on record)", async () => {
  const m = await mock("ms4"); const l0 = m.s.mocks_left_today;
  for (let i = 0; i < 6; i++) assert.equal((await m.turn()).status, 200);
  globalThis.aiFailNext = 5; const f = await m.report(); globalThis.aiFailNext = 0; assert.ok(f.status >= 500);
  const r = await m.report(); assert.equal(r.status, 200); assert.equal(r.body.mock_given_back, true);
  assert.equal(await m.left(), l0 + 1);
  const r2 = await m.report(); assert.equal(r2.status, 200); assert.ok(!r2.body.mock_given_back); // only once
  assert.equal(await m.left(), l0 + 1);
});

test("report never succeeds: page stops with 'service', given back", async () => {
  const m = await mock("ms5"); const l0 = m.s.mocks_left_today;
  for (let i = 0; i < 6; i++) assert.equal((await m.turn()).status, 200);
  globalThis.aiFailNext = 5; await m.report(); globalThis.aiFailNext = 0;
  const c = (await m.cancel("service")).body; assert.equal(c.refunded, true); assert.equal(c.mocks_left_today, l0 + 1);
});

test("examiner voice failed in the mock (mvx) but it got a report: it counts (the page played recorded lines); a normal mock too", async () => {
  const m = await mock("ms6"); const l0 = m.s.mocks_left_today;
  for (let i = 0; i < 6; i++) assert.equal((await m.turn()).status, 200);
  await L.inst.take({ key: "mvx:" + m.mk, limit: 1, ttl_s: 86400 });
  const r = await m.report(); assert.equal(r.status, 200); assert.ok(!r.body.mock_given_back); assert.equal(await m.left(), l0);
  const ok = await mock("ms7"); const k0 = ok.s.mocks_left_today;
  for (let i = 0; i < 6; i++) await ok.turn();
  const r7 = await ok.report(); assert.ok(!r7.body.mock_given_back); assert.equal(await ok.left(), k0);
});

test("races: report, report again and cancel at the same moment after a failure give the mock back exactly once", async () => {
  const m = await mock("ms8"); const l0 = m.s.mocks_left_today;
  for (let i = 0; i < 6; i++) assert.equal((await m.turn()).status, 200);
  await L.inst.take({ key: "mfx:" + m.mk, limit: 1e9, ttl_s: 86400 });
  const rs = await Promise.all([m.report(), m.report(), m.cancel("service"), m.cancel("service")]);
  const given = rs.filter((r) => r.body && (r.body.mock_given_back || r.body.refunded)).length;
  assert.equal(given, 1, JSON.stringify(rs.map((r) => [r.status, r.body.mock_given_back, r.body.refunded])));
  assert.equal(await m.left(), l0 + 1);
  const { giveBackMock } = await import("../src/guard.js");
  const m2 = await mock("ms9"); const k0 = m2.s.mocks_left_today;
  const both = await Promise.all([giveBackMock(env, new Request("https://x/"), { uid: "ms9" }, m2.mk), giveBackMock(env, new Request("https://x/"), { uid: "ms9" }, m2.mk), giveBackMock(env, new Request("https://x/"), { uid: "ms9" }, m2.mk)]);
  assert.deepEqual(both.filter(Boolean).length, 1); assert.equal(await m2.left(), k0 + 1);
});

test("a free learner's mock given back from another network restores the IP count of the network it started on", async () => {
  const t = await token("fr1", "fr1@example.com");
  const s = (await call("POST", "/v1/mock/start", { auth: t, json: { course: "b1" }, headers: { "cf-connecting-ip": "203.0.113.7" } })).body;
  assert.ok(s.mock_pass, JSON.stringify(s));
  const ipKeys = () => L.db.prepare("SELECT k, n FROM counters WHERE k LIKE 'mock:ip:%' AND n > 0").all().map((r) => r.k + "=" + r.n);
  const before = ipKeys(); assert.equal(before.length, 1, before.join());
  const c = (await call("POST", "/v1/mock/cancel", { auth: t, json: { course: "b1" }, headers: { "cf-connecting-ip": "192.0.2.99", "x-jaemi-mock-pass": s.mock_pass } })).body;
  assert.equal(c.refunded, true); assert.deepEqual(ipKeys(), []);
});
