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
  assert.deepEqual(r, { action: "answered_question", say: "I usually take the train. What music do you like?" });
});
test("old answers with say pass through, empty turns still say something", () => {
  assert.equal(composeSay({ say: "Hi." }, {}, hist).say, "Hi.");
  assert.equal(composeSay({ open: "none", own: "", line: "none" }, {}, hist).say, "Could you tell me a bit more?");
});
test("all recorded lines are short single phrases", () => { for (const t of ALL_LINES) assert.ok(t.length <= 90, t); });
