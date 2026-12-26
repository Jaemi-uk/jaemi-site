// Answer check: POST /v1/lesson/check — signed-in only, shares the helper's monthly cap, own per-learner daily cap.
import test from "node:test";
import assert from "node:assert/strict";
import { token, makeEnv, caller, lastAI, aiReplies } from "./harness.mjs";

const env = makeEnv({ HELP_CALLS_PER_MONTH: "100", CHECK_PER_DAY_FREE: "3" });
const call = caller(env);
const C = (t, json) => call("POST", "/v1/lesson/check", { auth: t, json });
const H = (t, json) => call("POST", "/v1/lesson/help", { auth: t, json });
const chk = (said) => ({ course: "b1", lesson: "c5", q: "How long have you liked this singer?", said, lang: "zh-HK" });

test("answer check: sign-in needed, bad input refused, Haiku low effort, verdict shape, cached repeat", async () => {
  assert.equal((await call("POST", "/v1/lesson/check", { json: chk("since school") })).status, 401);
  const t = await token("c1", "c1@example.com");
  assert.equal((await C(t, chk(""))).status, 400);
  assert.equal((await C(t, { ...chk("x"), q: "" })).status, 400);
  const n = lastAI.length, g = env.AI.calls.length;
  const r = await C(t, chk("Since I was at school."));
  assert.equal(r.status, 200); assert.deepEqual(r.body, { verdict: "ok", missing: "", note: "" });
  // free learner: free AI only, never Claude (26 Dec)
  assert.equal(lastAI.length, n); assert.equal(env.AI.calls.length, g + 1);
  const again = await C(t, chk("since i was at SCHOOL"));
  assert.equal(again.body.cached, true); assert.equal(env.AI.calls.length, g + 1);
  // paying learner: Claude Haiku at low effort
  await call("POST", "/v1/admin/grant", { auth: env.ADMIN_KEY, json: { uid: "c1p", courses: ["b1"] } });
  assert.equal((await C(await token("c1p", "c1p@example.com"), chk("Since I left school."))).status, 200);
  const sent = lastAI[n].body;
  assert.equal(sent.model, "claude-haiku-5-5"); assert.equal(sent.max_tokens, 300); assert.equal(sent.output_config.effort, "low");
});

test("answer check: per-learner daily cap stops AI calls (429 check_daily_limit), other learners unaffected", async () => {
  const t = await token("c2", "c2@example.com");
  for (let i = 0; i < 3; i++) assert.equal((await C(t, chk("answer " + i))).status, 200);
  const n = lastAI.length;
  const over = await C(t, chk("answer 9"));
  assert.equal(over.status, 429); assert.equal(over.body.error, "check_daily_limit");
  assert.equal(lastAI.length, n, "no AI call once the daily cap is reached");
  // the check's daily cap doesn't use up the helper's daily questions
  assert.equal((await H(t, { course: "b1", lesson: "l1", ask: "how do I say hello", lang: "zh-HK" })).status, 200);
  const t2 = await token("c3", "c3@example.com");
  assert.equal((await C(t2, chk("another learner"))).status, 200);
});

test("answer check: shares the helper's monthly cap (429 check_monthly_limit, no AI call)", async () => {
  const t = await token("c4", "c4@example.com");
  env.HELP_CALLS_PER_MONTH = "6"; // used so far this month: c1 1 + c2 3 + help 1 + c3 1 = 6
  try {
    const n = lastAI.length;
    const r = await C(t, chk("month full"));
    assert.equal(r.status, 429); assert.equal(r.body.error, "check_monthly_limit"); assert.equal(lastAI.length, n);
    const h = await H(t, { course: "b1", lesson: "l1", ask: "month full help", lang: "zh-HK" });
    assert.equal(h.status, 429); assert.equal(h.body.error, "help_monthly_limit");
  } finally { env.HELP_CALLS_PER_MONTH = "100"; }
});

test("answer check: bad AI output -> 503, part keeps missing + note", async () => {
  const t = await token("c5", "c5@example.com");
  const keep = aiReplies.check;
  try {
    aiReplies.check = { verdict: "part", missing: "why you came", note: "講埋點解嚟英國。" };
    const r = await C(t, { ...chk("two years"), q: "How long have you lived here, and why did you come?" });
    assert.deepEqual(r.body, { verdict: "part", missing: "why you came", note: "講埋點解嚟英國。" });
    aiReplies.check = { verdict: "maybe", missing: "", note: "" };
    assert.equal((await C(t, chk("odd reply"))).status, 503);
  } finally { aiReplies.check = keep; }
});
