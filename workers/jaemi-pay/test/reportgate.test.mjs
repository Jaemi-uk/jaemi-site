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
