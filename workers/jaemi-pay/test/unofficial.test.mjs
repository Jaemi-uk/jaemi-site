// Unofficial practice result (Jaemi 29 Dec 23:38): strong, borderline, weak, off-topic and nonsense sample mocks.
import test from "node:test";
import assert from "node:assert/strict";
import { codeReport } from "../src/codereport.js";

const T1 = [
  ["Can you tell me about your topic?", "My topic is my job as a care worker. I've worked in a care home for three years because I like helping people."],
  ["What do you do every day?", "Every day I help old people get up and have breakfast. Then we go for a walk if the weather is good."],
  ["What was the hardest part?", "The hardest part was the night shifts last year, because I was always tired and I couldn't see my family."],
  ["What are your plans?", "Next year I'm going to do a course, so I can become a senior carer. I think it will be difficult but useful."],
  ["What have you learned?", "I've learned to be patient. I also learned a lot of English from the residents. What about you, do you like your job?"],
];
const T2 = [
  ["Have you been to a concert recently?", "Yes, I have. I went to a concert in Manchester last month and it was amazing because the singer was great."],
  ["What kind of music do you like?", "I like pop music more than rock, because it's happy and I can sing along in the car."],
  ["How often do you listen to music?", "I listen to music every day on the bus. It helps me relax after work."],
  ["What did you do last weekend?", "Last weekend I visited my sister and we cooked a big dinner together. It was really nice."],
  ["What are you going to do next weekend?", "I'm going to stay at home and watch a film, because I need a rest. And you, what will you do?"],
];
const mk = (t1, t2, o = {}) => ({
  lang: o.lang || "en", topic: "My job as a care worker", points: ["Daily work", "The hardest part", "My plans", "What I have learned"],
  points_total: 4, points_done: o.pts ?? 4, complete: o.complete ?? true, early: !!o.early,
  asked: { 1: o.ask1 ?? true, 2: o.ask2 ?? true },
  pairs: [...t1.map(([q, a], i) => ({ part: 1, q, a, rel: o.rel ? o.rel(1, i, a) : "on_topic", conf: o.conf ?? 0.9 })),
          ...t2.map(([q, a], i) => ({ part: 2, q, a, rel: o.rel ? o.rel(2, i, a) : "on_topic", conf: o.conf ?? 0.9, sub: "c5" }))],
  history: [...t1.flatMap(([q, a]) => [{ r: "e", p: 1, t: q }, { r: "c", p: 1, t: a }]), ...t2.flatMap(([q, a]) => [{ r: "e", p: 2, t: q }, { r: "c", p: 2, t: a }])],
});
const U = (b) => codeReport(b).unofficial;
const shortA = ["Care worker.", "I help people.", "It is hard.", "Yes.", "I like it."];

test("strong learner: likely pass in both parts, quotes a strong answer", () => {
  const u = U(mk(T1, T2));
  assert.equal(u.overall, "pass", JSON.stringify(u));
  assert.match(u.topic.reasons[0], /A strong answer/);
});
test("strong learner whose answers had no judgement still passes when they are about the questions", () => {
  assert.equal(U(mk(T1, T2, { rel: () => "" })).overall, "pass");
});
test("borderline: good answers but no question to the examiner and one part with little variety", () => {
  const plain = T2.map(([q]) => [q, "I like music and I listen to it on the bus every day with my friends."]);
  const u = U(mk(T1, plain.map(([q, a], i) => [q, a.replace("music", "music " + i)]), { ask2: false }));
  assert.equal(u.overall, "border", JSON.stringify(u));
});
test("weak learner: very short answers and no questions is not yet", () => {
  const u = U(mk(T1.map(([q], i) => [q, shortA[i]]), T2.map(([q], i) => [q, shortA[i]]), { ask1: false, ask2: false }));
  assert.ok(["notyet", "unknown"].includes(u.overall), JSON.stringify(u));
  assert.notEqual(u.overall, "pass");
});
test("off-topic learner (judged off topic, clearly heard) is not yet", () => {
  const u = U(mk(T1, T2, { rel: (ph, i) => (i < 4 ? "off_topic" : "on_topic") }));
  assert.equal(u.overall, "notyet");
  assert.match(u.topic.reasons.join(" "), /didn't answer the question/);
});
test("nonsense with no judgement never passes", () => {
  const nons = ["banana apple orange", "blah blah blah", "ok ok ok yes", "la la la la", "car dog sky"];
  for (const rel of [() => "", () => "nonsense"]) {
    const u = U(mk(T1.map(([q], i) => [q, nons[i]]), T2.map(([q], i) => [q, nons[i]]), { rel, ask1: false, ask2: false }));
    assert.notEqual(u.overall, "pass", JSON.stringify(u));
    assert.notEqual(u.overall, "border", JSON.stringify(u));
  }
});
test("off-topic English with no judgement is left out, never a pass", () => {
  const off = ["I like football and I play it on Sundays with my brother.", "My favourite food is pizza with cheese.", "I am going to buy a new phone soon.", "The weather was cold yesterday so I stayed in bed.", "My cat is black and white and very lazy."];
  const u = U(mk(T1.map(([q], i) => [q, off[i]]), T2.map(([q], i) => [q, off[i]]), { rel: () => "" }));
  assert.notEqual(u.overall, "pass", JSON.stringify(u));
});
test("uncertain hearing never lowers it: off-topic labels with low confidence don't count", () => {
  assert.equal(U(mk(T1, T2, { rel: (ph, i) => (i < 3 ? "off_topic" : "on_topic"), conf: 0.5 })).overall, "pass");
});
test("unfinished mock: no overall verdict", () => {
  const u = U(mk(T1.slice(0, 2), [], { complete: false, early: true, pts: 1 }));
  assert.equal(u.overall, "unknown");
  assert.equal(u.finished, false);
});
test("Cantonese report quotes with Chinese brackets", () => {
  const u = U(mk(T1, T2, { lang: "zh-HK" }));
  assert.match(u.topic.reasons[0], /答得好：「/);
});

test("skipped answers never inflate it: 3 strong answers + 3 silent in a part is not a pass", () => {
  const blank = [["Tell me more?", ""], ["And why?", ""], ["Anything else?", ""]];
  const u = U(mk(T1.slice(0, 3).concat(blank), T2));
  assert.notEqual(u.topic.level, "pass", JSON.stringify(u.topic));
  assert.notEqual(u.overall, "pass");
  assert.ok(u.topic.reasons.some((r) => /didn't answer 3 questions/.test(r)), JSON.stringify(u.topic.reasons));
});
test("one skipped answer out of five is below the 25% line, so it doesn't lower the part", () => {
  const u = U(mk(T1.slice(0, 4).concat([["Anything else?", ""]]), T2));
  assert.equal(u.topic.level, "pass", JSON.stringify(u.topic));
});
test("mostly silent part is not yet", () => {
  const blank = [["Q1?", ""], ["Q2?", ""], ["Q3?", ""], ["Q4?", ""]];
  const u = U(mk(T1.slice(0, 3).concat(blank), T2));
  assert.equal(u.topic.level, "notyet", JSON.stringify(u.topic));
});
test("skipped questions come from the page's unanswered ids: 3 of 5 skipped is not yet", () => {
  const b = mk(T1.slice(0, 3), T2);
  b.unanswered = [{ id: "t4", part: 1 }, { id: "t5", part: 1 }, { id: "t6", part: 1 }];
  const u = U(b);
  assert.equal(u.topic.level, "notyet", JSON.stringify(u.topic));
});
test("a learner's own question or a repeat request never counts as a skipped question", () => {
  const b = mk(T1, T2);
  // the transcript has extra examiner lines with '?' (answering the learner, repeating) but nothing was left unanswered
  b.history.splice(4, 0, { r: "c", p: 1, t: "Sorry, could you say that again?" }, { r: "e", p: 1, t: "Of course. What do you do every day?" }, { r: "e", p: 1, t: "Yes, I do. And you?" });
  b.unanswered = [];
  const u = U(b);
  assert.equal(u.topic.level, "pass", JSON.stringify(u.topic));
});
test("Jamie 01:03: strong answers but evidence incomplete (points_done 1) gives no overall pass", () => {
  const b = mk(T1, T2, { pts: 1 });
  const r = codeReport(b);
  assert.notEqual(r.unofficial.overall, "pass", JSON.stringify(r.unofficial));
  assert.equal(r.unofficial.finished, false);
});
test("Jamie 01:03: second subject not answered (subject_ids c5,c6, only c5 answered) gives no overall pass", () => {
  const b = mk(T1, T2);
  b.subject_ids = ["c5", "c6"];
  const r = codeReport(b);
  assert.notEqual(r.unofficial.overall, "pass", JSON.stringify(r.unofficial));
});
test("Jamie 01:03: the same unclear phrase five times (conf 0) is neutral, never Not yet", () => {
  const same = "I go to the shop because I like it and I buy food there.";
  const t1 = T1.map(([q]) => [q, same]);
  const b = mk(t1, T2, { conf: 0 });
  b.pairs.forEach((x) => { if (x.part === 2) x.conf = 0.9; });
  const u = U(b);
  assert.notEqual(u.topic.level, "notyet", JSON.stringify(u.topic));
});
test("complete strong mock still gets an overall pass", () => {
  const r = codeReport(mk(T1, T2));
  assert.equal(r.unofficial.overall, "pass");
  assert.equal(r.unofficial.finished, true);
});
