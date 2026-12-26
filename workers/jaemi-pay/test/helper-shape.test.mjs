// Jamie 26 Dec 19:01: help and answer checks reject cut-off, leaked or wrong-shape replies (the free AI's "object" mode
// doesn't enforce the schema). Nothing technical reaches the learner: the page shows its own hints instead.
import test from "node:test";
import assert from "node:assert/strict";
import { helpUsable } from "../src/helper.js";

const r = (o) => ({ en: o.en || "", zh: o.zh || "", pattern: o.pattern || "", tip: o.tip || "" });
const ok = { en: "I've worked here since March.", zh: "我由三月開始喺度做嘢。", pattern: "I've ___ since ___.", tip: "用 since 加開始嘅時間。", refuse: false };
test("helper: a complete answer in the learner's language passes", () => {
  assert.equal(helpUsable(ok, r(ok), "zh-HK"), true);
  assert.equal(helpUsable({ ...ok, en: "I usually go to work by ___ because ___." }, r({ ...ok, en: "I usually go to work by ___ because ___." }), "zh-HK"), true);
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
