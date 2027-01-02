import { thankYouEmail, sendEmail } from "./email.js";
// Jaemi Pay API: one payment, access and admin system for every Jaemi site (Education, Robot Guide, Shop, later ones).
//
// - Sign-in: the one Jaemi Member account (Firebase project jaemi-member). Every learner call except
//   /v1/catalog sends "Authorization: Bearer <Firebase ID token>".
// - Payment: Stripe Checkout. Products are ordinary Stripe products whose metadata "jaemi_courses" says what
//   they unlock ("b1", a bundle "b1,b2", or "*" for everything) and "jaemi_site" which site sells them.
//   One-off prices sell lifetime access; recurring prices are subscriptions (access while paid).
// - The ledger (src/ledger.js, a Durable Object with SQLite) is the source of truth for orders, refunds,
//   disputes, subscriptions, access, staff, reports and the hash-chained audit log.
// - Paid lesson files live in KV (c:<course>/<file>), never in the public GitHub repo.
//
// Bindings: KV JPAY, Durable Object LEDGER, AI (Workers AI), optional send_email REPORT_EMAIL.
// Secrets: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, ADMIN_KEY, AI keys (see ai.js), optional REPORT_WEBHOOK_URL.

import { partOn, partLeft, mockKeyOf, isTestAccount, testReserveFull, guardConfig, setGuardConfig, GUARD_DEFAULTS, learnerTier, freeAiMocksPerDay, startMock, cancelMock, giveBackMock, serviceFailed, mockKey, guardCheck, botCheck, capHit, mockAllowance } from "./guard.js";
import { lessonHelp, lessonCheck } from "./helper.js";
import { speech, speechToken, speechMockFail } from "./speech.js";
import { examinerTurn, examinerReport, spendGuard, aiConfig, setAiConfig, aiUsage, dailyLimit } from "./examiner.js";
import { ledger, Ledger } from "./ledger.js";
import { providerStatus, runChain, validSlot, PROVIDERS, splitChain, parseSpec, aiLimits, waiDailyCalls } from "./ai.js";
import { periodOf, runReport, runSchedules, toCsv, DEFAULT_SCHEDULES } from "./reports.js";
import { sha256hex } from "./sha256.js";
import { videos, videoPicture } from "./videos.js";
import { mockTts, releaseVoice, ttsDayLimit, lessonVoice, simliSession, mediaUsage, onceAlert, nextMidnight, nextMonth, VOICE_RE, VOICES } from "./media.js";

export { Ledger };

const VERSION = "2026-12-21";
const STRIPE = "https://api.stripe.com/v1";
const JWKS = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
const DEF_ORIGINS = "https://jaemispace.com,https://www.jaemispace.com,https://jaemi.uk,https://www.jaemi.uk";
const COURSE_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
// Names buyers see (Jaemi 24 Dec: say "UK" so visitors abroad know which test it is). Older names saved in an offer
// are shown with the new name; any other name set in admin is kept as typed.
const COURSE_LABEL = { b1: { en: "UK B1 English speaking test", zh: "英國 B1 英語口試" }, driving: { en: "UK driving theory test", zh: "英國駕駛理論試" } };
const OLD_NAMES = /^(B1 Speaking Course|B1 speaking( course)?|Driving theory( test| course)?)$/i;
function nameFor(course, name, zh = false) {
  const L = COURSE_LABEL[course];
  if (L && (!name || OLD_NAMES.test(String(name).trim()) || name === L.en)) return zh ? L.zh : L.en;
  return name || course;
}
const FILE_RE = /^[A-Za-z0-9][A-Za-z0-9._\/-]{0,199}$/;
const SITE_RE = /^[a-z0-9][a-z0-9-]{0,29}$/;

// The Stripe events the webhook understands (add these in Stripe > Developers > Webhooks).
export const WEBHOOK_EVENTS = [
  "checkout.session.completed", "checkout.session.async_payment_succeeded", "checkout.session.async_payment_failed",
  "charge.refunded", "charge.refund.updated",
  "charge.dispute.created", "charge.dispute.updated", "charge.dispute.closed",
  "customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted",
  "invoice.paid", "invoice.payment_failed",
];

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const cors = corsHeaders(req, env);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    try {
      const res = await route(req, env, url, ctx);
      for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
      return res;
    } catch (e) {
      const status = e.status || 500;
      if (status >= 500) console.error(e && e.stack || e);
      return json({ error: e.code || "server_error", message: status >= 500 && !e.code ? "Something went wrong. Please try again." : e.message, ...(e.mode ? { mode: e.mode } : {}), ...(e.retry_after_s ? { retry_after_s: e.retry_after_s } : {}) }, status, cors);
    }
  },
  // Cron (wrangler.jsonc "triggers"): scheduled reports and the nightly check against Stripe.
  async scheduled(event, env, ctx) {
    // Every 5 minutes: copy new customer records to HubSpot (nothing else runs on that beat).
    if (event.cron === HS_CRON) { ctx.waitUntil(hubspotSync(env).catch((e) => console.error("hubspot", e && e.stack || e))); return; }
    ctx.waitUntil(runSchedules(env, deps, new Date(event.scheduledTime || Date.now())).catch((e) => console.error("schedules", e && e.stack || e)));
    ctx.waitUntil(retryMail(env).catch((e) => console.error("mail", e && e.stack || e)));
  },
};

async function route(req, env, url, ctx) {
  const p = url.pathname.replace(/\/+$/, "") || "/";
  const m = req.method;
  if (p === "/" || p === "/v1") return json({ name: "Jaemi Pay API", version: VERSION, docs: "https://github.com/Jaemi-uk/jaemi-site/tree/main/workers/jaemi-pay", setup: { ...setupFlags(env), ...(await testKeyCheck(env)), ...(await hubspotPublic(env)) } });
  if (p === "/v1/catalog" && m === "GET") return json(await catalog(env, url.searchParams.get("fresh") === "1", url.searchParams.get("site")));
  if (p === "/v1/webhook" && m === "POST") return webhook(req, env);
  if (p.startsWith("/v1/admin/")) return admin(req, env, url, p.slice(10), m);

  const of = p.match(/^\/v1\/offer\/([a-z0-9-]{1,40})$/);
  if (of && m === "GET") return json(await offer(env, of[1], req.headers.get("authorization") ? await requireUser(req, env).catch(() => null) : null, testerArg(req), url.searchParams.has("code") ? url.searchParams.get("code") : undefined));
  if (p === "/v1/videos" && m === "GET") return videos(req, env, ctx); // newest films of our two channels (public)
  const vp = p.match(/^\/v1\/videos\/([\w-]{11})\.jpg$/); if (vp && m === "GET") return videoPicture(vp[1], ctx);
  if (p === "/v1/voice" && m === "GET") { botCheck(req); return lessonVoice(env, url); }
  // Back from Stripe: confirm by the session id alone, so the page needn't wait for sign-in to load (Jaemi waited
  // 15–20 s). The id is Stripe's unguessable one; the answer holds no personal details; access goes to the account
  // that paid (client_reference_id), never to the caller.
  // Who sells: for the small print at the foot of the course terms (the name is kept out of the public repo).
  // Proof for the B1 opening checks (coordinator 31 Dec): the lesson file being served (size, hash, lesson ids, never
  // the content), today's AI calls by provider, paid-AI money booked, free pools, voice used, and test accounts' mocks
  // today, with no names, emails or ids (each test account shows as a short hash). Off after PROOF_UNTIL.
  if (p === "/v1/proof" && m === "GET") { botCheck(req); return json(await proof(env)); }
  if (p === "/v1/seller" && m === "GET") return json(await seller(env, url.searchParams.get("lane") === "test"));
  // One sample thank-you email to the owner's own warning address (admin Setup), to check delivery before real sales
  // (Jaemi 24 Dec). Takes no address from the caller, so it can only ever reach the owner; at most once per 10 minutes.
  if (p === "/v1/setup/test-email" && m === "POST") return json(await testEmail(env));
  if (p === "/v1/confirm" && m === "POST" && !req.headers.get("authorization")) return json(await confirm(env, null, await body(req)));
  const user = await requireUser(req, env);
  if (p === "/v1/enrol" && m === "POST") return json(await enrol(env, req, user, await body(req)));
  if (p === "/v1/me" && m === "GET") return json(await me(env, user));
  if (p === "/v1/checkout" && m === "POST") return json(await checkout(env, user, await body(req)));
  if (p === "/v1/uat/fresh" && m === "POST") return json(await uatFresh(env, user, await body(req)));
  if (p === "/v1/confirm" && m === "POST") return json(await confirm(env, user, await body(req)));
  if (p === "/v1/purchases" && m === "GET") return json(await purchases(env, user));
  if (p === "/v1/receipt" && m === "GET") return json(await receipt(env, user, url.searchParams.get("purchase")));
  if (p === "/v1/refund" && m === "POST") return json(await selfRefund(env, user, await body(req)));
  if (p === "/v1/usage" && m === "POST") return json(await recordUsage(env, user, await body(req)));
  // Learner feedback (B1 31 Dec): the signed-in learner's own result, rating and words, with a separate quote consent.
  if (p === "/v1/feedback/mine" && m === "GET") { const c = url.searchParams.get("course") || "b1"; if (!COURSE_RE.test(c)) throw err(400, "bad_course", "Which course?"); return json(await ledger(env).feedbackMine({ uid: user.uid, course: c })); }
  const fbk = p.match(/^\/v1\/feedback\/(exam|l2|mock)$/);
  if (fbk && m === "DELETE") { const c = url.searchParams.get("course") || "b1"; if (!COURSE_RE.test(c)) throw err(400, "bad_course", "Which course?"); return json(await ledger(env).feedbackDel({ uid: user.uid, course: c, kind: fbk[1], ip: req.headers.get("cf-connecting-ip") || "" })); }
  if (p === "/v1/feedback" && m === "POST") return json(await saveFeedback(env, req, user, await body(req)));
  // "Email me when it goes on sale": only for the signed-in member, about one course, by their own press.
  if (p === "/v1/notify") {
    const b = m === "POST" ? await body(req) : {}, course = String(b.course || url.searchParams.get("course") || "").toLowerCase();
    if (!COURSE_RE.test(course)) throw err(400, "bad_course", "Which course?");
    const L = ledger(env), test = await testMode(env, user, req, b.lang || url.searchParams.get("lang"), b.test !== undefined ? b.test : url.searchParams.get("test") ?? undefined); // a call made through the tester link uses only the test list, or is refused
    if (m === "GET") return json(await L.notifyGet({ uid: user.uid, course, test }));
    if (m === "DELETE") return json(await L.notifyOff({ uid: user.uid, course, test, ip: req.headers.get("cf-connecting-ip") || "" }));
    if (m === "POST") {
      if (!user.email || !user.verified) throw err(403, "verify_email", b.lang === "zh" ? "請先喺 email 撳確認連結，然後再試。" : "Please confirm your email address first, then try again.");
      // Already on sale: say so, and save nothing ("when it goes on sale" would never come). The page shows it as information, never a basket.
      const v = await seeOffer(env, course, user, null, testerArg(req));
      // Free places open again: nothing to wait for. Save nothing; the page offers the free place instead.
      if (v && v.st.mode === "free_places" && !v.places_gone && (await L.placesUsed({ course })).n < placesTotal(v.o)) throw Object.assign(err(409, "places_open", b.lang === "zh" ? "好消息：而家又有免費名額，可以即刻領取。" : "Good news: free places are available again, so you can get one now."), { mode: "free_places" });
      if (v && v.st.mode === "paid") throw Object.assign(err(409, "on_sale", b.lang === "zh" ? "呢個課程而家已經開售，可以喺課程頁睇詳情。" : "This course is on sale now. You can see the details on the course page."), { mode: "paid" });
      return json({ ...(await L.notifyOn({ uid: user.uid, email: user.email, course, lang: b.lang, test, ip: req.headers.get("cf-connecting-ip") || "" })), test });
    }
  }
  if (p === "/v1/portal" && m === "POST") return json(await portal(env, user, await body(req)));
  // B1 paused (Jaemi 1 Jan 01:14, var B1_PAUSE "1"): genuine learners can't start or continue a B1 mock and get the update
  // message; a running mock is recorded as our service failing, so the attempt is given back. Owner, testers, reviewers
  // carry on. Lessons, the paid lessons file, places, sign-in and progress are not touched.
  if (env.B1_PAUSE === "1" && ((B1_PAUSE_POST.includes(p) && m === "POST") || (p === "/v1/mock/status" && m === "GET"))) {
    const c = m === "GET" ? url.searchParams.get("course") || "b1" : String((await req.clone().json().catch(() => ({}))).course || "b1");
    if (c === "b1" && !(await testPerson(env, user))) {
      const mk = p.startsWith("/v1/examiner/") || p === "/v1/mock/tts" || p === "/v1/mock/simli-session" ? mockKey(req) : null;
      if (mk) { // recorded like any failure of ours: given back at cancel, or at the next start/status once B1 reopens
        await ledger(env).take({ key: "mfx:" + mk, limit: 1e9, ttl_s: 86400 }).catch(() => {});
        await ledger(env).noteMockFail({ mk, uid: user.uid, passKey: "pass:" + user.uid + ":" + sha256hex(req.headers.get("x-jaemi-mock-pass") || "") }).catch(() => {});
      }
      const zh = /^zh/i.test(req.headers.get("accept-language") || "") || /\/zh\//.test(req.headers.get("referer") || "");
      throw err(503, "b1_paused", zh ? B1_HELD_MSG.zh : B1_HELD_MSG.en);
    }
  }
  if ((p === "/v1/examiner/turn" || p === "/v1/examiner/report") && m === "POST") {
    const kind = p.endsWith("report") ? "report" : "turn";
    const b = await body(req), course = COURSE_RE.test(b.course || "") ? b.course : "b1";
    const tier = await learnerTier(env, user.uid, course), paid = tier === "paid";
    await guardCheck(env, req, user);
    b._mk = mockKey(req);
    if (b._mk) await ledger(env).touchRun({ mk: b._mk }).catch(() => {}); // the mock is still running: keep its voice place
    // Part practice runs: no AI report (the page writes the practice note), and at most PART_AI_TURNS AI turns (then the
    // page uses recorded lines). Neither is a service failure.
    if (b._mk && (await ledger(env).peek({ key: "mpart:" + b._mk })).n) {
      if (kind === "report") throw err(400, "part_no_report", "Part practice has no report.");
      if ((await ledger(env).peek({ key: "mt:" + b._mk })).n >= +(env.PART_AI_TURNS || 6)) throw err(429, "part_turns_used", "That's all the follow-up questions for this practice.");
    }
    // One turn per turn id and one report per mock: a duplicate gets the first answer, never a second AI call or settlement.
    // A duplicate = same answers, same server turn count and same server mock start, so a real re-mark still runs.
    const mtNow = b._mk && kind === "report" ? (await ledger(env).peek({ key: "mt:" + b._mk })).n : 0;
    const mstNow = b._mk && kind === "report" ? (await ledger(env).peek({ key: "mst:" + b._mk })).n : 0;
    const fxNow = b._mk && kind === "report" ? [(await ledger(env).peek({ key: "mfx:" + b._mk })).n > 0, (await ledger(env).peek({ key: "mvx:" + b._mk })).n > 0] : 0;
    const onceK = b._mk ? (kind === "report" ? "r:" + b._mk + ":" + sha256hex(JSON.stringify([{ ...b, _mk: undefined }, mtNow, mstNow, fxNow])).slice(0, 16) : /^[A-Za-z0-9_-]{6,64}$/.test(String(b.turn_id || "")) ? "t:" + b._mk + ":" + b.turn_id : null) : null;
    if (onceK) {
      const L = ledger(env), stale = +(env.ONCE_STALE_MS || 90000), until = Date.now() + +(env.ONCE_WAIT_MS ?? 8000);
      for (;;) {
        const o = await L.onceBegin({ k: onceK, stale_ms: stale });
        if (o.state === "done") { const { mock_given_back, ...first } = o.out; return json({ ...first, repeat: true }); } // given back only in the first answer
        if (o.state === "new") break;
        if (Date.now() >= until) throw Object.assign(new Error("Still working on that. Please wait a moment."), { status: 409, code: kind === "report" ? "report_busy" : "turn_busy" });
        await new Promise((r) => setTimeout(r, 300));
      }
    }
    try {
      await spendGuard(env, user, kind, tier === "place" ? "place" : paid);
      if (kind === "turn") { const out = await examinerTurn(env, user, b, paid); if (b._mk) await coverTurn(env, b, out); if (onceK) await ledger(env).onceEnd({ k: onceK, out }); return json(out); }
      const rep = await examinerReport(env, user, b, paid);
      if (b._mk) await ledger(env).take({ key: "mr:" + b._mk, limit: 1e9, ttl_s: 86400 });
      if (b._mk) await releaseVoice(env, user, b._mk);
      if (b._mk) await ledger(env).releaseUnits({ mk: b._mk });
      await mockMeasured(env, user, b._mk, paid);
      // Our AI examiner or report failed in this mock: it doesn't count against the learner. A live voice failure alone
      // doesn't: the page then plays a recorded line and the mock carries on, so a mock with a report counts (B1 thread 27 Dec 00:29).
      if (b._mk && (await ledger(env).peek({ key: "mfx:" + b._mk })).n > 0 && (await giveBackMock(env, req, user, b._mk))) {
        rep.mock_given_back = true;
        await ledger(env).log({ actor: "user:" + user.uid, type: "mock.not_counted", target: user.uid, data: { reason: "service", reported: true } });
      }
      if (onceK) await ledger(env).onceEnd({ k: onceK, out: rep });
      // Only a complete mock counts against the money-back promise (agreed with the B1 thread, 23 Dec 2026).
      if (paid && (await mockCompleteServer(env, b))) await ledger(env).useRecord({ uid: user.uid, course, kind: "mock", item: b._mk || new Date().toISOString() }).catch((e) => console.error("usage", e.message));
      return json(rep);
    } catch (e) {
      if (onceK) await ledger(env).onceDrop({ k: onceK }).catch(() => {}); // failed: a retry may run it again
      // The page falls back to the simple (non-AI) examiner on these: tell the owner the first time each day.
      if (e.code === "daily_limit") await capHit(env, null, user, kind, "day");
      // Recorded per mock, so a mock stopped by our failure is given back (cancel with reason "service", or at report).
      if (b._mk && (e.status >= 500 || SERVICE_CODES.includes(e.code))) {
        await ledger(env).take({ key: "mfx:" + b._mk, limit: 1e9, ttl_s: 86400 }).catch(() => {});
        await ledger(env).noteMockFail({ mk: b._mk, uid: user.uid, passKey: "pass:" + user.uid + ":" + sha256hex(req.headers.get("x-jaemi-mock-pass") || "") }).catch(() => {});
      }
      if (SIMPLE_CODES.includes(e.code)) {
        await ledger(env).take({ key: "simple:" + new Date().toISOString().slice(0, 10), limit: 1e9, ttl_s: 40 * 86400 });
        await onceAlert(env, "simple", "day", "Jaemi Pay: a learner got the simple examiner today", `A ${paid ? "paying" : "free"} learner was given the simple (non-AI) examiner today (reason: ${e.code}). This alert is sent once a day.`, { reason: e.code, paid });
      }
      throw e;
    }
  }
  // B1 speech to text (MODULE-PLAN 3-4): off unless B1_SPEECH is "test" (test accounts) or "on"; held with B1_PAUSE.
  if ((p === "/v1/b1/speech" && m === "POST") || (p === "/v1/b1/speech/token" && m === "GET")) {
    const sw = String(env.B1_SPEECH || ""), test = sw ? await testPerson(env, user) : false, tokenReq = m === "GET";
    const origin = req.headers.get("origin") || "";
    if (sw && origin && !/^https:\/\/(www\.)?jaemispace\.com$/.test(origin)) throw err(403, "origin", "Not allowed.");
    const allowed = sw === "test" ? test : sw === "on";
    if (!allowed) throw err(404, "not_found", "Not found.");
    const isMock = !tokenReq && req.headers.get("x-jaemi-context") === "mock";
    const lesson = tokenReq ? url.searchParams.get("lesson") || "" : req.headers.get("x-jaemi-lesson") || "";
    if (!test) {
      if (env.B1_PAUSE === "1") { const mk = isMock ? mockKey(req) : null; if (mk) await speechMockFail(env, user, req, mk); throw err(503, "b1_paused", B1_HELD_MSG.en); }
      const free = !isMock && /^l[12]$/.test(lesson);
      if (!free && !(await ledger(env).has({ uid: user.uid, course: "b1" }))) throw err(402, "not_purchased", "This part is for learners on the course.");
    }
    botCheck(req); if (await ledger(env).isBlocked({ uid: user.uid })) throw err(403, "blocked", "This account can't use this right now.");
    if (tokenReq) return json(await speechToken(env, user, lesson));
    return json(await speech(env, req, user, { allowed, test }));
  }
  if (p === "/v1/lesson/check" && m === "POST") {
    const b = await body(req);
    return json(await lessonCheck(env, req, user, b, (await learnerTier(env, user.uid, COURSE_RE.test(b.course || "") ? b.course : "b1")) === "paid"));
  }
  if (p === "/v1/lesson/help" && m === "POST") {
    const b = await body(req);
    return json(await lessonHelp(env, req, user, b, (await learnerTier(env, user.uid, COURSE_RE.test(b.course || "") ? b.course : "b1")) === "paid"));
  }
  // A mock our service failed and that was then left (tab closed) is given back before the learner's next status/start.
  if ((p === "/v1/mock/status" && m === "GET") || (p === "/v1/mock/start" && m === "POST")) await ledger(env).settleFailedMocks({ uid: user.uid, quiet_ms: +(env.MOCK_FAIL_QUIET_MS || 300000), open_quiet_ms: +(env.MOCK_OPEN_QUIET_MS || 1200000) }).catch((e) => console.error("settleFailedMocks", e.message));
  if (p === "/v1/mock/status" && m === "GET") return json(await mockStatus(env, req, user, url.searchParams.get("course")));
  if (p === "/v1/mock/cancel" && m === "POST") { const b = await body(req); return json(await cancelMock(env, req, user, await learnerTier(env, user.uid, COURSE_RE.test(b.course || "") ? b.course : "b1"), b.reason === "service" || b.reason === "reload" ? b.reason : "")); }
  // A part practice run that reached its end: settles it once and records what it measured (kind "part").
  if (p === "/v1/mock/part-end" && m === "POST") {
    const pass = req.headers.get("x-jaemi-mock-pass") || "", pk = `pass:${user.uid}:${sha256hex(pass)}`, L = ledger(env);
    if (!pass || pass.length > 128 || !((await L.peek({ key: pk })).n || (await L.peek({ key: "pown:" + pk })).n)) throw err(403, "mock_pass_needed", "Please start again.");
    const mk = mockKeyOf(pass), r = await L.partEnd({ mk, uid: user.uid, passKey: pk });
    if (r.not_part) throw err(400, "not_part", "This isn't a part practice run.");
    if (r.first) await mockMeasured(env, user, mk, false, "part");
    return json({ ok: true, settled: true, part_left_today: await partLeft(env, user) });
  }
  if (p === "/v1/mock/start" && m === "POST") { const b = await body(req); b._speechHold = b.speech === true && env.B1_SPEECH === "on" && !(await testPerson(env, user)); return json(await startMock(env, req, user, b, await learnerTier(env, user.uid, COURSE_RE.test(b.course || "") ? b.course : "b1"))); }
  if ((p === "/v1/mock/tts" || p === "/v1/mock/simli-session") && m === "POST") {
    await guardCheck(env, req, user);
    const b = await body(req);
    try {
      b._mk = mockKey(req);
      if (b._mk) b._passKey = "pass:" + user.uid + ":" + sha256hex(req.headers.get("x-jaemi-mock-pass") || ""); // for the give-back if the voice fails
      if (b._mk) await ledger(env).touchRun({ mk: b._mk }).catch(() => {});
      await isTestAccount(env, user);
      if (p === "/v1/mock/tts") return await mockTts(env, user, b, (await learnerTier(env, user.uid, COURSE_RE.test(b.course || "") ? b.course : "b1")) === "paid");
      return json(await simliSession(env, user, b, (await learnerTier(env, user.uid, COURSE_RE.test(b.course || "") ? b.course : "b1")) === "paid"));
    } catch (e) { if (/_daily_limit$/.test(e.code || "")) await capHit(env, null, user, p.endsWith("tts") ? "tts" : "simli", "day"); throw e; }
  }
  const c = p.match(/^\/v1\/content\/([^/]+)\/(.+)$/);
  if (c && m === "GET") { botCheck(req); return content(env, user, c[1], decodeURIComponent(c[2])); }
  throw err(404, "not_found", "No such endpoint.");
}

/* ---------------- enrol: one flow for free (beta) and paid courses ----------------
   Setting "offers" (admin > Products > Course offers): {b1: {mode: "free_beta"|"paid"|"closed", until: "2027-01-31",
   product: "course_b1", name: "UK B1 English speaking test"}}. free_beta: signed-in member gets the course until the beta ends, no
   payment, no card. paid (or the beta is over): the same call returns a Stripe Checkout address. */
const placesTotal = (o) => (Number.isInteger(o && o.places) && o.places > 0 && o.places <= 1000 ? o.places : 20);
async function offers(env) { return (await ledger(env).getSetting({ k: "offers" })) || {}; }
function offerState(o, now = Date.now()) {
  const end = o.until ? Date.parse(o.until + "T23:59:59Z") : 0;
  const mode = o.mode === "free_beta" && end > now ? "free_beta" : o.mode === "free_places" ? "free_places" : o.mode === "closed" ? "closed" : "paid";
  return { mode, beta_until: mode === "free_beta" ? new Date(end).toISOString() : null };
}
// Private preview: a paid offer with a "preview" list of member emails is open to those signed-in, verified
// members only; to everyone else it looks closed (offer, enrol and a direct checkout all refuse).
const previewList = (o) => (Array.isArray(o && o.preview) ? o.preview : []).map((e) => String(e).trim().toLowerCase()).filter(Boolean);
const inPreview = (o, user) => !!(user && user.email && user.verified && previewList(o).includes(String(user.email).toLowerCase()));
function offerFor(o, user) {
  const st = offerState(o);
  if (st.mode !== "closed" && previewList(o).length && !inPreview(o, user)) return { mode: "closed", beta_until: null };
  return { ...st, preview: previewList(o).length ? true : undefined };
}
/* UAT (Jaemi 23 Dec 2026): before a course is on sale, the people in its test group can buy it on Stripe TEST
   mode, so no real money moves. UAT_OFFERS = {"b1": {"product": "course_b1", "name": "...", "amount": 1999}}.
   Test group = verified members whose salted email hash is in PREVIEW_EMAIL_SHA256, plus anyone with the
   reviewer tick. Everyone else still sees the course as closed. Needs the secret STRIPE_TEST_SECRET_KEY
   (a sandbox sk_test_ key); without it nothing changes. Test orders have cs_test_ ids and stay out of sales figures. */
const parseJSON = (v, d) => { if (v && typeof v === "object") return v; try { return v ? JSON.parse(v) : d; } catch { return d; } };
const uatOffers = (env) => parseJSON(env.UAT_OFFERS, {});
const testEnv = (env) => ({ ...env, STRIPE_SECRET_KEY: env.STRIPE_TEST_SECRET_KEY, STRIPE_WEBHOOK_SECRET: env.STRIPE_TEST_WEBHOOK_SECRET || "", __stripeTest: true });
const isTestId = (id) => /^cs_test_/.test(String(id || ""));
// A UAT order (o.test) is refunded with the test key; a Checkout Session id tells confirm which key to use.
const envForOrder = (env, o) => (o && (o.test === 1 || o.test === true || (o.test === undefined && isTestId(o.id))) && env.STRIPE_TEST_SECRET_KEY ? testEnv(env) : env);
// Gmail ignores dots and +tags, so kenny.kc@ and kennykc@ are the same inbox: hash the canonical form.
const canonEmail = (e) => { const [u, d] = String(e || "").toLowerCase().trim().split("@"); return d === "gmail.com" || d === "googlemail.com" ? u.split("+")[0].replace(/\./g, "") + "@gmail.com" : String(e || "").toLowerCase().trim(); };
export const previewHash = (email) => sha256hex("jaemi-preview|" + canonEmail(email));
/* Private tester link (Jaemi 23 Dec 2026: test as a brand-new customer). The link carries a long random token; only
   its salted hash is in the repo (UAT_INVITE_SHA256). It works until UAT_INVITE_UNTIL, for at most UAT_INVITE_MAX
   accounts. A verified account that opens the course with it joins the test group (KV tester:<uid>, which ends on
   the same date). Turn it off by removing the hash; POST /v1/admin/uat/clear removes testers and test-order access. */
const inviteHash = (tok) => sha256hex("jaemi-tester|" + String(tok || ""));
function inviteValid(env, tok) {
  if (!tok || String(tok).length < 20 || String(tok).length > 100) return false;
  const until = String(env.UAT_INVITE_UNTIL || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(until) || Date.now() > Date.parse(until + "T23:59:59Z")) return false;
  return String(env.UAT_INVITE_SHA256 || "").split(/[\s,;]+/).filter(Boolean).includes(inviteHash(tok));
}
// A call that carries the tester link must really be in test mode (Jamie 26 Dec 04:42): an expired, wrong or full link
// is refused, never quietly treated as a real learner (no real list entry, no real free place).
async function testMode(env, user, req, lang, said) {
  const tk = req.headers.get("x-jaemi-tester");
  // The page says which mode the learner pressed in (test true/false). A test request that arrives without the link,
  // or the other way round, is refused: it never becomes a real one.
  const want = said === true || said === "1" ? true : said === false || said === "0" ? false : undefined;
  if (want !== undefined && want !== !!tk) throw err(409, "test_mode_changed", lang === "zh" ? "測試模式喺另一個分頁改咗。請重新載入呢頁再試。" : "Test mode was changed in another tab. Please reload this page and try again.");
  if (!tk) return false;
  if (await inTestGroup(env, user, tk)) return true;
  throw err(403, "tester_invalid", lang === "zh" ? "呢條測試連結已經過期或者用唔到。想用正常方式繼續，請喺網址後面加 ?tester=off 再開。" : "This test link has expired or can't be used. To carry on as a normal learner, open the page again with ?tester=off at the end of the address.");
}
async function inTestGroup(env, user, tok) {
  if (!user) return inviteValid(env, tok); // not signed in yet: show the test offer so they can sign up
  if (env.JPAY && (await env.JPAY.get("tester:" + user.uid))) return true;
  if (user.email && user.verified) {
    const hs = String(env.PREVIEW_EMAIL_SHA256 || "").split(/[\s,;]+/).filter(Boolean);
    if (hs.includes(previewHash(user.email))) return true;
    if (await ledger(env).isReviewer({ uid: user.uid, email: user.email, verified: true })) return true;
  }
  // The private link is the gate here (test mode only), so an account whose email isn't confirmed yet can join too.
  if (!inviteValid(env, tok) || !env.JPAY) return false;
  const L = ledger(env), max = Math.min(100, Math.max(1, parseInt(env.UAT_INVITE_MAX || "20", 10) || 20));
  const end = Date.parse(env.UAT_INVITE_UNTIL + "T23:59:59Z"), ttl = Math.max(60, Math.ceil((end - Date.now()) / 1000));
  const c = await L.take({ key: "uat:invite:" + inviteHash(tok).slice(0, 16), limit: max, ttl_s: ttl + 86400 * 30 });
  if (!c.ok) return false;
  await env.JPAY.put("tester:" + user.uid, JSON.stringify({ email: user.email || null, at: new Date().toISOString() }), { expirationTtl: ttl });
  await L.log({ actor: "user:" + user.uid, type: "uat.tester.joined", target: user.email || user.uid, data: { via: "tester link", n: c.n, max } });
  return true;
}
// The offer as this person sees it: {o, st, uat, test}. null when the course has no offer at all.
// The tester link, plus a test-only "places gone" view (?places=gone on the tester link) to try the full screen.
const testerArg = (req) => { const t = req.headers.get("x-jaemi-tester"); return t && req.headers.get("x-jaemi-test-gone") === "1" ? { tok: t, gone: true } : t; };
async function seeOffer(env, course, user, offs, tokArg) {
  const tok = tokArg && typeof tokArg === "object" ? tokArg.tok : tokArg, gone = !!(tokArg && tokArg.gone);
  const o = (offs || (await offers(env)))[course], u = uatOffers(env)[course];
  // Free places on the test page first (Jaemi 26 Dec): with UAT_PLACES naming the course, the test group sees the
  // free-places offer while the course is still closed to everyone else. Testers never use up one of the real places.
  if (String(env.UAT_PLACES || "").split(",").map((x) => x.trim()).includes(course) && (!o || offerFor(o, user).mode === "closed") && (await inTestGroup(env, user, tok)))
    return { o: { mode: "free_places", places: 20, name: (o && o.name) || (u && u.name) || nameFor(course), start: (u && u.start) || (o && o.start) }, st: { mode: "free_places", beta_until: null }, uat: null, test: false, places_test: true, places_gone: gone };
  // Opening by a reviewed release (Jaemi 26 Dec 04:21: "if all tests are passed, can launch"): OPEN_PLACES naming the
  // course opens 20 free places to everyone while the admin offer is closed or unset. Any other admin choice (paid,
  // free places with another number) wins. To stop: admin sets the offer, or this line is reverted.
  // "Closed" means closed to an ordinary visitor: a paid offer open only to a private preview list counts as closed, so
  // previewers get the free places too and no paid sale can open alongside (31 Dec: live showed the B1 offer as such).
  if (String(env.OPEN_PLACES || "").split(",").map((x) => x.trim()).includes(course) && (!o || offerFor(o, null).mode === "closed"))
    return { o: { mode: "free_places", places: 20, name: (o && o.name) || (u && u.name) || nameFor(course), start: (u && u.start) || (o && o.start) }, st: { mode: "free_places", beta_until: null }, uat: null, test: false };
  if (u && env.STRIPE_TEST_SECRET_KEY && (!o || offerFor(o, user).mode === "closed") && (await inTestGroup(env, user, tok)))
    return { o: { mode: "paid", product: u.product || "course_" + course.replace(/-/g, "_"), name: (o && o.name) || u.name || course, includes: (o && o.includes) || u.includes, includes_zh: (o && o.includes_zh) || u.includes_zh, image: (o && o.image) || u.image, start: (o && o.start) || u.start, start_label: (o && o.start_label) || u.start_label, start_label_zh: (o && o.start_label_zh) || u.start_label_zh }, st: { mode: "paid", beta_until: null, preview: true }, uat: u, test: true, cart_code: o && o.cart_code };
  // The basket's picture, benefits and start button come from UAT_OFFERS too once the course is on sale, unless the offer sets its own.
  const show = u ? Object.fromEntries(["includes", "includes_zh", "image", "start", "start_label", "start_label_zh"].filter((k) => u[k]).map((k) => [k, u[k]])) : {};
  return o ? { o: { ...show, ...o }, st: offerFor(o, user), uat: null, test: false, cart_code: o.cart_code } : null;
}
/* Christmas and opening offer (Jaemi 23 Dec 2026): SALE = {"b1": {"amount_off": 500, "until": "2027-01-05",
   "label": "Christmas launch offer", "label_zh": "聖誕及開張優惠"}}. Applied at checkout by itself, no code to
   type. CMA: the normal price has not been charged before, so pages say what the price will be AFTER the offer
   and never show a crossed-out or "was" price. */
function saleFor(env, course, now = Date.now()) {
  const v = parseJSON(env.SALE, {})[course];
  if (!v || !Number.isInteger(v.amount_off) || v.amount_off <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(v.until || "")) return null;
  const end = Date.parse(v.until + "T23:59:59Z");
  return end > now ? { ...v, end } : null;
}
const longDay = (d, zh) => zh ? d.slice(0, 4) + "年" + (+d.slice(5, 7)) + "月" + (+d.slice(8, 10)) + "日" : new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// Test codes in the Stripe SANDBOX only (never live), made once, so testers can try every kind of code:
// FRIEND10 (10% off B1), TESTUSED (10% off, one use: works once, then "already used"), TESTENDED (switched off:
// "ended"), TESTOTHER (driving only: "for a different course").
async function uatCodes(env) {
  if (!env.JPAY || !env.STRIPE_TEST_SECRET_KEY || (await env.JPAY.get("uat:codes:v1"))) return;
  const T = testEnv(env), made = [];
  const mk = async (b) => { try { const r = await adminPromo(T, { percent_off: 10, note: "uat-fixture", ...b }); made.push(r.code); return r; } catch (e) { made.push(b.code + ":" + (e.code || "error")); return null; } };
  await mk({ code: "FRIEND10", courses: ["b1"], label: "Friend 10%" });
  await mk({ code: "TESTUSED", courses: ["b1"], max_redemptions: 1, label: "Test one use" });
  const ended = await mk({ code: "TESTENDED", courses: ["b1"], label: "Test ended" });
  if (ended) await stripe(T, "POST", "/promotion_codes/" + ended.id, { active: "false" }).catch(() => {});
  await mk({ code: "TESTOTHER", courses: ["driving"], label: "Test driving only" });
  await env.JPAY.put("uat:codes:v1", JSON.stringify({ at: new Date().toISOString(), made }));
}

async function offer(env, course, user = null, tok = null, codeQ = undefined) {
  const v = await seeOffer(env, course, user, null, tok);
  if (!v) throw err(404, "no_offer", "This course is not open yet.");
  const { o, st } = v;
  let price = null, amount = null, currency = "gbp";
  if (st.mode === "paid" && v.uat && Number.isInteger(v.uat.amount)) amount = v.uat.amount;
  else if (st.mode === "paid" && o.product) { try { const c = await catalog(env, false); const row = c.products.find((x) => x.product === o.product); if (row) { price = row.price; amount = Number.isInteger(row.amount) ? row.amount : null; currency = row.currency || currency; } } catch { price = null; } }
  const out = { course, name: nameFor(course, o.name), name_zh: nameFor(course, o.name, true), ...st, product: st.mode === "paid" ? o.product || null : null, price };
  if (st.mode === "paid") { const sel = await seller(env, !!v.test); out.seller = sel.short; out.seller_zh = sel.short_zh; out.seller_preview = sel.preview; }
  if (st.mode === "paid") {
    if (amount != null) out.price = price = fmtMoney(amount, currency);
    const sale = amount != null ? saleFor(env, course) : null;
    if (sale && amount > sale.amount_off) {
      const after = fmtMoney(amount, currency);
      Object.assign(out, { price: fmtMoney(amount - sale.amount_off, currency), price_after: after, offer_until: sale.until,
        offer_note: `${sale.label || "Offer price"}: ends ${longDay(sale.until)}, then ${after}`,
        offer_note_zh: `${sale.label_zh || "優惠價"}，至${longDay(sale.until, true)}，之後${after}` });
    }
    // Shopping-cart lines (Jaemi 23 Dec): course price, the code applied and its discount, total. One code at a time.
    if (amount != null) {
      const sc = sale && amount > sale.amount_off ? saleCode(sale) : null;
      const dflt = await cartDefault(v.test ? testEnv(env) : env, course, v.cart_code, sc, amount, currency);
      const want = codeQ === undefined ? dflt : String(codeQ || "").trim().toUpperCase();
      let disc = 0, code = null, code_error = null;
      if (want && sc && want === sc) { disc = sale.amount_off; code = sc; }
      else if (want) {
        if (v.test) await uatCodes(env);
        const r = await promoLookup(v.test ? testEnv(env) : env, want, [course], amount, currency);
        if (r.ok) { disc = r.discount; code = want; } else code_error = { code: want, error: r.error, message: r.message, message_zh: r.message_zh };
      }
      out.cart = { price: fmtMoney(amount, currency), price_amount: amount, code, discount: disc ? "−" + fmtMoney(disc, currency) : null, discount_amount: disc,
        total: fmtMoney(amount - disc, currency), total_amount: amount - disc, currency, ...(code_error ? { code_error } : {}), default_code: dflt || null };
      if (codeQ !== undefined) out.price = out.cart.total;
      if (o.includes) Object.assign(out, { includes: o.includes, includes_zh: o.includes_zh || o.includes });
      if (o.image && /^(\/assets\/|\/education\/|\/lab\/)[\w\/.-]{1,120}\.(png|jpe?g|webp|svg)$/.test(o.image)) out.image = "https://jaemispace.com" + o.image;
      if (o.start && /^#[\w-]{1,40}$/.test(o.start)) Object.assign(out, { start: o.start, start_label: o.start_label || "Start", start_label_zh: o.start_label_zh || o.start_label || "開始" });
    }
    const c = consentText(env, "en"), cz = consentText(env, "zh");
    out.consent = { version: CONSENT_VERSION, text: c.line, text_zh: cz.line, terms_url: env.TERMS_URL || null };
    if (v.test) Object.assign(out, { test: true, test_note: "Test mode: no money is taken. Card 4242 4242 4242 4242, any future date, any 3 digits.", test_note_zh: "測試模式：唔會真係收錢。測試卡 4242 4242 4242 4242，任何未來日期，任何 3 位數字。" });
  }
  // Free places (Jaemi 26 Dec, "way 2"): the full course free for the first N learners, no price, no code, no card.
  if (st.mode === "free_places") { const total = placesTotal(o), used = (await ledger(env).placesUsed({ course })).n; Object.assign(out, { places_total: total, places_left: v.places_gone ? 0 : Math.max(0, total - used) }); if (o.start && /^#[\w-]{1,40}$/.test(o.start)) Object.assign(out, { start: o.start }); }
  // B1 held (B1_PAUSE, Jaemi 2 Jan): the offer reads as closed with a "system update" note, so an open tab offers no claim.
  if (b1Held(env, course) && !(user && (await testPerson(env, user)))) {
    delete out.places_total; delete out.places_left; delete out.start;
    Object.assign(out, { mode: "closed", paused: true, message: B1_HELD_MSG.en, message_zh: B1_HELD_MSG.zh });
  }
  // Free beta: no future price is shown here (CMA: only show a price once it is confirmed and charged).
  return out;
}
const B1_HELD_MSG = { en: "We're updating the course. We'll be back soon. Your place and progress are safe.", zh: "系統更新緊，我哋好快返嚟。你嘅名額同進度都唔會受影響。" };
const b1Held = (env, course) => env.B1_PAUSE === "1" && course === "b1";
async function enrol(env, req, user, b) {
  const course = String(b.course || "").toLowerCase();
  if (!COURSE_RE.test(course)) throw err(400, "bad_course", "Which course?");
  const v = await seeOffer(env, course, user, null, testerArg(req));
  if (!v) throw err(404, "no_offer", "This course is not open yet.");
  const { o, st } = v, L = ledger(env);
  if (await L.has({ uid: user.uid, course, paid_only: true })) return { ok: true, entitled: true, mode: "paid", already: true };
  // B1 held: no new place is claimed (nothing written); existing holders above are unchanged; test accounts carry on.
  if (b1Held(env, course) && !(await testPerson(env, user))) throw Object.assign(err(503, "b1_paused", b.lang === "zh" ? B1_HELD_MSG.zh : B1_HELD_MSG.en), { mode: "closed" });
  // What the learner chose (want) must still be what's on offer (Jamie 26 Dec): a free-place press never turns into a
  // checkout, even if the offer changed while they signed in or confirmed their email. The page then shows the new state.
  if (b.want !== undefined && b.want !== st.mode) {
    const zh = b.lang === "zh";
    const say = { closed: ["呢個課程暫時未開放報名。第 1 同第 2 堂仍然免費。", "This course isn't open right now. Lessons 1 and 2 are still free."], paid: ["免費名額已經結束。課程而家要付費，你可以喺課程頁睇詳情。", "The free places have ended. The course is now paid, and you can see the details on the course page."], free_places: ["課程而家有免費名額，請喺課程頁再撳一次。", "The course now has free places. Please press the button on the course page again."], free_beta: ["課程而家係免費試用，請喺課程頁再撳一次。", "The course is now free to try. Please press the button on the course page again."] }[st.mode] || ["課程有變，請返去課程頁睇吓。", "Something about this course has changed. Please look at the course page."];
    throw Object.assign(err(409, "offer_changed", zh ? say[0] : say[1]), { mode: st.mode });
  }
  if (st.mode === "closed") throw err(403, "closed", "Enrolment for this course is closed right now.");
  if (st.mode === "free_beta") {
    if (!user.email || !user.verified) throw err(403, "verify_email", "Please confirm your email address in Jaemi Member first, then enrol.");
    if (await L.isBlocked({ uid: user.uid })) throw err(403, "account_blocked", "This account can't enrol right now. Please contact us.");
    await L.seen({ uid: user.uid, email: user.email, verified: user.verified });
    const r = await L.enrolBeta({ uid: user.uid, email: user.email, course, until: st.beta_until, ip: req.headers.get("cf-connecting-ip") || "" });
    return { ok: true, entitled: true, mode: "free_beta", until: r.until, already: r.already };
  }
  if (st.mode === "free_places") {
    const zh = b.lang === "zh";
    await testMode(env, user, req, b.lang, b.test); // a broken tester link, or a test press arriving without it, never takes a real place
    if (!user.email || !user.verified) throw err(403, "verify_email", zh ? "請先喺 email 撳確認連結，然後再試。" : "Please confirm your email address in Jaemi Member first, then try again.");
    if (await L.isBlocked({ uid: user.uid })) throw err(403, "account_blocked", zh ? "呢個帳戶暫時唔可以報名，請聯絡我哋。" : "This account can't enrol right now. Please contact us.");
    await L.seen({ uid: user.uid, email: user.email, verified: user.verified });
    if (v.places_gone) throw err(409, "places_full", zh ? "免費名額已經全部送出。第 1 同第 2 堂仍然免費。" : "All the free places have gone. Lessons 1 and 2 are still free."); // test-only view
    // Testers and reviewers get in without taking one of the places (Jaemi: exactly 20 real learners).
    const tester = await inTestGroup(env, user, req.headers.get("x-jaemi-tester"));
    const r = await L.claimPlace({ uid: user.uid, email: user.email, course, limit: placesTotal(o), tester, ip: req.headers.get("cf-connecting-ip") || "" });
    if (r.full) throw err(409, "places_full", zh ? "免費名額已經全部送出。第 1 同第 2 堂仍然免費。" : "All the free places have gone. Lessons 1 and 2 are still free.");
    return { ok: true, entitled: true, mode: "free_places", already: !!r.already, places_left: r.left };
  }
  if (!o.product) throw err(503, "no_product", "This course can't be bought yet.");
  const r = await checkout(v.test ? testEnv(env) : env, user, { product: o.product, return: b.return, lang: b.lang, consent: b.consent, code: b.code, _course: course, _uat: v.uat, _start: o.start, _name: nameFor(course, o.name, b.lang === "zh") });
  if (r.already) return { ok: true, entitled: true, mode: "paid", already: true };
  return { ok: true, entitled: false, mode: "paid", checkout_url: r.url, session: r.id };
}

// Failures that are ours, not the learner's (a learner's own daily_limit is not one of them).
const SERVICE_CODES = ["ai_off", "ai_not_configured", "ai_cap_reached", "free_ai_used_up", "ai_error"];
const SIMPLE_CODES = ["free_ai_used_up", "ai_off", "ai_not_configured", "ai_cap_reached", "daily_limit"];

// Before a mock starts: which examiner the learner will get, so the page can say so up front.
// ai: "full" (first choice AI), "limited" (a fallback AI, e.g. Gemma), "simple" (no AI); resets_at: when it gets better.
async function mockStatus(env, req, user, courseQ) {
  await isTestAccount(env, user); // UAT test accounts: their voice day allowance scales with their test mocks
  const L = ledger(env), course = COURSE_RE.test(courseQ || "") ? courseQ : "b1", today = new Date().toISOString().slice(0, 10), month = today.slice(0, 7);
  const ltier = await learnerTier(env, user.uid, course), paid = ltier === "paid", cfg = await aiConfig(env), limits = await aiLimits(env);
  const tier = paid ? "paid" : "free", resets = [];
  let ai = "simple", reason = "";
  const turns = (await L.peek({ key: `use:turn:${user.uid}:${today}` })).n, reports = (await L.peek({ key: `use:report:${user.uid}:${today}` })).n;
  if (turns >= dailyLimit(env, "turn", paid)) { reason = "learner_daily_limit"; resets.push(nextMidnight()); }
  else {
    const chain = splitChain(cfg[tier].turn);
    for (let i = 0; i < chain.length; i++) {
      const s = parseSpec(chain[i]); if (!s) continue;
      if (s.provider === "off") { reason = reason || "ai_off"; break; }
      if (s.p.key && !env[s.p.key]) continue;
      if (s.provider === "workers-ai" && !env.AI) continue;
      const capC = limits.monthly_calls && limits.monthly_calls[s.provider], capU = limits.monthly_budget_usd && limits.monthly_budget_usd[s.provider];
      if (capC != null || capU != null) { const u = await L.aiMonth({ provider: s.provider }); if ((capC != null && u.calls >= capC) || (capU != null && u.cost_micros >= capU * 1e6)) { reason = "provider_monthly_cap"; resets.push(nextMonth()); continue; } }
      if (!paid && !s.p.free && (await L.peek({ key: "ovf:" + month })).n >= cfg.overflow_calls_per_month) { reason = "free_monthly_cap"; resets.push(nextMonth()); continue; }
      if (s.provider === "workers-ai" && ((await L.peek({ key: "wai:out:" + today })).n > 0 || (await L.peek({ key: "wai:" + today })).n >= waiDailyCalls(env))) { reason = "free_daily_allowance"; resets.push(nextMidnight()); continue; }
      ai = i === 0 ? "full" : "limited"; break;
    }
    if (ai === "simple" && !reason) reason = "no_ai_available";
  }
  const ttsDay = (await L.peek({ key: `tts:${user.uid}:${today}` })).n, ttsMonth = (await L.peek({ key: `tts:all:${month}` })).n;
  const tts = !!env.AZURE_SPEECH_KEY && ttsDay < ttsDayLimit(env, paid, user) - 200 && ttsMonth < +(env.TTS_CHARS_PER_MONTH || 300000) - 400;
  const g = await mockAllowance(env, req, user, ltier);
  let can_start = true, why_not = "";
  if (g.blocked) { can_start = false; why_not = "account_blocked"; }
  else if (g.mocks_left_month <= 0) { can_start = false; why_not = "monthly_limit"; resets.push(nextMonth()); }
  else if (g.mocks_left_today <= 0) { can_start = false; why_not = "daily_limit"; resets.push(nextMidnight()); }
  else if (g.ip_full) { can_start = false; why_not = "ip_daily_limit"; resets.push(nextMidnight()); }
  else if (!paid && (await L.peek({ key: "faim:" + today })).n >= freeAiMocksPerDay(env)) { can_start = false; why_not = "free_ai_full"; resets.push(nextMidnight()); }
  else if (!paid && (await testReserveFull(env, user, today, month))) { can_start = false; why_not = "test_reserve"; resets.push(nextMidnight()); }
  const voice_chars_left = env.AZURE_SPEECH_KEY ? Math.max(0, Math.min(ttsDayLimit(env, paid, user) - ttsDay, +(env.TTS_CHARS_PER_MONTH || 300000) - ttsMonth)) : 0;
  // Start reserves a whole mock's voice (ledger admitMock, media.js voiceReservation): voice_ready says whether that reservation would succeed.
  const voice_ready = voice_chars_left >= Math.min(+(env.VOICE_RESERVE_CHARS || 3500), ttsDayLimit(env, paid));
  return { ai, tts, voice_chars_left, voice_ready, resets_at: ai === "full" && can_start ? null : resets.sort()[0] || null, reason: ai === "full" ? "" : reason, tier,
    reports_left: Math.max(0, dailyLimit(env, "report", paid) - reports), turns_left: Math.max(0, dailyLimit(env, "turn", paid) - turns),
    part: { on: await partOn(env, user), left_today: (await partOn(env, user)) ? await partLeft(env, user) : 0 },
    can_start, why_not, test_account: !!user._test, mocks_left_today: g.mocks_left_today, mocks_left_month: g.mocks_left_month, robot_check: g.robot_check, turnstile_site_key: g.turnstile_site_key };
}

/* ---------------- measured cost of each mock ----------------
   Every examiner call adds its cost to mc:<mock> and every new voice clip its characters to mv:<mock> (the mock is
   identified by a hash of its mock pass). When the report is made, the totals are written to the audit log
   (mock.measured) and added to this month's counters, so admin > APIs shows the real average per finished mock. */
/* ---------------- HubSpot copy (Jaemi 31 Dec 20:46) ----------------
   Each learner record (free place, "email me", purchase, feedback) becomes one note on that person's HubSpot contact,
   found or made by email. Runs only from the cron, so a learner never waits on HubSpot and a HubSpot problem never
   reaches them. Contacts are never subscribed to anything. Needs secret HUBSPOT_TOKEN (Jaemi pastes it) and
   var HUBSPOT_SINCE (records from then on). */
export const HS_CRON = "*/5 * * * *";
const HS = "https://api.hubapi.com";
async function hsFetch(env, path, opt = {}) {
  const r = await fetch(HS + path, { method: opt.method || "GET", headers: { authorization: "Bearer " + String(env.HUBSPOT_TOKEN).trim(), ...(opt.body ? { "content-type": "application/json" } : {}) }, body: opt.body ? JSON.stringify(opt.body) : undefined, signal: AbortSignal.timeout(10000) });
  const j = r.status === 204 ? {} : await r.json().catch(() => ({}));
  if (!r.ok && !(opt.ok || []).includes(r.status)) throw Object.assign(new Error(`HubSpot ${r.status}: ${String(j.message || j.category || "").slice(0, 200)}`), { status: r.status });
  return { status: r.status, j };
}
async function hsContact(env, email) {
  const g = await hsFetch(env, `/crm/v3/objects/contacts/${encodeURIComponent(email)}?idProperty=email`, { ok: [404] });
  if (g.status !== 404 && g.j.id) return String(g.j.id);
  const c = await hsFetch(env, "/crm/v3/objects/contacts", { method: "POST", body: { properties: { email } }, ok: [409] });
  if (c.status === 409) { const m = String(c.j.message || "").match(/Existing ID:\s*(\d+)/); if (m) return m[1]; throw new Error("HubSpot 409 without an id"); }
  return String(c.j.id);
}
// Key check without making any record: PATCH on an id that can't exist answers 403 when the key lacks that permission,
// 401 when the key is wrong, and 404 (or 400) when the permission is there. Runs every 6 hours (and right after the key
// is added); the result (no secrets, no personal data) shows in /v1 setup.hubspot_check.
export async function hubspotCheck(env, force) {
  const L = ledger(env), was = await L.hsMetaGet();
  if (!force && was && Date.now() - Date.parse(was.at) < 6 * 3600e3) return was;
  const probe = async (path, method, body) => { try { const r = await hsFetch(env, path, { method, body, ok: [400, 401, 403, 404, 405, 409] }); return r.status === 401 ? "bad_key" : r.status === 403 ? "missing" : r.status < 300 || r.status === 404 || r.status === 400 || r.status === 409 ? "ok" : "http_" + r.status; } catch (e) { return "error_" + (e.status || "network"); } };
  const v = { at: new Date().toISOString(), contacts_read: await probe("/crm/v3/objects/contacts?limit=1&properties=hs_object_id", "GET"), contacts_write: await probe("/crm/v3/objects/contacts/1", "PATCH", { properties: {} }),
    notes_read: await probe("/crm/v3/objects/notes?limit=1&properties=hs_object_id", "GET"), notes_write: await probe("/crm/v3/objects/notes/1", "PATCH", { properties: {} }), assoc_read: await probe("/crm/v4/objects/contacts/1/associations/notes?limit=1", "GET") };
  v.ok = ["contacts_read", "contacts_write", "notes_read", "notes_write", "assoc_read"].every((k) => v[k] === "ok");
  await L.hsMetaSet({ v }); return v;
}
// Our note on that contact carrying this "Jaemi ref" line, or null. Errors throw, so the record waits and is tried again.
async function hsFind(env, contact, mark) {
  const as = await hsFetch(env, `/crm/v4/objects/contacts/${encodeURIComponent(contact)}/associations/notes?limit=500`, { ok: [404] });
  const ids = (as.j.results || []).map((r) => String(r.toObjectId));
  for (let i = 0; i < ids.length; i += 100) {
    const br = await hsFetch(env, "/crm/v3/objects/notes/batch/read", { method: "POST", body: { properties: ["hs_note_body"], inputs: ids.slice(i, i + 100).map((id) => ({ id })) } });
    const f = (br.j.results || []).find((n) => String((n.properties || {}).hs_note_body || "").includes(mark)); if (f) return String(f.id);
  }
  return null;
}
export async function hubspotSync(env) {
  if (!String(env.HUBSPOT_TOKEN || "").trim() || !env.HUBSPOT_SINCE) return { off: true };
  const L = ledger(env), check = await hubspotCheck(env);
  if (!check.ok) return { off: true, check };
  const plan = await L.hsPlan({ since: env.HUBSPOT_SINCE, limit: 40 }), out = { up: 0, gone: 0, failed: 0 };
  for (const x of plan.gone) {
    try {
      const id = x.note_id || (x.find ? await hsFind(env, x.find.contact_id, x.find.mark) : null);
      if (id) await hsFetch(env, `/crm/v3/objects/notes/${encodeURIComponent(id)}`, { method: "DELETE", ok: [404] });
      await L.hsDone({ ref: x.ref, gone: true }); out.gone++;
    }
    catch (e) { out.failed++; await L.hsFail({ ref: x.ref, err: e.message }); if (e.status === 429 || e.status === 401) return { ...out, stopped: e.status }; }
  }
  for (const x of plan.up) {
    try {
      const props = { hs_timestamp: new Date(x.ts).toISOString(), hs_note_body: x.body.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>") };
      // Email changed: delete our old note (known to be ours by its id), then always look the person up by the current email.
      const oldId = x.old_note || (x.old_find ? await hsFind(env, x.old_find.contact_id, x.old_find.mark) : null);
      if (oldId) await hsFetch(env, `/crm/v3/objects/notes/${encodeURIComponent(oldId)}`, { method: "DELETE", ok: [404] });
      const contact = x.contact_id || (await hsContact(env, x.email));
      let id = x.note_id;
      if (id) { const u = await hsFetch(env, `/crm/v3/objects/notes/${encodeURIComponent(id)}`, { method: "PATCH", body: { properties: props }, ok: [404] }); if (u.status === 404) id = null; }
      if (!id && x.creating) { // the last create may have worked without us hearing back: find it on that same contact by its ref line
        id = await hsFind(env, contact, x.body.split("\n").pop());
        if (id) await hsFetch(env, `/crm/v3/objects/notes/${encodeURIComponent(id)}`, { method: "PATCH", body: { properties: props } });
      }
      if (!id) { await L.hsMark({ ref: x.ref, contact_id: contact, email: x.email }); id = (await hsFetch(env, "/crm/v3/objects/notes", { method: "POST", body: { properties: props, associations: [{ to: { id: contact }, types: [{ associationCategory: "HUBSPOT_DEFINED", associationTypeId: 202 }] }] } })).j.id; }
      await L.hsDone({ ref: x.ref, note_id: id, contact_id: contact, hash: x.hash, email: x.email }); out.up++;
    } catch (e) { out.failed++; await L.hsFail({ ref: x.ref, err: e.message }); if (e.status === 429 || e.status === 401) return { ...out, stopped: e.status }; }
  }
  return out;
}

// Owner (all courses), tester-link and reviewer accounts: not genuine learners (no date limit, unlike isTestAccount).
// While B1 is held (B1_PAUSE): the mock calls, and (Jamie 1 Jan 07:24, old open tabs) lesson marking, lesson help and the
// examiner voice. The lesson files, recorded lessons, sign-in, places, feedback and cancel stay open.
const B1_PAUSE_POST = ["/v1/mock/start", "/v1/examiner/turn", "/v1/examiner/report", "/v1/lesson/check", "/v1/lesson/help", "/v1/mock/tts", "/v1/mock/simli-session"];
async function testPerson(env, user) {
  if (user._person !== undefined) return user._person;
  const L = ledger(env);
  return (user._person = !!((env.JPAY && (await env.JPAY.get("tester:" + user.uid))) || (await L.isReviewer({ uid: user.uid, email: user.email, verified: !!user.verified })) || (await L.access({ uid: user.uid, paid_only: true })).courses["*"]));
}
async function saveFeedback(env, req, user, b) {
  const course = String(b.course || "b1").toLowerCase(), kind = String(b.kind || "");
  if (!COURSE_RE.test(course)) throw err(400, "bad_course", "Which course?");
  if (!["exam", "l2", "mock"].includes(kind)) throw err(400, "bad_kind", "Which feedback?");
  // Only people on the course (a place, a paid or granted account, a test account), so random accounts can't fill it.
  // Lesson 2 feedback is open to every signed-in member (lessons 1 and 2 are free).
  if (kind !== "l2" && (await learnerTier(env, user.uid, course)) === "free" && !(await isTestAccount(env, user))) throw err(403, "not_on_course", "Thanks! This is for learners on the course.");
  const result = b.result == null ? null : ["passed", "not_yet", "not_taken"].includes(b.result) ? b.result : null;
  const rating = b.rating == null ? null : Number.isInteger(+b.rating) && +b.rating >= 1 && +b.rating <= 5 ? +b.rating : null;
  const text = b.text == null ? null : String(b.text).replace(/\s+/g, " ").trim().slice(0, 600) || null;
  const consent = b.consent_quote === true, ctext = consent ? String(b.consent_text || "").trim().slice(0, 400) : "";
  if (consent && !ctext) throw err(400, "consent_text_needed", "consent_text: the exact sentence shown.");
  if (!result && !rating && !text) throw err(400, "empty", "Nothing to save.");
  const L = ledger(env);
  if (!(await L.rateTake({ key: "fb|" + user.uid, limit: 1, window_ms: 60000 })).ok) throw err(429, "too_fast", b.lang === "zh" ? "請等一分鐘再試。" : "Please wait a minute and try again.");
  // Test, reviewer and owner accounts are marked at saving time and never copied to HubSpot (Jamie 31 Dec 21:06).
  return L.feedbackSet({ uid: user.uid, email: user.email && user.verified ? user.email : null, test: await testPerson(env, user), course, kind, result, rating, text, consent_quote: consent, consent_text: ctext, lang: b.lang === "zh" ? "zh" : "en", ip: req.headers.get("cf-connecting-ip") || "" });
}

async function mockMeasured(env, user, mk, paid, kind = "full") {
  if (!mk) return;
  try {
    const L = ledger(env), m = new Date().toISOString().slice(0, 7);
    const usd = (await L.peek({ key: "mc:" + mk })).n, chars = (await L.peek({ key: "mv:" + mk })).n;
    await L.take({ key: `mstat:n:${m}`, limit: 1e12, ttl_s: 400 * 86400 });
    if (usd) await L.take({ key: `mstat:usd:${m}`, amount: usd, limit: 1e15, ttl_s: 400 * 86400 });
    if (chars) await L.take({ key: `mstat:chars:${m}`, amount: chars, limit: 1e15, ttl_s: 400 * 86400 });
    const units = (await L.peek({ key: "mu:" + mk })).n, turns = (await L.peek({ key: "mt:" + mk })).n;
    await L.log({ actor: "user:" + user.uid, type: "mock.measured", target: user.uid, data: { kind, tier: paid ? "paid" : "free", ai_usd: +(usd / 1e6).toFixed(4), voice_chars: chars, units, turns } });
  } catch (e) { console.error("mockMeasured", e.message); }
}

/* ---------------- admin > APIs: every Jaemi API in one place, with on/off and this month's use ---------------- */
async function apiHub(env, L) {
  const f = setupFlags(env), day = new Date().toISOString().slice(0, 10), month = day.slice(0, 7);
  const ai = await L.aiStats({}), media = await mediaUsage(env), guard = await guardConfig(env), offs = await offers(env), ov = await L.overview();
  const sum = (pred) => ai.by_model.filter(pred).reduce((a, r) => ({ calls: a.calls + r.calls, errors: a.errors + r.errors, cost_micros: a.cost_micros + r.cost_micros }), { calls: 0, errors: 0, cost_micros: 0 });
  const peek = async (k) => (await L.peek({ key: k })).n;
  const g = (id, name, on, what, endpoints, use, needs) => ({ id, name, on, what, endpoints, use, needs: on ? [] : needs });
  return { version: VERSION, base: "https://api.jaemispace.com/v1", month, apis: [
    g("pay", "Payments (Stripe)", f.stripe && f.webhook, "Checkout, refunds, subscriptions, promo codes for every Jaemi site.", ["GET /catalog", "POST /checkout", "POST /confirm", "GET /purchases", "POST /refund", "POST /portal", "POST /webhook"],
      ov.last30.map((c) => ["Last 30 days (" + c.currency.toUpperCase() + ")", c.orders + " orders, " + (c.collected / 100).toFixed(2) + " collected"]).concat([["Paying learners", ov.paying]]), ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET"]),
    g("enrol", "Enrol (one sheet: sign-up + sign-in + enrol/pay)", Object.keys(offs).length > 0, "Free beta courses open with no card and no Stripe; paid courses go to Checkout.", ["GET /offer/<course>", "POST /enrol", "GET /me"],
      [["Courses offered", Object.keys(offs).join(", ") || "none yet"], ["Beta learners", (await L.enrolments({})).enrolments.reduce((a, r) => a + r.active, 0)]], ["a course offer in Products > Course offers"]),
    g("content", "Paid lessons", f.storage, "Lesson files only paying or beta learners can open.", ["GET /content/<course>/<file>"], [], ["KV storage"]),
    g("mock", "Mock exam (start, status, abuse guard)", f.ledger, "Counts mocks, robot check, per-IP caps, blocks.", ["GET /mock/status", "POST /mock/start"],
      [["Robot check", env.TURNSTILE_SECRET_KEY && guard.turnstile ? "on" : "off"], ["Free / paid mocks a month", guard.mocks.free.month + " / " + guard.mocks.paid.month]], ["TURNSTILE_SECRET_KEY (robot check)"]),
    g("examiner", "AI examiner", f.anthropic || f.workers_ai, "Live examiner turns and the final report, any of 13 AI providers with fallback.", ["POST /examiner/turn", "POST /examiner/report"],
      [["AI calls this month", sum((r) => r.tier !== "mock").calls], ["Errors", sum((r) => r.tier !== "mock").errors], ["Cost this month", "$" + (sum((r) => r.tier !== "mock").cost_micros / 1e6).toFixed(2)], ["Simple examiner days", await peek("simple:" + day) ? "today: yes" : "today: no"],
       ["Measured per finished mock (this month)", await (async () => { const n = await peek("mstat:n:" + month); return n ? "$" + ((await peek("mstat:usd:" + month)) / 1e6 / n).toFixed(3) + " AI, " + Math.round((await peek("mstat:chars:" + month)) / n).toLocaleString("en-GB") + " voice characters (" + n + " mocks)" : "no finished mocks yet"; })()]], ["ANTHROPIC_API_KEY or Cloudflare AI"]),
    g("voice", "Examiner voice (Azure Speech)", !!env.AZURE_SPEECH_KEY, "British examiner voices (Ryan and Sonia), cached; never the device voice.", ["POST /mock/tts"],
      [["Characters this month", media.tts.used.toLocaleString("en-GB") + " / " + media.tts.cap.toLocaleString("en-GB") + " (" + media.tts.pct + "%)"]], ["AZURE_SPEECH_KEY"]),
    g("video", "Examiner video (Simli)", f.simli && (await L.getSetting({ k: "simli_enabled" })) === true, "Lip-synced examiner face. Off until payments start.", ["POST /mock/simli-session"],
      [["Sessions this month", media.simli.used + " / " + media.simli.cap]], ["SIMLI_API_KEY, SIMLI_FACE_M, SIMLI_FACE_F", "switch on in Setup"]),
    g("reports", "Reports and alerts", f.report_webhook || f.report_email, "Daily/weekly/monthly reports, Stripe check, usage and abuse alerts.", ["admin: /reports, /reports/run, /audit"],
      [["Send warnings to", media.alert_email_to || "not set"]], ["REPORT_WEBHOOK_URL or the REPORT_EMAIL binding"]),
    g("admin", "Admin API", f.admin_key_long_enough, "Everything on this page, with roles and a tamper-proof audit log.", ["/admin/* (owner key or staff keys)"], [["Staff keys", (await L.staffList({})).staff.filter((s) => !s.revoked).length]], ["ADMIN_KEY"]),
  ] };
}

// Does the Stripe test key really work, and is it a sandbox key? One read-only call, remembered for 10 minutes.
// What /v1 may say about the HubSpot copy: permission check results and counts only (no names, emails or errors).
async function hubspotPublic(env) {
  if (!String(env.HUBSPOT_TOKEN || "").trim() || !env.LEDGER) return {};
  try { const L = ledger(env); return { hubspot_check: await L.hsMetaGet(), hubspot_copy: await L.hsCounts() }; } catch { return {}; }
}
async function testKeyCheck(env) {
  if (!env.STRIPE_TEST_SECRET_KEY || !env.JPAY) return {};
  const ck = "cache:testkey", hit = await env.JPAY.get(ck, "json");
  if (hit) return hit;
  let out;
  try { const b = await stripe(testEnv(env), "GET", "/balance"); out = { stripe_test_key_works: b.livemode === false }; }
  catch (e) { out = { stripe_test_key_works: false, stripe_test_key_error: e.code || "error" }; }
  await env.JPAY.put(ck, JSON.stringify(out), { expirationTtl: 600 });
  return out;
}

function setupFlags(env) {
  const sk = String(env.STRIPE_SECRET_KEY || "").trim();
  return { stripe: /^(sk|rk)_(test|live)_/.test(sk), stripe_key_kind: sk ? sk.split("_")[0] : null, stripe_test_mode: sk.startsWith("sk_test_") || sk.startsWith("rk_test_"), webhook: !!env.STRIPE_WEBHOOK_SECRET, admin_key: !!String(env.ADMIN_KEY || "").trim(),
    b1_paused: env.B1_PAUSE === "1", admin_key_long_enough: String(env.ADMIN_KEY || "").trim().length >= 24, anthropic: !!env.ANTHROPIC_API_KEY, groq: !!String(env.GROQ_API_KEY || "").trim(), hubspot: !!String(env.HUBSPOT_TOKEN || "").trim(), workers_ai: !!env.AI, storage: !!env.JPAY, ledger: !!env.LEDGER,
    stripe_test_key: /^(sk|rk)_test_/.test(String(env.STRIPE_TEST_SECRET_KEY || "").trim()), stripe_test_webhook: !!env.STRIPE_TEST_WEBHOOK_SECRET, uat_courses: Object.keys(uatOffers(env)), report_webhook: !!env.REPORT_WEBHOOK_URL, thank_you_email: !!(env.RESEND_API_KEY && env.MAIL_FROM), thank_you_email_verified: !!String(env.MAIL_VERIFIED || "").trim(), live_sales_need_email: env.SALES_NEED_EMAIL === "true", report_email: !!env.REPORT_EMAIL, azure_tts: !!env.AZURE_SPEECH_KEY, simli: !!(env.SIMLI_API_KEY && env.SIMLI_FACE_M && env.SIMLI_FACE_F) };
}

/* ---------------- old KV records -> ledger (runs once, automatically) ---------------- */

const migrated = new WeakSet();
async function migrateLegacy(env, actor = "system") {
  if (migrated.has(env) || !env.JPAY || !env.LEDGER) return null;
  if (await env.JPAY.get("migrated:ledger-v1")) { migrated.add(env); return null; }
  const grab = async (prefix) => { const out = []; let cursor; do { const l = await env.JPAY.list({ prefix, cursor }); out.push(...l.keys.map((k) => k.name)); cursor = l.list_complete === false ? l.cursor : null; } while (cursor); return out; };
  const sales = (await Promise.all((await grab("sess:")).map((k) => env.JPAY.get(k, "json")))).filter(Boolean);
  const ents = [];
  for (const k of await grab("ent:")) { const v = await env.JPAY.get(k, "json"); if (v) ents.push({ uid: k.slice(4), courses: v.courses }); }
  for (const k of await grab("pending:")) { const v = await env.JPAY.get(k, "json"); if (v) ents.push({ email: k.slice(8), courses: v.courses }); }
  const r = await ledger(env).importLegacy({ sales, ents, actor });
  await env.JPAY.put("migrated:ledger-v1", JSON.stringify({ at: new Date().toISOString(), ...r }));
  migrated.add(env);
  return r;
}

/* ---------------- people and access ---------------- */

// Reviewers (the reviewer tick, or the hashed address in REVIEWER_EMAIL_SHA256) can open these courses' paid
// lessons without a grant. Not B1: Jamie tests buying B1, so B1 stays a normal grant that /uat/fresh can remove.
const reviewerCourses = (env) => String(env.REVIEWER_COURSES || "").split(",").map((x) => x.trim()).filter((x) => COURSE_RE.test(x));
// A complete mock: the learner didn't quit (early), the page didn't mark it incomplete, at least 6 answers with at least
// 2 in the Conversation phase, and at least MOCK_MIN_SECS long (default 540 = 9 minutes; 0 = off).
// mockComplete checks what the page sent; mockCompleteServer adds what only the server knows: the time since
// POST /v1/mock/start and the number of examiner turns it answered for this mock pass. Anything else = practice only.
const MIN_SECS = (env) => (env.MOCK_MIN_SECS === undefined ? 540 : +env.MOCK_MIN_SECS || 0);
export function mockComplete(env, b) {
  if (b.early || b.complete === false) return false;
  // A mock where any examiner question had no sound, or taken as reading practice, wasn't a real spoken mock: it
  // doesn't end the money-back promise (B1 thread + Jamie, 23 Dec).
  if (b.reading === true || +b.silent_lines >= 1) return false;
  const ans = (Array.isArray(b.history) ? b.history : []).filter((h) => h && h.r !== "e" && String(h.t || "").replace(/\s+/g, " ").trim().length >= 2);
  if (ans.length < 6 || ans.filter((h) => h.p === 2).length < 2) return false;
  const min = MIN_SECS(env);
  return !(min > 0 && !(+b.secs >= min));
}
// What the server saw in a mock, per mock pass: every examiner turn (mt), and which Topic Form points (mpt:<i>) and
// Conversation subjects (msj:<i>) got a real answer (3 or more words). The page says which point a Topic turn is
// about (b.point, 0-4); the subject must be one of the two chosen for this mock.
// A real answer is judged by meaning, not length (Jamie 23 Dec): "By bus" and "No, I haven't" count; a request to
// repeat, or something off the point, does not. The examiner AI already judges each answer (relevance); when it
// couldn't (simple examiner), any answer that isn't a request to repeat counts.
const CLARIFY = /^\s*(sorry|pardon|excuse me|(can|could) you (please )?(repeat|say (it|that) again)|repeat( please| again)?|what( do you mean| does .{1,30} mean)?|i don'?t understand|again please)\b[^a-z]*$/i;
const realAnswer = (t, out) => {
  const said = String(t || "").trim();
  if (!(said.match(/[\p{L}\p{N}]+/gu) || []).length || CLARIFY.test(said)) return false;
  const rel = out && out.relevance;
  return rel ? (rel === "on_topic" || rel === "partly") && !out.injected : true;
};
async function coverTurn(env, b, out) {
  const L = ledger(env), mk = b._mk, o = { limit: 1, ttl_s: 86400 };
  await L.take({ key: "mt:" + mk, limit: 1e9, ttl_s: 86400 });
  if (!realAnswer(b.said, out)) return;
  if (b.phase === 2) { const i = (Array.isArray(b.subjects) ? b.subjects.slice(0, 2) : []).indexOf(b.subject); if (i >= 0) await L.take({ key: `msj:${mk}:${i}`, ...o }); }
  else { const i = +b.point, n = Array.isArray(b.points) ? b.points.length : 0; if (Number.isInteger(i) && i >= 0 && i < Math.min(n, 5)) await L.take({ key: `mpt:${mk}:${i}`, ...o }); }
}
const MIN_POINTS = (env) => { const n = parseInt(env.MOCK_MIN_POINTS ?? "4", 10); return Number.isFinite(n) && n >= 0 ? Math.min(n, 5) : 4; };
async function mockCompleteServer(env, b) {
  if (!mockComplete(env, b)) return false;
  if (!b._mk) return false; // no mock pass: the server can't vouch for it
  const L = ledger(env), start = (await L.peek({ key: "mst:" + b._mk })).n, turns = (await L.peek({ key: "mt:" + b._mk })).n;
  const min = MIN_SECS(env);
  if (min > 0 && !(start && Date.now() / 1000 - start >= min)) return false;
  if (turns < 6) return false;
  if ((await L.peek({ key: "mvx:" + b._mk })).n > 0) return false; // the server saw the voice fail in this mock
  const pk = async (k) => (await L.peek({ key: k })).n > 0;
  let pts = 0; for (let i = 0; i < 5; i++) if (await pk(`mpt:${b._mk}:${i}`)) pts++;
  return pts >= MIN_POINTS(env) && (await pk(`msj:${b._mk}:0`)) && (await pk(`msj:${b._mk}:1`));
}
async function me(env, user) {
  await migrateLegacy(env);
  const a = await ledger(env).seen({ uid: user.uid, email: user.email, verified: user.verified });
  if (user.verified && user.email && env.REVIEWER_EMAIL_SHA256) {
    const h = sha256hex("jaemi-reviewer|" + String(user.email).toLowerCase().trim());
    if (String(env.REVIEWER_EMAIL_SHA256).split(",").map((x) => x.trim()).includes(h)) await ledger(env).seedReviewer({ uid: user.uid, email: user.email, hash: h.slice(0, 16) });
  }
  const reviewer = await ledger(env).isReviewer({ uid: user.uid, email: user.email, verified: !!user.verified });
  if (reviewer) for (const c of reviewerCourses(env)) if (!a.courses[c] && !a.all) a.courses[c] = { source: "reviewer", expires: null };
  // Testers who joined by the private link and have B1 may type answers in the mock on the test page (Jamie can't
  // reach the reviewer sign-in). Ends with the link (UAT_INVITE_UNTIL). Opens no content, changes no cap.
  const flags = reviewer ? ["reviewer"] : [], until = String(env.UAT_INVITE_UNTIL || "");
  if (!reviewer && (a.all || a.courses.b1) && /^\d{4}-\d{2}-\d{2}$/.test(until) && Date.now() <= Date.parse(until + "T23:59:59Z") && env.JPAY && (await env.JPAY.get("tester:" + user.uid))) flags.push("typed_answers");
  return { uid: user.uid, email: user.email || null, verified: !!user.verified, reviewer, flags, waiting_for_email_confirm: a.waiting || [], courses: Object.fromEntries(Object.keys(a.courses).map((k) => [k, true])), all: a.all,
    access: a.courses, beta: Object.fromEntries(Object.entries(a.courses).filter(([, v]) => String(v.source).startsWith("beta:")).map(([k, v]) => [k, v.expires])) };
}

async function content(env, user, course, file) {
  if (!COURSE_RE.test(course) || !FILE_RE.test(file) || file.includes("..")) throw err(400, "bad_path", "Bad file name.");
  if (!(await ledger(env).has({ uid: user.uid, course })) && !(reviewerCourses(env).includes(course) && (await ledger(env).isReviewer({ uid: user.uid, email: user.email, verified: !!user.verified })))) return json({ error: "not_purchased", course, message: "This lesson is part of the paid course." }, 402);
  const v = await env.JPAY.getWithMetadata("c:" + course + "/" + file, "arrayBuffer");
  if (!v.value) throw err(404, "not_found", "No such lesson file.");
  return new Response(v.value, { headers: { "content-type": (v.metadata && v.metadata.type) || typeFor(file), "cache-control": "private, no-store" } });
}

/* ---------------- Stripe: catalogue, checkout, confirmation ---------------- */

const productRow = (p) => ({
  product: p.lookup_key, name: p.product.name, description: p.product.description || "",
  courses: splitCourses(p.product.metadata.jaemi_courses), site: p.product.metadata.jaemi_site || "education",
  amount: p.unit_amount, currency: p.currency, price: fmtMoney(p.unit_amount, p.currency),
  recurring: p.recurring ? { interval: p.recurring.interval, count: p.recurring.interval_count || 1 } : null,
});

async function catalog(env, fresh, site) {
  let out = !fresh && (await env.JPAY.get("cache:catalog", "json"));
  if (!out) {
    const r = await stripe(env, "GET", "/prices?active=true&limit=100&expand[]=data.product");
    const items = r.data.filter((p) => p.lookup_key && p.product && p.product.active && p.product.metadata && p.product.metadata.jaemi_courses).map(productRow);
    out = { products: items, at: new Date().toISOString() };
    await env.JPAY.put("cache:catalog", JSON.stringify(out), { expirationTtl: 600 });
  }
  return site && SITE_RE.test(site) ? { ...out, products: out.products.filter((x) => x.site === site) } : out;
}

// The price behind a lookup key. Kept in KV for 5 minutes so "Pay and start" skips one Stripe round trip;
// admin product changes clear it, and checkout asks Stripe afresh if the kept price was refused.
async function priceFor(env, lookupKey, fresh) {
  if (!/^[a-z0-9_]{2,60}$/.test(lookupKey || "")) throw err(400, "bad_product", "Unknown product.");
  const ck = "cache:price:" + (env.__stripeTest ? "test:" : "") + lookupKey;
  if (!fresh) { const hit = await env.JPAY.get(ck, "json"); if (hit) return { ...hit, _cached: true }; }
  const r = await stripe(env, "GET", "/prices?active=true&expand[]=data.product&lookup_keys[]=" + encodeURIComponent(lookupKey));
  const p = r.data[0];
  if (!p || !p.product || !p.product.active || !p.product.metadata.jaemi_courses) { await env.JPAY.delete(ck); throw err(404, "bad_product", "Unknown product."); }
  const keep = { id: p.id, recurring: p.recurring || null, unit_amount: p.unit_amount, currency: p.currency, product: { id: p.product.id, active: p.product.active, metadata: p.product.metadata } };
  await env.JPAY.put(ck, JSON.stringify(keep), { expirationTtl: 300 });
  return keep;
}
const forgetPrices = async (env) => { const l = await env.JPAY.list({ prefix: "cache:price:" }); await Promise.all(l.keys.map((k) => env.JPAY.delete(k.name))); };

async function checkout(env, user, b) {
  // Three independent look-ups at once (price, offers, what the learner already has) to keep "Pay and start" quick.
  if (b._uat && !env.__stripeTest) throw err(500, "uat_not_test", "Test purchases must use Stripe test mode.");
  let [price, offs, acc] = await Promise.all([b._uat ? uatPrice(env, b._course, b.product, b._uat) : priceFor(env, b.product), offers(env), ledger(env).access({ uid: user.uid, paid_only: true })]); // a free-beta learner can still buy
  const courses = splitCourses(price.product.metadata.jaemi_courses);
  const site = price.product.metadata.jaemi_site || "education";
  if (!b._uat) for (const c of courses) { const o = offs[c]; if (o && offerFor(o, user).mode === "closed") throw err(403, "closed", "This course can't be bought right now."); }
  if (courses.every((c) => acc.all || acc.courses[c])) return { already: true, courses };
  const ret = safeReturn(env, b.return);
  const sep = ret.includes("?") ? "&" : "?";
  const sub = !!price.recurring;
  const f = {
    mode: sub ? "subscription" : "payment",
    "line_items[0][price]": price.id, "line_items[0][quantity]": "1",
    client_reference_id: user.uid,
    "metadata[uid]": user.uid, "metadata[product]": b.product, "metadata[courses]": courses.join(","), "metadata[site]": site,
    success_url: ret + sep + "paid={CHECKOUT_SESSION_ID}",
    cancel_url: ret,
    locale: b.lang === "zh" ? "zh-HK" : "en-GB",
    "adaptive_pricing[enabled]": "false", // always pounds: UK prices, no surprise currency or conversion fee (Jamie, 23 Dec)
  };
  if (sub) { f["subscription_data[metadata][uid]"] = user.uid; f["subscription_data[metadata][courses]"] = courses.join(","); f["subscription_data[metadata][product]"] = b.product; f["subscription_data[metadata][site]"] = site; }
  else f.customer_creation = "always";
  if (user.email) f.customer_email = user.email;
  // UK Consumer Contracts Regulations 2013: by default (cancel mode) the buyer keeps the 14-day right to cancel and
  // is told so before paying and in the confirmation. With usage limits set, the older start-now wording is used.
  const days = refundDays(env), c = consentText(env, b.lang, days);
  if (!sub && !env.TERMS_URL) throw err(503, "terms_needed", "Sales are paused until the course terms are published.");
  // Real sales wait until the confirmation email has been set up and seen arriving (Jamie 23 Dec): MAIL_VERIFIED
  // is set to the date of that check. Test-mode (sandbox) checkouts and free enrolments are not affected.
  if (!sub && !env.__stripeTest && env.SALES_NEED_EMAIL === "true" && !(env.RESEND_API_KEY && env.MAIL_FROM && String(env.MAIL_VERIFIED || "").trim()))
    throw err(503, "email_needed", b.lang === "zh" ? "暫時未開始發售。" : "Sales haven't started yet.");
  // Real sales also wait until the company is registered and its details are in (admin Setup > Seller): the law asks
  // for the seller's name, number and registered office on the terms and receipts.
  if (!sub && !env.__stripeTest && env.SALES_NEED_SELLER === "true" && !(await seller(env)).ready)
    throw err(503, "seller_needed", b.lang === "zh" ? "暫時未開始發售。" : "Sales haven't started yet.");
  if (env.TERMS_URL && b.consent !== undefined) {
    // Ticked on our own enrol sheet just before this (the sheet shows the same words); Stripe repeats them by the Pay button.
    // c3: no tick box (Jaemi 23 Dec). Pressing "Pay and start now" with the line shown right under it is the request.
    if (!CONSENT_OK.includes(b.consent)) throw err(400, "consent_needed", b.lang === "zh" ? "請重新載入頁面再試。" : "Please refresh the page and try again.");
    f["custom_text[submit][message]"] = c.line.replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1: $2").slice(0, 1200);
    f["metadata[refund]"] = policyOf(env);
    f["metadata[consent]"] = b.consent + (cancelMode(env) ? "-cancel" + days : days ? "-promise" + days : "-noncancel") + (b.consent === CONSENT_VERSION ? "-line" : "-sheet");
  } else if (env.TERMS_URL) {
    f["consent_collection[terms_of_service]"] = "required";
    f["custom_text[terms_of_service_acceptance][message]"] = c.tick;
    f["metadata[refund]"] = policyOf(env);
    f["metadata[consent]"] = CONSENT_VERSION + (cancelMode(env) ? "-cancel" + days : days ? "-promise" + days : "-noncancel");
  }
  // A gift or promo code typed on our sheet, else the running offer (applied by itself). Stripe takes one or the other.
  // The code shown in the cart on our sheet (the offer's code unless the buyer removed it or typed another), else
  // the running offer by itself. b.code "" = removed: full price. Stripe takes one discount; its page shows the same lines.
  // Test lane: Stripe's own page shows its product name, so keep the sandbox product on the current course name.
  const lab = courses.length === 1 && COURSE_LABEL[courses[0]], pp = price.product;
  if (env.__stripeTest && lab && pp && typeof pp === "object" && pp.id && pp.name !== lab.en) await stripe(env, "POST", "/products/" + pp.id, { name: lab.en }).catch(() => {});
  const sale = !sub && courses.length === 1 ? saleFor(env, courses[0]) : null;
  const sc = sale && price.unit_amount > sale.amount_off ? saleCode(sale) : null;
  const want = b.code === undefined ? (sub || courses.length !== 1 ? null : await cartDefault(env, courses[0], (offs[courses[0]] || {}).cart_code, sc, price.unit_amount, price.currency)) : String(b.code || "").trim().toUpperCase();
  if (!sub && want && sc && want === sc) {
    const cp = await saleCoupon(env, courses[0], sale, price.currency), pid = await salePromo(env, courses[0], sale, cp);
    if (pid) f["discounts[0][promotion_code]"] = pid; else f["discounts[0][coupon]"] = cp;
  } else if (!sub && want) {
    const r = await promoLookup(env, want, courses, price.unit_amount, price.currency, site);
    if (!r.ok) throw err(400, "bad_code", b.lang === "zh" ? r.message_zh : r.message);
    f["discounts[0][promotion_code]"] = r.pc.id;
  } else if (!sub && sale && !sc && price.unit_amount > sale.amount_off) f["discounts[0][coupon]"] = await saleCoupon(env, courses[0], sale, price.currency);
  if (env.__stripeTest) f["metadata[test]"] = "true";
  // For the thank-you email: what was bought, the code shown in the cart, and where to start.
  f["metadata[name]"] = String(b._name || (price.product && price.product.name) || b.product).slice(0, 200);
  if (want && (f["discounts[0][promotion_code]"] || f["discounts[0][coupon]"])) f["metadata[code]"] = want;
  f["metadata[open_url]"] = (ret.split("?")[0].split("#")[0] + (b._start && /^#[\w-]{1,40}$/.test(b._start) ? b._start : "")).slice(0, 400);
  f["metadata[lang]"] = b.lang === "zh" ? "zh" : "en";
  // What the buyer bought under, kept with the order (Jamie 23 Dec): the terms version and the seller as shown now, so
  // a later email retry or a changed setting never rewrites them.
  { const tv = String(env.TERMS_VERSION || "").trim(), sel = await seller(env, !!env.__stripeTest), ln = b.lang === "zh" ? sel.line_zh : sel.line;
    if (tv) f["metadata[terms_version]"] = tv.slice(0, 100); if (ln) f["metadata[seller]"] = ln.slice(0, 480); }
  // Stripe's invoice email repeats the start-now confirmation. Once our own thank-you email is on (it carries the
  // same words), the invoice is left off so the buyer gets one email, not two or three (CONSENT_INVOICE "true" keeps it).
  if (!sub && env.CONSENT_INVOICE !== "false" && (!env.RESEND_API_KEY || env.CONSENT_INVOICE === "true")) {
    f["invoice_creation[enabled]"] = "true";
    f["invoice_creation[invoice_data][description]"] = c.confirm.slice(0, 1500);
    f["invoice_creation[invoice_data][footer]"] = c.footer.slice(0, 5000);
    f["invoice_creation[invoice_data][metadata][consent]"] = CONSENT_VERSION;
  }
  // One open payment page per buyer and product: a double click, a second tab or Back + Pay again reuses it, and a
  // page that was paid meanwhile opens the course instead. A changed code closes the old page first, so it can't
  // be paid as well.
  const sig = [price.id, f["discounts[0][promotion_code]"] || f["discounts[0][coupon]"] || "-", env.__stripeTest ? "t" : "l", f["metadata[consent]"] || "-", f["metadata[refund]"] || "-", f["metadata[terms_version]"] || "-", b.lang === "zh" ? "zh" : "en"].join("|"), okey = "co:" + user.uid + ":" + b.product;
  // One payable Stripe page per buyer and course, never two. A short lock stops two taps or tabs racing; the old page
  // must be confirmed closed (or paid) before a new one is made, else we stop and ask the buyer to try again.
  const L = ledger(env), lock = "colock:" + user.uid + ":" + b.product;
  if (!(await L.take({ key: lock, limit: 1, ttl_s: 20 })).ok) throw err(409, "checkout_busy", b.lang === "zh" ? "正在打開付款頁，請等幾秒再試。" : "Your payment page is already opening. Please wait a few seconds and try again.");
  try {
  const prev = env.JPAY ? parseJSON(await env.JPAY.get(okey), null) : null;
  if (prev && prev.id) {
    const busy = () => err(503, "checkout_check_failed", b.lang === "zh" ? "暫時未能確認你之前嘅付款頁，請等一陣再試。你冇被收費。" : "We couldn't check your earlier payment page just now. Please try again in a moment. You haven't been charged.");
    let ps = await stripe(env, "GET", "/checkout/sessions/" + prev.id).catch((e) => (e.status === 404 ? { status: "expired" } : null));
    if (!ps) throw busy();
    // A paid old page means "you already have it" only while its order still gives access. Once that order is
    // fully refunded, it is history: forget it and make a fresh page (Jamie, 23 Dec: buy again after refund).
    // Paid, not refunded, but the course was taken off the account (by us): don't sell it twice and don't say
    // "you have it". Ask them to get in touch; every record stays.
    const removed = (x) => err(409, "access_removed", b.lang === "zh"
      ? `呢個課程已經喺你嘅帳戶移除咗，但係訂單仍然有效。請聯絡我們，報上訂單編號 ${x.id.slice(-10)}，我哋會幫你處理。你冇被再收費。`
      : `This course was removed from your account, but your order is still in place. Please contact us and quote order ref ${x.id.slice(-10)}, and we'll sort it out. You haven't been charged again.`);
    const live = async (x) => { const o = (await L.order({ id: x.id })).order; return !o || o.status !== "refunded"; };
    if (paidStatus(ps)) {
      if (await live(ps)) {
        await applySession(env, ps, "user:" + user.uid);
        const acc2 = await L.access({ uid: user.uid, email: user.email });
        if (!courses.every((c) => acc2.all || acc2.courses[c])) throw removed(ps);
        return { already: true, courses };
      }
      ps = { status: "ended" };
    }
    if (ps.status === "open") {
      if (prev.sig === sig && ps.url) return { url: ps.url, id: ps.id, reused: true };
      const ex = await stripe(env, "POST", "/checkout/sessions/" + ps.id + "/expire", {}).catch(() => null);
      if (!ex || ex.status !== "expired") { // read it again: it may have been paid, or closed after all
        ps = await stripe(env, "GET", "/checkout/sessions/" + ps.id).catch(() => null);
        if (ps && paidStatus(ps) && (await live(ps))) { await applySession(env, ps, "user:" + user.uid); const a3 = await L.access({ uid: user.uid, email: user.email }); if (!courses.every((c) => a3.all || a3.courses[c])) throw removed(ps); return { already: true, courses }; }
        if (!ps || (ps.status !== "expired" && !paidStatus(ps))) throw busy();
      }
    }
  }
  // One key per attempt (a counter in the ledger), never a time window: a repeat of an old key could bring back an
  // old, finished Stripe page (Jamie 23 Dec). The lock above already stops double taps.
  // One language from the basket to the receipt (Jaemi 24 Dec). Stripe translates its own page by `locale`, but it shows
  // the product's saved name, which has one language. A buyer in another supported language gets the course name in
  // that language on the same price, unless the discount only fits certain products (it then needs the saved product).
  if (!sub && b.lang === "zh" && lab && lab.zh && (await discountFitsAny(env, f))) localLine(f, price, lab.zh, courses, b.product);
  const gen = (await L.take({ key: "cogen:" + user.uid + ":" + b.product, limit: 1e12, ttl_s: 400 * 86400 })).n;
  const idem = "co_" + user.uid + "_" + b.product + "_" + gen + (env.__stripeTest ? "_t" : "");
  let s;
  try { s = await stripe(env, "POST", "/checkout/sessions", f, { idem }); }
  catch (e) {
    if (!price._cached || !(e.status >= 400 && e.status < 500)) throw e;
    // The kept price was changed in Stripe meanwhile: ask Stripe afresh and try once more.
    price = await priceFor(env, b.product, true);
    if (f["line_items[0][price_data][currency]"]) { f["line_items[0][price_data][currency]"] = price.currency; f["line_items[0][price_data][unit_amount]"] = String(price.unit_amount); }
    else f["line_items[0][price]"] = price.id;
    s = await stripe(env, "POST", "/checkout/sessions", f, { idem: idem + "_r" });
  }
  if (env.JPAY) await env.JPAY.put(okey, JSON.stringify({ id: s.id, sig }), { expirationTtl: 86400 });
  return { url: s.url, id: s.id };
  } finally { await L.give({ key: lock }).catch(() => {}); }
}

// Same amount and currency as the saved price, with the course name in the buyer's language.
function localLine(f, price, name, courses, product) {
  delete f["line_items[0][price]"];
  f["line_items[0][price_data][currency]"] = price.currency; f["line_items[0][price_data][unit_amount]"] = String(price.unit_amount);
  f["line_items[0][price_data][product_data][name]"] = String(name).slice(0, 250);
  const img = price.product && Array.isArray(price.product.images) && price.product.images[0]; if (img) f["line_items[0][price_data][product_data][images][0]"] = img;
  f["line_items[0][price_data][product_data][metadata][jaemi_courses]"] = courses.join(","); f["line_items[0][price_data][product_data][metadata][jaemi_product]"] = product;
}
// True when the session's discount (if any) isn't limited to certain products. Any doubt: false (keep the saved price).
async function discountFitsAny(env, f) {
  try {
    let c;
    if (f["discounts[0][coupon]"]) c = await stripe(env, "GET", "/coupons/" + f["discounts[0][coupon]"] + "?expand[]=applies_to");
    else if (f["discounts[0][promotion_code]"]) c = (await stripe(env, "GET", "/promotion_codes/" + f["discounts[0][promotion_code]"] + "?expand[]=coupon.applies_to")).coupon;
    else return true;
    if (!c || typeof c !== "object") return false;
    const a = c.applies_to; return !(a && Array.isArray(a.products) && a.products.length) && !Object.keys(c).some((k) => k.startsWith("applies_to["));
  } catch (e) { return false; }
}

// UAT only: a tester (test group) can make their own account "new" for a course, so a test purchase shows the
// course opening. Removes their own access to that course (gifts, reviewer grants, test orders). Refused if they
// ever paid real money for it, and for anyone outside the test group. Logged in the audit log.
async function uatFresh(env, user, b) {
  const course = String(b.course || "").toLowerCase();
  if (!uatOffers(env)[course] || !env.STRIPE_TEST_SECRET_KEY) throw err(404, "no_uat", "There is no test purchase for this course.");
  if (!(await inTestGroup(env, user, null))) throw err(403, "not_tester", "Only testers can do this.");
  const L = ledger(env);
  if (await L.liveOrderFor({ uid: user.uid, course })) throw err(409, "real_order", "This account bought the course for real, so it can't be reset.");
  const r = await L.revoke({ uid: user.uid, courses: [course], note: "UAT: tester reset their own access to test buying", actor: "user:" + user.uid });
  return { ok: true, course, removed: r.removed, message: "Done. This account no longer has " + course + ", so you can test buying it." };
}

// The offer as a Stripe coupon (one per course, amount and end date), made the first time it is needed.
async function saleCoupon(env, course, sale, currency) {
  const id = ["jaemi_sale", course.replace(/[^a-z0-9]/g, ""), sale.amount_off, sale.until.replace(/-/g, "")].join("_");
  try { const c = await stripe(env, "GET", "/coupons/" + id); const nm = String(sale.label || "Offer").slice(0, 40); if (c && c.name !== nm) await stripe(env, "POST", "/coupons/" + id, { name: nm }).catch(() => {}); return id; } catch (e) { if (e.code !== "stripe_resource_missing") throw e; }
  await stripe(env, "POST", "/coupons", { id, amount_off: String(sale.amount_off), currency: currency || "gbp", duration: "once", redeem_by: String(Math.floor(sale.end / 1000)), name: String(sale.label || "Offer").slice(0, 40), "metadata[jaemi_courses]": course, "metadata[jaemi_sale]": "true" }, { idem: "sale_" + id });
  return id;
}
// The offer's code (SALE "code", e.g. XMAS25), shown in the cart and on Stripe's page.
const saleCode = (sale) => (sale && /^[A-Z0-9_-]{3,40}$/.test(String(sale.code || "").toUpperCase()) ? String(sale.code).toUpperCase() : null);
// A promotion code for the offer's coupon, so Stripe's page and the receipt show the code by name. If an active
// code of that name already exists (e.g. made by admin Launch) and covers the course, that one is used.
async function salePromo(env, course, sale, couponId) {
  const code = saleCode(sale); if (!code) return null;
  const have = (await stripe(env, "GET", "/promotion_codes?active=true&code=" + encodeURIComponent(code) + "&expand[]=data.coupon")).data || [];
  const fit = have.find((p) => { const cv = (p.metadata && p.metadata.jaemi_courses) || (p.coupon && p.coupon.metadata && p.coupon.metadata.jaemi_courses) || "*"; return cv === "*" || splitCourses(cv).includes(course); });
  if (fit) return fit.id;
  if (have.length) return null; // the name is taken by a code for something else: fall back to the plain coupon
  const p = await stripe(env, "POST", "/promotion_codes", { coupon: couponId, code, expires_at: String(Math.floor(sale.end / 1000)), "metadata[jaemi_courses]": course, "metadata[jaemi_sale]": "true" }, { idem: "salepc_" + couponId });
  return p.id;
}
// The code filled in by itself in the cart: the one admin chose for the course (offers[course].cart_code; "" = none),
// else the running SALE's code. A chosen code that has ended or been used up is simply not filled in.
async function cartDefault(env, course, cartCode, sc, amount, currency) {
  if (cartCode === undefined || cartCode === null) return sc;
  const c = String(cartCode).trim().toUpperCase();
  if (!c) return null;
  if (c === sc) return sc;
  try { return (await promoLookup(env, c, [course], amount, currency)).ok ? c : null; } catch { return null; }
}
// Look up a code a buyer typed, and say why when it can't be used. -> {ok, pc, discount} | {ok:false, error, message, message_zh}
async function promoLookup(env, code, courses, amount, currency, site = "education") {
  const no = (error, message, message_zh) => ({ ok: false, error, message, message_zh });
  if (!/^[A-Z0-9_-]{3,40}$/.test(code)) return no("bad_code", "That code doesn't look right. Check the letters and numbers.", "呢個代碼好似唔啱，請檢查下字母同數字。");
  const all = (await stripe(env, "GET", "/promotion_codes?code=" + encodeURIComponent(code) + "&expand[]=data.coupon&limit=10")).data || [];
  const now = Date.now() / 1000;
  const live = all.filter((p) => p.active && p.code === code && !(p.expires_at && p.expires_at < now) && !(p.max_redemptions && p.times_redeemed >= p.max_redemptions) && !(p.coupon && p.coupon.valid === false));
  const covers = (p) => { const cv = (p.metadata && p.metadata.jaemi_courses) || (p.coupon && p.coupon.metadata && p.coupon.metadata.jaemi_courses) || "*"; const sv = (p.metadata && p.metadata.jaemi_sites) || (p.coupon && p.coupon.metadata && p.coupon.metadata.jaemi_sites) || "*";
    return (cv === "*" || courses.every((x) => splitCourses(cv).includes(x))) && (sv === "*" || sv.split(",").map((x) => x.trim()).includes(site)); };
  const pc = live.find(covers);
  if (!pc) {
    const any = all.filter((p) => p.code === code);
    if (live.length) return no("wrong_course", "That code is for a different course.", "呢個代碼係用喺其他課程嘅。");
    if (any.some((p) => p.max_redemptions && p.times_redeemed >= p.max_redemptions)) return no("used_up", "That code has already been used.", "呢個代碼已經用過咗。");
    if (any.length) return no("ended", "That code has expired.", "呢個代碼已經過期。");
    return no("unknown", "We don't recognise that code. Check the spelling and try again.", "搵唔到呢個代碼，請檢查串法再試。");
  }
  const cp = pc.coupon || {};
  let d = cp.percent_off ? Math.round((amount * cp.percent_off) / 100) : cp.amount_off && (!cp.currency || cp.currency === currency) ? cp.amount_off : 0;
  return { ok: true, pc, discount: Math.min(amount, d) };
}
// UAT only (test mode): make sure the test account sells the course at the planned price.
async function uatPrice(env, course, key, u) {
  try { const p = await priceFor(env, key, true); if (p.unit_amount === u.amount && !p.recurring) return p; await adminProductEdit(env, key, { amount: u.amount }); }
  catch (e) { if (e.code !== "bad_product") throw e; await adminProduct(env, { lookup_key: key, name: u.name || key, courses: [course], amount: u.amount, site: "education", replace: true, idem: "uat" + u.amount }); }
  return priceFor(env, key, true);
}

// Called by the page after Stripe sends the learner back, so access never waits for the webhook.
async function confirm(env, user, b) {
  const id = String(b.session || "");
  if (!/^cs_[A-Za-z0-9_]{10,200}$/.test(id)) throw err(400, "bad_session", "Bad session id.");
  env = envForOrder(env, { id });
  const s = await stripe(env, "GET", "/checkout/sessions/" + id);
  if (user && s.client_reference_id !== user.uid) throw err(403, "not_yours", "This payment belongs to another account.");
  if (!paidStatus(s)) return { paid: false, status: s.payment_status, expired: s.status === "expired" };
  await applySession(env, s, user ? "user:" + user.uid : "return");
  // An old return link for an order that was later refunded opens nothing: the order is history only.
  const od = (await ledger(env).order({ id })).order;
  if (od && od.status === "refunded") return { paid: false, refunded: true, status: "refunded" };
  if (!user) return { paid: true, courses: Object.fromEntries(splitCourses(s.metadata && s.metadata.courses).map((c) => [c, true])), test: !!(s.metadata && s.metadata.test === "true"), total: s.amount_total, currency: s.currency };
  return { paid: true, ...(await me(env, user)) };
}

const paidStatus = (s) => s.status === "complete" && (s.payment_status === "paid" || s.payment_status === "no_payment_required");

// When the buyer paid (the contract time; Jamie 23 Dec 23:57), stored once with the order: the time of Stripe's
// completed event, else the time of the successful charge, else now. A later replay (retry, Back + Pay, admin
// re-apply) never moves it, because the ledger keeps the first record.
async function paidAt(env, s, eventAt) {
  const floor = s.created ? s.created * 1000 : 0;
  if (eventAt) return Math.max(floor, eventAt);
  const pi = typeof s.payment_intent === "string" ? s.payment_intent : s.payment_intent && s.payment_intent.id;
  if (pi) {
    const p = await stripe(envForOrder(env, s), "GET", "/payment_intents/" + pi + "?expand[]=latest_charge").catch(() => null);
    const c = p && p.latest_charge && typeof p.latest_charge === "object" ? p.latest_charge.created : null;
    if (c) return Math.max(floor, c * 1000);
  }
  return Math.max(floor, Date.now());
}
// Turns a paid Checkout Session into an order (and a subscription when it is one). Safe to call many times.
async function applySession(env, s, via = "stripe", eventAt = null) {
  const uid = s.client_reference_id || (s.metadata && s.metadata.uid);
  const courses = splitCourses(s.metadata && s.metadata.courses);
  if (!uid || !courses.length) return { created: false, ignored: true };
  const td = s.total_details || {};
  const promo = (s.discounts || []).map((d) => d.promotion_code || d.coupon).filter(Boolean)[0] || null;
  const site = (s.metadata && s.metadata.site) || "education";
  const r = await ledger(env).recordOrder({
    id: s.id, uid, courses, via, site, product: s.metadata && s.metadata.product, email: (s.customer_details && s.customer_details.email) || s.customer_email || null,
    customer: typeof s.customer === "string" ? s.customer : s.customer && s.customer.id, mode: s.mode, currency: s.currency,
    subtotal: s.amount_subtotal, discount: td.amount_discount, tax: td.amount_tax, total: s.amount_total, promo: (s.metadata && /^[A-Z0-9_-]{3,40}$/.test(s.metadata.code || "") && s.metadata.code) || (typeof promo === "string" ? promo : promo && promo.id),
    pi: typeof s.payment_intent === "string" ? s.payment_intent : s.payment_intent && s.payment_intent.id,
    sub: typeof s.subscription === "string" ? s.subscription : s.subscription && s.subscription.id, livemode: s.livemode, test: !!(s.metadata && s.metadata.test === "true"), policy: (s.metadata && s.metadata.refund) || null,
    created: new Date(await paidAt(env, s, eventAt)).toISOString(),
  });
  const sheetTick = /-(sheet|line)$/.test((s.metadata && s.metadata.consent) || "");
  if (r && r.created && ((s.consent && s.consent.terms_of_service) || sheetTick)) await ledger(env).log({ actor: via, type: "order.consent", target: s.id, data: { terms_of_service: (s.consent && s.consent.terms_of_service) || (/-line$/.test(s.metadata.consent) ? "pressed Pay with the start-now line shown under it" : "ticked on the enrol sheet"), version: (s.metadata && s.metadata.consent) || null, invoice: s.invoice || null, test: (s.metadata && s.metadata.test === "true") || undefined } });
  if (s.subscription) {
    const subId = typeof s.subscription === "string" ? s.subscription : s.subscription.id;
    const sb = await stripe(env, "GET", "/subscriptions/" + subId);
    await syncSub(env, sb, { uid, courses, site, product: s.metadata && s.metadata.product, email: (s.customer_details && s.customer_details.email) || null });
  }
  // Thank-you email: tried on every confirm/webhook until it has gone once (KV marks it), so a failed send is tried
  // again by the next call and by the daily cron. Never holds up the course: at most 3 s here, errors swallowed.
  if (s.mode === "payment") await Promise.race([thankYou(env, s, via).catch((e) => ledger(env).log({ actor: via, type: "email.failed", target: s.id, data: { error: String(e && e.message || e).slice(0, 200) } }).catch(() => {})), new Promise((ok) => setTimeout(ok, 3000))]);
  return r;
}

// The thank-you email, once per new one-off order (applySession only gets here when the order was just created).
async function thankYou(env, s, via) {
  const md = s.metadata || {}, to = (s.customer_details && s.customer_details.email) || s.customer_email;
  if (!to || !env.JPAY) return;
  // No email service yet: a real order's welcome waits in the queue (sent by the daily retry once it is set up);
  // test orders are not queued, so old sandbox orders don't email anyone later.
  if (!env.RESEND_API_KEY || !env.MAIL_FROM) { if (md.test !== "true") await env.JPAY.put("mailq:" + s.id, JSON.stringify({ id: s.id, at: Date.now() }), { expirationTtl: 7 * 86400 }); return; }
  if (await env.JPAY.get("mailed:" + s.id)) return;
  // confirm and the webhook can arrive together: only one may send (a claim in the ledger, which is atomic), and
  // Resend's Idempotency-Key makes a repeat within 24 hours a no-op even if the claim has expired.
  const L = ledger(env), claim = "mail:" + s.id;
  // Never a welcome after a refund: the order must still be live in the ledger when we send (retries included).
  const od = (await L.order({ id: s.id })).order;
  // Nor to someone who can't open the course: refunded, disputed, or the access was taken away before we sent.
  let why = null;
  if (od && od.status === "refunded") why = "refunded";
  else if (od && (od.dispute || od.status === "disputed")) why = "disputed";
  else if (od) { const acc = await L.access({ uid: od.uid }); if (!splitCourses(od.courses).every((c) => acc.all || acc.courses[c])) why = "no_access"; }
  if (why) { await env.JPAY.delete("mailq:" + s.id); await L.log({ actor: via, type: "email.skipped", target: s.id, data: { reason: why } }); return; }
  if (!(await L.take({ key: claim, limit: 1, ttl_s: 600 })).ok) return;
  // Queue the retry first, so a send that never finishes (network, timeout, the request ending) is tried again by
  // the daily cron; a send that goes through clears it.
  await env.JPAY.put("mailq:" + s.id, JSON.stringify({ id: s.id, at: Date.now() }), { expirationTtl: 7 * 86400 });
  const m = thankYouEmail({ name: md.name || md.courses || "your course", subtotal: s.amount_subtotal, discount: (s.total_details || {}).amount_discount || 0, total: s.amount_total,
    currency: s.currency, code: md.code || null, open_url: md.open_url || "https://jaemispace.com/education/", terms_url: (md.lang === "zh" && env.TERMS_URL_ZH) || env.TERMS_URL || "https://jaemispace.com/education/course-terms/",
    help: env.SUPPORT_EMAIL || null, reply: !!env.MAIL_REPLY_TO, test: md.test === "true", ...confirmExtras(env, md.lang === "zh", await seller(env, md.test === "true"), md, od && od.created ? Date.parse(od.created) : null), confirm: isCancel(rulesOf(env, md.refund)) ? null : md.lang === "zh" ? "你喺付款前要求即刻開始使用課程，並確認開始之後 14 日取消權就會完結。課程喺付款成功時開始。" : "You asked for the course to start straight away when you paid, and accepted that the 14-day right to cancel ends once it starts. It started when your payment went through.", order_id: s.id.slice(-10), date: ukDate(od && od.created ? Date.parse(od.created) : (s.created || Date.now() / 1000) * 1000, md.lang === "zh") /* UK calendar day in both languages, as the deadline (Jamie 24 Dec) */, lang: md.lang });
  const r = await sendEmail(env, to, m, "thank-you/" + s.id);
  if (!r.sent) await L.give({ key: claim }).catch(() => {}); // let a retry try again
  if (r.sent) { await env.JPAY.put("mailed:" + s.id, "1", { expirationTtl: 180 * 86400 }); await env.JPAY.delete("mailq:" + s.id); }
  await ledger(env).log({ actor: via, type: r.sent ? "email.thank_you" : "email.failed", target: s.id, data: { sent: r.sent, id: r.id || null, reason: r.reason || null } });
}
// What the buyer keeps on record after paying (Jamie 23 Dec): terms version, the money-back promise and the
// seller. Small print at the foot of the confirmation only, never in the buying path (Jaemi: don't push refunds).
// The seller as buyers see it (Jaemi 23 Dec: company name only, never a personal name). The company is set in admin
// Setup > Seller (name, number, registered office) with one switch, "registered", ticked once Companies House has
// registered it. Test lane (sandbox orders, testers' basket, terms preview): the company with blanks marked "to come".
// Live, before the switch: only "Jaemi Space", and real sales stay closed (ready = false).
async function testEmail(env) {
  if (!env.RESEND_API_KEY || !env.MAIL_FROM) throw err(409, "no_email_service", "The email service isn't set up yet (RESEND_API_KEY).");
  const L = ledger(env), to = (await L.getSetting({ k: "alert_email_to" })) || (await L.getSetting({ k: "report_email_to" })) || String(env.SUPPORT_EMAIL || "").trim();
  if (!to) throw err(409, "no_address", "Set 'Send warnings to' in admin Setup first.");
  if (env.JPAY && (await env.JPAY.get("mailtest:last"))) throw err(429, "too_soon", "A test email was sent in the last 10 minutes.");
  if (env.JPAY) await env.JPAY.put("mailtest:last", "1", { expirationTtl: 600 });
  const now = Date.now(), sel = await seller(env, true), md = { refund: policyOf(env), terms_version: env.TERMS_VERSION || "" };
  const m = thankYouEmail({ name: nameFor("b1"), subtotal: 1999, discount: 500, total: 1499, currency: "gbp", code: "XMAS25", open_url: "https://jaemispace.com/lab/b1-speak/#l3",
    terms_url: env.TERMS_URL || "https://jaemispace.com/education/course-terms/", help: env.SUPPORT_EMAIL || null, reply: !!env.MAIL_REPLY_TO, test: true,
    ...confirmExtras(env, false, sel, md, now), confirm: null, order_id: "TEST" + String(now).slice(-6), date: ukDate(now), lang: "en" });
  const r = await sendEmail(env, to, m, "setup-test/" + now);
  const masked = String(to).replace(/^(.).*(@.*)$/, "$1***$2");
  await L.log({ actor: "setup", type: r.sent ? "email.test_sent" : "email.test_failed", target: masked, data: { id: r.id || null, reason: r.reason || null, status: r.status || null } });
  return { sent: !!r.sent, id: r.id || null, to: masked, reason: r.sent ? null : r.reason || null, status: r.status || null };
}
export async function seller(env, test = false) {
  const st = (await ledger(env).getSetting({ k: "seller" })) || {};
  const company = String(st.company || env.SELLER_COMPANY || "").trim(), number = String(st.number || "").trim(), office = String(st.office || "").trim();
  const postal = String(env.TRADER_ADDRESS || "").trim(), email = String(env.SUPPORT_EMAIL || "").trim() || null;
  const ready = !!(st.registered === true && company && number && office);
  const show = !!company && (ready || test);
  const short = ready ? company : show ? company + " (proposed, not yet registered)" : "Jaemi Space";
  const short_zh = ready ? company : show ? company + "（擬成立，尚未註冊）" : "Jaemi Space";
  // Before Companies House registers it, the test lane says plainly that the company is proposed (Jamie 23 Dec 21:03):
  // never "a company registered in England and Wales" until the Registered tick is saved with number and office.
  const line = !postal ? null : ready
    ? `Sold by ${company}, a company registered in England and Wales, company number ${number}. Registered office: ${office}. Postal address: ${postal}.`
    : show ? `TEST: proposed seller ${company}, a company not yet registered (company number and registered office to come). Postal address: ${postal}.`
    : `Sold by Jaemi Space. Postal address: ${postal}.`;
  const line_zh = !postal ? null : ready
    ? `賣家：${company}，於英格蘭及威爾斯註冊的公司，公司編號：${number}。註冊辦事處：${office}。郵寄地址：${postal}。`
    : show ? `測試：擬定賣家 ${company}，公司尚未註冊（公司編號及註冊辦事處稍後補上）。郵寄地址：${postal}。`
    : `賣家：Jaemi Space。郵寄地址：${postal}。`;
  return { company: show ? company : null, number: show ? number || null : null, office: show ? office || null : null, registered: ready, preview: show && !ready,
    short, short_zh, postal: postal || null, email, line, line_zh, ready };
}
function confirmExtras(env, zh, sel, md = {}, paid = null) {
  // Orders keep the terms version and seller from the time of purchase (metadata); older orders fall back to now.
  const r = rulesOf(env, md.refund), ver = String(md.terms_version || env.TERMS_VERSION || "").trim();
  return {
    promise: isCancel(r) ? (paid ? (zh ? `你可以喺 ${ukDate(cancelUntil(paid, r.days), true)} 或之前，喺「訂單同付款」取消，全數退款。` : `You can cancel until the end of ${ukDate(cancelUntil(paid, r.days))} (UK time) for a full refund in Orders and payments.`)
      : (zh ? `買咗 ${r.days} 日內，可以喺「訂單同付款」取消，全數退款。` : `You can cancel within ${r.days} days of buying for a full refund in Orders and payments.`))
      : r.days ? (zh ? `我哋嘅 ${r.days} 日退款保證：買咗 ${r.days} 日內，如果開咗唔多過 ${r.lessons} 堂付費課堂而且未做過完整模擬考試，可以喺「訂單同付款」申請全數退款。`
      : `Our ${r.days}-day money-back promise: within ${r.days} days of buying, if you have opened no more than ${r.lessons ?? "any"} paid lessons and not taken a full mock exam, you can ask for a full refund in Orders and payments.`) : null,
    terms_version: ver ? (zh ? `課程條款版本：${ver}` : `Course terms version: ${ver}`) : null,
    seller: md.seller || (sel ? (zh ? sel.line_zh : sel.line) : null),
    closing: zh ? "如果我哋日後決定停止提供呢個課程，會喺課程關閉前最少 3 個月用電郵通知你，並提供合理退款。"
      : "If we ever decide to stop offering this course, we will email you at least 3 months before it closes and offer a fair refund.",
  };
}
// Daily cron: send any thank-you email that failed before (Stripe session read again; the KV mark stops repeats).
export async function retryMail(env) {
  if (!env.JPAY || !env.RESEND_API_KEY) return 0;
  let n = 0;
  for (const k of (await env.JPAY.list({ prefix: "mailq:" })).keys) {
    const id = k.name.slice(6);
    try { const s = await stripe(envForOrder(env, { id }), "GET", "/checkout/sessions/" + id); if (paidStatus(s)) { await thankYou(env, s, "cron"); n++; } } catch (e) { console.error("mail retry", id, e && e.message); }
  }
  return n;
}

async function syncSub(env, sb, extra = {}) {
  const md = sb.metadata || {};
  const end = sb.current_period_end || (sb.items && sb.items.data && sb.items.data[0] && sb.items.data[0].current_period_end);
  return ledger(env).sub({ id: sb.id, uid: extra.uid || md.uid, courses: extra.courses || md.courses, site: extra.site || md.site, product: extra.product || md.product, email: extra.email,
    status: sb.status, period_end: end ? new Date(end * 1000).toISOString() : null, cancel_at_end: !!sb.cancel_at_period_end, grace_days: +(env.SUB_GRACE_DAYS || 3) });
}

async function webhook(req, env) {
  const raw = await req.text(), sig = req.headers.get("stripe-signature") || "";
  let ok = await verifyStripeSig(raw, sig, String(env.STRIPE_WEBHOOK_SECRET || "").trim());
  // Sandbox (UAT) events are signed with the sandbox endpoint's own secret, STRIPE_TEST_WEBHOOK_SECRET.
  if (!ok && env.STRIPE_TEST_WEBHOOK_SECRET && (await verifyStripeSig(raw, sig, String(env.STRIPE_TEST_WEBHOOK_SECRET).trim()))) {
    const ev0 = parseJSON(raw, {}); if (ev0.livemode === false) { env = testEnv(env); ok = true; }
  }
  if (!ok) return json({ error: "bad_signature" }, 400);
  const ev = JSON.parse(raw), L = ledger(env), o = ev.data && ev.data.object;
  if (!ev.id || !ev.type) return json({ error: "bad_event" }, 400);
  if (await L.stripeSeen({ id: ev.id })) return json({ received: true, duplicate: true });
  await migrateLegacy(env);
  const t = ev.type;
  if (t === "checkout.session.completed" || t === "checkout.session.async_payment_succeeded") { if (paidStatus(o)) await applySession(env, o, "stripe", ev.created ? ev.created * 1000 : null); }
  else if (t === "checkout.session.async_payment_failed") await L.log({ actor: "stripe", type: "payment.failed", target: o.id, data: { uid: o.client_reference_id, product: o.metadata && o.metadata.product } });
  else if (t === "charge.refunded" || t === "charge.refund.updated" || t === "refund.updated") {
    const pi = o.payment_intent || (o.object === "refund" && o.payment_intent);
    if (pi) {
      const rl = await stripe(env, "GET", "/refunds?limit=100&payment_intent=" + encodeURIComponent(pi));
      await L.syncRefunds({ pi, refunds: rl.data.map((r) => ({ id: r.id, amount: r.amount, status: r.status, reason: r.reason, created: new Date(r.created * 1000).toISOString() })) });
    }
  } else if (t.startsWith("charge.dispute.")) {
    await L.dispute({ id: o.id, pi: o.payment_intent, amount: o.amount, currency: o.currency, reason: o.reason, status: o.status,
      due_by: o.evidence_details && o.evidence_details.due_by ? new Date(o.evidence_details.due_by * 1000).toISOString() : null });
  } else if (t.startsWith("customer.subscription.")) await syncSub(env, o);
  else if (t === "invoice.paid" || t === "invoice.payment_failed") {
    await L.log({ actor: "stripe", type: t, target: o.subscription || o.id, data: { amount: o.amount_paid || o.amount_due, currency: o.currency, email: o.customer_email || null, attempt: o.attempt_count || null } });
    if (o.subscription) await syncSub(env, await stripe(env, "GET", "/subscriptions/" + o.subscription));
  }
  await L.stripeDone({ id: ev.id, type: t });
  return json({ received: true });
}

export async function verifyStripeSig(raw, header, secret, now = Date.now()) {
  if (!secret || !header) return false;
  const parts = Object.fromEntries(header.split(",").map((x) => x.split("=")).filter((x) => x.length === 2));
  const t = Number(parts.t);
  if (!t || Math.abs(now / 1000 - t) > 300) return false;
  const sigs = header.split(",").filter((x) => x.startsWith("v1=")).map((x) => x.slice(3));
  const key = await crypto.subtle.importKey("raw", enc(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = hex(await crypto.subtle.sign("HMAC", key, enc(t + "." + raw)));
  return sigs.some((s) => timingSafeEq(s, mac));
}

/* ---------------- learner's purchases, refunds, subscription portal ---------------- */

// Jaemi Space's own money-back promise (Jaemi 22 Dec 2026): REFUND_DAYS days after purchase, and only while the buyer
// has opened no more than REFUND_MAX_LESSONS paid lessons and finished no full mock exam (REFUND_MAX_MOCKS).
// It is voluntary and sits on top of the law: at checkout the buyer asks for access to start straight away and
// acknowledges the statutory 14-day cancellation right ends once it starts (CCR 2013 reg. 36/37), confirmed on the
// emailed invoice. 0 days = no promise. Rights over a faulty course (CRA 2015) are never affected.
const refundDays = (env) => { const v = String(env.REFUND_DAYS ?? "").trim(); const n = v === "" ? 5 : parseInt(v, 10); return n > 0 ? n : 0; };
// "any" = no usage limit. With no limits the refund window is simply the buyer's 14-day right to cancel (Jaemi 23 Dec
// 20:52: no "you lose your right to cancel" line at checkout, so the statutory right stays and costs the buyer nothing).
const lim = (v, d) => { const s = String(v ?? d).trim().toLowerCase(); return s === "any" ? null : Math.max(0, parseInt(s, 10) || 0); };
const refundRules = (env) => ({ days: refundDays(env), lessons: lim(env.REFUND_MAX_LESSONS, "2"), mocks: lim(env.REFUND_MAX_MOCKS, "0") });
const isCancel = (r) => r.days > 0 && r.lessons === null && r.mocks === null;
const cancelMode = (env) => isCancel(refundRules(env));
// The policy in force when the order was placed, kept on the order (Jamie 23 Dec 21:03): "cancel:14", "promise:5:2:0"
// or "none". Refunds, retries and the email use it, never today's settings. Orders from before 23 Dec 21:30 have none
// stored and fall back to the settings (all of them are test orders).
const policyOf = (env) => { const r = refundRules(env); return !r.days ? "none" : isCancel(r) ? "cancel:" + r.days : `promise:${r.days}:${r.lessons ?? "any"}:${r.mocks ?? "any"}`; };
// UK calendar dates (Europe/London, so clock changes are handled). The 14-day right ends at the end of the 14th day
// after the day the contract was made (CCR 2013 reg. 30(2)): paid on 24 Dec, last day 7 Jan, until 23:59:59.999.
const ukDay = (ms) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
function ukEndOfDay(ymd) {
  const [y, m, d] = ymd.split("-").map(Number), next = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
  for (const h of [1, 0]) { const t = Date.UTC(y, m - 1, d + 1) - h * 3600e3; if (ukDay(t) === next && ukDay(t - 1) !== next) return t - 1; }
  return Date.UTC(y, m - 1, d + 1) - 1;
}
export function cancelUntil(paidMs, days) {
  const [y, m, d] = ukDay(paidMs).split("-").map(Number);
  return ukEndOfDay(new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10));
}
const ukDate = (ms, zh) => { const [y, m, d] = ukDay(ms).split("-").map(Number); return zh ? `${y}年${m}月${d}日` : new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }); };
function rulesOf(env, policy) {
  const m = /^(cancel|promise|none)(?::(\d+))?(?::(\w+))?(?::(\w+))?$/.exec(String(policy || ""));
  if (!m) return refundRules(env);
  if (m[1] === "none") return { days: 0, lessons: 0, mocks: 0 };
  const n = (v) => (v === undefined || v === "any" ? null : parseInt(v, 10) || 0);
  return m[1] === "cancel" ? { days: +m[2], lessons: null, mocks: null } : { days: +m[2], lessons: n(m[3]), mocks: n(m[4]) };
}
const CONSENT_VERSION = "c4-2026-12", CONSENT_OK = ["c4-2026-12", "c3-2026-12", "c2-2026-12"]; // older sheets may still be open in a tab
// The exact words the buyer ticks, and the confirmation they get afterwards.
function consentText(env, lang, days = refundDays(env)) {
  const zh = lang === "zh", t = (zh && env.TERMS_URL_ZH) || env.TERMS_URL || "https://jaemispace.com/education/course-terms/";
  const r = refundRules(env);
  if (cancelMode(env)) {
    // The buyer keeps the 14-day right to cancel (CCR 2013): it is shown before paying, and nothing is waived.
    const d = days || 14;
    const tick = zh ? `我同意[條款](${t})。買咗 ${d} 日內可以取消，全數退款。` : `I agree to the [Terms](${t}). I can cancel within ${d} days of buying for a full refund.`;
    // Jaemi 23 Dec: no refund wording in the buying path, only a small link. The cancellation right is in the terms
    // (linked here, before paying) and on the emailed confirmation (durable medium, CCR reg. 16).
    const line = zh ? `付款即表示你同意[條款及退款](${t})。` : `By paying, you agree to our [Terms and refunds](${t}).`;
    const confirm = `Your order confirmation. Your course started when your payment went through. You can cancel within ${d} days of purchase for a full refund: use Orders and payments in your Jaemi account, or email us.`;
    const footer = `Terms: ${t}. You can cancel within ${d} days of purchase for a full refund. If the course is faulty or not as described, your rights under the Consumer Rights Act 2015 are not affected. 買咗 ${d} 日內可以取消，全數退款。如果課程有問題，你嘅法定權利不受影響。`;
    return { tick, line, confirm, footer };
  }
  const lessonsEn = r.lessons === 1 ? "1 paid lesson" : `${r.lessons} paid lessons`;
  const mocksEn = r.mocks ? `no more than ${r.mocks} full mock exam${r.mocks > 1 ? "s" : ""}` : "no full mock exam";
  const promiseEn = days ? ` Jaemi Space's own ${days}-day money-back promise still applies if I have opened no more than ${lessonsEn} and taken ${mocksEn}.` : "";
  const promiseZh = days ? `不過 Jaemi Space 自己嘅 ${days} 日退款保證仍然有效，條件係我開咗唔多過 ${r.lessons} 堂付費課堂，${r.mocks ? `模擬考試唔多過 ${r.mocks} 次` : "而且未做過完整模擬考試"}。` : "";
  const tick = zh ? `我同意[條款](${t})。我要求即刻開始使用課程，並明白一開始使用，我就會失去法定嘅 14 日取消權。${promiseZh}`
                  : `I agree to the [Terms](${t}). I ask for access to the course to start straight away, and I understand that I lose my legal 14-day right to cancel once access starts.${promiseEn}`;
  const confirm = "Your order confirmation. Before paying you asked for access to start straight away and acknowledged that you lose your 14-day right to cancel once access starts. Access started when your payment went through."
    + (days ? ` Our own money-back promise: you can ask for a full refund within ${days} days of purchase if you have opened no more than ${lessonsEn} and taken ${mocksEn}.` : "");
  const footer = `Terms: ${t}. If the course is faulty or not as described, your rights under the Consumer Rights Act 2015 are not affected: contact us for a repair, replacement or refund. 你喺付款前要求即刻開始使用課程，並確認一開始使用就會失去 14 日取消權。${days ? `${days} 日退款保證：${days} 日內、開咗唔多過 ${r.lessons} 堂付費課堂${r.mocks ? "" : "而且未做過完整模擬考試"}，可以申請全數退款。` : ""}如果課程有問題，你嘅法定權利不受影響。`;
  // One small line under the Pay button (Jaemi 23 Dec: no tick box, no refund block in the window). The words that
  // matter for CCR reg. 37 are both here: the request to start now, and that the 14-day right then ends.
  const line = zh ? `撳付款，即係你要求即刻開始，並明白開始之後 14 日取消權就會完結。[條款及退款](${t})`
                  : `By paying, you ask for access to start now and accept that you then lose your 14-day right to cancel. [Terms and refunds](${t})`;
  return { tick, line, confirm, footer };
}

// Can this one-off order still use the money-back promise? -> {ok, code, message, until, used}
async function refundCheck(env, o) {
  const r = rulesOf(env, o.policy), until = new Date(isCancel(r) ? cancelUntil(Date.parse(o.created), r.days) : Date.parse(o.created) + r.days * 864e5).toISOString();
  const used = { lessons: 0, mocks: 0 };
  if (o.uid) for (const c of splitCourses(o.courses)) {
    const u = await ledger(env).usage({ uid: o.uid, course: c === "*" ? undefined : c, since: o.created });
    used.lessons += u.lessons; used.mocks += u.mocks;
  }
  const no = (code, message) => ({ ok: false, code, message, until, used });
  if (!r.days) return no("no_self_refund", "Refunds aren't available for courses once access has started. If something doesn't work or isn't as described, please contact us and we'll put it right.");
  if (isCancel(r)) return Date.now() > Date.parse(until) ? no("too_late", `The ${r.days}-day cancellation period has passed. If something doesn't work or isn't as described, please contact us and we'll put it right.`) : { ok: true, until, used };
  if (Date.now() > Date.parse(until)) return no("too_late", `The money-back promise lasts ${r.days} days after purchase, and that time has passed. If something doesn't work or isn't as described, please contact us and we'll put it right.`);
  if (used.lessons > r.lessons || used.mocks > r.mocks) return no("used", `The money-back promise covers purchases where no more than ${r.lessons} paid lessons have been opened and ${r.mocks ? "no more than " + r.mocks + " full mock exams" : "no full mock exam has been"} taken. This purchase has ${used.lessons} paid lesson${used.lessons === 1 ? "" : "s"} opened and ${used.mocks} full mock${used.mocks === 1 ? "" : "s"} taken. If something doesn't work or isn't as described, please contact us and we'll put it right.`);
  return { ok: true, until, used };
}

async function purchases(env, user) {
  const c = await ledger(env).customer({ uid: user.uid });
  const r = refundRules(env), out = [];
  const offs = c.orders.length ? await offers(env).catch(() => ({})) : {}, nm = (k, zh = false) => nameFor(k, (offs[k] && offs[k].name) || (uatOffers(env)[k] && uatOffers(env)[k].name), zh);
  // The code the buyer saw (e.g. XMAS25). Orders recorded before 23 Dec kept only Stripe's id: read the code from the
  // order's Stripe page once and remember it.
  const codeOf = async (o) => {
    if (!o.promo || !/^(promo_|co_|jaemi_)/.test(o.promo)) return o.promo || null;
    const k = "ocode:" + o.id, hit = env.JPAY ? await env.JPAY.get(k) : null;
    if (hit !== null) return hit || null;
    const sx = await stripe(envForOrder(env, o), "GET", "/checkout/sessions/" + o.id).catch(() => null);
    const code = sx && sx.metadata && /^[A-Z0-9_-]{3,40}$/.test(sx.metadata.code || "") ? sx.metadata.code : "";
    if (sx && env.JPAY) await env.JPAY.put(k, code, { expirationTtl: 365 * 86400 });
    return code || null;
  };
  for (const o of c.orders) {
    const one = o.status === "paid" && !o.sub && !o.dispute;
    const orr = rulesOf(env, o.policy), chk = one && orr.days ? await refundCheck(env, o) : null;
    out.push({ id: o.id, ref: o.id.slice(-10), product: o.product, courses: splitCourses(o.courses), name: splitCourses(o.courses).map((k) => nm(k)).join(", "), name_zh: splitCourses(o.courses).map((k) => nm(k, true)).join("、"), amount: fmtMoney(o.total, o.currency), at: o.created,
      price: fmtMoney(o.subtotal, o.currency), discount: o.discount ? "−" + fmtMoney(o.discount, o.currency) : null, code: o.discount ? await codeOf(o) : null, test: !!o.test,
      refunded: o.refunded ? fmtMoney(o.refunded, o.currency) : null,
      status: o.status === "paid" ? "active" : o.status, subscription: o.sub || null,
      refundable: !!(chk && chk.ok), refund_until: chk ? chk.until : null, refund_note: chk && !chk.ok ? chk.message : null, used: chk ? chk.used : undefined, refund_rules: orr });
  }
  return { refund_days: r.days, refund_rules: r, purchases: out };
}

// GET /v1/receipt?purchase=cs_... -> {url}: Stripe's own receipt page for the learner's own order.
async function receipt(env, user, id) {
  const x = /^cs_[A-Za-z0-9_]{10,200}$/.test(String(id || "")) ? await ledger(env).order({ id }) : { order: null };
  const o = x.order;
  if (!o || o.uid !== user.uid || !o.pi) throw err(404, "not_found", "No receipt for this purchase.");
  const pi = await stripe(envForOrder(env, o), "GET", "/payment_intents/" + o.pi + "?expand[]=latest_charge");
  const ch = pi && pi.latest_charge;
  if (!ch || !ch.receipt_url) throw err(404, "no_receipt", "The receipt isn't ready yet. Please try again in a minute.");
  return { url: ch.receipt_url };
}

// Learner's own refund under the money-back promise: refund to the card, access removed.
async function selfRefund(env, user, b) {
  const id = String(b.purchase || ""), L = ledger(env);
  const x = /^cs_/.test(id) ? await L.order({ id }) : { order: null };
  const o = x.order;
  if (!o || o.uid !== user.uid) throw err(404, "not_found", "No such purchase.");
  if (o.status !== "paid") throw err(409, "already_" + o.status, "This purchase was already " + o.status.replace("_", " ") + ".");
  if (o.sub) throw err(409, "subscription", "This is a subscription: cancel it from Manage subscription.");
  const chk = await refundCheck(env, o);
  if (!chk.ok) { if (chk.code === "used") await L.log({ actor: "user:" + user.uid, type: "refund.refused", target: o.id, data: { reason: "used", ...chk.used } }); throw err(403, chk.code, chk.message); }
  const reason = String(b.reason || "").slice(0, 400);
  if (env.AUTO_REFUND === "false") { await L.log({ actor: "user:" + user.uid, type: "refund.requested", target: o.id, data: { reason, ...chk.used } }); return { requested: true, message: "Thanks. We'll process your refund within 5 working days." }; }
  const rf = o.pi && o.total > 0 ? await stripe(envForOrder(env, o), "POST", "/refunds", { payment_intent: o.pi, reason: "requested_by_customer", "metadata[why]": reason, "metadata[by]": "learner" }, { idem: "self_" + o.id }) : null;
  await L.refund({ order_id: o.id, amount: o.total, refund_id: rf && rf.id, reason: "learner: " + reason, actor: "user:" + user.uid, remove_access: "yes" });
  return { refunded: true, test: !!o.test, amount: fmtMoney(o.total, o.currency), message: o.test ? "Refunded. This was a test order, so no real money was taken." : "Refund sent. It usually reaches your card in 5–10 days." };
}

// Paid lesson opened (the course page calls this when a learner with paid access opens a paid lesson).
async function recordUsage(env, user, b) {
  const course = String(b.course || ""), lesson = String(b.lesson || "");
  if (!COURSE_RE.test(course) || !/^[a-z0-9][a-z0-9_-]{0,39}$/i.test(lesson)) throw err(400, "bad_request", "course and lesson are needed.");
  if (!(await ledger(env).has({ uid: user.uid, course, paid_only: true }))) return { recorded: false };
  const r = await ledger(env).useRecord({ uid: user.uid, course, kind: "lesson", item: lesson });
  return { recorded: true, first_time: r.added };
}

// Stripe's customer portal: learners manage or cancel their own subscriptions and update their card.
async function portal(env, user, b) {
  const c = await ledger(env).customer({ uid: user.uid });
  const cust = (c.orders.find((o) => o.customer) || {}).customer;
  if (!cust) throw err(404, "no_customer", "No subscriptions or payments yet.");
  const s = await stripe(env, "POST", "/billing_portal/sessions", { customer: cust, return_url: safeReturn(env, b.return), locale: b.lang === "zh" ? "zh-HK" : "en-GB" });
  return { url: s.url };
}

/* ---------------- admin ---------------- */
//
// Sign-in: "Authorization: Bearer <key>". ADMIN_KEY (Cloudflare secret) is the owner. The owner can add
// staff logins with a role; only a SHA-256 hash of each staff key is stored.
// Every change is written to the audit log with who, when, what and from which IP.

const ROLES = {
  owner:   ["read", "refund", "sell", "access", "report", "content", "ai", "settings", "staff"],
  finance: ["read", "refund", "sell", "report"],
  support: ["read", "access"],
  viewer:  ["read"],
};

async function requireStaff(req, env) {
  const ip = req.headers.get("cf-connecting-ip") || "";
  const h = req.headers.get("authorization") || "";
  const given = h.replace(/^Bearer\s+/i, "").trim();
  const key = String(env.ADMIN_KEY || "").trim();
  if (!key) throw err(401, "admin_not_set", "ADMIN_KEY is not set on the Worker (Cloudflare > jaemi-pay > Settings > Variables and Secrets, Production).");
  if (key.length < 24) throw err(401, "admin_key_too_short", "ADMIN_KEY on the Worker is shorter than 24 characters. Make a longer one.");
  const L = ledger(env);
  // Slow down guessing: 20 wrong keys an hour per IP.
  const gate = ip ? await L.peek({ key: "authfail:" + ip }) : { n: 0 };
  if (gate.n >= 20) throw err(429, "too_many_attempts", "Too many wrong keys from this connection. Try again in an hour.");
  if (given && timingSafeEq(given, key)) return { actor: "admin:owner", role: "owner", name: "Owner", ip };
  if (given.length >= 24) {
    const s = await L.staffByHash({ token_hash: sha256hex(given) });
    if (s) return { actor: "staff:" + s.id + ":" + s.name, role: s.role, name: s.name, ip };
  }
  if (ip) await L.take({ key: "authfail:" + ip, limit: 1e9, ttl_s: 3600 });
  await L.log({ actor: "anon", type: "auth.failed", target: "", data: { ua: (req.headers.get("user-agent") || "").slice(0, 120) }, ip });
  throw err(401, "admin_only", "Wrong admin key (it doesn't match ADMIN_KEY on the Worker or any staff key).");
}

const need = (who, perm) => { if (!ROLES[who.role] || !ROLES[who.role].includes(perm)) throw err(403, "forbidden", `Your role (${who.role}) can't do this. Ask the owner.`); };

async function admin(req, env, url, p, m) {
  const who = await requireStaff(req, env);
  await migrateLegacy(env, who.actor);
  // Admin writes can carry an Idempotency-Key: a retried click never refunds or creates twice.
  const idem = m !== "GET" && req.headers.get("idempotency-key");
  const L = ledger(env);
  if (idem) { const prev = await L.idemGet({ k: who.role + ":" + idem }); if (prev) return json({ ...prev, idempotent_replay: true }); }
  const res = await adminRoute(req, env, url, p, m, who, L);
  if (idem && res.status < 300) { const body = await res.clone().json().catch(() => null); if (body) await L.idemPut({ k: who.role + ":" + idem, body }); }
  return res;
}

// Read-only check of a stored file: size, full SHA-256, when uploaded and by whom, and for JSON its version and lesson ids.
async function fileCheck(env, course, file) {
  const k = "c:" + course + "/" + file;
  const g = await env.JPAY.getWithMetadata(k, { type: "arrayBuffer" });
  if (!g || !g.value) throw err(404, "no_file", "No file with that name.");
  const buf = g.value, md = g.metadata || {}, out = { path: course + "/" + file, bytes: buf.byteLength, sha256: hex(await crypto.subtle.digest("SHA-256", buf)), type: md.type || null, uploaded_at: md.at || null, by: md.by || null };
  if (/json/.test(out.type || "") || /\.json$/i.test(file)) {
    try {
      const j = JSON.parse(new TextDecoder().decode(buf)), top = Array.isArray(j) ? null : j;
      out.valid_json = true; out.version = top ? (top.version ?? top.v ?? top.updated ?? top.updated_at ?? null) : null;
      // Lessons/episodes as a list, as an object keyed by id (B1: lessons.l3...), or as top-level keys (driving: ep3...).
      const box = Array.isArray(j) ? j : ["lessons", "episodes", "eps", "items"].map((n) => top[n]).find((v) => v && typeof v === "object");
      const ID = /^(l|ep|lesson|episode)[-_]?\d{1,3}$/i;
      let ids = null;
      if (Array.isArray(box)) ids = box.map((x, i) => String((x && (x.id || x.key)) || i + 1));
      else if (box) ids = Object.keys(box);
      else if (top) { const k = Object.keys(top).filter((x) => ID.test(x)); if (k.length) ids = k; }
      const num = (x) => parseInt(String(x).replace(/\D/g, ""), 10) || 0;
      if (ids) ids = ids.slice().sort((a, b) => num(a) - num(b) || String(a).localeCompare(String(b)));
      out.items = ids ? ids.length : null; out.item_ids = ids ? ids.slice(0, 60) : null; out.top_keys = top ? Object.keys(top).slice(0, 20) : null;
    } catch { out.valid_json = false; }
  }
  return out;
}

async function proof(env) {
  const until = String(env.PROOF_UNTIL || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(until) || new Date().toISOString().slice(0, 10) > until) throw err(404, "not_found", "Not found.");
  const L = ledger(env), d = new Date().toISOString().slice(0, 10), mo = d.slice(0, 7), n = async (k) => (await L.peek({ key: k })).n;
  let content = null;
  try { const c = await fileCheck(env, "b1", "lessons.json"); delete c.by; content = c; } catch (e) { content = { error: e.code || "error" }; }
  const ai = await L.aiStats({ from: d, to: new Date(Date.parse(d) + 86400000).toISOString().slice(0, 10) }).catch(() => null);
  const aiMon = {}; for (const pr of ["anthropic", "groq", "workers-ai"]) aiMon[pr] = await L.aiMonth({ provider: pr });
  const ev = (await L.events({ type: "mock.*", from: d + "T00:00:00", limit: 500 })).events, kv = env.JPAY;
  const tag = (uid) => sha256hex("proof|" + uid).slice(0, 6), seen = new Map();
  for (const e of ev) {
    const uid = String(e.actor || "").replace(/^user:/, ""); if (!uid || seen.has(uid)) continue;
    const t = !!((kv && (await kv.get("tester:" + uid))) || (await L.access({ uid, paid_only: true })).courses["*"] || (await L.isReviewer({ uid, email: "", verified: false })));
    seen.set(uid, t);
  }
  const tests = [...seen].filter(([, t]) => t).map(([u]) => u), place = (await guardConfig(env)).mocks.place;
  return { at: new Date().toISOString(), lessons_b1: content,
    ai_today: ai ? ai.by_model : null, ai_month_by_provider: aiMon,
    paid_ai_gbp_booked_this_month: (await n("paidgbp:" + mo)) / 1e6, paid_cap_gbp: env.PAID_CAP_GBP ?? null,
    free_ai_today: { mocks_booked: await n("faim:" + d), mocks_per_day: freeAiMocksPerDay(env), units_mock: await n("waiu:mock:" + d), units_all: await n("waiu:all:" + d) },
    voice_this_month: { chars: await n("tts:all:" + mo), cap: +(env.TTS_CHARS_PER_MONTH || 300000) },
    places: { taken: (await L.placesUsed({ course: "b1" })).n },
    test_accounts: await Promise.all(tests.map(async (u) => ({ acct: tag(u), mocks_today: await n(`mock:day:${u}:${d}`), mocks_month: await n(`mock:mon:${u}:${mo}`), voice_today: await n(`tts:${u}:${d}`),
      learner_limits: place, test_per_day: +(env.TEST_MOCKS_PER_DAY || 0) || null }))),
    test_mock_events_today: ev.filter((e) => tests.includes(String(e.actor || "").replace(/^user:/, ""))).map((e) => ({ at: e.at, type: e.type, acct: tag(String(e.actor).replace(/^user:/, "")), data: e.data })).reverse() };
}

async function adminRoute(req, env, url, p, m, who, L) {
  const q = Object.fromEntries(url.searchParams);
  const act = { actor: who.actor, ip: who.ip };
  const csv = (rows, name) => new Response(toCsv(rows), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}.csv"`, "cache-control": "no-store" } });
  let x;

  if (p === "whoami" && m === "GET") return json({ role: who.role, name: who.name, can: ROLES[who.role], version: VERSION });
  if (p === "apis" && m === "GET") { need(who, "read"); return json(await apiHub(env, L)); }
  if (p === "setup" && m === "GET") { need(who, "read"); return json({ flags: setupFlags(env), webhook_events: WEBHOOK_EVENTS, ai: providerStatus(env), roles: ROLES, media: await mediaUsage(env) }); }
  if (p === "overview" && m === "GET") { need(who, "read"); return json(await L.overview()); }

  /* orders, refunds */
  if (p === "orders" && m === "GET") { need(who, "read"); x = await L.orders(q); return q.format === "csv" ? csv(x.orders, "orders") : json(x); }
  if ((x = p.match(/^orders\/(cs_[A-Za-z0-9_]+)$/)) && m === "GET") { need(who, "read"); const o = await L.order({ id: x[1] }); if (!o.order) throw err(404, "not_found", "No such order.");
    if (o.order.status === "paid" && !o.order.sub) { const c = await refundCheck(env, o.order); o.promise = { ok: c.ok, until: c.until, used: c.used, why: c.ok ? null : c.code }; }
    return json(o); }
  if ((x = p.match(/^orders\/(cs_[A-Za-z0-9_]+)\/refund$/)) && m === "POST") { need(who, "refund"); return json(await adminRefund(env, L, x[1], await body(req), who)); }
  if (p === "refund" && m === "POST") { // older admin page: {purchase, amount?}
    need(who, "refund"); const b = await body(req);
    const r = await adminRefund(env, L, String(b.purchase || ""), { amount: b.amount, reason: b.reason }, who);
    return json({ ok: true, refunded: fmtMoney(r.refunded_now, r.order.currency), access_removed: r.access_removed });
  }
  if (p === "sales" && m === "GET") { need(who, "read"); const r = await L.orders({ limit: 500 }); return json({ count: r.total, sales: r.orders.map((o) => ({ id: o.id, uid: o.uid, email: o.email, product: o.product, courses: splitCourses(o.courses), amount: o.total, currency: o.currency, status: o.status === "paid" ? undefined : o.status, at: o.created, pi: o.pi })) }); }
  if (p === "sync-order" && m === "POST") { // pull one Checkout Session from Stripe and record it (fix a missed webhook)
    need(who, "refund"); const b = await body(req); const id = String(b.session || "");
    if (!/^cs_[A-Za-z0-9_]{10,200}$/.test(id)) throw err(400, "bad_session", "Give a cs_... id.");
    const s = await stripe(env, "GET", "/checkout/sessions/" + id);
    if (!paidStatus(s)) return json({ ok: false, status: s.payment_status });
    const r = await applySession(env, s, who.actor); return json({ ok: true, ...r });
  }

  /* customers and access */
  if ((p === "customer" || p === "user") && m === "GET") { need(who, "read"); return json(await L.customer({ email: q.email, uid: q.uid })); }
  if (p === "members" && m === "GET") { need(who, "read"); return json(await L.members(q)); }
  if (p === "grant" && m === "POST") { need(who, "access"); const b = await body(req); return json(await L.grant({ uid: b.uid, email: b.email, courses: b.courses, expires: b.expires || b.expires_at, note: b.note, reviewer: typeof b.reviewer === "boolean" ? b.reviewer : undefined, ...act })); }
  if (p === "reviewer" && m === "POST") { need(who, "access"); const b = await body(req); return json(await L.setReviewer({ uid: b.uid, email: b.email, on: !!b.on, ...act })); }
  if (p === "notify/clear-test" && m === "POST") { need(who, "sell"); return json(await L.notifyClearTest({ ...act })); }
  // B1 right now (owner admin only, no names): genuine learners active on B1 in the last 30 minutes.
  if (p === "b1-activity" && m === "GET") {
    need(who, "sell"); const since = new Date(Date.now() - 30 * 60000).toISOString(), out = [];
    for (const r of await L.b1Recent({ since })) { const t = r.test || !!((env.JPAY && (await env.JPAY.get("tester:" + r.uid))) || (await L.access({ uid: r.uid, paid_only: true })).courses["*"]); if (!t) out.push(r); }
    const last = out.flatMap((r) => [r.lesson_open, r.mock_or_enrol, r.seen_any_jaemi_page]).filter(Boolean).sort().pop() || null;
    const chk = await L.b1Check();
    return json({ paused: env.B1_PAUSE === "1", since, ...chk, active_30min: out.length, with_b1_place: out.filter((r) => r.b1_place).length, last_activity: last, note: "Counts signed-in activity only: paid lesson opens, mocks, sign-ups and any signed-in Jaemi page. Lessons 1 and 2 without signing in make no server calls." });
  }
  if (p === "hubspot" && m === "GET") { need(who, "sell"); return json({ key: !!String(env.HUBSPOT_TOKEN || "").trim(), since: env.HUBSPOT_SINCE || null, ...(env.HUBSPOT_SINCE ? await L.hsStatus({ since: env.HUBSPOT_SINCE }) : {}) }); }
  if (p === "hubspot/run" && m === "POST") { need(who, "settings"); await hubspotCheck(env, true); return json(await hubspotSync(env)); }
  if (p === "feedback" && m === "GET") { need(who, "sell"); x = await L.feedbackList({ course: COURSE_RE.test(q.course || "") ? q.course : null }); return q.format === "csv" ? csv(x.items, "jaemi-feedback") : json(x); }
  if (p === "notify" && m === "GET") { need(who, "sell"); return json(await L.notifyList({ course: COURSE_RE.test(q.course || "") ? q.course : "b1" })); }
  if (p === "uat/clear" && m === "POST") { // before launch: end all test access (test-order courses + tester-link members)
    need(who, "access"); const r = await L.clearTestAccess({ ...act }); let n = 0;
    if (env.JPAY) { const l = await env.JPAY.list({ prefix: "tester:" }); await Promise.all(l.keys.map((k) => env.JPAY.delete(k.name))); n = l.keys.length; }
    return json({ ok: true, access_removed: r.removed, testers_removed: n });
  }
  if (p === "revoke" && m === "POST") { need(who, "access"); const b = await body(req); return json(await L.revoke({ uid: b.uid, email: b.email, courses: b.courses, note: b.note, ...act })); }

  /* products (courses, bundles, passes, subscriptions, any item on any site) */
  if (p === "products" && m === "GET") { need(who, "read"); return json(await adminProductList(env)); }
  if (p === "products" && m === "POST") { need(who, "sell"); const r = await adminProduct(env, await body(req)); await L.log({ ...act, type: "product.created", target: r.product, data: r }); return json(r, 201); }
  if ((x = p.match(/^products\/([a-z0-9_]{2,60})$/)) && m === "PATCH") { need(who, "sell"); const r = await adminProductEdit(env, x[1], await body(req)); await L.log({ ...act, type: "product.changed", target: x[1], data: r }); return json(r); }

  /* promo codes */
  if (p === "promos" && m === "POST") { need(who, "sell"); const r = await adminPromo(env, await body(req)); await L.log({ ...act, type: "promo.created", target: r.code, data: r }); return json(r, 201); }
  if (p === "promos" && m === "GET") { need(who, "read"); return json(await adminPromoList(env)); }
  if ((x = p.match(/^promos\/(promo_[A-Za-z0-9]+)$/)) && m === "DELETE") { need(who, "sell"); const r = await stripe(env, "POST", "/promotion_codes/" + x[1], { active: "false" }); await L.log({ ...act, type: "promo.deactivated", target: r.code || x[1], data: { id: x[1] } }); return json({ ok: true, deactivated: x[1] }); }

  /* subscriptions, disputes */
  if (p === "subscriptions" && m === "GET") { need(who, "read"); return json(await L.subsList(q)); }
  if ((x = p.match(/^subscriptions\/(sub_[A-Za-z0-9]+)\/cancel$/)) && m === "POST") {
    need(who, "refund"); const b = await body(req);
    const sb = b.now ? await stripe(env, "DELETE", "/subscriptions/" + x[1]) : await stripe(env, "POST", "/subscriptions/" + x[1], { cancel_at_period_end: "true" });
    await L.log({ ...act, type: b.now ? "subscription.cancelled_now" : "subscription.cancel_at_period_end", target: x[1], data: { reason: b.reason || "" } });
    await syncSub(env, sb); return json({ ok: true, status: sb.status, cancel_at_period_end: !!sb.cancel_at_period_end });
  }
  if (p === "disputes" && m === "GET") { need(who, "read"); return json(await L.disputesList()); }

  /* paid lesson files */
  if (p === "content" && m === "GET") { need(who, "read"); const l = await env.JPAY.list({ prefix: "c:" + (q.course || "") }); return json({ files: l.keys.map((k) => ({ path: k.name.slice(2), ...(k.metadata || {}) })) }); }
  if ((x = p.match(/^content\/([^/]+)\/(.+)$/))) {
    need(who, m === "GET" ? "read" : "content");
    const [course, file] = [x[1], decodeURIComponent(x[2])];
    if (!COURSE_RE.test(course) || !FILE_RE.test(file) || file.includes("..")) throw err(400, "bad_path", "Bad file name.");
    const k = "c:" + course + "/" + file;
    if (m === "PUT") {
      const buf = await req.arrayBuffer();
      if (buf.byteLength > 24 * 1024 * 1024) throw err(413, "too_big", "Files up to 24 MB.");
      const type = req.headers.get("content-type") || typeFor(file);
      if (/json/.test(type)) { try { JSON.parse(new TextDecoder().decode(buf)); } catch { throw err(400, "bad_json_file", "This file is not valid JSON. Nothing was saved."); } }
      const sum = hex(await crypto.subtle.digest("SHA-256", buf));
      await env.JPAY.put(k, buf, { metadata: { type, at: new Date().toISOString(), bytes: buf.byteLength, sha256: sum.slice(0, 16), by: who.name } });
      await L.log({ ...act, type: "content.uploaded", target: course + "/" + file, data: { bytes: buf.byteLength, sha256: sum } });
      return json({ ok: true, stored: course + "/" + file, bytes: buf.byteLength, sha256: sum });
    }
    // Read-only check of a stored file (Jamie 23 Dec): name, size, full SHA-256, when and by whom, and for JSON its
    // version and how many lessons/episodes it holds. Never returns the content itself.
    if (m === "GET") {
      return json(await fileCheck(env, course, file));
    }
    if (m === "DELETE") { await env.JPAY.delete(k); await L.log({ ...act, type: "content.deleted", target: course + "/" + file, data: {} }); return json({ ok: true }); }
  }

  /* AI switch */
  if (p === "ai-config" && m === "GET") { need(who, "read"); return json({ ...(await aiConfig(env)), usage: await aiUsage(env), providers: providerStatus(env), limits: (await L.getSetting({ k: "ai_limits" })) || {} }); }
  if (p === "ai-config" && m === "PUT") {
    need(who, "ai"); const b = await body(req), before = await aiConfig(env);
    if (b.overflow_calls_per_month !== undefined && Number(b.overflow_calls_per_month) > before.overflow_calls_per_month && b.confirm_raise_cap !== true)
      throw err(409, "confirm_raise_cap", "This raises the free-learner spending cap. Tick 'I want to raise the cap' to confirm.");
    const after = await setAiConfig(env, b); await L.log({ ...act, type: "ai.config_changed", target: "ai", data: { before, after } }); return json(after);
  }
  if (p === "ai/providers" && m === "GET") { need(who, "read"); return json({ providers: providerStatus(env) }); }
  if (p === "ai/usage" && m === "GET") { need(who, "read"); return json({ ...(await L.aiStats(q)), overflow: await aiUsage(env) }); }
  if (p === "ai/limits" && m === "PUT") {
    need(who, "ai"); const b = await body(req);
    const v = { monthly_calls: numMap(b.monthly_calls), monthly_budget_usd: numMap(b.monthly_budget_usd), prices: priceMap(b.prices), custom_url: b.custom_url ? String(b.custom_url) : "" };
    if (v.custom_url && !/^https:\/\/[^\s]+$/.test(v.custom_url)) throw err(400, "bad_url", "custom_url must start with https://");
    return json(await L.setSetting({ k: "ai_limits", v, ...act }));
  }
  if (p === "ai/test" && m === "POST") { // one tiny call to check a provider works (costs a fraction of a penny)
    need(who, "ai"); const b = await body(req);
    if (!validSlot(b.spec) || String(b.spec).includes(",")) throw err(400, "bad_spec", "Give one provider:model.");
    const t0 = Date.now();
    try { const out = await runChain(env, b.spec, { tier: "paid", kind: "test" }, "You check that an API works.", "Reply with ok true.", { type: "object", additionalProperties: false, required: ["ok"], properties: { ok: { type: "boolean" } } }, 20, "low");
      return json({ ok: true, answer: out, ms: Date.now() - t0 }); }
    catch (e) { return json({ ok: false, error: e.code, message: e.message, ms: Date.now() - t0 }); }
  }

  /* reports */
  if (p === "reports" && m === "GET") { need(who, "report"); return json(await L.reportsList(q)); }
  if ((x = p.match(/^reports\/(\d+)(\.csv)?$/)) && m === "GET") {
    need(who, "report"); const r = await L.reportGet({ id: x[1] }); if (!r) throw err(404, "not_found", "No such report.");
    return x[2] ? csv(reportRows(r), `jaemi-${r.kind}-${r.period}`) : json(r);
  }
  if (p === "reports/run" && m === "POST") {
    need(who, "report"); const b = await body(req);
    const per = b.from && b.to ? { from: new Date(b.from).toISOString(), to: new Date(b.to).toISOString(), label: b.from.slice(0, 10) + "_" + b.to.slice(0, 10) } : periodOf(b.period || "month-to-date", new Date());
    if (!(Date.parse(per.from) < Date.parse(per.to))) throw err(400, "bad_period", "from must be before to.");
    const r = await runReport(env, deps, { kind: b.kind || "summary", site: b.site || "*", ...per, by: who.actor, save: b.save !== false, fix: b.fix === true });
    return json(r);
  }
  if (p === "reports/schedules" && m === "GET") { need(who, "report"); return json({ schedules: (await L.getSetting({ k: "report_schedules" })) || DEFAULT_SCHEDULES, delivery: { webhook: !!env.REPORT_WEBHOOK_URL, email: !!env.REPORT_EMAIL, email_to: (await L.getSetting({ k: "report_email_to" })) || "" } }); }
  if (p === "reports/schedules" && m === "PUT") {
    need(who, "settings"); const b = await body(req);
    const list = (Array.isArray(b.schedules) ? b.schedules : []).slice(0, 20).map((s, i) => {
      if (!["summary", "reconcile"].includes(s.kind) || !["daily", "weekly", "monthly"].includes(s.every)) throw err(400, "bad_schedule", "kind: summary|reconcile, every: daily|weekly|monthly.");
      if (s.site && s.site !== "*" && !SITE_RE.test(s.site)) throw err(400, "bad_site", "Bad site id.");
      return { id: s.id || "s" + (i + 1), kind: s.kind, every: s.every, site: s.site || "*", enabled: s.enabled !== false, deliver: s.deliver !== false };
    });
    if (b.email_to !== undefined) { if (b.email_to && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(b.email_to)) throw err(400, "bad_email", "Bad email."); await L.setSetting({ k: "report_email_to", v: b.email_to || "", ...act }); }
    return json({ schedules: await L.setSetting({ k: "report_schedules", v: list, ...act }) });
  }

  /* audit log */
  if (p === "audit" && m === "GET") { need(who, "read"); x = await L.events(q); return q.format === "csv" ? csv(x.events.map((e) => ({ ...e, data: JSON.stringify(e.data) })), "jaemi-audit") : json(x); }
  if (p === "audit/verify" && m === "GET") { need(who, "read"); return json(await L.verifyChain()); }

  /* staff */
  if (p === "staff" && m === "GET") { need(who, "staff"); return json({ ...(await L.staffList()), roles: ROLES }); }
  if (p === "staff" && m === "POST") {
    need(who, "staff"); const b = await body(req);
    if (!ROLES[b.role] || b.role === "owner") throw err(400, "bad_role", "role: finance, support or viewer.");
    const bytes = crypto.getRandomValues(new Uint8Array(24)); const token = "jps_" + [...bytes].map((v) => v.toString(16).padStart(2, "0")).join("");
    const s = await L.staffAdd({ name: String(b.name || "").slice(0, 60) || "staff", role: b.role, token_hash: sha256hex(token), ...act });
    return json({ ...s, key: token, message: "Copy this key now and give it to the person privately. It is shown once and never stored." }, 201);
  }
  if ((x = p.match(/^staff\/(stf_[a-f0-9]{10})$/)) && m === "DELETE") { need(who, "staff"); return json(await L.staffRevoke({ id: x[1], ...act })); }

  /* sites and general settings */
  if (p === "settings" && m === "GET") { need(who, "read"); const s = await L.settingsAll(); return json({ sites: s.sites || DEFAULT_SITES, refund_days: refundDays(env), refund_rules: refundRules(env), auto_refund: env.AUTO_REFUND !== "false", settings: s }); }
  if (p === "sites" && m === "PUT") {
    need(who, "settings"); const b = await body(req);
    const sites = Object.fromEntries(Object.entries(b.sites || {}).slice(0, 30).map(([id, v]) => { if (!SITE_RE.test(id)) throw err(400, "bad_site", "Site ids: lower case letters, digits, -."); return [id, { name: String((v && v.name) || id).slice(0, 60), url: String((v && v.url) || "").slice(0, 200) }]; }));
    return json({ sites: await L.setSetting({ k: "sites", v: sites, ...act }) });
  }
  /* course offers: free beta / paid / closed */
  if (p === "offers" && m === "GET") { need(who, "read"); const o = await offers(env); const places = {}; for (const [k, v] of Object.entries(o)) if (v && v.mode === "free_places") places[k] = (await L.placesUsed({ course: k })).n; return json({ places, offers: o, state: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, offerState(v)])), sales: Object.fromEntries(Object.keys(parseJSON(env.SALE, {})).map((c) => { const x = saleFor(env, c); return [c, x ? { code: saleCode(x), label: x.label || null, until: x.until } : null]; }).filter((e) => e[1] && e[1].code)), ...(await L.enrolments({})) }); }
  if (p === "offers" && m === "PUT") {
    need(who, "sell"); const b = await body(req), cur = await offers(env), next = { ...cur };
    for (const [k, v] of Object.entries(b.offers || {})) {
      if (!COURSE_RE.test(k)) throw err(400, "bad_course", "Course id: " + k);
      if (v === null) { delete next[k]; continue; }
      if (!["free_beta", "free_places", "paid", "closed"].includes(v.mode)) throw err(400, "bad_mode", k + ": mode is free_beta, free_places, paid or closed.");
      if (v.mode === "free_places" && !(Number.isInteger(+v.places) && +v.places >= 1 && +v.places <= 1000)) throw err(400, "bad_places", k + ": free places needs a number of places (1–1000).");
      if (v.mode === "free_beta" && !(/^\d{4}-\d{2}-\d{2}$/.test(v.until || "") && Date.parse(v.until + "T23:59:59Z") > Date.now())) throw err(400, "bad_until", k + ": free beta needs a future end date (YYYY-MM-DD).");
      if (v.product && !/^[a-z0-9_]{2,60}$/.test(v.product)) throw err(400, "bad_product", k + ": product is a lookup key like course_b1.");
      if (v.mode === "paid" && !v.product) throw err(400, "bad_product", k + ": a paid course needs its product (lookup key).");
      const pv = (Array.isArray(v.preview) ? v.preview : String(v.preview || "").split(/[\s,;]+/)).map((e) => String(e).trim().toLowerCase()).filter(Boolean);
      if (pv.some((e) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) || pv.length > 20) throw err(400, "bad_preview", k + ": preview is up to 20 member emails.");
      next[k] = { mode: v.mode, until: v.mode === "free_beta" ? v.until : v.until || null, product: v.product || null, name: String(v.name || "").slice(0, 80), ...(pv.length ? { preview: pv } : {}), ...(v.mode === "free_places" ? { places: +v.places } : {}), ...(cur[k] && cur[k].start ? { start: cur[k].start } : v.start && /^#[\w-]{1,40}$/.test(v.start) ? { start: v.start } : {}), ...(cur[k] && cur[k].cart_code != null ? { cart_code: cur[k].cart_code } : {}) };
    }
    return json({ offers: await L.setSetting({ k: "offers", v: next, ...act }) });
  }

  // The code filled in by itself in a course's cart. {course, code}: a public promo code; "" = none; null = back to the
  // running offer (SALE). Private gift codes (100% off, one use, or made as a gift) are refused: they're never shown.
  if (p === "cart-code" && m === "PUT") {
    need(who, "sell"); const b = await body(req), course = String(b.course || "").toLowerCase(), cur = await offers(env);
    if (!COURSE_RE.test(course) || !cur[course]) throw err(400, "bad_course", "Set up the course offer first (Courses and more > Course offers).");
    let code = b.code === null ? null : String(b.code || "").trim().toUpperCase();
    if (code) {
      const r = await promoLookup(env, code, [course], 10000, "gbp");
      if (!r.ok) throw err(400, "bad_code", r.message);
      const pc = r.pc, cp = pc.coupon || {}, note = (pc.metadata && pc.metadata.note) || "";
      if (/gift/i.test(note) || (cp.percent_off === 100 && pc.max_redemptions === 1)) throw err(400, "private_code", "That's a private gift code, so it can't be filled in for everyone.");
    }
    const next = { ...cur, [course]: { ...cur[course] } };
    if (code === null) delete next[course].cart_code; else next[course].cart_code = code;
    await L.setSetting({ k: "offers", v: next, ...act });
    await L.log({ ...act, type: "cart_code.set", target: course, data: { code } });
    return json({ ok: true, course, cart_code: code, message: code ? code + " is now filled in at checkout for " + (cur[course].name || course) + "." : code === "" ? "No code is filled in at checkout now." : "Back to the running offer's code." });
  }

  /* one button: sell a course (product + price, paid offer, public promo code, private single-use gift code) */
  if (p === "launch" && m === "POST") { need(who, "sell"); need(who, "access"); return json(await launchCourse(env, L, await body(req), act)); }

  /* abuse guard: caps, top users, block / unblock */
  if (p === "guard" && m === "GET") { need(who, "read"); return json({ config: await guardConfig(env), defaults: GUARD_DEFAULTS, turnstile_secret_set: !!env.TURNSTILE_SECRET_KEY, turnstile_site_key: env.TURNSTILE_SITE_KEY || null, ...(await L.topUsers({ month: q.month, limit: q.limit })) }); }
  if (p === "guard" && m === "PUT") { need(who, "ai"); return json({ config: await setGuardConfig(env, await body(req), who.actor, who.ip) }); }
  if ((p === "guard/block" || p === "guard/unblock") && m === "POST") {
    need(who, "access"); const b = await body(req), uid = String(b.uid || "").trim();
    if (!/^[A-Za-z0-9:_-]{1,128}$/.test(uid)) throw err(400, "bad_uid", "uid needed.");
    const done = p.endsWith("unblock") ? await L.unblock({ uid, ...act }) : await L.block({ uid, reason: String(b.reason || "").slice(0, 200), ...act });
    return json({ uid, blocked: !p.endsWith("unblock"), changed: done });
  }
  if (p === "features" && m === "PUT") { // on/off switches for paid extras (owner only)
    need(who, "settings"); const b = await body(req); const out = {};
    if (b.simli_enabled !== undefined) out.simli_enabled = await L.setSetting({ k: "simli_enabled", v: b.simli_enabled === true, ...act });
    if (b.tts_voices !== undefined) {
      const v = b.tts_voices || {}, nv = {};
      for (const k of ["m", "f"]) if (v[k]) { if (!VOICE_RE.test(v[k])) throw err(400, "bad_voice", `tts_voices.${k}: an Azure voice name like en-GB-RyanNeural.`); nv[k] = v[k]; }
      // The examiner voice is fixed in code (26 Dec): every saved mock line was recorded with it, so a change would mix voices.
      if (Object.entries(nv).some(([k, x]) => x !== VOICES[k])) throw err(400, "voice_locked", "The examiner voice is fixed so that every line matches the saved recordings (Ryan and Sonia).");
      out.tts_voices = await L.setSetting({ k: "tts_voices", v: nv, ...act });
    }
    if (b.seller !== undefined) {
      const v = b.seller || {}, t = (x, n) => String(x || "").trim().slice(0, n);
      const next = { company: t(v.company, 120), number: t(v.number, 12).toUpperCase(), office: t(v.office, 200), registered: v.registered === true };
      if (/[<>@\n]/.test(next.company + next.office) || (next.number && !/^[A-Z0-9]{8}$/.test(next.number))) throw err(400, "bad_seller", "Company number: 8 letters or digits, as on the certificate. Names and address: plain text.");
      if (next.registered && !(next.company && next.number && next.office)) throw err(400, "seller_incomplete", "Fill in the company name, number and registered office before ticking registered.");
      out.seller = await L.setSetting({ k: "seller", v: next, ...act });
    }
    if (b.alert_email_to !== undefined) { if (b.alert_email_to && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(b.alert_email_to)) throw err(400, "bad_email", "Bad email."); out.alert_email_to = await L.setSetting({ k: "alert_email_to", v: String(b.alert_email_to || ""), ...act }); }
    return json(out);
  }
  if (p === "migrate-legacy" && m === "POST") { need(who, "settings"); migrated.delete(env); await env.JPAY.delete("migrated:ledger-v1"); return json({ ok: true, imported: await migrateLegacy(env, who.actor) }); }

  throw err(404, "not_found", "No such admin endpoint.");
}

const DEFAULT_SITES = { education: { name: "Jaemi Education", url: "https://jaemispace.com/education/" }, robots: { name: "Robot Guide", url: "https://jaemispace.com/robots/" }, shop: { name: "Jaemi Shop", url: "" } };
const numMap = (o) => Object.fromEntries(Object.entries(o || {}).filter(([k, v]) => PROVIDERS[k] && v !== "" && v != null && Number(v) >= 0).map(([k, v]) => [k, Number(v)]));
const priceMap = (o) => Object.fromEntries(Object.entries(o || {}).filter(([k, v]) => /^[a-z-]+:.{2,120}$/.test(k) && Array.isArray(v) && v.length === 2 && v.every((n) => Number(n) >= 0)).map(([k, v]) => [k, v.map(Number)]));

function reportRows(r) {
  const d = r.data || {};
  if (r.kind === "reconcile") return [...(d.problems || []).map((x) => ({ type: "problem", ...x })), ...(d.fixed || []).map((x) => ({ type: "fixed", ...x }))];
  const rows = [];
  for (const t of d.totals || []) rows.push({ section: "total", key: t.currency, orders: t.orders, gross: t.gross, discounts: t.discounts, collected: t.collected, refunds: t.refunds, net: t.net, currency: t.currency });
  for (const t of d.by_product || []) rows.push({ section: "product", key: t.product, orders: t.orders, collected: t.collected, discounts: t.discounts, refunds: t.refunded, currency: t.currency });
  for (const t of d.by_promo || []) rows.push({ section: "promo", key: t.promo, orders: t.orders, collected: t.collected, discounts: t.discounts, currency: t.currency });
  for (const t of d.by_site || []) rows.push({ section: "site", key: t.site, orders: t.orders, collected: t.collected, currency: t.currency });
  for (const t of d.by_day || []) rows.push({ section: "day", key: t.day, orders: t.orders, collected: t.collected, currency: t.currency });
  for (const t of d.refunds_list || []) rows.push({ section: "refund", key: t.id, order: t.order_id, email: t.email, refunds: t.amount, currency: t.currency, at: t.created, by: t.actor });
  return rows;
}

async function adminRefund(env, L, orderId, b, who) {
  const x = await L.order({ id: orderId }); const o = x.order;
  if (!o) throw err(404, "not_found", "No such order (use the cs_... id).");
  const left = o.total - o.refunded;
  const amount = b.amount == null || b.amount === "" ? left : Number(b.amount);
  if (!Number.isInteger(amount) || amount < 0 || amount > left) throw err(400, "bad_amount", `Amount in pence, from 0 to ${left} (what is left to refund).`);
  if (o.status === "refunded") throw err(409, "already_refunded", "Already fully refunded.");
  const policy = ["auto", "yes", "no"].includes(b.remove_access) ? b.remove_access : "auto";
  let rf = null;
  if (amount > 0) {
    if (!o.pi) throw err(409, "no_payment", "This order has no card payment to refund.");
    const n = x.refunds.length + 1;
    rf = await stripe(envForOrder(env, o), "POST", "/refunds", { payment_intent: o.pi, amount: String(amount), reason: ["duplicate", "fraudulent", "requested_by_customer"].includes(b.stripe_reason) ? b.stripe_reason : "requested_by_customer", "metadata[by]": who.actor, "metadata[note]": String(b.reason || "").slice(0, 400) }, { idem: `adm_${o.id}_${n}_${amount}` });
  }
  const r = await L.refund({ order_id: o.id, amount, refund_id: rf && rf.id, status: rf ? rf.status : "succeeded", reason: String(b.reason || "admin").slice(0, 400), actor: who.actor, ip: who.ip, remove_access: amount === 0 ? (policy === "auto" ? "yes" : policy) : policy });
  return { ...r, refunded_now: amount };
}

async function adminProductList(env) {
  const r = await stripe(env, "GET", "/prices?limit=100&expand[]=data.product");
  return { products: r.data.filter((p) => p.product && p.product.metadata && p.product.metadata.jaemi_courses)
    .map((p) => ({ ...productRow(p), lookup_key: p.lookup_key, active: p.active && p.product.active, stripe_product: p.product.id, stripe_price: p.id })) };
}

// Create a sellable item in one call:
// {lookup_key, name, courses:["b1"] | ["b1","b2"] | ["*"], amount: 1999, currency: "gbp", site: "education", description, interval: "month"|"year" (subscription)}
async function adminProduct(env, b) {
  if (!/^[a-z0-9_]{2,60}$/.test(b.lookup_key || "")) throw err(400, "bad_lookup_key", "lookup_key: lower case letters, digits and _ only.");
  const courses = splitCourses(Array.isArray(b.courses) ? b.courses.join(",") : b.courses);
  if (!courses.length) throw err(400, "bad_courses", "courses: e.g. [\"b1\"], [\"b1\",\"b2\"] or [\"*\"].");
  if (!Number.isInteger(b.amount) || b.amount < 0) throw err(400, "bad_amount", "amount in pence, e.g. 1999 for £19.99.");
  const site = b.site || "education"; if (!SITE_RE.test(site)) throw err(400, "bad_site", "Bad site id.");
  if (b.interval && !["week", "month", "year"].includes(b.interval)) throw err(400, "bad_interval", "interval: week, month or year.");
  const exists = await stripe(env, "GET", "/prices?active=true&lookup_keys[]=" + encodeURIComponent(b.lookup_key));
  if (exists.data.length && !b.replace) throw err(409, "exists", "A product with this lookup_key already exists. Use Change price instead.");
  const prod = await stripe(env, "POST", "/products", { name: String(b.name || b.lookup_key), description: b.description ? String(b.description) : undefined, "metadata[jaemi_courses]": courses.join(","), "metadata[jaemi_site]": site }, { idem: "prod_" + b.lookup_key + "_" + (b.idem || "1") });
  const pf = { product: prod.id, unit_amount: String(b.amount), currency: (b.currency || "gbp").toLowerCase(), lookup_key: b.lookup_key, transfer_lookup_key: "true" };
  if (b.interval) pf["recurring[interval]"] = b.interval;
  const price = await stripe(env, "POST", "/prices", pf);
  await env.JPAY.delete("cache:catalog"); await forgetPrices(env);
  return { product: b.lookup_key, stripe_product: prod.id, stripe_price: price.id, courses, site, price: fmtMoney(price.unit_amount, price.currency), recurring: b.interval || null };
}

// {active: false|true, name, amount (new price, same lookup key)}
async function adminProductEdit(env, key, b) {
  const r = await stripe(env, "GET", "/prices?lookup_keys[]=" + encodeURIComponent(key) + "&expand[]=data.product");
  const p = r.data[0]; if (!p) throw err(404, "not_found", "No such product.");
  const out = { product: key };
  if (b.name || b.active !== undefined) { await stripe(env, "POST", "/products/" + p.product.id, { ...(b.name ? { name: String(b.name) } : {}), ...(b.active !== undefined ? { active: String(!!b.active) } : {}) }); Object.assign(out, { name: b.name, active: b.active }); }
  if (b.amount !== undefined) {
    if (!Number.isInteger(b.amount) || b.amount < 0) throw err(400, "bad_amount", "amount in pence.");
    const pf = { product: p.product.id, unit_amount: String(b.amount), currency: p.currency, lookup_key: key, transfer_lookup_key: "true" };
    if (p.recurring) pf["recurring[interval]"] = p.recurring.interval;
    const np = await stripe(env, "POST", "/prices", pf);
    await stripe(env, "POST", "/prices/" + p.id, { active: "false" });
    Object.assign(out, { old_price: fmtMoney(p.unit_amount, p.currency), new_price: fmtMoney(np.unit_amount, np.currency), stripe_price: np.id });
  }
  await env.JPAY.delete("cache:catalog"); await forgetPrices(env);
  return out;
}

// Create a promo code. {code, percent_off | amount_off(pence), courses:["b1"] | ["b1","driving"] | ["*"], sites:["education"],
//  max_redemptions, expires_at (ISO date), first_time_only, minimum_amount, duration ("once"|"forever"|"repeating" + months, for subscriptions), note}
// courses ["*"] (or none) = everything. Otherwise the code works only on products that unlock
// nothing outside those courses (so a B1 code works on the B1 course, not on the all-site pass).
async function adminPromo(env, b) {
  const code = String(b.code || "").toUpperCase();
  if (!/^[A-Z0-9_-]{3,40}$/.test(code)) throw err(400, "bad_code", "code: 3–40 letters, digits, - or _.");
  const pct = b.percent_off != null && b.percent_off !== "" ? Number(b.percent_off) : null, amt = b.amount_off != null && b.amount_off !== "" ? Number(b.amount_off) : null;
  if (!((pct > 0 && pct <= 100) || (Number.isInteger(amt) && amt > 0))) throw err(400, "bad_discount", "Give percent_off (1–100) or amount_off in pence.");
  const courses = splitCourses(Array.isArray(b.courses) ? b.courses.join(",") : (b.courses || "*"));
  const sites = (Array.isArray(b.sites) ? b.sites : []).filter((s) => SITE_RE.test(s));
  const whole = (!courses.length || courses.includes("*")) && !sites.length;
  const duration = ["once", "forever", "repeating"].includes(b.duration) ? b.duration : "once";
  const cf = { duration, name: String(b.label || b.note || code).slice(0, 40), "metadata[jaemi_courses]": courses.includes("*") || !courses.length ? "*" : courses.join(","), "metadata[jaemi_sites]": sites.join(",") || "*" };
  if (duration === "repeating") { const n = parseInt(b.duration_in_months, 10); if (!(n > 0 && n <= 36)) throw err(400, "bad_duration", "duration_in_months: 1–36."); cf.duration_in_months = String(n); }
  if (pct) cf.percent_off = String(pct); else { cf.amount_off = String(amt); cf.currency = (b.currency || "gbp").toLowerCase(); }
  if (!whole) {
    const r = await stripe(env, "GET", "/products?active=true&limit=100");
    const ids = r.data.filter((p) => p.metadata && p.metadata.jaemi_courses).filter((p) => {
      const pc = splitCourses(p.metadata.jaemi_courses), ps = p.metadata.jaemi_site || "education";
      const courseOk = courses.includes("*") || !courses.length || (!pc.includes("*") && pc.every((c) => courses.includes(c)));
      return courseOk && (!sites.length || sites.includes(ps));
    }).map((p) => p.id);
    if (!ids.length) throw err(400, "no_products", "No product matches these courses/sites yet. Create the product first.");
    // Course and site are checked by our own basket (promoLookup), the only place a code can be entered: Stripe's page
    // has no code box. So the coupon isn't tied to Stripe products, and a Chinese buyer's line can carry the Chinese
    // course name (Jaemi 24 Dec: one language all the way).
  }
  if (b.expires_at) { const t = Math.floor(Date.parse(b.expires_at) / 1000); if (!t || t * 1000 < Date.now()) throw err(400, "bad_date", "expires_at must be a future date like 2027-01-31."); cf.redeem_by = String(t); }
  const coupon = await stripe(env, "POST", "/coupons", cf);
  const pf = { coupon: coupon.id, code, "metadata[jaemi_courses]": cf["metadata[jaemi_courses]"], "metadata[jaemi_sites]": cf["metadata[jaemi_sites]"], "metadata[note]": String(b.note || "").slice(0, 200) };
  if (b.max_redemptions) pf.max_redemptions = String(parseInt(b.max_redemptions, 10));
  if (cf.redeem_by) pf.expires_at = cf.redeem_by;
  if (b.first_time_only) pf["restrictions[first_time_transaction]"] = "true";
  if (b.minimum_amount) { pf["restrictions[minimum_amount]"] = String(b.minimum_amount); pf["restrictions[minimum_amount_currency]"] = "gbp"; }
  const promo = await stripe(env, "POST", "/promotion_codes", pf);
  return { id: promo.id, code: promo.code, covers: whole ? "everything" : { courses: cf["metadata[jaemi_courses]"], sites: cf["metadata[jaemi_sites]"] }, discount: pct ? pct + "%" : fmtMoney(amt, cf.currency), duration, max_redemptions: promo.max_redemptions, expires_at: promo.expires_at ? new Date(promo.expires_at * 1000).toISOString() : null };
}

// One press sets a course up for sale. Safe to press again: each step that is already done is left as it is.
// {course, name, amount (pence), product?, promo?: {code, percent_off, expires_at}, gift?: true}
async function launchCourse(env, L, b, act) {
  const course = String(b.course || "");
  if (!COURSE_RE.test(course)) throw err(400, "bad_course", "Course id, e.g. b1.");
  if (!Number.isInteger(b.amount) || b.amount < 50) throw err(400, "bad_amount", "amount in pence, at least 50 (e.g. 1999 for £19.99).");
  const key = b.product || "course_" + course.replace(/-/g, "_");
  if (!/^[a-z0-9_]{2,60}$/.test(key)) throw err(400, "bad_product", "product is a lookup key like course_b1.");
  const steps = [], live = !String(env.STRIPE_SECRET_KEY || "").includes("_test_");
  const promos = (await adminPromoList(env)).promos.filter((x) => x.active);
  let promoPlan = null;
  if (b.promo && b.promo.code) {
    const code = String(b.promo.code).toUpperCase(), have = promos.find((x) => x.code === code);
    const pct = Number(b.promo.percent_off) || 0, off = Number.isInteger(b.promo.amount_off) ? b.promo.amount_off : 0;
    if (!((pct > 0 && pct <= 100 && !off) || (off > 0 && off < b.amount && !pct))) throw err(400, "bad_discount", "Give percent_off (1–100) or amount_off in pence (e.g. 500 for £5 off), not both.");
    const wantDisc = pct ? pct + "%" : fmtMoney(off, "gbp"), wantEnd = b.promo.expires_at ? String(b.promo.expires_at).slice(0, 10) : null;
    if (have) {
      // An existing code is only reused when it is exactly the same offer; anything else needs a new code name.
      // Exactly this one course (a site-wide or several-course code is a different offer), and the same end time to the second.
      const hc = have.covers === "*" ? ["*"] : splitCourses(have.covers), covers = hc.length === 1 && hc[0] === course && (!have.sites || have.sites === "*");
      const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(String(b.promo.expires_at || "")), endT = (x) => (x ? (dateOnly ? String(x).slice(0, 10) : Math.floor(Date.parse(x) / 1000)) : null);
      const diff = [have.discount !== wantDisc && `discount ${have.discount} (wanted ${wantDisc})`, !covers && `covers ${have.covers === "*" ? "every course" : have.covers} (wanted only ${course})`, endT(have.expires_at) !== endT(b.promo.expires_at) && `ends ${have.expires_at ? have.expires_at.slice(0, 10) : "never"} (wanted ${wantEnd || "never"})`, have.max && `limited to ${have.max} uses`, have.first_time_only && "first-time buyers only"].filter(Boolean);
      if (diff.length) throw err(409, "code_differs", `${code} already exists with a different offer: ${diff.join(", ")}. Nothing was changed. Use another code name, or switch the old code off first.`);
    }
    promoPlan = { code, have, pct, off };
  }
  // 1. product + price
  const ex = await stripe(env, "GET", "/prices?active=true&lookup_keys[]=" + encodeURIComponent(key));
  if (!ex.data.length) {
    const r = await adminProduct(env, { lookup_key: key, name: b.name || key, courses: [course], amount: b.amount, site: b.site || "education" });
    steps.push({ step: "product", done: "created", detail: r.price }); await L.log({ ...act, type: "product.created", target: key, data: r });
  } else if (ex.data[0].unit_amount !== b.amount || ex.data[0].recurring) {
    const r = await adminProductEdit(env, key, { amount: b.amount });
    steps.push({ step: "product", done: "price changed", detail: r.old_price + " to " + r.new_price }); await L.log({ ...act, type: "product.price", target: key, data: r });
  } else steps.push({ step: "product", done: "already", detail: fmtMoney(ex.data[0].unit_amount, ex.data[0].currency) });
  // 2. offer: paid, never a free beta
  const pv = (Array.isArray(b.preview) ? b.preview : String(b.preview || "").split(/[\s,;]+/)).map((e) => String(e).trim().toLowerCase()).filter(Boolean);
  if (pv.some((e) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) || pv.length > 20) throw err(400, "bad_preview", "Private preview: up to 20 member emails.");
  const cur = await offers(env), want = { mode: "paid", until: null, product: key, name: String(b.name || (cur[course] && cur[course].name) || "").slice(0, 80), ...(pv.length ? { preview: pv } : {}) };
  // The launch's public code is filled in by itself in the cart (admin can change or switch it off: PUT /admin/cart-code).
  const keepCC = promoPlan ? promoPlan.code : cur[course] && cur[course].cart_code;
  if (keepCC !== undefined && keepCC !== null) want.cart_code = keepCC;
  const label = "paid, " + key + (pv.length ? ", private preview for " + pv.length + (pv.length > 1 ? " people" : " person") : ", open to everyone");
  const same = cur[course] && cur[course].mode === "paid" && cur[course].product === key && previewList(cur[course]).join() === pv.join() && (cur[course].cart_code ?? null) === (want.cart_code ?? null);
  if (same) steps.push({ step: "offer", done: "already", detail: label });
  else { await L.setSetting({ k: "offers", v: { ...cur, [course]: want }, ...act }); steps.push({ step: "offer", done: "set", detail: label }); }
  // 3. public promo code (checked before anything changed, above)
  if (promoPlan) {
    const { code, have, pct, off } = promoPlan;
    if (have) {
      steps.push({ step: "promo", done: "already", detail: code + " " + have.discount + (have.expires_at ? ", ends " + have.expires_at.slice(0, 10) : "") });
    } else {
      const r = await adminPromo(env, { code, ...(pct ? { percent_off: pct } : { amount_off: off }), courses: [course], expires_at: b.promo.expires_at, note: "launch:" + course + ":public", label: b.promo.label || (pct ? pct + "% off" : fmtMoney(off, "gbp") + " off") });
      steps.push({ step: "promo", done: "created", detail: r.code + " " + r.discount + (r.expires_at ? ", ends " + r.expires_at.slice(0, 10) : "") }); await L.log({ ...act, type: "promo.created", target: r.code, data: r });
    }
  }
  // 4. private gift code: 100% off, one use, no end date. Shown here only; the audit log keeps the last 4 characters.
  let gift = null;
  if (b.gift) {
    const tag = "launch:" + course + ":gift", have = promos.find((x) => x.note === tag && x.used < (x.max || 1));
    if (have) { gift = have.code; steps.push({ step: "gift", done: "already", detail: "unused code kept" }); }
    else {
      const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", rnd = crypto.getRandomValues(new Uint8Array(10));
      const code = course.toUpperCase().replace(/[^A-Z0-9]/g, "") + "-GIFT-" + Array.from(rnd, (x) => abc[x % abc.length]).join("");
      const r = await adminPromo(env, { code, percent_off: 100, courses: [course], max_redemptions: 1, note: tag, label: "Gift" });
      gift = r.code; steps.push({ step: "gift", done: "created", detail: "100% off, one use, no end date" });
      await L.log({ ...act, type: "promo.created", target: "…" + code.slice(-4), data: { discount: "100%", max_redemptions: 1, private: true } });
    }
  }
  await L.log({ ...act, type: "course.launch", target: course, data: { live, steps } });
  return { ok: true, course, live, steps, gift_code: gift, terms_url: env.TERMS_URL || null };
}

async function adminPromoList(env) {
  const r = await stripe(env, "GET", "/promotion_codes?limit=100&expand[]=data.coupon");
  return { promos: r.data.map((p) => ({ id: p.id, code: p.code, active: p.active, covers: (p.metadata && p.metadata.jaemi_courses) || (p.coupon.metadata && p.coupon.metadata.jaemi_courses) || "*", sites: (p.metadata && p.metadata.jaemi_sites) || "*", note: (p.metadata && p.metadata.note) || "",
    discount: p.coupon.percent_off ? p.coupon.percent_off + "%" : fmtMoney(p.coupon.amount_off, p.coupon.currency), duration: p.coupon.duration, used: p.times_redeemed, max: p.max_redemptions, expires_at: p.expires_at ? new Date(p.expires_at * 1000).toISOString() : null,
    first_time_only: !!(p.restrictions && p.restrictions.first_time_transaction) })) };
}

// What reports.js needs from here (kept as a parameter so reports.js has no circular import).
const deps = { stripe: (...a) => stripe(...a), applySession: (...a) => applySession(...a), paidStatus, fmtMoney: (...a) => fmtMoney(...a) };

/* ---------------- Stripe ---------------- */

async function stripe(env, method, path, form, opt = {}) {
  if (!env.STRIPE_SECRET_KEY) throw err(503, "not_configured", "Payments are not switched on yet.");
  if (/^pk_/.test(String(env.STRIPE_SECRET_KEY).trim())) throw err(503, "wrong_stripe_key", "STRIPE_SECRET_KEY holds the publishable key (pk_…). Paste the Secret key (sk_live_…) instead.");
  const init = { method, headers: { authorization: "Bearer " + String(env.STRIPE_SECRET_KEY).trim(), "stripe-version": "2024-06-20" } };
  if (opt.idem && method === "POST") init.headers["idempotency-key"] = String(opt.idem).slice(0, 255);
  if (form) {
    const f = new URLSearchParams(); for (const [k, v] of Object.entries(form)) if (v !== undefined && v !== null) f.append(k, String(v));
    init.body = f; init.headers["content-type"] = "application/x-www-form-urlencoded";
  }
  const r = await fetch(STRIPE + path, init);
  const j = await r.json();
  if (!r.ok) throw err(r.status >= 500 ? 502 : 400, "stripe_" + ((j.error && j.error.code) || "error"), (j.error && j.error.message) || "Payment provider error.");
  return j;
}

/* ---------------- Firebase ID token check ---------------- */

async function requireUser(req, env) {
  const h = req.headers.get("authorization") || "";
  const tok = h.startsWith("Bearer ") ? h.slice(7).trim() : "";
  if (!tok) throw err(401, "sign_in", "Please sign in to Jaemi Member.");
  return verifyFirebaseToken(tok, env.FIREBASE_PROJECT || "jaemi-member", (u) => fetch(u, { cf: { cacheTtl: 3600 } }));
}

let jwksCache = { at: 0, keys: null };
export async function verifyFirebaseToken(tok, project, getter, now = Date.now()) {
  const parts = tok.split(".");
  if (parts.length !== 3) throw err(401, "bad_token", "Please sign in again.");
  let head, pay;
  try { head = JSON.parse(b64urlText(parts[0])); pay = JSON.parse(b64urlText(parts[1])); } catch { throw err(401, "bad_token", "Please sign in again."); }
  if (head.alg !== "RS256" || !head.kid) throw err(401, "bad_token", "Please sign in again.");
  const s = now / 1000;
  if (pay.aud !== project || pay.iss !== "https://securetoken.google.com/" + project || !pay.sub || pay.exp < s - 30 || pay.iat > s + 300)
    throw err(401, "bad_token", "Please sign in again.");
  if (!jwksCache.keys || now - jwksCache.at > 3600e3) { const r = await getter(JWKS); jwksCache = { at: now, keys: (await r.json()).keys }; }
  const jwk = jwksCache.keys.find((k) => k.kid === head.kid);
  if (!jwk) throw err(401, "bad_token", "Please sign in again.");
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64urlBytes(parts[2]), enc(parts[0] + "." + parts[1]));
  if (!ok) throw err(401, "bad_token", "Please sign in again.");
  const verified = !!pay.email_verified || !!(pay.firebase && pay.firebase.sign_in_provider === "google.com");
  return { uid: pay.sub, email: pay.email || null, verified };
}

/* ---------------- helpers ---------------- */

function safeReturn(env, r) {
  const hosts = (env.RETURN_HOSTS || "jaemispace.com,www.jaemispace.com,jaemi.uk,www.jaemi.uk").split(",").map((x) => x.trim());
  try { const u = new URL(r); if (u.protocol === "https:" && hosts.includes(u.hostname)) { u.hash = ""; u.searchParams.delete("paid"); return u.href; } } catch {}
  return "https://jaemispace.com/education/";
}

function corsHeaders(req, env) {
  const o = req.headers.get("origin") || "";
  const allowed = (env.ALLOWED_ORIGINS || DEF_ORIGINS).split(",").map((x) => x.trim());
  const h = { "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS", "access-control-allow-headers": "authorization,content-type,idempotency-key,x-jaemi-mock-pass,x-jaemi-tester,x-jaemi-test-gone,x-jaemi-ms,x-jaemi-attempt,x-jaemi-lesson,x-jaemi-context,x-jaemi-speech-token", "access-control-expose-headers": "content-disposition", "access-control-max-age": "86400", vary: "Origin" };
  if (allowed.includes(o)) h["access-control-allow-origin"] = o;
  return h;
}

export const splitCourses = (s) => [...new Set(String(s || "").split(",").map((x) => x.trim().toLowerCase()).filter((x) => x === "*" || COURSE_RE.test(x)))];
const fmtMoney = (n, cur) => (n == null ? null : new Intl.NumberFormat("en-GB", { style: "currency", currency: (cur || "gbp").toUpperCase() }).format(n / 100));
const typeFor = (f) => (/\.json$/i.test(f) ? "application/json" : /\.html?$/i.test(f) ? "text/html; charset=utf-8" : /\.js$/i.test(f) ? "text/javascript" : /\.mp3$/i.test(f) ? "audio/mpeg" : /\.(png|jpe?g|webp)$/i.test(f) ? "image/" + f.split(".").pop().toLowerCase().replace("jpg", "jpeg") : "application/octet-stream");
const json = (o, status = 200, headers = {}) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers } });
const err = (status, code, message) => Object.assign(new Error(message), { status, code });
async function body(req) { try { return await req.json(); } catch { throw err(400, "bad_json", "Send JSON."); } }
const enc = (s) => new TextEncoder().encode(s);
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
function timingSafeEq(a, b) { a = String(a); b = String(b); let d = a.length ^ b.length; for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0); return d === 0; }
function b64urlBytes(s) { s = s.replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); }
const b64urlText = (s) => new TextDecoder().decode(b64urlBytes(s));
