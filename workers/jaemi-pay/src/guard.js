// Abuse guard for the mock exam (/v1/mock/*, /v1/examiner/*) and paid content (/v1/content/*).
//
// Stops one person (or a competitor's script) from burning the free AI, voice and video allowance with many
// accounts or bots. On top of the daily per-account limits already in examiner.js and media.js:
//   1. A mock is counted when it starts: POST /v1/mock/start {course, turnstile} -> {mock_pass, ...}. Caps per
//      account: free 3 a month (1 a day), paid 30 a month (3 a day). Every later call of that mock (examiner
//      turn/report, tts, simli) sends the pass in the x-jaemi-mock-pass header; it lasts 3 hours.
//   2. Per IP (stored only as a hash): 6 free mocks a day across every account on that IP.
//   3. Cloudflare Turnstile is checked server-side at mock start (once the TURNSTILE_SECRET_KEY secret is set;
//      the page reads the public site key from GET /v1/mock/status -> turnstile_site_key, var TURNSTILE_SITE_KEY).
//   4. Bot check on these routes: known AI crawler / scraper user agents are refused, and where Cloudflare Bot
//      Management data exists (request.cf.botManagement) verified bots and low bot scores are refused too.
//   5. Abuse alerts through the usual warning channel: an account hits a cap 3 days in a row, or one IP has
//      more than 3 accounts in a day.
//   6. Blocked accounts get 403 account_blocked (admin > Abuse guard: top users, block / unblock).
// All numbers live in the ledger setting "guard" (admin > Abuse guard). Raising any cap needs confirm_raise_cap.

import { ledger } from "./ledger.js";
import { sha256hex } from "./sha256.js";
import { onceAlert, voiceReservation, releaseVoice, voiceRun } from "./media.js";
import { unitsPerMock, unitsFor, mockFinishBuffer } from "./ai.js";
// iPhone/iPad mocks record answers (B1 MODULE-PLAN 4): Start also holds MOCK_SPEECH_MIN minutes of speech (turbo, ~234 units).
const speechHold = (env) => Math.ceil(+(env.MOCK_SPEECH_MIN || 5) * +(env.WAI_UNITS_PER_SPEECH_MIN || 47));

const fail = (status, code, message) => Object.assign(new Error(message), { status, code });
const today = () => new Date().toISOString().slice(0, 10), month = () => today().slice(0, 7);
const dayBefore = (d, n) => new Date(Date.parse(d + "T00:00:00Z") - n * 86400000).toISOString().slice(0, 10);

// Defaults agreed 21 Dec (Jaemi asked for conservative numbers; all editable in admin).
export const GUARD_DEFAULTS = {
  // paid raised 22 Dec (Jaemi): 10 a day, 60 a month. place = the free New Year places (26 Dec): 4 a month, 1 a day,
  // which the free examiner voice and the free AI carry at £0.
  mocks: { free: { month: 3, day: 1 }, paid: { month: 60, day: 10 }, place: { month: 4, day: 1 } },
  ip_mocks_per_day: 6, // free mocks from one IP per day, all accounts together
  turnstile: true, // takes effect once the TURNSTILE_SECRET_KEY secret is set
  require_mock_pass: true, // examiner/tts/simli calls must belong to a started mock
  bot_score_min: 30, // only where Cloudflare Bot Management gives a score
  ip_accounts_alert: 3, // alert when one IP has MORE than this many accounts in a day
  streak_days_alert: 3, // alert when an account hits a cap this many days in a row
  pass_hours: 3,
};

export async function guardConfig(env) {
  const c = (await ledger(env).getSetting({ k: "guard" })) || {}, d = GUARD_DEFAULTS, cm = c.mocks || {};
  return { ...d, ...c, mocks: { free: { ...d.mocks.free, ...(cm.free || {}) }, paid: { ...d.mocks.paid, ...(cm.paid || {}) }, place: { ...d.mocks.place, ...(cm.place || {}) } } };
}

// PUT /v1/admin/guard: validates, refuses a raise (or a protection switched off) without confirm_raise_cap.
export async function setGuardConfig(env, b, actor, ip) {
  const cur = await guardConfig(env), next = JSON.parse(JSON.stringify(cur));
  const num = (v, path, lo = 0, hi = 1e6) => { const n = Number(v); if (!Number.isFinite(n) || Math.floor(n) !== n || n < lo || n > hi) throw fail(400, "bad_guard", `${path}: a whole number from ${lo} to ${hi}.`); return n; };
  let raised = false;
  const put = (obj, key, v, path, lo, hi, higherIsLooser = true) => { if (v === undefined) return; const n = num(v, path, lo, hi); if (higherIsLooser ? n > obj[key] : n < obj[key]) raised = true; obj[key] = n; };
  for (const tier of ["free", "paid", "place"]) for (const k of ["month", "day"]) put(next.mocks[tier], k, b.mocks && b.mocks[tier] && b.mocks[tier][k], `mocks.${tier}.${k}`);
  put(next, "ip_mocks_per_day", b.ip_mocks_per_day, "ip_mocks_per_day");
  put(next, "ip_accounts_alert", b.ip_accounts_alert, "ip_accounts_alert", 1, 1000);
  put(next, "streak_days_alert", b.streak_days_alert, "streak_days_alert", 1, 30);
  put(next, "pass_hours", b.pass_hours, "pass_hours", 1, 12);
  put(next, "bot_score_min", b.bot_score_min, "bot_score_min", 0, 99, false);
  for (const k of ["turnstile", "require_mock_pass"]) if (b[k] !== undefined) { if (typeof b[k] !== "boolean") throw fail(400, "bad_guard", k + ": true or false."); if (cur[k] && !b[k]) raised = true; next[k] = b[k]; }
  if (raised && b.confirm_raise_cap !== true) throw fail(409, "confirm_raise_cap", "This raises a limit or switches a protection off. Tick 'I want to raise the cap' to confirm.");
  await ledger(env).setSetting({ k: "guard", v: next, actor, ip });
  return next;
}

// Known AI crawlers and scrapers. They have no business on the mock exam or paid lesson routes (the public
// knowledge hub is not served by this Worker, so its SEO/GEO is untouched).
const BOT_UA = /(GPTBot|ChatGPT-User|OAI-SearchBot|ClaudeBot|Claude-Web|anthropic-ai|CCBot|PerplexityBot|Perplexity-User|Bytespider|Amazonbot|Applebot|Google-Extended|GoogleOther|meta-externalagent|FacebookBot|Diffbot|cohere-ai|YouBot|ImagesiftBot|Omgili|Timpibot|PetalBot|DataForSeoBot|AhrefsBot|SemrushBot|MJ12bot|DotBot|HeadlessChrome|PhantomJS|python-requests|python-httpx|aiohttp|Scrapy|curl\/|Wget|Go-http-client|node-fetch|axios\/|okhttp|Java\/|libwww-perl)/i;

export function botCheck(req, cfg) {
  const ua = req.headers.get("user-agent") || "";
  if (!ua || BOT_UA.test(ua)) throw fail(403, "bot_blocked", "Automated access is not allowed here.");
  const bm = req.cf && req.cf.botManagement;
  if (bm && (bm.verifiedBot || (typeof bm.score === "number" && bm.score > 0 && bm.score < (cfg ? cfg.bot_score_min : GUARD_DEFAULTS.bot_score_min))))
    throw fail(403, "bot_blocked", "Automated access is not allowed here.");
}

export const ipHash = (env, req) => {
  const ip = req.headers.get("cf-connecting-ip") || "";
  return ip ? sha256hex("jaemi-ip|" + String(env.IP_HASH_SALT || "") + "|" + ip).slice(0, 16) : "none";
};
const turnstileOn = (env, cfg) => !!env.TURNSTILE_SECRET_KEY && cfg.turnstile;
const blocked = () => fail(403, "account_blocked", "This account can't use the mock exam right now. If you think this is a mistake, please contact us.");

// Test accounts before opening (coordinator 26 Dec 18:41): reviewers, private tester-link accounts and the owner's
// all-courses account get TEST_MOCKS_PER_DAY mocks a day (month raised to match) until TEST_MOCKS_UNTIL (UTC date),
// everything else exactly as a learner. After that date, or with the values removed, they are back to the normal limits.
// Test accounts (reviewers, tester-link accounts, all-courses owner accounts) while TEST_MOCKS_UNTIL lasts (UAT only;
// removed before opening). Sets user._test so the per-account examiner voice day allowance scales the same way.
export async function isTestAccount(env, user) {
  const until = String(env.TEST_MOCKS_UNTIL || ""), per = +(env.TEST_MOCKS_PER_DAY || 0);
  if (!per || !/^\d{4}-\d{2}-\d{2}$/.test(until) || today() > until) return false;
  if (user._test !== undefined) return user._test;
  const L = ledger(env);
  user._test = !!((await L.isReviewer({ uid: user.uid, email: user.email, verified: !!user.verified }))
    || (env.JPAY && !!(await env.JPAY.get("tester:" + user.uid)))
    || !!(await L.access({ uid: user.uid, paid_only: true })).courses["*"]);
  return user._test;
}
// Once places are open to everyone (OPEN_PLACES), a test account's mock on the free AI must leave room for every real
// free place (claimed or not yet): today's mock and the rest of its month (coordinator 31 Dec). null = no reserve.
export async function testReserve(env, user, aiPaid, d, m) {
  const courses = String(env.OPEN_PLACES || "").split(",").map((x) => x.trim()).filter(Boolean);
  if (aiPaid || !courses.length || !(await isTestAccount(env, user))) return null;
  const c = (await guardConfig(env)).mocks.place;
  // TEST_RESERVE_UNCLAIMED "false" keeps room for claimed places only (test accounts then get more mocks until the places fill).
  // PLACES_RESERVE_OPEN caps how many not-yet-claimed places are reserved (coordinator 31 Dec: 5), so test accounts
  // can test while claims are few; every claimed place always keeps its mock.
  const cap = String(env.PLACES_RESERVE_OPEN ?? "").trim() === "" ? null : Math.max(0, +env.PLACES_RESERVE_OPEN || 0);
  return { courses, places: String(env.TEST_RESERVE_UNCLAIMED || "true") === "false" ? 0 : +(env.PLACES_RESERVE || 20), openCap: cap, perDay: c.day, perMonth: c.month, d, m };
}
// For GET /v1/mock/status: would a test account's Start be refused by the reserve? (the same checks as admitMock)
export async function testReserveFull(env, user, d, m) {
  const rv = await testReserve(env, user, false, d, m);
  if (!rv) return false;
  const L = ledger(env), rs = await L.placeReserve(rv), n = async (k) => (await L.peek({ key: k })).n, u = unitsPerMock(env);
  if ((await n("faim:" + d)) + 1 + rs.day > freeAiMocksPerDay(env)) return true;
  if (u > 0 && (await n("waiu:mock:" + d)) + u * (1 + rs.day) > unitsFor(env, "mock") - mockFinishBuffer(env)) return true;
  const v = voiceReservation(env, user, false);
  return !!(v && v.chars > 0 && (await n(v.monKey)) + v.chars * (1 + rs.month) > v.monLimit);
}
async function testLimits(env, user, c) {
  const per = +(env.TEST_MOCKS_PER_DAY || 0);
  if (!(await isTestAccount(env, user))) return c;
  return { ...c, day: Math.max(c.day, per), month: Math.max(c.month, c.month + per * 31) };
}

// What is left for this learner (used by GET /v1/mock/status and POST /v1/mock/start).
export async function mockAllowance(env, req, user, paidOrTier, cfg) {
  cfg = cfg || (await guardConfig(env));
  const tier = tierOf(paidOrTier), paid = tier !== "free";
  const L = ledger(env), c = await testLimits(env, user, cfg.mocks[tier]), ip = ipHash(env, req);
  const day = (await L.peek({ key: `mock:day:${user.uid}:${today()}` })).n, mon = (await L.peek({ key: `mock:mon:${user.uid}:${month()}` })).n;
  const ipUsed = paid || ip === "none" ? 0 : (await L.peek({ key: `mock:ip:${ip}:${today()}` })).n;
  return { mocks_left_today: Math.max(0, Math.min(c.day - day, c.month - mon)), mocks_left_month: Math.max(0, c.month - mon), mocks_per_day: c.day, mocks_per_month: c.month,
    ip_full: !paid && ip !== "none" && ipUsed >= cfg.ip_mocks_per_day, blocked: await L.isBlocked({ uid: user.uid }), robot_check: turnstileOn(env, cfg), turnstile_site_key: env.TURNSTILE_SITE_KEY || null };
}

// POST /v1/mock/start {course, turnstile} -> {mock_pass, expires_at, mocks_left_today, mocks_left_month}
export async function startMock(env, req, user, b, paidOrTier) {
  const tier = tierOf(paidOrTier), paid = tier !== "free", aiPaid = tier === "paid";
  const L = ledger(env), cfg = await guardConfig(env), g = { cfg, paid, ip: ipHash(env, req) };
  botCheck(req, cfg);
  if (await L.isBlocked({ uid: user.uid })) throw blocked();
  if (turnstileOn(env, cfg)) {
    const tok = String(b.turnstile || "");
    if (!tok || tok.length > 2048) throw fail(403, "robot_check_needed", "Please complete the quick robot check, then start the mock again.");
    const form = new FormData();
    form.append("secret", String(env.TURNSTILE_SECRET_KEY).trim()); form.append("response", tok);
    const rip = req.headers.get("cf-connecting-ip"); if (rip) form.append("remoteip", rip);
    form.append("idempotency_key", crypto.randomUUID());
    let j;
    try { j = await (await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form })).json(); } catch { j = { success: false, "error-codes": ["network"] }; }
    const hosts = String(env.TURNSTILE_HOSTNAMES || "").split(",").map((x) => x.trim()).filter(Boolean);
    if (!j.success || (hosts.length && !hosts.includes(j.hostname))) {
      await L.log({ actor: "user:" + user.uid, type: "guard.robot_check_failed", target: user.uid, data: { codes: j["error-codes"] || [], hostname: j.hostname || "" }, ip: g.ip });
      throw fail(403, "robot_check_failed", "The robot check didn't pass. Please refresh the page and try again.");
    }
  }
  await noteIp(env, g, user);
  // Count the mock: per account per day and per month, (free) per network per day, the day's free-AI booking and the
  // whole mock's examiner voice, in ONE ledger step (Jamie 26 Dec 14:59: two Starts at once both got through). The
  // page sends a start id; a retry with it gets the same mock pass and counts nothing more.
  if (b.part !== undefined) return startPart(env, req, user, b, cfg);
  const c = await testLimits(env, user, cfg.mocks[tier]), d = today(), m = month();
  const kDay = `mock:day:${user.uid}:${d}`, kMon = `mock:mon:${user.uid}:${m}`, kIp = `mock:ip:${g.ip}:${d}`;
  const useIp = !paid && g.ip !== "none";
  const id = /^[A-Za-z0-9_-]{8,64}$/.test(String(b.start_id || "")) ? String(b.start_id) : null;
  const ttl = cfg.pass_hours * 3600, fresh = (crypto.randomUUID() + crypto.randomUUID()).replace(/-/g, "");
  // Free AI (Cloudflare's 10,000 free units a day, about FREE_AI_MOCKS_PER_DAY whole mocks): a whole mock is booked
  // before Start, so a learner finds out before starting, never mid-mock (26 Dec). Given back on cancel.
  const r = await L.admitMock({
    id, uid: user.uid, pass: fresh, mk: mockKeyOf(fresh), passKey: `pass:${user.uid}:${sha256hex(fresh)}`, d, ttl_s: ttl, now_s: Math.floor(Date.now() / 1000),
    kMon, kDay, kIp: useIp ? kIp : null, mon: c.month, day: c.day, ip: cfg.ip_mocks_per_day,
    faim: aiPaid ? null : { limit: freeAiMocksPerDay(env) }, voice: voiceReservation(env, user, aiPaid), vrun: voiceRun(env),
    units: aiPaid ? null : { amount: unitsPerMock(env) + (b.speech === true && env.B1_SPEECH === "on" ? speechHold(env) : 0), day: d, poolLimit: unitsFor(env, "mock"), dayLimit: unitsFor(env, "all"), buffer: mockFinishBuffer(env) },
    reserve: await testReserve(env, user, aiPaid, d, m),
  });
  if (!r.ok) {
    if (r.why === "blocked") throw blocked();
    if (r.why === "month") { await capHit(env, g, user, "mock", "month"); throw fail(429, "monthly_limit", paid ? "This month's AI mock exams are used up. They reset on the 1st." : `Free members get ${c.month} AI mock exams a month, and they're used up. Join the course for more.`); }
    if (r.why === "day") { await capHit(env, g, user, "mock", "day"); throw fail(429, "daily_limit", paid ? `You've done today's ${c.day} AI mock exams. More tomorrow!` : "You've done today's free AI mock exam. More tomorrow!"); }
    if (r.why === "ip") { await capHit(env, g, user, "mock", "ip"); throw fail(429, "ip_daily_limit", "Too many free mock exams from this network today. Please try again tomorrow."); }
    // The voice is busy with other mocks right now: a friendly wait before Start, never a technical reason (Jaemi 15:46).
    if (r.why === "voice_busy") { const mins = Math.max(1, Math.round((r.wait_s || 120) / 60)); throw Object.assign(fail(503, "voice_busy", `A lot of people are taking a mock exam right now. Please try again in about ${mins} minute${mins === 1 ? "" : "s"}.`), { retry_after_s: r.wait_s || 120 }); }
    // Only test accounts see this (UAT): the free AI and voice left today are kept for real free-place learners.
    if (r.why === "test_reserve") throw fail(503, "test_reserve", "Test mock paused: today's free mocks and voice are kept for real learners. Please try again tomorrow.");
    throw fail(503, r.why === "voice" ? "voice_unavailable" : "free_ai_full", "Spoken mock exams aren't available right now. Please try again later: no mock has been used.");
  }
  const pass = r.pass;
  const left = await mockAllowance(env, req, user, tier, cfg);
  return { mock_pass: pass, expires_at: new Date(Date.now() + ttl * 1000).toISOString(), mocks_left_today: left.mocks_left_today, mocks_left_month: left.mocks_left_month };
}

/* Part practice (B1 design 31 Dec, coordinator's go): one part of the mock (Topic or one Conversation subject).
   Switched on only by PART_PRACTICE "on" AND a tester-link account. Its own counts (PART_PER_LEARNER_DAY a learner a
   day, PART_PER_DAY for everyone), never one of the learner's full mocks. Free AI and free voice only: a small booking
   (PART_UNITS, PART_VOICE_CHARS), unused part given back, and places first: the mock pool must still hold a full
   mock's booking for every place-holder who hasn't had today's full mock (up to PART_RESERVE_MAX of them). */
// PART_PRACTICE "test" (Jaemi 31 Dec 20:05: "let me try first"): test accounts only, meaning tester-link accounts,
// reviewers and the owner's all-courses account. "on": every learner with access. Anything else: off.
export async function partOn(env, user) {
  const v = String(env.PART_PRACTICE || "");
  if (v === "on") return true;
  if (v !== "test") return false;
  if (user._partTest !== undefined) return user._partTest;
  const L = ledger(env);
  user._partTest = !!((env.JPAY && (await env.JPAY.get("tester:" + user.uid))) || (await L.isReviewer({ uid: user.uid, email: user.email, verified: !!user.verified }))
    || (await L.access({ uid: user.uid, paid_only: true })).courses["*"]);
  return user._partTest;
}
export const partLimits = (env) => ({ learner: +(env.PART_PER_LEARNER_DAY || 3), all: +(env.PART_PER_DAY || 20) });
export async function partLeft(env, user) {
  const L = ledger(env), d = today(), p = partLimits(env);
  const mine = (await L.peek({ key: `part:day:${user.uid}:${d}` })).n, all = (await L.peek({ key: `part:all:${d}` })).n;
  return Math.max(0, Math.min(p.learner - mine, p.all - all));
}
async function startPart(env, req, user, b, cfg) {
  const part = b.part === "topic" || b.part === "conv" ? b.part : null;
  if (!part || !(await partOn(env, user))) throw fail(403, "part_off", "Part practice isn't available yet.");
  const L = ledger(env), d = today(), p = partLimits(env);
  const id = /^[A-Za-z0-9_-]{8,64}$/.test(String(b.start_id || "")) ? String(b.start_id) : null;
  const ttl = cfg.pass_hours * 3600, fresh = (crypto.randomUUID() + crypto.randomUUID()).replace(/-/g, "");
  const courses = String(env.OPEN_PLACES || "b1").split(",").map((x) => x.trim()).filter(Boolean);
  const owed = (await L.placeReserve({ courses, places: 0, perDay: 1, perMonth: 1e6, d, m: month() })).day;
  const unitReserve = Math.min(owed, +(env.PART_RESERVE_MAX || 10)) * unitsPerMock(env);
  const v = voiceReservation(env, user, false);
  const r = await L.admitMock({
    id, uid: user.uid, pass: fresh, mk: mockKeyOf(fresh), passKey: `pass:${user.uid}:${sha256hex(fresh)}`, d, ttl_s: ttl, now_s: Math.floor(Date.now() / 1000),
    kMon: `part:all:${d}`, kDay: `part:day:${user.uid}:${d}`, kIp: null, mon: p.all, day: p.learner, ip: 0, faim: null, part: true, unitReserve,
    voice: v ? { ...v, chars: Math.min(+(env.PART_VOICE_CHARS || 500), v.chars) } : null, vrun: voiceRun(env),
    units: { amount: +(env.PART_UNITS || 150), day: d, poolLimit: unitsFor(env, "mock"), dayLimit: unitsFor(env, "all"), buffer: mockFinishBuffer(env) },
  });
  if (!r.ok) {
    if (r.why === "blocked") throw blocked();
    if (r.why === "voice_busy") { const mins = Math.max(1, Math.round((r.wait_s || 120) / 60)); throw Object.assign(fail(503, "voice_busy", `A lot of people are practising right now. Please try again in about ${mins} minute${mins === 1 ? "" : "s"}.`), { retry_after_s: r.wait_s || 120 }); }
    throw fail(429, "part_full_today", "Part practice is full for today. Your full mock is still there.");
  }
  await L.log({ actor: "user:" + user.uid, type: "mock.part_started", target: user.uid, data: { part } });
  return { mock_pass: r.pass, expires_at: new Date(Date.now() + ttl * 1000).toISOString(), part, part_left_today: await partLeft(env, user) };
}

// Before every examiner / tts / simli call: bot check, block, and the mock pass.
/* Which tier a learner is on for the mock and the AI (26 Dec, Jaemi: free places cost £0).
   "paid": a paying customer or a granted account (Claude, 60 mocks a month); "place": a free New Year place
   (ents source place: or place-test:, free AI only, 4 a month); "free": everyone else (free AI only). */
export const freeAiMocksPerDay = (env) => +(env.FREE_AI_MOCKS_PER_DAY || 5);
export const tierOf = (x) => (x === "paid" || x === "place" || x === "free" ? x : x ? "paid" : "free");
export async function learnerTier(env, uid, course) {
  const x = await ledger(env).access({ uid, paid_only: true }), row = x.courses[course] || x.courses["*"];
  if (!row) return "free";
  // A course that is open free-only (FREE_ONLY_COURSES, B1 from 26 Dec): everyone with access, reviewers, testers and
  // the owner included, gets exactly what a free-place learner gets (free AI only, the same limits), so test runs show
  // what a new learner sees and nothing can reach paid AI (coordinator 26 Dec 18:37).
  if (String(env.FREE_ONLY_COURSES || "").split(",").map((x) => x.trim()).includes(course)) return "place";
  return /^place/.test(String(row.source || "")) ? "place" : "paid";
}
export const mockKeyOf = (pass) => sha256hex("mock|" + pass).slice(0, 24);
export const mockKey = (req) => { const p = req.headers.get("x-jaemi-mock-pass") || ""; return p && p.length <= 128 ? mockKeyOf(p) : null; };
export const CANCEL_MAX_TURNS = 3;

// POST /v1/mock/cancel (with the mock pass): a mock that failed or was left at the very start (no report and at most
// CANCEL_MAX_TURNS answered examiner turns) is not counted against the learner's day and month. The pass ends.
// Gives a mock back (day, month and per-IP counts) once: ms:<mk> is emptied, so a second call does nothing.
export async function giveBackMock(env, req, user, mk) {
  return !!(await ledger(env).refundMock({ mk, uid: user.uid })).ok; // one atomic ledger step (ledger.js refundMock)
}
// Did OUR service fail in this mock? Only what the server itself recorded counts, never the page's word: an AI
// examiner or report call that failed (mfx:<mk>), or the examiner voice failing (mvx:<mk>).
export async function serviceFailed(env, mk) {
  const L = ledger(env);
  return (await L.peek({ key: "mfx:" + mk })).n > 0 || (await L.peek({ key: "mvx:" + mk })).n > 0;
}
// why "service": the page stopped the mock because the service failed. It is given back whatever the turn count,
// but only if the server recorded that failure (Jamie 26 Dec 12:59: a learner never loses a mock to our failure).
export async function cancelMock(env, req, user, paid, why) {
  const L = ledger(env), pass = req.headers.get("x-jaemi-mock-pass") || "";
  const pk = `pass:${user.uid}:${sha256hex(pass)}`;
  // A live pass, or (for a cancel the page saved and sends again after a reload) a pass this account owned in the last 2 days.
  if (!pass || pass.length > 128 || !((await L.peek({ key: pk })).n || (await L.peek({ key: "pown:" + pk })).n)) throw fail(403, "mock_pass_needed", "Please start the mock again.");
  const mk = mockKeyOf(pass);
  const left0 = async () => { const l = await mockAllowance(env, req, user, paid); return { refunded: false, settled: true, mocks_left_today: l.mocks_left_today, mocks_left_month: l.mocks_left_month }; };
  const ukDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date());
  // One ledger step (a page reload or closed tab mid-mock gives back once a UK day, a no-sound stop the server didn't see
  // one more a month, a server-seen failure always, 3 turns or fewer always; see ledger.cancelSettle).
  const c = await L.cancelSettle({ mk, uid: user.uid, passKey: pk, why, maxTurns: CANCEL_MAX_TURNS, ukDay });
  if (!c.first) return left0(); // already settled by an earlier cancel: same answer, no second give-back
  const { refunded, turns, reported, service, reload } = c;
  await L.log({ actor: "user:" + user.uid, type: refunded ? "mock.not_counted" : "mock.ended", target: user.uid, data: { turns, reported: !!reported, ...(reload ? { reason: "reload" } : service ? { reason: "service" } : why === "service" ? { reason: "service_not_seen" } : {}) } });
  const left = await mockAllowance(env, req, user, paid);
  return { refunded, turns, mocks_left_today: left.mocks_left_today, mocks_left_month: left.mocks_left_month };
}

export async function guardCheck(env, req, user) {
  const L = ledger(env), cfg = await guardConfig(env);
  botCheck(req, cfg);
  if (await L.isBlocked({ uid: user.uid })) throw blocked();
  if (cfg.require_mock_pass) {
    const pass = req.headers.get("x-jaemi-mock-pass") || "";
    if (!pass || pass.length > 128 || !(await L.peek({ key: `pass:${user.uid}:${sha256hex(pass)}` })).n) throw fail(403, "mock_pass_needed", "Please start the mock again.");
  }
}

// Which accounts use this IP today; alert when more than ip_accounts_alert.
async function noteIp(env, g, user) {
  if (g.ip === "none") return;
  const L = ledger(env), d = today();
  if (!(await L.take({ key: `ipacct:${g.ip}:${user.uid}:${d}`, limit: 1, ttl_s: 172800 })).ok) return;
  const n = (await L.take({ key: `ipn:${g.ip}:${d}`, limit: 1e9, ttl_s: 3 * 86400 })).n;
  if (n > g.cfg.ip_accounts_alert)
    await onceAlert(env, "abuse-ip:" + g.ip, "day", "Jaemi Pay: many accounts from one IP",
      `${n} different accounts started a mock exam from one IP address today (more than ${g.cfg.ip_accounts_alert}). It may be one person making many free accounts. IP hash ${g.ip}. See admin > Abuse guard.`, { ip: g.ip, accounts: n });
}

// Record that this account hit a cap today; alert when it happens N days in a row (once a day per account).
export async function capHit(env, g, user, kind, why) {
  const L = ledger(env), d = today(), cfg = (g && g.cfg) || (await guardConfig(env));
  await L.take({ key: `hit:${user.uid}:${d}`, limit: 1, ttl_s: 40 * 86400 });
  let streak = 0;
  for (let i = 0; i < cfg.streak_days_alert; i++) if ((await L.peek({ key: `hit:${user.uid}:${dayBefore(d, i)}` })).n) streak++; else break;
  if (streak >= cfg.streak_days_alert)
    await onceAlert(env, "abuse-streak:" + user.uid, "day", "Jaemi Pay: one account hits its limit every day",
      `Account ${user.email || user.uid} has hit a mock exam limit ${streak} days in a row (today: ${kind}, ${why}). It may be a script. You can block it in admin > Abuse guard.`, { uid: user.uid, streak, kind, why });
}
