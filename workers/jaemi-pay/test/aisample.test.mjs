// One-off real-model test route: only GitHub's own sign-in token for the ai-sample workflow on main opens it.
import test from "node:test";
import assert from "node:assert/strict";
import { makeEnv, caller } from "./harness.mjs";

const env = makeEnv(), call = caller(env);
const kp = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
const jwk = { ...(await crypto.subtle.exportKey("jwk", kp.publicKey)), kid: "k1" };
const real = globalThis.fetch;
globalThis.fetch = async (u, i) => String(u) === "https://token.actions.githubusercontent.com/.well-known/jwks" ? new Response(JSON.stringify({ keys: [jwk] })) : real(u, i);
const b64u = (x) => Buffer.from(x).toString("base64url");
async function jwt(over = {}) {
  const now = Math.floor(Date.now() / 1000);
  const c = { iss: "https://token.actions.githubusercontent.com", aud: "jaemi-pay-ai-sample", repository: "Jaemi-uk/jaemi-site", ref: "refs/heads/main", event_name: "workflow_dispatch", workflow_ref: "Jaemi-uk/jaemi-site/.github/workflows/ai-sample.yml@refs/heads/main", exp: now + 300, nbf: now - 5, ...over };
  const h = b64u(JSON.stringify({ alg: "RS256", kid: "k1" })), p = b64u(JSON.stringify(c));
  return h + "." + p + "." + b64u(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", kp.privateKey, new TextEncoder().encode(h + "." + p)));
}
const go = async (t, b = { model: "gemma", kind: "turn", i: 0 }) => call("POST", "/v1/ops/ai-sample", { headers: { authorization: "Bearer " + t }, json: b });

test("closed to everyone else: no token, wrong repo, branch, workflow, event, audience or an expired token", async () => {
  assert.equal((await call("POST", "/v1/ops/ai-sample", { json: { model: "gemma", kind: "turn", i: 0 } })).status, 404);
  for (const o of [{ repository: "x/y" }, { ref: "refs/heads/dev" }, { workflow_ref: "Jaemi-uk/jaemi-site/.github/workflows/other.yml@refs/heads/main" }, { event_name: "push" }, { aud: "x" }, { exp: 1 }])
    assert.equal((await go(await jwt(o))).status, 404, JSON.stringify(o));
  const t = await jwt(); assert.equal((await go(t.slice(0, -4) + "AAAA")).status, 404); // bad signature
  assert.equal(env.AI.calls.length, 0);
});

test("the workflow's token runs one fixed item on the free model, with token counts; no free text; 30 calls at most", async () => {
  const orig = env.AI.run.bind(env.AI);
  env.AI.run = async (m, i) => ({ ...(await orig(m, i)), usage: { prompt_tokens: 1500, completion_tokens: 80 } });
  const t = await jwt();
  const r = await go(t); assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.calls >= 1, true); assert.equal(r.body.usage[0].model, "@cf/google/gemma-4-26b-a4b-it"); assert.ok(r.body.units > 0);
  assert.equal((await go(t, { model: "glm", kind: "report", i: 0 })).status, 400); // GLM out after test 2
  assert.equal((await go(t, { model: "qwen", kind: "turn", i: 0 })).status, 400);
  assert.equal((await go(t, { model: "gpt", kind: "turn", i: 0 })).status, 400);
  assert.equal((await go(t, { model: "gemma", kind: "turn", i: 99 })).status, 400);
  const h = await go(t, { model: "gemma", kind: "help", i: 0 }); assert.equal(h.status, 200); assert.equal(h.body.out && h.body.out.cached, undefined, "cold: never from the cache");
  const c = await go(t, { model: "gemma", kind: "check", i: 0, fmt: "object" }); assert.equal(c.status, 200); assert.equal(c.body.fmt, "object"); assert.deepEqual(env.AI.calls.at(-1) && 1, 1);
  // (the fake's 1,500-token usage is above a short check's whole booking, which rightly stops free AI for the day: reset it here)
  { const L = env._ledger.inst, k = "waiu:over:" + new Date().toISOString().slice(0, 10), n = L.peek({ key: k }).n; if (n) L.give({ key: k, amount: n }); }
  // cut-off, empty and extra-field answers fail the item; a fallback line can't pass
  env.AI.run = async () => ({ choices: [{ message: { content: '{"verdict":"part","missing":"why","note":"x"}' }, finish_reason: "length" }], usage: { prompt_tokens: 10, completion_tokens: 300 } });
  assert.equal((await go(t, { model: "gemma", kind: "check", i: 0 })).body.pass, false);
  env.AI.run = async () => ({ choices: [{ message: { content: '{"verdict":"part","missing":"why","note":"x","grade":"A"}' }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 30 } });
  const ex = (await go(t, { model: "gemma", kind: "check", i: 0 })).body; assert.equal(ex.pass, false, JSON.stringify(ex)); assert.deepEqual(ex.usage[0].extra, ["grade"]);
  env.AI.run = async () => ({ choices: [{ message: { content: '{"verdict":"part","missing":"why","note":"x"}' }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 30 } });
  const ok = (await go(t, { model: "gemma", kind: "check", i: 0 })).body; assert.equal(ok.pass, true, JSON.stringify(ok)); assert.equal(ok.usage[0].reasoning_returned_chars, 0);
  // every provider attempt counts before it is made; past 30 nothing reaches the provider
  for (let n = 0; n < 40; n++) await go(t);
  const last = (await go(t)).body; assert.equal(last.not_run, true); assert.equal(last.pass, false);
  assert.equal(env._ledger.inst.peek({ key: "aisample5:calls" }).n, 30);
});

test("test 4: Groq runs through the same count and raw checks; never for learners outside this route", async () => {
  const t = await jwt(); const real2 = globalThis.fetch; let groqCalls = 0;
  { const L = env._ledger.inst, n = L.peek({ key: "aisample5:calls" }).n; if (n) L.give({ key: "aisample5:calls", amount: n }); } // the test above used all 30
  env.GROQ_API_KEY = "test-key";
  globalThis.fetch = async (u, i) => {
    if (String(u).startsWith("https://api.groq.com/")) { groqCalls++; const b = JSON.parse(i.body);
      assert.equal(b.reasoning_effort, "low"); assert.equal(b.include_reasoning, false);
      return new Response(JSON.stringify({ choices: [{ message: { content: '{"en":"I take the bus. It takes 20 minutes, or 30 when it rains.","zh":"","pattern":"It takes ___","tip":"Use it takes."}' }, finish_reason: "stop" }], usage: { prompt_tokens: 300, completion_tokens: 40 } })); }
    return real2(u, i);
  };
  const r = await go(t, { model: "groq", kind: "help", i: 1 });
  globalThis.fetch = real2;
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(groqCalls, 1); assert.equal(r.body.usage[0].in, 300); assert.equal(r.body.fmt, "groq-object");
});
