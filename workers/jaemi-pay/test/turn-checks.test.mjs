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
  assert.match(turnProblem({ own: "", line: "planned", action: "next_question" }, { next: "Tell me about your family." }, hist, true), /ignored/);
  assert.match(turnProblem({ own: "What music do you like? And who is your favourite singer?", line: "none", action: "follow_up" }, {}, hist, false), /two questions/);
  assert.match(turnProblem({ own: "What is your job?", line: "none", action: "follow_up" }, {}, hist, false), /repeats/);
  assert.equal(turnProblem({ own: "Yes, I love it. Where do you work?", line: "none", action: "answered_question" }, {}, hist, true), "");
});
