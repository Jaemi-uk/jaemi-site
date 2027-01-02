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
  assert.equal(r.status, 503); assert.equal(r.body.error, "b1_paused"); assert.match(r.body.message, /updating the course\. We'll be back soon/);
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

test("b1 pause, old tabs (Jamie 1 Jan 07:24): lesson check, help and examiner voice refused for learners on B1 only; files, places, feedback, other courses, testers untouched", async () => {
  const env = makeEnv({ ...LIVE, B1_PAUSE: "1" }), call = caller(env), L = env._ledger.inst;
  const lt = await token("po1", "po1@example.com"); L.grant({ uid: "po1", courses: ["b1"], actor: "t" });
  const tt = await token("po2", "po2@example.com"); L.grant({ uid: "po2", courses: ["b1"], actor: "t" }); await env.JPAY.put("tester:po2", "1");
  await call("PUT", "/v1/admin/content/b1/lessons.json", { auth: env.ADMIN_KEY, raw: JSON.stringify({ version: "t", lessons: [{ n: 3 }] }), headers: { "content-type": "application/json" } });
  const aiBefore = env.AI.calls.length;
  for (const [p, j] of [["/v1/lesson/check", { course: "b1", lesson: "l3", q: "Hi?", said: "hi" }], ["/v1/lesson/help", { course: "b1", lesson: "l3", ask: "why" }], ["/v1/mock/tts", { text: "Hello" }], ["/v1/mock/simli-session", {}]]) {
    const r = await call("POST", p, { auth: lt, json: j, headers: H });
    assert.equal(r.body.error, "b1_paused", p + " " + JSON.stringify(r.body));
  }
  assert.equal(env.AI.calls.length, aiBefore, "no AI call for a paused learner");
  // still open for the learner: lesson file, offer, feedback, cancel route exists
  assert.equal((await call("GET", "/v1/content/b1/lessons.json", { auth: lt })).status, 200);
  assert.equal((await call("GET", "/v1/offer/b1", { auth: lt })).status, 200);
  assert.equal((await call("POST", "/v1/feedback", { auth: lt, json: { course: "b1", kind: "l2", rating: 4 } })).status, 200);
  // other course: not paused
  assert.notEqual((await call("POST", "/v1/lesson/help", { auth: lt, json: { course: "lituk", lesson: "l3", ask: "why" }, headers: H })).body.error, "b1_paused");
  // tester: not paused
  assert.notEqual((await call("POST", "/v1/lesson/check", { auth: tt, json: { course: "b1", lesson: "l3", q: "Hi?", said: "hi" }, headers: H })).body.error, "b1_paused");
  // the learner's access is still there
  const me = (await call("GET", "/v1/me", { auth: lt })).body; assert.ok(JSON.stringify(me.courses).includes("b1"), JSON.stringify(me));
});

test("a mock accepted before the pause, then stopped by it: no AI or voice call after, attempt given back (cancel) or at the next status once reopened", async () => {
  for (const viaCancel of [true, false]) {
    const env = makeEnv({ ...LIVE, MOCK_FAIL_QUIET_MS: "1" }), call = caller(env), L = env._ledger.inst, d = new Date().toISOString().slice(0, 10);
    const uid = viaCancel ? "pg1" : "pg2", lt = await token(uid, uid + "@example.com"); L.grant({ uid, courses: ["b1"], actor: "t" });
    const s = await call("POST", "/v1/mock/start", { auth: lt, json: { course: "b1", start_id: "start-" + uid }, headers: H });
    assert.equal(s.status, 200, JSON.stringify(s.body));
    const pass = s.body.mock_pass, PH = { ...H, "x-jaemi-mock-pass": pass };
    assert.equal(L.peek({ key: `mock:day:${uid}:${d}` }).n, 1); const faim0 = L.peek({ key: "faim:" + d }).n; assert.equal(faim0, 1);
    env.B1_PAUSE = "1"; // the switch goes on mid-mock
    const realFetch = globalThis.fetch; let fetches = 0; globalThis.fetch = (...a) => { fetches++; return realFetch(...a); };
    const ai0 = env.AI.calls.length;
    assert.equal((await call("POST", "/v1/examiner/turn", { auth: lt, json: { course: "b1", said: "I like cooking", phase: 1, turn_id: "turn-0001" }, headers: PH })).body.error, "b1_paused");
    assert.equal((await call("POST", "/v1/mock/tts", { auth: lt, json: { text: "Hello" }, headers: PH })).body.error, "b1_paused");
    assert.equal((await call("POST", "/v1/examiner/report", { auth: lt, json: { course: "b1" }, headers: PH })).body.error, "b1_paused");
    globalThis.fetch = realFetch;
    assert.equal(env.AI.calls.length, ai0, "no AI"); assert.equal(fetches, 0, "no outside call (AI, voice) at all");
    if (viaCancel) {
      const c = await call("POST", "/v1/mock/cancel", { auth: lt, json: { course: "b1", reason: "service" }, headers: PH });
      assert.equal(c.body.refunded, true, JSON.stringify(c.body));
    } else {
      assert.equal((await call("GET", "/v1/mock/status?course=b1", { auth: lt, headers: H })).body.error, "b1_paused", "still held");
      delete env.B1_PAUSE; await new Promise((r) => setTimeout(r, 20)); // reopened; the tab was just closed, no cancel
      await call("GET", "/v1/mock/status?course=b1", { auth: lt, headers: H });
    }
    assert.equal(L.peek({ key: `mock:day:${uid}:${d}` }).n, 0, "attempt back " + uid);
    assert.equal(L.peek({ key: "faim:" + d }).n, 0, "free-AI booking back");
    assert.equal(L.peek({ key: `tts:${uid}:${d}` }).n, 0, "voice booking back");
  }
});

test("b1 pause: no new free-place claim (nothing written), offer reads closed + update note; holders, testers, other courses unchanged; count same after reopening", async () => {
  const env = makeEnv({ ...LIVE, B1_PAUSE: "1" }), call = caller(env), L = env._ledger.inst;
  // an existing place holder, claimed before the hold
  delete env.B1_PAUSE; const h = await token("ph1", "ph1@example.com");
  assert.equal((await call("POST", "/v1/enrol", { auth: h, json: { course: "b1" } })).body.entitled, true);
  const used0 = L.placesUsed({ course: "b1" }).n; assert.equal(used0, 1);
  env.B1_PAUSE = "1";
  const rows = () => [L.one("SELECT COUNT(*) n FROM ents").n, L.one("SELECT COUNT(*) n FROM events").n];
  const before = rows();
  // new claim (old tab: same call, with or without want), EN and zh
  const n1 = await token("pn1", "pn1@example.com");
  let r = await call("POST", "/v1/enrol", { auth: n1, json: { course: "b1" } });
  assert.equal(r.status, 503); assert.equal(r.body.error, "b1_paused"); assert.match(r.body.message, /updating the course\. We'll be back soon/);
  r = await call("POST", "/v1/enrol", { auth: n1, json: { course: "b1", want: "free_places", lang: "zh" } });
  assert.equal(r.body.error, "b1_paused"); assert.match(r.body.message, /系統更新緊，我哋好快返嚟/);
  assert.deepEqual(rows(), before, "zero ledger writes");
  assert.equal(L.placesUsed({ course: "b1" }).n, used0);
  // offer: closed + note for visitors and learners, no places shown
  for (const auth of [undefined, n1]) {
    const o = (await call("GET", "/v1/offer/b1", auth ? { auth } : {})).body;
    assert.equal(o.mode, "closed"); assert.equal(o.paused, true); assert.equal(o.places_left, undefined); assert.equal(o.price, null); assert.ok(o.message_zh);
  }
  // existing holder: still entitled, no write
  assert.equal((await call("POST", "/v1/enrol", { auth: h, json: { course: "b1" } })).body.already, true);
  // tester: normal offer (not counted)
  const tt = await token("pt9", "pt9@example.com"); await env.JPAY.put("tester:pt9", "1");
  assert.equal((await call("GET", "/v1/offer/b1", { auth: tt })).body.mode, "free_places");
  // reopen: same count, offer shows the same places left, a claim works again
  delete env.B1_PAUSE;
  const o2 = (await call("GET", "/v1/offer/b1")).body; assert.equal(o2.mode, "free_places"); assert.equal(o2.places_left, 20 - used0);
  assert.equal((await call("POST", "/v1/enrol", { auth: n1, json: { course: "b1" } })).body.entitled, true);
});
