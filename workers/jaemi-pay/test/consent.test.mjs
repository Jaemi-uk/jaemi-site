// Course terms (Jaemi 22 Dec 2026): the buyer gives up the statutory 14-day cancellation right with an express,
// ticked request + acknowledgement before paying, confirmed afterwards on the emailed invoice. On top, a voluntary
// 5-day money-back promise if no more than 2 paid lessons were opened and no full mock was taken. Run: node --test test/
import test from "node:test";
import assert from "node:assert/strict";
import { token, st, makeEnv, caller, aiReplies } from "./harness.mjs";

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
  assert.equal(f["metadata[consent]"], "c4-2026-12-promise5");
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
  const H6 = [1, 1, 1, 1, 2, 2].map((p) => ({ r: "c", p, t: "My answer" }));
  const ok = async () => (await call("GET", "/v1/purchases", { auth: t })).body.purchases[0].refundable;
  await call("POST", "/v1/examiner/report", { auth: t, json: { course: "b1", history: [{ r: "c", p: 1, t: "Hello" }] } });
  assert.equal(await ok(), true, "a one-answer mock does not end the promise");
  const st = await call("POST", "/v1/mock/start", { auth: t, json: { course: "b1" } }); assert.equal(st.status, 200, JSON.stringify(st.body));
  const h = { "x-jaemi-mock-pass": st.body.mock_pass };
  await call("POST", "/v1/examiner/report", { auth: t, json: { course: "b1", history: H6, secs: 600 }, headers: h });
  assert.equal(await ok(), true, "six answers the page claims, but no turns on the server: not counted");
  const PTS = ["My job", "My family", "My town", "My hobby"], SUBJ = ["Festivals", "Shopping"];
  const rel0 = aiReplies.turn.relevance; aiReplies.turn.relevance = "on_topic";
  const turn = async (phase, x) => { if (x.rel) aiReplies.turn.relevance = x.rel; const r = await call("POST", "/v1/examiner/turn", { auth: t, json: { course: "b1", said: "I have lived here for two years because I like it", phase, points: PTS, subjects: SUBJ, ...x, history: [{ r: "e", t: "Tell me about your topic." }] }, headers: h }); aiReplies.turn.relevance = "on_topic"; return r; };
  // Jamie 23 Dec: repeated Topic points and one Conversation subject must not count.
  for (let i = 0; i < 4; i++) await turn(1, { point: 0 });
  for (let i = 0; i < 2; i++) await turn(2, { subject: "Festivals" });
  await call("POST", "/v1/examiner/report", { auth: t, json: { course: "b1", history: H6, secs: 600 }, headers: h });
  assert.equal(await ok(), true, "under 9 minutes by the server clock: not counted");
  const { mockKeyOf } = await import("../src/guard.js");
  env._ledger.db.prepare("UPDATE counters SET n = n - 600 WHERE k = ?").run("mst:" + mockKeyOf(st.body.mock_pass)); // as if started 10 minutes ago
  await call("POST", "/v1/examiner/report", { auth: t, json: { course: "b1", history: H6, secs: 600 }, headers: h });
  assert.equal(await ok(), true, "one point repeated and one subject: not counted");
  // Judged by meaning, not length (Jamie 23 Dec): a request to repeat and an off-the-point answer don't count.
  await turn(1, { point: 1, said: "Sorry, can you repeat that please?" }); await turn(1, { point: 2 }); await turn(1, { point: 3 }); await turn(2, { subject: "Shopping", said: "I like big red elephants", rel: "off_topic" });
  await call("POST", "/v1/examiner/report", { auth: t, json: { course: "b1", history: H6, secs: 600 }, headers: h });
  assert.equal(await ok(), true, "point 2 was only a request to repeat and the second subject was off the point: not counted");
  // Short, true answers count: "By bus." and "No, I haven't."
  await turn(1, { point: 1, said: "By bus." }); await turn(2, { subject: "Shopping", said: "No, I haven't." });
  // The server saw the examiner voice fail in this mock: not a full spoken mock.
  const mk = mockKeyOf(st.body.mock_pass), exp = new Date(Date.now() + 3600e3).toISOString();
  env._ledger.db.prepare("INSERT INTO counters (k, n, exp) VALUES (?, 1, ?)").run("mvx:" + mk, exp);
  await call("POST", "/v1/examiner/report", { auth: t, json: { course: "b1", history: H6, secs: 600 }, headers: h });
  assert.equal(await ok(), true, "voice failed during the mock (server): not counted");
  env._ledger.db.prepare("DELETE FROM counters WHERE k = ?").run("mvx:" + mk);
  await call("POST", "/v1/examiner/report", { auth: t, json: { course: "b1", history: H6, secs: 600, reading: true }, headers: h });
  assert.equal(await ok(), true, "reading practice (page): not counted");
  const rep = await call("POST", "/v1/examiner/report", { auth: t, json: { course: "b1", history: H6, secs: 600 }, headers: h });
  assert.equal(rep.status, 200, JSON.stringify(rep.body));
  const p = (await call("GET", "/v1/purchases", { auth: t })).body.purchases[0];
  assert.equal(p.refundable, false); assert.equal(p.used.mocks, 1); assert.match(p.refund_note, /1 full mock taken/);
  assert.equal((await call("POST", "/v1/refund", { auth: t, json: { purchase: s.id } })).body.error, "used");
  aiReplies.turn.relevance = rel0;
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
  assert.equal(s0.f["metadata[consent]"], "c4-2026-12-noncancel");
  assert.equal((await call0("POST", "/v1/refund", { auth: t0, json: { purchase: s0.id } })).body.error, "no_self_refund");
});

test("the invoice can be switched off (CONSENT_INVOICE=false)", async () => {
  const { env, call } = await setup({ ...RULES, CONSENT_INVOICE: "false" });
  const co = await call("POST", "/v1/checkout", { auth: await token("u7", "h@example.com"), json: { product: "course_b1", return: RET } });
  assert.equal(st.sessions[co.body.id].f["invoice_creation[enabled]"], undefined);
});

test("orders and payments: the buyer sees price, code, total, status, a receipt and can ask for the money-back refund", async () => {
  const { call } = await setup(RULES);
  const t = await token("ord1", "ord@example.com"), s = await buy(call, t);
  const p = (await call("GET", "/v1/purchases", { auth: t })).body.purchases[0];
  assert.equal(p.id, s.id); assert.equal(p.ref, s.id.slice(-10)); assert.equal(p.status, "active"); assert.equal(p.refundable, true); assert.ok(p.price && p.amount && p.at);
  const rc = await call("GET", "/v1/receipt?purchase=" + s.id, { auth: t });
  assert.equal(rc.status, 200, JSON.stringify(rc.body)); assert.match(rc.body.url, /^https:\/\/pay\.stripe\.com\/receipts\//);
  assert.equal((await call("GET", "/v1/receipt?purchase=" + s.id, { auth: await token("ord2", "other@example.com") })).status, 404, "only your own");
  const rf = await call("POST", "/v1/refund", { auth: t, json: { purchase: s.id, reason: "testing" } });
  assert.equal(rf.status, 200, JSON.stringify(rf.body));
  const q = (await call("GET", "/v1/purchases", { auth: t })).body.purchases[0];
  assert.notEqual(q.status, "active"); assert.equal((await call("GET", "/v1/me", { auth: t })).body.courses.b1, undefined, "access ends");
});

test("buy again after a refund: refunded order gives no access (checkout, old return link), a fresh page is made, both orders stay in the history", async () => {
  const { call } = await setup(RULES);
  const t = await token("rb1", "rebuy@example.com"), s1 = await buy(call, t);
  assert.equal((await call("GET", "/v1/me", { auth: t })).body.courses.b1, true);
  assert.equal((await call("POST", "/v1/refund", { auth: t, json: { purchase: s1.id } })).status, 200);
  assert.equal((await call("GET", "/v1/me", { auth: t })).body.courses.b1, undefined, "locked after refund");
  // the old return link opens nothing now
  const old = await call("POST", "/v1/confirm", { auth: t, json: { session: s1.id } });
  assert.equal(old.body.paid, false); assert.equal(old.body.refunded, true);
  assert.equal((await call("POST", "/v1/confirm", { json: { session: s1.id } })).body.paid, false, "signed out too");
  assert.equal((await call("GET", "/v1/me", { auth: t })).body.courses.b1, undefined, "still locked");
  // buy again: never "You already have this course"; a new Stripe page
  const co = await call("POST", "/v1/checkout", { auth: t, json: { product: "course_b1", return: RET } });
  assert.equal(co.status, 200, JSON.stringify(co.body)); assert.ok(!co.body.already, "not 'already'"); assert.ok(co.body.id && co.body.id !== s1.id, "fresh page");
  const s2 = await buy(call, t);
  assert.equal(s2.id, co.body.id, "the same fresh page is reused, not a third");
  assert.equal((await call("GET", "/v1/me", { auth: t })).body.courses.b1, true, "open again");
  const ps = (await call("GET", "/v1/purchases", { auth: t })).body.purchases;
  assert.equal(ps.length, 2); assert.deepEqual(ps.map((p) => p.status).sort(), ["active", "refunded"]);
});

test("orders and payments: an older order that kept only Stripe's coupon id still shows the code the buyer saw", async () => {
  const { call } = await setup(RULES);
  const t = await token("oc1", "oc@example.com");
  const co = await call("POST", "/v1/checkout", { auth: t, json: { product: "course_b1", return: RET } });
  const s = st.sessions[co.body.id];
  Object.assign(s, { status: "complete", payment_status: "paid", amount_subtotal: 1999, amount_total: 1499, total_details: { amount_discount: 500 }, discounts: [{ coupon: "jaemi_sale_b1_500_20270105" }], metadata: { ...s.metadata, code: "", consent: s.f["metadata[consent]"] } });
  assert.equal((await call("POST", "/v1/confirm", { auth: t, json: { session: s.id } })).status, 200);
  s.metadata.code = "XMAS25"; // what an order made before 23 Dec has on its Stripe page
  const p = (await call("GET", "/v1/purchases", { auth: t })).body.purchases[0];
  assert.equal(p.code, "XMAS25"); assert.equal(p.discount, "−£5.00");
});

test("paid order but the course was taken off the account: Pay says to contact us (with the order ref), never 'you have it'; records kept", async () => {
  const { env, call } = await setup(RULES);
  const t = await token("rv1", "rv@example.com"), s = await buy(call, t);
  const rv = await call("POST", "/v1/admin/revoke", { auth: env.ADMIN_KEY, json: { uid: "rv1", courses: ["b1"], note: "test" } });
  assert.ok(rv.status < 300, JSON.stringify(rv.body));
  assert.equal((await call("GET", "/v1/me", { auth: t })).body.courses.b1, undefined);
  const co = await call("POST", "/v1/checkout", { auth: t, json: { product: "course_b1", return: RET } });
  assert.equal(co.status, 409); assert.equal(co.body.error, "access_removed"); assert.match(co.body.message, new RegExp(s.id.slice(-10)));
  assert.equal((await call("GET", "/v1/purchases", { auth: t })).body.purchases.length, 1, "order kept");
});

test("refund of a test order says no real money was taken; each checkout attempt has its own Stripe key", async () => {
  const { call } = await setup({ ...RULES, STRIPE_TEST_SECRET_KEY: "sk_test_y" });
  const t = await token("tr1", "tr@example.com"), s = await buy(call, t);
  const rf = await call("POST", "/v1/refund", { auth: t, json: { purchase: s.id } });
  assert.equal(rf.status, 200); assert.equal(rf.body.test, false); assert.match(rf.body.message, /5–10 days/); // a real order; the test-order wording is checked in uat.test.mjs
  const keys = st.calls.filter((c) => c.method === "POST" && c.path === "/checkout/sessions").map((c) => c.idem);
  assert.equal(new Set(keys).size, keys.length, "no Stripe key used twice");
  assert.ok(keys.every((k) => !/_\d{8,}_/.test(k) && /^co_.+_\d+(_t)?$/.test(k)), "attempt counter, not a time window: " + keys.slice(-2));
});

// Jaemi 23 Dec 20:52: no "you lose your right to cancel" line. Buyers keep the 14-day right to cancel, whatever they used.
test("cancel mode (14 days, any use): no waiver words anywhere, full refund after heavy use, ends after 14 days", async () => {
  const CANCEL = { REFUND_DAYS: "14", REFUND_MAX_LESSONS: "any", REFUND_MAX_MOCKS: "any", TERMS_URL: TERMS };
  const { env, call } = await setup(CANCEL), L = env._ledger;
  const t = await token("c1", "c1@example.com"), s = await buy(call, t), f = s.f;
  const all = [f["custom_text[terms_of_service_acceptance][message]"], f["invoice_creation[invoice_data][description]"], f["invoice_creation[invoice_data][footer]"]].join(" ");
  assert.doesNotMatch(all, /lose|waive|失去|start straight away, and I understand/i);
  assert.match(all, /cancel within 14 days of buying for a full refund/); assert.match(all, /14 日內可以取消，全數退款/);
  assert.equal(f["metadata[consent]"], "c4-2026-12-cancel14");
  const sheet = await call("POST", "/v1/checkout", { auth: await token("c3", "c3@example.com"), json: { product: "course_b1", consent: "c4-2026-12", return: RET } });
  const under = st.sessions[sheet.body.id].f["custom_text[submit][message]"];
  assert.equal(under, `By paying, you agree to our Terms and refunds: ${TERMS}.`);
  const off = await call("GET", "/v1/offer/b1", { auth: t });
  if (off.body.consent) { assert.doesNotMatch(off.body.consent.text + off.body.consent.text_zh, /lose|失去/); assert.match(off.body.consent.text, /^By paying, you agree to our \[Terms and refunds\]/); assert.doesNotMatch(off.body.consent.text, /refund\b(?!s\])/); }
  for (const l of ["l3", "l4", "l5", "l6", "l7"]) await call("POST", "/v1/usage", { auth: t, json: { course: "b1", lesson: l } });
  const p = await call("GET", "/v1/purchases", { auth: t });
  assert.equal(p.body.refund_rules.lessons, null); assert.equal(p.body.refund_rules.mocks, null);
  const rf = await call("POST", "/v1/refund", { auth: t, json: { purchase: s.id } });
  assert.equal(rf.status, 200, JSON.stringify(rf.body));
  const t2 = await token("c2", "c2@example.com"), s2 = await buy(call, t2);
  L.db.prepare("UPDATE orders SET created = ? WHERE id = ?").run(new Date(Date.now() - 15.1 * 864e5).toISOString(), s2.id); // 15.1 days, so the end of the 14th UK day has passed at any hour (14.1 failed 00:00–02:24 UK)
  const late = await call("POST", "/v1/refund", { auth: t2, json: { purchase: s2.id } });
  assert.equal(late.status, 403); assert.equal(late.body.error, "too_late"); assert.match(late.body.message, /14-day cancellation period has passed/);
});

// Jamie 23 Dec 21:03: refunds, the email and reused payment pages follow the policy in force when the order was placed.
test("policy at purchase: a change of settings never changes old orders; a stale payment page isn't reused", async () => {
  const PROMISE = { REFUND_DAYS: "5", REFUND_MAX_LESSONS: "2", REFUND_MAX_MOCKS: "0", TERMS_URL: TERMS };
  const { env, call } = await setup(PROMISE), L = env._ledger;
  const ta = await token("p1", "p1@example.com"), sa = await buy(call, ta);
  assert.equal(sa.f["metadata[refund]"], "promise:5:2:0");
  assert.equal(L.db.prepare("SELECT policy FROM orders WHERE id = ?").get(sa.id).policy, "promise:5:2:0");
  // switch to the 14-day cancel policy
  Object.assign(env, { REFUND_DAYS: "14", REFUND_MAX_LESSONS: "any", REFUND_MAX_MOCKS: "any" });
  const tb = await token("p2", "p2@example.com"), sb = await buy(call, tb);
  assert.equal(sb.f["metadata[refund]"], "cancel:14");
  for (const t of [ta, tb]) for (const l of ["l3", "l4", "l5"]) await call("POST", "/v1/usage", { auth: t, json: { course: "b1", lesson: l } });
  // the old order keeps the 5-day promise with its lesson limit, the new one the 14-day right
  assert.equal((await call("POST", "/v1/refund", { auth: ta, json: { purchase: sa.id } })).body.error, "used");
  const pa = (await call("GET", "/v1/purchases", { auth: ta })).body.purchases[0];
  assert.equal(pa.refund_rules.lessons, 2);
  // back to the promise: the cancel-policy order still refunds after heavy use, and 14 days still count
  Object.assign(env, { REFUND_DAYS: "5", REFUND_MAX_LESSONS: "2", REFUND_MAX_MOCKS: "0" });
  L.db.prepare("UPDATE orders SET created = ? WHERE id = ?").run(new Date(Date.now() - 13.9 * 864e5).toISOString(), sb.id);
  assert.equal((await call("POST", "/v1/refund", { auth: tb, json: { purchase: sb.id } })).status, 200);
  // a payment page opened under one policy isn't handed back after the policy changes
  const tc = await token("p3", "p3@example.com");
  const c1 = await call("POST", "/v1/checkout", { auth: tc, json: { product: "course_b1", consent: "c4-2026-12", return: RET } });
  const c2 = await call("POST", "/v1/checkout", { auth: tc, json: { product: "course_b1", consent: "c4-2026-12", return: RET } });
  assert.equal(c2.body.id, c1.body.id, "same policy: reused");
  Object.assign(env, { REFUND_DAYS: "14", REFUND_MAX_LESSONS: "any", REFUND_MAX_MOCKS: "any" });
  const c3 = await call("POST", "/v1/checkout", { auth: tc, json: { product: "course_b1", consent: "c4-2026-12", return: RET } });
  assert.notEqual(c3.body.id, c1.body.id, "policy changed: a fresh page");
  assert.equal(st.sessions[c3.body.id].f["custom_text[submit][message]"], `By paying, you agree to our Terms and refunds: ${TERMS}.`);
  // an old c3 sheet still open in a tab is accepted and gets today's policy and wording
  const c4 = await call("POST", "/v1/checkout", { auth: await token("p4", "p4@example.com"), json: { product: "course_b1", consent: "c3-2026-12", return: RET } });
  assert.equal(c4.status, 200); assert.match(st.sessions[c4.body.id].f["metadata[consent]"], /^c3-2026-12-cancel14-sheet$/);
});

// Jamie 23 Dec 23:57: the 14 days run from the day the buyer paid, to the end of the 14th day after (UK calendar).
test("14-day cutoff: end of the 14th UK day after payment, clock changes included", async () => {
  const { cancelUntil } = await import("../src/index.js");
  const at = (s) => Date.parse(s), iso = (ms) => new Date(ms).toISOString();
  assert.equal(iso(cancelUntil(at("2026-12-24T00:10:00Z"), 14)), "2027-01-07T23:59:59.999Z", "paid just after midnight");
  assert.equal(iso(cancelUntil(at("2026-12-23T23:50:00Z"), 14)), "2027-01-06T23:59:59.999Z", "paid just before midnight");
  assert.equal(iso(cancelUntil(at("2026-12-24T09:00:00Z"), 14)), "2027-01-07T23:59:59.999Z", "same day, morning");
  assert.equal(iso(cancelUntil(at("2027-03-20T12:00:00Z"), 14)), "2027-04-03T22:59:59.999Z", "ends in summer time");
  assert.equal(iso(cancelUntil(at("2027-03-27T23:30:00Z"), 14)), "2027-04-10T22:59:59.999Z", "paid the night before the clocks go forward");
  assert.equal(iso(cancelUntil(at("2027-06-01T23:30:00Z"), 14)), "2027-06-16T22:59:59.999Z", "00:30 UK summer time counts as the next day");
  assert.equal(iso(cancelUntil(at("2027-10-20T12:00:00Z"), 14)), "2027-11-03T23:59:59.999Z", "ends in winter time");
});

test("14-day cutoff: paid time stored once (event or charge time, never a replay), refunds at 23:59 on day 14, not at 00:00 on day 15", async () => {
  const CANCEL = { REFUND_DAYS: "14", REFUND_MAX_LESSONS: "any", REFUND_MAX_MOCKS: "any", TERMS_URL: TERMS };
  const { env, call } = await setup(CANCEL), L = env._ledger;
  const { webhookCall } = await import("./harness.mjs");
  // webhook: the event's own time is the paid time, even if delivered late
  const far = { exp: Math.floor(Date.parse("2027-02-01T00:00:00Z") / 1000) };
  const t1 = await token("d1", "d1@example.com", far);
  const co = await call("POST", "/v1/checkout", { auth: t1, json: { product: "course_b1", return: RET } });
  const s1 = st.sessions[co.body.id];
  Object.assign(s1, { created: Math.floor(Date.parse("2026-12-23T23:50:00Z") / 1000), status: "complete", payment_status: "paid", metadata: { ...s1.metadata, consent: s1.f["metadata[consent]"], refund: s1.f["metadata[refund]"] } });
  await webhookCall(call, "checkout.session.completed", s1, { created: Math.floor(Date.parse("2026-12-24T00:10:00Z") / 1000) });
  await webhookCall(call, "checkout.session.completed", s1); // a replay later changes nothing
  assert.equal(L.db.prepare("SELECT created FROM orders WHERE id = ?").get(s1.id).created, "2026-12-24T00:10:00.000Z");
  // return page: the charge time from Stripe, not the time we happened to see it
  const t2 = await token("d2", "d2@example.com", far);
  const co2 = await call("POST", "/v1/checkout", { auth: t2, json: { product: "course_b1", return: RET } });
  const s2 = st.sessions[co2.body.id];
  st.chargedAt[s2.payment_intent] = Math.floor(Date.parse("2026-12-24T09:00:00Z") / 1000);
  Object.assign(s2, { created: Math.floor(Date.parse("2026-12-24T08:59:00Z") / 1000), status: "complete", payment_status: "paid", metadata: { ...s2.metadata, consent: s2.f["metadata[consent]"], refund: s2.f["metadata[refund]"] } });
  assert.equal((await call("POST", "/v1/confirm", { auth: t2, json: { session: s2.id } })).status, 200);
  assert.equal(L.db.prepare("SELECT created FROM orders WHERE id = ?").get(s2.id).created, "2026-12-24T09:00:00.000Z");
  // Orders shows the same last day; the cutoff holds at 23:59 on 7 Jan and refuses at 00:00 on 8 Jan
  const real = Date.now;
  try {
    Date.now = () => Date.parse("2027-01-07T12:00:00Z");
    const p = (await call("GET", "/v1/purchases", { auth: t1 })).body.purchases[0];
    assert.equal(p.refund_until, "2027-01-07T23:59:59.999Z"); assert.equal(p.refundable, true);
    Date.now = () => Date.parse("2027-01-08T00:00:00Z");
    const late = await call("POST", "/v1/refund", { auth: t2, json: { purchase: s2.id } });
    assert.equal(late.body.error, "too_late");
    Date.now = () => Date.parse("2027-01-07T23:59:00Z");
    assert.equal((await call("POST", "/v1/refund", { auth: t1, json: { purchase: s1.id } })).status, 200);
  } finally { Date.now = real; }
});
