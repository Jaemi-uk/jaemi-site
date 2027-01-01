// B1 pause (Jaemi 1 Jan 01:14): genuine learners get the update message on B1 mock calls; testers carry on; lessons untouched.
import test from "node:test";
import assert from "node:assert/strict";
import { makeEnv, caller, token } from "./harness.mjs";

const LIVE = { FREE_ONLY_COURSES: "b1", OPEN_PLACES: "b1", AZURE_SPEECH_KEY: "az-test", FREE_AI_MOCKS_PER_DAY: "25", WAI_UNITS_MOCK: "8500", WAI_UNITS_DAY: "9000", WAI_UNITS_PER_MOCK: "420", WAI_MOCK_FINISH_BUFFER: "600" };
const H = { "cf-connecting-ip": "203.0.113.60" };

test("b1 pause: learner refused kindly (en + zh), mid-mock marked as our failure; tester works; off = normal; admin count", async () => {
  const env = makeEnv({ ...LIVE, B1_PAUSE: "1" }), call = caller(env), L = env._ledger.inst;
  const lt = await token("pl1", "pl1@example.com"); L.grant({ uid: "pl1", courses: ["b1"], actor: "t" });
  const tt = await token("pt1", "pt1@example.com"); L.grant({ uid: "pt1", courses: ["b1"], actor: "t" }); await env.JPAY.put("tester:pt1", "1");
  let r = await call("POST", "/v1/mock/start", { auth: lt, json: { course: "b1" }, headers: H });
  assert.equal(r.status, 503); assert.equal(r.body.error, "b1_paused"); assert.match(r.body.message, /updating/);
  r = await call("GET", "/v1/mock/status?course=b1", { auth: lt, headers: { ...H, "accept-language": "zh-HK" } });
  assert.equal(r.body.error, "b1_paused"); assert.match(r.body.message, /系統更新緊/);
  r = await call("POST", "/v1/examiner/turn", { auth: lt, json: { course: "b1", said: "hi" }, headers: { ...H, "x-jaemi-mock-pass": "abcdefabcdef1234" } });
  assert.equal(r.body.error, "b1_paused");
  assert.equal(L.one("SELECT COUNT(*) n FROM mock_fail WHERE uid = 'pl1'").n, 1, "paused mid-mock waits to be given back");
  // tester: not paused
  r = await call("POST", "/v1/mock/start", { auth: tt, json: { course: "b1" }, headers: H });
  assert.notEqual(r.body.error, "b1_paused", JSON.stringify(r.body));
  // other courses untouched
  r = await call("GET", "/v1/mock/status?course=lituk", { auth: lt, headers: H });
  assert.notEqual(r.body.error, "b1_paused");
  // admin count: learner counted (seen), tester not
  L.useRecord({ uid: "pl1", course: "b1", kind: "lesson", item: "l3" }); L.useRecord({ uid: "pt1", course: "b1", kind: "lesson", item: "l3" });
  const a = (await call("GET", "/v1/admin/b1-activity", { auth: env.ADMIN_KEY })).body;
  assert.equal(a.paused, true); assert.equal(a.active_30min, 1); assert.ok(a.last_activity); assert.equal(a.mocks_waiting_give_back, 1); assert.equal(typeof a.places_claimed, "number");
  assert.ok(!JSON.stringify(a).includes("pl1@"), "no emails");
  // off = normal
  const env2 = makeEnv({ ...LIVE }), call2 = caller(env2); env2._ledger.inst.grant({ uid: "pl1", courses: ["b1"], actor: "t" });
  r = await call2("POST", "/v1/mock/start", { auth: lt, json: { course: "b1" }, headers: H });
  assert.notEqual(r.body.error, "b1_paused");
});
