import test from "node:test";
import assert from "node:assert/strict";
import { learnerAsked, repeatOf, turnProblem } from "../src/examiner.js";

test("learner questions are noticed, repair requests are not", () => {
  for (const t of ["Do you like music?", "and you", "what kind of music do you like", "Which do you prefer, trains or buses?"]) assert.equal(learnerAsked(t), true, t);
  for (const t of ["Sorry, can you repeat?", "Pardon?", "What does commute mean?", "I like jazz."]) assert.equal(learnerAsked(t), false, t);
});

test("the same question in other words is a repeat (Jamie 23 Dec 07:35)", () => {
  const asked = ["What do you do?", "How long have you been a care worker?", "What is a normal day like for you?"];
  assert.ok(repeatOf("Tell me about your job, what work do you do?", asked));
  assert.ok(repeatOf("What do you usually do on a typical day?", asked));
  assert.equal(repeatOf("What are your plans for next year?", asked), "");
  assert.equal(repeatOf("Where do you live?", asked), "");
});

test("a draft that ignores the learner's question, asks two things or repeats gets a retry", () => {
  const hist = [{ r: "e", t: "What do you do?" }, { r: "c", t: "I'm a care worker. Do you like your job?" }];
  assert.match(turnProblem({ own: "", line: "planned", action: "next_question" }, { next: "Tell me about your family." }, hist, true), /did not answer/);
  assert.match(turnProblem({ own: "What music do you like? And who is your favourite singer?", line: "none", action: "follow_up" }, {}, hist, false), /two questions/);
  assert.match(turnProblem({ own: "What is your job?", line: "none", action: "follow_up" }, {}, hist, false), /repeats/);
  assert.equal(turnProblem({ own: "Yes, I love it. Where do you work?", line: "none", action: "answered_question" }, {}, hist, true), "");
});

// Jamie 23 Dec 09:05 fixtures
import { safeTurn } from "../src/examiner.js";
import { composeSay } from "../src/lines.js";
test("Jamie 09:05: a reaction alone doesn't answer; own + planned question is two questions; fallback is safe", () => {
  const hist = [{ r: "e", t: "What kind of music do you like?" }, { r: "c", t: "I like jazz. Do you like jazz?" }];
  const last = "I like jazz. Do you like jazz?", b = { next: "How often do you go to concerts?" };
  assert.match(turnProblem({ own: "Lovely. What music do you listen to?", line: "none", action: "follow_up" }, {}, hist, true, last), /did not answer/);
  assert.match(turnProblem({ own: "Where do you listen to it?", line: "planned", action: "follow_up" }, b, hist, false, ""), /two questions/);
  const say = composeSay(safeTurn({ own: "Lovely. What music do you listen to?", line: "planned" }, b, hist, true, last), b, hist).say;
  assert.match(say, /^.*Yes, I do/);
  assert.equal((say.match(/\?/g) || []).length, 1);
});
test("Jamie 09:05: different 'how long' questions are not repeats", () => {
  assert.equal(repeatOf("How long have you lived here?", ["How long have you been married?"]), "");
  assert.equal(repeatOf("How long did the journey take?", ["How long have you lived here?"]), "");
  assert.ok(repeatOf("How long have you worked there?", ["How long have you been a care worker?"]));
  assert.ok(repeatOf("Tell me about your job, what work do you do?", ["What do you do?"]));
  for (const t of ["Could you say that again, please?", "Pardon?"]) assert.equal(learnerAsked(t), false, t);
});

// Test 2 (26 Dec): Gemma and GLM labelled a plain first answer "repeated"; Gemma's report leaked "[Note: …".
import { fixRepeated, sameAnswer, cleanNote, stripNotes } from "../src/examiner.js";
test("a first answer is never left as 'repeated'", () => {
  const hist = [{ r: "e", t: "Why did you start cooking?" }];
  const out = fixRepeated({ open: "o27", own: "", line: "last", action: "redirect", relevance: "repeated" }, { next: "What do you like to cook?" }, hist, "I started because I wanted to eat healthy food.");
  assert.equal(out.relevance, "on_topic");
  assert.equal(out.open, "none");
  assert.equal(out.line, "planned");
  assert.equal(out.action, "next_question");
  // A follow-up that was fine keeps its words; only the label changes.
  const f = fixRepeated({ open: "none", own: "I understand. What did you cook first?", line: "none", action: "follow_up", relevance: "repeated" }, {}, hist, "I started because I wanted to eat healthy food.");
  assert.equal(f.relevance, "on_topic"); assert.equal(f.own, "I understand. What did you cook first?");
  // The latest answer already at the end of the history is not compared with itself.
  const h2 = hist.concat([{ r: "c", t: "I started because I wanted to eat healthy food." }]);
  assert.equal(fixRepeated({ relevance: "repeated", action: "follow_up", line: "none", own: "Why?" }, {}, h2, "I started because I wanted to eat healthy food.").relevance, "on_topic");
});
test("a real repeat keeps 'repeated'", () => {
  const hist = [{ r: "e", t: "What do you do?" }, { r: "c", t: "I like football very much, it is my hobby." }, { r: "e", t: "Where do you live?" }];
  const o = { open: "o27", own: "", line: "last", action: "redirect", relevance: "repeated" };
  assert.deepEqual(fixRepeated(o, {}, hist, "I like football very much, it is my hobby"), o);
  assert.ok(sameAnswer("I like football very much", "I like football very much, it is my hobby"));
  assert.ok(!sameAnswer("I live in Leeds with my wife", "I like football very much, it is my hobby"));
});
test("notes the model writes to itself are removed from the report", () => {
  assert.equal(cleanNote("Use the past. Here is a model answer: It was fun. [Note: 'It was very fun...' is"), "Use the past. Here is a model answer: It was fun.");
  assert.equal(cleanNote("Here is a model answer: It was really good."), "It was really good.");
  assert.equal(cleanNote("Say 'went'. (Note: the learner used go.) Good."), "Say 'went'. Good.");
  assert.equal(cleanNote("用過去式 went。"), "用過去式 went。");
  const r = stripNotes({ topic: { grade: "B", why_zh: "Good. [Note: check this]", flags: [] }, corrections: [{ said: "I go", better: "I went", why_zh: "Past. [NB internal" }, { said: "[Note: x]", better: "y", why_zh: "z" }] });
  assert.equal(r.topic.why_zh, "Good."); assert.equal(r.corrections.length, 1); assert.equal(r.corrections[0].why_zh, "Past.");
});
