// Course terms (Jaemi 22 Dec 2026): the buyer gives up the statutory 14-day cancellation right with an express,
// ticked request + acknowledgement before paying, confirmed afterwards on the emailed invoice. On top, a voluntary
// 5-day money-back promise if no more than 2 paid lessons were opened and no full mock was taken. Run: node --test test/
import test from "node:test";
import assert from "node:assert/strict";
import { token, st, makeEnv, caller } from "./harness.mjs";

const TERMS = "https://jaemispace.com/education/course-terms/";
const RULES = { REFUND_DAYS: "5", REFUND_MAX_LESSONS: "2", REFUND_MAX_MOCKS: "0", TERMS_URL: TERMS };
const A = (call, env) => (m, p, json) => call(m, p, { auth: env.ADMIN_KEY, json });
const RET = "https://jaemispace.com/lab/b1-speak/";
async function setup(extra) {
  const env = makeEnv(extra), call = caller(env);
  const r = await A(call, env)("POST", "/v1/admin/products", { lookup_key: "course_b1", name: "B1", courses: ["b1"], amount: 1999 });
  assert.ok(r.status < 300 || r.status === 409, JSON.stringify(r.body));
  return { env, call };
}

async function buy(call, t, product = "course_b1", lang) {
  const co = await call("POST", "/v1/checkout", { auth: t, json: { product, lang, return: RET } });
  assert.equal(co.status, 200, JSON.stringify(co.body));
  const s = st.sessions[co.body.id];
  Object.assign(s, { status: "complete", payment_status: "paid", consent: { terms_of_service: "accepted" }, invoice: "in_1", metadata: { ...s.metadata, consent: s.f["metadata[consent]"] } });
  assert.equal((await call("POST", "/v1/confirm", { auth: t, json: { session: s.id } })).status, 200);
  return s;
}

test("no terms published: one-off sales stay paused, nothing goes to Stripe", async () => {
  const { env, call } = await setup({ ...RULES, TERMS_URL: "" });
  const before = Object.keys(st.sessions).length;
  const r = await call("POST", "/v1/checkout", { auth: await token("u0", "a@example.com"), json: { product: "course_b1", return: RET } });
  assert.equal(r.status, 503); assert.equal(r.body.error, "terms_needed");
  assert.equal(Object.keys(st.sessions).length, before);
});

test("checkout tick: start now, lose the 14 days, the 5-day promise and its conditions; invoice confirms it", async () => {
  const { env, call } = await setup(RULES), L = env._ledger;
  const t = await token("u1", "b@example.com");
  const s = await buy(call, t), f = s.f, tick = f["custom_text[terms_of_service_acceptance][message]"];
  assert.equal(f["consent_collection[terms_of_service]"], "required");
  assert.match(tick, /access to the course to start straight away.*lose my legal 14-day right to cancel once access starts/);
  assert.match(tick, /5-day money-back promise still applies if I have opened no more than 2 paid lessons and taken no full mock exam/);
  assert.equal(f["invoice_creation[enabled]"], "true");
  assert.match(f["invoice_creation[invoice_data][description]"], /acknowledged that you lose your 14-day right.*within 5 days of purchase if you have opened no more than 2 paid lessons and taken no full mock exam/);
  assert.match(f["invoice_creation[invoice_data][footer]"], /Consumer Rights Act 2015/);
  assert.match(f["invoice_creation[invoice_data][footer]"], /5 日退款保證/);
  assert.equal(f["metadata[consent]"], "c3-2026-12-promise5");
  const ev = L.db.prepare("SELECT * FROM events WHERE type = 'order.consent'").all();
  assert.equal(ev.length, 1); assert.match(ev[0].data, /accepted/); assert.match(ev[0].data, /promise5/);
  // zh tick is a real translation with the same conditions
  const zh = await call("POST", "/v1/checkout", { auth: await token("u9", "z@example.com"), json: { product: "course_b1", lang: "zh", return: RET } });
  const zt = st.sessions[zh.body.id].f["custom_text[terms_of_service_acceptance][message]"];
  assert.match(zt, /失去法定嘅 14 日取消權/); assert.match(zt, /5 日退款保證/); assert.match(zt, /唔多過 2 堂付費課堂/); assert.match(zt, /未做過完整模擬考試/);
});

test("promise: 2 paid lessons still refundable; a 3rd lesson or a full mock ends it; admin sees the usage", async () => {
  const { env, call } = await setup(RULES), adm = A(call, env);
  const t = await token("u2", "c@example.com"), s = await buy(call, t);
  for (const l of ["l3", "l4", "l4"]) assert.equal((await call("POST", "/v1/usage", { auth: t, json: { course: "b1", lesson: l } })).body.recorded, true);
  let p = (await call("GET", "/v1/purchases", { auth: t })).body;
  assert.equal(p.refund_days, 5); assert.equal(p.purchases[0].refundable, true); assert.deepEqual(p.purchases[0].used, { lessons: 2, mocks: 0 }, "the same lesson twice counts once");
  await call("POST", "/v1/usage", { auth: t, json: { course: "b1", lesson: "l5" } });
  p = (await call("GET", "/v1/purchases", { auth: t })).body;
  assert.equal(p.purchases[0].refundable, false); assert.match(p.purchases[0].refund_note, /3 paid lessons opened/);
  const rf = await call("POST", "/v1/refund", { auth: t, json: { purchase: s.id } });
  assert.equal(rf.status, 403); assert.equal(rf.body.error, "used");
  // admin: the order shows the check, the customer shows what was used, and a faulty-course refund still works
  const o = (await adm("GET", "/v1/admin/orders/" + s.id)).body;
  assert.equal(o.promise.ok, false); assert.equal(o.promise.why, "used"); assert.equal(o.promise.used.lessons, 3);
  const c = (await adm("GET", "/v1/admin/customer?uid=u2")).body;
  assert.deepEqual(c.usage.map((u) => u.item).sort(), ["l3", "l4", "l5"]);
  const ar = await adm("POST", "/v1/admin/refund", { purchase: s.id });
  assert.ok(ar.status < 300, JSON.stringify(ar.body));
});

test("promise: a finished paid mock ends it; lessons recorded only for paid access; bad input refused", async () => {
  const { env, call } = await setup(RULES);
  const free = await token("u3", "d@example.com");
  assert.equal((await call("POST", "/v1/usage", { auth: free, json: { course: "b1", lesson: "l3" } })).body.recorded, false);
  assert.equal((await call("POST", "/v1/usage", { auth: free, json: { course: "b1", lesson: "<x>" } })).status, 400);
  const t = await token("u4", "e@example.com"), s = await buy(call, t);
  assert.equal((await call("GET", "/v1/purchases", { auth: t })).body.purchases[0].refundable, true);
  await call("POST", "/v1/examiner/report", { auth: t, json: { course: "b1", history: [{ r: "c", p: 1, t: "Hello" }] } }); // one answer: never counted
  assert.equal((await call("GET", "/v1/purchases", { auth: t })).body.purchases[0].refundable, true, "a one-answer mock does not end the promise");
  const rep = await call("POST", "/v1/examiner/report", { auth: t, json: { course: "b1", history: [1, 1, 1, 1, 2, 2].map((p) => ({ r: "c", p, t: "My answer" })) } });
  assert.equal(rep.status, 200, JSON.stringify(rep.body));
  const p = (await call("GET", "/v1/purchases", { auth: t })).body.purchases[0];
  assert.equal(p.refundable, false); assert.equal(p.used.mocks, 1); assert.match(p.refund_note, /1 full mock taken/);
  assert.equal((await call("POST", "/v1/refund", { auth: t, json: { purchase: s.id } })).body.error, "used");
});

test("promise: after 5 days it has ended; 0 days = no promise and no promise wording", async () => {
  const { env, call } = await setup(RULES), L = env._ledger;
  const t = await token("u5", "f@example.com"), s = await buy(call, t);
  L.db.prepare("UPDATE orders SET created = ? WHERE id = ?").run(new Date(Date.now() - 5.1 * 864e5).toISOString(), s.id);
  const rf = await call("POST", "/v1/refund", { auth: t, json: { purchase: s.id } });
  assert.equal(rf.status, 403); assert.equal(rf.body.error, "too_late");
  const { call: call0 } = await setup({ ...RULES, REFUND_DAYS: "0" });
  const t0 = await token("u6", "g@example.com"), s0 = await buy(call0, t0);
  assert.ok(!/money-back/.test(s0.f["custom_text[terms_of_service_acceptance][message]"]));
  assert.equal(s0.f["metadata[consent]"], "c3-2026-12-noncancel");
  assert.equal((await call0("POST", "/v1/refund", { auth: t0, json: { purchase: s0.id } })).body.error, "no_self_refund");
});

test("the invoice can be switched off (CONSENT_INVOICE=false)", async () => {
  const { env, call } = await setup({ ...RULES, CONSENT_INVOICE: "false" });
  const co = await call("POST", "/v1/checkout", { auth: await token("u7", "h@example.com"), json: { product: "course_b1", return: RET } });
  assert.equal(st.sessions[co.body.id].f["invoice_creation[enabled]"], undefined);
});
