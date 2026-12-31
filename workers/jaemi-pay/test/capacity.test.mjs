// Capacity for the 20 free places (26 Dec): 20 paid-tier learners, fake Azure voice, fake AI.
// Live examiner lines per full mock are taken from the recorded test mocks (about 14 lines, 2,400–3,200 characters).
import test from "node:test";
import assert from "node:assert/strict";
import { token, makeEnv, caller } from "./harness.mjs";

const env = makeEnv({ TURNS_PER_DAY_FREE: "40" });
const call = caller(env);
const A = (method, path, json) => call(method, path, { auth: env.ADMIN_KEY, json });
const L = env._ledger;
const day = () => new Date().toISOString().slice(0, 10);
const azure = [];
const real = globalThis.fetch;
const line = (i, n) => (`Line ${i} of mock ${n}. ` + "That sounds interesting. Can you tell me a little more about why you chose it and how it has changed your life? ".repeat(3)).slice(0, 200);
const MOCK_LINES = (n, chars) => Array.from({ length: Math.ceil(chars / 200) }, (_, i) => line(i, n));

async function fullMock(t, n, chars = 2800) {
  const s = await call("POST", "/v1/mock/start", { auth: t, json: {} });
  if (s.status !== 200) return { started: false, error: s.body.error };
  const pass = { "x-jaemi-mock-pass": s.body.mock_pass };
  let voiced = 0, refused = 0, err = "";
  for (const text of MOCK_LINES(n, chars)) {
    const r = await call("POST", "/v1/mock/tts", { auth: t, json: { text, voice: "m" }, headers: pass });
    if (r.status === 200) voiced++; else { refused++; err = err || (r.body && r.body.error); }
  }
  const rep = await call("POST", "/v1/examiner/report", { auth: t, json: { history: [{ r: "e", t: "Hello" }, { r: "c", t: "Hi" }] }, headers: pass });
  return { started: true, voiced, refused, err, reported: rep.status };
}

test("20 free-place learners: one full spoken mock each on the same day, then a second, then a month", async () => {
  globalThis.fetch = async (url, init) => String(url).includes(".tts.speech.microsoft.com/") ? (azure.push(Date.now()), new Response(Buffer.from("ID3fake"), { headers: { "content-type": "audio/mpeg" } })) : real(url, init);
  env.AZURE_SPEECH_KEY = "az-test";
  // This test packs a day of voice into a few seconds to check character budgets; the per-minute pace has its own test below.
  env.TTS_PER_MINUTE = "100000"; env.TTS_PER_10S = "100000";
  L.db.prepare("DELETE FROM settings WHERE k = 'guard'").run(); // the real guard: paid 10 a day, 60 a month
  try {
    const learners = [];
    for (let i = 0; i < 20; i++) { await A("POST", "/v1/admin/grant", { uid: "fp" + i, courses: ["b1"] }); learners.push(await token("fp" + i, `fp${i}@example.com`)); }
    // Day 1: everyone takes one full mock (2,800 live characters each).
    const day1 = await Promise.all(learners.map((t, i) => fullMock(t, i)));
    const monthUsed = () => (L.db.prepare("SELECT n FROM counters WHERE k LIKE 'tts:all:%'").get() || { n: 0 }).n;
    console.log("day 1:", day1.filter((r) => r.refused === 0).length, "of 20 mocks fully voiced; Azure calls", azure.length, "; month characters", monthUsed());
    assert.ok(day1.every((r) => r.started && r.refused === 0), JSON.stringify(day1.find((r) => r.refused)));
    assert.equal(monthUsed(), 20 * 2793, "unused reserved voice is given back after the report");
    // Status before a second mock: is a whole mock's worth of voice left?
    const st = (await call("GET", "/v1/mock/status", { auth: learners[0] })).body;
    console.log("after one mock, learner 0: voice_chars_left", st.voice_chars_left, "can_start", st.can_start, "mocks_left_today", st.mocks_left_today);
    // Day 1: a second mock by the same learner.
    const second = await fullMock(learners[0], 100);
    console.log("second mock same day:", JSON.stringify(second));
    // Over a month: everyone takes another mock each new day until the monthly voice runs out.
    let mocks = 20, firstShort = null, refusedAtStart = 0;
    for (let d = 2; d <= 10 && !firstShort; d++) {
      L.db.prepare("DELETE FROM counters WHERE k LIKE 'tts:fp%' OR k LIKE 'mock:day:%'").run();
      for (let i = 0; i < 20 && !firstShort; i++) { const r = await fullMock(learners[i], d * 100 + i); if (!r.started) { refusedAtStart++; continue; } mocks++; if (r.refused) firstShort = { day: d, learner: i, mocksBefore: mocks - 1, ...r }; }
    }
    console.log("month:", mocks, "full spoken mocks started and finished; first refused at Start:", refusedAtStart ? "yes" : "no", "; mid-mock voice cut:", JSON.stringify(firstShort), "; month characters", monthUsed());
    // A mock that started is never cut short: it either has its whole voice or it doesn't start.
    assert.ok(!firstShort || !firstShort.started, "a started mock ran out of voice");
  } finally { globalThis.fetch = real; delete env.AZURE_SPEECH_KEY; delete env.TTS_PER_MINUTE; delete env.TTS_PER_10S; }
});

test("Azure busy: one retry voices the line; a line over the pace waits for a slot; no slot = no Azure call", async () => {
  let n = 0; const seen = [];
  globalThis.fetch = async (url, init) => { if (!String(url).includes(".tts.speech.microsoft.com/")) return real(url, init); n++; seen.push(Date.now()); return n === 1 ? new Response("busy", { status: 429 }) : new Response(Buffer.from("ID3fake"), { headers: { "content-type": "audio/mpeg" } }); };
  env.AZURE_SPEECH_KEY = "az-test"; env.TTS_RETRY_MS = "10"; env.TTS_PER_MINUTE = "1000"; env.TTS_PER_10S = "1000";
  L.db.prepare("DELETE FROM counters WHERE k LIKE 'tts:%'").run(); L.db.prepare("DELETE FROM rate_hits").run();
  try {
    await A("POST", "/v1/admin/grant", { uid: "busy1", courses: ["b1"] }); const t = await token("busy1", "busy1@example.com");
    const s = await call("POST", "/v1/mock/start", { auth: t, json: {} }); assert.equal(s.status, 200, JSON.stringify(s.body));
    const r = await call("POST", "/v1/mock/tts", { auth: t, json: { text: "A busy moment.", voice: "m" }, headers: { "x-jaemi-mock-pass": s.body.mock_pass } });
    assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(n, 2);
    // pacing (Jaemi 15:46, Jamie 16:00): a rolling 60 s window. A line over it waits for a slot; if none comes in time
    // NO request goes to Azure (Jamie 16:25 B): 503 tts_busy, counted as paced; the page tries the line again quietly.
    const tts = (x) => call("POST", "/v1/mock/tts", { auth: t, json: { text: "Pace " + x, voice: "m" }, headers: { "x-jaemi-mock-pass": s.body.mock_pass } });
    L.db.prepare("DELETE FROM rate_hits").run(); L.db.prepare("DELETE FROM counters WHERE k LIKE 'tts:paced:%'").run();
    env.TTS_PER_MINUTE = "1"; env.TTS_PACE_MAX_MS = "0"; n = 1; seen.length = 0;
    assert.equal((await tts("one")).status, 200); const two = await tts("two");
    assert.equal(two.status, 503); assert.equal(two.body.error, "tts_busy");
    assert.equal(seen.length, 1, "a refused slot makes no outbound call");
    assert.equal(L.db.prepare("SELECT n FROM counters WHERE k LIKE 'tts:paced:%'").get().n, 1);
    // A short wait: the window frees a slot within the allowed wait, so the line waits and plays.
    L.db.prepare("DELETE FROM rate_hits").run();
    L.db.prepare("INSERT INTO rate_hits (k, t) VALUES ('tts:roll', ?)").run(Date.now() - 59700);
    env.TTS_PACE_MAX_MS = "3000"; const t0 = Date.now();
    assert.equal((await tts("three")).status, 200);
    assert.ok(Date.now() - t0 >= 200, "it waited for the oldest call to leave the window");
  } finally { globalThis.fetch = real; for (const k of ["AZURE_SPEECH_KEY", "TTS_RETRY_MS", "TTS_PER_MINUTE", "TTS_PER_10S", "TTS_PACE_MAX_MS"]) delete env[k]; }
});

test("free place: free AI only (examiner, helper), report built by our code, 4 mocks a month and 1 a day; a paying learner keeps Claude", async () => {
  const { lastAI } = await import("./harness.mjs");
  L.db.prepare("DELETE FROM settings WHERE k = 'guard'").run();
  L.db.prepare("INSERT INTO ents (uid, email, course, source, granted) VALUES (?,?,?,?,?)").run("pl1", "pl1@example.com", "b1", "place:pl1", new Date().toISOString());
  const t = await token("pl1", "pl1@example.com"), n = lastAI.length, g = env.AI.calls.length;
  const st = (await call("GET", "/v1/mock/status", { auth: t })).body;
  assert.equal(st.mocks_left_month, 4); assert.equal(st.mocks_left_today, 1); assert.equal(st.ai, "full");
  const s = await call("POST", "/v1/mock/start", { auth: t, json: {} }); assert.equal(s.status, 200, JSON.stringify(s.body));
  const pass = { "x-jaemi-mock-pass": s.body.mock_pass };
  assert.equal((await call("POST", "/v1/examiner/turn", { auth: t, json: { said: "I live in Leeds." }, headers: pass })).status, 200);
  const rp = await call("POST", "/v1/examiner/report", { auth: t, json: { history: [{ r: "c", p: 1, t: "I live in Leeds." }] }, headers: pass });
  assert.equal(rp.status, 200); assert.equal(rp.body.source, "code", "a free place's report is built by our code, with no AI call");
  assert.equal((await call("POST", "/v1/lesson/help", { auth: t, json: { course: "b1", lesson: "l1", ask: "How do I say I like tea?", lang: "en" } })).status, 200);
  assert.equal(lastAI.length, n, "no Claude call for a free place"); assert.ok(env.AI.calls.length >= g + 2); // the turn and the helper; the report makes no AI call
  assert.equal((await call("POST", "/v1/mock/start", { auth: t, json: {} })).body.error, "daily_limit", "1 a day");
  // even if admin points the free slots at Claude, a free place never reaches it
  await A("PUT", "/v1/admin/ai-config", { free: { turn: "anthropic:claude-haiku-5-5" } });
  L.db.prepare("DELETE FROM counters WHERE k LIKE 'mock:day:pl1:%'").run();
  const s2 = await call("POST", "/v1/mock/start", { auth: t, json: {} });
  await call("POST", "/v1/examiner/turn", { auth: t, json: { said: "hi" }, headers: { "x-jaemi-mock-pass": s2.body.mock_pass } });
  assert.equal(lastAI.length, n);
  await env.JPAY.delete("cfg:ai");
  L.db.prepare("UPDATE counters SET n = 4 WHERE k LIKE 'mock:mon:pl1:%'").run(); L.db.prepare("DELETE FROM counters WHERE k LIKE 'mock:day:pl1:%'").run();
  assert.equal((await call("POST", "/v1/mock/start", { auth: t, json: {} })).body.error, "monthly_limit", "4 a month");
});

test("free AI booked per whole mock before Start: when the day's free AI is booked, Start is refused up front; a mock left at the start gives its booking back", async () => {
  L.db.prepare("DELETE FROM settings WHERE k = 'guard'").run();
  env.FREE_AI_MOCKS_PER_DAY = "2"; L.db.prepare("DELETE FROM counters WHERE k LIKE 'faim:%' OR k LIKE 'tts:%'").run();
  try {
    const ts = [];
    for (let i = 0; i < 3; i++) { L.db.prepare("INSERT INTO ents (uid, email, course, source, granted) VALUES (?,?,?,?,?)").run("fb" + i, `fb${i}@example.com`, "b1", "place:fb" + i, new Date().toISOString()); ts.push(await token("fb" + i, `fb${i}@example.com`)); }
    const s0 = await call("POST", "/v1/mock/start", { auth: ts[0], json: {} }), s1 = await call("POST", "/v1/mock/start", { auth: ts[1], json: {} });
    assert.equal(s0.status, 200); assert.equal(s1.status, 200);
    const st = (await call("GET", "/v1/mock/status", { auth: ts[2] })).body; assert.equal(st.can_start, false); assert.equal(st.why_not, "free_ai_full");
    assert.equal((await call("POST", "/v1/mock/start", { auth: ts[2], json: {} })).body.error, "free_ai_full");
    // learner 1 leaves at the start: the booking goes back and learner 2 can start
    assert.equal((await call("POST", "/v1/mock/cancel", { auth: ts[1], json: {}, headers: { "x-jaemi-mock-pass": s1.body.mock_pass } })).body.refunded, true);
    assert.equal((await call("POST", "/v1/mock/start", { auth: ts[2], json: {} })).status, 200);
    // a paying learner is never held by the free AI's day
    await A("POST", "/v1/admin/grant", { uid: "fbp", courses: ["b1"] });
    assert.equal((await call("POST", "/v1/mock/start", { auth: await token("fbp", "fbp@example.com"), json: {} })).status, 200);
  } finally { env.FREE_AI_MOCKS_PER_DAY = "100000"; }
});
