import { composeSay } from "../src/lines.js";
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
  // Since 26 Dec 19:59 an ignored question needs no second draft: composeSay gives the persona's answer.
  assert.match(composeSay({ own: "", line: "planned", action: "answered_question" }, { next: "Tell me about your family.", said: "I'm a care worker. Do you like your job?" }, hist).say, /^Yes, I do\. Most days, anyway! Tell me about your family\.$/);
  // Since 26 Dec the composed line keeps only ONE question (lines.js oneOfEach), so a two-question draft can't reach the learner.
  assert.equal((composeSay({ own: "What music do you like? And who is your favourite singer?", line: "none", action: "follow_up" }, {}, hist).say.match(/\?/g) || []).length, 1);
  assert.match(turnProblem({ own: "What is your job?", line: "none", action: "follow_up" }, {}, hist, false), /repeats/);
  assert.equal(turnProblem({ own: "Yes, I love it. Where do you work?", line: "none", action: "answered_question" }, {}, hist, true), "");
});

// Jamie 23 Dec 09:05 fixtures
import { safeTurn } from "../src/examiner.js";
test("Jamie 09:05: a reaction alone doesn't answer; own + planned question is two questions; fallback is safe", () => {
  const hist = [{ r: "e", t: "What kind of music do you like?" }, { r: "c", t: "I like jazz. Do you like jazz?" }];
  const last = "I like jazz. Do you like jazz?", b = { next: "How often do you go to concerts?" };
  assert.equal(turnProblem({ own: "Lovely. What music do you listen to?", line: "none", action: "follow_up" }, {}, hist, true, last), "");
  assert.equal(composeSay({ own: "Where do you listen to it?", line: "planned", action: "follow_up" }, b, hist).say, "How often do you go to concerts?");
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
import { fixRepeated, sameAnswer, cleanNote, stripNotes, reportProblem } from "../src/examiner.js";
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

test("Jamie 16:00: a changed fact, a negation or an added fact is never 'the same answer'", () => {
  assert.equal(sameAnswer("I live in London with my wife and two daughters", "I live in Leeds with my wife and two daughters"), false);
  assert.equal(sameAnswer("I live in Leeds with my wife and two daughters", "I live in London with my wife and two daughters"), false);
  assert.equal(sameAnswer("I like to go to the park with my friends", "I do not like to go to the park with my friends"), false);
  assert.equal(sameAnswer("I do not like to go to the park with my friends", "I like to go to the park with my friends"), false);
  assert.equal(sameAnswer("I like football and I play every Sunday with my son", "I like football"), false); // added facts
  assert.equal(sameAnswer("Yes.", "Yes."), false); // too short to call a repeat
  assert.equal(sameAnswer("I like football very much", "I like football very much, it is my hobby"), true);
  assert.equal(sameAnswer("My hobby is football", "I really like football, it is my hobby"), true);
  // The label stays only for a real repeat.
  const hist = [{ r: "e", t: "Where do you live?" }, { r: "c", t: "I live in Leeds with my wife and two daughters." }, { r: "e", t: "Where did you live before?" }];
  assert.equal(fixRepeated({ relevance: "repeated", action: "redirect", open: "o27", line: "last", own: "" }, { next: "What do you do?" }, hist, "I live in London with my wife and two daughters.").relevance, "on_topic");
});
const goodRep = (o = {}) => ({ topic: { grade: "B", why_zh: "你講到點樣開始煮嘢食，內容清楚。", flags: [] }, conversation: { grade: "C", why_zh: "對話部分可以多啲講原因。", flags: [] }, summary_zh: "整體唔錯，下次記得用過去式講 went。", corrections: [{ said: "I go there yesterday", better: "I went there yesterday", why_zh: "講尋日要用過去式 went。" }], fixes: [{ title_zh: "過去式", how_zh: "練習第 2 課。", lesson: "l2" }], model_answers: [{ question: "Q", answer: "I went there yesterday.", extra: "" }], ...o });
test("Jamie 15:58/16:00: a report with the wrong language, notes, model-answer lead-ins or raw data is rejected, not trimmed", () => {
  assert.equal(reportProblem(goodRep(), "zh-HK"), "");
  assert.match(reportProblem(goodRep({ summary_zh: "Good work overall. Use the past tense next time." }), "zh-HK"), /not in Chinese/);
  assert.match(reportProblem(goodRep({ corrections: [{ said: "I go", better: "I went", why_zh: "用過去式。Here is a model answer: I went there." }] }), "zh-HK"), /model answer/);
  assert.match(reportProblem(goodRep({ summary_zh: "整體唔錯。 {\"said\": \"I go\", \"better\": \"I went\"}" }), "zh-HK"), /raw data/);
  assert.match(reportProblem(goodRep({ summary_zh: "整體唔錯。[Note: 'It was very fun' is" }), "zh-HK"), /note/);
  const en = goodRep({ topic: { grade: "B", why_zh: "You explained clearly why you started cooking.", flags: [] }, conversation: { grade: "C", why_zh: "Give more reasons. You said: I go there.", flags: [] }, summary_zh: "Good overall.", corrections: [], fixes: [{ title_zh: "Past tense", how_zh: "Practise Lesson 2.", lesson: "l2" }] });
  assert.equal(reportProblem(en, "en"), "");
  assert.match(reportProblem({ ...en, summary_zh: "整體唔錯" }, "en"), /not in English/);
  assert.match(reportProblem({ ...goodRep(), topic: { grade: "E" } }, "zh-HK"), /grades/);
});
