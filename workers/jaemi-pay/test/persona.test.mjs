// Jamie 26 Dec 19:59: the mock examiner's answers to a learner's question come from ONE fictional persona per examiner,
// fit the kind of question, never contradict themselves, and say "not sure" naturally when there is no good answer.
import test from "node:test";
import assert from "node:assert/strict";
import { personaAnswer, realAnswer, questionKind, questionTopic } from "../src/persona.js";
import { composeSay } from "../src/lines.js";

const OFTEN = /\b(a lot|too often|every|once|twice|times a|a week|a day|a month|a year|most (days|evenings|weekends|nights)|usually|often|always|daily|weekly)\b/i;
const LONG = /\b(for (about |quite |many |a )?|since|years|months|minutes|as long as)\b/i;
const WHY = /\bbecause\b/i, YN = /^(yes|no|not really|quite often|not very often|on working days|i haven't got)\b/i;
const WHEN = /\b(morning|evening|afternoon|night|weekend|saturday|sunday|monday|tuesday|wednesday|thursday|friday|summer|winter|spring|autumn|september|october|november|december|april|may|o'clock|half past|at about|first thing|after|before|ago|in the|on the|on my way)\b/i;
const WHERE = /\b(at|in|on|from|near|scotland|cornwall|home|online|everywhere)\b/i;
const NOT_SURE = /not sure/i;

const kinds = [
  ["How often do you cook?", "often"], ["How many times a week do you go swimming?", "often"],
  ["How long have you lived there?", "long"], ["How long does your journey take?", "long"],
  ["Why do you like jazz?", "why"], ["What do you like about your job?", "why"],
  ["Who do you go on holiday with?", "who"], ["Where do you usually shop?", "where"],
  ["When do you usually relax?", "when"], ["What time do you start work?", "when"],
  ["What do you do when you feel stressed?", "a"], ["Do you like cooking?", "yn"], ["Have you ever been to Japan?", "yn"],
  ["Can you play the piano?", "yn"], ["Are you a morning person?", "yn"], ["What music do you like?", "a"],
  ["Do you prefer tea or coffee?", "a"], ["Which season do you like best?", "a"],
];
test("persona: the kind of question is recognised", () => {
  for (const [q, k] of kinds) assert.equal(questionKind(q), k, q);
});

const asks = {
  often: ["How often do you cook?", "How often do you go on holiday?", "How often do you play sport?", "How often do you read?", "How often do you see your friends?", "How often do you eat out?"],
  long: ["How long have you been cooking?", "How long have you lived there?", "How long have you done your job?", "How long have you had your pet?", "How long have you been learning?"],
  why: ["Why do you like that music?", "Why do you take that kind of transport?", "Why do you live there?", "Why do you like your job?", "Why do you like that festival?"],
  when: ["When do you usually cook?", "When do you go on holiday?", "When do you play sport?", "When do you read?"],
  where: ["Where do you go on holiday?", "Where do you usually shop?", "Where do you do sport?", "Where do you live?"],
  yn: ["Do you like cooking?", "Do you like music?", "Do you like football?", "Do you have any pets?", "Do you cook every day?", "Do you go swimming every day?"],
};
const check = { often: OFTEN, long: LONG, why: WHY, when: WHEN, where: WHERE, yn: YN };
for (const ex of ["m", "f"]) {
  test(`persona ${ex}: every answer fits the kind of question`, () => {
    for (const [k, qs] of Object.entries(asks)) for (const q of qs) {
      const a = personaAnswer(q, ex, "");
      assert.match(a, check[k], `${ex} ${k}: "${q}" -> "${a}"`);
      assert.doesNotMatch(a, NOT_SURE, q);
    }
  });
  test(`persona ${ex}: the same question always gets the same answer, and facts don't change`, () => {
    for (const q of [...Object.values(asks).flat(), "What do you like to cook?", "What music do you like?"]) assert.equal(personaAnswer(q, ex, ""), personaAnswer(q, ex, ""), q);
    // cooking: the dish named in the open answer is the one in the yes/no answer
    const dish = ex === "m" ? /pasta/i : /curr/i;
    for (const q of ["What do you like to cook?", "Do you like cooking?"]) assert.match(personaAnswer(q, ex, ""), dish, q);
    // pet: never both a dog and a cat
    const pet = ex === "m" ? /dog|max/i : /cat|luna/i, other = ex === "m" ? /\bcat\b|luna/i : /\bdog\b|max/i;
    for (const q of ["Do you have any pets?", "What pets do you have?", "How long have you had your pet?"]) {
      const a = personaAnswer(q, ex, ""); assert.ok(pet.test(a) || !other.test(a), `${q} -> ${a}`); assert.doesNotMatch(a, other, q);
    }
    assert.match(personaAnswer(ex === "m" ? "How often do you feed your cat?" : "How often do you walk your dog?", ex, ""), /^I haven't got a/);
  });
}
test("persona: the two examiners are different people", () => {
  assert.notEqual(personaAnswer("What do you like to cook?", "m"), personaAnswer("What do you like to cook?", "f"));
  assert.notEqual(personaAnswer("How do you get to work?", "m"), personaAnswer("How do you get to work?", "f"));
});
test("persona: private questions get a polite no; no good answer = a natural 'not sure'", () => {
  for (const q of ["How old are you?", "Are you married?", "Do you have children?", "How much do you earn?", "Where exactly do you live?"]) assert.equal(personaAnswer(q, "m"), "I'd rather not say, if that's all right.", q);
  for (const q of ["Do you believe in ghosts?", "What is the meaning of life?", "Is the moon made of cheese?", "Have you ever been to Japan?", "Did you go away last summer?", "Are you a good cook?"]) assert.match(personaAnswer(q, "f"), NOT_SURE, q);
});
test("persona: 'And you?' answers the examiner's own last question", () => {
  assert.equal(personaAnswer("And you?", "m", "What do you usually do at the weekend?"), personaAnswer("What do you usually do at the weekend?", "m"));
  assert.equal(personaAnswer("I like tea. What about you?", "f", "Do you prefer tea or coffee?"), "I prefer coffee, definitely.");
  assert.equal(personaAnswer("I play football. Do you like sport?", "m", ""), "Yes, I do. I go swimming every week.");
});
test("persona: a past question gets a past answer", () => {
  assert.match(personaAnswer("What did you do last weekend?", "m"), /^I went/);
  assert.match(personaAnswer("What did you cook yesterday?", "f"), /^I made/);
});
test("realAnswer: 'I understand.' and other set phrases never count as an answer", () => {
  for (const own of ["I understand.", "I see.", "Good question.", "That's a good question!", "Thank you.", "Sorry, I didn't catch that.", "Interesting. Thank you.", "OK."]) assert.equal(realAnswer(own, "What do you like to cook?"), false, own);
  assert.equal(realAnswer("I love making soup.", "What do you like to cook?"), true);
  assert.equal(realAnswer("I love making soup.", "How often do you cook?"), false); // doesn't say how often
  assert.equal(realAnswer("About twice a week.", "How often do you cook?"), false); // no "I": still not a personal answer
  assert.equal(realAnswer("I cook about twice a week.", "How often do you cook?"), true);
  assert.equal(realAnswer("I like it.", "Why do you like it?"), true);
  assert.equal(realAnswer("It's nice.", "Do you like it?"), false); // a yes/no question needs yes or no
});
test("composeSay: answer first, then ONE question; never 'Good question' or 'I understand' alone", () => {
  const hist = [{ r: "e", t: "What do you like doing at the weekend?" }];
  const say = (said, out, ex = "m") => composeSay({ open: "o32", own: "", line: "planned", action: "answered_question", relevance: "on_topic", ...out }, { said, ex, next: "How often do you see your friends?" }, hist).say;
  assert.equal(say("I go walking. And you?"), "I usually go for a long walk. How often do you see your friends?");
  assert.equal(say("How often do you cook?", { open: "o15", own: "I understand." }), "Most evenings, unless I'm very tired. How often do you see your friends?");
  assert.equal(say("How long have you lived here?", {}, "f"), "For about six years. How often do you see your friends?");
  assert.equal(say("Do you believe in ghosts?", { own: "I understand." }), "Hmm, I'm not sure, to be honest. I haven't really thought about it. How often do you see your friends?");
  for (const q of ["Why do you like walking?", "Where do you live?", "Do you like cooking?", "When do you relax?", "Who do you live with?"]) {
    const s = say(q, { own: "Good question." });
    assert.doesNotMatch(s, /Good question|I understand/, s);
    assert.equal((s.match(/\?/g) || []).length, 1, s);
  }
});
test("persona: every topic and kind has an answer in both voices (nothing empty, nothing cut off)", () => {
  const topics = ["cooking", "restaurants", "coffee", "music", "films", "books", "Christmas", "holidays", "sport", "the bus", "your job", "the weekend", "shopping", "the weather", "your town", "learning", "pets", "your phone", "friends"];
  for (const ex of ["m", "f"]) for (const t of topics) {
    assert.ok(questionTopic("What about " + t + "?"), t);
    for (const q of [`What do you think about ${t}?`, `Why do you like ${t}?`, `Do you like ${t}?`]) {
      const a = personaAnswer(q, ex);
      assert.ok(a && /[.!]$/.test(a) && a.split(" ").length <= 25, `${ex} ${q} -> ${a}`);
    }
  }
});
// Payments review of PR 219: the examiner is always honest about being AI (Jaemi 26 Dec 19:38), in both voices.
test("persona: asked if it is a person or AI, the examiner always says it is AI", () => {
  const qs = ["Are you a real person?", "Are you AI?", "Are you a robot?", "Are you human?", "Is this a real person?", "Is this AI?", "Am I talking to a computer?", "Are you ChatGPT?", "I like it. Are you a real examiner or a robot?", "Is this a recording?"];
  for (const ex of ["m", "f"]) for (const q of qs) assert.equal(personaAnswer(q, ex, ""), "I'm a practice examiner played by AI, not a real person. Let's carry on.", `${ex}: ${q}`);
  // composeSay keeps the honest line even when the model wrote something else
  for (const ex of ["m", "f"]) {
    const s = composeSay({ open: "o32", own: "Yes, I'm a real examiner.", line: "planned", action: "answered_question" }, { said: "Are you a real person?", ex, next: "What do you do at the weekend?" }, []).say;
    assert.equal(s, "I'm a practice examiner played by AI, not a real person. Let's carry on. What do you do at the weekend?");
  }
  assert.equal(personaAnswer("What's your name?", "m"), "My name's Michael.");
  assert.equal(personaAnswer("What is your name?", "f"), "My name's Helen.");
});

// Jamie 26 Dec 22:51: answers must match the exact action, time frame, amount and polarity; unsure = no persona answer.
import { personaSure, AI_LINE, askedPart } from "../src/persona.js";
import { readFileSync } from "node:fs";
test("persona: Jamie's five 22:51 questions get answers that fit, or none", () => {
  assert.equal(personaSure("How often do you travel to work?", "m", ""), "Every working day.");
  assert.equal(personaSure("Do you go swimming every day?", "m", ""), "No, not every day. Once a week, on Sunday mornings.");
  assert.equal(personaSure("Do you go swimming every day?", "f", ""), "Not really, to be honest. I play tennis.");
  for (const ex of ["m", "f"]) assert.equal(personaSure("How many concerts have you been to?", ex, ""), null);
  assert.equal(personaSure("What did you do last Christmas?", "f", ""), "I spent it with my family. We had a lovely, quiet day.");
  assert.equal(personaSure("What did you do last Christmas?", "m", ""), "I had a big family dinner at my sister's house.");
  assert.equal(personaSure("How long have you been taking the bus?", "f", ""), "For about six years, since I moved into my flat.");
  assert.equal(personaSure("How long does it take you to get to work?", "m", ""), "It takes about forty minutes.");
});
// 167 learner questions written by a reviewer who never saw persona.js (test/data/unseen-questions.txt). Each answer, when given,
// must pass the same fit check the model's own answers face, keep the examiner's facts, and AI questions always get the honest line.
test("persona: unseen learner questions, both examiners", () => {
  const Q = readFileSync(new URL("./data/unseen-questions.txt", import.meta.url), "utf8").split("\n").map((x) => x.trim()).filter(Boolean);
  assert.ok(Q.length >= 150);
  let given = 0;
  for (const q of Q) for (const ex of ["m", "f"]) {
    const a = personaSure(q, ex, "");
    if (/\b(real person|robot|recording|machine|human|artificial intelligence|\bai\b)\b/i.test(q) && !/person who/i.test(q)) { assert.equal(a, AI_LINE, q); continue; }
    if (a === null) continue;
    given++;
    if (a !== AI_LINE && !/rather not say/.test(a)) { const k = questionKind(askedPart(q)); const fit = { often: OFTEN, long: LONG, why: WHY, yn: YN, when: WHEN, where: WHERE }[k]; if (fit && !/^I haven't got a/.test(a)) assert.match(a, fit, `${ex} ${k}: "${q}" -> "${a}"`); }
    if (ex === "m") assert.doesNotMatch(a, /\bcat called\b|\bLuna\b|\bbus\b(?! ticket)|tennis|Cornwall/i, q);
    if (ex === "f") assert.doesNotMatch(a, /\bdog called\b|\bMax\b|swimming\b(?!,)|Scotland/i, q);
  }
  assert.ok(given >= 80, "persona answered " + given);
});
