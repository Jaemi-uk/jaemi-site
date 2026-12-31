// Shared test setup: fake Google sign-in keys, fake KV, fake Stripe, fake Claude and Workers AI, and the real
// ledger Durable Object running on Node's built-in SQLite. No network.
import { DatabaseSync } from "node:sqlite";
import worker, { Ledger } from "../src/index.js";

export const PROJECT = "jaemi-member";
export const enc = (s) => new TextEncoder().encode(s);
export const b64u = (b) => Buffer.from(b).toString("base64url");

const kp = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
const pubJwk = { ...(await crypto.subtle.exportKey("jwk", kp.publicKey)), kid: "k1", alg: "RS256", use: "sig" };
export async function token(uid, email, extra = {}) {
  const now = Math.floor(Date.now() / 1000);
  const h = b64u(JSON.stringify({ alg: "RS256", kid: "k1", typ: "JWT" }));
  const p = b64u(JSON.stringify({ aud: PROJECT, iss: "https://securetoken.google.com/" + PROJECT, sub: uid, email, email_verified: true, iat: now, exp: now + 3600, ...extra }));
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", kp.privateKey, enc(h + "." + p));
  return h + "." + p + "." + b64u(sig);
}

export function kv() {
  const m = new Map();
  return {
    m,
    async get(k, t) { const v = m.get(k); if (!v) return null; return t === "json" ? JSON.parse(v.value) : v.value; },
    async getWithMetadata(k) { const v = m.get(k); return v ? { value: v.value, metadata: v.metadata } : { value: null, metadata: null }; },
    async put(k, value, o = {}) { m.set(k, { value, metadata: o.metadata }); },
    async delete(k) { m.delete(k); },
    async list({ prefix }) { return { list_complete: true, keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name, metadata: m.get(name).metadata })) }; },
  };
}

// The real Ledger class on an in-memory SQLite database, with the same sql.exec / transactionSync API as Cloudflare.
export function fakeLedger(env) {
  const db = new DatabaseSync(":memory:");
  const cursor = (rows, w) => ({ toArray: () => rows, rowsWritten: w, [Symbol.iterator]: () => rows[Symbol.iterator]() });
  const sql = {
    exec(q, ...b) {
      if (!b.length && q.split(";").filter((x) => x.trim()).length > 1) { db.exec(q); return cursor([], 0); }
      for (const v of b) if (v === undefined) throw new Error("undefined SQL binding in: " + q.slice(0, 80));
      const st = db.prepare(q);
      if (/^\s*(SELECT|WITH|PRAGMA)/i.test(q)) return cursor(st.all(...b).map((r) => ({ ...r })), 0);
      return cursor([], Number(st.run(...b).changes));
    },
  };
  let depth = 0;
  const ctx = { storage: { sql, transactionSync(fn) { if (depth) return fn(); depth++; db.exec("BEGIN"); try { const r = fn(); db.exec("COMMIT"); return r; } catch (e) { db.exec("ROLLBACK"); throw e; } finally { depth--; } } } };
  const inst = new Ledger(ctx, env);
  return { db, inst, ns: { idFromName: () => "main", get: () => ({ fetch: (url, init) => inst.fetch(new Request(url, init)) }) } };
}

// ---- fake Stripe (enough of the API for every flow we use)
export const st = { chargedAt: {}, products: [], prices: [], sessions: {}, coupons: [], promos: [], refunds: [], subs: {}, n: 0, calls: [] };
const id = (p) => p + "_" + (++st.n).toString().padStart(12, "0");
export function stripeFetch(url, init = {}) {
  const u = new URL(url), path = u.pathname.replace("/v1", ""), f = init.body ? Object.fromEntries(new URLSearchParams(String(init.body))) : {};
  const method = init.method || "GET";
  st.calls.push({ method, path, f, idem: init.headers && init.headers["idempotency-key"] });
  const ok = (j) => new Response(JSON.stringify(j), { status: 200 });
  const fail = (code, message) => new Response(JSON.stringify({ error: { code, message } }), { status: 400 });
  const disc = (f, amt) => { const c = f["discounts[0][coupon]"] ? st.coupons.find((x) => x.id === f["discounts[0][coupon]"]) : f["discounts[0][promotion_code]"] ? st.coupons.find((x) => x.id === (st.promos.find((p) => p.id === f["discounts[0][promotion_code]"]) || {}).coupon) : null; return !c ? 0 : c.amount_off ? +c.amount_off : Math.round(amt * (+c.percent_off) / 100); };
  const withProd = (p) => ({ ...p, product: st.products.find((x) => x.id === p.product) });
  let m;
  if (path === "/products" && method === "POST") { const p = { id: id("prod"), name: f.name, active: true, metadata: { jaemi_courses: f["metadata[jaemi_courses]"], jaemi_site: f["metadata[jaemi_site]"] } }; st.products.push(p); return ok(p); }
  if (path === "/products") return ok({ data: st.products.filter((p) => p.active) });
  if ((m = path.match(/^\/products\/(prod_\w+)$/)) && method === "POST") { const p = st.products.find((x) => x.id === m[1]); if (f.active) p.active = f.active === "true"; if (f.name) p.name = f.name; return ok(p); }
  if (path === "/prices" && method === "POST") {
    if (f.transfer_lookup_key === "true") for (const o of st.prices) if (o.lookup_key === f.lookup_key) o.lookup_key = null;
    const p = { id: id("price"), product: f.product, unit_amount: +f.unit_amount, currency: f.currency, lookup_key: f.lookup_key, active: true, recurring: f["recurring[interval]"] ? { interval: f["recurring[interval]"], interval_count: 1 } : null };
    st.prices.push(p); return ok(p);
  }
  if ((m = path.match(/^\/prices\/(price_\w+)$/)) && method === "POST") { const p = st.prices.find((x) => x.id === m[1]); p.active = f.active !== "false"; return ok(p); }
  if (path === "/prices") { const lk = u.searchParams.getAll("lookup_keys[]"), act = u.searchParams.get("active"); return ok({ data: st.prices.filter((p) => (!lk.length || lk.includes(p.lookup_key)) && (act !== "true" || p.active)).map(withProd) }); }
  if (path === "/checkout/sessions" && method === "POST") {
    const price = f["line_items[0][price_data][currency]"] ? { active: true, currency: f["line_items[0][price_data][currency]"], unit_amount: +f["line_items[0][price_data][unit_amount]"] } : st.prices.find((p) => p.id === f["line_items[0][price]"]);
    if (!price || !price.active) return fail("resource_missing", "No such price or the price is archived.");
    const s = { id: "cs_test_" + (++st.n) + "abcdefghijk", object: "checkout.session", created: Math.floor(Date.now() / 1000), livemode: false, mode: f.mode, payment_intent: f.mode === "subscription" ? null : "pi_" + st.n,
      amount_subtotal: price.unit_amount, amount_total: price.unit_amount - disc(f, price.unit_amount), total_details: { amount_discount: disc(f, price.unit_amount), amount_tax: 0 }, currency: price.currency, customer: "cus_" + st.n, url: "https://checkout.stripe.com/pay/x",
      client_reference_id: f.client_reference_id, customer_email: f.customer_email, metadata: { uid: f["metadata[uid]"], courses: f["metadata[courses]"], product: f["metadata[product]"], site: f["metadata[site]"], ...(f["metadata[test]"] ? { test: f["metadata[test]"] } : {}), ...(f["metadata[consent]"] ? { consent: f["metadata[consent]"] } : {}), ...Object.fromEntries(["name", "code", "open_url", "lang", "refund", "terms_version", "seller"].filter((k) => f["metadata[" + k + "]"]).map((k) => [k, f["metadata[" + k + "]"]])) }, status: "open", payment_status: "unpaid", f };
    if (f.mode === "subscription") { const sid = "sub_" + st.n; s.subscription = sid; st.subs[sid] = { id: sid, status: "active", current_period_end: Math.floor(Date.now() / 1000) + 30 * 86400, cancel_at_period_end: false, metadata: { uid: f["subscription_data[metadata][uid]"], courses: f["subscription_data[metadata][courses]"], product: f["subscription_data[metadata][product]"], site: f["subscription_data[metadata][site]"] } }; }
    st.sessions[s.id] = s; return ok(s);
  }
  if (path === "/checkout/sessions") { const g = +u.searchParams.get("created[gte]"), l = +u.searchParams.get("created[lt]"); return ok({ has_more: false, data: Object.values(st.sessions).filter((s) => s.created >= g && s.created < l) }); }
  if ((m = path.match(/^\/checkout\/sessions\/(cs_\w+)\/expire$/)) && st.failExpire) { st.failExpire--; return new Response(JSON.stringify({ error: { message: "boom" } }), { status: 500 }); }
  if ((m = path.match(/^\/checkout\/sessions\/(cs_\w+)\/expire$/))) { const x = st.sessions[m[1]]; if (x.status === "open") x.status = "expired"; return ok(x); }
  if (path.startsWith("/checkout/sessions/")) return ok(st.sessions[path.split("/").pop()]);
  if ((m = path.match(/^\/payment_intents\/(\w+)(\?.*)?$/))) return ok({ id: m[1], latest_charge: { id: "ch_" + m[1], receipt_url: "https://pay.stripe.com/receipts/" + m[1], ...(st.chargedAt[m[1]] ? { created: st.chargedAt[m[1]] } : {}) } });
  if (path === "/refunds" && method === "POST") {
    const prev = st.refunds.find((r) => r.idem && r.idem === init.headers["idempotency-key"]); if (prev) return ok(prev);
    const s = Object.values(st.sessions).find((x) => x.payment_intent === f.payment_intent);
    const done = st.refunds.filter((r) => r.payment_intent === f.payment_intent).reduce((a, r) => a + r.amount, 0);
    const amount = f.amount ? +f.amount : s.amount_total - done;
    if (amount + done > s.amount_total) return fail("charge_already_refunded", "Refund exceeds charge.");
    const r = { id: id("re"), payment_intent: f.payment_intent, amount, status: "succeeded", reason: f.reason, created: Math.floor(Date.now() / 1000), idem: init.headers["idempotency-key"], f };
    st.refunds.push(r); return ok(r);
  }
  if (path === "/refunds") return ok({ data: st.refunds.filter((r) => r.payment_intent === u.searchParams.get("payment_intent")) });
  if ((m = path.match(/^\/subscriptions\/(sub_\w+)$/))) {
    const s = st.subs[m[1]];
    if (method === "POST" && f.cancel_at_period_end) s.cancel_at_period_end = true;
    if (method === "DELETE") s.status = "canceled";
    return ok(s);
  }
  if (path === "/balance") return ok({ object: "balance", livemode: false });
  if (path === "/billing_portal/sessions") return ok({ url: "https://billing.stripe.com/p/session/x", f });
  if (path === "/coupons" && method === "POST") { const c = { ...f, id: f.id || id("co"), amount_off: f.amount_off ? +f.amount_off : undefined, metadata: { jaemi_courses: f["metadata[jaemi_courses]"] } }; st.coupons.push(c); return ok(c); }
  if ((m = path.match(/^\/coupons\/([\w-]+)$/))) { const c = st.coupons.find((x) => x.id === m[1]); return c ? ok(c) : new Response(JSON.stringify({ error: { code: "resource_missing", message: "No such coupon" } }), { status: 404 }); }
  if (path === "/promotion_codes" && method === "POST") { const p = { id: "promo_" + (++st.n), code: f.code, coupon: f.coupon, active: true, metadata: { jaemi_courses: f["metadata[jaemi_courses]"], jaemi_sites: f["metadata[jaemi_sites]"], note: f["metadata[note]"] || "" }, times_redeemed: 0, max_redemptions: f.max_redemptions ? +f.max_redemptions : null, expires_at: f.expires_at ? +f.expires_at : null }; st.promos.push(p); return ok(p); }
  if (path === "/promotion_codes") { const code = u.searchParams.get("code"); const act = u.searchParams.get("active"); return ok({ data: st.promos.filter((p) => (!code || p.code === code) && (act !== "true" || p.active)).map((p) => ({ ...p, coupon: st.coupons.find((c) => c.id === p.coupon) })) }); }
  if ((m = path.match(/^\/promotion_codes\/(promo_\w+)$/)) && method === "GET") { const p = st.promos.find((x) => x.id === m[1]); return p ? ok({ ...p, coupon: st.coupons.find((c) => c.id === p.coupon) || p.coupon }) : fail("resource_missing", "No such promotion code"); }
  if ((m = path.match(/^\/promotion_codes\/(promo_\w+)$/))) { const p = st.promos.find((x) => x.id === m[1]); p.active = f.active !== "false"; return ok(p); }
  return fail("unhandled", "unhandled " + method + " " + path);
}

export const lastAI = [];
export const aiReplies = { turn: { say: "Please keep your language polite. This is an exam.", action: "warn", relevance: "rude", issue: "", asked_examiner: false },
  check: { verdict: "ok", missing: "", note: "" },
  help: { refuse: false, en: "I've lived in Manchester for three years.", zh: "我喺曼徹斯特住咗三年。", pattern: "I've lived in ___ for ___ years.", tip: "講完可以加一句原因。" },
  report: { topic: { grade: "D", why_zh: "內容答得唔夠完整。", flags: ["CS"] }, conversation: { grade: "C", why_zh: "對話部分可以講多啲。", flags: [] }, summary_zh: "整體唔錯，下次多啲講原因。", corrections: [], fixes: [], model_answers: [] } };
export const otherAI = [];
globalThis.fetch = async (url, init) => {
  url = String(url);
  if (url.startsWith("https://www.googleapis.com/")) return new Response(JSON.stringify({ keys: [pubJwk] }));
  if (url.startsWith("https://api.stripe.com/")) return stripeFetch(url, init);
  if (url === "https://api.anthropic.com/v1/messages") {
    const b = JSON.parse(init.body); lastAI.push({ headers: init.headers, body: b });
    if (globalThis.aiFailNext > 0) { globalThis.aiFailNext--; return new Response("{}", { status: 503 }); }
    const out = b.output_config.format.schema.properties.topic ? aiReplies.report : b.output_config.format.schema.properties.ok ? { ok: true } : b.output_config.format.schema.properties.verdict ? aiReplies.check : b.output_config.format.schema.properties.pattern ? aiReplies.help : aiReplies.turn;
    return new Response(JSON.stringify({ content: [{ type: "text", text: JSON.stringify(out) }], stop_reason: "end_turn", usage: { input_tokens: 1000, output_tokens: 100 } }));
  }
  if (/chat\/completions$/.test(url)) {
    const b = JSON.parse(init.body); otherAI.push({ url, headers: init.headers, body: b });
    if (otherAI.failNext) { otherAI.failNext--; return new Response("{}", { status: 503 }); }
    const isReport = JSON.stringify(b).includes("why_zh");
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(isReport ? aiReplies.report : { ...aiReplies.turn, say: "OpenAI-style says hi." }) } }], usage: { prompt_tokens: 500, completion_tokens: 50 } }));
  }
  if (url.startsWith("https://challenges.cloudflare.com/turnstile/v0/siteverify")) {
    const tok = init.body.get("response"); (globalThis.turnstile = globalThis.turnstile || []).push({ secret: init.body.get("secret"), tok, ip: init.body.get("remoteip") });
    return new Response(JSON.stringify(tok === "ok-token" ? { success: true, hostname: "jaemispace.com" } : { success: false, "error-codes": ["invalid-input-response"] }));
  }
  if (url.startsWith("https://api.hubapi.com/") && globalThis.hsFake) return globalThis.hsFake(url, init || {});
  if (url.startsWith("https://hooks.example/")) { (globalThis.hooks = globalThis.hooks || []).push(JSON.parse(init.body)); return new Response("ok"); }
  throw new Error("unexpected fetch " + url);
};

export function makeEnv(extra = {}) {
  const env = { JPAY: kv(), STRIPE_SECRET_KEY: "sk_test_x", STRIPE_WEBHOOK_SECRET: "whsec_test", ADMIN_KEY: "admin-key-for-tests-0123456789", FIREBASE_PROJECT: PROJECT, ANTHROPIC_API_KEY: "sk-ant-test", TURNS_PER_DAY_FREE: "3", FREE_AI_MOCKS_PER_DAY: "100000", TERMS_URL: "https://jaemispace.com/education/course-terms/",
    AI: { calls: [], async run(model, input) { this.calls.push({ model, input }); const js = (input.response_format || {}).json_schema, sys = String(((input.messages || [])[0] || {}).content || ""), pr = js ? (js.schema || js).properties : Object.fromEntries(["topic", "pattern", "verdict", "ok", "say"].filter((k) => new RegExp('"' + k + '"|\\b' + k + '\\b').test(sys.slice(sys.lastIndexOf("\n\n")))).map((k) => [k, 1])), isReport = !!pr.topic; if (pr.pattern) return { response: aiReplies.help }; if (pr.verdict) return { response: aiReplies.check }; if (pr.ok && !pr.say) return { response: { ok: true } }; return { response: isReport ? { topic: { grade: "C", why_zh: "內容一般。", flags: [] }, conversation: { grade: "C", why_zh: "對話一般。", flags: [] }, summary_zh: "整體一般，要多練習。", corrections: [], fixes: [], model_answers: [] } : { say: "Free AI here.", action: "follow_up", relevance: "on_topic", issue: "", asked_examiner: false } }; } },
    ...extra };
  const L = fakeLedger(env); env.LEDGER = L.ns; env._ledger = L;
  // Older tests call the examiner directly: relax the abuse guard here; test "abuse guard" turns it back on.
  L.db.prepare("INSERT INTO settings (k, v, updated, by) VALUES ('guard', ?, '', 'test')").run(JSON.stringify(RELAXED_GUARD));
  return env;
}

export const RELAXED_GUARD = { require_mock_pass: false, ip_mocks_per_day: 1e6, mocks: { free: { month: 1e6, day: 1e6 }, paid: { month: 1e6, day: 1e6 } } };

export function caller(env) {
  return async (method, path, { auth, json, raw, headers = {} } = {}) => {
    const h = { origin: "https://jaemispace.com", "cf-connecting-ip": "203.0.113.9", "user-agent": "Mozilla/5.0 (test)", ...headers };
    if (auth) h.authorization = "Bearer " + auth;
    if (json) h["content-type"] = "application/json";
    const r = await worker.fetch(new Request("https://api.jaemispace.com" + path, { method, headers: h, body: json ? JSON.stringify(json) : raw }), env, {});
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, body: j, headers: r.headers };
  };
}

let evn = 0;
export async function webhookCall(call, type, object, opts = {}) {
  const raw = JSON.stringify({ id: opts.id || "evt_" + (++evn) + "_" + Date.now(), type, ...(opts.created ? { created: opts.created } : {}), data: { object } });
  const ts = Math.floor(Date.now() / 1000);
  const key = await crypto.subtle.importKey("raw", enc("whsec_test"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = Buffer.from(await crypto.subtle.sign("HMAC", key, enc(ts + "." + raw))).toString("hex");
  return call("POST", "/v1/webhook", { raw, headers: { "stripe-signature": `t=${ts},v1=${opts.badSig ? "deadbeef" : sig}` } });
}

export { worker };
