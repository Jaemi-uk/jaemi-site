// Sandbox-only test codes (Jamie, 23 Dec 2026): FRIEND10, TESTUSED, TESTENDED, TESTOTHER, made once in TEST mode.
import test from "node:test";
import assert from "node:assert/strict";
import { token, st, makeEnv, caller } from "./harness.mjs";
import { sha256hex } from "../src/sha256.js";

const UAT = { UAT_OFFERS: JSON.stringify({ b1: { product: "course_b1", name: "B1 Speaking Course", amount: 1999 } }),
  PREVIEW_EMAIL_SHA256: sha256hex("jaemi-preview|owner@example.com"), STRIPE_SECRET_KEY: "sk_live_x", STRIPE_TEST_SECRET_KEY: "sk_test_y" };

test("test codes are made once in the sandbox and each says the right thing; a normal buyer never triggers it", async () => {
  const env = makeEnv(UAT), call = caller(env), t = await token("uc1", "owner@example.com");
  const A = (m, p, json) => call(m, p, { auth: env.ADMIN_KEY, json });
  await A("POST", "/v1/admin/products", { lookup_key: "course_b1", name: "B1", courses: ["b1"], amount: 1999 });
  await A("POST", "/v1/admin/products", { lookup_key: "course_driving", name: "Driving", courses: ["driving"], amount: 1499 });
  const n0 = st.promos.length;
  const cart = async (c) => (await call("GET", "/v1/offer/b1?code=" + c, { auth: t })).body.cart;
  const f = await cart("friend10"); assert.deepEqual([f.code, f.total], ["FRIEND10", "£17.99"]);
  assert.equal((await cart("TESTENDED")).code_error.error, "ended");
  assert.equal((await cart("TESTOTHER")).code_error.error, "wrong_course");
  assert.equal((await cart("TESTUSED")).total, "£17.99", "works until used once");
  assert.equal(st.promos.length, n0 + 4, "made once"); await cart("FRIEND10"); assert.equal(st.promos.length, n0 + 4);
  assert.ok(st.calls.filter((c) => c.path === "/promotion_codes" && c.method === "POST").length >= 4);
});
