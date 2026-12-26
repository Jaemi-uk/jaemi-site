// Run: node --test test/   (no network: Stripe and Google's keys are faked here)
import test from "node:test";
import assert from "node:assert/strict";
import { verifyStripeSig, splitCourses } from "../src/index.js";
const PROJECT = "jaemi-member";

import { token, b64u, enc, st, lastAI, makeEnv, caller } from "./harness.mjs";
const env = makeEnv();
const call = caller(env);
const ADMIN = env.ADMIN_KEY;

test("admin creates products: single course, bundle, whole site", async () => {
  for (const [lk, courses, amount] of [["course_b1", ["b1"], 1999], ["course_driving", ["driving"], 1499], ["bundle_b1_b2", ["b1", "b2"], 2999], ["pass_all", ["*"], 4999]]) {
    const r = await call("POST", "/v1/admin/products", { auth: ADMIN, json: { lookup_key: lk, name: lk, courses, amount } });
    assert.equal(r.status, 201, JSON.stringify(r.body));
  }
  const c = await call("GET", "/v1/catalog");
  assert.equal(c.body.products.length, 4);
  assert.equal(c.body.products.find((p) => p.product === "course_b1").price, "£19.99");
});

test("admin endpoints need the admin key", async () => {
  assert.equal((await call("POST", "/v1/admin/products", { json: {} })).status, 401);
  assert.equal((await call("POST", "/v1/admin/products", { auth: "wrong", json: {} })).status, 401);
});

test("sign-in is required and bad tokens are refused", async () => {
  assert.equal((await call("GET", "/v1/me")).status, 401);
  assert.equal((await call("GET", "/v1/me", { auth: "a.b.c" })).status, 401);
  const wrongProject = await token("u9", "x@y.com", { aud: "other-project" });
  assert.equal((await call("GET", "/v1/me", { auth: wrongProject })).status, 401);
  const tampered = (await token("u9", "x@y.com")).replace(/\.[^.]+\./, "." + b64u(JSON.stringify({ aud: PROJECT, iss: "https://securetoken.google.com/" + PROJECT, sub: "admin", exp: 9e9, iat: 1 })) + ".");
  assert.equal((await call("GET", "/v1/me", { auth: tampered })).status, 401);
});

test("buy B1: checkout, paid content locked until paid, confirm unlocks", async () => {
  const t = await token("u1", "amy@example.com");
  await call("PUT", "/v1/admin/content/b1/lessons-paid.json", { auth: ADMIN, raw: '{"lessons":[3,4,5]}', headers: { "content-type": "application/json" } });
  assert.equal((await call("GET", "/v1/content/b1/lessons-paid.json", { auth: t })).status, 402);
  const co = await call("POST", "/v1/checkout", { auth: t, json: { product: "course_b1", return: "https://jaemispace.com/lab/b1-speak/#home" } });
  assert.equal(co.status, 200, JSON.stringify(co.body));
  const s = st.sessions[co.body.id];
  assert.equal(s.f.allow_promotion_codes, undefined, "codes only in our basket, never typed on Stripe's page");
  assert.equal(s.f.success_url, "https://jaemispace.com/lab/b1-speak/?paid={CHECKOUT_SESSION_ID}");
  assert.equal((await call("POST", "/v1/confirm", { auth: t, json: { session: s.id } })).body.paid, false);
  Object.assign(s, { status: "complete", payment_status: "paid" });
  const other = await token("u2", "bob@example.com");
  assert.equal((await call("POST", "/v1/confirm", { auth: other, json: { session: s.id } })).status, 403);
  const ok = await call("POST", "/v1/confirm", { auth: t, json: { session: s.id } });
  assert.equal(ok.body.paid, true); assert.equal(ok.body.courses.b1, true);
  const c = await call("GET", "/v1/content/b1/lessons-paid.json", { auth: t });
  assert.equal(c.status, 200); assert.deepEqual(c.body, { lessons: [3, 4, 5] });
  assert.equal((await call("GET", "/v1/content/driving/ep3.json", { auth: t })).status, 402);
  assert.equal((await call("POST", "/v1/checkout", { auth: t, json: { product: "course_b1", return: "https://jaemispace.com/x/" } })).body.already, true);
});

test("return URL cannot point to another website", async () => {
  const t = await token("u3", "c@example.com");
  const co = await call("POST", "/v1/checkout", { auth: t, json: { product: "course_driving", return: "https://evil.example/steal" } });
  assert.match(st.sessions[co.body.id].f.success_url, /^https:\/\/jaemispace\.com\/education\//);
});

test("webhook: signature checked, whole-site pass unlocks every course, replays ignored", async () => {
  const t = await token("u4", "dee@example.com");
  const co = await call("POST", "/v1/checkout", { auth: t, json: { product: "pass_all", return: "https://jaemispace.com/education/" } });
  const s = { ...st.sessions[co.body.id], status: "complete", payment_status: "no_payment_required", amount_total: 0, currency: "gbp" };
  const raw = JSON.stringify({ id: "evt_pass1", type: "checkout.session.completed", data: { object: s } });
  const ts = Math.floor(Date.now() / 1000);
  const key = await crypto.subtle.importKey("raw", enc("whsec_test"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = Buffer.from(await crypto.subtle.sign("HMAC", key, enc(ts + "." + raw))).toString("hex");
  assert.equal((await call("POST", "/v1/webhook", { raw, headers: { "stripe-signature": `t=${ts},v1=deadbeef` } })).status, 400);
  assert.equal((await call("POST", "/v1/webhook", { raw, headers: { "stripe-signature": `t=${ts},v1=${sig}` } })).status, 200);
  const me = await call("GET", "/v1/me", { auth: t });
  assert.equal(me.body.all, true);
  assert.equal((await call("GET", "/v1/content/b1/lessons-paid.json", { auth: t })).status, 200);
  assert.ok(await verifyStripeSig(raw, `t=${ts},v1=${sig}`, "whsec_test"));
  assert.equal(await verifyStripeSig(raw, `t=${ts - 1000},v1=${sig}`, "whsec_test"), false);
});

test("promo codes: one course, several courses, whole site", async () => {
  const one = await call("POST", "/v1/admin/promos", { auth: ADMIN, json: { code: "b1launch", percent_off: 20, courses: ["b1"], expires_at: "2027-01-31" } });
  assert.equal(one.status, 201, JSON.stringify(one.body)); assert.equal(one.body.code, "B1LAUNCH");
  const c1 = st.coupons.at(-1);
  const b1prod = st.products.find((p) => p.metadata.jaemi_courses === "b1").id;
  assert.equal(c1["metadata[jaemi_courses]"] || c1.metadata.jaemi_courses, "b1"); assert.equal(Object.keys(c1).filter((k) => k.startsWith("applies_to")).length, 0, "limited by our basket, not by Stripe product"); assert.ok(b1prod);

  const two = await call("POST", "/v1/admin/promos", { auth: ADMIN, json: { code: "LANG10", amount_off: 500, courses: ["b1", "b2"] } });
  assert.equal(two.status, 201);
  const c2 = st.coupons.at(-1);
  assert.equal(c2["metadata[jaemi_courses]"] || c2.metadata.jaemi_courses, "b1,b2");

  const all = await call("POST", "/v1/admin/promos", { auth: ADMIN, json: { code: "FAMILY-AMY", percent_off: 100, courses: ["*"], max_redemptions: 1 } });
  assert.equal(all.status, 201); assert.equal(all.body.covers, "everything"); assert.equal(all.body.max_redemptions, 1);
  assert.equal(Object.keys(st.coupons.at(-1)).filter((k) => k.startsWith("applies_to")).length, 0);

  assert.equal((await call("POST", "/v1/admin/promos", { auth: ADMIN, json: { code: "X", percent_off: 10 } })).status, 400);
  assert.equal((await call("POST", "/v1/admin/promos", { auth: ADMIN, json: { code: "NOPE", percent_off: 10, courses: ["chef"] } })).status, 400);
});

test("grant by email before sign-up, then revoke", async () => {
  const g = await call("POST", "/v1/admin/grant", { auth: ADMIN, json: { email: "Wife@Example.com", courses: ["*"], note: "family" } });
  assert.equal(g.body.pending, true);
  const t = await token("u5", "wife@example.com");
  assert.equal((await call("GET", "/v1/me", { auth: t })).body.all, true);
  await call("POST", "/v1/admin/revoke", { auth: ADMIN, json: { email: "wife@example.com", courses: ["*"] } });
  assert.equal((await call("GET", "/v1/me", { auth: t })).body.all, false);
});

test("content paths are checked and CORS only allows Jaemi sites", async () => {
  const t = await token("u4", "dee@example.com");
  assert.equal((await call("GET", "/v1/content/b1/..%2Fsecret", { auth: t })).status, 400);
  const r = await call("GET", "/v1/catalog", { headers: { origin: "https://evil.example" } });
  assert.equal(r.headers.get("access-control-allow-origin"), null);
  assert.equal((await call("GET", "/v1/catalog")).headers.get("access-control-allow-origin"), "https://jaemispace.com");
  assert.deepEqual(splitCourses(" B1, b2,*,bad course,b1"), ["b1", "b2", "*"]);
});

test("AI examiner: free learners use the free AI, paying learners Claude; the switch changes it; daily limits apply", async () => {
  const t = await token("u7", "eve@example.com");
  await call("PUT", "/v1/admin/ai-config", { auth: ADMIN, json: { free: { turn: "workers-ai:@cf/google/gemma-4-26b-a4b-it", report: "workers-ai:@cf/google/gemma-4-26b-a4b-it" } } });
  const r = await call("POST", "/v1/examiner/turn", { auth: t, json: { phase: 1, topic: "My job", points: ["A normal day"], said: "you are stupid", next: "Tell me about a normal day.", history: [{ r: "e", t: "Tell me about your job." }] } });
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.say, "Free AI here.");
  assert.equal(env.AI.calls.at(-1).model, "@cf/google/gemma-4-26b-a4b-it");
  assert.match(env.AI.calls.at(-1).input.messages[1].content, /Candidate just said: "you are stupid"/);
  const rep = await call("POST", "/v1/examiner/report", { auth: t, json: { topic: "My job", history: [{ r: "c", p: 1, t: "blah" }] } });
  assert.equal(rep.body.award, null, "one answer = incomplete: no award (decided in code)"); assert.equal(rep.body.complete, false);
  assert.equal((await call("POST", "/v1/examiner/report", { auth: t, json: {} })).status, 429, "free members get 1 AI report a day");
  // paying learner -> Claude
  const pt = await token("u4", "dee@example.com"); // has the all-site pass from an earlier test
  const pr = await call("POST", "/v1/examiner/turn", { auth: pt, json: { said: "you are stupid" } });
  assert.equal(pr.body.action, "warn");
  assert.equal(lastAI.at(-1).body.model, "claude-haiku-5-5"); assert.equal(lastAI.at(-1).headers["anthropic-version"], "2026-10-21");
  assert.equal(lastAI.at(-1).body.output_config.format.type, "json_schema");
  const prep = await call("POST", "/v1/examiner/report", { auth: pt, json: { lang: "pl", history: [1, 1, 2, 2].map((p, k) => ({ r: "c", p, t: "x" + k })) } });
  assert.equal(prep.body.award, "Pass"); assert.equal(prep.body.complete, true); assert.equal(lastAI.at(-1).body.model, "claude-sonnet-5-5");
  assert.match(lastAI.at(-1).body.messages[0].content, /Polish/);
  // the switch
  assert.equal((await call("PUT", "/v1/admin/ai-config", { auth: ADMIN, json: { free: { turn: "rm -rf" } } })).status, 400);
  const sw = await call("PUT", "/v1/admin/ai-config", { auth: ADMIN, json: { free: { turn: "anthropic:claude-haiku-5-5" } } });
  assert.equal(sw.body.free.turn, "anthropic:claude-haiku-5-5");
  // 26 Dec (Jaemi: free costs £0): even when the switch names Claude, a free learner never reaches it.
  const nAI = lastAI.length, sr = await call("POST", "/v1/examiner/turn", { auth: t, json: { said: "hi" } });
  assert.equal(sr.body.error, "free_ai_used_up"); assert.equal(lastAI.length, nAI, "no paid call for a free learner");
  await call("PUT", "/v1/admin/ai-config", { auth: ADMIN, json: { free: { turn: "off" } } });
  assert.equal((await call("POST", "/v1/examiner/turn", { auth: t, json: { said: "hi" } })).status, 503);
  assert.equal((await call("POST", "/v1/examiner/turn", { auth: t, json: { said: "hi" } })).status, 429, "free turn limit (3)");
  assert.equal((await call("POST", "/v1/examiner/turn", { json: { said: "hi" } })).status, 401);
  await call("PUT", "/v1/admin/ai-config", { auth: ADMIN, json: { free: { turn: "workers-ai:@cf/google/gemma-4-26b-a4b-it, anthropic:claude-haiku-5-5" } } });
});

test("AI chain (default): free learners get the free AI only (Gemma 4), never Claude, whatever the overflow cap", async () => {
  await env.JPAY.delete("cfg:ai");
  const t = await token("u21", "ivy@example.com");
  const before = lastAI.length, gem = env.AI.calls.length, used0 = (await call("GET", "/v1/admin/ai-config", { auth: ADMIN })).body.usage.overflow_calls;
  const r = await call("POST", "/v1/examiner/turn", { auth: t, json: { said: "hello" } });
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.say, "Free AI here."); assert.equal(env.AI.calls.at(-1).model, "@cf/google/gemma-4-26b-a4b-it");
  assert.equal(lastAI.length, before, "no paid call"); assert.equal((await call("GET", "/v1/admin/ai-config", { auth: ADMIN })).body.usage.overflow_calls, used0);
  assert.equal((await call("PUT", "/v1/admin/ai-config", { auth: ADMIN, json: { overflow_calls_per_month: -5 } })).status, 400);
  await call("PUT", "/v1/admin/ai-config", { auth: ADMIN, json: { overflow_calls_per_month: used0 + 1 } });
  const r2 = await call("POST", "/v1/examiner/turn", { auth: t, json: { said: "hello again" } });
  assert.equal(r2.status, 200); assert.equal(r2.body.say, "Free AI here."); assert.equal(lastAI.length, before, "never a paid call");
  // Gemma's free allowance used up too -> clear error, simple examiner takes over in the page
  const run = env.AI.run; env.AI.run = async () => { throw new Error("4006: you have used up your daily free allocation of 10,000 neurons"); };
  try { const r3 = await call("POST", "/v1/examiner/turn", { auth: t, json: { said: "and again" } }); assert.equal(r3.status, 429); assert.equal(r3.body.error, "free_ai_used_up"); }
  finally { env.AI.run = run; }
  // for the next 10 minutes Gemma is skipped without a call (Cloudflare said "used up")
  const n = env.AI.calls.length;
  const r3b = await call("POST", "/v1/examiner/turn", { auth: await token("u21b", "ivy2@example.com"), json: { said: "once more" } });
  assert.equal(r3b.body.error, "free_ai_used_up"); assert.equal(env.AI.calls.length, n, "no wasted call while marked used up");
  env._ledger.db.prepare("DELETE FROM counters WHERE k LIKE 'wai:out:%'").run();
  // no Anthropic key yet -> straight to Gemma, nothing counted
  assert.equal((await call("PUT", "/v1/admin/ai-config", { auth: ADMIN, json: { overflow_calls_per_month: 6000 } })).status, 409, "raising the cap needs a tick");
  assert.equal((await call("PUT", "/v1/admin/ai-config", { auth: ADMIN, json: { overflow_calls_per_month: 6000, confirm_raise_cap: true } })).status, 200);
  const key = env.ANTHROPIC_API_KEY; delete env.ANTHROPIC_API_KEY;
  try { const t2 = await token("u22", "jo@example.com"); const r4 = await call("POST", "/v1/examiner/turn", { auth: t2, json: { said: "hi" } }); assert.equal(r4.body.say, "Free AI here."); assert.equal(lastAI.length, before); }
  finally { env.ANTHROPIC_API_KEY = key; }
  assert.equal((await call("PUT", "/v1/admin/ai-config", { auth: ADMIN, json: { free: { turn: "a, b, c, d, e" } } })).status, 400);
  assert.ok(gem < env.AI.calls.length);
});

test("refunds: learner self-refund within the 5-day promise removes access; dashboard refund webhook too", async () => {
  const t = await token("u8", "fay@example.com");
  const co = await call("POST", "/v1/checkout", { auth: t, json: { product: "course_b1", return: "https://jaemispace.com/lab/b1-speak/" } });
  Object.assign(st.sessions[co.body.id], { status: "complete", payment_status: "paid" });
  await call("POST", "/v1/confirm", { auth: t, json: { session: co.body.id } });
  const list = await call("GET", "/v1/purchases", { auth: t });
  assert.equal(list.body.purchases[0].refundable, true);
  const r = await call("POST", "/v1/refund", { auth: t, json: { purchase: co.body.id, reason: "not for me" } });
  assert.equal(r.body.refunded, true, JSON.stringify(r.body)); assert.equal(st.refunds.at(-1).payment_intent, st.sessions[co.body.id].payment_intent);
  assert.equal((await call("GET", "/v1/me", { auth: t })).body.courses.b1, undefined);
  assert.equal((await call("POST", "/v1/refund", { auth: t, json: { purchase: co.body.id } })).status, 409);
  // someone else's purchase
  const other = await token("u9b", "gus@example.com");
  assert.equal((await call("POST", "/v1/refund", { auth: other, json: { purchase: co.body.id } })).status, 404);
  // refund done in the Stripe dashboard -> webhook removes access
  const t2 = await token("u10", "hal@example.com");
  const co2 = await call("POST", "/v1/checkout", { auth: t2, json: { product: "course_driving", return: "https://jaemispace.com/x/" } });
  Object.assign(st.sessions[co2.body.id], { status: "complete", payment_status: "paid" });
  await call("POST", "/v1/confirm", { auth: t2, json: { session: co2.body.id } });
  const pi2 = st.sessions[co2.body.id].payment_intent;
  st.refunds.push({ id: "re_dashboard1", payment_intent: pi2, amount: 1499, status: "succeeded", reason: "requested_by_customer", created: Math.floor(Date.now() / 1000) });
  const raw = JSON.stringify({ id: "evt_ref1", type: "charge.refunded", data: { object: { refunded: true, payment_intent: pi2 } } });
  const ts = Math.floor(Date.now() / 1000);
  const key = await crypto.subtle.importKey("raw", enc("whsec_test"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = Buffer.from(await crypto.subtle.sign("HMAC", key, enc(ts + "." + raw))).toString("hex");
  assert.equal((await call("POST", "/v1/webhook", { raw, headers: { "stripe-signature": `t=${ts},v1=${sig}` } })).status, 200);
  assert.equal((await call("GET", "/v1/me", { auth: t2 })).body.courses.driving, undefined);
});

test("checkout asks for UK digital-content consent when a Terms page is set", async () => {
  env.TERMS_URL = "https://jaemispace.com/terms/";
  const t = await token("u11", "ivy@example.com");
  const co = await call("POST", "/v1/checkout", { auth: t, json: { product: "course_b1", return: "https://jaemispace.com/x/", lang: "zh" } });
  const f = st.sessions[co.body.id].f;
  assert.equal(f["consent_collection[terms_of_service]"], "required");
  assert.match(f["custom_text[terms_of_service_acceptance][message]"], /14 日/);
  delete env.TERMS_URL;
});

test("webhook: sandbox events signed with the sandbox secret are accepted (test mode only); a live event with that secret is not", async () => {
  const e2 = makeEnv({ STRIPE_TEST_WEBHOOK_SECRET: "whsec_sandbox", STRIPE_TEST_SECRET_KEY: "sk_test_y" }), c2 = caller(e2);
  const signed = async (obj, secret) => { const raw = JSON.stringify(obj), ts = Math.floor(Date.now() / 1000);
    const key = await crypto.subtle.importKey("raw", enc(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    return { raw, headers: { "stripe-signature": `t=${ts},v1=${Buffer.from(await crypto.subtle.sign("HMAC", key, enc(ts + "." + raw))).toString("hex")}` } }; };
  const ev = { id: "evt_sb1", type: "charge.dispute.closed", livemode: false, data: { object: { id: "dp_x", status: "won" } } };
  assert.equal((await c2("POST", "/v1/webhook", await signed(ev, "whsec_sandbox"))).status, 200);
  assert.equal((await c2("POST", "/v1/webhook", await signed({ ...ev, id: "evt_sb2", livemode: true }, "whsec_sandbox"))).status, 400);
});
