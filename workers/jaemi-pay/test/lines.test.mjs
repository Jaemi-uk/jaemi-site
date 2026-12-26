import test from "node:test";
import assert from "node:assert/strict";
import { composeSay, lastQuestion, ALL_LINES } from "../src/lines.js";

const hist = [{ r: "e", t: "I see. What did you do last weekend?" }, { r: "c", t: "I went out." }];
test("recorded opener + follow-up", () => {
  assert.equal(composeSay({ open: "o7", own: "", line: "f6", action: "follow_up" }, { next: "Q?" }, hist).say, "That sounds lovely. Who did you go with?");
});
test("ask the last question again word for word", () => {
  assert.equal(lastQuestion(hist), "What did you do last weekend?");
  assert.equal(composeSay({ open: "o21", own: "", line: "last" }, {}, hist).say, "Sorry, I didn't quite follow that. What did you do last weekend?");
});
test("own words then the planned question; open/own/line removed from the answer", () => {
  const r = composeSay({ open: "none", own: "I usually take the train.", line: "planned", action: "answered_question" }, { next: "What music do you like?" }, hist);
  assert.deepEqual(r, { action: "answered_question", asked: "planned", say: "I usually take the train. What music do you like?" });
});
test("old answers with say pass through, empty turns still say something", () => {
  assert.equal(composeSay({ say: "Hi." }, {}, hist).say, "Hi.");
  // An empty turn never leaves the candidate waiting: it asks the last question again.
  assert.equal(composeSay({ open: "none", own: "", line: "none" }, {}, hist).say, "What did you do last weekend?");
});
test("every turn that doesn't end the phase ends with a question", () => {
  const r = composeSay({ open: "none", own: "I'm a teacher, so I like seeing people learn.", line: "none", action: "answered_question" }, { next: "How do you usually travel to work?" }, hist);
  assert.equal(r.say, "I'm a teacher, so I like seeing people learn. How do you usually travel to work?");
  assert.equal(r.asked, "planned");
  assert.equal(composeSay({ open: "o1", own: "", line: "none", action: "end_phase" }, { next: "X?" }, hist).say.endsWith("?"), false);
});
test("the reminder line to ask the examiner a question is never used", () => {
  const r = composeSay({ open: "none", own: "", line: "c3", action: "follow_up" }, { next: "What music do you like?" }, hist);
  assert.ok(!/anything you'd like to ask/i.test(r.say), r.say);
});
test("all recorded lines are short single phrases", () => { for (const t of ALL_LINES) assert.ok(t.length <= 90, t); });

test("no double reaction when own already reacts", () => {
  const r = composeSay({ open: "o1", own: "Ha, that's nice.", line: "planned", action: "next_question" }, { next: "What does he like most?" }, []);
  assert.equal(r.say, "Ha, that's nice. What does he like most?");
});

test("no doubled 'Thank you.' before a closing line", () => {
  const r = composeSay({ open: "o4", own: "", line: "c2", action: "end_phase" }, { next: "" }, []);
  assert.ok(!/Thank you\. Thank you\./.test(r.say), r.say);
});
test("a learner who grew up in the UK is never asked about 'your country'", () => {
  const a = composeSay({ open: "none", own: "", line: "f16" }, { home: "uk", next: "What music do you like?" }, hist).say;
  assert.ok(!/your country/i.test(a) && /What music do you like\?/.test(a), a);
  const b = composeSay({ open: "none", own: "", line: "f15" }, { home: "uk" }, hist).say;
  assert.ok(!/your country/i.test(b), b);
  assert.match(composeSay({ open: "none", own: "", line: "f16" }, { next: "Q?" }, hist).say, /your country/);
});
