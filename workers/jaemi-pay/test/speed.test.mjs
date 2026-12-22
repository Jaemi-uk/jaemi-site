// "Pay and start" speed: the price is kept for a few minutes (one Stripe call fewer), cleared on admin changes,
// and a price changed straight in Stripe still works (checkout asks Stripe afresh once).
import test from "node:test";
import assert from "node:assert/strict";
import { token, st, makeEnv, caller } from "./harness.mjs";

const env = makeEnv();
const call = caller(env);
const A = (method, path, json) => call(method, path, { auth: env.ADMIN_KEY, json });
const priceGets = () => st.calls.filter((c) => c.method === "GET" && c.path === "/prices").length;
const co = (t) => call("POST", "/v1/checkout", { auth: t, json: { product: "course_speed", return: "https://jaemispace.com/lab/b1-speak/" } });

test("checkout keeps the price for 5 minutes and clears it on admin changes", async () => {
  assert.equal((await A("POST", "/v1/admin/products", { lookup_key: "course_speed", name: "Speed", courses: ["speed"], amount: 1999 })).status, 201);
  const t = await token("sp1", "sp1@example.com");
  let n = priceGets();
  assert.equal((await co(t)).status, 200); assert.equal(priceGets(), n + 1);
  assert.equal((await co(t)).status, 200); assert.equal(priceGets(), n + 1, "second checkout uses the kept price");
  await A("PATCH", "/v1/admin/products/course_speed", { amount: 1499 });
  n = priceGets();
  const r = await co(t);
  assert.equal(r.status, 200); assert.equal(priceGets(), n + 1, "admin change cleared the kept price");
  const s = Object.values(st.sessions).at(-1); assert.equal(s.amount_total, 1499);
});

test("a price changed straight in Stripe: checkout retries once with the fresh price", async () => {
  const t = await token("sp2", "sp2@example.com");
  await co(t); // keeps the current price
  const old = st.prices.find((p) => p.lookup_key === "course_speed" && p.active);
  old.active = false; old.lookup_key = null;
  st.prices.push({ id: "price_dash" + (++st.n), product: old.product, unit_amount: 1299, currency: "gbp", lookup_key: "course_speed", active: true, recurring: null });
  await new Promise((ok) => setTimeout(ok, 5)); // (idempotency window is per 30 s; the retry uses its own key)
  const r = await co(await token("sp3", "sp3@example.com"));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(Object.values(st.sessions).at(-1).amount_total, 1299);
});
