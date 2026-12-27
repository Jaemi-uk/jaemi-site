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

// Free-AI test 4 (26 Dec): a fixed line and the model's own line both played ("Sorry, I didn't quite follow that. I'm sorry,
// I didn't quite catch that. What do you want to learn next? What do you want to learn to cook next?"), and an off-topic
// answer was followed ("Do you watch football on TV?") instead of being brought back.
test("test 4 turns: one question, no doubled apology or sympathy, off-topic brought back", async () => {
  const { composeSay: cs } = await import("../src/lines.js");
  const h = [{ r: "e", t: "What do you want to learn to cook next?" }];
  const say = (o, hist = h, next = "") => cs(o, { next }, hist).say;
  assert.equal(say({ open: "o21", own: "I'm sorry, I didn't quite catch that. What do you want to learn next?", line: "last", action: "redirect", relevance: "nonsense" }), "Sorry, I didn't quite follow that. What do you want to learn to cook next?");
  assert.equal(say({ open: "none", own: "Of course. How long is your journey?", line: "last", action: "repeat", relevance: "no_answer" }, [{ r: "e", t: "How long does your journey take?" }]), "Of course. How long does your journey take?");
  assert.equal(say({ open: "none", own: "Oh, I'm sorry to hear that. I'm so sorry to hear that.", line: "planned", action: "follow_up", relevance: "on_topic" }, h, "What did you do last year for it?"), "Oh, I'm sorry to hear that. What did you do last year for it?");
  assert.equal(say({ open: "none", own: "That's interesting. Do you watch football on TV?", line: "none", action: "follow_up", relevance: "off_topic" }, [{ r: "e", t: "Which festival do you enjoy most?" }]), "That's interesting. Which festival do you enjoy most?");
  assert.equal(say({ open: "none", own: "I come here by train. Do you prefer the bus or the train?", line: "none", action: "answered_question", relevance: "on_topic" }), "I come here by train. Do you prefer the bus or the train?");
});

// Jamie 26 Dec 19:01: the model left "own" empty after "What do you like to cook?" and the examiner said only "Good question".
test("lines: the learner's question always gets a real answer, then the planned question", async () => {
  const { composeSay } = await import("../src/lines.js");
  const s = (said, out) => composeSay({ open: "o32", own: "", line: "f32", action: "answered_question", relevance: "on_topic", ...out }, { said, next: "What did you do last weekend?" }, []).say;
  assert.equal(s("What do you like to cook?"), "Pasta, definitely. I cook it a lot because it's quick and easy. What did you do last weekend?");
  assert.equal(s("How old are you?"), "I'd rather not say, if that's all right. What did you do last weekend?");
  assert.equal(s("Do you like football?"), "Not really, to be honest. I go swimming. What did you do last weekend?");
  assert.ok(!/Good question/.test(s("What's your favourite colour?")));
  // Jamie 19:59: one persona, so the model's own facts never replace the examiner's ("curry" for an examiner who cooks pasta)
  assert.equal(s("What do you like to cook?", { own: "I love making curry." }), "Pasta, definitely. I cook it a lot because it's quick and easy. What did you do last weekend?");
  // a question the persona has no facts for keeps the model's real answer
  assert.equal(s("Do you believe in ghosts?", { own: "No, I don't, to be honest." }), "No, I don't, to be honest. What did you do last weekend?");
});
test("lines: a turn in the wrong shape or cut off is never spoken as it is", async () => {
  const { cleanTurn } = await import("../src/examiner.js");
  assert.equal(cleanTurn(null), null);
  assert.equal(cleanTurn({ explanation: "x" }), null); // object mode, wrong field names
  assert.equal(cleanTurn({ action: "dance", own: "Hi." }), null);
  assert.equal(cleanTurn({ action: "next_question", own: 5 }), null);
  assert.equal(cleanTurn({ action: "next_question", own: "That sounds lovely. I went there last year and the", line: "planned" }).own, "That sounds lovely.");
  assert.equal(cleanTurn({ action: "next_question", own: "I went there and the", line: "planned" }).own, "");
  assert.equal(cleanTurn({ action: "next_question", own: "Nice. {\"line\": \"planned\"}", line: "planned" }).own, "");
  assert.equal(cleanTurn({ action: "next_question", own: "Nice.", line: "f99x" }), null);
});
