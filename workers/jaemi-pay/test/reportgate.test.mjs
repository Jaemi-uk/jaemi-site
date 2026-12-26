// Jamie 26 Dec 15:58/16:00: a report in the wrong language, or with notes or raw data, is never shown trimmed.
// It gets one new draft; if that is also wrong, the report counts as our service failure and the mock is given back.
import test from "node:test";
import assert from "node:assert/strict";
import { token, makeEnv, caller, lastAI, aiReplies } from "./harness.mjs";

const env = makeEnv({});
const call = caller(env);
const A = (method, path, json) => call(method, path, { auth: env.ADMIN_KEY, json });
const H = [{ r: "e", p: 1, t: "Why did you start cooking?" }, { r: "c", p: 1, t: "I go to a class yesterday." }, { r: "e", p: 2, t: "How do you travel?" }, { r: "c", p: 2, t: "By bus." }];

test("an unusable report gets one new draft, then counts as our failure (mock given back)", async () => {
  await A("PUT", "/v1/admin/guard", { turnstile: false, confirm_raise_cap: true });
  await A("POST", "/v1/admin/grant", { uid: "rg1", courses: ["b1"] });
  const t = await token("rg1", "rg1@example.com");
  const keep = aiReplies.report;
  const english = { ...keep, summary_zh: "Good overall. [Note: check the tense] Here is a model answer: I went to a class." };
  try {
    // 1) bad, then the fixed harness reply on the retry? The harness replies the same each time, so: always bad -> 503.
    aiReplies.report = english;
    let s = await call("POST", "/v1/mock/start", { auth: t, json: {} });
    const h = { "x-jaemi-mock-pass": s.body.mock_pass }, n = lastAI.length;
    let r = await call("POST", "/v1/examiner/report", { auth: t, json: { history: H, lang: "zh-HK" }, headers: h });
    assert.equal(r.status, 503); assert.equal(r.body.error, "report_unusable");
    assert.equal(lastAI.length - n, 2, "exactly one new draft");
    assert.match(JSON.stringify(lastAI.at(-1).body.messages), /LAST DRAFT WAS NOT USABLE/);
    assert.ok(!JSON.stringify(r.body).includes("Note"), "nothing from the bad report is shown");
    // The failure is on record for this mock, so leaving with reason "service" gives it back.
    const c = await call("POST", "/v1/mock/cancel", { auth: t, json: { why: "service" }, headers: h });
    assert.equal(c.status, 200, JSON.stringify(c.body));
    // 2) a good report goes straight through, one call.
    aiReplies.report = keep;
    s = await call("POST", "/v1/mock/start", { auth: t, json: {} });
    const n2 = lastAI.length;
    r = await call("POST", "/v1/examiner/report", { auth: t, json: { history: H, lang: "zh-HK" }, headers: { "x-jaemi-mock-pass": s.body.mock_pass } });
    assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(lastAI.length - n2, 1);
  } finally { aiReplies.report = keep; }
});

test("complete/incomplete and the award are decided in code; the words must agree (Jamie 26 Dec 16:25 A)", async () => {
  const { reportProblem, awardOf } = await import("../src/examiner.js");
  const base = (s) => ({ topic: { grade: "B", why_zh: "答得清楚。", flags: [] }, conversation: { grade: "C", why_zh: "可以再講多啲。", flags: [] }, summary_zh: s });
  assert.equal(awardOf("B", "C"), "Merit");
  assert.equal(reportProblem(base("整體表現唔錯，達到 Merit。"), "zh-HK", { incomplete: false }), "");
  assert.match(reportProblem(base("整體表現係 Pass，但都算 Distinction。"), "zh-HK", { incomplete: false }), /names Distinction/);
  assert.match(reportProblem(base("呢次模擬試未完成，不過你講得幾好。"), "zh-HK", { incomplete: false }), /complete/);
  assert.match(reportProblem(base("呢次未完成，但係你今次合格。"), "zh-HK", { incomplete: true }), /INCOMPLETE/);
  assert.match(reportProblem(base("未完成，達到 Merit 水平。"), "zh-HK", { incomplete: true }), /INCOMPLETE/);
  assert.equal(reportProblem(base("呢次模擬試未完成，只係練習回饋。要合格，記住用 because。"), "zh-HK", { incomplete: true }), "");
  // English fixtures in English are fine; English in a Chinese learner's fields is not
  const en = { topic: { grade: "B", why_zh: "Clear answers.", flags: [] }, conversation: { grade: "C", why_zh: "Say a bit more.", flags: [] }, summary_zh: "Good work overall." };
  assert.equal(reportProblem(en, "en", { incomplete: false }), "");
  assert.match(reportProblem(en, "zh-HK", { incomplete: false }), /not in Chinese/);
});
