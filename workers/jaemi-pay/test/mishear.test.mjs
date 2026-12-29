// Jaemi 29 Dec: a possible mishearing is never marked as the learner's mistake.
import test from "node:test";
import assert from "node:assert/strict";
import { mayMishear, findIssues, codeReport } from "../src/codereport.js";

const wrong = "Yesterday I go to the park with my family.";
test("a clear mistake heard clearly is still marked", () => {
  const is = findIssues(wrong);
  assert.ok(is.length > 0, "precondition: the rules find the mistake");
  assert.equal(mayMishear({ a: wrong, conf: 0.92, alts: [] }, is).length, is.length);
});
test("unsure recognition: nothing marked", () => {
  assert.equal(mayMishear({ a: wrong, conf: 0.5 }, findIssues(wrong)).length, 0);
});
test("another reading without the mistake: not marked", () => {
  assert.equal(mayMishear({ a: wrong, conf: 0.9, alts: ["Yesterday I went to the park with my family."] }, findIssues(wrong)).length, 0);
});
test("every reading has the mistake: still marked", () => {
  assert.ok(mayMishear({ a: wrong, conf: 0.9, alts: ["Yesterday I go to the park with my families."] }, findIssues(wrong)).length > 0);
});
test("code report drops a correction that may be a mishearing", () => {
  const b = { lang: "en", history: [{ r: "e", p: 1, t: "What did you do?" }, { r: "c", p: 1, t: wrong }], pairs: [{ part: 1, q: "What did you do?", a: wrong, conf: 0.55 }] };
  assert.equal(codeReport(b).corrections.length, 0);
  const b2 = { ...b, pairs: [{ part: 1, q: "What did you do?", a: wrong, conf: 0.95 }] };
  assert.ok(codeReport(b2).corrections.length > 0);
});
