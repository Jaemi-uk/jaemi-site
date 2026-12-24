// UAT on Stripe TEST mode (Jaemi 23 Dec 2026): Jaemi and reviewers can buy B1 on the test page with Stripe's test
// card while it is closed to everyone else; the Christmas and opening offer is applied by itself; test orders stay
// out of the sales figures and are refunded with the test key. Run: node --test test/
import test from "node:test";
import assert from "node:assert/strict";
import { token, st, makeEnv, caller } from "./harness.mjs";
import { sha256hex } from "../src/sha256.js";

const RET = "https://jaemispace.com/lab/b1-speak/";
const UAT = { UAT_OFFERS: JSON.stringify({ b1: { product: "course_b1", name: "B1 Speaking Course", amount: 1999 } }),
  SALE: JSON.stringify({ b1: { amount_off: 500, until: "2099-01-05", label: "Christmas and opening offer", label_zh: "聖誕及開張優惠" } }),
  PREVIEW_EMAIL_SHA256: sha256hex("jaemi-preview|owner@example.com"), STRIPE_SECRET_KEY: "sk_live_x", STRIPE_TEST_SECRET_KEY: "sk_test_y",
  REFUND_DAYS: "5", REFUND_MAX_LESSONS: "2", REFUND_MAX_MOCKS: "0" };
const A = (call, env) => (m, p, json) => call(m, p, { auth: env.ADMIN_KEY, json });
const keyOf = (c) => c && c.key;

// Record which Stripe key each call used.
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const r = await realFetch(url, init);
  if (String(url).startsWith("https://api.stripe.com/")) st.calls[st.calls.length - 1].key = String((init.headers || {}).authorization || "").replace("Bearer ", "");
  return r;
};

async function pay(call, t, s) {
  Object.assign(s, { status: "complete", payment_status: "paid", invoice: "in_1" });
  const c = await call("POST", "/v1/confirm", { auth: t, json: { session: s.id } });
  assert.equal(c.status, 200, JSON.stringify(c.body));
  return c.body;
}

test("closed course: a stranger sees closed; the owner (hash) sees £14.99 on test mode with the offer note and consent words", async () => {
  const env = makeEnv(UAT), call = caller(env);
  const anon = await call("GET", "/v1/offer/b1");
  assert.equal(anon.status, 404); // no live offer at all
  await A(call, env)("PUT", "/v1/admin/offers", { offers: { b1: { mode: "closed", name: "B1 Speaking Course" } } });
  const stranger = await call("GET", "/v1/offer/b1", { auth: await token("s1", "stranger@example.com") });
  assert.equal(stranger.body.mode, "closed"); assert.equal(stranger.body.test, undefined);
  const enr = await call("POST", "/v1/enrol", { auth: await token("s1", "stranger@example.com"), json: { course: "b1", consent: "c2-2026-12" } });
  assert.equal(enr.status, 403);
  const own = await call("GET", "/v1/offer/b1", { auth: await token("o1", "Owner@Example.com") });
  assert.equal(own.body.mode, "paid"); assert.equal(own.body.test, true); assert.match(own.body.test_note, /no money is taken/);
  assert.equal(own.body.name, "UK B1 English speaking test"); assert.equal(own.body.name_zh, "英國 B1 英語口試"); // Jaemi 24 Dec: "UK" in front, old saved names shown with the new one
  assert.equal(own.body.price, "£14.99"); assert.equal(own.body.price_after, "£19.99");
  assert.match(own.body.offer_note, /Christmas and opening offer: ends 5 Jan 2099, then £19\.99/);
  assert.match(own.body.offer_note_zh, /聖誕及開張優惠/);
  assert.doesNotMatch(JSON.stringify(own.body), /was £|crossed/i);
  assert.match(own.body.consent.text, /14-day right to cancel/); assert.equal(own.body.consent.version, "c4-2026-12");
  const unverified = await call("GET", "/v1/offer/b1", { auth: await token("o2", "owner@example.com", { email_verified: false }) });
  assert.equal(unverified.body.mode, "closed");
});

test("owner buys on test mode: tick needed, sale applied by itself, test key only, paid lessons open, order marked test", async () => {
  const env = makeEnv(UAT), call = caller(env), L = env._ledger, t = await token("o3", "owner@example.com");
  const noTick = await call("POST", "/v1/enrol", { auth: t, json: { course: "b1", return: RET, consent: "" } });
  assert.equal(noTick.status, 400); assert.equal(noTick.body.error, "consent_needed");
  const n0 = st.calls.length;
  const r = await call("POST", "/v1/enrol", { auth: t, json: { course: "b1", return: RET, consent: "c2-2026-12" } });
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.ok(r.body.checkout_url);
  const used = st.calls.slice(n0);
  assert.ok(used.length > 0 && used.every((c) => keyOf(c) === "sk_test_y"), "every Stripe call used the test key");
  const s = Object.values(st.sessions).pop(), f = s.f;
  assert.equal(f["metadata[test]"], "true"); assert.equal(f.allow_promotion_codes, undefined);
  assert.equal(f["discounts[0][coupon]"], "jaemi_sale_b1_500_20990105");
  assert.equal(s.amount_total, 1499);
  assert.match(f["custom_text[submit][message]"], /14-day right to cancel/); assert.equal(f["consent_collection[terms_of_service]"], undefined);
  assert.equal(f["metadata[consent]"], "c2-2026-12-promise5-sheet");
  assert.equal(f["invoice_creation[enabled]"], "true");
  const me = await pay(call, t, s);
  assert.equal(me.courses.b1, true);
  const o = L.db.prepare("SELECT * FROM orders WHERE id = ?").get(s.id);
  assert.equal(o.test, 1); assert.equal(o.total, 1499);
  assert.equal(L.db.prepare("SELECT COUNT(*) n FROM events WHERE type = 'order.consent' AND target = ?").get(s.id).n, 1);
  // Sales figures leave test orders out.
  const from = new Date(Date.now() - 3600e3).toISOString(), to = new Date(Date.now() + 3600e3).toISOString();
  const rep = await A(call, env)("POST", "/v1/admin/reports/run", { kind: "summary", from, to });
  assert.equal((rep.body.data.totals.find((x) => x.currency === "gbp") || { orders: 0 }).orders, 0);
  // Paying twice: the sheet says they already have it, no second session.
  const n1 = Object.keys(st.sessions).length;
  const again = await call("POST", "/v1/enrol", { auth: t, json: { course: "b1", return: RET, consent: "c2-2026-12" } });
  assert.equal(again.body.already, true); assert.equal(Object.keys(st.sessions).length, n1);
  // Full refund from admin: test key, access taken away.
  const n2 = st.calls.length;
  const rf = await A(call, env)("POST", `/v1/admin/orders/${s.id}/refund`, { reason: "UAT" });
  assert.equal(rf.status, 200, JSON.stringify(rf.body));
  const rc = st.calls.slice(n2).filter((c) => c.path === "/refunds");
  assert.equal(rc.length, 1); assert.equal(keyOf(rc[0]), "sk_test_y"); assert.equal(+st.refunds.pop().amount, 1499);
  assert.equal((await call("GET", "/v1/me", { auth: t })).body.courses.b1, undefined);
});

test("a reviewer is in the test group; a gift code replaces the offer; a code for another course is refused", async () => {
  const env = makeEnv(UAT), call = caller(env), t = await token("r1", "rev@example.com");
  await A(call, env)("POST", "/v1/admin/reviewer", { email: "rev@example.com", on: true });
  assert.equal((await call("GET", "/v1/offer/b1", { auth: t })).body.test, true);
  // Make the test catalogue first, then the codes (the fake Stripe keeps one shared catalogue).
  await call("POST", "/v1/enrol", { auth: t, json: { course: "b1", return: RET, consent: "c2-2026-12" } });
  await A(call, env)("POST", "/v1/admin/promos", { code: "GIFTB1TEST", percent_off: 100, courses: ["b1"], max_redemptions: 1 });
  await A(call, env)("POST", "/v1/admin/promos", { code: "DRIVEONLY", percent_off: 50, courses: ["driving"] });
  const bad = await call("POST", "/v1/enrol", { auth: t, json: { course: "b1", return: RET, consent: "c2-2026-12", code: "driveonly" } });
  assert.equal(bad.status, 400); assert.equal(bad.body.error, "bad_code");
  const nope = await call("POST", "/v1/enrol", { auth: t, json: { course: "b1", return: RET, consent: "c2-2026-12", code: "NOSUCH" } });
  assert.equal(nope.body.error, "bad_code");
  const ok = await call("POST", "/v1/enrol", { auth: t, json: { course: "b1", return: RET, consent: "c2-2026-12", code: "giftb1test" } });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  const s = Object.values(st.sessions).pop();
  assert.ok(s.f["discounts[0][promotion_code]"]); assert.equal(s.f["discounts[0][coupon]"], undefined); assert.equal(s.amount_total, 0);
});

test("no test key: nothing changes, the course stays closed even for the owner; live checkout keeps Stripe's own tick", async () => {
  const env = makeEnv({ ...UAT, STRIPE_TEST_SECRET_KEY: "" }), call = caller(env);
  await A(call, env)("PUT", "/v1/admin/offers", { offers: { b1: { mode: "closed", name: "B1" } } });
  assert.equal((await call("GET", "/v1/offer/b1", { auth: await token("o9", "owner@example.com") })).body.mode, "closed");
  assert.equal((await call("GET", "/v1")).body.setup.stripe_test_key, false);
});

test("offer over: the normal price shows, no offer note, no discount", async () => {
  const env = makeEnv({ ...UAT, SALE: JSON.stringify({ b1: { amount_off: 500, until: "2020-01-05", label: "Old" } }) }), call = caller(env), t = await token("o4", "owner@example.com");
  const o = (await call("GET", "/v1/offer/b1", { auth: t })).body;
  assert.equal(o.price, "£19.99"); assert.equal(o.offer_note, undefined);
  await call("POST", "/v1/enrol", { auth: t, json: { course: "b1", return: RET, consent: "c2-2026-12" } });
  const s = Object.values(st.sessions).pop();
  assert.equal(s.f["discounts[0][coupon]"], undefined); assert.equal(s.f.allow_promotion_codes, undefined); assert.equal(s.amount_total, 1999);
});

test("launch: a fixed £5 off code works; an existing code with a different offer is refused before anything changes", async () => {
  const env = makeEnv(), call = caller(env), ad = A(call, env);
  const r = await ad("POST", "/v1/admin/launch", { course: "b1", name: "B1", amount: 1999, promo: { code: "XMAS5", amount_off: 500, expires_at: "2099-01-05" } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const pc = st.promos.find((p) => p.code === "XMAS5"), co = st.coupons.find((c) => c.id === pc.coupon);
  assert.equal(+co.amount_off, 500); assert.equal(co.percent_off, undefined);
  assert.equal((await ad("POST", "/v1/admin/launch", { course: "b1", name: "B1", amount: 1999, promo: { code: "XMAS5", amount_off: 500, expires_at: "2099-01-05" } })).body.steps.find((s) => s.step === "promo").done, "already");
  await ad("POST", "/v1/admin/promos", { code: "TEST25", percent_off: 25, courses: ["b1"] });
  const prices = st.prices.length, calls = st.calls.length;
  const bad = await ad("POST", "/v1/admin/launch", { course: "b1", name: "B1", amount: 2499, promo: { code: "TEST25", percent_off: 10 } });
  assert.equal(bad.status, 409); assert.equal(bad.body.error, "code_differs"); assert.match(bad.body.message, /discount 25% \(wanted 10%\)/);
  assert.equal(st.prices.length, prices, "price untouched");
  assert.ok(st.calls.slice(calls).every((c) => c.method === "GET"), "nothing written to Stripe");
  const both = await ad("POST", "/v1/admin/launch", { course: "b1", amount: 1999, promo: { code: "X2", amount_off: 500, percent_off: 10 } });
  assert.equal(both.body.error, "bad_discount");
});

test("tester reset: a reviewer with given access can make the account new to test buying; others and real buyers can't", async () => {
  const env = makeEnv(UAT), call = caller(env), ad = A(call, env), t = await token("j1", "jamie@example.com");
  await ad("POST", "/v1/admin/grant", { email: "jamie@example.com", courses: ["b1"], reviewer: true });
  assert.equal((await call("GET", "/v1/me", { auth: t })).body.courses.b1, true);
  const r = await call("POST", "/v1/uat/fresh", { auth: t, json: { course: "b1" } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal((await call("GET", "/v1/me", { auth: t })).body.courses.b1, undefined);
  assert.equal((await call("GET", "/v1/me", { auth: t })).body.reviewer, true);
  const e = await call("POST", "/v1/enrol", { auth: t, json: { course: "b1", return: RET, consent: "c2-2026-12" } });
  assert.ok(e.body.checkout_url);
  const s = Object.values(st.sessions).pop(); await pay(call, t, s);
  assert.equal((await call("GET", "/v1/me", { auth: t })).body.courses.b1, true);
  assert.equal((await call("POST", "/v1/uat/fresh", { auth: await token("x1", "x@example.com"), json: { course: "b1" } })).status, 403);
  // A real (live) order can never be reset.
  env._ledger.db.prepare("UPDATE orders SET test = 0 WHERE id = ?").run(s.id);
  assert.equal((await call("POST", "/v1/uat/fresh", { auth: t, json: { course: "b1" } })).body.error, "real_order");
});

test("/v1 says whether the test key really works (one read-only call)", async () => {
  const env = makeEnv(UAT), call = caller(env);
  const s = (await call("GET", "/v1")).body.setup;
  assert.equal(s.stripe_test_key, true); assert.equal(s.stripe_test_key_works, true); assert.equal(s.stripe_test_mode, false);
});

test("tester link: a brand-new account joins the test group with the private link; limited in number and time; admin can clear all test access", async () => {
  const tok = "tok_" + "x".repeat(30);
  const env = makeEnv({ ...UAT, UAT_INVITE_SHA256: sha256hex("jaemi-tester|" + tok), UAT_INVITE_UNTIL: "2099-01-01", UAT_INVITE_MAX: "2" }), call = caller(env);
  const H = { "x-jaemi-tester": tok };
  // Not signed in: the test offer shows, so they can sign up from the sheet. Without the link: closed / no offer.
  assert.equal((await call("GET", "/v1/offer/b1", { headers: H })).body.test, true);
  assert.notEqual((await call("GET", "/v1/offer/b1")).body.test, true);
  assert.equal((await call("GET", "/v1/offer/b1", { headers: { "x-jaemi-tester": "wrong_" + "y".repeat(30) } })).status, 404);
  // A new verified account buys on test mode with the link, and stays a tester afterwards without it.
  const t1 = await token("n1", "new1@example.com");
  const e = await call("POST", "/v1/enrol", { auth: t1, headers: H, json: { course: "b1", return: RET, consent: "c2-2026-12" } });
  assert.ok(e.body.checkout_url, JSON.stringify(e.body));
  assert.equal((await call("GET", "/v1/offer/b1", { auth: t1 })).body.test, true);
  await pay(call, t1, Object.values(st.sessions).pop());
  assert.equal((await call("GET", "/v1/me", { auth: t1 })).body.courses.b1, true);
  assert.deepEqual((await call("GET", "/v1/me", { auth: t1 })).body.flags, ["typed_answers"], "tester with B1 may type answers in the mock");
  assert.equal((await call("GET", "/v1/me", { auth: t1 })).body.reviewer, false, "but is not a reviewer");
  { const pu = (await call("GET", "/v1/purchases", { auth: t1 })).body.purchases[0]; assert.equal(pu.test, true);
    const rf = await call("POST", "/v1/refund", { auth: t1, json: { purchase: pu.id } });
    assert.equal(rf.status, 200, JSON.stringify(rf.body)); assert.equal(rf.body.test, true); assert.match(rf.body.message, /test order, so no real money was taken/);
    await pay(call, t1, (await call("POST", "/v1/enrol", { auth: t1, json: { course: "b1", return: RET, consent: "c2-2026-12" } }), Object.values(st.sessions).pop())); }
  assert.deepEqual((await call("GET", "/v1/me", { auth: await token("x9", "x9@example.com") })).body.flags, [], "others: no typing");
  // An account whose email isn't confirmed yet can join with the link; the limit of 2 accounts then holds.
  assert.ok((await call("POST", "/v1/enrol", { auth: await token("n0", "n0@example.com", { email_verified: false }), headers: H, json: { course: "b1", return: RET, consent: "c2-2026-12" } })).body.checkout_url);
  assert.equal((await call("POST", "/v1/enrol", { auth: await token("n0b", "n0b@example.com", { email_verified: false }), json: { course: "b1", consent: "c2-2026-12" } })).status, 404);
  assert.equal((await call("POST", "/v1/enrol", { auth: await token("n3", "new3@example.com"), headers: H, json: { course: "b1", return: RET, consent: "c2-2026-12" } })).status, 404);
  // Expired link: no new testers.
  const env2 = makeEnv({ ...UAT, UAT_INVITE_SHA256: sha256hex("jaemi-tester|" + tok), UAT_INVITE_UNTIL: "2020-01-01" }), call2 = caller(env2);
  assert.notEqual((await call2("GET", "/v1/offer/b1", { headers: H })).body.test, true);
  // Before launch: one press clears all test access.
  const c = await call("POST", "/v1/admin/uat/clear", { auth: env.ADMIN_KEY });
  assert.equal(c.status, 200, JSON.stringify(c.body)); assert.equal(c.body.access_removed, 1); assert.equal(c.body.testers_removed, 2);
  assert.equal((await call("GET", "/v1/me", { auth: t1 })).body.courses.b1, undefined);
  assert.deepEqual((await call("GET", "/v1/me", { auth: t1 })).body.flags, [], "typing ends with test access");
  assert.notEqual((await call("GET", "/v1/offer/b1", { auth: t1 })).body.test, true);
});

test("owner hash ignores Gmail dots and +tags, but only for a confirmed email", async () => {
  const env = makeEnv({ ...UAT, PREVIEW_EMAIL_SHA256: sha256hex("jaemi-preview|ownerx@gmail.com") }), call = caller(env);
  await A(call, env)("PUT", "/v1/admin/offers", { offers: { b1: { mode: "closed", name: "B1" } } });
  for (const e of ["owner.x@gmail.com", "OwnerX@gmail.com", "o.w.n.e.r.x+test@googlemail.com"]) assert.equal((await call("GET", "/v1/offer/b1", { auth: await token("g_" + e, e) })).body.test, true, e);
  assert.equal((await call("GET", "/v1/offer/b1", { auth: await token("g9", "ownerx@gmail.com", { email_verified: false }) })).body.mode, "closed");
  assert.equal((await call("GET", "/v1/offer/b1", { auth: await token("g8", "ownerx@example.com") })).body.mode, "closed");
});

test("cart: price, XMAS25 filled in, −£5, total; remove it, type another, wrong codes say why; Stripe gets the same code", async () => {
  const env = makeEnv({ ...UAT, SALE: JSON.stringify({ b1: { amount_off: 500, until: "2099-01-05", label: "Christmas and opening offer", code: "XMAS25" } }) }), call = caller(env), t = await token("c1", "owner@example.com");
  const o = (await call("GET", "/v1/offer/b1", { auth: t })).body;
  assert.deepEqual([o.cart.price, o.cart.code, o.cart.discount, o.cart.total, o.cart.default_code], ["£19.99", "XMAS25", "−£5.00", "£14.99", "XMAS25"]);
  assert.match(o.consent.text, /By paying, you ask for access to start now and accept that you then lose your 14-day right to cancel/); assert.doesNotMatch(o.consent.text, /money-back|5-day/);
  const none = (await call("GET", "/v1/offer/b1?code=", { auth: t })).body.cart;
  assert.deepEqual([none.code, none.discount, none.total], [null, null, "£19.99"]);
  // a test-mode code made in the sandbox (e.g. a friend's 10% code)
  st.coupons.push({ id: "co_f10", percent_off: 10, metadata: {} }); st.promos.push({ id: "promo_f10", code: "FRIEND10", coupon: "co_f10", active: true, metadata: { jaemi_courses: "b1" }, times_redeemed: 0 });
  const fr = (await call("GET", "/v1/offer/b1?code=friend10", { auth: t })).body.cart;
  assert.deepEqual([fr.code, fr.discount, fr.total], ["FRIEND10", "−£2.00", "£17.99"]);
  st.promos.push({ id: "promo_used", code: "USEDUP", coupon: "co_f10", active: true, metadata: {}, times_redeemed: 1, max_redemptions: 1 });
  st.promos.push({ id: "promo_drv", code: "DRIVE5", coupon: "co_f10", active: true, metadata: { jaemi_courses: "driving" }, times_redeemed: 0 });
  st.promos.push({ id: "promo_old", code: "OLDXMAS", coupon: "co_f10", active: false, metadata: {}, times_redeemed: 0 });
  for (const [c, e] of [["NOSUCH", "unknown"], ["USEDUP", "used_up"], ["DRIVE5", "wrong_course"], ["OLDXMAS", "ended"], ["x", "bad_code"]]) {
    const r = (await call("GET", "/v1/offer/b1?code=" + c, { auth: t })).body.cart;
    assert.equal(r.code_error.error, e, c); assert.equal(r.total, "£19.99"); assert.ok(r.code_error.message && r.code_error.message_zh);
  }
  // checkout: the filled-in code goes to Stripe as a promotion code (so its page and the receipt name XMAS25)
  const r = await call("POST", "/v1/enrol", { auth: t, json: { course: "b1", return: RET, consent: "c4-2026-12", code: "XMAS25" } });
  assert.ok(r.body.checkout_url, JSON.stringify(r.body));
  let s = Object.values(st.sessions).pop();
  const pc = st.promos.find((p) => p.id === s.f["discounts[0][promotion_code]"]);
  assert.equal(pc.code, "XMAS25"); assert.equal(s.amount_total, 1499); assert.equal(s.f.allow_promotion_codes, undefined);
  assert.equal(s.f["metadata[consent]"], "c4-2026-12-promise5-line"); assert.match(s.f["custom_text[submit][message]"], /you then lose your 14-day right to cancel\. Terms and refunds: https/);
  // a second checkout reuses the same Stripe code, not a new one
  await call("POST", "/v1/enrol", { auth: t, json: { course: "b1", return: RET + "?2", consent: "c4-2026-12", code: "xmas25" } });
  assert.equal(st.promos.filter((p) => p.code === "XMAS25").length, 1);
  // removed: full price; another code: its discount; a wrong code is refused with the reason
  await call("POST", "/v1/enrol", { auth: t, json: { course: "b1", return: RET + "?3", consent: "c4-2026-12", code: "" } });
  s = Object.values(st.sessions).pop(); assert.equal(s.amount_total, 1999); assert.equal(s.f.allow_promotion_codes, undefined);
  await call("POST", "/v1/enrol", { auth: t, json: { course: "b1", return: RET + "?4", consent: "c4-2026-12", code: "FRIEND10" } });
  s = Object.values(st.sessions).pop(); assert.equal(s.amount_total, 1799);
  const bad = await call("POST", "/v1/enrol", { auth: t, json: { course: "b1", return: RET + "?5", consent: "c4-2026-12", code: "USEDUP" } });
  assert.equal(bad.status, 400); assert.equal(bad.body.message, "That code has already been used.");
});

test("admin chooses the filled-in code: switch promotions, switch off, ended code not filled in, gift codes refused", async () => {
  const env = makeEnv({ STRIPE_SECRET_KEY: "sk_live_x" }), call = caller(env), adm = A(call, env), t = await token("c2", "buyer2@example.com");
  assert.equal((await adm("POST", "/v1/admin/launch", { course: "b1", name: "B1", amount: 1999, promo: { code: "XMAS25", amount_off: 500, expires_at: "2099-01-05" }, gift: true })).status, 200);
  let c = (await call("GET", "/v1/offer/b1", { auth: t })).body.cart;
  assert.deepEqual([c.code, c.total], ["XMAS25", "£14.99"]);
  assert.equal((await adm("POST", "/v1/admin/promos", { code: "NEWYEAR10", percent_off: 10, courses: ["b1"], expires_at: "2099-02-01" })).status, 201);
  const sw = await adm("PUT", "/v1/admin/cart-code", { course: "b1", code: "newyear10" });
  assert.equal(sw.status, 200, JSON.stringify(sw.body));
  c = (await call("GET", "/v1/offer/b1", { auth: t })).body.cart;
  assert.deepEqual([c.code, c.total], ["NEWYEAR10", "£17.99"]);
  // a private gift code can never be the filled-in one
  const gift = st.promos.find((p) => /gift/.test((p.metadata && p.metadata.note) || ""));
  assert.ok(gift); assert.equal((await adm("PUT", "/v1/admin/cart-code", { course: "b1", code: gift.code })).body.error, "private_code");
  // the chosen code ends: the cart shows the normal price and an empty box
  st.promos.find((p) => p.code === "NEWYEAR10").expires_at = Math.floor(Date.now() / 1000) - 60;
  c = (await call("GET", "/v1/offer/b1", { auth: t })).body.cart;
  assert.deepEqual([c.code, c.total, c.default_code], [null, "£19.99", null]);
  // switched off
  await adm("PUT", "/v1/admin/cart-code", { course: "b1", code: "XMAS25" });
  assert.equal((await call("GET", "/v1/offer/b1", { auth: t })).body.cart.code, "XMAS25");
  await adm("PUT", "/v1/admin/cart-code", { course: "b1", code: "" });
  c = (await call("GET", "/v1/offer/b1", { auth: t })).body.cart;
  assert.deepEqual([c.code, c.total], [null, "£19.99"]);
  // editing the course offer keeps the choice
  await adm("PUT", "/v1/admin/offers", { offers: { b1: { mode: "paid", product: "course_b1", name: "B1" } } });
  assert.equal((await call("GET", "/v1/offer/b1", { auth: t })).body.cart.code, null);
});

test("never twice: double click reuses the payment page, a new code closes the old one, paid meanwhile opens the course; confirm needs no sign-in", async () => {
  const env = makeEnv({ ...UAT, SALE: JSON.stringify({ b1: { amount_off: 500, until: "2099-01-05", code: "XMAS25" } }) }), call = caller(env), t = await token("dd1", "owner@example.com");
  const go = (code) => call("POST", "/v1/enrol", { auth: t, json: { course: "b1", return: RET, consent: "c4-2026-12", code } });
  const [a, b] = await Promise.all([go("XMAS25"), go("XMAS25")]); assert.ok(a.body.session, JSON.stringify(a.body));
  const c = await go("XMAS25");
  assert.equal(a.body.session, c.body.session); assert.equal(c.body.checkout_url, a.body.checkout_url); void b;
  // closing the old page fails: no second payable page is made, the buyer is asked to try again
  const before = Object.keys(st.sessions).length; st.failExpire = 2;
  const x = await go(""); assert.equal(x.status, 503, JSON.stringify(x.body)); assert.equal(x.body.error, "checkout_check_failed");
  assert.equal(Object.keys(st.sessions).length, before, "no new Stripe page"); assert.equal(st.sessions[a.body.session].status, "open");
  st.failExpire = 0;
  const d = await go(""); // code removed: a new page, the old one can't be paid any more
  assert.notEqual(d.body.session, a.body.session); assert.equal(st.sessions[a.body.session].status, "expired");
  // paid in another tab meanwhile: no new payment page, the course opens
  Object.assign(st.sessions[d.body.session], { status: "complete", payment_status: "paid" });
  const e = await go("");
  assert.equal(e.body.already, true); assert.equal(e.body.checkout_url, undefined);
  // the return page confirms by the session id alone (no sign-in wait), with no personal details
  const pub = await call("POST", "/v1/confirm", { json: { session: d.body.session } });
  assert.equal(pub.status, 200); assert.deepEqual([pub.body.paid, pub.body.courses.b1, pub.body.test], [true, true, true]); assert.equal(pub.body.email, undefined);
  assert.equal((await call("POST", "/v1/confirm", { json: { session: "bad" } })).status, 400);
});

test("thank-you email: sent once after paying, with course, code, amounts, the way in and the terms; TEST in the subject", async () => {
  const sent = [], prev = globalThis.fetch;
  globalThis.fetch = async (url, init) => { if (String(url).startsWith("https://api.resend.com/")) { sent.push({ ...JSON.parse(init.body), _key: init.headers["idempotency-key"] }); return new Response(JSON.stringify({ id: "em_1" }), { status: 200 }); } return prev(url, init); };
  try {
    const env = makeEnv({ ...UAT, SALE: JSON.stringify({ b1: { amount_off: 500, until: "2099-01-05", code: "XMAS25" } }), UAT_OFFERS: JSON.stringify({ b1: { product: "course_b1", name: "B1 Speaking Course", amount: 1999, start: "#l3" } }), TERMS_VERSION: "23 December 2026", RESEND_API_KEY: "re_x", MAIL_FROM: "Jaemi Space <hello@jaemispace.com>", TERMS_URL: "https://jaemispace.com/education/course-terms/", SUPPORT_EMAIL: "enquiry@jaemispace.com", TRADER_ADDRESS: "5 High Street, Bristol BS9 3BY", SELLER_COMPANY: "Jaemi Space Ltd" });
    const call = caller(env), t = await token("em1", "owner@example.com");
    const r = await call("POST", "/v1/enrol", { auth: t, json: { course: "b1", return: RET + "?x=1#home", consent: "c4-2026-12", code: "XMAS25" } });
    const s = st.sessions[r.body.session]; s.customer_details = { email: "owner@example.com" };
    await Promise.all([pay(call, t, s), pay(call, t, s)]); await pay(call, t, s); // at the same time, and again: one email
    assert.equal(sent.length, 1);
    const m = sent[0];
    assert.match(m._key, /^thank-you\/cs_test_/, "Resend idempotency key per order");
    assert.match(m.subject, /^\[TEST\] Thank you! You're enrolled in UK B1 English speaking test/); assert.deepEqual(m.to, ["owner@example.com"]);
    for (const x of ["£19.99", "XMAS25", "−£5.00", "£14.99", "https://jaemispace.com/lab/b1-speak/#l3", "course-terms", "no money was taken"]) assert.ok(m.html.includes(x), x);
    assert.equal(env._ledger.db.prepare("SELECT COUNT(*) n FROM events WHERE type = 'email.thank_you'").get().n, 1);
    assert.equal(s.f["invoice_creation[enabled]"], undefined, "our email is on, so no Stripe invoice email as well");
    assert.match(m.html, /14-day right to cancel ends once it starts/);
    // Kept on record after paying, as quiet small print at the foot only (Jamie + Jaemi 23 Dec): the promise and the terms version.
    assert.match(m.html, /<span style="color:#94A3B8">Our 5-day money-back promise: within 5 days of buying/); assert.match(m.text, /Course terms version: 23 December 2026/);
    assert.ok(m.html.indexOf("money-back") > m.html.indexOf("Start your course"), "only below everything else");
    // one truthful access promise (Jamie 23 Dec): as long as the course is offered, 3 months' notice; never "forever"
    assert.match(m.html, /access for as long as we offer this course/); assert.match(m.text, /at least 3 months before it closes/);
    assert.doesNotMatch(m.html, /yours to keep|no time limit|forever/);
    // the order keeps the terms version and seller from the time of purchase
    assert.equal(s.f["metadata[terms_version]"], "23 December 2026"); assert.match(s.f["metadata[seller]"], /^TEST: proposed seller Jaemi Space Ltd, a company not yet registered/); assert.doesNotMatch(s.f["metadata[seller]"], /registered in England/);
    // Seller (Jaemi 23 Dec): the company only, never a personal name. A test order shows the company with blanks marked.
    assert.match(m.text, /TEST: proposed seller Jaemi Space Ltd, a company not yet registered \(company number and registered office to come\)\. Postal address: 5 High Street, Bristol BS9 3BY\./); assert.doesNotMatch(m.text, /registered in England/); assert.doesNotMatch(m.text, /trading as/);
    assert.ok(m.html.includes("mailto:enquiry@jaemispace.com"));
    assert.equal(env._ledger.db.prepare("SELECT COUNT(*) n FROM events WHERE type = 'order.consent' AND target = ?").get(s.id).n, 1);
  } finally { globalThis.fetch = prev; }
});

test("thank-you email: a failed send is tried again on the next confirm, never blocks the course", async () => {
  let fail = true; const sent = [], prev = globalThis.fetch;
  globalThis.fetch = async (url, init) => { if (String(url).startsWith("https://api.resend.com/")) { if (fail) return new Response(JSON.stringify({ message: "rate limited" }), { status: 429 }); sent.push(1); return new Response(JSON.stringify({ id: "em_2" }), { status: 200 }); } return prev(url, init); };
  try {
    const env = makeEnv({ ...UAT, RESEND_API_KEY: "re_x", MAIL_FROM: "x <a@b.c>" }), call = caller(env), t = await token("em2", "owner@example.com");
    const r = await call("POST", "/v1/enrol", { auth: t, json: { course: "b1", return: RET, consent: "c4-2026-12" } });
    const s = st.sessions[r.body.session]; s.customer_details = { email: "owner@example.com" };
    const me = await pay(call, t, s); assert.equal(me.courses.b1, true);
    assert.ok(await env.JPAY.get("mailq:" + s.id)); assert.equal(sent.length, 0);
    fail = false; await call("POST", "/v1/confirm", { json: { session: s.id } });
    assert.equal(sent.length, 1); assert.equal(await env.JPAY.get("mailq:" + s.id), null);
    await call("POST", "/v1/confirm", { json: { session: s.id } }); assert.equal(sent.length, 1);
  } finally { globalThis.fetch = prev; }
});

test("thank-you email: network error and timeout queue a retry; the daily retry sends it once; a refund before the retry means no welcome", async () => {
  const { retryMail } = await import("../src/index.js");
  let mode = "throw"; const sent = [], prev = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (!String(url).startsWith("https://api.resend.com/")) return prev(url, init);
    if (mode === "throw") throw new TypeError("fetch failed");
    if (mode === "hang") return new Promise((_, no) => init.signal.addEventListener("abort", () => no(new DOMException("aborted", "AbortError"))));
    sent.push(JSON.parse(init.body)); return new Response(JSON.stringify({ id: "em_" + sent.length }), { status: 200 });
  };
  try {
    const env = makeEnv({ ...UAT, RESEND_API_KEY: "re_x", MAIL_FROM: "x <a@b.c>", MAIL_TIMEOUT_MS: "50" }), call = caller(env);
    const buy1 = async (uid) => { const t = await token(uid, "owner@example.com"); const r = await call("POST", "/v1/enrol", { auth: t, json: { course: "b1", return: RET, consent: "c4-2026-12" } });
      const s = st.sessions[r.body.session]; s.customer_details = { email: uid + "@example.com" }; const me = await pay(call, t, s); return { t, s, me }; };
    const ev = (type, id) => env._ledger.db.prepare("SELECT COUNT(*) n FROM events WHERE type = ? AND target = ?").get(type, id).n;
    // 1) network error: the course opens, the email is queued for retry
    const a = await buy1("nw1"); assert.equal(a.me.courses.b1, true); assert.ok(await env.JPAY.get("mailq:" + a.s.id)); assert.equal(ev("email.failed", a.s.id), 1);
    // 2) timeout (Resend never answers): same, and the course still opens
    mode = "hang"; const b = await buy1("nw2"); assert.equal(b.me.courses.b1, true); assert.ok(await env.JPAY.get("mailq:" + b.s.id));
    // 3) b is refunded before the retry
    assert.equal((await call("POST", "/v1/refund", { auth: b.t, json: { purchase: b.s.id } })).status, 200);
    // the daily retry: a gets exactly one email; b gets none (no welcome after a refund) and leaves the queue
    mode = "ok"; await retryMail(env); await retryMail(env);
    assert.equal(sent.length, 1); assert.deepEqual(sent[0].to, ["nw1@example.com"]);
    assert.equal(await env.JPAY.get("mailq:" + a.s.id), null); assert.equal(await env.JPAY.get("mailq:" + b.s.id), null);
    assert.equal(ev("email.skipped", b.s.id), 1); assert.equal(ev("email.thank_you", b.s.id), 0);
    // and a later confirm of a's old page sends nothing more
    await call("POST", "/v1/confirm", { json: { session: a.s.id } }); assert.equal(sent.length, 1);
  } finally { globalThis.fetch = prev; }
});

test("sandbox webhook alone fulfils a test order (no return page); the same event again, or a second event for the same order, gives one order and one grant", async () => {
  const env = makeEnv({ ...UAT, STRIPE_TEST_WEBHOOK_SECRET: "whsec_sandbox" }), call = caller(env), t = await token("wh1", "owner@example.com");
  const r = await call("POST", "/v1/enrol", { auth: t, json: { course: "b1", return: RET, consent: "c4-2026-12" } });
  const s = st.sessions[r.body.session]; Object.assign(s, { status: "complete", payment_status: "paid", amount_total: 1499, livemode: false });
  assert.equal((await call("GET", "/v1/me", { auth: t })).body.courses.b1, undefined, "nothing before Stripe tells us");
  const sign = async (obj) => { const raw = JSON.stringify(obj), ts = Math.floor(Date.now() / 1000);
    const k = await crypto.subtle.importKey("raw", new TextEncoder().encode("whsec_sandbox"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    return { raw, headers: { "stripe-signature": `t=${ts},v1=${Buffer.from(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(ts + "." + raw))).toString("hex")}` } }; };
  const ev = { id: "evt_wh_1", type: "checkout.session.completed", livemode: false, data: { object: s } };
  for (let i = 0; i < 3; i++) assert.equal((await call("POST", "/v1/webhook", await sign(ev))).status, 200); // Stripe retries the same event
  assert.equal((await call("POST", "/v1/webhook", await sign({ ...ev, id: "evt_wh_2", type: "checkout.session.async_payment_succeeded" }))).status, 200);
  const db = env._ledger.db;
  assert.equal(db.prepare("SELECT COUNT(*) n FROM orders WHERE uid = 'wh1'").get().n, 1, "one order");
  assert.equal(db.prepare("SELECT COUNT(*) n FROM ents WHERE uid = 'wh1' AND source = ?").get("order:" + s.id).n, 1, "one grant");
  assert.equal(db.prepare("SELECT test FROM orders WHERE id = ?").get(s.id).test, 1, "marked test");
  assert.equal((await call("GET", "/v1/me", { auth: t })).body.courses.b1, true, "open, without the return page");
  // a forged event (wrong secret) does nothing
  const bad = await sign({ ...ev, id: "evt_wh_3" }); bad.headers["stripe-signature"] = bad.headers["stripe-signature"].replace(/v1=(.)/, (_, c) => "v1=" + (c === "0" ? "1" : "0")); // always a different digit
  assert.equal((await call("POST", "/v1/webhook", bad)).status, 400);
});

test("thank-you email: no welcome if the course was taken away or the payment disputed before the retry", async () => {
  const { retryMail } = await import("../src/index.js");
  let up = false; const sent = [], prev = globalThis.fetch;
  globalThis.fetch = async (url, init) => { if (!String(url).startsWith("https://api.resend.com/")) return prev(url, init); if (!up) throw new TypeError("fetch failed"); sent.push(JSON.parse(init.body)); return new Response(JSON.stringify({ id: "em" }), { status: 200 }); };
  try {
    const env = makeEnv({ ...UAT, RESEND_API_KEY: "re_x", MAIL_FROM: "x <a@b.c>" }), call = caller(env);
    const buy1 = async (uid) => { const t = await token(uid, "owner@example.com"); const r = await call("POST", "/v1/enrol", { auth: t, json: { course: "b1", return: RET, consent: "c4-2026-12" } });
      const s = st.sessions[r.body.session]; s.customer_details = { email: uid + "@example.com" }; await pay(call, t, s); return s; };
    const a = await buy1("rk1"), b = await buy1("dp1"), c = await buy1("ok1");
    assert.ok((await call("POST", "/v1/admin/revoke", { auth: env.ADMIN_KEY, json: { uid: "rk1", courses: ["b1"], note: "test" } })).status < 300);
    env._ledger.db.prepare("UPDATE orders SET dispute = 'dp_1' WHERE id = ?").run(b.id);
    up = true; await retryMail(env);
    assert.deepEqual(sent.map((m) => m.to[0]), ["ok1@example.com"], "only the one who can open the course");
    const why = (id) => JSON.parse(env._ledger.db.prepare("SELECT data FROM events WHERE type = 'email.skipped' AND target = ?").get(id).data).reason;
    assert.equal(why(a.id), "no_access"); assert.equal(why(b.id), "disputed");
    assert.equal(await env.JPAY.get("mailq:" + a.id), null); assert.equal(await env.JPAY.get("mailq:" + b.id), null);
  } finally { globalThis.fetch = prev; }
});

test("live sales wait for a checked confirmation email (SALES_NEED_EMAIL); sandbox tests and free enrolments are not affected", async () => {
  const live = makeEnv({ TERMS_URL: "https://jaemispace.com/education/course-terms/", SALES_NEED_EMAIL: "true" }), call = caller(live);
  await call("POST", "/v1/admin/products", { auth: live.ADMIN_KEY, json: { lookup_key: "course_b1", name: "B1", courses: ["b1"], amount: 1999 } });
  const t = await token("ls1", "ls@example.com");
  const co = (c) => c("POST", "/v1/checkout", { auth: t, json: { product: "course_b1", return: RET } });
  const r1 = await co(call); assert.equal(r1.status, 503); assert.equal(r1.body.error, "email_needed");
  live.RESEND_API_KEY = "re_x"; live.MAIL_FROM = "x <a@b.c>";
  assert.equal((await co(call)).body.error, "email_needed", "set up but not yet seen arriving");
  live.MAIL_VERIFIED = "2026-12-24";
  assert.equal((await co(call)).status, 200, "on sale once checked");
  // and, when set, until the company is registered and its details are in (Jaemi 23 Dec: company name only)
  live.SALES_NEED_SELLER = "true"; live.TRADER_ADDRESS = "5 High Street, Bristol BS9 3BY"; live.SELLER_COMPANY = "Jaemi Space Ltd";
  assert.equal((await co(call)).body.error, "seller_needed");
  let pub = (await call("GET", "/v1/seller")).body;
  assert.deepEqual([pub.company, pub.ready, pub.line], [null, false, "Sold by Jaemi Space. Postal address: 5 High Street, Bristol BS9 3BY."], "public site: no company shown before registration");
  const pre = (await call("GET", "/v1/seller?lane=test")).body;
  assert.equal(pre.preview, true); assert.match(pre.line, /^TEST: proposed seller Jaemi Space Ltd, a company not yet registered/); assert.doesNotMatch(pre.line + pre.line_zh, /registered in England|於英格蘭及威爾斯註冊/);
  const A = (j) => call("PUT", "/v1/admin/features", { auth: live.ADMIN_KEY, json: { seller: j } });
  assert.equal((await A({ company: "Jaemi Space Ltd", registered: true })).status, 400, "registered needs number and office");
  assert.equal((await A({ company: "Jaemi Space Ltd", number: "12", office: "x" })).status, 400, "company number is 8 characters");
  assert.equal((await A({ company: "Jaemi Space Ltd", number: "12345678", office: "1 Test Street, Bristol BS1 1AA" })).status, 200);
  assert.equal((await co(call)).body.error, "seller_needed", "still closed until ticked registered");
  assert.equal((await A({ company: "Jaemi Space Ltd", number: "12345678", office: "1 Test Street, Bristol BS1 1AA", registered: true })).status, 200);
  pub = (await call("GET", "/v1/seller")).body;
  assert.equal(pub.line, "Sold by Jaemi Space Ltd, a company registered in England and Wales, company number 12345678. Registered office: 1 Test Street, Bristol BS1 1AA. Postal address: 5 High Street, Bristol BS9 3BY.");
  assert.equal((await co(call)).status, 200, "on sale once the company is registered");
  assert.equal((await caller(live)("GET", "/v1")).body.setup.thank_you_email_verified, true);
  // sandbox (UAT) buying still works without email
  const uat = makeEnv({ ...UAT, SALES_NEED_EMAIL: "true", SALES_NEED_SELLER: "true" }), cu = caller(uat), tu = await token("ls2", "owner@example.com");
  const e = await cu("POST", "/v1/enrol", { auth: tu, json: { course: "b1", return: RET, consent: "c4-2026-12" } });
  assert.ok(e.body.checkout_url, JSON.stringify(e.body));
});

test("setup test email: only to the owner's warning address, once per 10 minutes, sample with the 14-day line", async () => {
  const sent = [], prev = globalThis.fetch;
  globalThis.fetch = async (url, init) => { if (String(url).startsWith("https://api.resend.com/")) { sent.push(JSON.parse(init.body)); return new Response(JSON.stringify({ id: "em_t" }), { status: 200 }); } return prev(url, init); };
  try {
    const env0 = makeEnv({}), c0 = caller(env0);
    assert.equal((await c0("POST", "/v1/setup/test-email")).body.error, "no_email_service");
    const env = makeEnv({ RESEND_API_KEY: "re_x", MAIL_FROM: "Jaemi Space <hello@jaemispace.com>", TERMS_URL: "https://jaemispace.com/education/course-terms/", TRADER_ADDRESS: "5 High Street, Bristol BS9 3BY", SELLER_COMPANY: "Jaemi Space Ltd", REFUND_DAYS: "14", REFUND_MAX_LESSONS: "any", REFUND_MAX_MOCKS: "any" });
    const call = caller(env);
    assert.equal((await call("POST", "/v1/setup/test-email", { json: { to: "stranger@example.com" } })).body.error, "no_address");
    await call("PUT", "/v1/admin/features", { auth: env.ADMIN_KEY, json: { alert_email_to: "owner@example.com" } });
    const r = await call("POST", "/v1/setup/test-email", { json: { to: "stranger@example.com" } });
    assert.equal(r.body.sent, true); assert.equal(r.body.to, "o***@example.com");
    assert.equal(sent.length, 1); assert.deepEqual(sent[0].to, ["owner@example.com"], "never the caller's address");
    assert.match(sent[0].subject, /^\[TEST\]/); assert.match(sent[0].text, /UK B1 English speaking test/); assert.match(sent[0].text, /You can cancel until the end of .* \(UK time\)/);
    assert.match(sent[0].text, /TEST: proposed seller Jaemi Space Ltd, a company not yet registered/);
    assert.equal((await call("POST", "/v1/setup/test-email")).status, 429);
  } finally { globalThis.fetch = prev; }
});
