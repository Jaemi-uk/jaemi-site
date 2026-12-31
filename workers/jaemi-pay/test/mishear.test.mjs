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
test("unknown confidence (0) supports no correction (Jamie 14:59 example 1)", () => {
  assert.equal(mayMishear({ a: wrong, conf: 0, alts: [] }, findIssues(wrong)).length, 0);
  assert.equal(mayMishear({ a: wrong }, findIssues(wrong)).length, 0);
});
test("a stray segment alternative doesn't hide a clear mistake (Jamie 14:59 example 2)", () => {
  assert.ok(mayMishear({ a: wrong, conf: 0.92, alts: ["with my families"] }, findIssues(wrong)).length > 0);
});
test("a judged-off-topic answer that was unclearly heard doesn't count against the learner", async () => {
  const { evidence } = await import("../src/codereport.js");
  const P = (part, rel, conf) => ({ part, q: "Q?", a: "I like walking in the park with my dog.", rel, conf });
  const e = evidence({ points_total: 0, pairs: [P(1, "off_topic", 0.4), P(1, "on_topic", 0.9), P(2, "on_topic", 0.9), P(2, "on_topic", 0.9)] });
  assert.equal(e.n1, 2);
  const e2 = evidence({ points_total: 0, pairs: [P(1, "off_topic", 0.9), P(1, "on_topic", 0.9), P(2, "on_topic", 0.9), P(2, "on_topic", 0.9)] });
  assert.equal(e2.n1, 1);
  assert.equal(e2.complete, false);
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
test("AI report route: a correction stands only on a clearly heard answer with matching alternatives", async () => {
  const { clearlyHeard } = await import("../src/examiner.js");
  const a = "Yesterday I go to the park with my family.";
  assert.equal(clearlyHeard("Yesterday I go to the park", [{ a, conf: 0.92 }]), true);
  assert.equal(clearlyHeard("Yesterday I go to the park", [{ a, conf: 0 }]), false);
  assert.equal(clearlyHeard("Yesterday I go to the park", [{ a, conf: 0.92, alts: ["Yesterday I went to the park with my family."] }]), false);
  assert.equal(clearlyHeard("Yesterday I go to the park", [{ a, conf: 0.92, alts: ["with my families"] }]), true);
  assert.equal(clearlyHeard("I eated rice", [{ a, conf: 0.92 }]), false);
});
