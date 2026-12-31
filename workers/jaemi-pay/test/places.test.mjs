// Free places (Jaemi 26 Dec 2026, "way 2"): the whole course free, for good, for the first 20 learners. No price, no
// code, no Stripe. One place per account and per email; testers don't use up a place; never more than 20.
import test from "node:test";
import assert from "node:assert/strict";
import { token, makeEnv, caller, st } from "./harness.mjs";
import { sha256hex } from "../src/sha256.js";

const TOK = "tok_" + "p".repeat(30);
const mk = (extra = {}) => { const env = makeEnv({ UAT_OFFERS: JSON.stringify({ b1: { product: "course_b1", amount: 1999 } }), STRIPE_TEST_SECRET_KEY: "sk_test_y", UAT_INVITE_SHA256: sha256hex("jaemi-tester|" + TOK), UAT_INVITE_UNTIL: "2099-01-01", ...extra }); return { env, call: caller(env) }; };

test("free places: offer shows places, one press gives the course for good, no Stripe; exactly N, then 'places_full'", async () => {
  const { env, call } = mk(), A = (m, p, json) => call(m, p, { auth: env.ADMIN_KEY, json });
  assert.equal((await A("PUT", "/v1/admin/offers", { offers: { b1: { mode: "free_places", places: 0 } } })).status, 400);
  assert.equal((await A("PUT", "/v1/admin/offers", { offers: { b1: { mode: "free_places", places: 3, name: "UK B1 English speaking test" } } })).status, 200);
  const o = (await call("GET", "/v1/offer/b1")).body;
  assert.equal(o.mode, "free_places"); assert.equal(o.places_total, 3); assert.equal(o.places_left, 3); assert.equal(o.price, null); assert.equal(o.cart, undefined); assert.equal(o.name_zh, "英國 B1 英語口試");
  const before = st.calls.length;
  const t1 = await token("fp1", "a@example.com");
  const r1 = await call("POST", "/v1/enrol", { auth: t1, json: { course: "b1", lang: "zh" } });
  assert.equal(r1.status, 200, JSON.stringify(r1.body)); assert.equal(r1.body.entitled, true); assert.equal(r1.body.mode, "free_places"); assert.equal(r1.body.places_left, 2);
  const me = (await call("GET", "/v1/me", { auth: t1 })).body; assert.ok(me.courses.b1, "course in the account"); assert.ok(!(me.courses.b1 && me.courses.b1.expires), "no end date");
  assert.equal((await call("GET", "/v1/content/b1/x.json", { auth: t1 })).status !== 402, true, "paid lessons open");
  // again: same place, not a second one; same email on another account: no second place
  assert.equal((await call("POST", "/v1/enrol", { auth: t1, json: { course: "b1" } })).body.already, true);
  assert.equal((await call("POST", "/v1/enrol", { auth: await token("fp1b", "A@example.com"), json: { course: "b1" } })).body.already, true);
  // a tester gets in without taking a place
  const tt = await token("fptest", "tester@example.com");
  const rt = await call("POST", "/v1/enrol", { auth: tt, json: { course: "b1" }, headers: { "x-jaemi-tester": TOK } });
  assert.equal(rt.status, 200, JSON.stringify(rt.body)); assert.equal(rt.body.places_left, 2);
  // fill the rest at the same time: never more than 3
  const langs = { 2: "en", 3: "zh", 4: "en", 5: "zh" };
  const rs = await Promise.all([2, 3, 4, 5].map(async (i) => ({ lang: langs[i], ...(await call("POST", "/v1/enrol", { auth: await token("fp" + i, "p" + i + "@example.com"), json: { course: "b1", lang: langs[i] } })) })));
  assert.equal(rs.filter((r) => r.status === 200).length, 2); const full = rs.filter((r) => r.status === 409);
  assert.equal(full.length, 2); assert.equal(full[0].body.error, "places_full");
  for (const r of full) assert.match(r.body.message, r.lang === "zh" ? /免費名額已經全部送出/ : /All the free places have gone/, "the learner's own language");
  assert.equal((await call("GET", "/v1/offer/b1")).body.places_left, 0);
  assert.equal(st.calls.slice(before).filter((c) => /checkout|prices|products|coupons|promotion/.test(c.path)).length, 0, "free places never touch Stripe");
  assert.equal((await A("GET", "/v1/admin/offers")).body.places.b1, 3);
  assert.equal((await A("GET", "/v1/admin/audit?type=enrol.free_place")).body.events.length, 3);
  // unverified email can't take a place
  const nv = await call("POST", "/v1/enrol", { auth: await token("fpnv", "nv@example.com", { email_verified: false }), json: { course: "b1" } });
  assert.equal(nv.body.error, "verify_email");
  // clearing test access removes the tester's row only; the 3 real places stay
  await A("POST", "/v1/admin/uat/clear", {});
  assert.ok(!(await call("GET", "/v1/me", { auth: tt })).body.courses.b1, "tester row removed");
  assert.ok((await call("GET", "/v1/me", { auth: t1 })).body.courses.b1, "real place kept");
});

test("on the test page first: UAT_PLACES shows the free places to testers only while B1 is closed; testers never use a place", async () => {
  const { env, call } = mk({ UAT_PLACES: "b1" });
  const anon = await call("GET", "/v1/offer/b1"); assert.notEqual(anon.body.mode, "free_places");
  const H = { "x-jaemi-tester": TOK };
  const o = (await call("GET", "/v1/offer/b1", { headers: H })).body; assert.equal(o.mode, "free_places"); assert.equal(o.places_left, 20);
  const t = await token("newtester", "new@example.com");
  const r = await call("POST", "/v1/enrol", { auth: t, json: { course: "b1", lang: "zh" }, headers: H });
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.entitled, true); assert.equal(r.body.places_left, 20);
  assert.ok((await call("GET", "/v1/me", { auth: t, headers: H })).body.courses.b1);
  const out = await call("POST", "/v1/enrol", { auth: await token("outsider", "out@example.com"), json: { course: "b1" } }); assert.notEqual(out.status, 200);
});

test("email me when it goes on sale: signed-in member's own press, one per course, can cancel; owner sees the list", async () => {
  const { env, call } = mk(), A = (m, p, json) => call(m, p, { auth: env.ADMIN_KEY, json });
  assert.equal((await call("POST", "/v1/notify", { json: { course: "b1" } })).status, 401, "signed-in only");
  const t = await token("n1", "N1@example.com");
  assert.equal((await call("GET", "/v1/notify?course=b1", { auth: t })).body.on, false);
  const r = await call("POST", "/v1/notify", { auth: t, json: { course: "b1", lang: "zh", email: "someone-else@example.com" } });
  assert.equal(r.status, 200); assert.equal(r.body.on, true);
  await call("POST", "/v1/notify", { auth: t, json: { course: "b1", lang: "zh" } }); // twice: still one
  assert.equal((await call("GET", "/v1/notify?course=b1", { auth: t })).body.on, true);
  const l = (await A("GET", "/v1/admin/notify?course=b1")).body;
  assert.equal(l.count, 1); assert.equal(l.people[0].email, "n1@example.com", "the account's own email, never one typed in"); assert.equal(l.people[0].lang, "zh");
  assert.equal((await call("POST", "/v1/notify", { auth: await token("n2", "n2@example.com", { email_verified: false }), json: { course: "b1" } })).body.error, "verify_email");
  assert.equal((await call("DELETE", "/v1/notify?course=b1", { auth: t })).body.on, false);
  assert.equal((await A("GET", "/v1/admin/notify?course=b1")).body.count, 0);
  assert.equal((await A("GET", "/v1/admin/audit?type=notify.on")).body.events.length, 1);
});

test("test-only 'places gone' view: tester link + x-jaemi-test-gone shows 0 left and refuses; never for anyone else", async () => {
  const { call } = mk({ UAT_PLACES: "b1" });
  const G = { "x-jaemi-tester": TOK, "x-jaemi-test-gone": "1" };
  assert.equal((await call("GET", "/v1/offer/b1", { headers: G })).body.places_left, 0);
  const r = await call("POST", "/v1/enrol", { auth: await token("g1", "g1@example.com"), json: { course: "b1", lang: "zh" }, headers: G });
  assert.equal(r.status, 409); assert.equal(r.body.error, "places_full"); assert.match(r.body.message, /免費名額已經全部送出/);
  assert.notEqual((await call("GET", "/v1/offer/b1", { headers: { "x-jaemi-test-gone": "1" } })).body.mode, "free_places");
  assert.equal((await call("GET", "/v1/offer/b1", { headers: { "x-jaemi-tester": TOK } })).body.places_left, 20);
});

test("tester-link requests go on a separate test list; admin can clear it; real list untouched; one record per account", async () => {
  const { env, call } = mk({ UAT_PLACES: "b1" }), A = (m, p, json) => call(m, p, { auth: env.ADMIN_KEY, json });
  const real = await token("nr", "real@example.com"), tst = await token("nt", "tester2@example.com");
  await call("POST", "/v1/notify", { auth: real, json: { course: "b1", lang: "en" } });
  const t1 = await call("POST", "/v1/notify", { auth: tst, json: { course: "b1", lang: "zh" }, headers: { "x-jaemi-tester": TOK, "x-jaemi-test-gone": "1" } });
  assert.equal(t1.body.test, true);
  await call("POST", "/v1/notify", { auth: tst, json: { course: "b1", lang: "zh" }, headers: { "x-jaemi-tester": TOK, "x-jaemi-test-gone": "1" } });
  let l = (await A("GET", "/v1/admin/notify?course=b1")).body;
  assert.equal(l.count, 1); assert.equal(l.people[0].email, "real@example.com"); assert.equal(l.test_count, 1, "one record per account"); assert.equal(l.test_people[0].lang, "zh");
  assert.equal((await A("POST", "/v1/admin/notify/clear-test", {})).body.removed, 1);
  l = (await A("GET", "/v1/admin/notify?course=b1")).body; assert.equal(l.count, 1); assert.equal(l.test_count, 0);
});

test("a brand-new account with the tester link, unconfirmed then confirmed email: no place used, then straight in", async () => {
  const { env, call } = mk({ UAT_PLACES: "b1" }), H = { "x-jaemi-tester": TOK };
  const un = await call("POST", "/v1/enrol", { auth: await token("brandnew", "brand@example.com", { email_verified: false }), json: { course: "b1", lang: "zh" }, headers: H });
  assert.equal(un.body.error, "verify_email"); assert.match(un.body.message, /確認/);
  const ok = await call("POST", "/v1/enrol", { auth: await token("brandnew", "brand@example.com"), json: { course: "b1", lang: "zh" }, headers: H });
  assert.equal(ok.status, 200, JSON.stringify(ok.body)); assert.equal(ok.body.places_left, 20, "no real place used");
  assert.equal((await call("GET", "/v1/offer/b1", { headers: H })).body.places_left, 20);
});

test("a free press never becomes a checkout: offer changed to closed / paid / zero after the press → information, no Stripe", async () => {
  const { env, call } = mk(), A = (m, p, json) => call(m, p, { auth: env.ADMIN_KEY, json });
  const t = await token("chg1", "chg@example.com"), before = st.calls.length;
  await A("PUT", "/v1/admin/offers", { offers: { b1: { mode: "closed" } } });
  let r = await call("POST", "/v1/enrol", { auth: t, json: { course: "b1", want: "free_places", lang: "zh" } });
  assert.equal(r.status, 409); assert.equal(r.body.error, "offer_changed"); assert.equal(r.body.mode, "closed"); assert.match(r.body.message, /第 1 同第 2 堂/);
  const pd = await A("PUT", "/v1/admin/offers", { offers: { b1: { mode: "paid", product: "course_b1" } } });
  assert.equal(pd.status, 200, JSON.stringify(pd.body));
  r = await call("POST", "/v1/enrol", { auth: t, json: { course: "b1", want: "free_places", lang: "en", return: "https://jaemispace.com/lab/b1-speak/" } });
  assert.equal(r.status, 409); assert.equal(r.body.mode, "paid"); assert.equal(r.body.checkout_url, undefined);
  assert.equal(st.calls.slice(before).filter((c) => /checkout/.test(c.path)).length, 0, "no checkout session created");
  // "Email me" once it's already on sale: explained, nothing saved
  const n = await call("POST", "/v1/notify", { auth: t, json: { course: "b1", lang: "en" } });
  assert.equal(n.status, 409); assert.equal(n.body.error, "on_sale");
  assert.equal((await A("GET", "/v1/admin/notify?course=b1")).body.count, 0);
  // zero places left: still free_places, so the answer is places_full (the page shows "all places gone")
  await A("PUT", "/v1/admin/offers", { offers: { b1: { mode: "free_places", places: 1 } } });
  assert.equal((await call("POST", "/v1/enrol", { auth: await token("chg2", "chg2@example.com"), json: { course: "b1", want: "free_places" } })).status, 200);
  r = await call("POST", "/v1/enrol", { auth: t, json: { course: "b1", want: "free_places" } });
  assert.equal(r.body.error, "places_full");
});

test("same account, real and test 'email me' requests: separate in both orders; clearing tests keeps the real one", async () => {
  for (const order of ["real-first", "test-first"]) {
    const { env, call } = mk(), A = (m, p, json) => call(m, p, { auth: env.ADMIN_KEY, json }), H = { "x-jaemi-tester": TOK };
    await A("PUT", "/v1/admin/offers", { offers: { b1: { mode: "free_places", places: 1 } } }); // all places gone for everyone
    await call("POST", "/v1/enrol", { auth: await token("filler-" + order, "filler-" + order + "@example.com"), json: { course: "b1" } });
    const t = await token("same-" + order, order + "@example.com");
    const real = () => call("POST", "/v1/notify", { auth: t, json: { course: "b1", lang: "en" } });
    const tst = () => call("POST", "/v1/notify", { auth: t, json: { course: "b1", lang: "zh" }, headers: H });
    if (order === "real-first") { await real(); await tst(); } else { await tst(); await real(); }
    let l = (await A("GET", "/v1/admin/notify?course=b1")).body;
    assert.equal(l.count, 1, order); assert.equal(l.people[0].lang, "en"); assert.equal(l.test_count, 1); assert.equal(l.test_people[0].lang, "zh");
    // each side sees and cancels only its own
    assert.equal((await call("GET", "/v1/notify?course=b1", { auth: t, headers: H })).body.on, true);
    await call("DELETE", "/v1/notify?course=b1", { auth: t, headers: H });
    l = (await A("GET", "/v1/admin/notify?course=b1")).body; assert.equal(l.count, 1, "real kept after test cancel"); assert.equal(l.test_count, 0);
    await tst(); assert.equal((await A("POST", "/v1/admin/notify/clear-test", {})).body.removed, 1);
    assert.equal((await A("POST", "/v1/admin/uat/clear", {})).status, 200);
    l = (await A("GET", "/v1/admin/notify?course=b1")).body; assert.equal(l.count, 1, "real survives clear-test and uat/clear"); assert.equal(l.people[0].email, order + "@example.com");
    assert.equal((await call("GET", "/v1/notify?course=b1", { auth: t })).body.on, true);
  }
});

test("'email me' while free places are open again: nothing saved, places_open", async () => {
  const { env, call } = mk(), A = (m, p, json) => call(m, p, { auth: env.ADMIN_KEY, json });
  await A("PUT", "/v1/admin/offers", { offers: { b1: { mode: "free_places", places: 2 } } });
  const r = await call("POST", "/v1/notify", { auth: await token("po1", "po@example.com"), json: { course: "b1", lang: "zh" } });
  assert.equal(r.status, 409); assert.equal(r.body.error, "places_open"); assert.equal(r.body.mode, "free_places"); assert.match(r.body.message, /免費名額/);
  assert.equal((await A("GET", "/v1/admin/notify?course=b1")).body.count, 0);
});

test("OPEN_PLACES opens 20 free places to everyone while the admin offer is closed; testers still don't use one; admin choice wins", async () => {
  const { env, call } = mk({ OPEN_PLACES: "b1" }), A = (m, p, json) => call(m, p, { auth: env.ADMIN_KEY, json });
  await A("PUT", "/v1/admin/offers", { offers: { b1: { mode: "closed" } } });
  const o = (await call("GET", "/v1/offer/b1")).body; assert.equal(o.mode, "free_places"); assert.equal(o.places_left, 20); assert.equal(o.price, null);
  const r = await call("POST", "/v1/enrol", { auth: await token("op1", "op1@example.com"), json: { course: "b1", want: "free_places" } });
  assert.equal(r.status, 200); assert.equal(r.body.places_left, 19);
  await call("POST", "/v1/enrol", { auth: await token("opt", "opt@example.com"), json: { course: "b1", want: "free_places" }, headers: { "x-jaemi-tester": TOK } });
  assert.equal((await call("GET", "/v1/offer/b1")).body.places_left, 19, "tester didn't use a place");
  // a paid offer open only to a private preview list is closed to visitors: places stay open, for previewers too
  await A("PUT", "/v1/admin/offers", { offers: { b1: { mode: "paid", product: "course_b1", preview: ["pv@example.com"] } } });
  assert.equal((await call("GET", "/v1/offer/b1")).body.mode, "free_places", "preview-only paid offer: places open");
  assert.equal((await call("GET", "/v1/offer/b1", { auth: await token("pv1", "pv@example.com") })).body.mode, "free_places", "previewer sees the free places, not a paid sale");
  await A("PUT", "/v1/admin/offers", { offers: { b1: { mode: "paid", product: "course_b1" } } });
  assert.equal((await call("GET", "/v1/offer/b1")).body.mode, "paid", "admin choice wins");
});

test("a tester link that's wrong, expired or full is refused on every call: no real list entry, no real place", async () => {
  for (const [label, extra, tok] of [["wrong", {}, "tok_" + "z".repeat(30)], ["expired", { UAT_INVITE_UNTIL: "2020-01-01" }, TOK], ["full", { UAT_INVITE_MAX: "1" }, TOK]]) {
    const { env, call } = mk(extra), A = (m, p, json) => call(m, p, { auth: env.ADMIN_KEY, json });
    await A("PUT", "/v1/admin/offers", { offers: { b1: { mode: "free_places", places: 2 } } });
    if (label === "full") await call("POST", "/v1/enrol", { auth: await token("first-in", "first@example.com"), json: { course: "b1" }, headers: { "x-jaemi-tester": TOK } }); // uses the one tester slot
    const t = await token("bad-" + label, "bad-" + label + "@example.com"), H = { "x-jaemi-tester": tok };
    for (const [m, p, json] of [["POST", "/v1/notify", { course: "b1", lang: "zh" }], ["GET", "/v1/notify?course=b1"], ["DELETE", "/v1/notify?course=b1"], ["POST", "/v1/enrol", { course: "b1", want: "free_places", lang: "zh" }]]) {
      const r = await call(m, p, { auth: t, json, headers: H });
      assert.equal(r.status, 403, `${label} ${m} ${p}: ${JSON.stringify(r.body)}`); assert.equal(r.body.error, "tester_invalid");
    }
    const l = (await A("GET", "/v1/admin/notify?course=b1")).body; assert.equal(l.count + l.test_count, 0, label + ": nothing written");
    assert.equal((await call("GET", "/v1/offer/b1")).body.places_left, 2, label + ": no real place used");
    assert.equal((await call("GET", "/v1/me", { auth: t })).body.courses.b1, undefined);
  }
});

test("a test press that arrives without the tester link (or the other way round) is refused: never becomes real", async () => {
  const { env, call } = mk(), A = (m, p, json) => call(m, p, { auth: env.ADMIN_KEY, json });
  await A("PUT", "/v1/admin/offers", { offers: { b1: { mode: "free_places", places: 1 } } });
  await call("POST", "/v1/enrol", { auth: await token("fill-tm", "fill-tm@example.com"), json: { course: "b1" } }); // places gone, so "email me" is allowed
  await A("PUT", "/v1/admin/offers", { offers: { b1: { mode: "free_places", places: 2 } } });
  const t = await token("tm1", "tm1@example.com");
  for (const [m, p, json, headers] of [
    ["POST", "/v1/notify", { course: "b1", lang: "en", test: true }, {}],
    ["GET", "/v1/notify?course=b1&test=1", undefined, {}],
    ["DELETE", "/v1/notify?course=b1&test=1", undefined, {}],
    ["POST", "/v1/enrol", { course: "b1", want: "free_places", test: true }, {}],
    ["POST", "/v1/notify", { course: "b1", lang: "en", test: false }, { "x-jaemi-tester": TOK }],
    ["POST", "/v1/enrol", { course: "b1", want: "free_places", test: false }, { "x-jaemi-tester": TOK }]]) {
    const r = await call(m, p, { auth: t, json, headers });
    assert.equal(r.status, 409, `${m} ${p} ${JSON.stringify(json)}: ${JSON.stringify(r.body)}`); assert.equal(r.body.error, "test_mode_changed");
  }
  const l = (await A("GET", "/v1/admin/notify?course=b1")).body; assert.equal(l.count + l.test_count, 0, "nothing written");
  assert.equal((await call("GET", "/v1/offer/b1")).body.places_left, 1, "no place used");
  // the matching pair still works
  assert.equal((await call("POST", "/v1/enrol", { auth: t, json: { course: "b1", want: "free_places", test: false } })).status, 200);
});
