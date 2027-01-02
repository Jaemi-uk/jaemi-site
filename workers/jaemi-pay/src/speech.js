// B1 speech to text (MODULE-PLAN sections 3-4, Jaemi 2 Jan 11:51: "send recordings to Cloudflare or Azure to turn into
// text, keep nothing" = ok). POST /v1/b1/speech with the recorded answer as the raw body.
// - Free Workers AI Whisper only; no paid fallback, no other route.
// - Units come from one shared daily pool ("speech", WAI_UNITS_SPEECH) inside the day's hard stop (WAI_UNITS_DAY).
//   Booked from the declared length before the call, settled after; nothing booked when any check fails.
// - Nothing kept: no audio, no words. Only a 10-minute outcome code per attempt id (to stop double processing).
// - Switch B1_SPEECH: unset = off (404); "test" = tester-link, reviewer and owner accounts only; "on" = B1 learners.
import { ledger } from "./ledger.js";
import { unitsFor } from "./ai.js";
import { mockKey } from "./guard.js";
import { sha256hex } from "./sha256.js";

export const SPEECH_TYPES = ["audio/mp4", "audio/aac", "audio/x-m4a", "audio/webm", "audio/ogg", "audio/mpeg", "audio/wav"];
export const SPEECH_MODEL = "@cf/openai/whisper-large-v3-turbo";
const MAX_BYTES = 3 * 1024 * 1024, MIN_MS = 300;
const fail = (status, code, message) => Object.assign(new Error(message), { status, code });
const day = () => new Date().toISOString().slice(0, 10);
export const speechUnits = (env, ms) => Math.max(1, Math.ceil((ms / 60000) * +(env.WAI_UNITS_PER_SPEECH_MIN || 47)));

function b64(buf) {
  let s = ""; const u = new Uint8Array(buf);
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
}

// who: { allowed: bool } decided by the caller (switch + account); req: the raw request.
export async function speech(env, req, user, allowed) {
  if (!allowed) throw fail(404, "not_found", "Not found.");
  const L = ledger(env);
  const id = String(req.headers.get("x-jaemi-attempt") || "");
  if (!/^[A-Za-z0-9_-]{1,60}:\d{1,6}$/.test(id)) throw fail(400, "attempt_needed", "Please try again.");
  const ctx = req.headers.get("x-jaemi-context") === "mock" ? "mock" : "lesson";
  // A mock answer belongs to a running mock: its pass (issued at Start) is the turn token, and its units come from that
  // mock's own hold, then the finish buffer (never stopped half-way). A lesson answer books from the lesson pool.
  let mk = null;
  if (ctx === "mock") {
    const pass = req.headers.get("x-jaemi-mock-pass") || "";
    mk = mockKey(req);
    if (!mk || !(await L.peek({ key: `pass:${user.uid}:${sha256hex(pass)}` })).n || (await L.peek({ key: "mend:" + mk })).n) throw fail(403, "mock_pass_needed", "Please start the mock again.");
  }
  const type = String(req.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  const ms = Math.round(+req.headers.get("x-jaemi-ms") || 0);
  if (!SPEECH_TYPES.includes(type)) throw fail(415, "audio_type", "That recording format isn't supported. Please try again.");
  if (!(ms >= MIN_MS)) throw fail(400, "too_short", "That was too short. Please try again.");
  if (ms > (ctx === "mock" ? 60000 : 45000)) throw fail(413, "too_long", "That answer was too long. Please try a shorter one.");
  const declared = +(req.headers.get("content-length") || 0);
  if (declared > MAX_BYTES) throw fail(413, "too_big", "That recording is too big. Please try again.");
  // Same attempt again: the first outcome, never a second AI call.
  const buf = await req.arrayBuffer();
  if (!buf.byteLength) throw fail(400, "empty", "We didn't get any sound. Please try again.");
  if (buf.byteLength > MAX_BYTES) throw fail(413, "too_big", "That recording is too big. Please try again.");
  // Size must fit the length: at least ~1 kbit/s of audio, at most ~400 kbit/s.
  if (buf.byteLength < ms / 8 || buf.byteLength > ms * 50) throw fail(400, "bad_length", "Please try again.");
  const units = speechUnits(env, ms), d = day();
  if ((await L.peek({ key: "waiu:over:" + d })).n > 0) throw fail(503, "busy_today", "Speaking practice is fully booked today. Please try again tomorrow.");
  // Per learner per day (lessons): SPEECH_MS_PER_LEARNER_DAY, default 8 minutes of recorded speech.
  const lk = "spms:" + user.uid + ":" + d, lim = +(env.SPEECH_MS_PER_LEARNER_DAY || 480000);
  // Taken now in one step (two answers at once can't both pass), given back if anything below fails.
  if (ctx === "lesson" && !(await L.take({ key: lk, amount: ms, limit: lim, ttl_s: 172800 })).ok) throw fail(429, "speech_daily_limit", "That's all the recorded answers for today. You can still listen and practise. More tomorrow!");
  const unLearner = (n) => ctx === "lesson" && n > 0 ? L.give({ key: lk, amount: n }).catch(() => {}) : null;
  const mark = "spx:" + user.uid + ":" + id; // held 10 minutes: one transcription per attempt id
  if (!(await L.take({ key: mark, limit: 1, ttl_s: 600 })).ok) { await unLearner(ms); throw fail(409, "already_done", "That answer was already sent."); }
  const b = mk ? await L.drawUnits({ mk, amount: units, day: d, poolLimit: unitsFor(env, "mock"), dayLimit: unitsFor(env, "all") })
    : await L.takeUnits({ pool: "speech", day: d, amount: units, poolLimit: unitsFor(env, "speech"), dayLimit: unitsFor(env, "all") - +(env.WAI_MOCK_FINISH_BUFFER || 1000) });
  const back = (n) => n > 0 && (mk ? L.settleMockUnits({ mk, day: d, booked: n, real: 0, fromRes: b.fromRes || 0 }) : L.adjustUnits({ pool: "speech", day: d, delta: n })).catch(() => {});
  if (!b.ok) { await unLearner(ms); await L.give({ key: mark, amount: 1 }).catch(() => {}); throw fail(503, "busy_today", "Speaking practice is fully booked today. Please try again tomorrow."); }
  const t0 = Date.now(), audio = b64(buf);
  let out = null, err = null;
  for (let attempt = 0; attempt < 2 && !out; attempt++) {
    try { out = await env.AI.run(SPEECH_MODEL, { audio, task: "transcribe", language: "en", vad_filter: true }); }
    catch (e) { err = e; const st = e && (e.status || (/\b(429|503)\b/.exec(String(e.message || "")) || [])[1]); if (!(+st === 429 || +st === 503)) break; }
  }
  const ok = !!(out && typeof out.text === "string");
  try { await L.aiLog({ tier: "place", kind: "speech", provider: "workers-ai", model: SPEECH_MODEL, ok, tok_in: 0, tok_out: 0, cost_micros: 0, ms: Date.now() - t0 }); } catch (e) {}
  if (!ok) {
    await back(units); // nothing was transcribed: units back
    await unLearner(ms);
    await L.give({ key: mark, amount: 1 }).catch(() => {}); // the page may send the same attempt again
    console.log(JSON.stringify({ ev: "speech.fail", ctx, type, ms, bytes: buf.byteLength, code: (err && (err.code || err.status)) || "bad_output" }));
    throw fail(503, "try_again", "We couldn't hear that clearly. Please try again.");
  }
  // Settle to the real length the model measured, when it gives one (never more than booked).
  const realMs = out.transcription_info && +out.transcription_info.duration > 0 ? Math.round(out.transcription_info.duration * 1000) : ms;
  const real = speechUnits(env, Math.min(realMs, ms));
  await unLearner(ms - Math.min(realMs, ms)); // the learner is counted for the real length
  if (real < units) await (mk ? L.settleMockUnits({ mk, day: d, booked: units, real, fromRes: b.fromRes || 0 }).catch(() => {}) : back(units - real));
  else if (mk) await L.settleMockUnits({ mk, day: d, booked: units, real: units, fromRes: b.fromRes || 0 }).catch(() => {});
  console.log(JSON.stringify({ ev: "speech.ok", ctx, type, ms, bytes: buf.byteLength, took_ms: Date.now() - t0 })); // no words, no account
  const text = String(out.text || "").trim().slice(0, 2000);
  if (!text) throw fail(422, "no_words", "We didn't catch any words. Please try again.");
  return { text, alts: [], conf: null, ms: Math.min(realMs, ms) };
}
