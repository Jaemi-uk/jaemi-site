// The "Launch a course for sale" button: product, paid offer, public code, private gift code. Run: node --test test/
import test from "node:test";
import assert from "node:assert/strict";
import { token, st, makeEnv, caller } from "./harness.mjs";

const env = makeEnv();
const call = caller(env);
const A = (method, path, json, auth = env.ADMIN_KEY) => call(method, path, { auth, json });
const B1 = { course: "b1", name: "B1 Speaking Course", amount: 1999, promo: { code: "xmas25", percent_off: 25, expires_at: "2099-01-05T23:59:59Z" }, gift: true };

test("only someone who can sell AND grant may press it", async () => {
  const f = await A("POST", "/v1/admin/staff", { name: "Fin", role: "finance" });
  assert.equal((await A("POST", "/v1/admin/launch", B1, f.body.key)).status, 403);
  const v = await A("POST", "/v1/admin/staff", { name: "View", role: "viewer" });
  assert.equal((await A("POST", "/v1/admin/launch", B1, v.body.key)).status, 403);
  assert.equal(st.prices.length, 0, "nothing made in Stripe");
});

test("one press sets everything up; pressing again changes nothing", async () => {
  // an old sandbox price at £24.99 is moved to £19.99
  assert.equal((await A("POST", "/v1/admin/products", { lookup_key: "course_b1", name: "B1", courses: ["b1"], amount: 2499 })).status, 201);
  const r = await A("POST", "/v1/admin/launch", B1);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const s = Object.fromEntries(r.body.steps.map((x) => [x.step, x]));
  assert.equal(s.product.done, "price changed"); assert.match(s.product.detail, /24\.99.*19\.99/);
  assert.equal(s.offer.done, "set");
  assert.equal(s.promo.done, "created"); assert.match(s.promo.detail, /XMAS25 25%, ends 2099-01-05/);
  assert.equal(s.gift.done, "created");
  assert.match(r.body.gift_code, /^B1-GIFT-[A-Z2-9]{10}$/);
  const offer = (await call("GET", "/v1/offer/b1")).body;
  assert.equal(offer.mode, "paid"); assert.equal(offer.product, "course_b1");
  const live = st.prices.filter((p) => p.lookup_key === "course_b1" && p.active);
  assert.equal(live.length, 1); assert.equal(+live[0].unit_amount, 1999);
  const gift = st.promos.find((p) => p.code === r.body.gift_code), gc = st.coupons.find((c) => c.id === gift.coupon);
  assert.equal(gift.max_redemptions, 1); assert.equal(gift.expires_at, null); assert.equal(gc.percent_off, "100"); assert.equal(gc.name, "Gift", "buyers never see the internal tag");
  const xm = st.promos.find((p) => p.code === "XMAS25"); assert.equal(st.coupons.find((c) => c.id === xm.coupon).name, "25% off");

  const again = await A("POST", "/v1/admin/launch", B1);
  assert.deepEqual(again.body.steps.map((x) => x.done), ["already", "already", "already", "already"]);
  assert.equal(again.body.gift_code, r.body.gift_code, "same unused gift code, no second one");
  assert.equal(st.promos.length, 2);
});

test("the gift code is never written whole in the audit log", async () => {
  const code = st.promos.find((p) => p.metadata.note === "launch:b1:gift").code;
  const ev = JSON.stringify((await A("GET", "/v1/admin/audit?limit=200")).body);
  assert.ok(!ev.includes(code)); assert.ok(ev.includes("course.launch"));
});

test("a used gift code is replaced by a new one on the next press", async () => {
  st.promos.find((p) => p.metadata.note === "launch:b1:gift").times_redeemed = 1;
  const r = await A("POST", "/v1/admin/launch", B1);
  assert.equal(r.body.steps.find((x) => x.step === "gift").done, "created");
  assert.equal(st.promos.filter((p) => p.metadata.note === "launch:b1:gift").length, 2);
});

test("a buyer gets B1 for good; the launch code is filled in by itself, and removing it means £19.99", async () => {
  const t = await token("u_buy", "buyer@example.com");
  const auto = await call("POST", "/v1/checkout", { auth: t, json: { product: "course_b1", return: "https://jaemispace.com/lab/b1-speak/" } });
  assert.equal(st.sessions[auto.body.id].amount_total, 1499);
  const co = await call("POST", "/v1/checkout", { auth: t, json: { product: "course_b1", code: "", return: "https://jaemispace.com/lab/b1-speak/?x" } });
  assert.equal(co.status, 200, JSON.stringify(co.body));
  const s = st.sessions[co.body.id]; assert.equal(s.amount_total, 1999);
  Object.assign(s, { status: "complete", payment_status: "paid" });
  assert.equal((await call("POST", "/v1/confirm", { auth: t, json: { session: co.body.id } })).status, 200);
  const me = (await call("GET", "/v1/me", { auth: t })).body;
  assert.equal(me.courses.b1, true);
});

test("bad input is refused", async () => {
  assert.equal((await A("POST", "/v1/admin/launch", { ...B1, amount: 10 })).status, 400);
  assert.equal((await A("POST", "/v1/admin/launch", { ...B1, course: "B 1" })).status, 400);
  assert.equal((await A("POST", "/v1/admin/launch", { ...B1, course: "b2", promo: { code: "OLD", percent_off: 5, expires_at: "2020-01-01" } })).status, 400);
});

test("a publishable key pasted as the secret key is reported plainly", async () => {
  const e2 = makeEnv({ STRIPE_SECRET_KEY: "pk_live_example" }), c2 = caller(e2);
  const root = (await c2("GET", "/v1")).body.setup;
  assert.equal(root.stripe, false); assert.equal(root.stripe_key_kind, "pk");
  const r = await c2("POST", "/v1/admin/launch", { auth: e2.ADMIN_KEY, json: B1 });
  assert.equal(r.status, 503); assert.equal(r.body.error, "wrong_stripe_key");
});

test("private preview: only listed members can see and buy; everyone else sees it closed", async () => {
  const e3 = makeEnv(), c3 = caller(e3), ADM = (m, p, json) => c3(m, p, { auth: e3.ADMIN_KEY, json });
  const r = await ADM("POST", "/v1/admin/launch", { course: "b1", name: "B1 Speaking Course", amount: 1999, gift: true, preview: "Jaemi@Example.com" });
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.match(r.body.steps.find((x) => x.step === "offer").detail, /private preview for 1 person/);
  const ret = "https://jaemispace.com/lab/b1-speak/";
  // public and strangers: closed, and a direct checkout is refused too
  assert.equal((await c3("GET", "/v1/offer/b1")).body.mode, "closed");
  const other = await token("u_other", "other@example.com");
  assert.equal((await c3("GET", "/v1/offer/b1", { auth: other })).body.mode, "closed");
  assert.equal((await c3("POST", "/v1/enrol", { auth: other, json: { course: "b1", return: ret } })).status, 403);
  assert.equal((await c3("POST", "/v1/checkout", { auth: other, json: { product: "course_b1", return: ret } })).status, 403);
  // the listed member (any letter case) sees it paid and gets a checkout where the gift code can be typed
  const me = await token("u_jaemi", "jaemi@example.com");
  const of = (await c3("GET", "/v1/offer/b1", { auth: me })).body;
  assert.equal(of.mode, "paid"); assert.equal(of.preview, true);
  const en = await c3("POST", "/v1/enrol", { auth: me, json: { course: "b1", return: ret } });
  assert.equal(en.status, 200, JSON.stringify(en.body)); assert.ok(en.body.checkout_url);
  const s = Object.values(st.sessions).at(-1); assert.equal(s.f.allow_promotion_codes, undefined);
  // with the gift code the total is £0; confirm grants B1 for good
  Object.assign(s, { amount_total: 0, status: "complete", payment_status: "no_payment_required" });
  assert.equal((await c3("POST", "/v1/confirm", { auth: me, json: { session: s.id } })).status, 200);
  assert.equal((await c3("GET", "/v1/me", { auth: me })).body.courses.b1, true);
  // opening it to everyone later = launch again without a preview list
  const open = await ADM("POST", "/v1/admin/launch", { course: "b1", name: "B1 Speaking Course", amount: 1999 });
  assert.match(open.body.steps.find((x) => x.step === "offer").detail, /open to everyone/);
  assert.equal((await c3("GET", "/v1/offer/b1")).body.mode, "paid");
});

test("launch refuses to reuse a code that covers more than the course, or ends at another time the same day", async () => {
  await A("POST", "/v1/admin/promos", { code: "ALLSITE9", percent_off: 25, expires_at: "2099-03-01" });
  const r1 = await A("POST", "/v1/admin/launch", { ...B1, promo: { code: "ALLSITE9", percent_off: 25, expires_at: "2099-03-01" } });
  assert.equal(r1.status, 409); assert.match(r1.body.message, /covers every course/);
  await A("POST", "/v1/admin/promos", { code: "B1NOON", percent_off: 25, courses: ["b1"], expires_at: "2099-03-01T12:00:00Z" });
  const r2 = await A("POST", "/v1/admin/launch", { ...B1, promo: { code: "B1NOON", percent_off: 25, expires_at: "2099-03-01T23:59:00Z" } });
  assert.equal(r2.status, 409); assert.match(r2.body.message, /ends/);
});
