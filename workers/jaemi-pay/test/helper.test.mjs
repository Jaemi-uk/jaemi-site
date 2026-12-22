// Lesson helper: POST /v1/lesson/help — signed-in only, cheapest model, cached, per-learner and monthly caps.
import test from "node:test";
import assert from "node:assert/strict";
import { token, makeEnv, caller, lastAI, aiReplies } from "./harness.mjs";

const env = makeEnv({ HELP_CALLS_PER_MONTH: "5" });
const call = caller(env);
const H = (t, json, headers) => call("POST", "/v1/lesson/help", { auth: t, json, headers });
const ask = (s) => ({ course: "b1", lesson: "l1", ask: s, lang: "zh-HK" });

test("lesson help: sign-in needed, bad input refused, Haiku at low effort, answer shape", async () => {
  assert.equal((await call("POST", "/v1/lesson/help", { json: ask("hi") })).status, 401);
  const t = await token("h1", "h1@example.com");
  assert.equal((await H(t, ask(""))).status, 400);
  assert.equal((await H(t, ask("x".repeat(201)))).status, 400);
  assert.equal((await H(t, { ...ask("hi"), lesson: "../x" })).status, 400);
  assert.equal((await H(t, ask("hi"), { "user-agent": "python-requests/2.31" })).status, 403);
  const n = lastAI.length;
  const r = await H(t, ask("我想講我喺曼徹斯特住咗三年"));
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(r.body).sort(), ["en", "pattern", "tip", "zh"]);
  const sent = lastAI[n].body;
  assert.equal(sent.model, "claude-haiku-5-5"); assert.equal(sent.max_tokens, 400); assert.equal(sent.output_config.effort, "low");
  assert.match(sent.messages[0].content, /Hong Kong Cantonese/);
});

test("lesson help: repeated ask is a cache hit (no AI call, no count); refuse passes through", async () => {
  const t = await token("h2", "h2@example.com");
  const n = lastAI.length;
  await H(t, ask("How do I say I like cooking?"));
  const again = await H(t, ask("  how do I say i like COOKING ?? "));
  assert.equal(again.body.cached, true); assert.equal(lastAI.length, n + 1);
  const keep = aiReplies.help; aiReplies.help = { refuse: true, en: "", zh: "", pattern: "", tip: "" };
  try { const r = await H(t, ask("what are bitcoin prices today")); assert.deepEqual(r.body, { refuse: true }); } finally { aiReplies.help = keep; }
});

test("lesson help: free learners 3 a day (429 help_daily_limit), monthly cap 429 help_monthly_limit", async () => {
  const t = await token("h3", "h3@example.com");
  for (let i = 0; i < 2; i++) assert.equal((await H(t, ask("free q " + i))).status, 200);
  const over = await H(t, ask("free q 9"));
  // h1 used 1, h2 used 2: the monthly cap of 5 is reached on h3's third ask
  assert.equal(over.status, 429); assert.equal(over.body.error, "help_monthly_limit");
  env.HELP_CALLS_PER_MONTH = "100";
  try {
    assert.equal((await H(t, ask("free q 10"))).status, 200);
    const d = await H(t, ask("free q 11"));
    assert.equal(d.status, 429); assert.equal(d.body.error, "help_daily_limit");
  } finally { env.HELP_CALLS_PER_MONTH = "5"; }
});

test("lesson help: no Anthropic key -> 503, never falls back to another model", async () => {
  const t = await token("h4", "h4@example.com");
  env.HELP_CALLS_PER_MONTH = "100";
  const key = env.ANTHROPIC_API_KEY; delete env.ANTHROPIC_API_KEY;
  try { const r = await H(t, ask("no key")); assert.equal(r.status, 503); assert.equal(r.body.error, "help_unavailable"); assert.equal(env.AI.calls.length, 0); }
  finally { env.ANTHROPIC_API_KEY = key; env.HELP_CALLS_PER_MONTH = "5"; }
});
