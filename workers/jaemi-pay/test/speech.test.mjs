// B1 speech to text (MODULE-PLAN 3-4, Jamie 2 Jan 12:03 + 12:59): switch and access, browser preflight, length read from
// the file before any AI call, one run per attempt id, worst case booked first, mock give-back, test pool, nothing kept.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makeEnv, caller, token } from "./harness.mjs";

const d = new Date().toISOString().slice(0, 10);
const fx = (f) => new Uint8Array(readFileSync(new URL("./fixtures/audio/" + f, import.meta.url)));
// A real PCM WAV of `ms` milliseconds (16 kHz mono 16-bit), so the server reads its true length.
function wav(ms) {
  const n = Math.round(ms * 32), b = new Uint8Array(44 + n), v = new DataView(b.buffer), w = (o, s) => [...s].forEach((c, i) => (b[o + i] = c.charCodeAt(0)));
  w(0, "RIFF"); v.setUint32(4, 36 + n, true); w(8, "WAVE"); w(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, n, true);
  for (let i = 44; i < b.length; i++) b[i] = (i * 7) & 0xff;
  return b;
}
function setup(extra = {}) {
  const env = makeEnv({ FREE_ONLY_COURSES: "b1", WAI_UNITS_DAY: "9000", WAI_UNITS_SPEECH: "1400", WAI_MOCK_FINISH_BUFFER: "600", ...extra }), call = caller(env), L = env._ledger.inst;
  const calls = []; const base = env.AI.run.bind(env.AI);
  env.AI.run = async (model, input) => {
    if (!model.includes("whisper")) return base(model, input);
    calls.push({ model, len: input.audio.length, lang: input.language });
    if (env._hook) await env._hook();
    if (env._fail && env._fail.length) {
      const f = env._fail.shift();
      if (f === "m429") throw new Error("AI 429 Too Many Requests"); // named only in the message
      if (f === "bad") return { result: "unexpected provider output", transcription_info: { duration: 5 } }; // 200 but no text
      if (f) throw Object.assign(new Error("AI " + f), { status: f });
    }
    return { text: env._text ?? " I like cooking with my family. ", transcription_info: { duration: env._dur ?? 4.2 } };
  };
  const tokens = {};
  const lessonToken = async (t, lesson) => (tokens[t + lesson] ||= (await call("GET", "/v1/b1/speech/token?lesson=" + lesson, { auth: t })).body.token);
  const send = async (t, ms, h = {}) => {
    const body = h.body || wav(h.fileMs ?? ms), lesson = h.lesson || "l3", ctx = h.ctx || "lesson";
    const headers = { "content-type": h.type || "audio/wav", "x-jaemi-ms": String(ms), "x-jaemi-attempt": h.id || "s1-l3q1:1", "x-jaemi-lesson": lesson, "x-jaemi-context": ctx };
    if (ctx === "lesson" && h.tok !== false) headers["x-jaemi-speech-token"] = h.tok || (await lessonToken(t, lesson)) || "";
    if (h.pass) headers["x-jaemi-mock-pass"] = h.pass;
    if (h.origin) headers.origin = h.origin;
    return call("POST", "/v1/b1/speech", { auth: t, raw: body, headers });
  };
  return { env, call, L, calls, send };
}
const learner = async (s, uid) => { const t = await token(uid, uid + "@example.com"); s.L.grant({ uid, courses: ["b1"], actor: "t" }); return t; };
const mockEnv = { B1_SPEECH: "on", OPEN_PLACES: "b1", AZURE_SPEECH_KEY: "az-test", FREE_AI_MOCKS_PER_DAY: "25", WAI_UNITS_MOCK: "8500", WAI_UNITS_PER_MOCK: "420", MOCK_FAIL_QUIET_MS: "1" };
let ipn = 70;
const startMock = async (s, t, uid, speech) => { const H = { "cf-connecting-ip": "203.0.113." + ipn++ }; const r = await s.call("POST", "/v1/mock/start", { auth: t, json: { course: "b1", start_id: "start-" + uid, ...(speech ? { speech: true } : {}) }, headers: H }); assert.equal(r.status, 200, JSON.stringify(r.body)); return { pass: r.body.mock_pass, H }; };

test("switch and access: off = 404 before anything; 'test' = test accounts only; 'on' = B1 learners, lessons 1-2 for members; origin; B1_PAUSE", async () => {
  let s = setup(); const t = await learner(s, "sp1");
  assert.equal((await s.send(t, 5000, { tok: false })).status, 404);
  assert.equal((await s.call("GET", "/v1/b1/speech/token?lesson=l3", { auth: t })).status, 404);
  s = setup({ B1_SPEECH: "test" }); const lt = await learner(s, "sp2");
  assert.equal((await s.send(lt, 5000, { tok: false })).status, 404, "ordinary learner refused before any check or AI call"); assert.equal(s.calls.length, 0);
  const tt = await token("sp3", "sp3@example.com"); await s.env.JPAY.put("tester:sp3", "1");
  assert.equal((await s.send(tt, 5000)).status, 200, "test account works in test mode");
  s = setup({ B1_SPEECH: "on" }); const lt2 = await learner(s, "sp4"), out = await token("sp5", "sp5@example.com");
  assert.equal((await s.send(lt2, 5000)).status, 200);
  assert.equal((await s.send(out, 5000, { lesson: "l3" })).status, 402, "not on the course");
  assert.equal((await s.send(out, 5000, { lesson: "l1", id: "s1-l1q1:1" })).status, 200, "lessons 1-2 open to members");
  assert.equal((await s.send(lt2, 5000, { origin: "https://evil.example", id: "x:1" })).body.error, "origin");
  s.env.B1_PAUSE = "1"; assert.equal((await s.send(lt2, 5000, { id: "x:2" })).body.error, "b1_paused");
});

test("browser preflight allows the speech headers for jaemispace.com only (Jamie 12:59 point 1)", async () => {
  const s = setup({ B1_SPEECH: "on" });
  const want = ["x-jaemi-ms", "x-jaemi-attempt", "x-jaemi-lesson", "x-jaemi-context", "x-jaemi-speech-token", "x-jaemi-mock-pass", "content-type", "authorization"];
  for (const origin of ["https://jaemispace.com", "https://www.jaemispace.com"]) {
    const r = await s.call("OPTIONS", "/v1/b1/speech", { headers: { origin, "access-control-request-method": "POST", "access-control-request-headers": want.join(",") } });
    assert.ok(r.status === 204 || r.status === 200, String(r.status));
    assert.equal(r.headers.get("access-control-allow-origin"), origin);
    const allow = r.headers.get("access-control-allow-headers").split(",");
    for (const h of want) assert.ok(allow.includes(h), h + " allowed");
  }
  const bad = await s.call("OPTIONS", "/v1/b1/speech", { headers: { origin: "https://evil.example", "access-control-request-method": "POST" } });
  assert.ok(!bad.headers.get("access-control-allow-origin"), "other origins get no allow-origin");
});

test("lesson token: bound to account and lesson; needed for lesson answers", async () => {
  const s = setup({ B1_SPEECH: "on" }); const t = await learner(s, "tk1"), t2 = await learner(s, "tk2");
  const k = (await s.call("GET", "/v1/b1/speech/token?lesson=l3", { auth: t })).body; assert.match(k.token, /^[0-9a-f]{32}$/); assert.equal(k.expires_in, 1800);
  assert.equal((await s.call("GET", "/v1/b1/speech/token?lesson=l13", { auth: t })).body.error, "bad_lesson");
  assert.equal((await s.send(t, 5000, { tok: false })).body.error, "speech_token_needed");
  assert.equal((await s.send(t, 5000, { tok: k.token, lesson: "l4", id: "a:1" })).body.error, "speech_token_needed", "another lesson");
  assert.equal((await s.send(t2, 5000, { tok: k.token, id: "a:2" })).body.error, "speech_token_needed", "another account");
  assert.equal((await s.send(t, 5000, { tok: k.token, id: "a:3" })).status, 200);
  assert.equal(s.calls.length, 1);
});

test("length read from the file before any AI call; bad, mismatched or wrong-codec files refused with no call and nothing booked (point 2)", async () => {
  const s = setup({ B1_SPEECH: "on" }); const t = await learner(s, "sc1");
  const cases = [
    [{ type: "video/mp4" }, 5000, "audio_type"], [{ type: "audio/mpeg" }, 5000, "audio_type"], [{}, 100, "too_short"], [{}, 46000, "too_long"],
    [{ fileMs: 45000 }, 8000, "bad_length"], // Jamie's case: a real 45 s WAV declared as 8 s
    [{ fileMs: 46000 }, 44500, "too_long"], // declared under the cap, the file over it
    [{ type: "audio/mp4", body: new Uint8Array(4000).fill(7) }, 5000, "bad_audio"], // Jamie's case: 4,000 junk bytes called mp4
    [{ type: "audio/mp4", body: fx("clipmp3.mp4") }, 1800, "bad_audio"], // MP3 inside MP4: not AAC
    [{ body: new Uint8Array(0) }, 5000, "empty"], [{ body: new Uint8Array(3 * 1024 * 1024 + 1) }, 5000, "too_big"],
    [{ id: "bad id!" }, 5000, "attempt_needed"], [{ id: "l3q1" }, 5000, "attempt_needed"], [{ lesson: "l99", tok: "0".repeat(32) }, 5000, "bad_lesson"],
    [{ ctx: "mock", id: "m1:1" }, 5000, "mock_pass_needed"]];
  let i = 0; for (const [h, ms, code] of cases) { const r = await s.send(t, ms, { id: "c" + i++ + ":1", ...h }); assert.equal(r.body.error, code, JSON.stringify([h.type, ms, code, r.body])); }
  assert.equal(s.calls.length, 0, "no AI call for any refusal");
  assert.equal(s.L.peek({ key: "waiu:speech:" + d }).n, 0); assert.equal(s.L.peek({ key: "waiu:all:" + d }).n, 0); assert.equal(s.L.peek({ key: `spms:sc1:${d}` }).n, 0);
  // a small honest difference is fine (page timer vs file)
  assert.equal((await s.send(t, 5000, { fileMs: 5900, id: "ok:1" })).status, 200);
});

// Top-level MP4 boxes, to build files with their audio removed or cut (Jamie 14:05).
function boxes(u) { const v = new DataView(u.buffer, u.byteOffset, u.length), out = []; let o = 0; while (o + 8 <= u.length) { const z = v.getUint32(o); out.push([String.fromCharCode(...u.subarray(o + 4, o + 8)), o, z]); o += z; } return out; }
const without = (u, type) => { const k = boxes(u).filter((b) => b[0] !== type).map((b) => u.subarray(b[1], b[1] + b[2])); const out = new Uint8Array(k.reduce((a, x) => a + x.length, 0)); let o = 0; for (const x of k) { out.set(x, o); o += x.length; } return out; };
test("MP4 with its audio removed, cut short or pointing outside the data is refused before any call; real AAC and Opus still pass", async () => {
  const s = setup({ B1_SPEECH: "on" }); const t = await learner(s, "md1");
  const m4a = fx("clip.m4a"), frag = fx("clipfrag.mp4"), webm = fx("clip.webm");
  const stripped = without(m4a, "mdat"); assert.equal(stripped.length, 971, "Jamie's 971-byte file");
  const bad = [[stripped, "audio/mp4"], [without(frag, "mdat"), "audio/mp4"], [m4a.slice(0, m4a.length - 500), "audio/mp4"], [frag.slice(0, frag.length - 300), "audio/mp4"], [webm.slice(0, webm.length - 200), "audio/webm"]];
  // a fragmented file whose last fragment has lost most of its data
  const fb = boxes(frag), lastMdat = fb.filter((b) => b[0] === "mdat").pop(); const shortFrag = frag.slice(); new DataView(shortFrag.buffer).setUint32(lastMdat[1], 16);
  bad.push([new Uint8Array([...shortFrag.subarray(0, lastMdat[1] + 16), ...shortFrag.subarray(lastMdat[1] + lastMdat[2])]), "audio/mp4"]);
  let i = 0; for (const [body, type] of bad) { const r = await s.send(t, 1800, { body, type, id: "m" + i++ + ":1" }); assert.equal(r.body.error, "bad_audio", "case " + (i - 1) + " " + JSON.stringify(r.body)); }
  assert.equal(s.calls.length, 0, "no AI call for any of them");
  for (const [f, type] of [["clip.m4a", "audio/mp4"], ["clipfrag.mp4", "audio/mp4"], ["clip.webm", "audio/webm"]]) assert.equal((await s.send(t, 1800, { body: fx(f), type, id: "ok" + i++ + ":1" })).status, 200, f);
});

test("Ogg is refused before any call, valid or not (Jamie 15:59: final header without audio, header-only file)", async () => {
  const s = setup({ B1_SPEECH: "on" }); const t = await learner(s, "og1"), ogg = fx("clip.ogg");
  const cases = [ogg, ogg.slice(0, 3262), new Uint8Array([...ogg.subarray(0, 203)])];
  let i = 0; for (const body of cases) { const r = await s.send(t, 1800, { body, type: "audio/ogg", id: "o" + i++ + ":1" }); assert.deepEqual([r.status, r.body.error], [415, "bad_audio"]); }
  assert.equal(s.calls.length, 0); assert.equal(s.L.peek({ key: "waiu:all:" + d }).n, 0);
});

test("the formats the page records are read correctly: MP4/M4A (also fragmented), WebM (also without a duration), WAV", async () => {
  const s = setup({ B1_SPEECH: "on" }); const t = await learner(s, "fm1");
  const files = [["clip.m4a", "audio/mp4", 1807], ["clipfrag.mp4", "audio/mp4", 1807], ["clip.webm", "audio/webm", 1781], ["cliplive.webm", "audio/webm", 1781], ["clip.wav", "audio/wav", 1765]];
  let i = 0; for (const [f, type, ms] of files) {
    const r = await s.send(t, 1800, { body: fx(f), type, id: "f" + i++ + ":1" });
    assert.equal(r.status, 200, f + " " + JSON.stringify(r.body)); assert.equal(r.body.ms, Math.max(ms, 1800), f);
  }
});

test("units: worst case booked before the call; settled to max(file, declared, Whisper); over the booking sets the overage flag; never shrunk by a voice-trimmed figure", async () => {
  const s = setup({ B1_SPEECH: "on" }); const t = await learner(s, "su1");
  let during = null; s.env._hook = async () => { during = s.L.peek({ key: "waiu:speech:" + d }).n; };
  s.env._dur = 4.2; assert.equal((await s.send(t, 30000, { id: "u:1" })).status, 200);
  assert.equal(during, 2 * 24, "two calls' worth booked before the first call (30 s = 24 units each)");
  assert.equal(s.L.peek({ key: "waiu:speech:" + d }).n, 24, "settled to the file's 30 s, not Whisper's trimmed 4.2 s");
  s.env._dur = 200; assert.equal((await s.send(t, 30000, { id: "u:2" })).status, 200);
  assert.equal(s.L.peek({ key: "waiu:speech:" + d }).n, 24 + Math.ceil((200 / 60) * 47), "Whisper's longer figure recorded truthfully");
  assert.equal(s.L.peek({ key: "waiu:over:" + d }).n, 1, "overage flag set: new AI bookings stop for today");
  s.env._dur = 4.2; assert.equal((await s.send(t, 5000, { id: "u:3" })).body.error, "busy_today");
  // the day's hard stop: nothing booked, no call
  const s2 = setup({ B1_SPEECH: "on", WAI_UNITS_DAY: "620" }); const t2 = await learner(s2, "su2");
  assert.equal((await s2.send(t2, 30000, { id: "h:1" })).body.error, "busy_today", "9,000 minus the 600 finish buffer applies to lessons"); assert.equal(s2.calls.length, 0);
});

test("one run per attempt id (point 3): unknown failures stay charged and never run again; a certain no-run may be resent; concurrent repeats run once", async () => {
  const s = setup({ B1_SPEECH: "on" }); const t = await learner(s, "sa1"), u = 4; // 5 s = 4 units
  // Jamie's case: the same attempt sent twice after two 503s each: now 2 calls in all, the repeat never runs.
  s.env._fail = [503, 503]; let r = await s.send(t, 5000, { id: "a:1" }); assert.equal(r.body.error, "try_again"); assert.equal(s.calls.length, 2);
  assert.equal(s.L.peek({ key: "waiu:speech:" + d }).n, 2 * u, "both tries may have run: both stay charged");
  r = await s.send(t, 5000, { id: "a:1" }); assert.equal(r.body.error, "already_done"); assert.equal(s.calls.length, 2, "no third or fourth call");
  // rate-limited twice (certain: Whisper never ran): nothing charged, the same id may come again
  s.env._fail = [429, 429]; r = await s.send(t, 5000, { id: "a:2" }); assert.equal(r.body.error, "try_again"); assert.equal(s.L.peek({ key: "waiu:speech:" + d }).n, 2 * u);
  assert.equal((await s.send(t, 5000, { id: "a:2" })).status, 200, "resent after a certain no-run");
  // one 503 then success: the first try stays charged as well
  const before = s.L.peek({ key: "waiu:speech:" + d }).n; s.env._fail = [503]; assert.equal((await s.send(t, 5000, { id: "a:3" })).status, 200);
  assert.equal(s.L.peek({ key: "waiu:speech:" + d }).n - before, 2 * u);
  // another kind of failure: no second try
  const n0 = s.calls.length; s.env._fail = [500]; assert.equal((await s.send(t, 5000, { id: "a:4" })).body.error, "try_again"); assert.equal(s.calls.length, n0 + 1);
  // after a success (reply lost on the way): the same id never runs again
  const n1 = s.calls.length; assert.equal((await s.send(t, 5000, { id: "a:2" })).body.error, "already_done"); assert.equal(s.calls.length, n1);
  // two identical sends at the same moment: one call
  let release; s.env._hook = () => new Promise((ok) => (release = ok));
  const p1 = s.send(t, 5000, { id: "a:5" }); await new Promise((ok) => setTimeout(ok, 20));
  const r2 = await s.send(t, 5000, { id: "a:5" }); release(); s.env._hook = null; const r1 = await p1;
  assert.deepEqual([r1.status, r2.body.error], [200, "already_done"]);
  // Jamie 14:05: a 200 with no text still ran: used, not tried again, and the same id never runs again
  const c2 = s.calls.length, u2 = s.L.peek({ key: "waiu:speech:" + d }).n, m2 = s.L.peek({ key: `spms:sa1:${d}` }).n;
  s.env._fail = ["bad"]; assert.equal((await s.send(t, 5000, { id: "a:6" })).body.error, "try_again");
  assert.equal(s.calls.length, c2 + 1, "no second try after a malformed answer");
  assert.equal(s.L.peek({ key: "waiu:speech:" + d }).n - u2, u, "counted as used"); assert.equal(s.L.peek({ key: `spms:sa1:${d}` }).n - m2, 5000, "minutes stay used");
  assert.equal((await s.send(t, 5000, { id: "a:6" })).body.error, "already_done"); assert.equal(s.calls.length, c2 + 1);
  // a 429 named only in the message is not proof it didn't run: both tries charged, id used
  const u3 = s.L.peek({ key: "waiu:speech:" + d }).n; s.env._fail = ["m429", "m429"];
  assert.equal((await s.send(t, 5000, { id: "a:7" })).body.error, "try_again"); assert.equal(s.L.peek({ key: "waiu:speech:" + d }).n - u3, 2 * u);
  assert.equal((await s.send(t, 5000, { id: "a:7" })).body.error, "already_done");
  // the same id in another lesson is another attempt (ids are bound to account + lesson/mock)
  assert.equal((await s.send(t, 5000, { id: "a:5", lesson: "l4" })).status, 200);
});

test("per learner: 8 minutes a day, counted while in flight, topped up to Whisper's figure, given back only on a certain no-run", async () => {
  const s = setup({ B1_SPEECH: "on", SPEECH_MS_PER_LEARNER_DAY: "20000" }); const t = await learner(s, "pl1");
  let during = null; s.env._hook = async () => { during = s.L.peek({ key: `spms:pl1:${d}` }).n; };
  assert.equal((await s.send(t, 8000, { id: "b:1" })).status, 200); assert.equal(during, 8000);
  s.env._hook = null; assert.equal((await s.send(t, 13000, { id: "b:2" })).body.error, "speech_daily_limit");
  s.env._fail = [429, 429]; await s.send(t, 5000, { id: "b:3" }); assert.equal(s.L.peek({ key: `spms:pl1:${d}` }).n, 8000, "certain no-run: minutes back");
  s.env._fail = [503, 503]; await s.send(t, 5000, { id: "b:4" }); assert.equal(s.L.peek({ key: `spms:pl1:${d}` }).n, 13000, "unknown: minutes stay used");
  s.env._dur = 7; assert.equal((await s.send(t, 5000, { id: "b:5" })).status, 200); assert.equal(s.L.peek({ key: `spms:pl1:${d}` }).n, 20000, "topped up to Whisper's 7 s");
});

test("speech in a mock: pass as turn token, spends the mock's hold; a service failure gives the attempt back exactly once; no words is not a failure (point 4)", async () => {
  const s = setup(mockEnv);
  // Start holds 5 min of speech only when the page records and the switch is on for learners
  const t = await learner(s, "sm1"), m = await startMock(s, t, "sm1", true);
  const pool0 = s.L.peek({ key: "waiu:mock:" + d }).n; assert.equal(pool0, 420 + 235);
  assert.equal((await s.send(t, 5000, { ctx: "mock", id: "t1:1", pass: "wrong-pass-123456" })).body.error, "mock_pass_needed");
  assert.equal((await s.send(t, 61000, { ctx: "mock", id: "t1:1", pass: m.pass })).body.error, "too_long");
  assert.equal((await s.send(t, 60000, { ctx: "mock", id: "t1:2", pass: m.pass })).status, 200);
  assert.equal(s.L.peek({ key: "waiu:mock:" + d }).n, pool0, "from the mock's own hold");
  assert.equal(s.L.peek({ key: "waiu:speech:" + d }).n, 0); assert.equal(s.L.peek({ key: `spms:sm1:${d}` }).n, 0);
  s.env._text = "   "; assert.equal((await s.send(t, 5000, { ctx: "mock", id: "t1:3", pass: m.pass })).body.error, "no_words");
  s.env._text = undefined;
  const mk = s.L.all("SELECT mk FROM mock_fail").length; assert.equal(mk, 0, "no words is not a service failure");
  // service failure, then cancel: the attempt is given back once
  s.env._fail = [503, 503]; assert.equal((await s.send(t, 5000, { ctx: "mock", id: "t1:4", pass: m.pass })).body.error, "try_again");
  assert.equal(s.L.all("SELECT mk FROM mock_fail").length, 1, "recorded like a failed examiner turn");
  assert.equal(s.L.peek({ key: `mock:day:sm1:${d}` }).n, 1);
  const c = await s.call("POST", "/v1/mock/cancel", { auth: t, json: { course: "b1", reason: "service" }, headers: { ...m.H, "x-jaemi-mock-pass": m.pass } });
  assert.equal(c.status, 200, JSON.stringify(c.body)); assert.equal(s.L.peek({ key: `mock:day:sm1:${d}` }).n, 0, "attempt given back");
  await s.call("POST", "/v1/mock/cancel", { auth: t, json: { course: "b1", reason: "service" }, headers: { ...m.H, "x-jaemi-mock-pass": m.pass } });
  assert.equal(s.L.peek({ key: `mock:day:sm1:${d}` }).n, 0, "exactly once");
  assert.equal((await s.send(t, 5000, { ctx: "mock", id: "t1:5", pass: m.pass })).body.error, "mock_pass_needed", "ended mock refused");
  // page closed without cancel: given back at the next status once quiet
  const t2 = await learner(s, "sm2"), m2 = await startMock(s, t2, "sm2", true);
  s.env._fail = [503, 503]; await s.send(t2, 5000, { ctx: "mock", id: "t2:1", pass: m2.pass });
  await new Promise((ok) => setTimeout(ok, 20));
  await s.call("GET", "/v1/mock/status?course=b1", { auth: t2, headers: m2.H });
  assert.equal(s.L.peek({ key: `mock:day:sm2:${d}` }).n, 0, "given back after the tab was closed");
  // recovery: after a failure the learner records again with a new id and carries on
  const t3 = await learner(s, "sm3"), m3 = await startMock(s, t3, "sm3", true);
  s.env._fail = [503, 503]; await s.send(t3, 5000, { ctx: "mock", id: "t3:1", pass: m3.pass });
  assert.equal((await s.send(t3, 5000, { ctx: "mock", id: "t3:2", pass: m3.pass })).status, 200, "recovered with a fresh recording");
  // B1 held mid-mock: recorded as our failure too
  const t4 = await learner(s, "sm4"), m4 = await startMock(s, t4, "sm4", true);
  s.env.B1_PAUSE = "1"; assert.equal((await s.send(t4, 5000, { ctx: "mock", id: "t4:1", pass: m4.pass })).body.error, "b1_paused");
  assert.ok(s.L.all("SELECT mk FROM mock_fail").length >= 1); s.env.B1_PAUSE = undefined;
  // without the speech flag Start holds only the AI part
  const t5 = await learner(s, "sm5"), before = s.L.peek({ key: "waiu:mock:" + d }).n; await startMock(s, t5, "sm5", false);
  assert.equal(s.L.peek({ key: "waiu:mock:" + d }).n - before, 420);
});

test("test accounts use their own capped pool, never learners' pools; no Start hold from the learners' mock pool for their speech (point 5)", async () => {
  const s = setup({ ...mockEnv, B1_SPEECH: "test", SPEECH_TEST_UNITS_DAY: "30" });
  const tt = await token("ts1", "ts1@example.com"); await s.env.JPAY.put("tester:ts1", "1");
  assert.equal((await s.send(tt, 5000, { id: "x:1" })).status, 200);
  assert.equal(s.L.peek({ key: "waiu:speechtest:" + d }).n, 4); assert.equal(s.L.peek({ key: "waiu:speech:" + d }).n, 0); assert.equal(s.L.peek({ key: `spms:ts1:${d}` }).n, 0);
  const m = await startMock(s, tt, "ts1", true); const mockPool = s.L.peek({ key: "waiu:mock:" + d }).n;
  assert.equal((await s.send(tt, 5000, { ctx: "mock", id: "y:1", pass: m.pass })).status, 200);
  assert.equal(s.L.peek({ key: "waiu:mock:" + d }).n, mockPool, "test mock speech doesn't touch the mock pool");
  assert.equal(s.L.peek({ key: "waiu:speechtest:" + d }).n, 8);
  assert.equal((await s.send(tt, 30000, { id: "x:2" })).body.error, "busy_today", "the test pool's cap holds");
});

test("nothing kept: no audio, no words in the ledger or logs, no account in logs; bad unit values change nothing", async () => {
  const s = setup({ B1_SPEECH: "on" }); const t = await learner(s, "sn1");
  const logs = []; const orig = console.log; console.log = (...a) => { logs.push(a.join(" ")); };
  try { assert.equal((await s.send(t, 5000)).status, 200); s.env._fail = [503, 503]; await s.send(t, 5000, { id: "z:2" }); } finally { console.log = orig; }
  const dump = JSON.stringify(s.L.sql.exec("SELECT name FROM sqlite_master WHERE type='table'").toArray().map((x) => s.L.all(`SELECT * FROM ${x.name}`)));
  assert.ok(!/cooking/i.test(dump), "no words stored"); assert.ok(!logs.some((l) => /cooking|sn1/i.test(l)), "no words or account in logs");
  const all0 = s.L.peek({ key: "waiu:all:" + d }).n;
  for (const amount of [NaN, -5, 1.5, "7"]) assert.equal(s.L.takeUnits({ pool: "speech", day: d, amount, poolLimit: 1400, dayLimit: 9000 }).ok, false);
  assert.equal(s.L.adjustUnits({ pool: "speech", day: d, delta: 0.5 }), false);
  assert.equal(s.L.peek({ key: "waiu:all:" + d }).n, all0);
});
