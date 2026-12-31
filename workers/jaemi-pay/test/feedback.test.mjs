// Learner feedback (B1 31 Dec): one per kind per learner, separate quote consent, own delete, admin list + CSV.
import test from "node:test";
import assert from "node:assert/strict";
import { makeEnv, caller, token } from "./harness.mjs";

test("feedback: course learners save, edit, read and delete their own; consent kept with its exact words; admin lists and exports", async () => {
  const env = makeEnv({ FREE_ONLY_COURSES: "b1" }), call = caller(env), L = env._ledger.inst;
  const t = await token("fb1", "fb1@example.com"); L.grant({ uid: "fb1", courses: ["b1"], actor: "t" });
  const out = await token("fb2", "fb2@example.com");
  const CT = "You can show my words on Jaemi Space with my first name and the first letter of my surname.";
  // not on the course: exam feedback refused, lesson 2 open
  assert.equal((await call("POST", "/v1/feedback", { auth: out, json: { course: "b1", kind: "exam", result: "passed" } })).body.error, "not_on_course");
  assert.equal((await call("POST", "/v1/feedback", { auth: out, json: { course: "b1", kind: "l2", rating: 4 } })).status, 200);
  // bad input
  assert.equal((await call("POST", "/v1/feedback", { auth: t, json: { course: "b1", kind: "exam" } })).body.error, "empty");
  assert.equal((await call("POST", "/v1/feedback", { auth: t, json: { course: "b1", kind: "exam", text: "hi", consent_quote: true } })).body.error, "consent_text_needed");
  const long = "=SUM(A1) " + "x".repeat(900);
  const r = await call("POST", "/v1/feedback", { auth: t, json: { course: "b1", kind: "exam", result: "passed", rating: 5, text: long, consent_quote: true, consent_text: CT, lang: "en" } });
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.saved.text.length, 600); assert.equal(r.body.saved.consent_text, CT); assert.ok(r.body.saved.consent_at);
  // too fast, then an edit replaces it (consent off clears the consent words)
  assert.equal((await call("POST", "/v1/feedback", { auth: t, json: { course: "b1", kind: "exam", text: "again" } })).body.error, "too_fast");
  L.sql.exec("DELETE FROM rate_hits");
  await call("POST", "/v1/feedback", { auth: t, json: { course: "b1", kind: "exam", result: "passed", text: "Clear and kind.", consent_quote: false } });
  let mine = (await call("GET", "/v1/feedback/mine?course=b1", { auth: t })).body.items;
  assert.equal(mine.length, 1); assert.equal(mine[0].text, "Clear and kind."); assert.equal(mine[0].consent_quote, false); assert.equal(mine[0].consent_text, null);
  // admin list + CSV (formula guarded)
  L.sql.exec("DELETE FROM rate_hits");
  await call("POST", "/v1/feedback", { auth: t, json: { course: "b1", kind: "mock", text: long } });
  const A = (p) => call("GET", p, { auth: env.ADMIN_KEY });
  const li = (await A("/v1/admin/feedback?course=b1")).body; assert.equal(li.count, 3); assert.equal(li.items[0].email !== undefined, true);
  const csvRes = await A("/v1/admin/feedback?course=b1&format=csv");
  const csvText = typeof csvRes.body === "string" ? csvRes.body : csvRes.text || "";
  assert.ok(csvText.includes("'=SUM"), "formula escaped in CSV");
  // delete: gone for good
  assert.equal((await call("DELETE", "/v1/feedback/mock?course=b1", { auth: t })).body.deleted, true);
  mine = (await call("GET", "/v1/feedback/mine?course=b1", { auth: t })).body.items; assert.deepEqual(mine.map((x) => x.kind), ["exam"]);
  assert.equal((await A("/v1/admin/feedback")).body.count, 2);
});
