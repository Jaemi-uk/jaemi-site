// No money-back promise (REFUND_DAYS=0): the buyer gives up the 14-day cancellation right only with an express,
// ticked request + acknowledgement before paying, confirmed afterwards on the emailed invoice. Run: node --test test/
import test from "node:test";
import assert from "node:assert/strict";
import { token, st, makeEnv, caller } from "./harness.mjs";

const TERMS = "https://jaemispace.com/education/course-terms/";
const A = (call, env) => (m, p, json) => call(m, p, { auth: env.ADMIN_KEY, json });

test("no terms published: sales stay paused, nothing goes to Stripe", async () => {
  const env = makeEnv({ REFUND_DAYS: "0" }), call = caller(env);
  assert.equal((await A(call, env)("POST", "/v1/admin/products", { lookup_key: "course_b1", name: "B1", courses: ["b1"], amount: 1999 })).status, 201);
  const before = Object.keys(st.sessions).length;
  const r = await call("POST", "/v1/checkout", { auth: await token("u0", "a@example.com"), json: { product: "course_b1", return: "https://jaemispace.com/lab/b1-speak/" } });
  assert.equal(r.status, 503); assert.equal(r.body.error, "terms_needed");
  assert.equal(Object.keys(st.sessions).length, before);
});

test("checkout asks for the tick, and the confirmation is on the emailed invoice", async () => {
  const env = makeEnv({ REFUND_DAYS: "0", TERMS_URL: TERMS }), call = caller(env), L = env._ledger;
  const t = await token("u1", "b@example.com");
  const co = await call("POST", "/v1/checkout", { auth: t, json: { product: "course_b1", return: "https://jaemispace.com/lab/b1-speak/" } });
  assert.equal(co.status, 200, JSON.stringify(co.body));
  const s = st.sessions[co.body.id], f = s.f;
  assert.equal(f["consent_collection[terms_of_service]"], "required");
  assert.match(f["custom_text[terms_of_service_acceptance][message]"], /access to the course to start straight away.*lose my 14-day right to cancel once access starts/);
  assert.ok(!/money-back/.test(f["custom_text[terms_of_service_acceptance][message]"]), "no promise is mentioned");
  assert.equal(f["invoice_creation[enabled]"], "true");
  assert.match(f["invoice_creation[invoice_data][description]"], /asked for access to start straight away and acknowledged/);
  assert.match(f["invoice_creation[invoice_data][footer]"], /Consumer Rights Act 2015/);
  assert.equal(f["metadata[consent]"], "c1-2026-12-noncancel");
  // pay; the ticked consent is kept in the audit log with the order
  Object.assign(s, { status: "complete", payment_status: "paid", consent: { terms_of_service: "accepted" }, invoice: "in_1", metadata: { ...s.metadata, consent: f["metadata[consent]"] } });
  assert.equal((await call("POST", "/v1/confirm", { auth: t, json: { session: s.id } })).status, 200);
  const ev = L.db.prepare("SELECT * FROM events WHERE type = 'order.consent'").all();
  assert.equal(ev.length, 1); assert.match(ev[0].data, /accepted/); assert.match(ev[0].data, /noncancel/);
  // the zh tick is a proper translation, not English
  const zh = await call("POST", "/v1/checkout", { auth: await token("u9", "z@example.com"), json: { product: "course_b1", lang: "zh", return: "https://jaemispace.com/lab/b1-speak/" } });
  assert.match(st.sessions[zh.body.id].f["custom_text[terms_of_service_acceptance][message]"], /失去法定嘅 14 日取消權/);
  // no self-refund button; the purchase says so
  const p = (await call("GET", "/v1/purchases", { auth: t })).body;
  assert.equal(p.refund_days, 0); assert.equal(p.purchases[0].refundable, false);
  const rf = await call("POST", "/v1/refund", { auth: t, json: { purchase: s.id } });
  assert.equal(rf.status, 403); assert.equal(rf.body.error, "no_self_refund");
  // Jaemi can still refund a faulty purchase from admin
  const ar = await A(call, env)("POST", "/v1/admin/refund", { purchase: s.id });
  assert.ok(ar.status < 300, JSON.stringify(ar.body));
});

test("with a money-back promise nothing changes: promise wording, no invoice fee", async () => {
  const env = makeEnv({ TERMS_URL: TERMS }), call = caller(env);
  const co = await call("POST", "/v1/checkout", { auth: await token("u2", "c@example.com"), json: { product: "course_b1", return: "https://jaemispace.com/lab/b1-speak/" } });
  const f = st.sessions[co.body.id].f;
  assert.match(f["custom_text[terms_of_service_acceptance][message]"], /14-day money-back promise/);
  assert.equal(f["invoice_creation[enabled]"], undefined);
  assert.equal((await call("GET", "/v1/purchases", { auth: await token("u2", "c@example.com") })).body.refund_days, 14);
});

test("the invoice can be switched off (CONSENT_INVOICE=false) and REFUND_DAYS junk means none", async () => {
  const env = makeEnv({ REFUND_DAYS: "abc", TERMS_URL: TERMS, CONSENT_INVOICE: "false" }), call = caller(env);
  const co = await call("POST", "/v1/checkout", { auth: await token("u3", "d@example.com"), json: { product: "course_b1", return: "https://jaemispace.com/lab/b1-speak/" } });
  assert.equal(st.sessions[co.body.id].f["invoice_creation[enabled]"], undefined);
  assert.match(st.sessions[co.body.id].f["custom_text[terms_of_service_acceptance][message]"], /lose my 14-day right/);
});
