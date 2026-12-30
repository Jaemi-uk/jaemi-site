// Jamie 26 Dec 19:01: help and answer checks reject cut-off, leaked or wrong-shape replies (the free AI's "object" mode
// doesn't enforce the schema). Nothing technical reaches the learner: the page shows its own hints instead.
import test from "node:test";
import assert from "node:assert/strict";
import { helpUsable } from "../src/helper.js";

const r = (o) => ({ en: o.en || "", zh: o.zh || "", pattern: o.pattern || "", tip: o.tip || "" });
const ok = { en: "I've worked here since March.", zh: "我由三月開始喺度做嘢。", pattern: "I've ___ since ___.", tip: "用 since 加開始嘅時間。", refuse: false };
test("helper: a complete answer in the learner's language passes", () => {
  assert.equal(helpUsable(ok, r(ok), "zh-HK"), true);
  // a gap is never an answer (Jaemi 29 Dec 22:15: "I have been my job for underscore underscore")
  assert.equal(helpUsable({ ...ok, en: "I usually go to work by ___ because ___." }, r({ ...ok, en: "I usually go to work by ___ because ___." }), "zh-HK"), false);
  assert.equal(helpUsable({ ...ok, en: "I have had my job for [time]." }, r({ ...ok, en: "I have had my job for [time]." }), "zh-HK"), false);
});
test("helper: cut-off, leaked, wrong-language or wrong-shape answers are refused", () => {
  const bad = [
    { ...ok, en: "I've worked here since March and I" },
    { ...ok, en: "Here is a model answer: I've worked here." },
    { ...ok, zh: "I have worked here since March." },
    { ...ok, tip: "Use since with a start time." },
    { ...ok, en: "{\"en\": \"I've worked here.\"}" },
    { explanation_zh: "x", original: "y" },
  ];
  for (const b of bad) assert.equal(helpUsable(b, r(b), "zh-HK"), false, JSON.stringify(b));
  assert.equal(helpUsable({ ...ok, zh: "I've worked here since March.", tip: "Use since." }, r({ ...ok, zh: "I've worked here since March.", tip: "Use since." }), "en"), true);
});

// Jaemi Pay review of PR 216: a failed help or check gives the learner's use back.
test("helper: a 503 gives the use back; the learner still gets every question that day", async () => {
  const { token, makeEnv, caller, aiReplies } = await import("./harness.mjs");
  const env = makeEnv({ HELP_CALLS_PER_MONTH: "100" }), call = caller(env);
  const t = await token("hs1", "hs1@example.com");
  const H = (s) => call("POST", "/v1/lesson/help", { auth: t, json: { course: "b1", lesson: "l1", ask: s, lang: "zh-HK" } });
  const keep = aiReplies.help;
  aiReplies.help = { ...keep, en: "I've lived in Leeds for three years and I" }; // cut off
  try { for (const s of ["cut 1", "cut 2", "cut 3", "cut 4"]) { const r = await H(s); assert.equal(r.status, 503, JSON.stringify(r.body)); assert.equal(r.body.error, "help_unavailable"); } }
  finally { aiReplies.help = keep; }
  for (const s of ["ok 1", "ok 2", "ok 3"]) assert.equal((await H(s)).status, 200, s); // free: 3 a day, none lost to the failures
  assert.equal((await H("ok 4")).body.error, "help_daily_limit");
  const C = (said) => call("POST", "/v1/lesson/check", { auth: t, json: { course: "b1", lesson: "l1", q: "Where do you live?", said, lang: "zh-HK" } });
  const kc = aiReplies.check; aiReplies.check = { verdict: "maybe", missing: "", note: "" };
  try { for (const s of ["bad 1", "bad 2", "bad 3"]) assert.equal((await C(s)).status, 503); } finally { aiReplies.check = kc; }
  for (const s of ["I live in Leeds 1", "I live in Leeds 2", "I live in Leeds 3", "I live in Leeds 4", "I live in Leeds 5"]) assert.equal((await C(s)).status, 200, s);
  assert.equal((await C("I live in Leeds 6")).body.error, "check_daily_limit");
});
