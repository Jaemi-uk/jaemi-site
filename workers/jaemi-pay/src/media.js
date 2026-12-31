import { cacheGet, cachePut } from "./edgecache.js";
// Examiner voice and face for the B1 mock exam.
//
// POST /v1/mock/tts {text, voice: "m"|"f", rate: "-10%"|"0"|"+10%"}  -> audio/mpeg (Azure Speech, en-GB neural voices)
//   Voices: m = en-GB-RyanNeural (Michael), f = en-GB-SoniaNeural (Helen). Fixed in code (26 Dec): every saved line uses them.
//   Cached in KV by SHA-256(provider + voice + rate + text), so fixed examiner lines are made once. Caps (only new audio counts):
//   TTS_CHARS_PER_DAY per learner (default 3000) and TTS_CHARS_PER_MONTH for everyone (default 300000, well under Azure's
//   free F0 allowance of 500k characters a month). Over a cap -> 429; the page never switches to the device voice (one examiner voice only).
//   Secrets/vars: AZURE_SPEECH_KEY (secret), AZURE_SPEECH_REGION (var, default uksouth).
// POST /v1/mock/simli-session (OFF until the owner switches it on in admin > Setup: setting simli_enabled) {voice: "m"|"f"} -> {session_token, face, max_seconds}
//   A short-lived Simli token so the browser can open the lip-sync stream; the API key never leaves the Worker.
//   Caps: SIMLI_SESSIONS_PER_DAY per learner (default 2) and SIMLI_SESSIONS_PER_MONTH for everyone (default 200).
//   Secrets: SIMLI_API_KEY. Vars: SIMLI_FACE_M, SIMLI_FACE_F (face ids), SIMLI_MAX_SECONDS (default 900).
// Caps are Jaemi's spending guard: never raise the defaults without Jaemi's OK.

import { ledger } from "./ledger.js";
import { sha256hex } from "./sha256.js";

// Azure Speech neural voices chosen 21 Dec (B1 thread): Michael and Helen. The cache key holds the voice name and rate.
export const VOICES = { m: "en-GB-RyanNeural", f: "en-GB-SoniaNeural" };
export const VOICE_RE = /^[a-z]{2}-[A-Z]{2}-[A-Za-z0-9-]{2,60}$/;
const RATES = { "-10%": "-10%", "0": "", "+10%": "+10%" };
const xml = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
const fail = (status, code, message) => Object.assign(new Error(message), { status, code });
const month = () => new Date().toISOString().slice(0, 7), today = () => new Date().toISOString().slice(0, 10);

// GET /v1/voice?v=m|f&t=<text>  (no sign-in) -> audio/mpeg. Course lines only: sha256(text) must be listed in the course's
//   voice allowlist (VOICE_ALLOW_URL, default https://jaemispace.com/lab/b1-speak/voice-ok.json, a JSON array of hex hashes,
//   so paid text is never published). Same KV cache and the same monthly cap as the mock voice; no per-learner cap.
//   Used to record the teacher's lines for the lesson pages (the mp3s are then kept with the page).
export async function lessonVoice(env, url) {
  const text = String(url.searchParams.get("t") || "").replace(/\s+/g, " ").trim();
  if (!text || text.length > 600) throw fail(400, "bad_text", "Text: 1–600 characters.");
  const allowUrl = String(env.VOICE_ALLOW_URL || "https://jaemispace.com/lab/b1-speak/voice-ok.json");
  let list = [];
  try { const r = await fetch(allowUrl, { cf: { cacheTtl: 60 } }); if (r.ok) list = await r.json(); } catch { list = []; }
  if (!Array.isArray(list) || !list.includes(sha256hex(text))) throw fail(403, "not_a_course_line", "Only course lines can be voiced here.");
  return mockTts(env, null, { text, voice: url.searchParams.get("v"), rate: "0" });
}

const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
// Voice pace (26 Dec, Jamie 16:00): at most TTS_PER_MINUTE (default 18, under Azure F0's 20) live requests in ANY rolling
// 60 seconds, retries included (one ledger step, rateTake). A line over the limit WAITS until the oldest request leaves
// the window (up to TTS_PACE_MAX_MS, default 20000; the page waits 30 s before it calls a line silent) and then plays.
// No slot in time = NO request to Azure at all (Jamie 26 Dec 16:25 B): the line answers 503 tts_busy and the page tries it
// again quietly. Start admits only as many spoken mocks as the voice can carry (voiceConcurrent), so this is the rare case.
async function paceTts(env, maxWaitMs) {
  const L = ledger(env), per = +(env.TTS_PER_MINUTE || 18), maxWait = maxWaitMs ?? +(env.TTS_PACE_MAX_MS ?? 20000);
  const until = Date.now() + maxWait;
  for (;;) {
    const r = await L.rateTake({ key: "tts:roll", limit: per, window_ms: 60000 });
    if (r.ok) return true;
    const w = Math.max(10, (r.wait_ms || 1000) + 20);
    if (Date.now() + w > until) break;
    await sleep(w);
  }
  await L.take({ key: "tts:paced:" + today(), limit: 1e9, ttl_s: 40 * 86400 }).catch(() => {});
  return false;
}
// How many spoken mocks may run at the same time: the voice's slots a minute (with 10% kept spare) over the live lines one
// mock needs a minute (TTS_LIVE_PER_MOCK_MIN, measured on the page's own flow: see the B1 thread's capacity notes).
// MOCK_VOICE_CONCURRENT overrides it. Mocks count from Start until report or leaving; each request a mock makes renews its place, and one quiet for VOICE_RUN_WINDOW_MIN (8) minutes drops out.
export function voiceConcurrent(env) {
  if (env.MOCK_VOICE_CONCURRENT) return +env.MOCK_VOICE_CONCURRENT;
  const per = +(env.TTS_PER_MINUTE || 18), need = +(env.TTS_LIVE_PER_MOCK_MIN || 1.6); // 1.6 = 10 mocks at once at 18 a minute: the simulation (test/voicesim) keeps every wait under 5 s
  return Math.max(1, Math.floor((per * 0.9) / need));
}
export const voiceRun = (env) => ({ limit: voiceConcurrent(env), window_ms: +(env.VOICE_RUN_WINDOW_MIN || 8) * 60000, est_ms: +(env.MOCK_TYPICAL_MIN || 12) * 60000 });
// A mock reserves a whole mock's voice when it starts (VOICE_RESERVE_CHARS, default 3,500, never more than the
// learner's day), so Start is only allowed when the whole mock can be spoken. What isn't used is given back.
// What a whole mock's examiner voice reservation needs; guard.js startMock books it inside the ledger's one-step
// admitMock (Jamie 26 Dec 14:59), so it is counted together with the mock or not at all. null = voice not switched on.
export function voiceReservation(env, user, paid) {
  if (!env.AZURE_SPEECH_KEY) return null;
  const d = today(), dayLimit = ttsDayLimit(env, paid, user);
  return { chars: Math.min(+(env.VOICE_RESERVE_CHARS || 3500), ttsDayLimit(env, paid)), dayKey: `tts:${user.uid}:${d}`, dayLimit, monKey: `tts:all:${d.slice(0, 7)}`, monLimit: +(env.TTS_CHARS_PER_MONTH || 300000) };
}
// Gives a mock's unused reserved voice back, once (one ledger step), to the day and month it was taken from.
export async function releaseVoice(env, user, mk) {
  if (!mk) return 0;
  return (await ledger(env).releaseVoice({ mk, uid: user.uid })).left;
}
// A test account (user._test, UAT only) gets the day's voice for each of its test mocks; the monthly cap stays.
export const ttsDayLimit = (env, paid, user) => (paid ? +(env.TTS_CHARS_PER_DAY_PAID || env.TTS_CHARS_PER_DAY || 3000) : +(env.TTS_CHARS_PER_DAY || 3000)) * (user && user._test ? Math.max(1, +(env.TEST_MOCKS_PER_DAY || 1)) : 1);
export async function mockTts(env, user, b, paid) {
  const text = String(b.text || "").replace(/\s+/g, " ").trim();
  if (!text || text.length > 600) throw fail(400, "bad_text", "Text: 1–600 characters.");
  const v = b.voice === "f" ? "f" : "m";
  const rate = RATES[String(b.rate ?? "0")];
  if (rate === undefined) throw fail(400, "bad_rate", 'rate: "-10%", "0" or "+10%".');
  // One examiner voice, always (Jaemi 26 Dec 16:04: the voice must never change from time to time): live lines use the
  // same Azure voice as every saved recording (made through this same route), whatever a setting or the AI behind it says.
  const voice = VOICES[v];
  const key = "tts:" + sha256hex("azure|" + voice + "|" + rate + "|" + text);
  const hit = await cacheGet(env, key, "arrayBuffer");
  if (hit) return audio(hit, "hit");
  if (!env.AZURE_SPEECH_KEY) throw fail(503, "tts_not_configured", "Examiner voice is not switched on yet.");
  const inner = rate ? `<prosody rate="${rate}">${xml(text)}</prosody>` : xml(text);
  const body = `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${voice.slice(0, 5)}"><voice name="${xml(voice)}">${inner}</voice></speak>`;
  // Azure bills the text and any SSML markup inside <voice> (the speak and voice tags are free): count that against the monthly cap.
  const L = ledger(env), n = text.length, billed = inner.length;
  // Voice reserved when the mock started is used first, so a started mock is never cut short (26 Dec).
  const td = today(), use = b._mk ? (await L.useVoice({ mk: b._mk, chars: billed, day: td, month: td.slice(0, 7), monLimit: +(env.TTS_CHARS_PER_MONTH || 300000) })).use : 0; // one step: two calls can't use the same chars
  const needDay = Math.max(0, n - use), needAll = Math.max(0, billed - use);
  const me = user && needDay ? await L.take({ key: `tts:${user.uid}:${td}`, amount: needDay, limit: ttsDayLimit(env, paid, user), ttl_s: 172800 }) : { ok: true };
  // A voice that failed during a mock is remembered for that mock (mvx): it then can't end the money-back promise.
  // ...and queued like an examiner/report failure, so a mock left after a voice failure (tab closed, no cancel) is given
  // back by the learner's next mock status/start once quiet for 5 minutes (Jamie 26 Dec 22:01).
  const silent = async () => { if (b._mk) { await L.take({ key: "mvx:" + b._mk, limit: 1, ttl_s: 86400 }).catch(() => {}); if (user) await L.noteMockFail({ mk: b._mk, uid: user.uid, passKey: b._passKey }).catch(() => {}); } };
  const putBack = async () => { if (use > 0) await L.unuseVoice({ mk: b._mk, chars: use, uid: user && user.uid, day: td }); if (user && needDay && me.ok) await L.give({ key: `tts:${user.uid}:${td}`, amount: needDay }); };
  if (!me.ok) { await putBack(); await silent(); throw fail(429, "tts_daily_limit", "Today's examiner voice limit is used up."); }
  const cap = +(env.TTS_CHARS_PER_MONTH || 300000);
  const all = needAll ? await L.take({ key: `tts:all:${month()}`, amount: needAll, limit: cap, ttl_s: 40 * 86400 }) : { ok: true, n: (await L.peek({ key: `tts:all:${month()}` })).n + billed };
  if (!all.ok) { await putBack(); await silent(); throw fail(429, "tts_monthly_limit", "The examiner voice is resting this month."); }
  if (b._mk) await L.take({ key: "mv:" + b._mk, amount: billed, limit: 1e12, ttl_s: 86400 }); // voice characters for this mock
  await usageAlert(env, "Azure Speech (examiner voice)", "tts", all.n - billed, all.n, cap, "characters");
  const region = String(env.AZURE_SPEECH_REGION || "uksouth").trim();
  if (!/^[a-z0-9]{3,30}$/.test(region)) throw fail(503, "tts_not_configured", "Examiner voice region is wrong.");
  const t0 = Date.now();
  // Azure's free tier answers 20 requests a minute. Keep under it by waiting for a free slot (the retry waits too),
  // and try once more when Azure says it's busy, before giving up on the line (26 Dec, 20 learners at once).
  const ask = async (wait) => { if (!(await paceTts(env, wait))) return { ok: false, status: -1, paced: true, headers: new Headers(), text: async () => "no slot" }; try { return await fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
      method: "POST", body,
      headers: { "content-type": "application/ssml+xml", "x-microsoft-outputformat": "audio-24khz-48kbitrate-mono-mp3", "ocp-apim-subscription-key": String(env.AZURE_SPEECH_KEY).trim(), "user-agent": "jaemi-pay" },
    }); } catch (e) { return { ok: false, status: 0, headers: new Headers(), text: async () => String(e.message) }; } };
  let r = await ask();
  if (!r.ok && !r.paced && (r.status === 429 || r.status === 0 || r.status >= 500)) {
    const ra = +((r.headers && r.headers.get && r.headers.get("retry-after")) || 0);
    await sleep(Math.min(5000, ra > 0 ? ra * 1000 : +(env.TTS_RETRY_MS ?? 2500)));
    await L.take({ key: "tts:busy:" + today(), limit: 1e9, ttl_s: 40 * 86400 }).catch(() => {});
    r = await ask(+(env.TTS_RETRY_PACE_MS ?? 5000));
  }
  const buf = r.ok ? await r.arrayBuffer() : null;
  await L.aiLog({ tier: "mock", kind: "tts", provider: "azure-speech", model: voice, ok: !!(buf && buf.byteLength), tok_in: billed, tok_out: 0, cost_micros: 0, ms: Date.now() - t0 });
  if (!buf || !buf.byteLength) { await putBack(); if (needAll) await L.give({ key: `tts:all:${month()}`, amount: needAll }); await silent(); console.error("tts", r.status, String(await (r.text ? r.text() : "")).slice(0, 300)); throw r.paced ? fail(503, "tts_busy", "The examiner voice is busy.") : fail(502, "tts_error", "The examiner voice is busy."); }
  await cachePut(env, key, buf, 30 * 86400, "audio/mpeg");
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
  const simCap = +(env.SIMLI_SESSIONS_PER_MONTH || 200);
  const all = await L.take({ key: `simli:all:${month()}`, limit: simCap, ttl_s: 40 * 86400 });
  if (!all.ok) throw fail(429, "simli_monthly_limit", "Video mock exams are resting this month. You can still do the mock with voice only.");
  await usageAlert(env, "Simli (examiner video)", "simli", all.n - 1, all.n, simCap, "sessions");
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

/* ---- early warnings: one alert per threshold per month (default 70% and 80% of the monthly cap) ---- */
// period "month" (default) or "day": the alert can fire once per threshold per period.
export async function usageAlert(env, label, id, before, after, cap, unit, period = "month") {
  const steps = String(env.USAGE_ALERT_STEPS || "70,80").split(",").map(Number).filter((x) => x > 0 && x < 100);
  for (const pct of steps) {
    const line = Math.floor((cap * pct) / 100);
    if (!(before < line && after >= line)) continue;
    const L = ledger(env), m = period === "day" ? today() : month(), word = period === "day" ? "today's" : "this month's";
    if (!(await L.take({ key: `alert:${id}:${pct}:${m}`, limit: 1, ttl_s: 40 * 86400 })).ok) continue; // already sent this period
    const text = `Jaemi Pay warning: ${label} has used ${pct}% of ${word} cap (${after.toLocaleString("en-GB")} of ${cap.toLocaleString("en-GB")} ${unit}). At 100% it stops by itself until ${period === "day" ? "tomorrow (00:00 UTC)" : "next month"}. Details: https://jaemispace.com/lab/admin/#settings`;
    const sent = await sendAlert(env, `Jaemi Pay: ${label} at ${pct}% of ${word} cap`, text);
    await L.log({ actor: "system", type: "usage.alert", target: id, data: { pct, used: after, cap, unit, period: m, sent } });
  }
}

export async function sendAlert(env, subject, text) {
  const L = ledger(env), sent = [];
  const to = (await L.getSetting({ k: "alert_email_to" })) || (await L.getSetting({ k: "report_email_to" }));
  if (env.REPORT_EMAIL && to) {
    try {
      const { EmailMessage } = await import("cloudflare:email");
      const from = env.REPORT_EMAIL_FROM || "reports@jaemispace.com";
      const raw = [`From: Jaemi Pay <${from}>`, `To: ${to}`, `Subject: ${subject}`, `Message-ID: <${crypto.randomUUID()}@jaemispace.com>`, `Date: ${new Date().toUTCString()}`, "MIME-Version: 1.0", "Content-Type: text/plain; charset=utf-8", "", text].join("\r\n");
      await env.REPORT_EMAIL.send(new EmailMessage(from, to, raw)); sent.push({ to: "email", ok: true });
    } catch (e) { sent.push({ to: "email", ok: false, error: String(e.message).slice(0, 100) }); }
  }
  if (env.REPORT_WEBHOOK_URL) {
    try { const r = await fetch(String(env.REPORT_WEBHOOK_URL).trim(), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, content: text }) }); sent.push({ to: "webhook", ok: r.ok }); }
    catch (e) { sent.push({ to: "webhook", ok: false }); }
  }
  return sent;
}

// For admin > Setup: this month's use against each media cap.
export async function mediaUsage(env) {
  const L = ledger(env), m = month();
  const tts = (await L.peek({ key: `tts:all:${m}` })).n, sim = (await L.peek({ key: `simli:all:${m}` })).n;
  const ttsCap = +(env.TTS_CHARS_PER_MONTH || 300000), simCap = +(env.SIMLI_SESSIONS_PER_MONTH || 200);
  return { tts_voices: { m: VOICES.m, f: VOICES.f, defaults: VOICES, locked: true }, month: m, alert_steps: String(env.USAGE_ALERT_STEPS || "70,80"), alert_email_to: (await L.getSetting({ k: "alert_email_to" })) || "", email_ready: !!env.REPORT_EMAIL,
    tts: { used: tts, cap: ttsCap, pct: Math.round((tts / ttsCap) * 1000) / 10, unit: "characters" }, simli: { used: sim, cap: simCap, pct: Math.round((sim / simCap) * 1000) / 10, unit: "sessions" } };
}

// One alert the first time something happens in a period (e.g. a learner gets the simple examiner today).
export async function onceAlert(env, id, period, subject, text, data = {}) {
  const L = ledger(env), m = period === "day" ? today() : month();
  if (!(await L.take({ key: `alert:${id}:${m}`, limit: 1, ttl_s: 40 * 86400 })).ok) return false;
  const sent = await sendAlert(env, subject, text + " Details: https://jaemispace.com/lab/admin/#ai");
  await L.log({ actor: "system", type: "usage.alert", target: id, data: { ...data, period: m, sent } });
  return true;
}

export const nextMidnight = () => { const d = new Date(); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1)).toISOString(); };
export const nextMonth = () => { const d = new Date(); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).toISOString(); };
