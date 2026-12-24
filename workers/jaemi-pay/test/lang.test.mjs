// One language through the whole purchase (Jaemi 24 Dec 2026): a buyer who starts in Chinese sees Chinese on
// every screen we control, Stripe's page included (its locale, the course name, the line by the Pay button), on the
// return and in the thank-you email. English stays English. A language we don't support yet uses English throughout.
// Run: node --test test/
import test from "node:test";
import assert from "node:assert/strict";
import { token, st, makeEnv, caller } from "./harness.mjs";
import { sha256hex } from "../src/sha256.js";

const RET = "https://jaemispace.com/lab/b1-speak/";
const BASE = { UAT_OFFERS: JSON.stringify({ b1: { product: "course_b1", name: "UK B1 English speaking test", name_zh: "英國 B1 英語口試", amount: 1999, start: "#l3" } }),
  SALE: JSON.stringify({ b1: { amount_off: 500, until: "2099-01-05", code: "XMAS25", label: "Christmas launch offer", label_zh: "聖誕開張優惠" } }),
  PREVIEW_EMAIL_SHA256: sha256hex("jaemi-preview|owner@example.com"), STRIPE_SECRET_KEY: "sk_live_x", STRIPE_TEST_SECRET_KEY: "sk_test_y",
  REFUND_DAYS: "14", REFUND_MAX_LESSONS: "any", REFUND_MAX_MOCKS: "any", TERMS_URL: "https://jaemispace.com/education/course-terms/",
  TERMS_URL_ZH: "https://jaemispace.com/education/zh/course-terms/", SELLER_COMPANY: "Jaemi Space Ltd", TRADER_ADDRESS: "5 High Street, Bristol BS9 3BY",
  RESEND_API_KEY: "re_x", MAIL_FROM: "Jaemi Space <hello@jaemispace.com>" };
// Words a Chinese buyer may see in English: names, codes, brands, units.
const ALLOWED = /\b(UK|B1|AI|Jamcat|XMAS25|FRIEND10|Jaemi|Space|Ltd|Stripe|Google|Email|email|TEST|GBP|https?|jaemispace|com|education|zh|course|terms|lab|speak|High|Street|Bristol|BS9|3BY|l3)\b/g;
const english = (s) => (String(s || "").replace(/https?:\/\/\S+/g, "").replace(/(訂單編號|Order)[:：]? *\w+/g, "").replace(/[\w.+-]+@[\w.-]+/g, "").replace(ALLOWED, "").match(/[A-Za-z]{3,}/g) || []);

async function buy(lang, email, code) {
  const sent = [], prev = globalThis.fetch;
  globalThis.fetch = async (url, init) => { if (String(url).startsWith("https://api.resend.com/")) { sent.push(JSON.parse(init.body)); return new Response(JSON.stringify({ id: "em" }), { status: 200 }); } return prev(url, init); };
  try {
    const env = makeEnv(BASE), call = caller(env), t = await token("u" + email.length + lang, email);
    if (code) { st.coupons.push({ id: "co_only" + st.n, percent_off: 10, valid: true, "applies_to[products][0]": "prod_saved", metadata: { jaemi_courses: "b1" } }); st.promos.push({ id: "promo_only" + st.n, code: code.code, coupon: st.coupons.at(-1), active: true, metadata: { jaemi_courses: "b1" } }); }
    const r = await call("POST", "/v1/enrol", { auth: t, json: { course: "b1", return: RET, consent: "c4-2026-12", lang, ...(code ? { code: code.code } : {}) } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const s = st.sessions[r.body.session]; s.customer_details = { email };
    Object.assign(s, { status: "complete", payment_status: "paid" });
    const c = await call("POST", "/v1/confirm", { auth: t, json: { session: s.id } });
    const p = await call("GET", "/v1/purchases" + (lang === "zh" ? "?lang=zh" : ""), { auth: t });
    return { f: st.calls.filter((x) => x.path === "/checkout/sessions").pop().f || s.f, s, c: c.body, mail: sent[0], p: p.body };
  } finally { globalThis.fetch = prev; }
}
const stripeText = (f) => [f["custom_text[submit][message]"], f["line_items[0][price_data][product_data][name]"]].join(" ");

test("Chinese buyer: Stripe page in Chinese (locale, course name, line by Pay), email in Chinese, no English words", async () => {
  const { f, s, mail } = await buy("zh", "owner@example.com");
  assert.equal(f.locale, "zh-HK");
  assert.equal(f["line_items[0][price_data][product_data][name]"], "英國 B1 英語口試");
  assert.equal(f["line_items[0][price]"], undefined, "named line, not the English-named saved product");
  assert.equal(f["line_items[0][price_data][unit_amount]"], "1999"); assert.equal(f["line_items[0][price_data][currency]"], "gbp");
  assert.equal(f["line_items[0][price_data][product_data][metadata][jaemi_courses]"], "b1");
  assert.ok(f["discounts[0][promotion_code]"] || f["discounts[0][coupon]"], "offer still applied"); assert.equal(s.amount_total, 1499);
  assert.deepEqual(english(stripeText(f)), [], stripeText(f));
  assert.equal(f["metadata[lang]"], "zh");
  assert.ok(mail, "thank-you email sent");
  assert.deepEqual(english(mail.subject), [], mail.subject);
  assert.deepEqual(english(mail.text), [], mail.text);
});

test("English buyer: everything English, saved product kept", async () => {
  const { f, mail } = await buy("en", "owner@example.com");
  assert.equal(f.locale, "en-GB"); assert.ok(f["line_items[0][price]"]); assert.equal(f["line_items[0][price_data][currency]"], undefined);
  assert.doesNotMatch(f["custom_text[submit][message]"] + mail.subject + mail.text, /[\u4e00-\u9fff]/);
});

test("a language we don't support yet (Romanian): English all the way, never a mix", async () => {
  const { f, mail } = await buy("ro", "owner@example.com");
  assert.equal(f.locale, "en-GB"); assert.equal(f["metadata[lang]"], "en");
  assert.doesNotMatch(f["custom_text[submit][message]"] + mail.subject + mail.text, /[\u4e00-\u9fff]/);
});

test("a code limited to certain products keeps the saved product (so the code still works), Chinese elsewhere", async () => {
  const { f } = await buy("zh", "owner@example.com", { code: "ONLYB1" });
  assert.equal(f.locale, "zh-HK"); assert.ok(f["line_items[0][price]"], "saved price kept for a product-limited code");
  assert.ok(f["discounts[0][promotion_code]"]); assert.deepEqual(english(f["custom_text[submit][message]"]), []);
});

test("a code made in admin for B1 keeps the Chinese name on Stripe; a code for another site is refused in the basket", async () => {
  const env = makeEnv(BASE), call = caller(env), t = await token("adm_zh", "owner@example.com");
  const live = (m, p, json) => call(m, p, { auth: env.ADMIN_KEY, json });
  const mk = await live("POST", "/v1/admin/promos", { code: "FAMB1", percent_off: 50, courses: ["b1"] }); assert.equal(mk.status, 201, JSON.stringify(mk.body));
  st.coupons.push({ id: "co_robot", percent_off: 50, valid: true, metadata: { jaemi_courses: "*", jaemi_sites: "robots" } });
  st.promos.push({ id: "promo_robot1", code: "ROBOTONLY", coupon: st.coupons.at(-1), active: true, metadata: { jaemi_courses: "*", jaemi_sites: "robots" } });
  const r = await call("POST", "/v1/enrol", { auth: t, json: { course: "b1", return: RET, consent: "c4-2026-12", lang: "zh", code: "FAMB1" } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const f = st.calls.filter((x) => x.path === "/checkout/sessions").pop().f;
  assert.equal(f["line_items[0][price_data][product_data][name]"], "英國 B1 英語口試"); assert.ok(f["discounts[0][promotion_code]"]); assert.equal(f.allow_promotion_codes, undefined);
  const bad = await call("POST", "/v1/enrol", { auth: await token("adm_zh2", "owner@example.com"), json: { course: "b1", return: RET, consent: "c4-2026-12", lang: "zh", code: "ROBOTONLY" } });
  assert.notEqual(bad.status, 200); assert.match(JSON.stringify(bad.body), /其他課程|different course/);
});
