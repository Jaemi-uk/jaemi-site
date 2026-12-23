// The ledger, admin and reports: every money case, checked to the penny. Run: node --test test/
import test from "node:test";
import assert from "node:assert/strict";
import { token, st, lastAI, otherAI, makeEnv, caller, webhookCall, worker } from "./harness.mjs";
import { toCsv, periodOf } from "../src/reports.js";
import { sha256hex } from "../src/sha256.js";
import { createHash } from "node:crypto";

const env = makeEnv();
const call = caller(env);
const ADMIN = env.ADMIN_KEY;
const A = (method, path, json, headers) => call(method, path, { auth: ADMIN, json, headers });
const L = env._ledger;

async function buy(uid, email, product, { pay = true } = {}) {
  const t = await token(uid, email);
  const co = await call("POST", "/v1/checkout", { auth: t, json: { product, return: "https://jaemispace.com/education/" } });
  assert.equal(co.status, 200, JSON.stringify(co.body));
  const s = st.sessions[co.body.id];
  if (pay) Object.assign(s, { status: "complete", payment_status: s.amount_total ? "paid" : "no_payment_required" });
  return { t, s };
}
const courses = async (t) => (await call("GET", "/v1/me", { auth: t })).body.courses;

test("setup: products for two sites, a bundle, a pass and a monthly subscription", async () => {
  const items = [["course_b1", ["b1"], 1999], ["course_b2", ["b2"], 2499], ["bundle_b1_b2", ["b1", "b2"], 3499], ["pass_all", ["*"], 4999]];
  for (const [lk, c, amount] of items) assert.equal((await A("POST", "/v1/admin/products", { lookup_key: lk, name: lk, courses: c, amount })).status, 201);
  assert.equal((await A("POST", "/v1/admin/products", { lookup_key: "robot_pro", name: "Robot Guide Pro", courses: ["robot-pro"], amount: 499, site: "robots" })).status, 201);
  const sub = await A("POST", "/v1/admin/products", { lookup_key: "b1_monthly", name: "B1 monthly", courses: ["b1"], amount: 799, interval: "month" });
  assert.equal(sub.status, 201); assert.equal(sub.body.recurring, "month");
  assert.equal((await A("POST", "/v1/admin/products", { lookup_key: "course_b1", name: "dup", courses: ["b1"], amount: 1 })).status, 409, "no accidental duplicate");
  const all = (await call("GET", "/v1/catalog?fresh=1")).body.products;
  assert.equal(all.length, 6);
  const robots = (await call("GET", "/v1/catalog?site=robots")).body.products;
  assert.deepEqual(robots.map((p) => p.product), ["robot_pro"]);
  assert.deepEqual(all.find((p) => p.product === "b1_monthly").recurring, { interval: "month", count: 1 });
});

test("one payment is recorded once: confirm + webhook + replayed webhook + reconcile", async () => {
  const { t, s } = await buy("o1", "olga@example.com", "course_b1");
  assert.equal((await call("POST", "/v1/confirm", { auth: t, json: { session: s.id } })).body.paid, true);
  await webhookCall(call, "checkout.session.completed", s, { id: "evt_same" });
  const again = await webhookCall(call, "checkout.session.completed", s, { id: "evt_same" });
  assert.equal(again.body.duplicate, true);
  await webhookCall(call, "checkout.session.completed", s); // a second, different event for the same session
  const o = await A("GET", "/v1/admin/orders/" + s.id);
  assert.equal(o.status, 200);
  assert.equal(o.body.order.total, 1999); assert.equal(o.body.order.status, "paid"); assert.equal(o.body.order.email, "olga@example.com");
  assert.equal(o.body.access.length, 1);
  assert.equal(o.body.timeline.filter((e) => e.type === "order.paid").length, 1);
  assert.equal(L.db.prepare("SELECT COUNT(*) n FROM orders WHERE id = ?").get(s.id).n, 1);
  assert.equal((await courses(t)).b1, true);
});

test("partial refund keeps access, the rest removes it; over-refunds refused; retried clicks never refund twice", async () => {
  const { t, s } = await buy("o2", "pat@example.com", "course_b1");
  await call("POST", "/v1/confirm", { auth: t, json: { session: s.id } });
  const r1 = await A("POST", `/v1/admin/orders/${s.id}/refund`, { amount: 500, reason: "late start" }, { "idempotency-key": "click-1" });
  assert.equal(r1.status, 200, JSON.stringify(r1.body));
  assert.equal(r1.body.order.status, "partially_refunded"); assert.equal(r1.body.order.refunded, 500); assert.equal(r1.body.access_removed, false);
  const stripeRefunds = () => st.refunds.filter((r) => r.payment_intent === s.payment_intent).length;
  const replay = await A("POST", `/v1/admin/orders/${s.id}/refund`, { amount: 500, reason: "late start" }, { "idempotency-key": "click-1" });
  assert.equal(replay.body.idempotent_replay, true); assert.equal(stripeRefunds(), 1);
  assert.equal((await courses(t)).b1, true, "partial refund keeps access");
  assert.equal((await A("POST", `/v1/admin/orders/${s.id}/refund`, { amount: 1500 })).status, 400, "only £14.99 left");
  assert.equal((await A("POST", `/v1/admin/orders/${s.id}/refund`, { amount: 12.5 })).status, 400, "pence only");
  const r2 = await A("POST", `/v1/admin/orders/${s.id}/refund`, {});
  assert.equal(r2.body.refunded_now, 1499); assert.equal(r2.body.order.status, "refunded"); assert.equal(r2.body.order.refunded, 1999); assert.equal(r2.body.access_removed, true);
  assert.equal((await courses(t)).b1, undefined);
  assert.equal((await A("POST", `/v1/admin/orders/${s.id}/refund`, {})).status, 409);
  // Stripe tells us about the same refunds later: nothing changes.
  await webhookCall(call, "charge.refunded", { payment_intent: s.payment_intent, refunded: true });
  const o = (await A("GET", "/v1/admin/orders/" + s.id)).body;
  assert.equal(o.order.refunded, 1999); assert.equal(o.refunds.length, 2);
});

test("refund access choices: full refund but keep access; partial refund and remove access", async () => {
  const a = await buy("o3", "quin@example.com", "course_b2");
  await call("POST", "/v1/confirm", { auth: a.t, json: { session: a.s.id } });
  await A("POST", `/v1/admin/orders/${a.s.id}/refund`, { remove_access: "no", reason: "goodwill" });
  assert.equal((await courses(a.t)).b2, true);
  const b = await buy("o4", "rae@example.com", "course_b2");
  await call("POST", "/v1/confirm", { auth: b.t, json: { session: b.s.id } });
  await A("POST", `/v1/admin/orders/${b.s.id}/refund`, { amount: 100, remove_access: "yes" });
  assert.equal((await courses(b.t)).b2, undefined);
});

test("access from two sources: refunding the course keeps access that the pass also gives; bundles unlock both", async () => {
  const c = await buy("o5", "sam@example.com", "course_b1");
  await call("POST", "/v1/confirm", { auth: c.t, json: { session: c.s.id } });
  await A("POST", "/v1/admin/grant", { uid: "o5", courses: ["b1"], note: "prize" });
  await A("POST", `/v1/admin/orders/${c.s.id}/refund`, {});
  assert.equal((await courses(c.t)).b1, true, "the grant still gives B1");
  const b = await buy("o6", "tia@example.com", "bundle_b1_b2");
  await call("POST", "/v1/confirm", { auth: b.t, json: { session: b.s.id } });
  assert.deepEqual(Object.keys(await courses(b.t)).sort(), ["b1", "b2"]);
});

test("disputes: opening one suspends access, winning restores it, losing removes it", async () => {
  const { t, s } = await buy("o7", "uma@example.com", "course_b1");
  await call("POST", "/v1/confirm", { auth: t, json: { session: s.id } });
  const d = { id: "du_1", payment_intent: s.payment_intent, amount: 1999, currency: "gbp", reason: "fraudulent", status: "needs_response", evidence_details: { due_by: Math.floor(Date.now() / 1000) + 7 * 86400 } };
  await webhookCall(call, "charge.dispute.created", d);
  assert.equal((await courses(t)).b1, undefined);
  const list = (await A("GET", "/v1/admin/disputes")).body.disputes;
  assert.equal(list[0].id, "du_1"); assert.ok(list[0].due_by); assert.equal(list[0].email, "uma@example.com");
  assert.equal((await A("GET", "/v1/admin/overview")).body.open_disputes.length, 1);
  await webhookCall(call, "charge.dispute.closed", { ...d, status: "won" });
  assert.equal((await courses(t)).b1, true);
  await webhookCall(call, "charge.dispute.created", { ...d, id: "du_2", status: "needs_response" });
  await webhookCall(call, "charge.dispute.closed", { ...d, id: "du_2", status: "lost" });
  assert.equal((await courses(t)).b1, undefined);
  assert.equal((await A("GET", "/v1/admin/orders/" + s.id)).body.order.dispute, "lost");
});

test("subscriptions: access while paid, cancel at period end, ended subscription removes access", async () => {
  const { t, s } = await buy("o8", "val@example.com", "b1_monthly");
  assert.equal(s.f.mode, "subscription"); assert.equal(s.f["subscription_data[metadata][uid]"], "o8");
  await call("POST", "/v1/confirm", { auth: t, json: { session: s.id } });
  const me = (await call("GET", "/v1/me", { auth: t })).body;
  assert.equal(me.courses.b1, true); assert.ok(me.access.b1.expires, "subscription access has an end date (period end + grace)");
  const subs = (await A("GET", "/v1/admin/subscriptions")).body.subscriptions;
  assert.equal(subs[0].id, s.subscription); assert.equal(subs[0].status, "active");
  const c = await A("POST", `/v1/admin/subscriptions/${s.subscription}/cancel`, { reason: "asked by email" });
  assert.equal(c.body.cancel_at_period_end, true);
  assert.equal((await courses(t)).b1, true, "still paid until the period ends");
  await webhookCall(call, "invoice.payment_failed", { id: "in_1", subscription: s.subscription, amount_due: 799, currency: "gbp", attempt_count: 1 });
  st.subs[s.subscription].status = "canceled";
  await webhookCall(call, "customer.subscription.deleted", st.subs[s.subscription]);
  assert.equal((await courses(t)).b1, undefined);
  const portal = await call("POST", "/v1/portal", { auth: t, json: { return: "https://jaemispace.com/education/" } });
  assert.match(portal.body.url, /billing\.stripe\.com/);
  assert.equal((await call("GET", "/v1/purchases", { auth: t })).body.purchases[0].refundable, false, "subscriptions are cancelled, not self-refunded");
});

test("grants: time-limited access ends by itself; past dates refused", async () => {
  assert.equal((await A("POST", "/v1/admin/grant", { email: "w@example.com", courses: ["b2"], expires: "2001-01-01" })).status, 400);
  const g = await A("POST", "/v1/admin/grant", { email: "Wes@Example.com", courses: ["b2"], expires: new Date(Date.now() + 86400e3).toISOString(), note: "trial" });
  assert.equal(g.body.pending, true);
  const t = await token("o9", "wes@example.com");
  assert.equal((await courses(t)).b2, true);
  const real = L.inst.now; L.inst.now = () => Date.now() + 2 * 86400e3;
  try { assert.equal((await courses(t)).b2, undefined); } finally { L.inst.now = real; }
  const unverified = await token("o9x", "evil-wes@example.com", { email_verified: false });
  await A("POST", "/v1/admin/grant", { email: "evil-wes@example.com", courses: ["b1"] });
  assert.equal((await courses(unverified)).b1, undefined, "a grant by email needs a verified email");
});

test("staff roles: finance can refund but not change AI or staff; viewer reads only; revoked key stops working", async () => {
  const f = await A("POST", "/v1/admin/staff", { name: "Fin", role: "finance" });
  assert.equal(f.status, 201); assert.match(f.body.key, /^jps_[a-f0-9]{48}$/);
  const v = await A("POST", "/v1/admin/staff", { name: "View", role: "viewer" });
  assert.equal((await A("POST", "/v1/admin/staff", { name: "x", role: "owner" })).status, 400);
  const asF = (m, p, j) => call(m, p, { auth: f.body.key, json: j }), asV = (m, p, j) => call(m, p, { auth: v.body.key, json: j });
  assert.equal((await asF("GET", "/v1/admin/whoami")).body.role, "finance");
  assert.equal((await asF("GET", "/v1/admin/orders")).status, 200);
  assert.equal((await asF("PUT", "/v1/admin/ai-config", { free: { turn: "off" } })).status, 403);
  assert.equal((await asF("GET", "/v1/admin/staff")).status, 403);
  assert.equal((await asV("POST", "/v1/admin/grant", { uid: "x", courses: ["b1"] })).status, 403);
  assert.equal((await asV("GET", "/v1/admin/overview")).status, 200);
  const { t, s } = await buy("o10", "xan@example.com", "course_b1");
  await call("POST", "/v1/confirm", { auth: t, json: { session: s.id } });
  assert.equal((await asF("POST", `/v1/admin/orders/${s.id}/refund`, { amount: 100 })).status, 200);
  const ev = (await A("GET", "/v1/admin/audit?type=order.refunded&target=" + s.id)).body.events[0];
  assert.match(ev.actor, /^staff:stf_[a-f0-9]{10}:Fin$/); assert.equal(ev.ip, "203.0.113.9");
  await A("DELETE", "/v1/admin/staff/" + f.body.id);
  assert.equal((await asF("GET", "/v1/admin/orders")).status, 401);
  assert.equal(L.db.prepare("SELECT COUNT(*) n FROM staff WHERE token_hash = ?").get(createHash("sha256").update(f.body.key).digest("hex")).n, 1, "only the hash is stored");
  assert.equal(L.db.prepare("SELECT COUNT(*) n FROM staff WHERE token_hash = ?").get(f.body.key).n, 0);
});

test("wrong admin keys are logged and slowed down", async () => {
  const ip = { "cf-connecting-ip": "198.51.100.7" };
  for (let i = 0; i < 20; i++) assert.equal((await call("GET", "/v1/admin/overview", { auth: "wrong-key-wrong-key-wrong-key", headers: ip })).status, 401);
  assert.equal((await call("GET", "/v1/admin/overview", { auth: ADMIN, headers: ip })).status, 429);
  assert.ok((await A("GET", "/v1/admin/audit?type=auth.failed")).body.events.length >= 20);
});

test("audit log: every change is chained; editing or deleting any row is detected", async () => {
  const v = await A("GET", "/v1/admin/audit/verify");
  assert.equal(v.body.ok, true); assert.ok(v.body.count > 30);
  assert.equal(sha256hex("abc"), createHash("sha256").update("abc").digest("hex"));
  assert.equal(sha256hex("é".repeat(100)), createHash("sha256").update("é".repeat(100)).digest("hex"));
  const csv = await call("GET", "/v1/admin/audit?format=csv&limit=5", { auth: ADMIN });
  assert.match(csv.body, /^\ufeff?seq,at,actor,type/); // (the file starts with a BOM so Excel reads UTF-8; fetch().text() hides it)
  const row = L.db.prepare("SELECT seq, data FROM events WHERE type = 'order.refunded' LIMIT 1").get();
  L.db.prepare("UPDATE events SET data = ? WHERE seq = ?").run(row.data.replace(/"amount":\d+/, '"amount":1'), row.seq);
  const bad = (await A("GET", "/v1/admin/audit/verify")).body;
  assert.equal(bad.ok, false); assert.equal(bad.broken_at, row.seq); assert.equal(bad.reason, "event content was changed");
  L.db.prepare("UPDATE events SET data = ? WHERE seq = ?").run(row.data, row.seq);
  assert.equal((await A("GET", "/v1/admin/audit/verify")).body.ok, true);
  const gone = { ...L.db.prepare("SELECT * FROM events WHERE seq = ?").get(row.seq + 1) };
  L.db.prepare("DELETE FROM events WHERE seq = ?").run(gone.seq);
  const del = (await A("GET", "/v1/admin/audit/verify")).body;
  assert.equal(del.ok, false); assert.equal(del.reason, "missing event before this one");
  const cols = Object.keys(gone); // put it back so later tests run on a clean chain
  L.db.prepare(`INSERT INTO events (${cols}) VALUES (${cols.map(() => "?")})`).run(...cols.map((c) => gone[c]));
  assert.equal((await A("GET", "/v1/admin/audit/verify")).body.ok, true);
});

test("reports: the summary adds up to the penny, CSV is safe for spreadsheets", async () => {
  const from = new Date(Date.now() - 3600e3).toISOString(), to = new Date(Date.now() + 3600e3).toISOString();
  const rows = L.db.prepare("SELECT * FROM orders WHERE created >= ? AND created < ?").all(from, to);
  const refunds = L.db.prepare("SELECT SUM(amount) s FROM refunds WHERE created >= ? AND created < ? AND status != 'failed'").get(from, to).s;
  const r = await A("POST", "/v1/admin/reports/run", { kind: "summary", from, to });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const g = r.body.data.totals.find((x) => x.currency === "gbp");
  assert.equal(g.orders, rows.length);
  assert.equal(g.collected, rows.reduce((a, o) => a + o.total, 0));
  assert.equal(g.refunds, refunds);
  assert.equal(g.net, g.collected - g.refunds);
  assert.equal(r.body.data.by_product.reduce((a, p) => a + p.collected, 0), g.collected);
  assert.ok(r.body.id);
  const csv = await call("GET", `/v1/admin/reports/${r.body.id}.csv`, { auth: ADMIN });
  assert.equal(csv.headers.get("content-type"), "text/csv; charset=utf-8"); assert.match(csv.body, /section,key/);
  assert.equal(toCsv([{ a: "=HYPERLINK(\"x\")", b: -5, c: "x,y" }]), "\ufeffa,b,c\r\n\"'=HYPERLINK(\"\"x\"\")\",-5,\"x,y\"");
  assert.equal(periodOf("last-week", new Date("2026-12-23T10:00:00Z")).from, "2026-12-14T00:00:00.000Z");
  assert.equal(periodOf("last-month", new Date("2027-01-01T06:10:00Z")).label, "2026-12");
  const site = await A("POST", "/v1/admin/reports/run", { kind: "summary", from, to, site: "robots", save: false });
  assert.equal(site.body.data.totals.length, 0);
});

test("reconcile: a payment Stripe has but we missed, and a refund made in the Stripe dashboard, are repaired", async () => {
  const missed = await buy("o11", "yan@example.com", "course_b2"); // paid, but no confirm and no webhook
  const known = await buy("o12", "zoe@example.com", "course_b1");
  await call("POST", "/v1/confirm", { auth: known.t, json: { session: known.s.id } });
  st.refunds.push({ id: "re_dash_2", payment_intent: known.s.payment_intent, amount: 300, status: "succeeded", reason: "requested_by_customer", created: Math.floor(Date.now() / 1000) });
  const from = new Date(Date.now() - 3600e3).toISOString(), to = new Date(Date.now() + 3600e3).toISOString();
  const dry = await A("POST", "/v1/admin/reports/run", { kind: "reconcile", from, to, save: false });
  assert.equal(dry.body.data.ok, false);
  assert.ok(dry.body.data.problems.some((p) => p.order === missed.s.id && /missing/.test(p.what)));
  assert.ok(dry.body.data.problems.some((p) => p.order === known.s.id && /refunds differ/.test(p.what)));
  const fix = await A("POST", "/v1/admin/reports/run", { kind: "reconcile", from, to, fix: true });
  assert.equal(fix.body.data.fixed.length, 2, JSON.stringify(fix.body.data));
  assert.equal((await courses(missed.t)).b2, true);
  assert.equal((await A("GET", "/v1/admin/orders/" + known.s.id)).body.order.refunded, 300);
  const again = await A("POST", "/v1/admin/reports/run", { kind: "reconcile", from, to, fix: true, save: false });
  assert.equal(again.body.data.ok, true, JSON.stringify(again.body.data.problems)); assert.equal(again.body.data.fixed.length, 0);
});

test("scheduled reports: run by Cron, sent to the chat webhook, never twice for the same period", async () => {
  env.REPORT_WEBHOOK_URL = "https://hooks.example/x";
  globalThis.hooks = [];
  const monday1st = new Date("2027-02-01T06:10:00Z"); // a Monday and the 1st: daily, weekly and monthly are all due
  const waits = []; const ctx = { waitUntil: (p) => waits.push(p) };
  await worker.scheduled({ scheduledTime: +monday1st }, env, ctx); await Promise.all(waits);
  const list = (await A("GET", "/v1/admin/reports")).body.reports.filter((r) => r.by.startsWith("schedule:"));
  assert.deepEqual(list.map((r) => r.kind + ":" + r.period).sort(), ["reconcile:2027-01-31", "summary:2027-01", "summary:2027-01-31", "summary:week-2027-01-25"]);
  assert.equal(globalThis.hooks.length, 2, "weekly + monthly are delivered; daily ones are only saved");
  assert.match(globalThis.hooks[0].text, /Jaemi Pay report/);
  waits.length = 0; await worker.scheduled({ scheduledTime: +monday1st }, env, ctx); await Promise.all(waits);
  assert.equal((await A("GET", "/v1/admin/reports")).body.reports.filter((r) => r.by.startsWith("schedule:")).length, 4);
  const put = await A("PUT", "/v1/admin/reports/schedules", { schedules: [{ kind: "summary", every: "weekly" }], email_to: "jaemi@example.com" });
  assert.equal(put.status, 200); assert.equal(put.body.schedules[0].site, "*");
  assert.equal((await A("PUT", "/v1/admin/reports/schedules", { schedules: [{ kind: "summary", every: "hourly" }] })).status, 400);
  delete env.REPORT_WEBHOOK_URL;
});

test("AI switch: many providers, fallback when one is down, per-provider caps, usage and cost logged", async () => {
  env.GROQ_API_KEY = "gsk_test"; env.OPENROUTER_API_KEY = "or_test";
  const prov = (await A("GET", "/v1/admin/ai/providers")).body.providers;
  assert.ok(prov.length >= 13); assert.equal(prov.find((p) => p.id === "openai").ready, false); assert.equal(prov.find((p) => p.id === "groq").ready, true);
  assert.ok(!JSON.stringify(prov).includes("gsk_test"), "never shows keys");
  // openai has no key -> skipped; openrouter down (503) -> groq answers
  await A("PUT", "/v1/admin/ai-config", { paid: { turn: "openai:gpt-5-mini, openrouter:meta-llama/llama-4-maverick, groq:llama-4-scout" } });
  const t = await token("u4ai", "aip@example.com");
  await A("POST", "/v1/admin/grant", { uid: "u4ai", courses: ["b1"] });
  otherAI.length = 0; otherAI.failNext = 1;
  const r = await call("POST", "/v1/examiner/turn", { auth: t, json: { said: "hello" } });
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.say, "OpenAI-style says hi.");
  assert.deepEqual(otherAI.map((x) => new URL(x.url).host), ["openrouter.ai", "api.groq.com"]);
  assert.equal(otherAI[1].body.response_format.type, "json_object"); assert.match(otherAI[1].body.messages[0].content, /JSON Schema/);
  assert.equal(otherAI[0].body.response_format.type, "json_schema");
  // prices -> cost; cap groq at its current use -> it is skipped next time
  await A("PUT", "/v1/admin/ai/limits", { prices: { "groq:llama-4-scout": [0.1, 0.3] }, monthly_calls: { groq: 1 } });
  otherAI.failNext = 1;
  const r2 = await call("POST", "/v1/examiner/turn", { auth: t, json: { said: "again" } });
  assert.equal(r2.status, 429, "openrouter down and groq at its monthly cap"); assert.equal(r2.body.error, "ai_cap_reached");
  const u = (await A("GET", "/v1/admin/ai/usage")).body;
  const groq = u.by_model.find((x) => x.provider === "groq");
  assert.equal(groq.calls, 1); assert.equal(groq.tok_in, 500);
  const orr = u.by_model.find((x) => x.provider === "openrouter");
  assert.ok(orr.errors >= 1);
  assert.equal((await A("PUT", "/v1/admin/ai-config", { paid: { turn: "nosuch:model" } })).status, 400);
  assert.equal((await A("PUT", "/v1/admin/ai-config", { paid: { turn: "workers-ai:llama" } })).status, 400, "workers-ai models start with @cf/");
  const test1 = await A("POST", "/v1/admin/ai/test", { spec: "anthropic:claude-haiku-5-5" });
  assert.equal(test1.body.ok, true); assert.deepEqual(test1.body.answer, { ok: true });
  await A("PUT", "/v1/admin/ai-config", { paid: { turn: "anthropic:claude-haiku-5-5" } });
  delete env.GROQ_API_KEY; delete env.OPENROUTER_API_KEY;
});

test("paid content upload: bad JSON refused, good file stored with a checksum and logged", async () => {
  const bad = await call("PUT", "/v1/admin/content/driving/ep3.json", { auth: ADMIN, raw: "{oops", headers: { "content-type": "application/json" } });
  assert.equal(bad.status, 400);
  const good = await call("PUT", "/v1/admin/content/driving/ep3.json", { auth: ADMIN, raw: '{"ep":3}', headers: { "content-type": "application/json" } });
  assert.equal(good.status, 200); assert.equal(good.body.sha256, createHash("sha256").update('{"ep":3}').digest("hex"));
  const files = (await A("GET", "/v1/admin/content?course=driving")).body.files;
  assert.equal(files[0].path, "driving/ep3.json"); assert.equal(files[0].bytes, 8);
  assert.equal((await A("GET", "/v1/admin/audit?type=content.uploaded")).body.events[0].target, "driving/ep3.json");
  // read-only check (Jamie 23 Dec): size, full SHA-256, version and how many lessons, never the content
  const body = JSON.stringify({ version: "2026-12-23b", lessons: [{ n: 3 }, { n: 4 }, { n: 5 }] });
  await call("PUT", "/v1/admin/content/b1/lessons.json", { auth: ADMIN, raw: body, headers: { "content-type": "application/json" } });
  const chk = (await A("GET", "/v1/admin/content/b1/lessons.json")).body;
  assert.deepEqual([chk.path, chk.bytes, chk.sha256, chk.version, chk.items, chk.valid_json], ["b1/lessons.json", Buffer.byteLength(body), createHash("sha256").update(body).digest("hex"), "2026-12-23b", 3, true]);
  assert.equal(JSON.stringify(chk).includes('"n":3'), false, "content never returned");
  assert.equal((await A("GET", "/v1/admin/content/b1/missing.json")).status, 404);
  // real shapes (Jamie 23 Dec 21:03): B1 keeps lessons as an object keyed by id, driving keeps ep3...ep12 at the top
  const ten = (p) => Array.from({ length: 10 }, (_, i) => p + (i + 3));
  const b1 = JSON.stringify({ version: "b1-2026-12-23", lessons: Object.fromEntries(ten("l").reverse().map((k) => [k, { secret: "PAID-" + k }])) });
  await call("PUT", "/v1/admin/content/b1/lessons.json", { auth: ADMIN, raw: b1, headers: { "content-type": "application/json" } });
  const cb = (await A("GET", "/v1/admin/content/b1/lessons.json")).body;
  assert.equal(cb.sha256, createHash("sha256").update(b1).digest("hex")); assert.equal(cb.version, "b1-2026-12-23");
  assert.equal(cb.items, 10); assert.deepEqual(cb.item_ids, ten("l"));
  const dv = JSON.stringify({ version: "drv-2026-12-23", ...Object.fromEntries(ten("ep").map((k) => [k, { secret: "PAID-" + k }])) });
  await call("PUT", "/v1/admin/content/driving/all.json", { auth: ADMIN, raw: dv, headers: { "content-type": "application/json" } });
  const cd = (await A("GET", "/v1/admin/content/driving/all.json")).body;
  assert.equal(cd.sha256, createHash("sha256").update(dv).digest("hex")); assert.equal(cd.version, "drv-2026-12-23");
  assert.equal(cd.items, 10); assert.deepEqual(cd.item_ids, ten("ep"));
  assert.equal(JSON.stringify([cb, cd]).includes("PAID-"), false, "paid content never returned");
});

test("promo codes can be limited to one site; price changes keep the product name pages use", async () => {
  const p = await A("POST", "/v1/admin/promos", { code: "ROBOT50", percent_off: 50, sites: ["robots"] });
  assert.equal(p.status, 201);
  const robotProd = st.products.find((x) => x.metadata.jaemi_site === "robots").id;
  assert.deepEqual(Object.entries(st.coupons.at(-1)).filter(([k]) => k.startsWith("applies_to")).map(([, v]) => v), [robotProd]);
  const sub = await A("POST", "/v1/admin/promos", { code: "SUB3", percent_off: 20, duration: "repeating", duration_in_months: 3 });
  assert.equal(sub.body.duration, "repeating");
  assert.equal((await A("POST", "/v1/admin/promos", { code: "OLD", percent_off: 5, expires_at: "2020-01-01" })).status, 400);
  const list = (await A("GET", "/v1/admin/promos")).body.promos;
  assert.equal(list.find((x) => x.code === "ROBOT50").sites, "robots");
  const ch = await A("PATCH", "/v1/admin/products/course_b2", { amount: 2999 });
  assert.equal(ch.body.old_price, "£24.99"); assert.equal(ch.body.new_price, "£29.99");
  assert.equal((await call("GET", "/v1/catalog?fresh=1")).body.products.find((x) => x.product === "course_b2").price, "£29.99");
  await A("PATCH", "/v1/admin/products/robot_pro", { active: false });
  assert.equal((await call("GET", "/v1/catalog?fresh=1")).body.products.find((x) => x.product === "robot_pro"), undefined);
  assert.equal((await A("GET", "/v1/admin/products")).body.products.find((x) => x.product === "robot_pro").active, false);
});

test("old KV records are moved into the ledger once, and access is kept", async () => {
  const env2 = makeEnv(); const call2 = caller(env2);
  await env2.JPAY.put("sess:cs_test_old1abcdefghij", JSON.stringify({ id: "cs_test_old1abcdefghij", uid: "old1", courses: ["b1"], product: "course_b1", amount: 1999, currency: "gbp", email: "old@example.com", pi: "pi_old1", at: "2026-12-20T22:00:00Z" }));
  await env2.JPAY.put("ent:old1", JSON.stringify({ courses: { b1: { how: "stripe:cs_test_old1abcdefghij" } } }));
  await env2.JPAY.put("ent:old2", JSON.stringify({ courses: { "*": { how: "admin:family", at: "2026-12-20T22:00:00Z" } } }));
  await env2.JPAY.put("pending:mum@example.com", JSON.stringify({ courses: { b2: { how: "admin:mum" } } }));
  assert.equal((await call2("GET", "/v1/me", { auth: await token("old1", "old@example.com") })).body.courses.b1, true);
  assert.equal((await call2("GET", "/v1/me", { auth: await token("old2", "o2@example.com") })).body.all, true);
  assert.equal((await call2("GET", "/v1/me", { auth: await token("mum1", "mum@example.com") })).body.courses.b2, true);
  assert.equal(env2._ledger.db.prepare("SELECT COUNT(*) n FROM orders").get().n, 1);
  await call2("GET", "/v1/me", { auth: await token("old1", "old@example.com") });
  assert.equal(env2._ledger.db.prepare("SELECT COUNT(*) n FROM ents").get().n, 3, "imported once");
});

test("mock exam voice (Azure Speech): signed-in only, cached, daily and monthly caps; Simli stays off until switched on", async () => {
  const calls = []; const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url) === "https://uksouth.tts.speech.microsoft.com/cognitiveservices/v1") { calls.push({ ssml: init.body, h: init.headers }); return new Response(Buffer.from("ID3fake"), { headers: { "content-type": "audio/mpeg" } }); }
    if (String(url) === "https://api.simli.ai/compose/token") { calls.push({ simli: JSON.parse(init.body), key: init.headers["x-simli-api-key"] }); return new Response(JSON.stringify({ session_token: "tok_123", warnings: [] })); }
    return real(url, init);
  };
  try {
    const t = await token("tts1", "tts@example.com");
    assert.equal((await call("POST", "/v1/mock/tts", { json: { text: "Hello" } })).status, 401);
    assert.equal((await call("POST", "/v1/mock/tts", { auth: t, json: { text: "Good morning." } })).status, 503, "no key yet");
    env.AZURE_SPEECH_KEY = "az-test"; env.TTS_CHARS_PER_DAY = "48";
    const a = await call("POST", "/v1/mock/tts", { auth: t, json: { text: "Good morning. Please sit down.", voice: "f" } });
    assert.equal(a.status, 200); assert.equal(a.headers.get("content-type"), "audio/mpeg"); assert.equal(a.headers.get("x-jaemi-cache"), "miss");
    assert.match(calls[0].ssml, /<voice name="en-GB-SoniaNeural">Good morning\. Please sit down\.<\/voice>/); assert.equal(calls[0].h["ocp-apim-subscription-key"], "az-test");
    assert.equal(calls[0].h["x-microsoft-outputformat"], "audio-24khz-48kbitrate-mono-mp3");
    // slower take: SSML prosody, cached separately; bad rate refused
    assert.equal((await call("POST", "/v1/mock/tts", { auth: t, json: { text: "Sit down.", voice: "m", rate: "-10%" } })).headers.get("x-jaemi-cache"), "miss");
    assert.match(calls[1].ssml, /<voice name="en-GB-RyanNeural"><prosody rate="-10%">Sit down\.<\/prosody><\/voice>/); calls.splice(1, 1);
    assert.equal((await call("POST", "/v1/mock/tts", { auth: t, json: { text: "Sit down.", rate: "+50%" } })).body.error, "bad_rate");
    assert.equal((await call("POST", "/v1/mock/tts", { auth: t, json: { text: "<b>&</b>" } })).status, 200); assert.match(calls.at(-1).ssml, /&lt;b&gt;&amp;&lt;\/b&gt;/); calls.pop();
    const b = await call("POST", "/v1/mock/tts", { auth: t, json: { text: "Good morning.  Please sit down.", voice: "f" } });
    assert.equal(b.headers.get("x-jaemi-cache"), "hit"); assert.equal(calls.length, 1, "repeated line comes from the cache");
    const c = await call("POST", "/v1/mock/tts", { auth: t, json: { text: "Tell me about your favourite festival." } });
    assert.equal(c.status, 429); assert.equal(c.body.error, "tts_daily_limit");
    env.TTS_CHARS_PER_DAY = "3000"; env.TTS_CHARS_PER_MONTH = "50";
    const d = await call("POST", "/v1/mock/tts", { auth: t, json: { text: "Tell me about your favourite festival." } });
    assert.equal(d.status, 429); assert.equal(d.body.error, "tts_monthly_limit");
    assert.equal((await call("POST", "/v1/mock/tts", { auth: t, json: { text: "x".repeat(700) } })).status, 400);
    // Simli: off by default, owner switches on, key never reaches the browser
    env.SIMLI_API_KEY = "simli-secret"; env.SIMLI_FACE_M = "face-m"; env.SIMLI_FACE_F = "face-f";
    const off = await call("POST", "/v1/mock/simli-session", { auth: t, json: { voice: "m" } });
    assert.equal(off.status, 503); assert.equal(off.body.error, "simli_off");
    assert.equal((await A("PUT", "/v1/admin/features", { simli_enabled: true })).body.simli_enabled, true);
    const on = await call("POST", "/v1/mock/simli-session", { auth: t, json: { voice: "m" } });
    assert.equal(on.status, 200); assert.equal(on.body.session_token, "tok_123"); assert.equal(on.body.face, "face-m");
    assert.ok(!JSON.stringify(on.body).includes("simli-secret")); assert.equal(calls.at(-1).key, "simli-secret");
    await call("POST", "/v1/mock/simli-session", { auth: t, json: {} });
    assert.equal((await call("POST", "/v1/mock/simli-session", { auth: t, json: {} })).body.error, "simli_daily_limit");
    await A("PUT", "/v1/admin/features", { simli_enabled: false });
    assert.equal((await A("GET", "/v1/admin/audit?type=settings.changed&target=simli_enabled")).body.events.length, 2);
  } finally { globalThis.fetch = real; for (const k of ["AZURE_SPEECH_KEY", "TTS_CHARS_PER_DAY", "TTS_CHARS_PER_MONTH", "SIMLI_API_KEY", "SIMLI_FACE_M", "SIMLI_FACE_F"]) delete env[k]; }
});

test("usage warnings: one alert at 70% and one at 80% of the monthly TTS cap, never twice", async () => {
  const real = globalThis.fetch; globalThis.hooks = [];
  globalThis.fetch = async (url, init) => String(url).includes(".tts.speech.microsoft.com/") ? new Response(Buffer.from("ID3")) : real(url, init);
  env.AZURE_SPEECH_KEY = "az-test"; env.TTS_CHARS_PER_MONTH = "1000"; env.TTS_CHARS_PER_DAY = "100000"; env.REPORT_WEBHOOK_URL = "https://hooks.example/alerts";
  const used = (await A("GET", "/v1/admin/setup")).body.media.tts.used; // earlier test used some of this month
  try {
    const t = await token("tts2", "tts2@example.com");
    assert.equal((await A("PUT", "/v1/admin/features", { alert_email_to: "owner@example.com" })).body.alert_email_to, "owner@example.com");
    let i = 0; const say = (len) => call("POST", "/v1/mock/tts", { auth: t, json: { text: String(i++).padEnd(len, "a") } });
    await say(400); await say(250 - used); assert.equal(globalThis.hooks.length, 0);
    await say(60); assert.equal(globalThis.hooks.length, 1); assert.match(globalThis.hooks[0].text, /70%/);
    await say(20); assert.equal(globalThis.hooks.length, 1, "no repeat inside the same band");
    await say(80); assert.equal(globalThis.hooks.length, 2, JSON.stringify(globalThis.hooks.map(h => h.text))); assert.match(globalThis.hooks[1].text, /80%/);
    await say(50); assert.equal(globalThis.hooks.length, 2);
    const s = (await A("GET", "/v1/admin/setup")).body.media;
    assert.ok(s.tts.pct >= 80); assert.equal(s.alert_email_to, "owner@example.com");
    const ev = (await A("GET", "/v1/admin/audit?type=usage.alert")).body.events;
    assert.equal(ev.filter(e => e.target === "tts").length, 2);
  } finally { globalThis.fetch = real; for (const k of ["AZURE_SPEECH_KEY", "TTS_CHARS_PER_MONTH", "TTS_CHARS_PER_DAY", "REPORT_WEBHOOK_URL"]) delete env[k]; }
});

test("lesson voice: no sign-in, only lines whose hash is in the course allowlist, cached", async () => {
  const calls = []; const real = globalThis.fetch;
  const ok = "I've lived in the UK for three years.";
  globalThis.fetch = async (url, init) => {
    url = String(url);
    if (url === "https://jaemispace.com/lab/b1-speak/voice-ok.json") return new Response(JSON.stringify([sha256hex(ok)]));
    if (url === "https://uksouth.tts.speech.microsoft.com/cognitiveservices/v1") { calls.push(init.body); return new Response(Buffer.from("ID3fake"), { headers: { "content-type": "audio/mpeg" } }); }
    return real(url, init);
  };
  try {
    env.AZURE_SPEECH_KEY = "az-test"; env.TTS_CHARS_PER_MONTH = "300000";
    const ua = { "user-agent": "Mozilla/5.0 (Macintosh) Safari/605" };
    const no = await call("GET", "/v1/voice?v=m&t=" + encodeURIComponent("Say something rude."), { headers: ua });
    assert.equal(no.status, 403); assert.equal(no.body.error, "not_a_course_line"); assert.equal(calls.length, 0);
    const a = await call("GET", "/v1/voice?v=f&t=" + encodeURIComponent(ok), { headers: ua });
    assert.equal(a.status, 200); assert.equal(a.headers.get("content-type"), "audio/mpeg"); assert.match(calls[0], /SoniaNeural/);
    const b = await call("GET", "/v1/voice?v=f&t=" + encodeURIComponent(ok), { headers: ua });
    assert.equal(b.headers.get("x-jaemi-cache"), "hit"); assert.equal(calls.length, 1);
  } finally { globalThis.fetch = real; }
});

test("reviewer flag: an admin grant noted 'reviewer' (claimed by email) shows reviewer:true in /v1/me; others don't", async () => {
  await A("POST", "/v1/admin/grant", { email: "rev1@example.com", courses: ["b1"], expires: new Date(Date.now() + 5 * 86400e3).toISOString(), note: "Outside reviewer (Jamie)" });
  const t = await token("rev1", "rev1@example.com");
  const m = (await call("GET", "/v1/me", { auth: t })).body;
  assert.equal(m.reviewer, true); assert.deepEqual(m.flags, ["reviewer"]); assert.equal(m.courses.b1, true);
  await A("POST", "/v1/admin/grant", { uid: "plain1", courses: ["b1"], note: "family" });
  assert.equal((await call("GET", "/v1/me", { auth: await token("plain1", "plain1@example.com") })).body.reviewer, false);
});

test("reviewer tick: before sign-up, after sign-up, mixed-case email, turn off; Look up shows on/off; unverified email can't claim it", async () => {
  // ticked before the person has ever signed in: saved by email, claimed at first verified sign-in
  const g = (await A("POST", "/v1/admin/grant", { email: "Tick.Rev@Example.com", courses: ["b1", "driving"], note: "Jamie bar raiser", reviewer: true })).body;
  assert.equal(g.reviewer, true); assert.equal(g.pending, true);
  assert.equal((await A("GET", "/v1/admin/customer?email=tick.rev@example.com")).body.reviewer.on, true);
  // someone signing up with that address but not confirming it gets nothing
  assert.equal((await call("GET", "/v1/me", { auth: await token("fake", "tick.rev@example.com", { email_verified: false }) })).body.reviewer, false);
  const t = await token("tickrev", "tick.rev@example.com");
  const m = (await call("GET", "/v1/me", { auth: t })).body;
  assert.equal(m.reviewer, true); assert.deepEqual(m.flags, ["reviewer"]); assert.equal(m.courses.b1, true); assert.equal(m.courses.driving, true);
  const c = (await A("GET", "/v1/admin/customer?uid=tickrev")).body;
  assert.equal(c.reviewer.on, true); assert.equal(c.reviewer.via, "tick");
  // a second, plain grant later doesn't switch it off
  await A("POST", "/v1/admin/grant", { email: "tick.rev@example.com", courses: ["b2"], note: "more" });
  assert.equal((await call("GET", "/v1/me", { auth: t })).body.reviewer, true);
  // Turn off from Look up
  const off = (await A("POST", "/v1/admin/reviewer", { uid: "tickrev", on: false })).body;
  assert.equal(off.reviewer, false);
  assert.equal((await call("GET", "/v1/me", { auth: t })).body.reviewer, false);
  assert.equal((await A("GET", "/v1/admin/customer?uid=tickrev")).body.reviewer.on, false);
  // and on again for an existing member, straight away
  assert.equal((await A("POST", "/v1/admin/reviewer", { email: "TICK.REV@example.com", on: true })).body.reviewer, true);
  assert.equal((await call("GET", "/v1/me", { auth: t })).body.reviewer, true);
  // old note-word grants: shown as on, and Turn off really turns them off
  await A("POST", "/v1/admin/grant", { uid: "oldrev", courses: ["b1"], note: "Reviewer" });
  assert.equal((await A("GET", "/v1/admin/customer?uid=oldrev")).body.reviewer.via, "note");
  await A("POST", "/v1/admin/reviewer", { uid: "oldrev", on: false });
  assert.equal((await call("GET", "/v1/me", { auth: await token("oldrev", "old@example.com") })).body.reviewer, false);
});

test("signed in but email not confirmed: /v1/me says which access is waiting for the confirmation", async () => {
  await A("POST", "/v1/admin/grant", { email: "unconf@example.com", courses: ["b1"], reviewer: true });
  const m = (await call("GET", "/v1/me", { auth: await token("unconf", "unconf@example.com", { email_verified: false }) })).body;
  assert.deepEqual(m.waiting_for_email_confirm, ["b1"]); assert.equal(m.courses.b1, undefined); assert.equal(m.reviewer, false);
  const ok = (await call("GET", "/v1/me", { auth: await token("unconf", "unconf@example.com") })).body;
  assert.equal(ok.courses.b1, true); assert.equal(ok.reviewer, true); assert.deepEqual(ok.waiting_for_email_confirm, []);
});

test("config reviewer (by hash): switched on at first verified sign-in, once; Turn off in admin sticks; unverified never", async () => {
  const { sha256hex } = await import("../src/sha256.js");
  env.REVIEWER_EMAIL_SHA256 = "abc, " + sha256hex("jaemi-reviewer|cfg.rev@example.com");
  try {
    assert.equal((await call("GET", "/v1/me", { auth: await token("cfgx", "cfg.rev@example.com", { email_verified: false }) })).body.reviewer, false);
    const t = await token("cfgrev", "Cfg.Rev@example.com");
    assert.equal((await call("GET", "/v1/me", { auth: t })).body.reviewer, true);
    assert.equal((await A("GET", "/v1/admin/customer?uid=cfgrev")).body.reviewer.on, true);
    await A("POST", "/v1/admin/reviewer", { uid: "cfgrev", on: false });
    assert.equal((await call("GET", "/v1/me", { auth: t })).body.reviewer, false, "turn off sticks");
    assert.equal((await call("GET", "/v1/me", { auth: await token("other9", "other9@example.com") })).body.reviewer, false);
  } finally { delete env.REVIEWER_EMAIL_SHA256; }
});

test("reviewer courses: a reviewer opens driving's paid files with no grant; B1 still needs a grant; others refused", async () => {
  env.REVIEWER_COURSES = "driving";
  try {
    await A("PUT", "/v1/admin/content/driving/ep3.json", "{\"ok\":1}");
    await A("POST", "/v1/admin/grant", { email: "rc.rev@example.com", courses: ["b2"], reviewer: true });
    const t = await token("rcrev", "rc.rev@example.com");
    const m = (await call("GET", "/v1/me", { auth: t })).body;
    assert.equal(m.reviewer, true); assert.equal(m.courses.driving, true); assert.equal(m.courses.b1, undefined);
    assert.equal((await call("GET", "/v1/content/driving/ep3.json", { auth: t })).status, 200);
    assert.equal((await call("GET", "/v1/content/driving/ep3.json", { auth: await token("rcno", "rc.no@example.com") })).status, 402);
  } finally { delete env.REVIEWER_COURSES; }
});
