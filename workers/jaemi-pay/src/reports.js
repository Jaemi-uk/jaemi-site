// Reports: on demand (admin), on a schedule (Cron), and the nightly check that the ledger matches Stripe.
//
// - summary: sales, discounts, refunds, net, by product / site / promo / day, disputes, members, AI use.
// - reconcile: every paid Jaemi checkout in Stripe for the period must be in the ledger with the same
//   amount, and every order's refunds must match Stripe's. Missing orders and refunds are repaired
//   automatically (the repair is in the audit log), anything else is flagged as a problem.
//
// Delivery of scheduled reports: saved in the ledger (admin > Reports), plus, when set up,
// a chat webhook (secret REPORT_WEBHOOK_URL: Slack, Discord, Google Chat or Teams incoming webhook)
// and/or email (send_email binding REPORT_EMAIL + the "email to" address in admin).

import { ledger } from "./ledger.js";

export const DEFAULT_SCHEDULES = [
  { id: "s1", kind: "reconcile", every: "daily", site: "*", enabled: true, deliver: false },
  { id: "s2", kind: "summary", every: "daily", site: "*", enabled: true, deliver: false },
  { id: "s3", kind: "summary", every: "weekly", site: "*", enabled: true, deliver: true },
  { id: "s4", kind: "summary", every: "monthly", site: "*", enabled: true, deliver: true },
];

const day0 = (d) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

// Named periods, in UTC. "yesterday", "last-week" (Mon–Sun), "last-month", "today", "week-to-date", "month-to-date", "year-to-date", "last-30-days"
export function periodOf(name, now) {
  const t = day0(now), D = 864e5, dow = (t.getUTCDay() + 6) % 7; // Monday = 0
  const mk = (from, to, label) => ({ from: new Date(from).toISOString(), to: new Date(to).toISOString(), label });
  const ymd = (x) => new Date(x).toISOString().slice(0, 10);
  switch (name) {
    case "today": return mk(+t, +t + D, ymd(t));
    case "yesterday": return mk(+t - D, +t, ymd(+t - D));
    case "week-to-date": return mk(+t - dow * D, +now, "wtd-" + ymd(+t - dow * D));
    case "last-week": { const s = +t - (dow + 7) * D; return mk(s, s + 7 * D, "week-" + ymd(s)); }
    case "month-to-date": { const s = Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), 1); return mk(s, +now, "mtd-" + ymd(s).slice(0, 7)); }
    case "last-month": { const s = Date.UTC(t.getUTCFullYear(), t.getUTCMonth() - 1, 1), e = Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), 1); return mk(s, e, ymd(s).slice(0, 7)); }
    case "year-to-date": { const s = Date.UTC(t.getUTCFullYear(), 0, 1); return mk(s, +now, "ytd-" + t.getUTCFullYear()); }
    case "last-30-days": return mk(+now - 30 * D, +now, "30d-" + ymd(now));
    default: throw Object.assign(new Error("Unknown period."), { status: 400, code: "bad_period" });
  }
}

const SCHEDULE_PERIOD = { daily: "yesterday", weekly: "last-week", monthly: "last-month" };
const isDue = (every, now) => every === "daily" || (every === "weekly" && now.getUTCDay() === 1) || (every === "monthly" && now.getUTCDate() === 1);

export async function runSchedules(env, deps, now) {
  const L = ledger(env);
  const list = (await L.getSetting({ k: "report_schedules" })) || DEFAULT_SCHEDULES;
  const done = [];
  for (const s of list) {
    if (s.enabled === false || !isDue(s.every, now)) continue;
    const per = periodOf(SCHEDULE_PERIOD[s.every], now);
    if (await L.hasReport({ kind: s.kind, period: per.label, site: s.site || "*" })) continue; // already made (Cron retries are safe)
    try {
      const r = await runReport(env, deps, { kind: s.kind, site: s.site || "*", ...per, by: "schedule:" + s.id, save: true, fix: s.kind === "reconcile" });
      const problems = s.kind === "reconcile" && r.data.problems.length > 0;
      if (s.deliver !== false || problems) await deliver(env, deps, r);
      done.push({ id: s.id, report: r.id });
    } catch (e) {
      console.error("schedule", s.id, e && e.stack || e);
      await L.log({ actor: "schedule:" + s.id, type: "report.failed", target: s.kind, data: { period: per.label, error: String(e && e.message || e).slice(0, 300) } });
    }
  }
  return done;
}

export async function runReport(env, deps, o) {
  const L = ledger(env);
  const data = o.kind === "reconcile" ? await reconcile(env, deps, o) : await L.summary({ from: o.from, to: o.to, site: o.site });
  const out = { kind: o.kind, period: o.label, site: o.site || "*", from: o.from, to: o.to, data };
  if (o.save) out.id = (await L.saveReport({ kind: o.kind, period: o.label, site: o.site || "*", by: o.by, data: { ...data, from: o.from, to: o.to } })).id;
  return out;
}

// Compare Stripe with the ledger for checkouts created in [from, to).
export async function reconcile(env, deps, o) {
  const L = ledger(env), problems = [], fixed = [];
  const from = Math.floor(Date.parse(o.from) / 1000), to = Math.floor(Date.parse(o.to) / 1000);
  const sessions = []; let after = null, pages = 0;
  do {
    const r = await deps.stripe(env, "GET", `/checkout/sessions?limit=100&created[gte]=${from}&created[lt]=${to}${after ? "&starting_after=" + after : ""}`);
    sessions.push(...r.data); after = r.has_more && r.data.length ? r.data[r.data.length - 1].id : null;
  } while (after && ++pages < 50);
  const ours = sessions.filter((s) => (s.client_reference_id || (s.metadata && s.metadata.uid)) && s.metadata && s.metadata.courses && deps.paidStatus(s));
  const inLedger = new Map((await L.ordersBetween({ from: new Date(from * 1000).toISOString(), to: new Date(to * 1000).toISOString() })).map((x) => [x.id, x]));
  for (const s of ours) {
    let row = inLedger.get(s.id);
    inLedger.delete(s.id);
    if (!row) {
      const known = (await L.order({ id: s.id })).order; // recorded, but under another date
      if (known) row = known;
      else if (o.fix) { await deps.applySession(env, s, "reconcile"); fixed.push({ order: s.id, what: "missing order added from Stripe", amount: s.amount_total }); continue; }
      else { problems.push({ order: s.id, what: "paid in Stripe but missing in the ledger", amount: s.amount_total }); continue; }
    }
    if (row.total !== s.amount_total) problems.push({ order: s.id, what: `amount differs: ledger ${row.total}, Stripe ${s.amount_total}` });
    if (s.payment_intent && s.amount_total > 0) {
      const rl = await deps.stripe(env, "GET", "/refunds?limit=100&payment_intent=" + encodeURIComponent(s.payment_intent));
      const stripeRefunded = rl.data.filter((r) => r.status !== "failed" && r.status !== "canceled").reduce((a, r) => a + r.amount, 0);
      if (stripeRefunded !== row.refunded) {
        if (o.fix) {
          await L.syncRefunds({ order_id: s.id, refunds: rl.data.map((r) => ({ id: r.id, amount: r.amount, status: r.status, reason: r.reason, created: new Date(r.created * 1000).toISOString() })) });
          const after2 = (await L.order({ id: s.id })).order;
          if (after2.refunded === stripeRefunded) fixed.push({ order: s.id, what: `refunds updated to match Stripe (${row.refunded} → ${stripeRefunded})` });
          else problems.push({ order: s.id, what: `refunds differ: ledger ${after2.refunded}, Stripe ${stripeRefunded}` });
        } else problems.push({ order: s.id, what: `refunds differ: ledger ${row.refunded}, Stripe ${stripeRefunded}` });
      }
    }
  }
  for (const [id] of inLedger) problems.push({ order: id, what: "in the ledger but not a paid Stripe checkout in this period" });
  return { checked: ours.length, stripe_sessions: sessions.length, ok: problems.length === 0, problems, fixed };
}

/* ---------------- delivery ---------------- */

export function reportText(r, fmt) {
  const d = r.data || {}, lines = [];
  if (r.kind === "reconcile") {
    lines.push(`Jaemi Pay check against Stripe, ${r.period}: ${d.ok ? "all correct ✅" : d.problems.length + " problem(s) ⚠️"}`, `Checked ${d.checked} paid checkouts.` + (d.fixed && d.fixed.length ? ` Repaired ${d.fixed.length}.` : ""));
    for (const p of (d.problems || []).slice(0, 10)) lines.push(`• ${p.order}: ${p.what}`);
  } else {
    lines.push(`Jaemi Pay report ${r.period}${r.site && r.site !== "*" ? " (" + r.site + ")" : ""}`);
    if (!(d.totals || []).length) lines.push("No sales.");
    for (const t of d.totals || []) lines.push(`${t.orders} orders · collected ${fmt(t.collected, t.currency)} · discounts ${fmt(t.discounts, t.currency)} · refunds ${fmt(t.refunds, t.currency)} · net ${fmt(t.net, t.currency)}`);
    for (const p of (d.by_product || []).slice(0, 6)) lines.push(`• ${p.product}: ${p.orders} × = ${fmt(p.collected, p.currency)}`);
    lines.push(`New members: ${d.new_members}. Open disputes: ${(d.open_disputes || []).length}.`);
    const ai = (d.ai || []).reduce((a, x) => ({ calls: a.calls + x.calls, cost: a.cost + x.cost_micros }), { calls: 0, cost: 0 });
    if (ai.calls) lines.push(`AI calls: ${ai.calls}${ai.cost ? ` (about $${(ai.cost / 1e6).toFixed(2)})` : ""}.`);
  }
  lines.push("Details: https://jaemispace.com/lab/admin/#reports");
  return lines.join("\n");
}

export async function deliver(env, deps, r) {
  const text = reportText(r, deps.fmtMoney), L = ledger(env), sent = [];
  if (env.REPORT_WEBHOOK_URL) {
    try {
      const res = await fetch(String(env.REPORT_WEBHOOK_URL).trim(), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, content: text }) });
      sent.push({ to: "webhook", ok: res.ok, status: res.status });
    } catch (e) { sent.push({ to: "webhook", ok: false, error: String(e.message).slice(0, 100) }); }
  }
  const to = await L.getSetting({ k: "report_email_to" });
  if (env.REPORT_EMAIL && to) {
    try {
      const { EmailMessage } = await import("cloudflare:email");
      const from = env.REPORT_EMAIL_FROM || "reports@jaemispace.com";
      const raw = [`From: Jaemi Pay <${from}>`, `To: ${to}`, `Subject: ${text.split("\n")[0]}`, `Message-ID: <${crypto.randomUUID()}@jaemispace.com>`, `Date: ${new Date().toUTCString()}`, "MIME-Version: 1.0", "Content-Type: text/plain; charset=utf-8", "", text].join("\r\n");
      await env.REPORT_EMAIL.send(new EmailMessage(from, to, raw));
      sent.push({ to: "email", ok: true });
    } catch (e) { sent.push({ to: "email", ok: false, error: String(e.message).slice(0, 100) }); }
  }
  if (sent.length) await L.log({ actor: "system", type: "report.delivered", target: "report:" + r.id, data: { sent } });
  return sent;
}

/* ---------------- CSV ---------------- */
export function toCsv(rows) {
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const cell = (v) => { if (v == null) return ""; if (typeof v === "number") return String(v); let s = typeof v === "object" ? JSON.stringify(v) : String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return "\ufeff" + [cols.join(","), ...rows.map((r) => cols.map((c) => cell(r[c])).join(","))].join("\r\n");
}
