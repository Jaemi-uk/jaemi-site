// Enrol: one flow for free (beta) and paid courses. Free never touches Stripe.
import test from "node:test";
import assert from "node:assert/strict";
import { token, makeEnv, caller, st } from "./harness.mjs";

const env = makeEnv();
const call = caller(env);
const A = (method, path, json) => call(method, path, { auth: env.ADMIN_KEY, json });
const future = new Date(Date.now() + 40 * 86400000).toISOString().slice(0, 10);

test("free beta: signed-in, verified member enrols in one call, no Stripe at all; paid AI tier is not given", async () => {
  assert.equal((await call("GET", "/v1/offer/b1")).status, 404);
  assert.equal((await A("PUT", "/v1/admin/offers", { offers: { b1: { mode: "free_beta", until: "2001-01-01" } } })).status, 400);
  assert.equal((await A("PUT", "/v1/admin/offers", { offers: { b1: { mode: "free_beta", until: future, product: "course_b1", name: "B1 speaking" } } })).status, 200);
  const o = (await call("GET", "/v1/offer/b1")).body; // no sign-in needed to show the cart
  assert.equal(o.mode, "free_beta"); assert.equal(o.price, null); assert.equal(o.product, null); assert.match(o.beta_until, new RegExp("^" + future));
  assert.equal((await call("POST", "/v1/enrol", { json: { course: "b1" } })).status, 401);
  const unv = await token("e0", "e0@example.com", { email_verified: false });
  assert.equal((await call("POST", "/v1/enrol", { auth: unv, json: { course: "b1" } })).body.error, "verify_email");
  const stripeCalls = st.calls.length;
  const t = await token("e1", "e1@example.com");
  const r = await call("POST", "/v1/enrol", { auth: t, json: { course: "b1" } });
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.entitled, true); assert.equal(r.body.mode, "free_beta"); assert.equal(r.body.already, false);
  assert.equal(st.calls.length, stripeCalls, "a free enrolment never calls Stripe");
  assert.equal((await call("POST", "/v1/enrol", { auth: t, json: { course: "b1" } })).body.already, true);
  const me = (await call("GET", "/v1/me", { auth: t })).body;
  assert.equal(me.courses.b1, true); assert.match(me.beta.b1, new RegExp("^" + future));
  // paid lessons open; the AI examiner stays on the free tier
  await call("PUT", "/v1/admin/content/b1/l3.json", { auth: env.ADMIN_KEY, raw: JSON.stringify({ ok: 1 }), headers: { "content-type": "application/json" } });
  assert.equal((await call("GET", "/v1/content/b1/l3.json", { auth: t })).status, 200);
  assert.equal((await call("GET", "/v1/mock/status", { auth: t })).body.tier, "free");
  // audit + admin counts
  assert.equal((await A("GET", "/v1/admin/audit?type=enrol.free_beta")).body.events.length, 1);
  assert.deepEqual((await A("GET", "/v1/admin/offers")).body.enrolments, [{ course: "b1", n: 1, active: 1 }]);
});

test("paid: the same call returns a Stripe Checkout address; a beta learner can still buy; closed and unknown refused", async () => {
  await A("POST", "/v1/admin/products", { lookup_key: "course_b1", name: "B1 speaking", courses: ["b1"], amount: 1999 });
  assert.equal((await A("PUT", "/v1/admin/offers", { offers: { b1: { mode: "paid" } } })).status, 400, "paid needs a product");
  await A("PUT", "/v1/admin/offers", { offers: { b1: { mode: "paid", product: "course_b1", name: "B1 speaking" } } });
  const o = (await call("GET", "/v1/offer/b1")).body; assert.equal(o.mode, "paid"); assert.equal(o.price, "£19.99"); assert.equal(o.product, "course_b1");
  const t = await token("e1", "e1@example.com"); // the beta learner from before
  const r = await call("POST", "/v1/enrol", { auth: t, json: { course: "b1", return: "https://jaemispace.com/lab/b1-speak/" } });
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.entitled, false); assert.match(r.body.checkout_url, /^https:\/\//);
  await A("PUT", "/v1/admin/offers", { offers: { b1: { mode: "closed" } } });
  assert.equal((await call("POST", "/v1/enrol", { auth: await token("e2", "e2@example.com"), json: { course: "b1" } })).body.error, "closed");
  assert.equal((await call("POST", "/v1/enrol", { auth: t, json: { course: "nope" } })).status, 404);
  assert.equal((await A("GET", "/v1/admin/audit?type=settings.changed")).body.events.filter((e) => e.target === "offers").length, 3);
});

test("free beta ends: access stops on the end date and the button becomes paid", async () => {
  await A("PUT", "/v1/admin/offers", { offers: { b1: { mode: "free_beta", until: future, product: "course_b1" } } });
  const t = await token("e3", "e3@example.com");
  await call("POST", "/v1/enrol", { auth: t, json: { course: "b1" } });
  env._ledger.db.prepare("UPDATE ents SET expires = '2001-01-01T00:00:00.000Z' WHERE source = 'beta:e3'").run();
  assert.equal((await call("GET", "/v1/me", { auth: t })).body.courses.b1, undefined);
  const s = env._ledger.db.prepare("SELECT v FROM settings WHERE k = 'offers'").get();
  const v = JSON.parse(s.v); v.b1.until = "2001-01-01"; env._ledger.db.prepare("UPDATE settings SET v = ? WHERE k = 'offers'").run(JSON.stringify(v));
  assert.equal((await call("GET", "/v1/offer/b1")).body.mode, "paid");
  assert.match((await call("POST", "/v1/enrol", { auth: t, json: { course: "b1" } })).body.checkout_url, /^https:\/\//);
});
