// Jamie 26 Dec 16:25 + Jaemi 16:15: one cap for all paid AI, booked before each call, so two at once can't both pass;
// the exact model kept per mock, not a position in the list.
import test from "node:test";
import assert from "node:assert/strict";
import { makeEnv, lastAI } from "./harness.mjs";
import { runChain, toGbpMicros } from "../src/ai.js";

const S = { type: "object", additionalProperties: false, properties: { say: { type: "string" } }, required: ["say"] };
const ctx = (m) => ({ tier: "paid", kind: "turn", ...(m ? { mock: m } : {}) });

test("two paid calls at the same moment can't both pass the monthly pound cap", async () => {
  const env = makeEnv(); env.PAID_CAP_GBP = "0.00005"; // 50 micro-pounds: room for one worst-case Haiku turn, not two
  const n0 = lastAI.length;
  const r = await Promise.allSettled([1, 2].map(() => runChain(env, "anthropic:claude-haiku-5-5", ctx(), "s", "u", S, 50, "low")));
  assert.equal(r.filter((x) => x.status === "fulfilled").length, 1);
  assert.equal(r.find((x) => x.status === "rejected").reason.code, "ai_cap_reached");
  assert.equal(lastAI.length, n0 + 1, "only one call reached the provider");
  const L = env._ledger.inst, m = new Date().toISOString().slice(0, 7);
  // real use (harness: 1000 in + 100 out) replaces the booking, even above it
  assert.equal(L.peek({ key: "paidgbp:" + m }).n, toGbpMicros(env, 1000 * 0.1 + 100 * 0.5));
});

test("cap 0 = no paid AI at all; no cap set = the old per-provider caps only", async () => {
  const env = makeEnv(); env.PAID_CAP_GBP = "0"; const n0 = lastAI.length;
  await assert.rejects(runChain(env, "anthropic:claude-haiku-5-5", ctx(), "s", "u", S, 50, "low"), (e) => e.code === "ai_cap_reached");
  assert.equal(lastAI.length, n0);
  const env2 = makeEnv();
  await runChain(env2, "anthropic:claude-haiku-5-5", ctx(), "s", "u", S, 50, "low");
  assert.equal(lastAI.length, n0 + 1);
});

test("a 5xx from the provider may have been billed: its booking stays until reconciled (Jamie 16:59)", async () => {
  const env = makeEnv(); env.PAID_CAP_GBP = "5"; const L = env._ledger.inst, m = new Date().toISOString().slice(0, 7);
  globalThis.aiFailNext = 1;
  await assert.rejects(runChain(env, "anthropic:claude-haiku-5-5", ctx(), "s", "u", S, 50, "low"));
  assert.ok(L.peek({ key: "paidgbp:" + m }).n > 0);
});

test("the exact model is kept for the mock even when the admin list changes", async () => {
  const env = makeEnv(), a = "anthropic:claude-haiku-5-5", b = "anthropic:claude-sonnet-5-5";
  await runChain(env, `${a}, ${b}`, ctx("pinx"), "s", "u", S, 50, "low");
  const n0 = lastAI.length;
  await runChain(env, `${b}, ${a}`, ctx("pinx"), "s", "u", S, 50, "low"); // list reordered mid-mock
  assert.match(JSON.stringify(lastAI[n0]), /haiku/, "still the mock's model");
  await runChain(env, `${b}, ${a}`, ctx("piny"), "s", "u", S, 50, "low"); // a new mock follows the new list
  assert.match(JSON.stringify(lastAI[n0 + 1]), /sonnet/);
});
