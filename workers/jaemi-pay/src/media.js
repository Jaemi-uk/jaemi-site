// Examiner voice and face for the B1 mock exam.
//
// POST /v1/mock/tts {text, voice: "m"|"f"}  -> audio/mpeg (Google Cloud Text-to-Speech, en-GB Chirp 3 HD)
//   Cached in KV by SHA-256(voice + text), so fixed examiner lines are made once. Caps (only new audio counts):
//   TTS_CHARS_PER_DAY per learner (default 3000) and TTS_CHARS_PER_MONTH for everyone (default 900000, under Google's
//   free monthly allowance). Secret: GOOGLE_TTS_KEY (an API key restricted to the Text-to-Speech API).
// POST /v1/mock/simli-session (OFF until the owner switches it on in admin > Setup: setting simli_enabled) {voice: "m"|"f"} -> {session_token, face, max_seconds}
//   A short-lived Simli token so the browser can open the lip-sync stream; the API key never leaves the Worker.
//   Caps: SIMLI_SESSIONS_PER_DAY per learner (default 2) and SIMLI_SESSIONS_PER_MONTH for everyone (default 200).
//   Secrets: SIMLI_API_KEY. Vars: SIMLI_FACE_M, SIMLI_FACE_F (face ids), SIMLI_MAX_SECONDS (default 900).
// Caps are Jaemi's spending guard: never raise the defaults without Jaemi's OK.

import { ledger } from "./ledger.js";
import { sha256hex } from "./sha256.js";

const VOICES = { m: "en-GB-Chirp3-HD-Charon", f: "en-GB-Chirp3-HD-Aoede" };
const fail = (status, code, message) => Object.assign(new Error(message), { status, code });
const month = () => new Date().toISOString().slice(0, 7), today = () => new Date().toISOString().slice(0, 10);

export async function mockTts(env, user, b) {
  const text = String(b.text || "").replace(/\s+/g, " ").trim();
  if (!text || text.length > 600) throw fail(400, "bad_text", "Text: 1–600 characters.");
  const v = b.voice === "f" ? "f" : "m";
  const voice = (v === "f" ? env.TTS_VOICE_F : env.TTS_VOICE_M) || VOICES[v];
  const key = "tts:" + sha256hex(voice + "|" + text);
  const hit = await env.JPAY.get(key, "arrayBuffer");
  if (hit) return audio(hit, "hit");
  if (!env.GOOGLE_TTS_KEY) throw fail(503, "tts_not_configured", "Examiner voice is not switched on yet.");
  const L = ledger(env), n = text.length;
  const me = await L.take({ key: `tts:${user.uid}:${today()}`, amount: n, limit: +(env.TTS_CHARS_PER_DAY || 3000), ttl_s: 172800 });
  if (!me.ok) throw fail(429, "tts_daily_limit", "Today's examiner voice limit is used up. The examiner will show text instead.");
  const all = await L.take({ key: `tts:all:${month()}`, amount: n, limit: +(env.TTS_CHARS_PER_MONTH || 900000), ttl_s: 40 * 86400 });
  if (!all.ok) throw fail(429, "tts_monthly_limit", "The examiner voice is resting this month. The examiner will show text instead.");
  const t0 = Date.now();
  const r = await fetch("https://texttospeech.googleapis.com/v1/text:synthesize", {
    method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": String(env.GOOGLE_TTS_KEY).trim() },
    body: JSON.stringify({ input: { text }, voice: { languageCode: "en-GB", name: voice }, audioConfig: { audioEncoding: "MP3" } }),
  });
  const j = await r.json().catch(() => ({}));
  await L.aiLog({ tier: "mock", kind: "tts", provider: "google-tts", model: voice, ok: r.ok, tok_in: n, tok_out: 0, cost_micros: 0, ms: Date.now() - t0 });
  if (!r.ok || !j.audioContent) { console.error("tts", r.status, JSON.stringify(j).slice(0, 300)); throw fail(502, "tts_error", "The examiner voice is busy. Please try again."); }
  const buf = Uint8Array.from(atob(j.audioContent), (c) => c.charCodeAt(0)).buffer;
  await env.JPAY.put(key, buf, { metadata: { voice, chars: n, at: new Date().toISOString() } });
  return audio(buf, "miss");
}

const audio = (buf, cache) => new Response(buf, { headers: { "content-type": "audio/mpeg", "cache-control": "private, max-age=86400", "x-jaemi-cache": cache } });

export async function simliSession(env, user, b, paid) {
  if ((await ledger(env).getSetting({ k: "simli_enabled" })) !== true) throw fail(503, "simli_off", "The examiner video is not switched on yet. You can do the mock with voice only.");
  const v = b.voice === "f" ? "f" : "m";
  const face = v === "f" ? env.SIMLI_FACE_F : env.SIMLI_FACE_M;
  if (!env.SIMLI_API_KEY || !face) throw fail(503, "simli_not_configured", "The examiner face is not switched on yet.");
  const L = ledger(env);
  const perDay = paid ? +(env.SIMLI_SESSIONS_PER_DAY_PAID || env.SIMLI_SESSIONS_PER_DAY || 2) : +(env.SIMLI_SESSIONS_PER_DAY || 2);
  const me = await L.take({ key: `simli:${user.uid}:${today()}`, limit: perDay, ttl_s: 172800 });
  if (!me.ok) throw fail(429, "simli_daily_limit", "Today's video mock exams are used up. You can still do the mock with voice only.");
  const all = await L.take({ key: `simli:all:${month()}`, limit: +(env.SIMLI_SESSIONS_PER_MONTH || 200), ttl_s: 40 * 86400 });
  if (!all.ok) throw fail(429, "simli_monthly_limit", "Video mock exams are resting this month. You can still do the mock with voice only.");
  const maxSeconds = Math.min(+(env.SIMLI_MAX_SECONDS || 900), 3600);
  const t0 = Date.now();
  const r = await fetch("https://api.simli.ai/compose/token", {
    method: "POST", headers: { "content-type": "application/json", "x-simli-api-key": String(env.SIMLI_API_KEY).trim() },
    body: JSON.stringify({ faceId: face, handleSilence: true, maxSessionLength: maxSeconds, maxIdleTime: 120 }),
  });
  const j = await r.json().catch(() => ({}));
  await L.aiLog({ tier: paid ? "paid" : "free", kind: "face", provider: "simli", model: v, ok: r.ok && !!j.session_token, tok_in: 0, tok_out: 0, cost_micros: 0, ms: Date.now() - t0 });
  if (!r.ok || !j.session_token) { console.error("simli", r.status, JSON.stringify(j).slice(0, 300)); throw fail(502, "simli_error", "The examiner video is busy. You can do the mock with voice only."); }
  return { session_token: j.session_token, face, max_seconds: maxSeconds, warnings: j.warnings || [] };
}
