// B1 speech to text (MODULE-PLAN 3-4): switch, access, checks before any AI call, shared units pool with a hard stop,
// one call per attempt, one retry on 429/503, units back on failure, nothing stored.
import test from "node:test";
import assert from "node:assert/strict";
import { makeEnv, caller, token } from "./harness.mjs";

const audio = (ms, bps = 4) => new Uint8Array(Math.round(ms * bps)).fill(7); // ~32 kbit/s
const d = new Date().toISOString().slice(0, 10);
function setup(extra = {}) {
  const env = makeEnv({ FREE_ONLY_COURSES: "b1", WAI_UNITS_DAY: "9000", WAI_UNITS_SPEECH: "1400", ...extra }), call = caller(env), L = env._ledger.inst;
  const calls = []; const base = env.AI.run.bind(env.AI);
  env.AI.run = async (model, input) => { if (model.includes("whisper")) { calls.push({ model, len: input.audio.length, lang: input.language }); if (env._fail) { const f = env._fail.shift(); if (f) throw Object.assign(new Error("AI " + f), { status: f }); } return { text: " I like cooking with my family. ", transcription_info: { duration: 4.2 } }; } return base(model, input); };
  const send = (t, ms, h = {}, body = audio(ms)) => call("POST", "/v1/b1/speech", { auth: t, raw: body, headers: { "content-type": "audio/mp4", "x-jaemi-ms": String(ms), "x-jaemi-attempt": h.id || "l3q1:1", "x-jaemi-lesson": h.lesson || "l3", ...(h.ctx ? { "x-jaemi-context": h.ctx } : {}), ...(h.pass ? { "x-jaemi-mock-pass": h.pass } : {}), ...(h.origin ? { origin: h.origin } : {}), ...(h.type ? { "content-type": h.type } : {}) } });
  return { env, call, L, calls, send };
}

test("speech: off by default; 'test' = test accounts only; 'on' = B1 learners, lessons 1-2 for any member; held with B1_PAUSE", async () => {
  let s = setup(); const t = await token("sp1", "sp1@example.com");
  assert.equal((await s.send(t, 5000)).status, 404);
  s = setup({ B1_SPEECH: "test" }); const lt = await token("sp2", "sp2@example.com"); s.L.grant({ uid: "sp2", courses: ["b1"], actor: "t" });
  assert.equal((await s.send(lt, 5000)).status, 404, "a learner while 'test'");
  const tt = await token("sp3", "sp3@example.com"); await s.env.JPAY.put("tester:sp3", "1");
  const r = await s.send(tt, 5000); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.text, "I like cooking with my family."); assert.equal(s.calls[0].model, "@cf/openai/whisper-large-v3-turbo");
  s = setup({ B1_SPEECH: "on" }); const lt2 = await token("sp4", "sp4@example.com"); s.L.grant({ uid: "sp4", courses: ["b1"], actor: "t" }); const out = await token("sp5", "sp5@example.com");
  assert.equal((await s.send(lt2, 5000)).status, 200);
  assert.equal((await s.send(out, 5000)).body.error, "not_purchased");
  assert.equal((await s.send(out, 5000, { lesson: "l1", id: "l1q1:1" })).status, 200, "lessons 1-2 open to members");
  assert.equal((await s.send(lt2, 5000, { origin: "https://evil.example", id: "x:1" })).body.error, "origin");
  s.env.B1_PAUSE = "1"; assert.equal((await s.send(lt2, 5000, { id: "x:2" })).body.error, "b1_paused");
});

test("speech: every check before any AI call; nothing booked when refused", async () => {
  const s = setup({ B1_SPEECH: "on" }); const t = await token("sc1", "sc1@example.com"); s.L.grant({ uid: "sc1", courses: ["b1"], actor: "t" });
  const cases = [[{ type: "video/mp4" }, 5000, undefined, "audio_type"], [{}, 100, undefined, "too_short"], [{}, 46000, undefined, "too_long"], [{ ctx: "mock", id: "m1:1" }, 61000, undefined, "mock_pass_needed"], [{ id: "l3q1" }, 5000, undefined, "attempt_needed"],
    [{}, 5000, new Uint8Array(0), "empty"], [{}, 5000, new Uint8Array(100), "bad_length"], [{}, 5000, new Uint8Array(3 * 1024 * 1024 + 1), "too_big"], [{ id: "bad id!" }, 5000, undefined, "attempt_needed"]];
  for (const [h, ms, body, code] of cases) { const r = await s.send(t, ms, h, body); assert.equal(r.body.error, code, JSON.stringify([h, ms, r.body])); }
  assert.equal(s.calls.length, 0); assert.equal(s.L.peek({ key: "waiu:speech:" + d }).n, 0); assert.equal(s.L.peek({ key: "waiu:all:" + d }).n, 0);
});

test("speech: units booked from the declared length, settled to the real one; hard stop; per-learner day; one call per attempt; retry once; units back on failure", async () => {
  const s = setup({ B1_SPEECH: "on", WAI_UNITS_SPEECH: "100" }); const t = await token("su1", "su1@example.com"); s.L.grant({ uid: "su1", courses: ["b1"], actor: "t" });
  let r = await s.send(t, 30000, { id: "a:1" }); assert.equal(r.status, 200);
  assert.equal(s.L.peek({ key: "waiu:speech:" + d }).n, Math.ceil(4.2 / 60 * 47), "settled to 4.2 s");
  r = await s.send(t, 30000, { id: "a:1" }); assert.equal(r.body.error, "already_done"); assert.equal(s.calls.length, 1, "no second call for the same attempt");
  // retry once on 503, then ok
  s.env._fail = [503]; r = await s.send(t, 5000, { id: "a:2" }); assert.equal(r.status, 200); assert.equal(s.calls.length, 3);
  // two failures: try again, units back, same attempt may be sent again
  const before = s.L.peek({ key: "waiu:speech:" + d }).n;
  s.env._fail = [503, 503]; r = await s.send(t, 5000, { id: "a:3" }); assert.equal(r.body.error, "try_again"); assert.equal(s.L.peek({ key: "waiu:speech:" + d }).n, before);
  assert.equal((await s.send(t, 5000, { id: "a:3" })).status, 200);
  // not 429/503: no retry
  const n0 = s.calls.length; s.env._fail = [500]; r = await s.send(t, 5000, { id: "a:4" }); assert.equal(r.body.error, "try_again"); assert.equal(s.calls.length, n0 + 1);
  // pool hard stop: 100 units = ~2 min booked; a 45 s answer books 36
  s.L.take({ key: "waiu:speech:" + d, amount: 80, limit: 1e9, ttl_s: 9999 });
  const c0 = s.calls.length; r = await s.send(t, 45000, { id: "a:5" }); assert.equal(r.body.error, "busy_today"); assert.equal(s.calls.length, c0);
  // the day's total also stops it
  const s2 = setup({ B1_SPEECH: "on", WAI_UNITS_DAY: "10" }); const t2 = await token("su2", "su2@example.com"); s2.L.grant({ uid: "su2", courses: ["b1"], actor: "t" });
  assert.equal((await s2.send(t2, 30000)).body.error, "busy_today");
  // per learner per day (lessons)
  const s3 = setup({ B1_SPEECH: "on", SPEECH_MS_PER_LEARNER_DAY: "20000" }); const t3 = await token("su3", "su3@example.com"); s3.L.grant({ uid: "su3", courses: ["b1"], actor: "t" });
  assert.equal((await s3.send(t3, 15000, { id: "b:1" })).status, 200);
  assert.equal(s3.L.peek({ key: `spms:su3:${d}` }).n, 4200, "counted for the real length");
  assert.equal((await s3.send(t3, 16000, { id: "b:2" })).body.error, "speech_daily_limit");
  // two answers at the same moment: the second can't pass the cap too; a failed one gives its minutes back
  const s4 = setup({ B1_SPEECH: "on", SPEECH_MS_PER_LEARNER_DAY: "20000" }); const t4 = await token("su4", "su4@example.com"); s4.L.grant({ uid: "su4", courses: ["b1"], actor: "t" });
  let during = null; const run0 = s4.env.AI.run; s4.env.AI.run = async (m, i) => { during = s4.L.peek({ key: `spms:su4:${d}` }).n; return run0(m, i); };
  assert.equal((await s4.send(t4, 15000, { id: "c:1" })).status, 200);
  assert.equal(during, 15000, "the declared length is already counted while the AI runs, so a second answer at the same moment sees it");
  s4.env.AI.run = run0;
  s4.env._fail = [503, 503]; assert.equal((await s4.send(t4, 10000, { id: "c:3" })).body.error, "try_again");
  assert.equal(s4.L.peek({ key: `spms:su4:${d}` }).n, 4200, "failed answer's minutes given back");
});

test("speech: nothing kept (no audio, no words in the ledger or logs)", async () => {
  const s = setup({ B1_SPEECH: "on" }); const t = await token("sn1", "sn1@example.com"); s.L.grant({ uid: "sn1", courses: ["b1"], actor: "t" });
  const logs = []; const orig = console.log; console.log = (...a) => { logs.push(a.join(" ")); };
  try { assert.equal((await s.send(t, 5000)).status, 200); } finally { console.log = orig; }
  const dump = JSON.stringify(s.L.sql.exec("SELECT name FROM sqlite_master WHERE type='table'").toArray().map((x) => s.L.all(`SELECT * FROM ${x.name}`)));
  assert.ok(!/cooking/i.test(dump), "no words stored"); assert.ok(!logs.some((l) => /cooking|sn1/i.test(l)), "no words or account in logs");
});

test("speech in a mock: the mock pass is the turn token; Start holds 5 min of speech when the page records; answers spend the mock's own hold; 60 s max; ended mock refused", async () => {
  const H = { "cf-connecting-ip": "203.0.113.61" };
  const s = setup({ B1_SPEECH: "on", OPEN_PLACES: "b1", AZURE_SPEECH_KEY: "az-test", FREE_AI_MOCKS_PER_DAY: "25", WAI_UNITS_MOCK: "7000", WAI_UNITS_PER_MOCK: "420", WAI_MOCK_FINISH_BUFFER: "600" });
  const t = await token("sm1", "sm1@example.com"); s.L.grant({ uid: "sm1", courses: ["b1"], actor: "t" });
  const st = await s.call("POST", "/v1/mock/start", { auth: t, json: { course: "b1", start_id: "start-sm1", speech: true }, headers: H });
  assert.equal(st.status, 200, JSON.stringify(st.body));
  const pass = st.body.mock_pass;
  const pool0 = s.L.peek({ key: "waiu:mock:" + d }).n; assert.equal(pool0, 420 + 235, "Start holds AI + 5 min of speech");
  assert.equal((await s.send(t, 5000, { ctx: "mock", id: "t1:1", pass: "wrong-pass-123456" })).body.error, "mock_pass_needed");
  assert.equal((await s.send(t, 61000, { ctx: "mock", id: "t1:1", pass })).body.error, "too_long");
  const r = await s.send(t, 60000, { ctx: "mock", id: "t1:1", pass }); assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(s.L.peek({ key: "waiu:mock:" + d }).n, pool0, "spent from the mock's own hold: the pool does not grow");
  assert.equal(s.L.peek({ key: "waiu:speech:" + d }).n, 0, "lesson pool untouched");
  assert.equal(s.L.peek({ key: `spms:sm1:${d}` }).n, 0, "mock answers don't use the learner's lesson minutes");
  // the mock ends (cancel): the pass can no longer be used
  await s.call("POST", "/v1/mock/cancel", { auth: t, json: { course: "b1", reason: "service" }, headers: { ...H, "x-jaemi-mock-pass": pass } });
  assert.equal((await s.send(t, 5000, { ctx: "mock", id: "t1:2", pass })).body.error, "mock_pass_needed");
  // without the speech flag Start holds only the AI part
  const t2 = await token("sm2", "sm2@example.com"); s.L.grant({ uid: "sm2", courses: ["b1"], actor: "t" });
  const before = s.L.peek({ key: "waiu:mock:" + d }).n;
  assert.equal((await s.call("POST", "/v1/mock/start", { auth: t2, json: { course: "b1", start_id: "start-sm2" }, headers: { "cf-connecting-ip": "203.0.113.62" } })).status, 200);
  assert.equal(s.L.peek({ key: "waiu:mock:" + d }).n - before, 420);
});
