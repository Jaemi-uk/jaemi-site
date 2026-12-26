// 20 learners press Start together (Jaemi 15:46, Jamie 16:00): a discrete-time simulation on a fake clock that uses the REAL
// ledger steps (admitMock with the voice-capacity check, rateTake for the rolling 60 s voice window) and the page's flow:
// recorded lines cost nothing; a live line asks for a voice slot, waits for one (up to 20 s, the page allows 30 s), then
// plays. Fails if any line would be silent, if Azure could see more than 20 requests in any 60 s, or if Start lets in more
// mocks than the voice can carry. Prints the numbers for the coordinator.
import test from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./harness.mjs";
import { voiceRun } from "../src/media.js";

// One mock as the page runs it on the free AI (26 Dec): which examiner lines are recorded and which are live.
// Topic: 5 planned questions (recorded) each followed by a follow-up turn; Conversation: 2 subjects x 3 planned + 2 follow-ups.
// A follow-up question the AI makes up is live; ~30% are a recorded general follow-up. A move-on reaction is a recorded
// opener half the time, else one live short sentence. Intro, subject changes and closes are recorded.
function mockScript(rnd) {
  const L = [];
  const rec = (n) => L.push({ live: false, secs: n }), live = (chars) => L.push({ live: true, secs: chars / 14 });
  for (let i = 0; i < 4; i++) rec(5);
  for (let p = 0; p < 5; p++) { if (p) (rnd() < 0.5 ? rec(1.5) : live(25)); rec(4); (rnd() < 0.7 ? live(45) : rec(3)); }
  for (let s = 0; s < 2; s++) { rec(5); for (let q = 0; q < 3; q++) { if (q) (rnd() < 0.5 ? rec(1.5) : live(25)); rec(4); if (q < 2) (rnd() < 0.7 ? live(45) : rec(3)); } }
  rec(5); rec(4);
  return L;
}

test("20 learners start together: no silent line, never over Azure's 20 a minute, Start keeps within capacity", async () => {
  const env = makeEnv({ AZURE_SPEECH_KEY: "az-test", ...(process.env.SIM_CONC ? { MOCK_VOICE_CONCURRENT: process.env.SIM_CONC } : {}) }), Lg = env._ledger.inst;
  let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const vr = voiceRun(env), PER = +(env.TTS_PER_MINUTE || 18), MAXWAIT = 20000, PAGE = 30000;
  const t0 = Date.parse("2027-01-04T10:00:00Z"); let now = t0;
  const day = "2027-01-04", azure = [], learners = [], waits = [];
  for (let i = 0; i < 20; i++) learners.push({ i, state: "start", at: now + i * 300, script: mockScript(rnd), k: 0, waited: 0, startWait: 0 });
  let maxRun = 0, maxLineWait = 0, silent = 0, liveLines = 0, allLines = 0, firstStart = {}, refusedStart = 0, maxStartWait = 0;
  const admit = (l) => Lg.admitMock({ uid: "sim" + l.i + "-" + (l.tries || 0), pass: "p" + l.i + "x" + (l.tries || 0), mk: "mk" + l.i, passKey: "pk" + l.i + "-" + (l.tries || 0), d: day, ttl_s: 7200, now_s: Math.floor(now / 1000),
    kMon: "sm:" + l.i + (l.tries || 0), kDay: "sd:" + l.i + (l.tries || 0), mon: 99, day: 99,
    voice: { chars: 3500, dayKey: "svd:" + l.i + (l.tries || 0), dayLimit: 1e9, monKey: "svm", monLimit: 1e12 }, vrun: { ...vr, now_ms: now } });
  for (let step = 0; step < 200000 && learners.some((l) => l.state !== "done"); step++) {
    now += 100;
    for (const l of learners) {
      if (l.at > now || l.state === "done") continue;
      if (l.state === "start") {
        const r = admit(l);
        if (!r.ok) { assert.equal(r.why, "voice_busy"); refusedStart++; l.tries = (l.tries || 0) + 1; l.startWait = l.startWait || now; l.at = now + Math.min(r.wait_s, 60) * 1000; continue; } // the page's friendly wait, then Start again
        if (l.startWait) maxStartWait = Math.max(maxStartWait, now - l.startWait);
        firstStart[l.i] = now; l.state = "line"; l.at = now; continue;
      }
      if (l.state === "line") {
        const line = l.script[l.k];
        if (!line) { Lg.releaseVoice({ mk: "mk" + l.i, uid: "x" }); l.state = "done"; continue; }
        Lg.touchRun({ mk: "mk" + l.i, now_ms: now }); // every turn is a request that renews the mock's place
        if (!line.live) { allLines++; l.at = now + line.secs * 1000 + 15000; l.k++; continue; } // examiner speaks, learner answers ~15 s
        if (!l.asking) { l.asking = now; liveLines++; }
        const r = Lg.rateTake({ key: "tts:roll", limit: PER, window_ms: 60000, now_ms: now });
        const waited = now - l.asking;
        // No slot = no Azure call (Jamie 16:25 B): the server waits up to 20 s, then the page asks again quietly.
        if (r.ok) {
          allLines++; azure.push(now); waits.push(waited); maxLineWait = Math.max(maxLineWait, waited); if (waited + 1000 > PAGE) silent++;
          l.asking = 0; l.at = now + 1000 + line.secs * 1000 + 15000; l.k++;
        } else if (waited + 1000 > PAGE) { silent++; allLines++; l.asking = 0; l.at = now + 15000; l.k++; }
        else l.at = now + Math.min(r.wait_ms + 20, 2500);
      }
    }
    const running = Lg.mocksRunning({ window_ms: vr.window_ms, now_ms: now }).n; maxRun = Math.max(maxRun, running);
  }
  let peak = 0; for (let i = 0, j = 0; i < azure.length; i++) { while (azure[i] - azure[j] >= 60000) j++; peak = Math.max(peak, i - j + 1); }
  const lastEnd = (now - t0) / 60000;
  console.log(`voice sim: capacity ${vr.limit} mocks at once (TTS_PER_MINUTE ${PER}); most running at once ${maxRun}; Start asked to wait ${refusedStart} times, longest wait before Start ${(maxStartWait / 60000).toFixed(1)} min; live lines ${liveLines} of ${allLines} (${Math.round(liveLines / allLines * 100)}%); longest wait for a live line ${(maxLineWait / 1000).toFixed(1)} s (95% within ${(waits.sort((a, b) => a - b)[Math.floor(waits.length * 0.95)] / 1000).toFixed(1)} s, ${waits.filter((w) => w > 3000).length} over 3 s); silent lines ${silent}; Azure peak in any 60 s ${peak}; all 20 done after ${lastEnd.toFixed(1)} min`);
  assert.equal(learners.filter((l) => l.state === "done").length, 20, "every learner finished a mock");
  assert.equal(silent, 0, "a line would have gone silent");
  assert.ok(peak <= 20, "Azure saw more than 20 requests in 60 s: " + peak);
  assert.ok(maxRun <= vr.limit, "Start let in more mocks than the voice can carry");
  if (!process.env.SIM_CONC) assert.ok(maxLineWait <= 5000, "a live line waited more than 5 s at the default capacity");
});

test("Start when the voice is busy: a friendly wait with when to try again, no technical words; a finished mock frees the place", async () => {
  const { token, caller } = await import("./harness.mjs");
  const env = makeEnv({ AZURE_SPEECH_KEY: "az-test", MOCK_VOICE_CONCURRENT: "1" }), call = caller(env);
  for (const u of ["vb1", "vb2"]) await call("POST", "/v1/admin/grant", { auth: env.ADMIN_KEY, json: { uid: u, courses: ["b1"] } });
  const t1 = await token("vb1", "vb1@example.com"), t2 = await token("vb2", "vb2@example.com");
  const a = await call("POST", "/v1/mock/start", { auth: t1, json: {} }); assert.equal(a.status, 200, JSON.stringify(a.body));
  const b = await call("POST", "/v1/mock/start", { auth: t2, json: {} });
  assert.equal(b.status, 503); assert.equal(b.body.error, "voice_busy"); assert.ok(b.body.retry_after_s >= 30);
  assert.match(b.body.message, /A lot of people are taking a mock exam right now\. Please try again in about \d+ minutes?\./);
  assert.doesNotMatch(b.body.message, /\b(voice|limit|quota|azure|ai|error)\b/i);
  // The first learner finishes (report): the second can start.
  const r = await call("POST", "/v1/examiner/report", { auth: t1, json: { history: [{ r: "e", t: "Hello" }, { r: "c", t: "Hi there" }] }, headers: { "x-jaemi-mock-pass": a.body.mock_pass } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal((await call("POST", "/v1/mock/start", { auth: t2, json: {} })).status, 200);
});

test("a running mock keeps its voice place while it makes requests; a quiet one drops out (Jaemi Pay review)", async () => {
  const env = makeEnv({}), L = env._ledger.inst, vr = { limit: 1, window_ms: 8 * 60000 };
  L.sql.exec("DELETE FROM rate_hits WHERE k LIKE 'mockrun|%'");
  const t0 = 1_900_000_000_000;
  L.sql.exec("INSERT INTO rate_hits (k, t) VALUES (?, ?)", "mockrun|hb-a", t0);
  // 25 minutes of a long mock, a request every 3 minutes: always still running
  for (let m = 3; m <= 25; m += 3) L.touchRun({ mk: "hb-a", now_ms: t0 + m * 60000 });
  assert.equal(L.mocksRunning({ window_ms: vr.window_ms, now_ms: t0 + 26 * 60000 }).n, 1, "a long mock still holds its place");
  // quiet for more than 8 minutes: it no longer counts
  assert.equal(L.mocksRunning({ window_ms: vr.window_ms, now_ms: t0 + 34 * 60000 }).n, 0);
});
