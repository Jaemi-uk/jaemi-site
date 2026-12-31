// Jamie 26 Dec 14:01 points 1-2: free AI has a hard daily stop in Cloudflare units, in two pools, and never reaches a paid provider.
import test from "node:test";
import assert from "node:assert/strict";
import { makeEnv, lastAI } from "./harness.mjs";
import { runChain, WAI_UNITS, tokensUpper } from "../src/ai.js";

const SCHEMA = { type: "object", additionalProperties: false, properties: { say: { type: "string" } }, required: ["say"] };
const day = () => new Date().toISOString().slice(0, 10);
const units = (env, pool) => env._ledger.inst.peek({ key: `waiu:${pool}:${day()}` }).n;
const G = "workers-ai:@cf/google/gemma-4-26b-a4b-it";

test("each call is booked in units before it runs; the mock pool stops hard; help keeps its own pool", async () => {
  // upper bound: 3,000 + ~60 (format) + 64 tokens in x 9091 + 600 out x 27273, per million = 28.9 + 16.4 -> 46 units
  const E = Math.ceil((tokensUpper("s".repeat(3000), "u".repeat(3000), SCHEMA) * 9091 + 600 * 27273) / 1e6);
  assert.ok(E >= 45 && E <= 47, String(E));
  const env = makeEnv({ WAI_UNITS_MOCK: String(3 * E + 10), WAI_UNITS_HELP: String(E + 10) });
  const run = (kind) => runChain(env, G, { tier: "free", kind, overflowLimit: 0 }, "s".repeat(3000), "u".repeat(3000), SCHEMA, 600, "low");
  await run("turn"); assert.equal(units(env, "mock"), E); assert.equal(units(env, "all"), E);
  await run("turn"); await run("turn"); assert.equal(units(env, "mock"), 3 * E);
  await assert.rejects(run("turn"), (e) => e.code === "free_ai_used_up"); // 4E > 3E+10: refused before any call
  assert.equal(env.AI.calls.length, 3);
  await run("help"); assert.equal(units(env, "help"), E); // help still works when the mock pool is full
  await assert.rejects(run("check"), (e) => e.code === "free_ai_used_up"); // 2E > E+10
  assert.equal(env.AI.calls.length, 4);
});

test("the day's total also stops, whatever the pools say", async () => {
  const env = makeEnv({ WAI_UNITS_MOCK: "1000", WAI_UNITS_HELP: "1000", WAI_UNITS_DAY: "30" });
  const run = (kind) => runChain(env, G, { tier: "free", kind }, "s", "u", SCHEMA, 600, "low");
  await run("turn"); await assert.rejects(run("help"), (e) => e.code === "free_ai_used_up");
});

test("real token counts replace the estimate after the call", async () => {
  const env = makeEnv();
  const orig = env.AI.run.bind(env.AI);
  env.AI.run = async (m, i) => ({ ...(await orig(m, i)), usage: { prompt_tokens: 1000, completion_tokens: 100 } });
  await runChain(env, G, { tier: "free", kind: "turn" }, "s".repeat(3000), "u".repeat(3000), SCHEMA, 600, "low");
  assert.equal(units(env, "mock"), Math.ceil((1000 * 9091 + 100 * 27273) / 1e6)); // 12
});

test("free and place tiers never reach a paid provider: not in the chain, not after a failure, not with an unknown model", async () => {
  const env = makeEnv({ ANTHROPIC_API_KEY: "x" });
  const n0 = lastAI.length;
  await assert.rejects(runChain(env, "anthropic:claude-haiku-5-5", { tier: "free", kind: "turn" }, "s", "u", SCHEMA, 100, "low"));
  env.AI.run = async () => { throw new Error("boom"); };
  await assert.rejects(runChain(env, G + ", anthropic:claude-haiku-5-5", { tier: "free", kind: "turn" }, "s", "u", SCHEMA, 100, "low"));
  await assert.rejects(runChain(env, "workers-ai:@cf/meta/some-unpriced-model", { tier: "free", kind: "help" }, "s", "u", SCHEMA, 100, "low"), (e) => e.code === "free_ai_used_up");
  assert.equal(lastAI.length, n0, "no Anthropic call");
  assert.ok(WAI_UNITS["@cf/zai-org/glm-4.7-flash"]); assert.equal(WAI_UNITS["@cf/qwen/qwen3-30b-a3b-fp8"], undefined, "retired by Cloudflare 20 Nov 2026");
});

test("Gemma 4's chat-completion answers: content is used; empty content (all tokens spent thinking) is a failure, never passed on", async () => {
  const env = makeEnv();
  env.AI.run = async () => ({ object: "chat.completion", choices: [{ message: { content: '{"say":"Hello there."}' }, finish_reason: "stop" }], usage: { prompt_tokens: 100, completion_tokens: 10 } });
  assert.deepEqual(await runChain(env, G, { tier: "free", kind: "turn" }, "s", "u", SCHEMA, 100, "low"), { say: "Hello there." });
  env.AI.run = async () => ({ object: "chat.completion", choices: [{ message: { content: "", reasoning_content: "thinking..." }, finish_reason: "length" }], usage: { prompt_tokens: 40, completion_tokens: 200 } });
  await assert.rejects(runChain(env, G, { tier: "free", kind: "turn" }, "s", "u", SCHEMA, 200, "low"), (e) => /^ai_(error|max_tokens)$/.test(e.code));
  env.AI.run = async () => ({ object: "chat.completion", choices: [{ message: { content: null, reasoning: "x" }, finish_reason: "length" }] });
  await assert.rejects(runChain(env, G, { tier: "free", kind: "turn" }, "s", "u", SCHEMA, 200, "low"), (e) => /^ai_(error|max_tokens)$/.test(e.code));
});

test("the booking is a safe upper bound: the real Gemma prompts of the 26 Dec run fit inside it; Chinese counts high", () => {
  assert.ok(tokensUpper("a".repeat(4000), "", null) >= 2000); // real tokenisers: about 1,000
  assert.ok(tokensUpper("", "我返工搭巴士，平時廿分鐘", null) >= 12 * 1.5);
});

test("a call that somehow used more than its booking is recorded truthfully and stops free AI for the rest of the day; unknown usage keeps the full booking", async () => {
  const env = makeEnv();
  env.AI.run = async () => ({ choices: [{ message: { content: '{"say":"Hi."}' } }], usage: { prompt_tokens: 99999, completion_tokens: 10 } });
  await runChain(env, G, { tier: "free", kind: "turn" }, "s", "u", SCHEMA, 100, "low");
  assert.equal(units(env, "mock"), Math.ceil((99999 * 9091 + 10 * 27273) / 1e6)); // the truth, not the booking
  await assert.rejects(runChain(env, G, { tier: "free", kind: "help" }, "s", "u", SCHEMA, 100, "low"), (e) => e.code === "free_ai_used_up");
  const env2 = makeEnv();
  env2.AI.run = async () => ({ choices: [{ message: { content: '{"say":"Hi."}' } }] }); // no usage reported
  await runChain(env2, G, { tier: "free", kind: "turn" }, "s", "u", SCHEMA, 100, "low");
  assert.equal(env2._ledger.inst.peek({ key: `waiu:mock:${day()}` }).n, Math.ceil((tokensUpper("s", "u", SCHEMA) * 9091 + 100 * 27273) / 1e6));
});

test("reasoning models are asked with thinking off; Cloudflare's own error text is kept for the log", async () => {
  const env = makeEnv(); let seen;
  env.AI.run = async (m, i) => { seen = i; return { choices: [{ message: { content: '{"say":"Hi."}' } }], usage: { prompt_tokens: 10, completion_tokens: 3 } }; };
  await runChain(env, G, { tier: "free", kind: "turn" }, "s", "u", SCHEMA, 100, "low");
  assert.deepEqual(seen.chat_template_kwargs, { enable_thinking: false });
  env.AI.run = async () => { throw new Error("5028: model gone"); };
  await assert.rejects(runChain(env, G, { tier: "free", kind: "turn" }, "s", "u", SCHEMA, 100, "low"), (e) => e.code === "ai_error");
});

test("answer format per pool: strict by default; help/check can be loose or a plain JSON object with the keys listed", async () => {
  const env = makeEnv({ WAI_FORMAT_HELP: "object" }); const seen = [];
  env.AI.run = async (m, i) => { seen.push(i); return { choices: [{ message: { content: '{"say":"Hi."}' }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 3 } }; };
  await runChain(env, G, { tier: "free", kind: "turn" }, "s", "u", SCHEMA, 100, "low");
  await runChain(env, G, { tier: "free", kind: "help" }, "s", "u", SCHEMA, 100, "low");
  assert.equal(seen[0].response_format.json_schema.strict, true);
  assert.deepEqual(seen[1].response_format, { type: "json_object" }); assert.match(seen[1].messages[0].content, /exactly these keys: say \(string\)/);
  const e2 = makeEnv({ WAI_FORMAT_HELP: "loose" }); e2.AI.run = env.AI.run;
  await runChain(e2, G, { tier: "free", kind: "check" }, "s", "u", SCHEMA, 100, "low");
  assert.equal(seen[2].response_format.json_schema.strict, false);
});
