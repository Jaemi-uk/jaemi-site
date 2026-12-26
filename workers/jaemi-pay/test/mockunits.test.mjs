// Jaemi 26 Dec 15:46: a mock that has started must never go silent because the free AI allowance ran out, and learners
// never see a technical limit. Start reserves the whole mock's free-AI units; lesson help has its own pool.
import test from "node:test";
import assert from "node:assert/strict";
import { token, makeEnv, caller } from "./harness.mjs";

const d = new Date().toISOString().slice(0, 10);
function setup(extra = {}) {
  const env = makeEnv({ WAI_UNITS_MOCK: "900", WAI_UNITS_HELP: "60", WAI_UNITS_DAY: "9000", WAI_UNITS_PER_MOCK: "300", WAI_MOCK_FINISH_BUFFER: "300", TURNS_PER_DAY_FREE: "400", REPORTS_PER_DAY_FREE: "20", ...extra });
  const call = caller(env), L = env._ledger.inst;
  // A free-AI reply with real token counts: turns about 13 units, reports about 40, help about 5 (test 2's measured sizes).
  env.AI.run = async (m, input) => {
    const js = input.response_format.json_schema, pr = (js.schema || js).properties;
    const rep = !!pr.topic, help = !!pr.pattern, check = !!pr.verdict;
    const body = rep ? { topic: { grade: "C", why_zh: "內容一般。", flags: [] }, conversation: { grade: "C", why_zh: "對話一般。", flags: [] }, summary_zh: "整體一般。", corrections: [], fixes: [], model_answers: [] }
      : help ? { refuse: false, en: "I take the bus.", zh: "我搭巴士。", pattern: "I take ___.", tip: "t" } : check ? { verdict: "ok", missing: "", note: "" }
      : { open: "none", own: "Why is that?", line: "none", action: "follow_up", relevance: "on_topic", concern: false, issue: "", asked_examiner: false, say: "Why is that?" };
    return { choices: [{ message: { content: JSON.stringify(body) }, finish_reason: "stop" }], usage: rep ? { prompt_tokens: 2400, completion_tokens: 680 } : help || check ? { prompt_tokens: 330, completion_tokens: 80 } : { prompt_tokens: 1200, completion_tokens: 75 } };
  };
  return { env, call, L };
}
const units = (L, pool) => L.peek({ key: `waiu:${pool}:${d}` }).n;
async function learner(call, uid, ip) {
  const t = await token(uid, uid + "@example.com"), h = { "cf-connecting-ip": ip };
  const start = await call("POST", "/v1/mock/start", { auth: t, json: { course: "b1" }, headers: h });
  const mh = { ...h, "x-jaemi-mock-pass": start.body.mock_pass };
  return {
    start, t,
    turn: () => call("POST", "/v1/examiner/turn", { auth: t, json: { course: "b1", said: "I like cooking with my family because it is fun", phase: 1, history: [{ r: "e", p: 1, t: "Why do you like cooking?" }] }, headers: mh }),
    report: () => call("POST", "/v1/examiner/report", { auth: t, json: { course: "b1", history: [{ r: "e", t: "Hello" }, { r: "c", t: "Hi, I like cooking." }] }, headers: mh }),
    help: () => call("POST", "/v1/lesson/help", { auth: t, json: { course: "b1", lesson: "l3", lang: "en", ask: "How do I say I take the bus " + Math.random() }, headers: h }),
  };
}

test("Start reserves the whole mock's units; when the pool can't hold another whole mock, Start says so BEFORE the mock begins", async () => {
  const { env, call, L } = setup();
  await call("PUT", "/v1/admin/guard", { auth: env.ADMIN_KEY, json: { turnstile: false, mocks: { free: { day: 5, month: 9 } }, ip_mocks_per_day: 50, confirm_raise_cap: true } });
  const a = await learner(call, "mu1", "198.51.100.31"), b = await learner(call, "mu2", "198.51.100.32");
  assert.equal(a.start.status, 200); assert.equal(b.start.status, 200);
  assert.equal(units(L, "mock"), 600, "two whole mocks reserved");
  const c = await learner(call, "mu3", "198.51.100.33");
  assert.equal(c.start.status, 503); assert.equal(c.start.body.error, "free_ai_full"); // 900 > 900 - 300 buffer
  assert.doesNotMatch(c.start.body.message, /quota|unit|neuron|cloudflare|limit/i, "no technical words for the learner");
});

test("a started mock finishes even when its use goes past its reservation and other learners are using lesson help", async () => {
  const { env, call, L } = setup();
  await call("PUT", "/v1/admin/guard", { auth: env.ADMIN_KEY, json: { turnstile: false, mocks: { free: { day: 5, month: 9 } }, ip_mocks_per_day: 50, confirm_raise_cap: true } });
  const a = await learner(call, "mu4", "198.51.100.34"), b = await learner(call, "mu5", "198.51.100.35");
  assert.equal(a.start.status, 200); assert.equal(b.start.status, 200);
  // Others use lesson help until its own pool is full: it never touches the mock pool.
  const helpers = await Promise.all(["h1", "h2", "h3"].map((u, i) => learner(call, u, "198.51.100.4" + i)));
  let helpOk = 0; for (let k = 0; k < 6; k++) for (const h of helpers) if ((await h.help()).status === 200) helpOk++;
  assert.ok(helpOk >= 1); assert.ok(units(L, "help") <= 60);
  // Learner A: 25 turns (more than a real mock) and the report: every call answered by the AI, none refused.
  for (let k = 0; k < 25; k++) { const r = await a.turn(); assert.equal(r.status, 200, JSON.stringify(r.body)); }
  const rep = await a.report(); assert.equal(rep.status, 200, JSON.stringify(rep.body));
  assert.ok(units(L, "mock") <= 900, "never past the mock pool: " + units(L, "mock"));
  // Learner B, started at the same time, still finishes too.
  for (let k = 0; k < 16; k++) assert.equal((await b.turn()).status, 200);
  assert.equal((await b.report()).status, 200);
  assert.ok(units(L, "mock") <= 900, "never past the mock pool: " + units(L, "mock"));
});

test("what a mock didn't use goes back to the day's pool once it ends (report or leaving)", async () => {
  const { env, call, L } = setup();
  await call("PUT", "/v1/admin/guard", { auth: env.ADMIN_KEY, json: { turnstile: false, mocks: { free: { day: 5, month: 9 } }, ip_mocks_per_day: 50, confirm_raise_cap: true } });
  const a = await learner(call, "mu6", "198.51.100.36");
  await a.turn(); await a.turn();
  assert.equal(units(L, "mock"), 300, "reserved, used from the reservation");
  await a.report();
  const used = units(L, "mock");
  assert.ok(used < 100 && used > 0, "only the real use stays booked: " + used);
});
