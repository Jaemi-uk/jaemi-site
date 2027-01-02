// B1 speech to text (MODULE-PLAN sections 3-4, Jaemi 2 Jan 11:51: "send recordings to Cloudflare or Azure to turn into
// text, keep nothing" = ok). POST /v1/b1/speech with the recorded answer as the raw body.
// - Free Workers AI Whisper only; no paid fallback, no other route.
// - Length is read from the file itself (audiolen.js) before any AI call; unreadable, wrong codec or a length far from
//   the page's figure is refused (Jamie 2 Jan 12:59, point 2). Booked from the larger of the two.
// - One attempt id runs at most once (point 3): a repeat gets 409 already_done and never calls the AI again. Units for
//   the worst case (the call and its one retry) are booked before the first call; a share is given back only when it is
//   certain Whisper did not run (HTTP 429 or nothing sent). Unknown outcomes stay charged.
// - Units: learners' lesson answers from pool "speech" (kept clear of the mock finish buffer), mock answers from the
//   mock's own hold, test accounts from their own small pool "speechtest" (never learners' pools or places).
// - A service failure in a mock goes to the same give-back as a failed examiner turn (point 4). no_words, too short
//   or a bad file are not service failures.
// - Nothing kept: no audio, no words, no account in logs. Only counters (attempt state, units, minutes).
// - Switch B1_SPEECH: unset = off (404); "test" = tester-link, reviewer and owner accounts only; "on" = B1 learners.
import { ledger } from "./ledger.js";
import { unitsFor, mockFinishBuffer } from "./ai.js";
import { mockKey } from "./guard.js";
import { sha256hex } from "./sha256.js";
import { audioLength } from "./audiolen.js";

// Ogg is not accepted (Jamie 2 Jan 15:59): the page records only MP4/AAC (iPhone, iPad) or WebM/Opus.
export const SPEECH_TYPES = ["audio/mp4", "audio/x-m4a", "audio/webm", "audio/wav"];
export const SPEECH_MODEL = "@cf/openai/whisper-large-v3-turbo";
export const LESSON_RE = /^l([1-9]|1[0-2])$/;
const MAX_BYTES = 3 * 1024 * 1024, MIN_MS = 300, TOKEN_S = 1800, ATTEMPT_S = 600;
const fail = (status, code, message, extra) => Object.assign(new Error(message), { status, code }, extra || {});
const day = () => new Date().toISOString().slice(0, 10);
export const speechUnits = (env, ms) => Math.max(1, Math.ceil((ms / 60000) * +(env.WAI_UNITS_PER_SPEECH_MIN || 47)));
const BUSY = "Speaking practice is fully booked today. Please try again tomorrow.";
const AGAIN = "We couldn't hear that clearly. Please record your answer again.";

function b64(u) {
  let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
}
// Reads the body but stops as soon as it passes MAX_BYTES (no unbounded read).
async function readCapped(req) {
  if (!req.body) return new Uint8Array(0);
  const r = req.body.getReader(), parts = []; let n = 0;
  for (;;) {
    const { done, value } = await r.read();
    if (done) break;
    n += value.byteLength;
    if (n > MAX_BYTES) { try { await r.cancel(); } catch (e) {} throw fail(413, "too_big", "That recording is too big. Please try again."); }
    parts.push(value);
  }
  const out = new Uint8Array(n); let o = 0;
  for (const p of parts) { out.set(p, o); o += p.byteLength; }
  return out;
}

// GET /v1/b1/speech/token?lesson=l3: a short signed-in token for recorded lesson answers, bound to this account and
// lesson, 30 minutes. Kept as a counter only (no secret needed); the page sends it as x-jaemi-speech-token.
export async function speechToken(env, user, lesson) {
  if (!LESSON_RE.test(lesson || "")) throw fail(400, "bad_lesson", "Which lesson?");
  const tok = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
  await ledger(env).take({ key: `stk:${user.uid}:${lesson}:${tok}`, limit: 1, ttl_s: TOKEN_S });
  return { token: tok, lesson, expires_in: TOKEN_S };
}

// A mock our service failed: the same record as a failed examiner turn, so cancel or the next start/status gives it back.
export async function speechMockFail(env, user, req, mk) {
  const L = ledger(env);
  await L.take({ key: "mfx:" + mk, limit: 1e9, ttl_s: 86400 }).catch(() => {});
  await L.noteMockFail({ mk, uid: user.uid, passKey: "pass:" + user.uid + ":" + sha256hex(req.headers.get("x-jaemi-mock-pass") || "") }).catch(() => {});
}

// opts: { allowed: switch + account decided by the caller, test: a test account (own pool) }
export async function speech(env, req, user, opts) {
  if (!opts || !opts.allowed) throw fail(404, "not_found", "Not found.");
  const L = ledger(env), test = !!opts.test;
  const id = String(req.headers.get("x-jaemi-attempt") || "");
  if (!/^[A-Za-z0-9_-]{1,60}:\d{1,6}$/.test(id)) throw fail(400, "attempt_needed", "Please try again.");
  const ctx = req.headers.get("x-jaemi-context") === "mock" ? "mock" : "lesson";
  // The turn token: in a mock, the running mock's pass; in a lesson, a token from GET /v1/b1/speech/token for that lesson.
  let mk = null, lesson = "";
  if (ctx === "mock") {
    const pass = req.headers.get("x-jaemi-mock-pass") || "";
    mk = mockKey(req);
    if (!mk || !(await L.peek({ key: `pass:${user.uid}:${sha256hex(pass)}` })).n || (await L.peek({ key: "mend:" + mk })).n || (await L.peek({ key: "mcx:" + mk })).n)
      throw fail(403, "mock_pass_needed", "Please start the mock again.");
  } else {
    lesson = String(req.headers.get("x-jaemi-lesson") || "");
    const tok = String(req.headers.get("x-jaemi-speech-token") || "");
    if (!LESSON_RE.test(lesson)) throw fail(400, "bad_lesson", "Which lesson?");
    if (!/^[0-9a-f]{32}$/.test(tok) || !(await L.peek({ key: `stk:${user.uid}:${lesson}:${tok}` })).n) throw fail(403, "speech_token_needed", "Please reload the lesson and try again.");
  }
  const type = String(req.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  const declared = Math.round(+req.headers.get("x-jaemi-ms") || 0), maxMs = ctx === "mock" ? 60000 : 45000;
  if (type === "audio/ogg") throw fail(415, "bad_audio", "That recording couldn't be read. Please try again.");
  if (!SPEECH_TYPES.includes(type)) throw fail(415, "audio_type", "That recording format isn't supported. Please try again.");
  if (!(declared >= MIN_MS)) throw fail(400, "too_short", "That was too short. Please try again.");
  if (declared > maxMs) throw fail(413, "too_long", "That answer was too long. Please try a shorter one.");
  if (+(req.headers.get("content-length") || 0) > MAX_BYTES) throw fail(413, "too_big", "That recording is too big. Please try again.");
  const buf = await readCapped(req);
  if (!buf.byteLength) throw fail(400, "empty", "We didn't get any sound. Please try again.");
  // The real length, from the file (before any AI call).
  const a = audioLength(buf, type);
  if (!a.ok) throw fail(415, "bad_audio", "That recording couldn't be read. Please try again.");
  const diff = Math.abs(a.ms - declared);
  if (diff > 1500 && diff > 0.15 * Math.max(a.ms, declared)) throw fail(400, "bad_length", "Please try again.");
  const len = Math.max(a.ms, declared);
  if (a.ms < MIN_MS) throw fail(400, "too_short", "That was too short. Please try again.");
  if (len > maxMs) throw fail(413, "too_long", "That answer was too long. Please try a shorter one.");
  const unit = speechUnits(env, len), book = unit * 2, d = day(); // the worst case: the call and its one retry
  if ((await L.peek({ key: "waiu:over:" + d })).n > 0) { if (mk && !test) await speechMockFail(env, user, req, mk); throw fail(503, "busy_today", BUSY); }
  // Per learner per day (lessons, learners): minutes taken now in one step (outstanding answers count), given back only
  // if the AI certainly did not run, and topped up to the real length afterwards.
  const lk = "spms:" + user.uid + ":" + d, lim = +(env.SPEECH_MS_PER_LEARNER_DAY || 480000), perLearner = ctx === "lesson" && !test;
  if (perLearner && !(await L.take({ key: lk, amount: len, limit: lim, ttl_s: 172800 })).ok) throw fail(429, "speech_daily_limit", "That's all the recorded answers for today. You can still listen and practise. More tomorrow!");
  const unLearner = () => perLearner ? L.give({ key: lk, amount: len }).catch(() => {}) : null;
  // One state per account + context + mock/lesson + attempt id, 10 minutes: a repeat (in flight, done, or unknown) never runs.
  const mark = `spa:${user.uid}:${ctx}:${mk || lesson}:${id}`;
  if (!(await L.take({ key: mark, limit: 1, ttl_s: ATTEMPT_S })).ok) { await unLearner(); throw fail(409, "already_done", "That answer was already sent. Please record it again."); }
  const unMark = () => L.give({ key: mark, amount: 1 }).catch(() => {});
  // Book the worst case before the first call.
  const pool = test ? "speechtest" : mk ? null : "speech";
  const b = !pool ? await L.drawUnits({ mk, amount: book, day: d, poolLimit: unitsFor(env, "mock"), dayLimit: unitsFor(env, "all") })
    : await L.takeUnits({ pool, day: d, amount: book, poolLimit: unitsFor(env, pool), dayLimit: unitsFor(env, "all") - (pool === "speech" || pool === "speechtest" ? mockFinishBuffer(env) : 0) });
  const settle = (real) => (!pool ? L.settleMockUnits({ mk, day: d, booked: book, real, fromRes: b.fromRes || 0 }) : L.adjustUnits({ pool, day: d, delta: book - real })).catch(() => {});
  if (!b.ok) {
    await unLearner(); await unMark(); // nothing ran
    if (mk && !test) await speechMockFail(env, user, req, mk); // the hard stop reached mid-mock is ours, not the learner's
    throw fail(503, "busy_today", BUSY);
  }
  const t0 = Date.now(), audio = b64(buf);
  let out = null, err = null, charged = 0, tries = 0;
  for (let attempt = 0; attempt < 2 && !out; attempt++) {
    tries++;
    let r;
    try { r = await env.AI.run(SPEECH_MODEL, { audio, task: "transcribe", language: "en", vad_filter: true }); }
    catch (e) {
      err = e;
      // Only a structured HTTP 429 (rate-limited, refused before running) is certain not to have run. A 429 named only in
      // a message, a 503 or anything else may have done the work: counted as used (Jamie 2 Jan 14:05).
      const st = Number.isInteger(e && e.status) ? e.status : 0, msg = +((/\b(429|503)\b/.exec(String((e && e.message) || "")) || [])[1] || 0);
      if (st !== 429) charged += unit;
      if (!(st === 429 || st === 503 || msg === 429 || msg === 503)) break; // no second try after a failure of another kind
      continue;
    }
    if (r && typeof r.text === "string") out = r;
    else { charged += unit; err = { code: "bad_output" }; break; } // it answered, so it ran: used, and not tried again

  }
  const ok = !!(out && typeof out.text === "string");
  try { await L.aiLog({ tier: test ? "test" : "place", kind: "speech", provider: "workers-ai", model: SPEECH_MODEL, ok, tok_in: 0, tok_out: 0, cost_micros: 0, ms: Date.now() - t0 }); } catch (e) {}
  if (!ok) {
    if (charged === 0) { await settle(0); await unLearner(); await unMark(); } // certain: Whisper never ran, the same id may come again
    else { await settle(charged); } // unknown: stays charged and the id stays used; the page records again with a new id
    if (mk && !test) await speechMockFail(env, user, req, mk);
    console.log(JSON.stringify({ ev: "speech.fail", ctx, type, ms: len, bytes: buf.byteLength, tries, code: (err && (err.code || err.status)) || "bad_output" }));
    throw fail(503, "try_again", AGAIN, { charged: charged > 0 });
  }
  // Settle to the larger of the booked length and Whisper's own figure, plus any earlier try that may have run. Never
  // shrunk to the declared or a voice-trimmed length. Over the booking: record it and set the day's overage flag.
  const provMs = out.transcription_info && +out.transcription_info.duration > 0 ? Math.round(out.transcription_info.duration * 1000) : 0;
  const real = speechUnits(env, Math.max(len, provMs)) + charged;
  await settle(real);
  if (real > book) await L.take({ key: "waiu:over:" + d, limit: 1, ttl_s: 172800 }).catch(() => {});
  if (perLearner && provMs > len) await L.take({ key: lk, amount: provMs - len, limit: 1e12, ttl_s: 172800 }).catch(() => {});
  console.log(JSON.stringify({ ev: "speech.ok", ctx, type, ms: len, bytes: buf.byteLength, tries, took_ms: Date.now() - t0 })); // no words, no account
  const text = String(out.text || "").trim().slice(0, 2000);
  if (!text) throw fail(422, "no_words", "We didn't catch any words. Please try again.");
  return { text, alts: [], conf: null, ms: len };
}
