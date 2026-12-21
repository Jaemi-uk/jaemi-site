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

test("a buyer at £19.99 gets B1 for good", async () => {
  const t = await token("u_buy", "buyer@example.com");
  const co = await call("POST", "/v1/checkout", { auth: t, json: { product: "course_b1", return: "https://jaemispace.com/lab/b1-speak/" } });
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
