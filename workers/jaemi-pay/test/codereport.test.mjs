// The free learners' report built by our code (26 Dec, after free-AI test 4). Fixtures are the exchanges used in the real-model
// tests 1-4 (education/b1/review/2026-12-26-retest/ai-sample.json); the lesson sentences check that correct English is never "corrected".
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { codeReport, findIssues, languageUsed } from "../src/codereport.js";

const H = (arr) => arr.map(([r, p, t]) => ({ r, p, t }));
const full = {
  lang: "en", complete: true, early: false,
  history: H([["e", 1, "Why did you start cooking?"], ["c", 1, "I started cooking when I moved to the UK because food in restaurants is expensive."], ["e", 1, "What's your favourite dish to cook?"], ["c", 1, "My favourite is chicken curry. I've made it many times and my children love it."],
    ["e", 1, "What do you want to learn to cook next?"], ["c", 1, "I want to learn to make bread, because it's healthier than bread from the supermarket."], ["c", 1, "Do you like cooking?"], ["e", 1, "I do, yes."],
    ["e", 2, "How do you usually travel to work?"], ["c", 2, "I take the bus every day."], ["e", 2, "Have you ever travelled by train in the UK?"], ["c", 2, "Yes, I've been to Edinburgh by train. It was expensive but very comfortable."], ["c", 2, "How do you travel to work?"], ["e", 2, "I usually cycle."],
    ["e", 2, "Which festival do you enjoy most?"], ["c", 2, "I go there yesterday with my friend and we eat many food."], ["e", 2, "What will you do for the next one?"], ["c", 2, "I will cook dumplings with my family."]]),
  pairs: [
    { part: 1, conf: 0.95, q: "Why did you start cooking?", a: "I started cooking when I moved to the UK because food in restaurants is expensive.", rel: "on_topic" },
    { part: 1, conf: 0.95, q: "What's your favourite dish to cook?", a: "My favourite is chicken curry. I've made it many times and my children love it.", rel: "on_topic" },
    { part: 1, conf: 0.95, q: "What do you want to learn to cook next?", a: "I want to learn to make bread, because it's healthier than bread from the supermarket.", rel: "on_topic" },
    { part: 2, conf: 0.95, q: "How do you usually travel to work?", a: "I take the bus every day.", rel: "on_topic" },
    { part: 2, conf: 0.95, q: "Have you ever travelled by train in the UK?", a: "Yes, I've been to Edinburgh by train. It was expensive but very comfortable.", rel: "on_topic" },
    { part: 2, conf: 0.95, q: "Which festival do you enjoy most?", a: "I go there yesterday with my friend and we eat many food.", rel: "on_topic" },
    { part: 2, conf: 0.95, q: "What will you do for the next one?", a: "I will cook dumplings with my family.", rel: "on_topic" }],
};

test("code report: the learner's real mistake gets one correct fix, the learner's question is seen, no grade and no award", () => {
  const r = codeReport(full);
  assert.equal(r.source, "code");
  assert.deepEqual(r.corrections.map((c) => c.better), ["I went there yesterday with my friend and we ate a lot of food."]);
  assert.match(r.conversation.why_zh, /asked the examiner a question/); // Groq said the learner didn't (test 4)
  // Words alone can't show pronunciation or fluency: no grade, no predicted award, never "ready" (Jamie 26 Dec 19:01).
  assert.equal(r.topic.grade, ""); assert.equal(r.conversation.grade, "");
  assert.equal(r.award, null); assert.equal(r.complete, true); assert.equal(r.status, "practice");
  assert.match(r.summary_zh, /gives no grade and doesn't say whether you're ready to book/);
  // The unofficial result (Jaemi 29 Dec 23:38) has its own level words; everything else still names no award.
  assert.ok(!/\b(merit|distinction|pass|ready to book\.)/i.test(JSON.stringify({ ...r, unofficial: null }).replace(/whether you're ready to book/g, "")));
  assert.match(r.summary_zh, /only check common grammar mistakes/);
  // every quoted sentence is the learner's own words
  const own = full.history.filter((h) => h.r === "c").map((h) => h.t).join(" ");
  for (const ph of ["topic", "conversation"]) for (const m of r[ph].why_zh.matchAll(/"([^"]+)"/g)) assert.ok(own.includes(m[1].replace(/…$/, "")), m[1]);
  // no sentence quoted twice in one part
  for (const ph of ["topic", "conversation"]) { const q = [...r[ph].why_zh.matchAll(/"([^"]+)"/g)].map((m) => m[1]); assert.equal(new Set(q).size, q.length, r[ph].why_zh); }
});

test("code report: Chinese learner gets every learner line in Chinese; incomplete mock gives no award and says so once", () => {
  const r = codeReport({ ...full, lang: "zh-HK" });
  for (const t of [r.topic.why_zh, r.conversation.why_zh, r.summary_zh, ...r.corrections.map((c) => c.why_zh), ...r.fixes.map((f) => f.title_zh + f.how_zh)]) assert.match(t, /[\u4e00-\u9fff]/);
  const weak = codeReport({ lang: "en", early: true, complete: false, history: H([["e", 1, "Why did you start cooking?"], ["c", 1, "Yes."], ["c", 1, "Banana banana purple Tuesday."], ["c", 1, "Because hungry."], ["c", 1, "Rice."]]),
    pairs: [{ part: 1, conf: 0.95, q: "Why did you start cooking?", a: "Yes.", rel: "no_answer" }, { part: 1, conf: 0.95, q: "Can you tell me more?", a: "Banana banana purple Tuesday.", rel: "nonsense" }, { part: 1, conf: 0.95, q: "Why did you start cooking?", a: "Because hungry.", rel: "on_topic" }, { part: 1, conf: 0.95, q: "What's your favourite dish?", a: "Rice.", rel: "on_topic" }] });
  assert.equal(weak.award, null); assert.equal(weak.status, "incomplete"); assert.equal(weak.topic.grade, "");
  assert.match(weak.conversation.why_zh, /didn't reach this part/);
  assert.ok(!/estimate/.test(weak.summary_zh)); assert.match(weak.fixes[0].title_zh, /Answer the question/);
  assert.ok(weak.fixes.some((f) => /Because hungry/.test(f.how_zh)), "a mistake with no safe correction is quoted in its fix");
  assert.ok(!weak.topic.why_zh.includes("Because hungry"), "\"Because hungry.\" is not shown as Grade 5 language");
});

test("code report: rules fix only real mistakes (typical B1 mistakes caught, correct and tricky sentences left alone)", () => {
  const fix = (s) => (findIssues(s)[0] || {}).better;
  assert.equal(fix("I live here since three years."), "I've lived here for three years.");
  assert.equal(fix("She go to school by bus."), "She goes to school by bus.");
  assert.equal(fix("I didn't went to work yesterday."), "I didn't go to work yesterday.");
  assert.equal(fix("How many money do you spend?"), "How much money do you spend?");
  for (const ok of ["My mum died last month and I feel very sad.", "Last year I started a new job and I enjoy it.", "Did he go to the party?", "I usually go to work by bus.", "I've been here since 2022.", "Yesterday I didn't go to work.", "Many people go to the festival.", "I have two children and they go to school nearby."])
    assert.deepEqual(findIssues(ok), [], ok);
  assert.ok(!("future" in languageUsed(["I'm going to the shop."])));
});

// Jamie 26 Dec 19:01: a wrong correction is worse than a missed one. 187 correct spoken sentences, written to catch the
// patterns each rule could misread (frequency "for two days a week", plans "for 2027", "He and she work", "Because I cook",
// "I saw him go", past mixed with now). Offline the rules were also run on 33,182 sentences of edited published English
// (Brown corpus, not committed): the only hits were the non-standard "He don't care".
test("code report: no correct sentence is ever corrected (spoken fixture)", () => {
  const S = readFileSync(new URL("./fixtures/spoken-correct.txt", import.meta.url), "utf8").split("\n").map((x) => x.trim()).filter(Boolean);
  assert.ok(S.length >= 180);
  const wrong = S.map((s) => [s, findIssues(s)]).filter(([, i]) => i.length).map(([s, i]) => s + " => " + i.map((x) => x.better || x.rules).join(" | "));
  assert.deepEqual(wrong, []);
});
test("code report: typical mistakes still get the right fix", () => {
  const fix = (s) => (findIssues(s)[0] || {}).better;
  const cases = {
    "Yesterday I go to the park with my children.": "Yesterday I went to the park with my children.",
    "Last weekend I go to the park and we have a picnic.": "Last weekend I went to the park and we had a picnic.",
    "I live in the UK for five years.": "I've lived in the UK for five years.",
    "I work at the hospital since 2021.": "I've worked at the hospital since 2021.",
    "I've lived in the UK for 2019.": "I've lived in the UK since 2019.",
    "My husband have a car.": "My husband has a car.",
    "My son like football.": "My son likes football.",
    "It make me happy.": "It makes me happy.",
    "Did you saw the match?": "Did you see the match?",
    "There is many traffic in the morning.": "There is a lot of traffic in the morning.",
  };
  for (const [a, b] of Object.entries(cases)) assert.equal(fix(a), b, a);
  assert.deepEqual(findIssues("Because tired.").map((x) => x.rules[0]), ["because_verb"]);
});
test("code report: the same answer again doesn't count as answering", () => {
  const A = "I like cooking because it is relaxing and I cook every day.";
  const pairs = [1, 1, 1, 2, 2, 2].map((p, i) => ({ part: p, conf: 0.95, q: "Question " + i + "?", a: A, rel: "on_topic" }));
  const r = codeReport({ lang: "en", complete: true, pairs, history: pairs.flatMap((x) => [{ r: "e", p: x.part, t: x.q }, { r: "c", p: x.part, t: x.a }]) });
  assert.match(r.topic.why_zh, /You answered 1 of 3 questions/); assert.match(r.topic.why_zh, /not the same one again/);
  assert.match(r.conversation.why_zh, /You answered 0 of 3/);
});
