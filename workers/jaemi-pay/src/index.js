// Jaemi Pay API: one payment and access system for every Jaemi course, on every Jaemi site.
//
// - Sign-in: the one Jaemi Member account (Firebase project jaemi-member). Every call except
//   /v1/catalog sends "Authorization: Bearer <Firebase ID token>".
// - Payment: Stripe Checkout. Products are ordinary Stripe products whose metadata
//   "jaemi_courses" says what they unlock: "b1", "b1,b2" (a bundle) or "*" (the whole site).
//   The price's lookup_key is the name pages use, e.g. course_b1, bundle_b1_b2, pass_all.
// - Promo codes: Stripe promotion codes. A code can cover one course, several, or the whole site,
//   be single-use, expire, or be 100% off (private codes for family and friends).
// - Access: entitlements are kept in KV (ent:<uid>). Paid lesson files are kept in the same KV
//   (c:<course>/<file>), never in the public GitHub repo, and served only to people who have access.
//
// Bindings: KV namespace JPAY. Secrets: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, ADMIN_KEY.
// Vars: FIREBASE_PROJECT (default jaemi-member), ALLOWED_ORIGINS (comma list), RETURN_HOSTS (comma list).

import { examinerTurn, examinerReport, spendGuard, aiConfig, setAiConfig, aiUsage } from "./examiner.js";

const VERSION = "2026-12-20";
const STRIPE = "https://api.stripe.com/v1";
const JWKS = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
const DEF_ORIGINS = "https://jaemispace.com,https://www.jaemispace.com,https://jaemi.uk,https://www.jaemi.uk";
const COURSE_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
const FILE_RE = /^[A-Za-z0-9][A-Za-z0-9._\/-]{0,199}$/;

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const cors = corsHeaders(req, env);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    try {
      const res = await route(req, env, url, ctx);
      for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
      return res;
    } catch (e) {
      const status = e.status || 500;
      if (status >= 500) console.error(e && e.stack || e);
      return json({ error: e.code || "server_error", message: status >= 500 ? "Something went wrong. Please try again." : e.message }, status, cors);
    }
  },
};

async function route(req, env, url, ctx) {
  const p = url.pathname.replace(/\/+$/, "") || "/";
  const m = req.method;
  if (p === "/" || p === "/v1") return json({ name: "Jaemi Pay API", version: VERSION, docs: "https://github.com/Jaemi-uk/jaemi-site/tree/main/workers/jaemi-pay",
    // Which settings exist (yes/no only, never values), so setup problems are easy to spot.
    setup: { stripe: !!env.STRIPE_SECRET_KEY, stripe_test_mode: String(env.STRIPE_SECRET_KEY || "").trim().startsWith("sk_test_"), webhook: !!env.STRIPE_WEBHOOK_SECRET, admin_key: !!String(env.ADMIN_KEY || "").trim(), admin_key_long_enough: String(env.ADMIN_KEY || "").trim().length >= 24, anthropic: !!env.ANTHROPIC_API_KEY, workers_ai: !!env.AI, storage: !!env.JPAY } });
  if (p === "/v1/catalog" && m === "GET") return json(await catalog(env, url.searchParams.get("fresh") === "1"));
  if (p === "/v1/webhook" && m === "POST") return webhook(req, env);
  if (p.startsWith("/v1/admin/")) { requireAdmin(req, env); return admin(req, env, url, p.slice(10), m); }

  const user = await requireUser(req, env);
  if (p === "/v1/me" && m === "GET") return json(await me(env, user));
  if (p === "/v1/checkout" && m === "POST") return json(await checkout(env, user, await body(req)));
  if (p === "/v1/confirm" && m === "POST") return json(await confirm(env, user, await body(req)));
  if (p === "/v1/purchases" && m === "GET") return json(await purchases(env, user));
  if (p === "/v1/refund" && m === "POST") return json(await selfRefund(env, user, await body(req)));
  if ((p === "/v1/examiner/turn" || p === "/v1/examiner/report") && m === "POST") {
    const kind = p.endsWith("report") ? "report" : "turn";
    const b = await body(req), course = COURSE_RE.test(b.course || "") ? b.course : "b1";
    const paid = hasCourse(await getEnt(env, user.uid), course);
    await spendGuard(env, user, kind, paid);
    return json(kind === "turn" ? await examinerTurn(env, user, b, paid) : await examinerReport(env, user, b, paid));
  }
  const c = p.match(/^\/v1\/content\/([^/]+)\/(.+)$/);
  if (c && m === "GET") return content(env, user, c[1], decodeURIComponent(c[2]));
  throw err(404, "not_found", "No such endpoint.");
}

/* ---------------- people and access ---------------- */

async function me(env, user) {
  const ent = await getEnt(env, user.uid);
  // Remember email -> uid so access can be granted by email, and apply grants made before sign-in.
  if (user.email) {
    const em = user.email.toLowerCase();
    await env.JPAY.put("email:" + em, user.uid);
    const pending = await env.JPAY.get("pending:" + em, "json");
    if (pending) {
      for (const [k, v] of Object.entries(pending.courses || {})) if (!ent.courses[k]) ent.courses[k] = v;
      ent.email = em; await putEnt(env, user.uid, ent); await env.JPAY.delete("pending:" + em);
    }
  }
  return { uid: user.uid, email: user.email || null, verified: !!user.verified, courses: Object.fromEntries(Object.keys(ent.courses).map((k) => [k, true])), all: !!ent.courses["*"] };
}

const hasCourse = (ent, course) => !!(ent.courses["*"] || ent.courses[course]);
async function getEnt(env, uid) { return (await env.JPAY.get("ent:" + uid, "json")) || { courses: {} }; }
async function putEnt(env, uid, ent) { await env.JPAY.put("ent:" + uid, JSON.stringify(ent)); }

async function grant(env, uid, courses, how) {
  const ent = await getEnt(env, uid);
  for (const c of courses) ent.courses[c] = { at: new Date().toISOString(), how };
  await putEnt(env, uid, ent);
  return ent;
}

async function content(env, user, course, file) {
  if (!COURSE_RE.test(course) || !FILE_RE.test(file) || file.includes("..")) throw err(400, "bad_path", "Bad file name.");
  const ent = await getEnt(env, user.uid);
  if (!hasCourse(ent, course)) return json({ error: "not_purchased", course, message: "This lesson is part of the paid course." }, 402);
  const v = await env.JPAY.getWithMetadata("c:" + course + "/" + file, "arrayBuffer");
  if (!v.value) throw err(404, "not_found", "No such lesson file.");
  return new Response(v.value, { headers: { "content-type": (v.metadata && v.metadata.type) || typeFor(file), "cache-control": "private, no-store" } });
}

/* ---------------- Stripe: catalogue, checkout, confirmation ---------------- */

async function catalog(env, fresh) {
  if (!fresh) { const c = await env.JPAY.get("cache:catalog", "json"); if (c) return c; }
  const r = await stripe(env, "GET", "/prices?active=true&limit=100&expand[]=data.product");
  const items = r.data
    .filter((p) => p.lookup_key && p.product && p.product.active && p.product.metadata && p.product.metadata.jaemi_courses)
    .map((p) => ({
      product: p.lookup_key,
      name: p.product.name,
      description: p.product.description || "",
      courses: splitCourses(p.product.metadata.jaemi_courses),
      amount: p.unit_amount, currency: p.currency,
      price: fmtMoney(p.unit_amount, p.currency),
    }));
  const out = { products: items, at: new Date().toISOString() };
  await env.JPAY.put("cache:catalog", JSON.stringify(out), { expirationTtl: 600 });
  return out;
}

async function priceFor(env, lookupKey) {
  if (!/^[a-z0-9_]{2,60}$/.test(lookupKey || "")) throw err(400, "bad_product", "Unknown product.");
  const r = await stripe(env, "GET", "/prices?active=true&expand[]=data.product&lookup_keys[]=" + encodeURIComponent(lookupKey));
  const p = r.data[0];
  if (!p || !p.product || !p.product.active || !p.product.metadata.jaemi_courses) throw err(404, "bad_product", "Unknown product.");
  return p;
}

async function checkout(env, user, b) {
  const price = await priceFor(env, b.product);
  const courses = splitCourses(price.product.metadata.jaemi_courses);
  const ent = await getEnt(env, user.uid);
  if (courses.every((c) => hasCourse(ent, c))) return { already: true, courses };
  const ret = safeReturn(env, b.return);
  const sep = ret.includes("?") ? "&" : "?";
  const f = {
    mode: "payment",
    "line_items[0][price]": price.id, "line_items[0][quantity]": "1",
    allow_promotion_codes: "true",
    client_reference_id: user.uid,
    "metadata[uid]": user.uid, "metadata[product]": b.product, "metadata[courses]": courses.join(","),
    success_url: ret + sep + "paid={CHECKOUT_SESSION_ID}",
    cancel_url: ret,
    locale: b.lang === "zh" ? "zh-HK" : "en-GB",
  };
  if (user.email) f.customer_email = user.email;
  // UK Consumer Contracts Regulations 2013 reg. 37: the buyer asks for access now and acknowledges the
  // statutory 14-day cancellation right ends once they start; our own 14-day money-back promise still applies.
  // Needs a Terms URL in Stripe Settings > Public details (TERMS_URL var switches it on).
  if (env.TERMS_URL) {
    f["consent_collection[terms_of_service]"] = "required";
    f["custom_text[terms_of_service_acceptance][message]"] = b.lang === "zh"
      ? `我同意[條款](${env.TERMS_URL})，想即刻開始上堂。我明白開始之後，法定 14 日取消權會結束；不過 Jaemi 嘅 ${refundDays(env)} 日退款保證仍然有效。`
      : `I agree to the [Terms](${env.TERMS_URL}) and want access straight away. I understand the legal 14-day cancellation right ends once I start, but Jaemi's ${refundDays(env)}-day money-back promise still applies.`;
  }
  const s = await stripe(env, "POST", "/checkout/sessions", f);
  return { url: s.url, id: s.id };
}

// Called by the page after Stripe sends the learner back, so access never waits for the webhook.
async function confirm(env, user, b) {
  const id = String(b.session || "");
  if (!/^cs_[A-Za-z0-9_]{10,200}$/.test(id)) throw err(400, "bad_session", "Bad session id.");
  const s = await stripe(env, "GET", "/checkout/sessions/" + id);
  if (s.client_reference_id !== user.uid) throw err(403, "not_yours", "This payment belongs to another account.");
  if (!paidStatus(s)) return { paid: false, status: s.payment_status };
  await applySession(env, s);
  return { paid: true, ...(await me(env, user)) };
}

const paidStatus = (s) => s.status === "complete" && (s.payment_status === "paid" || s.payment_status === "no_payment_required");

async function applySession(env, s) {
  if (await env.JPAY.get("sess:" + s.id)) return false;
  const uid = s.client_reference_id || (s.metadata && s.metadata.uid);
  const courses = splitCourses(s.metadata && s.metadata.courses);
  if (!uid || !courses.length) return false;
  await grant(env, uid, courses, "stripe:" + s.id);
  const sale = { id: s.id, uid, courses, product: s.metadata && s.metadata.product, amount: s.amount_total, currency: s.currency, email: (s.customer_details && s.customer_details.email) || s.customer_email || null, pi: s.payment_intent || null, at: new Date().toISOString() };
  await env.JPAY.put("sess:" + s.id, JSON.stringify(sale));
  if (sale.pi) await env.JPAY.put("pi:" + sale.pi, s.id);
  const list = (await env.JPAY.get("buys:" + uid, "json")) || []; list.push(s.id); await env.JPAY.put("buys:" + uid, JSON.stringify(list));
  return true;
}

async function webhook(req, env) {
  const raw = await req.text();
  const ok = await verifyStripeSig(raw, req.headers.get("stripe-signature") || "", String(env.STRIPE_WEBHOOK_SECRET || "").trim());
  if (!ok) return json({ error: "bad_signature" }, 400);
  const ev = JSON.parse(raw);
  if (ev.type === "checkout.session.completed" || ev.type === "checkout.session.async_payment_succeeded") {
    const s = ev.data.object;
    if (paidStatus(s)) await applySession(env, s);
  }
  // Refund made in the Stripe dashboard, or a chargeback: take the access away again.
  if ((ev.type === "charge.refunded" && ev.data.object.refunded) || ev.type === "charge.dispute.created") {
    const pi = ev.data.object.payment_intent;
    const sid = pi && (await env.JPAY.get("pi:" + pi));
    if (sid) await revokeSale(env, sid, ev.type === "charge.refunded" ? "refunded" : "disputed");
  }
  return json({ received: true });
}

export async function verifyStripeSig(raw, header, secret, now = Date.now()) {
  if (!secret || !header) return false;
  const parts = Object.fromEntries(header.split(",").map((x) => x.split("=")).filter((x) => x.length === 2));
  const t = Number(parts.t);
  if (!t || Math.abs(now / 1000 - t) > 300) return false;
  const sigs = header.split(",").filter((x) => x.startsWith("v1=")).map((x) => x.slice(3));
  const key = await crypto.subtle.importKey("raw", enc(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = hex(await crypto.subtle.sign("HMAC", key, enc(t + "." + raw)));
  return sigs.some((s) => timingSafeEq(s, mac));
}

/* ---------------- purchases and refunds ---------------- */

const refundDays = (env) => +(env.REFUND_DAYS || 14);

async function purchases(env, user) {
  const ids = (await env.JPAY.get("buys:" + user.uid, "json")) || [];
  const rows = (await Promise.all(ids.map((id) => env.JPAY.get("sess:" + id, "json")))).filter(Boolean);
  const days = refundDays(env), now = Date.now();
  return { refund_days: days, purchases: rows.map((r) => ({ id: r.id, product: r.product, courses: r.courses, amount: fmtMoney(r.amount, r.currency), at: r.at, status: r.status || "active", refundable: !r.status && now - Date.parse(r.at) < days * 864e5 })) };
}

// Learner's own refund within the money-back period: no questions asked, refund to the card, access removed.
async function selfRefund(env, user, b) {
  const id = String(b.purchase || "");
  const sale = /^cs_/.test(id) ? await env.JPAY.get("sess:" + id, "json") : null;
  if (!sale || sale.uid !== user.uid) throw err(404, "not_found", "No such purchase.");
  if (sale.status) throw err(409, "already_" + sale.status, "This purchase was already " + sale.status + ".");
  if (Date.now() - Date.parse(sale.at) > refundDays(env) * 864e5) throw err(403, "too_late", `Refunds are available for ${refundDays(env)} days after purchase. Please contact us.`);
  if (env.AUTO_REFUND === "false") { await env.JPAY.put("refreq:" + id, JSON.stringify({ uid: user.uid, reason: String(b.reason || "").slice(0, 500), at: new Date().toISOString() })); return { requested: true, message: "Thanks. We'll process your refund within 5 working days." }; }
  if (sale.pi && sale.amount > 0) await stripe(env, "POST", "/refunds", { payment_intent: sale.pi, reason: "requested_by_customer", "metadata[why]": String(b.reason || "").slice(0, 400) });
  await revokeSale(env, id, "refunded");
  return { refunded: true, amount: fmtMoney(sale.amount, sale.currency), message: "Refund sent. It usually reaches your card in 5–10 days." };
}

async function revokeSale(env, sid, status) {
  const sale = await env.JPAY.get("sess:" + sid, "json");
  if (!sale || sale.status) return;
  sale.status = status; sale.ended = new Date().toISOString();
  await env.JPAY.put("sess:" + sid, JSON.stringify(sale));
  const ent = await getEnt(env, sale.uid);
  for (const c of sale.courses) if (ent.courses[c] && ent.courses[c].how === "stripe:" + sid) delete ent.courses[c];
  await putEnt(env, sale.uid, ent);
}

/* ---------------- admin (Bearer ADMIN_KEY) ---------------- */

async function admin(req, env, url, p, m) {
  if (p === "products" && m === "POST") return json(await adminProduct(env, await body(req)), 201);
  if (p === "promos" && m === "POST") return json(await adminPromo(env, await body(req)), 201);
  if (p === "promos" && m === "GET") return json(await adminPromoList(env));
  const off = p.match(/^promos\/(promo_[A-Za-z0-9]+)$/);
  if (off && m === "DELETE") { await stripe(env, "POST", "/promotion_codes/" + off[1], { active: "false" }); return json({ ok: true, deactivated: off[1] }); }
  if (p === "grant" && m === "POST") return json(await adminGrant(env, await body(req), true));
  if (p === "revoke" && m === "POST") return json(await adminGrant(env, await body(req), false));
  if (p === "user" && m === "GET") return json(await adminUser(env, url.searchParams));
  if (p === "sales" && m === "GET") return json(await adminSales(env));
  if (p === "ai-config" && m === "GET") return json({ ...(await aiConfig(env)), usage: await aiUsage(env) });
  if (p === "ai-config" && m === "PUT") return json(await setAiConfig(env, await body(req)));
  if (p === "refund" && m === "POST") {
    const b = await body(req); const sale = await env.JPAY.get("sess:" + String(b.purchase || ""), "json");
    if (!sale) throw err(404, "not_found", "No such purchase (use the cs_... id from /admin/sales).");
    if (sale.status) throw err(409, "already_" + sale.status, "Already " + sale.status + ".");
    if (sale.pi && sale.amount > 0) await stripe(env, "POST", "/refunds", { payment_intent: sale.pi, reason: "requested_by_customer", ...(b.amount ? { amount: String(b.amount) } : {}) });
    if (!b.amount || b.amount >= sale.amount) await revokeSale(env, sale.id, "refunded");
    return json({ ok: true, refunded: b.amount ? fmtMoney(b.amount, sale.currency) : fmtMoney(sale.amount, sale.currency), access_removed: !b.amount || b.amount >= sale.amount });
  }
  const c = p.match(/^content\/([^/]+)\/(.+)$/);
  if (c) {
    const [course, file] = [c[1], decodeURIComponent(c[2])];
    if (!COURSE_RE.test(course) || !FILE_RE.test(file) || file.includes("..")) throw err(400, "bad_path", "Bad file name.");
    const k = "c:" + course + "/" + file;
    if (m === "PUT") { const buf = await req.arrayBuffer(); await env.JPAY.put(k, buf, { metadata: { type: req.headers.get("content-type") || typeFor(file), at: new Date().toISOString(), bytes: buf.byteLength } }); return json({ ok: true, stored: course + "/" + file, bytes: buf.byteLength }); }
    if (m === "DELETE") { await env.JPAY.delete(k); return json({ ok: true }); }
  }
  if (p === "content" && m === "GET") {
    const l = await env.JPAY.list({ prefix: "c:" + (url.searchParams.get("course") || "") });
    return json({ files: l.keys.map((k) => ({ path: k.name.slice(2), ...(k.metadata || {}) })) });
  }
  throw err(404, "not_found", "No such admin endpoint.");
}

// Create a sellable product in one call: {lookup_key, name, courses:["b1"] | ["*"], amount: 1999, currency: "gbp", description}
async function adminProduct(env, b) {
  if (!/^[a-z0-9_]{2,60}$/.test(b.lookup_key || "")) throw err(400, "bad_lookup_key", "lookup_key: lower case letters, digits and _ only.");
  const courses = splitCourses(Array.isArray(b.courses) ? b.courses.join(",") : b.courses);
  if (!courses.length) throw err(400, "bad_courses", "courses: e.g. [\"b1\"], [\"b1\",\"b2\"] or [\"*\"].");
  if (!Number.isInteger(b.amount) || b.amount < 0) throw err(400, "bad_amount", "amount in pence, e.g. 1999 for £19.99.");
  const prod = await stripe(env, "POST", "/products", { name: String(b.name || b.lookup_key), description: b.description ? String(b.description) : undefined, "metadata[jaemi_courses]": courses.join(",") });
  const price = await stripe(env, "POST", "/prices", { product: prod.id, unit_amount: String(b.amount), currency: (b.currency || "gbp").toLowerCase(), lookup_key: b.lookup_key, transfer_lookup_key: "true" });
  await env.JPAY.delete("cache:catalog");
  return { product: b.lookup_key, stripe_product: prod.id, stripe_price: price.id, courses, price: fmtMoney(price.unit_amount, price.currency) };
}

// Create a promo code. {code, percent_off | amount_off(pence), courses:["b1"] | ["b1","driving"] | ["*"],
//  max_redemptions, expires_at (ISO date), once_per_customer, first_time_only, minimum_amount, note}
// courses ["*"] (or none) = the whole site. Otherwise the code works only on products that unlock
// nothing outside those courses (so a B1 code works on the B1 course, not on the all-site pass).
async function adminPromo(env, b) {
  const code = String(b.code || "").toUpperCase();
  if (!/^[A-Z0-9_-]{3,40}$/.test(code)) throw err(400, "bad_code", "code: 3–40 letters, digits, - or _.");
  const pct = b.percent_off != null ? Number(b.percent_off) : null, amt = b.amount_off != null ? Number(b.amount_off) : null;
  if (!((pct > 0 && pct <= 100) || (Number.isInteger(amt) && amt > 0))) throw err(400, "bad_discount", "Give percent_off (1–100) or amount_off in pence.");
  const courses = splitCourses(Array.isArray(b.courses) ? b.courses.join(",") : (b.courses || "*"));
  const whole = !courses.length || courses.includes("*");
  const cf = { duration: "once", name: String(b.note || code).slice(0, 40), "metadata[jaemi_courses]": whole ? "*" : courses.join(",") };
  if (pct) cf.percent_off = String(pct); else { cf.amount_off = String(amt); cf.currency = (b.currency || "gbp").toLowerCase(); }
  if (!whole) {
    const r = await stripe(env, "GET", "/products?active=true&limit=100");
    const ids = r.data.filter((p) => p.metadata && p.metadata.jaemi_courses).filter((p) => { const pc = splitCourses(p.metadata.jaemi_courses); return !pc.includes("*") && pc.every((c) => courses.includes(c)); }).map((p) => p.id);
    if (!ids.length) throw err(400, "no_products", "No product sells only these courses yet. Create the product first.");
    ids.forEach((id, i) => (cf["applies_to[products][" + i + "]"] = id));
  }
  if (b.expires_at) { const t = Math.floor(Date.parse(b.expires_at) / 1000); if (!t) throw err(400, "bad_date", "expires_at must be a date like 2027-01-31."); cf.redeem_by = String(t); }
  const coupon = await stripe(env, "POST", "/coupons", cf);
  const pf = { coupon: coupon.id, code, "metadata[jaemi_courses]": cf["metadata[jaemi_courses]"] };
  if (b.max_redemptions) pf.max_redemptions = String(parseInt(b.max_redemptions, 10));
  if (cf.redeem_by) pf.expires_at = cf.redeem_by;
  if (b.first_time_only) pf["restrictions[first_time_transaction]"] = "true";
  if (b.minimum_amount) { pf["restrictions[minimum_amount]"] = String(b.minimum_amount); pf["restrictions[minimum_amount_currency]"] = "gbp"; }
  const promo = await stripe(env, "POST", "/promotion_codes", pf);
  return { id: promo.id, code: promo.code, covers: whole ? "whole site" : courses, discount: pct ? pct + "%" : fmtMoney(amt, cf.currency), max_redemptions: promo.max_redemptions, expires_at: promo.expires_at ? new Date(promo.expires_at * 1000).toISOString() : null };
}

async function adminPromoList(env) {
  const r = await stripe(env, "GET", "/promotion_codes?limit=100&expand[]=data.coupon");
  return { promos: r.data.map((p) => ({ id: p.id, code: p.code, active: p.active, covers: (p.metadata && p.metadata.jaemi_courses) || (p.coupon.metadata && p.coupon.metadata.jaemi_courses) || "*", discount: p.coupon.percent_off ? p.coupon.percent_off + "%" : fmtMoney(p.coupon.amount_off, p.coupon.currency), used: p.times_redeemed, max: p.max_redemptions, expires_at: p.expires_at ? new Date(p.expires_at * 1000).toISOString() : null })) };
}

// {email | uid, courses:["b1"] | ["*"], note}. Grant by email works before the person has signed up.
async function adminGrant(env, b, on) {
  const courses = splitCourses(Array.isArray(b.courses) ? b.courses.join(",") : b.courses);
  if (!courses.length) throw err(400, "bad_courses", "courses: e.g. [\"b1\"] or [\"*\"].");
  let uid = b.uid; const email = b.email ? String(b.email).toLowerCase().trim() : null;
  if (!uid && email) uid = await env.JPAY.get("email:" + email);
  if (!uid && email && on) {
    const pend = (await env.JPAY.get("pending:" + email, "json")) || { courses: {} };
    for (const c of courses) pend.courses[c] = { at: new Date().toISOString(), how: "admin:" + (b.note || "") };
    await env.JPAY.put("pending:" + email, JSON.stringify(pend));
    return { ok: true, pending: true, email, courses, message: "Saved. Access starts when this email signs in to Jaemi Member." };
  }
  if (!uid) throw err(404, "no_user", "No member with that email yet.");
  const ent = await getEnt(env, uid);
  for (const c of courses) { if (on) ent.courses[c] = { at: new Date().toISOString(), how: "admin:" + (b.note || "") }; else delete ent.courses[c]; }
  await putEnt(env, uid, ent);
  return { ok: true, uid, courses: Object.keys(ent.courses) };
}

async function adminUser(env, q) {
  let uid = q.get("uid"); const email = q.get("email") && q.get("email").toLowerCase();
  if (!uid && email) uid = await env.JPAY.get("email:" + email);
  const pending = email ? await env.JPAY.get("pending:" + email, "json") : null;
  if (!uid) return { found: false, pending };
  return { found: true, uid, ...(await getEnt(env, uid)), pending };
}

async function adminSales(env) {
  const l = await env.JPAY.list({ prefix: "sess:" });
  const rows = (await Promise.all(l.keys.map((k) => env.JPAY.get(k.name, "json")))).filter(Boolean);
  return { count: rows.length, sales: rows.sort((a, b) => (a.at < b.at ? 1 : -1)) };
}

/* ---------------- Firebase ID token check ---------------- */

async function requireUser(req, env) {
  const h = req.headers.get("authorization") || "";
  const tok = h.startsWith("Bearer ") ? h.slice(7).trim() : "";
  if (!tok) throw err(401, "sign_in", "Please sign in to Jaemi Member.");
  return verifyFirebaseToken(tok, env.FIREBASE_PROJECT || "jaemi-member", (u) => fetch(u, { cf: { cacheTtl: 3600 } }));
}

let jwksCache = { at: 0, keys: null };
export async function verifyFirebaseToken(tok, project, getter, now = Date.now()) {
  const parts = tok.split(".");
  if (parts.length !== 3) throw err(401, "bad_token", "Please sign in again.");
  let head, pay;
  try { head = JSON.parse(b64urlText(parts[0])); pay = JSON.parse(b64urlText(parts[1])); } catch { throw err(401, "bad_token", "Please sign in again."); }
  if (head.alg !== "RS256" || !head.kid) throw err(401, "bad_token", "Please sign in again.");
  const s = now / 1000;
  if (pay.aud !== project || pay.iss !== "https://securetoken.google.com/" + project || !pay.sub || pay.exp < s - 30 || pay.iat > s + 300)
    throw err(401, "bad_token", "Please sign in again.");
  if (!jwksCache.keys || now - jwksCache.at > 3600e3) { const r = await getter(JWKS); jwksCache = { at: now, keys: (await r.json()).keys }; }
  const jwk = jwksCache.keys.find((k) => k.kid === head.kid);
  if (!jwk) throw err(401, "bad_token", "Please sign in again.");
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64urlBytes(parts[2]), enc(parts[0] + "." + parts[1]));
  if (!ok) throw err(401, "bad_token", "Please sign in again.");
  const verified = !!pay.email_verified || (pay.firebase && pay.firebase.sign_in_provider === "google.com");
  return { uid: pay.sub, email: pay.email || null, verified };
}

/* ---------------- helpers ---------------- */

async function stripe(env, method, path, form) {
  if (!env.STRIPE_SECRET_KEY) throw err(503, "not_configured", "Payments are not switched on yet.");
  const init = { method, headers: { authorization: "Bearer " + String(env.STRIPE_SECRET_KEY).trim(), "stripe-version": "2024-06-20" } };
  if (form) {
    const f = new URLSearchParams(); for (const [k, v] of Object.entries(form)) if (v !== undefined && v !== null) f.append(k, String(v));
    init.body = f; init.headers["content-type"] = "application/x-www-form-urlencoded";
  }
  const r = await fetch(STRIPE + path, init);
  const j = await r.json();
  if (!r.ok) { const e = err(r.status >= 500 ? 502 : 400, "stripe_" + ((j.error && j.error.code) || "error"), (j.error && j.error.message) || "Payment provider error."); throw e; }
  return j;
}

function requireAdmin(req, env) {
  const h = req.headers.get("authorization") || "";
  const key = String(env.ADMIN_KEY || "").trim();
  if (!key) throw err(401, "admin_not_set", "ADMIN_KEY is not set on the Worker (Cloudflare > jaemi-pay > Settings > Variables and Secrets, Production).");
  if (key.length < 24) throw err(401, "admin_key_too_short", "ADMIN_KEY on the Worker is shorter than 24 characters. Make a longer one.");
  const given = h.replace(/^Bearer\s+/i, "").trim();
  if (!timingSafeEq(given, key)) throw err(401, "admin_only", "Wrong admin key (it doesn't match ADMIN_KEY on the Worker).");
}

function safeReturn(env, r) {
  const hosts = (env.RETURN_HOSTS || "jaemispace.com,www.jaemispace.com,jaemi.uk,www.jaemi.uk").split(",").map((x) => x.trim());
  try { const u = new URL(r); if (u.protocol === "https:" && hosts.includes(u.hostname)) { u.hash = ""; u.searchParams.delete("paid"); return u.href; } } catch {}
  return "https://jaemispace.com/education/";
}

function corsHeaders(req, env) {
  const o = req.headers.get("origin") || "";
  const allowed = (env.ALLOWED_ORIGINS || DEF_ORIGINS).split(",").map((x) => x.trim());
  const h = { "access-control-allow-methods": "GET,POST,PUT,DELETE,OPTIONS", "access-control-allow-headers": "authorization,content-type", "access-control-max-age": "86400", vary: "Origin" };
  if (allowed.includes(o)) h["access-control-allow-origin"] = o;
  return h;
}

export const splitCourses = (s) => [...new Set(String(s || "").split(",").map((x) => x.trim().toLowerCase()).filter((x) => x === "*" || COURSE_RE.test(x)))];
const fmtMoney = (n, cur) => (n == null ? null : new Intl.NumberFormat("en-GB", { style: "currency", currency: (cur || "gbp").toUpperCase() }).format(n / 100));
const typeFor = (f) => (/\.json$/i.test(f) ? "application/json" : /\.html?$/i.test(f) ? "text/html; charset=utf-8" : /\.js$/i.test(f) ? "text/javascript" : /\.mp3$/i.test(f) ? "audio/mpeg" : /\.(png|jpe?g|webp)$/i.test(f) ? "image/" + f.split(".").pop().toLowerCase().replace("jpg", "jpeg") : "application/octet-stream");
const json = (o, status = 200, headers = {}) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers } });
const err = (status, code, message) => Object.assign(new Error(message), { status, code });
async function body(req) { try { return await req.json(); } catch { throw err(400, "bad_json", "Send JSON."); } }
const enc = (s) => new TextEncoder().encode(s);
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
function timingSafeEq(a, b) { a = String(a); b = String(b); let d = a.length ^ b.length; for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0); return d === 0; }
function b64urlBytes(s) { s = s.replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); }
const b64urlText = (s) => new TextDecoder().decode(b64urlBytes(s));
