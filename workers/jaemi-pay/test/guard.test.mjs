// Mock exam status, AI examiner warnings and the abuse guard (Turnstile, mock caps, IP caps, blocks, alerts).
import test from "node:test";
import assert from "node:assert/strict";
import { token, makeEnv, caller, lastAI } from "./harness.mjs";

const env = makeEnv({ TURNS_PER_DAY_FREE: "40" });
const call = caller(env);
const ADMIN = env.ADMIN_KEY;
const A = (method, path, json) => call(method, path, { auth: ADMIN, json });
const L = env._ledger;
const day = (n = 0) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
const realGuard = () => L.db.prepare("DELETE FROM settings WHERE k = 'guard'").run();
const hooks = () => (globalThis.hooks || []);
env.REPORT_WEBHOOK_URL = "https://hooks.example/alerts";

test("mock status: full, limited (fallback AI), simple, with resets_at and the voice flag", async () => {
  const t = await token("s1", "s1@example.com");
  let s = (await call("GET", "/v1/mock/status", { auth: t })).body;
  assert.equal(s.ai, "full"); assert.equal(s.resets_at, null); assert.equal(s.tts, false); assert.equal(s.tier, "free"); assert.equal(s.can_start, true);
  assert.equal(s.turns_left, 40); assert.equal(s.reports_left, 1); assert.equal(s.turnstile_site_key, null);
  // no Anthropic key: Gemma (second in the chain) -> limited
  const key = env.ANTHROPIC_API_KEY; delete env.ANTHROPIC_API_KEY;
  try { s = (await call("GET", "/v1/mock/status", { auth: t })).body; assert.equal(s.ai, "limited"); } finally { env.ANTHROPIC_API_KEY = key; }
  // free Haiku cap used up and Gemma marked used up -> simple until tomorrow
  await A("PUT", "/v1/admin/ai-config", { overflow_calls_per_month: 0 });
  L.db.prepare("INSERT INTO counters (k, n, exp) VALUES (?, 1, '9999')").run("wai:out:" + day());
  s = (await call("GET", "/v1/mock/status", { auth: t })).body;
  assert.equal(s.ai, "simple"); assert.equal(s.reason, "free_daily_allowance"); assert.match(s.resets_at, /T00:00:00.000Z$/);
  L.db.prepare("DELETE FROM counters WHERE k LIKE 'wai:out:%'").run();
  s = (await call("GET", "/v1/mock/status", { auth: t })).body; assert.equal(s.ai, "limited");
  // voice on with a key and room under the caps
  env.AZURE_SPEECH_KEY = "az-test";
  try { assert.equal((await call("GET", "/v1/mock/status", { auth: t })).body.tts, true); } finally { delete env.AZURE_SPEECH_KEY; }
  await A("PUT", "/v1/admin/ai-config", { overflow_calls_per_month: 6000, confirm_raise_cap: true });
});

test("AI examiner warnings: 70% and 80% of the free Haiku cap, once each; simple examiner alert once a day", async () => {
  globalThis.hooks = [];
  const used = (await A("GET", "/v1/admin/ai-config")).body.usage.overflow_calls;
  await A("PUT", "/v1/admin/ai-config", { overflow_calls_per_month: used + 10 });
  const cap = used + 10, line70 = Math.floor(cap * 0.7), line80 = Math.floor(cap * 0.8);
  const t = await token("s2", "s2@example.com");
  for (let i = used; i < cap; i++) assert.equal((await call("POST", "/v1/examiner/turn", { auth: t, json: { said: "hello " + i } })).status, 200);
  const ovf = hooks().filter((h) => /Claude/.test(h.text) || /overflow|free AI/i.test(h.text));
  assert.equal(ovf.length, (used < line70 ? 1 : 0) + (used < line80 ? 1 : 0), JSON.stringify(hooks().map((h) => h.text)));
  // cap reached -> Gemma; Gemma used up -> simple examiner -> one alert today, not two
  const run = env.AI.run; env.AI.run = async () => { throw new Error("4006: you have used up your daily free allocation of 10,000 neurons"); };
  try {
    const n0 = hooks().length;
    assert.equal((await call("POST", "/v1/examiner/turn", { auth: t, json: { said: "x" } })).body.error, "free_ai_used_up");
    assert.equal((await call("POST", "/v1/examiner/turn", { auth: t, json: { said: "y" } })).body.error, "free_ai_used_up");
    const simple = hooks().slice(n0).filter((h) => /simple \(non-AI\)/.test(h.text));
    assert.equal(simple.length, 1);
  } finally { env.AI.run = run; L.db.prepare("DELETE FROM counters WHERE k LIKE 'wai:out:%'").run(); }
  await A("PUT", "/v1/admin/ai-config", { overflow_calls_per_month: 6000, confirm_raise_cap: true });
});

test("abuse guard: robot check at mock start, mock pass on every call, free 1 a day / 3 a month", async () => {
  realGuard();
  env.TURNSTILE_SECRET_KEY = "1x0000000000000000000000000000000AA"; env.TURNSTILE_SITE_KEY = "1x00000000000000000000AA";
  try {
    const t = await token("g1", "g1@example.com");
    const st = (await call("GET", "/v1/mock/status", { auth: t })).body;
    assert.equal(st.robot_check, true); assert.equal(st.turnstile_site_key, "1x00000000000000000000AA"); assert.equal(st.mocks_left_today, 1); assert.equal(st.mocks_left_month, 3);
    assert.equal((await call("POST", "/v1/mock/start", { auth: t, json: {} })).body.error, "robot_check_needed");
    assert.equal((await call("POST", "/v1/mock/start", { auth: t, json: { turnstile: "bad" } })).body.error, "robot_check_failed");
    assert.equal((await A("GET", "/v1/admin/audit?type=guard.robot_check_failed")).body.events.length, 1);
    // examiner without a started mock
    assert.equal((await call("POST", "/v1/examiner/turn", { auth: t, json: { said: "hi" } })).body.error, "mock_pass_needed");
    const s = await call("POST", "/v1/mock/start", { auth: t, json: { turnstile: "ok-token" } });
    assert.equal(s.status, 200, JSON.stringify(s.body)); assert.equal(s.body.mocks_left_today, 0); assert.equal(s.body.mocks_left_month, 2);
    assert.equal(globalThis.turnstile.at(-1).secret, env.TURNSTILE_SECRET_KEY); assert.equal(globalThis.turnstile.at(-1).ip, "203.0.113.9");
    const pass = { "x-jaemi-mock-pass": s.body.mock_pass };
    assert.equal((await call("POST", "/v1/examiner/turn", { auth: t, json: { said: "hi" }, headers: pass })).status, 200);
    assert.equal((await call("POST", "/v1/examiner/turn", { auth: t, json: { said: "hi" }, headers: { "x-jaemi-mock-pass": "f".repeat(64) } })).body.error, "mock_pass_needed");
    // someone else's pass doesn't work
    const t2 = await token("g2", "g2@example.com");
    assert.equal((await call("POST", "/v1/examiner/turn", { auth: t2, json: { said: "hi" }, headers: pass })).body.error, "mock_pass_needed");
    // second mock today -> daily limit; status says so
    const r = await call("POST", "/v1/mock/start", { auth: t, json: { turnstile: "ok-token" } });
    assert.equal(r.status, 429); assert.equal(r.body.error, "daily_limit");
    const st2 = (await call("GET", "/v1/mock/status", { auth: t })).body; assert.equal(st2.can_start, false); assert.equal(st2.why_not, "daily_limit");
    // month: 3 free mocks
    L.db.prepare("UPDATE counters SET n = 3 WHERE k = ?").run(`mock:mon:g1:${day().slice(0, 7)}`);
    L.db.prepare("DELETE FROM counters WHERE k = ?").run(`mock:day:g1:${day()}`);
    assert.equal((await call("POST", "/v1/mock/start", { auth: t, json: { turnstile: "ok-token" } })).body.error, "monthly_limit");
    // a paying learner: 10 a day
    await A("POST", "/v1/admin/grant", { uid: "g3", courses: ["b1"] });
    const t3 = await token("g3", "g3@example.com");
    for (let i = 0; i < 10; i++) assert.equal((await call("POST", "/v1/mock/start", { auth: t3, json: { turnstile: "ok-token" }, headers: { "cf-connecting-ip": "198.51.100.3" } })).status, 200);
    assert.equal((await call("POST", "/v1/mock/start", { auth: t3, json: { turnstile: "ok-token" }, headers: { "cf-connecting-ip": "198.51.100.3" } })).body.error, "daily_limit");
    // voice needs the pass too
    assert.equal((await call("POST", "/v1/mock/tts", { auth: t3, json: { text: "Hello" } })).body.error, "mock_pass_needed");
  } finally { delete env.TURNSTILE_SECRET_KEY; delete env.TURNSTILE_SITE_KEY; }
});

test("abuse guard: 6 free mocks per IP per day across accounts; alert when one IP has more than 3 accounts", async () => {
  globalThis.hooks = [];
  const ip = { "cf-connecting-ip": "192.0.2.77" };
  for (let i = 0; i < 6; i++) {
    const t = await token("ip" + i, `ip${i}@example.com`);
    assert.equal((await call("POST", "/v1/mock/start", { auth: t, json: {}, headers: ip })).status, 200);
  }
  const ipAlerts = hooks().filter((h) => /one IP/.test(h.text));
  assert.equal(ipAlerts.length, 1, "alert once a day, at the 4th account");
  const t7 = await token("ip7", "ip7@example.com");
  const r = await call("POST", "/v1/mock/start", { auth: t7, json: {}, headers: ip });
  assert.equal(r.status, 429); assert.equal(r.body.error, "ip_daily_limit");
  assert.equal((await call("GET", "/v1/mock/status", { auth: t7, headers: ip })).body.why_not, "ip_daily_limit");
  // another network is fine
  assert.equal((await call("POST", "/v1/mock/start", { auth: t7, json: {}, headers: { "cf-connecting-ip": "192.0.2.78" } })).status, 200);
});

test("abuse guard: account hitting a cap 3 days in a row -> one alert; admin top users, block and unblock", async () => {
  globalThis.hooks = [];
  const t = await token("streak", "streak@example.com"); await call("GET", "/v1/me", { auth: t });
  for (const n of [1, 2]) L.db.prepare("INSERT INTO counters (k, n, exp) VALUES (?, 1, '9999')").run(`hit:streak:${day(n)}`);
  assert.equal((await call("POST", "/v1/mock/start", { auth: t, json: {} })).status, 200);
  assert.equal((await call("POST", "/v1/mock/start", { auth: t, json: {} })).status, 429);
  assert.equal((await call("POST", "/v1/mock/start", { auth: t, json: {} })).status, 429);
  const streak = hooks().filter((h) => /days in a row/.test(h.text));
  assert.equal(streak.length, 1); assert.match(streak[0].text, /streak@example.com/);
  // admin view
  const g = (await A("GET", "/v1/admin/guard")).body;
  assert.equal(g.config.mocks.free.month, 3); assert.equal(g.config.ip_mocks_per_day, 6);
  const row = g.users.find((u) => u.uid === "streak"); assert.ok(row); assert.equal(row.mocks_month, 1); assert.equal(row.email, "streak@example.com"); assert.equal(row.hit_days, 3);
  assert.ok(g.busy_ips.some((x) => x.accounts >= 6));
  // block -> 403 everywhere in the mock; viewer can't block; unblock restores
  const viewer = (await A("POST", "/v1/admin/staff", { name: "Viv", role: "viewer" })).body.key;
  assert.equal((await call("POST", "/v1/admin/guard/block", { auth: viewer, json: { uid: "streak" } })).status, 403);
  assert.equal((await A("POST", "/v1/admin/guard/block", { uid: "streak", reason: "script" })).body.blocked, true);
  assert.equal((await call("POST", "/v1/mock/start", { auth: t, json: {} })).body.error, "account_blocked");
  assert.equal((await call("GET", "/v1/mock/status", { auth: t })).body.why_not, "account_blocked");
  assert.equal((await A("GET", "/v1/admin/guard")).body.users.find((u) => u.uid === "streak").blocked, true);
  assert.equal((await A("GET", "/v1/admin/audit?type=member.blocked")).body.events[0].target, "streak");
  await A("POST", "/v1/admin/guard/unblock", { uid: "streak" });
  assert.notEqual((await call("GET", "/v1/mock/status", { auth: t })).body.why_not, "account_blocked");
  assert.notEqual((await call("POST", "/v1/mock/start", { auth: t, json: {} })).body.error, "account_blocked");
});

test("abuse guard settings: raising a cap or switching a check off needs the tick; bad values refused", async () => {
  assert.equal((await A("PUT", "/v1/admin/guard", { mocks: { free: { month: 10 } } })).status, 409);
  assert.equal((await A("PUT", "/v1/admin/guard", { turnstile: false })).status, 409);
  assert.equal((await A("PUT", "/v1/admin/guard", { ip_mocks_per_day: -1 })).status, 400);
  assert.equal((await A("PUT", "/v1/admin/guard", { mocks: { free: { month: 2 } } })).body.config.mocks.free.month, 2, "lowering is fine");
  assert.equal((await A("PUT", "/v1/admin/guard", { mocks: { free: { month: 3 } }, confirm_raise_cap: true })).body.config.mocks.free.month, 3);
  const ev = (await A("GET", "/v1/admin/audit?type=settings.changed")).body.events.filter((e) => e.target === "guard");
  assert.equal(ev.length, 2);
});

test("bot check: AI crawlers and scripts are refused on mock and paid content routes", async () => {
  const t = await token("b1", "b1@example.com");
  for (const ua of ["Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)", "ClaudeBot/1.0", "python-requests/2.32", "curl/8.5.0", ""]) {
    assert.equal((await call("POST", "/v1/mock/start", { auth: t, json: {}, headers: { "user-agent": ua } })).body.error, "bot_blocked", ua);
    assert.equal((await call("GET", "/v1/content/b1/lessons.json", { auth: t, headers: { "user-agent": ua } })).body.error, "bot_blocked", ua);
  }
  assert.notEqual((await call("POST", "/v1/mock/start", { auth: t, json: {}, headers: { "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1" } })).body.error, "bot_blocked");
});

test("examiner voices: new defaults, admin can change them", async () => {
  const s = (await A("GET", "/v1/admin/setup")).body.media.tts_voices;
  assert.equal(s.m, "en-GB-RyanNeural"); assert.equal(s.f, "en-GB-SoniaNeural");
  assert.equal((await A("PUT", "/v1/admin/features", { tts_voices: { m: "bad voice" } })).status, 400);
  await A("PUT", "/v1/admin/features", { tts_voices: { m: "en-GB-ThomasNeural" } });
  assert.equal((await A("GET", "/v1/admin/setup")).body.media.tts_voices.m, "en-GB-ThomasNeural");
  assert.equal(lastAI.length >= 0, true);
});

test("admin APIs hub: every API listed with on/off, use and what it still needs", async () => {
  const r = (await A("GET", "/v1/admin/apis")).body;
  const ids = r.apis.map((a) => a.id);
  for (const id of ["pay", "enrol", "content", "mock", "examiner", "voice", "video", "reports", "admin"]) assert.ok(ids.includes(id), id);
  const voice = r.apis.find((a) => a.id === "voice"); assert.equal(voice.on, false); assert.deepEqual(voice.needs, ["AZURE_SPEECH_KEY"]);
  assert.equal(r.apis.find((a) => a.id === "examiner").on, true);
});

test("voice per learner a day: 3,000 characters for free and paid unless TTS_CHARS_PER_DAY_PAID is set", async () => {
  const { ttsDayLimit } = await import("../src/media.js");
  assert.equal(ttsDayLimit({}, false), 3000); assert.equal(ttsDayLimit({}, true), 3000);
  assert.equal(ttsDayLimit({ TTS_CHARS_PER_DAY_PAID: "8000" }, true), 8000);
});

test("each finished mock logs its measured AI cost and voice characters", async () => {
  await A("PUT", "/v1/admin/guard", { turnstile: false, confirm_raise_cap: true });
  await A("POST", "/v1/admin/grant", { uid: "mm1", courses: ["b1"] });
  const t = await token("mm1", "mm1@example.com");
  const s = await call("POST", "/v1/mock/start", { auth: t, json: {}, headers: { "cf-connecting-ip": "198.51.100.77" } });
  assert.equal(s.status, 200, JSON.stringify(s.body));
  const h = { "x-jaemi-mock-pass": s.body.mock_pass };
  for (let i = 0; i < 2; i++) assert.equal((await call("POST", "/v1/examiner/turn", { auth: t, json: { said: "I like cooking", phase: 1 }, headers: h })).status, 200);
  const r = await call("POST", "/v1/examiner/report", { auth: t, json: { history: [{ r: "e", t: "Hello" }, { r: "c", t: "Hi" }] }, headers: h });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const ev = (await A("GET", "/v1/admin/audit?type=mock.measured&target=mm1")).body.events[0];
  assert.ok(ev, "mock.measured logged");
  // harness: 1000 in + 100 out tokens per call. 2 Haiku turns ($0.00015 each) + 1 Sonnet report ($0.003) = $0.0033
  assert.equal(ev.data.ai_usd, 0.0033); assert.equal(ev.data.tier, "paid");
});

test("a mock that failed or was left at the start is given back; a real mock is not; status shows voice left", async () => {
  await A("PUT", "/v1/admin/guard", { turnstile: false, confirm_raise_cap: true });
  const t = await token("cx1", "cx1@example.com");
  const ip = { "cf-connecting-ip": "198.51.100.88" };
  const start = async () => (await call("POST", "/v1/mock/start", { auth: t, json: {}, headers: ip })).body;
  let s = await start(); assert.ok(s.mock_pass, JSON.stringify(s)); assert.equal(s.mocks_left_today, 0);
  const c = await call("POST", "/v1/mock/cancel", { auth: t, json: {}, headers: { ...ip, "x-jaemi-mock-pass": s.mock_pass } });
  assert.equal(c.body.refunded, true); assert.equal(c.body.mocks_left_today, 1);
  // the pass has ended, and a second cancel can't give back twice
  assert.equal((await call("POST", "/v1/mock/cancel", { auth: t, json: {}, headers: { ...ip, "x-jaemi-mock-pass": s.mock_pass } })).status, 403);
  assert.equal((await call("POST", "/v1/examiner/turn", { auth: t, json: { said: "hi" }, headers: { "x-jaemi-mock-pass": s.mock_pass } })).body.error, "mock_pass_needed");
  // a real mock (report made) stays counted
  s = await start(); const h = { ...ip, "x-jaemi-mock-pass": s.mock_pass };
  assert.equal((await call("POST", "/v1/examiner/report", { auth: t, json: { history: [{ r: "e", t: "Hello" }] }, headers: h })).status, 200);
  const c2 = await call("POST", "/v1/mock/cancel", { auth: t, json: {}, headers: h });
  assert.equal(c2.body.refunded, false); assert.equal(c2.body.mocks_left_today, 0);
  const st = (await call("GET", "/v1/mock/status", { auth: t })).body;
  assert.equal(typeof st.voice_chars_left, "number");
});
