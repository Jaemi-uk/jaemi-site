import test from "node:test";
import assert from "node:assert/strict";
import { checkReport, grammarIssues, newFacts, shortValid } from "../src/reportcheck.js";
// Jamie 26 Dec 12:14: the live report broke grammar (because + so), ignored the second sentence, "corrected" a valid
// "No, never." and its better answers invented facts. These exact exchanges must never reach the learner like that.
const hist = [
  { r: "e", t: "Why do you prefer working at night?", p: 2 },
  { r: "c", t: "Because I usually sleep at night.", p: 2 },
  { r: "c", t: "I have learned to rest before my shift.", p: 2 },
  { r: "e", t: "Have you ever worked in an office?", p: 2 },
  { r: "c", t: "No, never.", p: 2 },
  { r: "e", t: "How long have you lived in your town?", p: 2 },
  { r: "c", t: "I live here since March.", p: 2 },
  { r: "e", t: "What did you do last weekend?", p: 2 },
  { r: "c", t: "I go to the park with my son.", p: 2 },
];
test("Jamie's live report: bad corrections and invented model answers are removed", () => {
  const r = {
    corrections: [
      { said: "Because I usually sleep at night.", better: "Because I usually sleep at night, so it is hard to stay awake at work.", why_zh: "" },
      { said: "No, never.", better: "No, I have never worked in an office.", why_zh: "" },
      { said: "I live here since March.", better: "I've lived here since March.", why_zh: "" },
      { said: "I go to the park with my son.", better: "I went to the park with my son.", why_zh: "" },
      { said: "I go to the park with my son.", better: "I went to the big park in town with my son and my wife.", why_zh: "" },
    ],
    model_answers: [
      { question: "Why do you prefer working at night?", answer: "I prefer working at night because I usually sleep at night, so I feel tired in the day.", extra: "" },
      { question: "Why do you prefer working at night?", answer: "I usually sleep in the day because I work nights.", extra: "" },
      { question: "Have you ever worked in an office?", answer: "No, never. I have worked in a hospital for five years.", extra: "" },
      { question: "What did you do last weekend?", answer: "I went to the park with my son.", extra: "We played football and had a picnic." },
    ],
  };
  const dropped = checkReport(r, hist);
  assert.deepEqual(r.corrections.map((c) => c.better), ["I've lived here since March.", "I went to the park with my son."]);
  assert.deepEqual(r.model_answers.map((m) => m.answer), ["I went to the park with my son."]);
  assert.equal(r.model_answers[0].extra, "We played football and had a picnic.");
  assert.equal(dropped.length, 6);
});
test("grammar check", () => {
  assert.ok(grammarIssues("Because I sleep at night, so I am tired.").length);
  assert.ok(grammarIssues("Although it was cold, but we went out.").length);
  assert.ok(grammarIssues("I didn't went there.").length);
  assert.ok(grammarIssues("I have lived here since two years.").length);
  assert.ok(grammarIssues("It is more better.").length);
  assert.deepEqual(grammarIssues("I like it because it's so quiet."), []);
  assert.deepEqual(grammarIssues("I've lived here since March, so I know the area."), []);
  assert.deepEqual(grammarIssues("I went to the park because it was sunny."), []);
  assert.deepEqual(grammarIssues("Although it was cold, we went out."), []);
});
test("short answers that really answer are valid", () => {
  for (const s of ["No, never.", "Yes, I have.", "No.", "Yes, sometimes.", "Not really."]) assert.ok(shortValid(s), s);
  for (const s of ["No go park yesterday", "I live here since March"]) assert.ok(!shortValid(s), s);
});
test("facts are compared by word, ignoring grammar", () => {
  assert.deepEqual(newFacts("I've lived here since March.", "I live here since March"), []);
  assert.deepEqual(newFacts("I went to the park with my son.", "I go to the park with my son"), []);
  assert.deepEqual(newFacts("I have learned to rest before my shifts.", "I have learn to rest before my shift"), []);
  assert.ok(newFacts("I have worked in a hospital.", "No, never").includes("hospital"));
});
