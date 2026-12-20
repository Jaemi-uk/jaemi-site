// Run: node --test test/   (no network: Stripe and Google's keys are faked here)
import test from "node:test";
import assert from "node:assert/strict";
import worker, { verifyStripeSig, splitCourses } from "../src/index.js";

const PROJECT = "jaemi-member";
const enc = (s) => new TextEncoder().encode(s);
const b64u = (b) => Buffer.from(b).toString("base64url");

// --- fake Google signing key + Firebase tokens
const kp = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
const pubJwk = { ...(await crypto.subtle.exportKey("jwk", kp.publicKey)), kid: "k1", alg: "RS256", use: "sig" };
async function token(uid, email, extra = {}) {
  const now = Math.floor(Date.now() / 1000);
  const h = b64u(JSON.stringify({ alg: "RS256", kid: "k1", typ: "JWT" }));
  const p = b64u(JSON.stringify({ aud: PROJECT, iss: "https://securetoken.google.com/" + PROJECT, sub: uid, email, email_verified: true, iat: now, exp: now + 3600, ...extra }));
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", kp.privateKey, enc(h + "." + p));
  return h + "." + p + "." + b64u(sig);
}

// --- fake KV
function kv() {
  const m = new Map();
  return {
    m,
    async get(k, t) { const v = m.get(k); if (!v) return null; return t === "json" ? JSON.parse(v.value) : v.value; },
    async getWithMetadata(k) { const v = m.get(k); return v ? { value: v.value, metadata: v.metadata } : { value: null, metadata: null }; },
    async put(k, value, o = {}) { m.set(k, { value, metadata: o.metadata }); },
    async delete(k) { m.delete(k); },
    async list({ prefix }) { return { keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name, metadata: m.get(name).metadata })) }; },
  };
}

// --- fake Stripe
const st = { products: [], prices: [], sessions: {}, coupons: [], promos: [], n: 0 };
const id = (p) => p + "_" + (++st.n).toString().padStart(12, "0");
function stripeFetch(url, init = {}) {
  const u = new URL(url), path = u.pathname.replace("/v1", ""), f = init.body ? Object.fromEntries(new URLSearchParams(String(init.body))) : {};
  const ok = (j) => new Response(JSON.stringify(j), { status: 200 });
  const withProd = (p) => ({ ...p, product: st.products.find((x) => x.id === p.product) });
  if (path === "/products" && init.method === "POST") { const p = { id: id("prod"), name: f.name, active: true, metadata: { jaemi_courses: f["metadata[jaemi_courses]"] } }; st.products.push(p); return ok(p); }
  if (path === "/products") return ok({ data: st.products });
  if (path === "/prices" && init.method === "POST") { const p = { id: id("price"), product: f.product, unit_amount: +f.unit_amount, currency: f.currency, lookup_key: f.lookup_key, active: true }; st.prices.push(p); return ok(p); }
  if (path === "/prices") { const lk = u.searchParams.getAll("lookup_keys[]"); return ok({ data: st.prices.filter((p) => !lk.length || lk.includes(p.lookup_key)).map(withProd) }); }
  if (path === "/checkout/sessions" && init.method === "POST") { const s = { id: "cs_test_" + (++st.n) + "abcdefghijk", payment_intent: "pi_" + st.n, amount_total: 1999, currency: "gbp", url: "https://checkout.stripe.com/pay/x", client_reference_id: f.client_reference_id, metadata: { uid: f["metadata[uid]"], courses: f["metadata[courses]"] }, status: "open", payment_status: "unpaid", f }; st.sessions[s.id] = s; return ok(s); }
  if (path.startsWith("/checkout/sessions/")) return ok(st.sessions[path.split("/").pop()]);
  if (path === "/refunds") { st.refunds = (st.refunds || []).concat([f]); return ok({ id: id("re"), ...f }); }
  if (path === "/coupons") { const c = { id: id("co"), ...f }; st.coupons.push(c); return ok(c); }
  if (path === "/promotion_codes" && init.method === "POST") { const p = { id: "promo_" + (++st.n), code: f.code, coupon: f.coupon, max_redemptions: f.max_redemptions ? +f.max_redemptions : null, expires_at: f.expires_at ? +f.expires_at : null }; st.promos.push(p); return ok(p); }
  return new Response(JSON.stringify({ error: { message: "unhandled " + path } }), { status: 400 });
}
globalThis.fetch = async (url, init) => {
  if (String(url).startsWith("https://www.googleapis.com/")) return new Response(JSON.stringify({ keys: [pubJwk] }));
  if (String(url).startsWith("https://api.stripe.com/")) return stripeFetch(url, init);
  if (String(url) === "https://api.anthropic.com/v1/messages") {
    const b = JSON.parse(init.body); lastAI.push({ headers: init.headers, body: b });
    const isReport = !!b.output_config.format.schema.properties.topic;
    const out = isReport
      ? { topic: { grade: "D", why_zh: "x", flags: ["CS"] }, conversation: { grade: "C", why_zh: "y", flags: [] }, summary_zh: "s", corrections: [], fixes: [], model_answers: [] }
      : { say: "Please keep your language polite. This is an exam.", action: "warn", relevance: "rude", issue: "", asked_examiner: false };
    return new Response(JSON.stringify({ content: [{ type: "text", text: JSON.stringify(out) }], stop_reason: "end_turn" }));
  }
  throw new Error("unexpected fetch " + url);
};

const lastAI = [];
const env = { JPAY: kv(), STRIPE_SECRET_KEY: "sk_test_x", STRIPE_WEBHOOK_SECRET: "whsec_test", ADMIN_KEY: "admin-key-for-tests-0123456789", FIREBASE_PROJECT: PROJECT, AI: { calls: [], async run(model, input) { this.calls.push({ model, input }); const isReport = !!input.response_format.json_schema.properties.topic; return { response: isReport ? { topic: { grade: "C", why_zh: "a", flags: [] }, conversation: { grade: "C", why_zh: "b", flags: [] }, summary_zh: "s", corrections: [], fixes: [], model_answers: [] } : { say: "Free AI here.", action: "follow_up", relevance: "on_topic", issue: "", asked_examiner: false } }; } }, ANTHROPIC_API_KEY: "sk-ant-test", TURNS_PER_DAY_FREE: "3" };
const call = async (method, path, { auth, json, raw, headers = {} } = {}) => {
  const h = { origin: "https://jaemispace.com", ...headers };
  if (auth) h.authorization = "Bearer " + auth;
  if (json) h["content-type"] = "application/json";
  const r = await worker.fetch(new Request("https://api.jaemispace.com" + path, { method, headers: h, body: json ? JSON.stringify(json) : raw }), env, {});
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
  return { status: r.status, body: j, headers: r.headers };
};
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
  assert.equal(s.f.allow_promotion_codes, "true");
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
  const raw = JSON.stringify({ type: "checkout.session.completed", data: { object: s } });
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
  assert.deepEqual(Object.entries(c1).filter(([k]) => k.startsWith("applies_to")).map(([, v]) => v), [b1prod]);

  const two = await call("POST", "/v1/admin/promos", { auth: ADMIN, json: { code: "LANG10", amount_off: 500, courses: ["b1", "b2"] } });
  assert.equal(two.status, 201);
  const c2 = st.coupons.at(-1);
  assert.equal(Object.keys(c2).filter((k) => k.startsWith("applies_to")).length, 2, "B1 course + B1/B2 bundle, not the whole-site pass");

  const all = await call("POST", "/v1/admin/promos", { auth: ADMIN, json: { code: "FAMILY-AMY", percent_off: 100, courses: ["*"], max_redemptions: 1 } });
  assert.equal(all.status, 201); assert.equal(all.body.covers, "whole site"); assert.equal(all.body.max_redemptions, 1);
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
  assert.equal(rep.body.award, "Pass");
  assert.equal((await call("POST", "/v1/examiner/report", { auth: t, json: {} })).status, 429, "free members get 1 AI report a day");
  // paying learner -> Claude
  const pt = await token("u4", "dee@example.com"); // has the all-site pass from an earlier test
  const pr = await call("POST", "/v1/examiner/turn", { auth: pt, json: { said: "you are stupid" } });
  assert.equal(pr.body.action, "warn");
  assert.equal(lastAI.at(-1).body.model, "claude-haiku-5-5"); assert.equal(lastAI.at(-1).headers["anthropic-version"], "2026-10-21");
  assert.equal(lastAI.at(-1).body.output_config.format.type, "json_schema");
  const prep = await call("POST", "/v1/examiner/report", { auth: pt, json: { lang: "pl", history: [{ r: "c", p: 1, t: "x" }] } });
  assert.equal(prep.body.award, "Pass"); assert.equal(lastAI.at(-1).body.model, "claude-sonnet-5-5");
  assert.match(lastAI.at(-1).body.messages[0].content, /Polish/);
  // the switch
  assert.equal((await call("PUT", "/v1/admin/ai-config", { auth: ADMIN, json: { free: { turn: "rm -rf" } } })).status, 400);
  const sw = await call("PUT", "/v1/admin/ai-config", { auth: ADMIN, json: { free: { turn: "anthropic:claude-haiku-5-5" } } });
  assert.equal(sw.body.free.turn, "anthropic:claude-haiku-5-5");
  await call("POST", "/v1/examiner/turn", { auth: t, json: { said: "hi" } });
  assert.equal(lastAI.at(-1).body.model, "claude-haiku-5-5");
  await call("PUT", "/v1/admin/ai-config", { auth: ADMIN, json: { free: { turn: "off" } } });
  assert.equal((await call("POST", "/v1/examiner/turn", { auth: t, json: { said: "hi" } })).status, 503);
  assert.equal((await call("POST", "/v1/examiner/turn", { auth: t, json: { said: "hi" } })).status, 429, "free turn limit (3)");
  assert.equal((await call("POST", "/v1/examiner/turn", { json: { said: "hi" } })).status, 401);
  await call("PUT", "/v1/admin/ai-config", { auth: ADMIN, json: { free: { turn: "workers-ai:@cf/google/gemma-4-26b-a4b-it, anthropic:claude-haiku-5-5" } } });
});

test("AI chain (default): free learners get Claude Haiku up to the monthly cap, then Gemma 4 last; no key -> Gemma 4", async () => {
  await env.JPAY.delete("cfg:ai");
  const t = await token("u21", "ivy@example.com");
  const before = lastAI.length, gem = env.AI.calls.length, used0 = (await call("GET", "/v1/admin/ai-config", { auth: ADMIN })).body.usage.overflow_calls;
  const r = await call("POST", "/v1/examiner/turn", { auth: t, json: { said: "hello" } });
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(lastAI.length, before + 1); assert.equal(lastAI.at(-1).body.model, "claude-haiku-5-5");
  assert.equal((await call("GET", "/v1/admin/ai-config", { auth: ADMIN })).body.usage.overflow_calls, used0 + 1);
  assert.equal((await call("PUT", "/v1/admin/ai-config", { auth: ADMIN, json: { overflow_calls_per_month: -5 } })).status, 400);
  await call("PUT", "/v1/admin/ai-config", { auth: ADMIN, json: { overflow_calls_per_month: used0 + 1 } });
  const r2 = await call("POST", "/v1/examiner/turn", { auth: t, json: { said: "hello again" } });
  assert.equal(r2.status, 200); assert.equal(r2.body.say, "Free AI here."); assert.equal(env.AI.calls.at(-1).model, "@cf/google/gemma-4-26b-a4b-it");
  assert.equal(lastAI.length, before + 1, "cap reached: no more paid calls");
  // Gemma's free allowance used up too -> clear error, simple examiner takes over in the page
  const run = env.AI.run; env.AI.run = async () => { throw new Error("4006: you have used up your daily free allocation of 10,000 neurons"); };
  try { const r3 = await call("POST", "/v1/examiner/turn", { auth: t, json: { said: "and again" } }); assert.equal(r3.status, 429); assert.equal(r3.body.error, "free_ai_used_up"); }
  finally { env.AI.run = run; }
  // no Anthropic key yet -> straight to Gemma, nothing counted
  await call("PUT", "/v1/admin/ai-config", { auth: ADMIN, json: { overflow_calls_per_month: 6000 } });
  const key = env.ANTHROPIC_API_KEY; delete env.ANTHROPIC_API_KEY;
  try { const t2 = await token("u22", "jo@example.com"); const r4 = await call("POST", "/v1/examiner/turn", { auth: t2, json: { said: "hi" } }); assert.equal(r4.body.say, "Free AI here."); assert.equal(lastAI.length, before + 1); }
  finally { env.ANTHROPIC_API_KEY = key; }
  assert.equal((await call("PUT", "/v1/admin/ai-config", { auth: ADMIN, json: { free: { turn: "a, b, c, d, e" } } })).status, 400);
  assert.ok(gem < env.AI.calls.length);
});

test("refunds: learner self-refund within 14 days removes access; dashboard refund webhook too", async () => {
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
  const raw = JSON.stringify({ type: "charge.refunded", data: { object: { refunded: true, payment_intent: st.sessions[co2.body.id].payment_intent } } });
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
