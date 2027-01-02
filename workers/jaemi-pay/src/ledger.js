// The Jaemi Pay ledger: one Cloudflare Durable Object with its own SQLite database.
//
// It is the single source of truth for orders, refunds, disputes, subscriptions, who can open which
// course (entitlements), staff accounts, usage counters, saved reports and the audit log.
//
// Why a Durable Object: every request to it runs one at a time, and every operation below is fully
// synchronous SQL, so each one is atomic. Two webhooks for the same payment, or a webhook racing the
// learner's own "confirm" call, can never double-count or half-apply. (KV, used before, is eventually
// consistent and has no transactions.)
//
// The audit log is append-only and hash-chained: each event stores the SHA-256 of the previous event's
// hash plus its own content, so any later edit or deletion of a row breaks the chain (GET admin/audit/verify).
//
// The Worker talks to it with POST {op, args} (see call() at the bottom); in tests the same class runs on
// Node's built-in SQLite.

import { sha256hex } from "./sha256.js";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS events (seq INTEGER PRIMARY KEY, at TEXT NOT NULL, actor TEXT NOT NULL, type TEXT NOT NULL, site TEXT, target TEXT, data TEXT, ip TEXT, prev TEXT NOT NULL, hash TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ev_type ON events(type, seq);
CREATE INDEX IF NOT EXISTS ev_target ON events(target, seq);
CREATE INDEX IF NOT EXISTS ev_at ON events(at);
CREATE TABLE IF NOT EXISTS stripe_events (id TEXT PRIMARY KEY, type TEXT, at TEXT);
CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, site TEXT, uid TEXT, email TEXT, customer TEXT, product TEXT, courses TEXT, mode TEXT,
  currency TEXT, subtotal INTEGER NOT NULL DEFAULT 0, discount INTEGER NOT NULL DEFAULT 0, tax INTEGER NOT NULL DEFAULT 0, total INTEGER NOT NULL DEFAULT 0,
  refunded INTEGER NOT NULL DEFAULT 0, promo TEXT, pi TEXT, sub TEXT, status TEXT NOT NULL, dispute TEXT, livemode INTEGER, created TEXT NOT NULL, updated TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ord_uid ON orders(uid);
CREATE INDEX IF NOT EXISTS ord_email ON orders(email);
CREATE INDEX IF NOT EXISTS ord_pi ON orders(pi);
CREATE INDEX IF NOT EXISTS ord_created ON orders(created);
CREATE TABLE IF NOT EXISTS refunds (id TEXT PRIMARY KEY, order_id TEXT NOT NULL, amount INTEGER NOT NULL, currency TEXT, reason TEXT, status TEXT, actor TEXT, access TEXT, created TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ref_order ON refunds(order_id);
CREATE INDEX IF NOT EXISTS ref_created ON refunds(created);
CREATE TABLE IF NOT EXISTS disputes (id TEXT PRIMARY KEY, order_id TEXT, amount INTEGER, currency TEXT, reason TEXT, status TEXT, due_by TEXT, created TEXT NOT NULL, updated TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS subs (id TEXT PRIMARY KEY, uid TEXT, email TEXT, site TEXT, product TEXT, courses TEXT, status TEXT, period_end TEXT, cancel_at_end INTEGER DEFAULT 0, created TEXT NOT NULL, updated TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS ents (id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT, email TEXT, course TEXT NOT NULL, source TEXT NOT NULL, granted TEXT NOT NULL,
  expires TEXT, revoked TEXT, suspended TEXT, note TEXT, actor TEXT, UNIQUE(source, course));
CREATE INDEX IF NOT EXISTS ent_uid ON ents(uid);
CREATE INDEX IF NOT EXISTS ent_email ON ents(email);
CREATE TABLE IF NOT EXISTS members (uid TEXT PRIMARY KEY, email TEXT, first_seen TEXT, last_seen TEXT);
CREATE INDEX IF NOT EXISTS mem_email ON members(email);
CREATE TABLE IF NOT EXISTS counters (k TEXT PRIMARY KEY, n INTEGER NOT NULL, exp TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS mock_admit (id TEXT PRIMARY KEY, pass TEXT NOT NULL, out TEXT NOT NULL, exp TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS rate_hits (k TEXT NOT NULL, t INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS mock_pin (mk TEXT PRIMARY KEY, spec TEXT NOT NULL, exp TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS req_once (k TEXT PRIMARY KEY, state TEXT NOT NULL, out TEXT, t INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS mock_open (mk TEXT PRIMARY KEY, uid TEXT NOT NULL, pass_key TEXT, t INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS mock_fail (mk TEXT PRIMARY KEY, uid TEXT NOT NULL, pass_key TEXT, t INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS rate_hits_k ON rate_hits (k, t);
CREATE TABLE IF NOT EXISTS ai_calls (day TEXT, tier TEXT, kind TEXT, provider TEXT, model TEXT, ok INTEGER, calls INTEGER, tok_in INTEGER, tok_out INTEGER, cost_micros INTEGER, ms INTEGER,
  PRIMARY KEY(day, tier, kind, provider, model, ok));
CREATE TABLE IF NOT EXISTS staff (id TEXT PRIMARY KEY, name TEXT, role TEXT, token_hash TEXT UNIQUE, created TEXT, revoked TEXT, last_used TEXT);
CREATE TABLE IF NOT EXISTS reports (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT, period TEXT, site TEXT, created TEXT, by TEXT, data TEXT);
CREATE TABLE IF NOT EXISTS idem (k TEXT PRIMARY KEY, at TEXT, body TEXT);
CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT, updated TEXT, by TEXT);
CREATE TABLE IF NOT EXISTS blocks (uid TEXT PRIMARY KEY, at TEXT NOT NULL, actor TEXT, reason TEXT);
CREATE TABLE IF NOT EXISTS usage (uid TEXT NOT NULL, course TEXT NOT NULL, kind TEXT NOT NULL, item TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY (uid, course, kind, item));
CREATE TABLE IF NOT EXISTS notify (uid TEXT NOT NULL, email TEXT NOT NULL, course TEXT NOT NULL, lang TEXT, at TEXT NOT NULL, PRIMARY KEY (uid, course));
CREATE TABLE IF NOT EXISTS notify_test (uid TEXT NOT NULL, email TEXT NOT NULL, course TEXT NOT NULL, lang TEXT, at TEXT NOT NULL, PRIMARY KEY (uid, course));
CREATE TABLE IF NOT EXISTS reviewers (k TEXT PRIMARY KEY, uid TEXT, email TEXT, added TEXT NOT NULL, actor TEXT);
CREATE TABLE IF NOT EXISTS hs_sync (ref TEXT PRIMARY KEY, note_id TEXT, contact_id TEXT, hash TEXT, at TEXT, err TEXT, tries INTEGER NOT NULL DEFAULT 0, next_at TEXT);
CREATE TABLE IF NOT EXISTS feedback (uid TEXT NOT NULL, course TEXT NOT NULL, kind TEXT NOT NULL, email TEXT, result TEXT, rating INTEGER, text TEXT, consent_quote INTEGER NOT NULL DEFAULT 0, consent_text TEXT, consent_at TEXT, lang TEXT, at TEXT NOT NULL, PRIMARY KEY (uid, course, kind));
`;

const iso = (t) => new Date(t).toISOString();
const J = (v) => (v == null ? null : JSON.stringify(v));
const P = (s, d = null) => { try { return s == null ? d : JSON.parse(s); } catch { return d; } };
const bad = (code, message, status = 400) => Object.assign(new Error(message), { status, code });
const asList = (c) => (Array.isArray(c) ? c : String(c || "").split(",")).map((x) => String(x).trim().toLowerCase()).filter(Boolean);
const GENESIS = "0".repeat(64);

// Unit amounts must be whole, non-negative numbers (Jamie 2 Jan 12:03): a bad value changes nothing.
const unitsOk = (n) => Number.isInteger(n) && n >= 0;
export class Ledger {
  constructor(ctx, env) {
    this.ctx = ctx; this.env = env; this.sql = ctx.storage.sql;
    this.now = () => Date.now();
    this.sql.exec(SCHEMA);
    // Added 23 Dec 2026: test-mode (UAT) orders, kept out of every money figure.
    if (!this.sql.exec("PRAGMA table_info(orders)").toArray().some((c) => c.name === "test")) this.sql.exec("ALTER TABLE orders ADD COLUMN test INTEGER NOT NULL DEFAULT 0");
    // Added 23 Dec 2026 (Jamie): the refund policy in force at purchase, e.g. "cancel:14" or "promise:5:2:0".
    if (!this.sql.exec("PRAGMA table_info(orders)").toArray().some((c) => c.name === "policy")) this.sql.exec("ALTER TABLE orders ADD COLUMN policy TEXT");
    if (!this.sql.exec("PRAGMA table_info(notify)").toArray().some((c) => c.name === "test")) this.sql.exec("ALTER TABLE notify ADD COLUMN test INTEGER NOT NULL DEFAULT 0");
    // Feedback saved before 31 Dec 22:00 has test = NULL (unknown) and is never copied to HubSpot (Jamie's review).
    if (!this.sql.exec("PRAGMA table_info(feedback)").toArray().some((c) => c.name === "test")) this.sql.exec("ALTER TABLE feedback ADD COLUMN test INTEGER");
    for (const c of ["email TEXT", "lease_at TEXT", "phase TEXT"]) if (!this.sql.exec("PRAGMA table_info(hs_sync)").toArray().some((x) => x.name === c.split(" ")[0])) this.sql.exec("ALTER TABLE hs_sync ADD COLUMN " + c);
    // Test requests live in their own table (Jamie 26 Dec 04:03): a tester request can never touch a real one. Move old ones once.
    this.sql.exec("INSERT OR IGNORE INTO notify_test (uid, email, course, lang, at) SELECT uid, email, course, lang, at FROM notify WHERE test = 1");
    this.sql.exec("DELETE FROM notify WHERE test = 1");
  }

  async fetch(req) {
    let op, args;
    try { ({ op, args } = await req.json()); } catch { return reply({ error: "bad_json" }, 400); }
    if (typeof op !== "string" || op.startsWith("_") || !OPS.has(op)) return reply({ error: "bad_op", message: "Unknown ledger op " + op }, 400);
    try {
      // One synchronous transaction per op: all of it happens, or none of it.
      const out = this.ctx.storage.transactionSync(() => this[op](args || {}));
      return reply({ ok: true, result: out === undefined ? null : out });
    } catch (e) {
      return reply({ error: e.code || "ledger_error", message: e.message, status: e.status || 500 }, e.status && e.status < 500 ? e.status : 500);
    }
  }

  /* ---------- small SQL helpers ---------- */
  all(q, ...b) { return this.sql.exec(q, ...b).toArray(); }
  one(q, ...b) { return this.all(q, ...b)[0] || null; }
  run(q, ...b) { return this.sql.exec(q, ...b).rowsWritten; }
  t() { return iso(this.now()); }

  /* ---------- audit log ---------- */
  _log(actor, type, target, data, extra = {}) {
    const last = this.one("SELECT seq, hash FROM events ORDER BY seq DESC LIMIT 1");
    const seq = last ? last.seq + 1 : 1, prev = last ? last.hash : GENESIS, at = this.t();
    const d = J(data) || "{}", a = String(actor || "system"), tg = target == null ? "" : String(target);
    const site = extra.site || "", ip = extra.ip || "";
    const hash = sha256hex([prev, seq, at, a, type, site, tg, d, ip].join("|"));
    this.run("INSERT INTO events (seq, at, actor, type, site, target, data, ip, prev, hash) VALUES (?,?,?,?,?,?,?,?,?,?)", seq, at, a, type, site, tg, d, ip, prev, hash);
    return seq;
  }
  log(a) { return { seq: this._log(a.actor, a.type, a.target, a.data, { site: a.site, ip: a.ip }) }; }

  events(a) {
    const w = [], b = [];
    if (a.type) { w.push("type LIKE ?"); b.push(String(a.type).replace(/\*$/, "%")); }
    if (a.target) { w.push("target = ?"); b.push(String(a.target)); }
    if (a.actor) { w.push("actor LIKE ?"); b.push(String(a.actor).replace(/\*$/, "%")); }
    if (a.site) { w.push("site = ?"); b.push(String(a.site)); }
    if (a.q) { w.push("(data LIKE ? OR target LIKE ? OR actor LIKE ?)"); const q = "%" + String(a.q) + "%"; b.push(q, q, q); }
    if (a.before) { w.push("seq < ?"); b.push(+a.before); }
    if (a.from) { w.push("at >= ?"); b.push(String(a.from)); }
    if (a.to) { w.push("at < ?"); b.push(String(a.to)); }
    const lim = Math.min(Math.max(+a.limit || 100, 1), 1000);
    const rows = this.all(`SELECT * FROM events ${w.length ? "WHERE " + w.join(" AND ") : ""} ORDER BY seq DESC LIMIT ${lim}`, ...b);
    return { events: rows.map((r) => ({ ...r, data: P(r.data, {}) })), next: rows.length === lim ? rows[rows.length - 1].seq : null };
  }

  verifyChain() {
    let prev = GENESIS, n = 0;
    for (const r of this.sql.exec("SELECT * FROM events ORDER BY seq")) {
      n++;
      if (r.prev !== prev || r.seq !== n) return { ok: false, count: n, broken_at: r.seq, reason: r.seq !== n ? "missing event before this one" : "previous hash does not match" };
      const h = sha256hex([r.prev, r.seq, r.at, r.actor, r.type, r.site, r.target, r.data, r.ip].join("|"));
      if (h !== r.hash) return { ok: false, count: n, broken_at: r.seq, reason: "event content was changed" };
      prev = r.hash;
    }
    return { ok: true, count: n, head: prev };
  }

  /* ---------- members and access ---------- */

  // Called on every /v1/me: remembers uid <-> email and hands over grants made by email before sign-up.
  seen(a) {
    const t = this.t(), em = a.email ? String(a.email).toLowerCase() : null;
    const m = this.one("SELECT * FROM members WHERE uid = ?", a.uid);
    if (!m) { this.run("INSERT INTO members (uid, email, first_seen, last_seen) VALUES (?,?,?,?)", a.uid, em, t, t); this._log("user:" + a.uid, "member.first_seen", a.uid, { email: em }); }
    else this.run("UPDATE members SET email = COALESCE(?, email), last_seen = ? WHERE uid = ?", em, t, a.uid);
    let claimed = 0;
    if (em && a.verified === true) {
      const rows = this.all("SELECT id, course FROM ents WHERE uid IS NULL AND email = ?", em);
      if (rows.length) {
        claimed = this.run("UPDATE ents SET uid = ? WHERE uid IS NULL AND email = ?", a.uid, em);
        this._log("user:" + a.uid, "access.claimed", a.uid, { email: em, courses: rows.map((r) => r.course) });
      }
      this.run("UPDATE reviewers SET uid = ? WHERE uid IS NULL AND email = ?", a.uid, em);
    }
    // access waiting for this email that can't be handed over until the address is confirmed
    const waiting = em && a.verified !== true ? this.all("SELECT DISTINCT course FROM ents WHERE uid IS NULL AND email = ? AND revoked IS NULL", em).map((r) => r.course) : [];
    return { ...this.access({ uid: a.uid }), claimed, waiting };
  }

  access(a) {
    const now = this.t();
    // paid_only: leave out free-beta enrolments (source beta:...), e.g. to pick the AI tier or to allow buying.
    const rows = this.all(`SELECT course, source, expires FROM ents WHERE uid = ? AND revoked IS NULL AND suspended IS NULL AND (expires IS NULL OR expires > ?)${a.paid_only ? " AND source NOT LIKE 'beta:%'" : ""}`, a.uid, now);
    const courses = {};
    for (const r of rows) { const c = courses[r.course]; if (!c || (c.expires && (!r.expires || r.expires > c.expires))) courses[r.course] = { source: r.source, expires: r.expires }; }
    return { uid: a.uid, courses, all: !!courses["*"] };
  }

  // A reviewer (admin > Give access > "Reviewer" tick): turns on test tools (typed answers) on course pages.
  // Kept by email and/or uid in its own table, so it doesn't depend on any access row. Older grants whose note
  // contains "reviewer" still count. An email-only entry counts only for a signed-in, verified email.
  isReviewer(a) { return this.reviewer(a).on; }
  reviewer(a) {
    const em = a.email ? String(a.email).toLowerCase().trim() : null, uid = a.uid || null;
    const row = (uid && this.one("SELECT * FROM reviewers WHERE uid = ?", uid)) || (em && (a.verified !== false) && this.one("SELECT * FROM reviewers WHERE email = ?", em));
    if (row) return { on: true, via: "tick", since: row.added };
    const note = uid && this.one("SELECT granted FROM ents WHERE uid = ? AND source LIKE 'grant:%' AND revoked IS NULL AND suspended IS NULL AND (expires IS NULL OR expires > ?) AND lower(COALESCE(note,'')) LIKE '%reviewer%'", uid, this.t());
    if (note) return { on: true, via: "note", since: note.granted };
    return { on: false };
  }
  // Reviewers named in the Worker config by hash (REVIEWER_EMAIL_SHA256): switched on once, at their first verified
  // sign-in, then managed in admin like any other (Turn off sticks). {uid, email, hash}
  seedReviewer(a) {
    const k = "reviewer-seed:" + a.hash;
    if (this.one("SELECT 1 x FROM meta WHERE k = ?", k)) return { seeded: false };
    this.run("INSERT INTO meta (k, v) VALUES (?, ?)", k, this.t());
    this.setReviewer({ uid: a.uid, email: a.email, on: true, actor: "system:config" });
    return { seeded: true };
  }
  // {uid?|email?, on: true|false, actor}
  setReviewer(a) {
    const em = a.email ? String(a.email).toLowerCase().trim() : null;
    const uid = a.uid || this._uidFor(em);
    if (!uid && !em) throw bad("no_user", "Give an email or uid.");
    if (a.on) this.run("INSERT INTO reviewers (k, uid, email, added, actor) VALUES (?,?,?,?,?) ON CONFLICT(k) DO UPDATE SET uid = COALESCE(excluded.uid, reviewers.uid), email = COALESCE(excluded.email, reviewers.email)", uid || "email:" + em, uid, em, this.t(), a.actor || null);
    else {
      this.run("DELETE FROM reviewers WHERE uid = ? OR email = ?", uid || "-", em || "-");
      // switching off also clears the old note word, so "off" really means off
      if (uid) this.run("UPDATE ents SET note = trim(replace(replace(replace(note, 'reviewer', ''), 'Reviewer', ''), 'REVIEWER', '')) WHERE uid = ? AND source LIKE 'grant:%' AND lower(COALESCE(note,'')) LIKE '%reviewer%'", uid);
      if (em) this.run("UPDATE ents SET note = trim(replace(replace(replace(note, 'reviewer', ''), 'Reviewer', ''), 'REVIEWER', '')) WHERE uid IS NULL AND email = ? AND source LIKE 'grant:%' AND lower(COALESCE(note,'')) LIKE '%reviewer%'", em);
    }
    this._log(a.actor, a.on ? "reviewer.on" : "reviewer.off", uid || em, { email: em }, { ip: a.ip });
    return { ok: true, uid, email: em, reviewer: this.reviewer({ uid, email: em }).on, pending: !uid };
  }
  has(a) { const x = this.access(a); return !!(x.all || x.courses[a.course]); }

  _grantRows(uid, email, courses, source, expires, note, actor) {
    const t = this.t(); let n = 0;
    for (const c of courses) n += this.run("INSERT OR IGNORE INTO ents (uid, email, course, source, granted, expires, note, actor) VALUES (?,?,?,?,?,?,?,?)", uid || null, email || null, c, source, t, expires || null, note || null, actor || null);
    return n;
  }

  // Free-beta enrolment: access to the course until the beta ends, no payment. One row per learner and course.
  enrolBeta(a) {
    if (!a.uid || !a.course || !(Date.parse(a.until) > this.now())) throw bad("bad_enrol", "uid, course and a future end date needed.");
    const src = "beta:" + a.uid, exp = iso(Date.parse(a.until)), t = this.t();
    const cur = this.one("SELECT id, expires, revoked FROM ents WHERE source = ? AND course = ?", src, a.course);
    if (cur && !cur.revoked && cur.expires >= exp) return { ok: true, already: true, until: cur.expires };
    if (cur && cur.revoked) throw bad("enrol_removed", "Your access to this course was removed. Please contact us.", 403);
    if (cur) this.run("UPDATE ents SET expires = ? WHERE id = ?", exp, cur.id);
    else this.run("INSERT INTO ents (uid, email, course, source, granted, expires, note, actor) VALUES (?,?,?,?,?,?,?,?)", a.uid, a.email || null, a.course, src, t, exp, "free beta", "user:" + a.uid);
    this._log("user:" + a.uid, "enrol.free_beta", a.uid, { course: a.course, until: exp, email: a.email || null }, { ip: a.ip, site: a.site });
    return { ok: true, already: false, until: exp };
  }
  // Free places (Jaemi 26 Dec): the full course for good, for the first `limit` learners. One place per account and
  // per email; the Durable Object runs one call at a time, so two learners can never take the last place together.
  // Testers get a "place-test:" row that isn't counted (and is removed with the other test access before launch).
  // Who touched B1 since a time (Jaemi 1 Jan 01:14): paid lesson opens (usage), mock/feedback/enrol events, last seen.
  b1Recent(a) {
    const since = String(a.since), M = new Map(), put = (uid, k, t) => { if (!uid) return; const r = M.get(uid) || { uid }; if (!r[k] || r[k] < t) r[k] = t; M.set(uid, r); };
    for (const r of this.all("SELECT uid, MAX(at) t FROM usage WHERE course = 'b1' AND at >= ? GROUP BY uid", since)) put(r.uid, "lesson_open", r.t);
    for (const r of this.all("SELECT actor, MAX(at) t FROM events WHERE at >= ? AND actor LIKE 'user:%' AND (type LIKE 'mock.%' OR type LIKE 'feedback.%' OR type LIKE 'enrol.%') GROUP BY actor", since)) put(String(r.actor).slice(5), "mock_or_enrol", r.t);
    for (const r of this.all("SELECT uid, last_seen t FROM members WHERE last_seen >= ?", since)) put(r.uid, "seen_any_jaemi_page", r.t);
    for (const r of M.values()) r.test = this.isReviewer({ uid: r.uid, email: (this.one("SELECT email FROM members WHERE uid = ?", r.uid) || {}).email || null });
    for (const r of M.values()) r.b1_place = !!this.one("SELECT 1 x FROM ents WHERE uid = ? AND course = 'b1' AND revoked IS NULL AND source LIKE 'place:%'", r.uid);
    return [...M.values()];
  }
  // Reopen check (1 Jan): places claimed, mocks stopped by our side still waiting to be given back, given back in 24h.
  b1Check() {
    const since = new Date(Date.now() - 86400000).toISOString();
    return { places_claimed: this.one("SELECT COUNT(*) n FROM ents WHERE course = 'b1' AND source LIKE 'place:%' AND revoked IS NULL").n,
      mocks_waiting_give_back: this.one("SELECT COUNT(*) n FROM mock_fail").n,
      mocks_given_back_24h: this.one("SELECT COUNT(*) n FROM events WHERE type = 'mock.not_counted' AND at >= ?", since).n };
  }
  placesUsed(a) { return { n: this.one("SELECT COUNT(*) n FROM ents WHERE course = ? AND source LIKE 'place:%' AND revoked IS NULL", String(a.course || "")).n }; }
  claimPlace(a) {
    if (!a.uid || !a.course || !(a.limit > 0)) throw bad("bad_enrol", "uid, course and a number of places needed.");
    const email = a.email ? String(a.email).toLowerCase().trim() : null;
    const q = "SELECT source, revoked FROM ents WHERE course = ? AND (source = ? OR source = ?" + (email ? " OR (source LIKE 'place:%' AND email = ?)" : "") + ")";
    const rows = this.all(q, a.course, "place:" + a.uid, "place-test:" + a.uid, ...(email ? [email] : []));
    const used = () => this.placesUsed(a).n, left = () => Math.max(0, a.limit - used());
    if (rows.some((r) => !r.revoked)) return { ok: true, already: true, left: left() };
    if (rows.some((r) => r.revoked && r.source.startsWith("place:"))) throw bad("enrol_removed", "Your access to this course was removed. Please contact us.", 403);
    if (!a.tester && used() >= a.limit) { this._log("user:" + a.uid, "enrol.place_full", a.uid, { course: a.course }, { ip: a.ip }); return { ok: false, full: true, left: 0 }; }
    const src = (a.tester ? "place-test:" : "place:") + a.uid;
    if (rows.some((r) => r.source === src)) this.run("UPDATE ents SET revoked = NULL, granted = ? WHERE source = ? AND course = ?", this.t(), src, a.course); // a tester trying again
    else this.run("INSERT INTO ents (uid, email, course, source, granted, expires, note, actor) VALUES (?,?,?,?,?,?,?,?)", a.uid, email, a.course, src, this.t(), null, a.tester ? "free place (tester, not counted)" : "free place", "user:" + a.uid);
    const n = used();
    this._log("user:" + a.uid, a.tester ? "enrol.place_tester" : "enrol.free_place", a.uid, { course: a.course, email, place: a.tester ? null : n, of: a.limit }, { ip: a.ip });
    return { ok: true, already: false, left: Math.max(0, a.limit - n), place: a.tester ? null : n };
  }
  // "Tell me when it goes on sale" (26 Dec): a member's own request, one email about that course, then deleted.
  // Real requests in notify; tester-link requests in notify_test. Each call names its list (test true/false), so the
  // same account can have both and neither ever changes or deletes the other.
  notifyOn(a) {
    if (!a.uid || !a.email || !a.course) throw bad("bad_notify", "uid, email and course needed.");
    const T = a.test ? "notify_test" : "notify";
    const had = this.one(`SELECT 1 x FROM ${T} WHERE uid = ? AND course = ?`, a.uid, a.course);
    this.run(`INSERT INTO ${T} (uid, email, course, lang, at) VALUES (?,?,?,?,?) ON CONFLICT(uid, course) DO UPDATE SET email = excluded.email, lang = excluded.lang`, a.uid, String(a.email).toLowerCase(), a.course, a.lang === "zh" ? "zh" : "en", this.t());
    if (!had) this._log("user:" + a.uid, a.test ? "notify.on_test" : "notify.on", a.uid, { course: a.course, lang: a.lang === "zh" ? "zh" : "en", test: !!a.test }, { ip: a.ip });
    return { ok: true, on: true };
  }
  notifyOff(a) { const n = this.run(`DELETE FROM ${a.test ? "notify_test" : "notify"} WHERE uid = ? AND course = ?`, String(a.uid || ""), String(a.course || "")); if (n) this._log(a.actor || "user:" + a.uid, a.test ? "notify.off_test" : "notify.off", a.uid, { course: a.course }, { ip: a.ip }); return { ok: true, on: false }; }
  notifyGet(a) { return { on: !!this.one(`SELECT 1 x FROM ${a.test ? "notify_test" : "notify"} WHERE uid = ? AND course = ?`, String(a.uid || ""), String(a.course || "")) }; }
  /* ---------- learner feedback (B1 31 Dec, Jaemi's yes): one per kind per learner, an edit replaces it ---------- */
  feedbackSet(a) {
    const t = this.t(), had = this.one("SELECT consent_quote, consent_at FROM feedback WHERE uid = ? AND course = ? AND kind = ?", a.uid, a.course, a.kind);
    const cAt = a.consent_quote ? (had && had.consent_quote ? had.consent_at : t) : null;
    this.run("INSERT OR REPLACE INTO feedback (uid, course, kind, email, result, rating, text, consent_quote, consent_text, consent_at, lang, at, test) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
      a.uid, a.course, a.kind, a.email || null, a.result || null, a.rating || null, a.text || null, a.consent_quote ? 1 : 0, a.consent_quote ? a.consent_text : null, cAt, a.lang, t, a.test ? 1 : 0);
    this._log("user:" + a.uid, had ? "feedback.edited" : "feedback.added", a.uid, { course: a.course, kind: a.kind, consent_quote: !!a.consent_quote }, { ip: a.ip });
    return { ok: true, saved: this.feedbackMine(a).items.find((x) => x.kind === a.kind) };
  }
  feedbackDel(a) {
    const n = this.run("DELETE FROM feedback WHERE uid = ? AND course = ? AND kind = ?", a.uid, a.course, a.kind);
    if (n) this._log("user:" + a.uid, "feedback.deleted", a.uid, { course: a.course, kind: a.kind }, { ip: a.ip });
    return { ok: true, deleted: n > 0 };
  }
  feedbackMine(a) {
    return { items: this.all("SELECT kind, result, rating, text, consent_quote, consent_text, consent_at, lang, at FROM feedback WHERE uid = ? AND course = ? ORDER BY at DESC", a.uid, a.course).map((r) => ({ ...r, consent_quote: !!r.consent_quote })) };
  }
  feedbackList(a) {
    const rows = this.all("SELECT course, kind, email, result, rating, text, consent_quote, consent_text, consent_at, lang, at FROM feedback" + (a.course ? " WHERE course = ?" : "") + " ORDER BY at DESC LIMIT 2000", ...(a.course ? [a.course] : []));
    return { count: rows.length, items: rows.map((r) => ({ ...r, rating_means: r.rating ? ({ mock: "Confidence for real test", exam: "Mock vs real test", l2: "Lessons 1-2 helpful" }[r.kind] || "Rating") : null, consent_quote: !!r.consent_quote })) };
  }
  /* ---------- HubSpot copy (Jaemi 31 Dec 20:46: all customer information goes through HubSpot) ----------
     The ledger stays the master. hsPlan() works out what each learner's HubSpot record should show (one note per
     record) and what changed since the last copy; the Worker's cron sends it and reports back with hsDone/hsFail.
     Only records from `since` on. Test-link records and test orders are never copied. */
  _hsWanted(since) {
    const W = new Map(), C = (x) => ({ b1: "UK B1 speaking", driving: "Driving theory", b2: "UK B2 speaking" }[x] || x);
    for (const f of this.all("SELECT * FROM feedback WHERE at >= ? AND test = 0", since)) { // genuine members only; test/reviewer/unknown never
      const K = { exam: "Exam result", l2: "After Lesson 2", mock: "After a mock" }[f.kind] || f.kind, R = { passed: "Passed", not_yet: "Not passed yet", not_taken: "Not taken yet" };
      W.set(`fb:${f.uid}:${f.course}:${f.kind}`, { email: f.email, ts: f.at, body: [`Feedback (${C(f.course)}): ${K}`, f.result && `Result: ${R[f.result] || f.result}`, f.rating && `${{ mock: "Confidence for real test", exam: "Mock vs real test", l2: "Lessons 1-2 helpful" }[f.kind] || "Rating"}: ${f.rating}/5`, f.text && `Their words: "${f.text}"`,
        f.consent_quote ? `May quote: YES (agreed ${String(f.consent_at || "").slice(0, 16).replace("T", " ")} UTC to: "${f.consent_text}")` : "May quote: NO", `Language: ${f.lang || "en"}`] });
    }
    for (const e of this.all("SELECT e.id, e.uid, e.course, e.granted, e.revoked, COALESCE(e.email, m.email) email FROM ents e LEFT JOIN members m ON m.uid = e.uid WHERE e.source LIKE 'place:%' AND e.granted >= ?", since))
      W.set("place:" + e.id, { email: e.email, ts: e.granted, body: [`Free place: ${C(e.course)}`, `Claimed ${String(e.granted).slice(0, 16).replace("T", " ")} UTC`, e.revoked ? `Access removed ${String(e.revoked).slice(0, 10)}` : "Access: active"] });
    for (const n of this.all("SELECT * FROM notify WHERE at >= ? AND COALESCE(test, 0) = 0", since))
      W.set(`notify:${n.uid}:${n.course}`, { email: n.email, ts: n.at, body: [`Asked: email me when ${C(n.course)} goes on sale`, `Language: ${n.lang || "en"}`, "One email when sales open, then the request is deleted."] });
    for (const o of this.all("SELECT * FROM orders WHERE created >= ? AND COALESCE(test, 0) = 0 AND COALESCE(livemode, 1) = 1", since)) {
      const m = (v) => (o.currency || "gbp").toUpperCase() + " " + ((v | 0) / 100).toFixed(2);
      W.set("order:" + o.id, { email: o.email, ts: o.created, body: [`Purchase: ${o.product || o.courses || ""}`, `Paid ${m(o.total)}` + (o.discount ? ` (discount ${m(o.discount)}${o.promo ? ", code " + o.promo : ""})` : ""), `Status: ${o.status}` + (o.refunded ? `, refunded ${m(o.refunded)}` : ""), `Order ${o.id}`] });
    }
    for (const [k, v] of W) { if (!v.email) { W.delete(k); continue; } v.email = String(v.email).toLowerCase(); v.body.push(this._hsMark(k)); v.body = v.body.filter(Boolean).join("\n"); v.hash = sha256hex(String(v.email).toLowerCase() + "|" + v.body); }
    return W;
  }
  // Each planned item is leased for 4 minutes, so two overlapping runs never work on the same record.
  // A saved contact or note id is reused only while the record's email is the one it was copied under; if the email
  // changed, the old note (ours, by its id) is deleted and a new one goes to the contact of the current email.
  hsPlan(a) {
    const since = String(a.since || "9999"), now = this.t(), W = this._hsWanted(since), up = [], gone = [], lease = iso(this.now() + 4 * 60000);
    const S = new Map(this.all("SELECT * FROM hs_sync").map((r) => [r.ref, r])), busy = (s) => s && ((s.next_at && s.next_at > now) || (s.lease_at && s.lease_at > now));
    for (const [ref, v] of W) {
      const s = S.get(ref); if (s && s.hash === v.hash && s.note_id && s.email === v.email) continue; if (busy(s)) continue;
      const same = !!(s && s.email === v.email), unsure = !!(s && !s.note_id && s.phase === "creating" && s.contact_id); // a create whose answer was lost
      up.push({ ref, email: v.email, body: v.body, ts: v.ts, hash: v.hash, note_id: same ? s.note_id : null, contact_id: same ? s.contact_id : null, old_note: s && !same && s.note_id ? s.note_id : null,
        old_find: !same && unsure ? { contact_id: s.contact_id, mark: this._hsMark(ref) } : null, creating: same && unsure });
    }
    // Gone records: delete our note by its id; if the create answer was lost, look for the note by its ref line on that
    // same contact first (Jamie 31 Dec 23:03), so nothing is left behind.
    for (const [ref, s] of S) if (!W.has(ref) && !busy(s) && (s.note_id || (s.phase === "creating" && s.contact_id))) gone.push({ ref, note_id: s.note_id || null, find: s.note_id ? null : { contact_id: s.contact_id, mark: this._hsMark(ref) } });
    for (const [ref, s] of S) if (!W.has(ref) && !s.note_id && !(s.phase === "creating" && s.contact_id) && !busy(s)) this.run("DELETE FROM hs_sync WHERE ref = ?", ref);
    const lim = Math.max(1, a.limit | 0 || 40), out = { up: up.slice(0, lim), gone: gone.slice(0, lim), waiting: up.length + gone.length };
    if (a.lease !== false) for (const x of [...out.up, ...out.gone]) this.run("INSERT INTO hs_sync (ref, lease_at, at) VALUES (?,?,?) ON CONFLICT(ref) DO UPDATE SET lease_at = excluded.lease_at", x.ref, lease, now);
    return out;
  }
  // Written just before a note is created: if the answer is lost (timeout), the next run looks for the note by its
  // "Jaemi ref" line on that same contact before creating another, so there are no duplicates.
  _hsMark(ref) { return "Jaemi ref: " + sha256hex(ref).slice(0, 12); }
  hsMark(a) { this.run("UPDATE hs_sync SET phase = 'creating', contact_id = ?, email = ?, note_id = NULL WHERE ref = ?", String(a.contact_id), a.email, a.ref); return { ok: true }; }
  hsDone(a) {
    if (a.gone) { this.run("DELETE FROM hs_sync WHERE ref = ?", a.ref); return { ok: true }; }
    this.run("INSERT INTO hs_sync (ref, note_id, contact_id, hash, at, err, tries, next_at, email, lease_at, phase) VALUES (?,?,?,?,?,NULL,0,NULL,?,NULL,NULL) ON CONFLICT(ref) DO UPDATE SET note_id = excluded.note_id, contact_id = excluded.contact_id, hash = excluded.hash, at = excluded.at, err = NULL, tries = 0, next_at = NULL, email = excluded.email, lease_at = NULL, phase = NULL",
      a.ref, String(a.note_id), a.contact_id ? String(a.contact_id) : null, a.hash, this.t(), a.email || null);
    return { ok: true };
  }
  hsFail(a) {
    const s = this.one("SELECT tries FROM hs_sync WHERE ref = ?", a.ref), n = (s ? s.tries : 0) + 1, wait = Math.min(24 * 60, 5 * 2 ** Math.min(n, 9)) * 60000;
    this.run("INSERT INTO hs_sync (ref, err, tries, next_at, at) VALUES (?,?,?,?,?) ON CONFLICT(ref) DO UPDATE SET err = excluded.err, tries = excluded.tries, next_at = excluded.next_at, lease_at = NULL",
      a.ref, String(a.err || "").slice(0, 300), n, iso(this.now() + wait), this.t());
    return { ok: true, tries: n };
  }
  hsMetaGet() { const r = this.one("SELECT v FROM meta WHERE k = 'hs_check'"); return r ? JSON.parse(r.v) : null; }
  hsMetaSet(a) { this.run("INSERT INTO meta (k, v) VALUES ('hs_check', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", JSON.stringify(a.v)); return { ok: true }; }
  hsCounts() { return { copied: this.one("SELECT COUNT(*) n FROM hs_sync WHERE note_id IS NOT NULL AND err IS NULL").n, retrying: this.one("SELECT COUNT(*) n FROM hs_sync WHERE err IS NOT NULL").n }; }
  hsStatus(a) {
    const since = String(a.since || "9999"), W = this._hsWanted(since), p = this.hsPlan({ since, limit: 1, lease: false });
    const failed = this.all("SELECT ref, err, tries, at FROM hs_sync WHERE err IS NOT NULL ORDER BY at DESC LIMIT 10");
    const older = { feedback: this.one("SELECT COUNT(*) n FROM feedback WHERE at < ? OR test IS NULL", since).n, test_feedback_never: this.one("SELECT COUNT(*) n FROM feedback WHERE test = 1").n, places: this.one("SELECT COUNT(*) n FROM ents WHERE source LIKE 'place:%' AND granted < ?", since).n,
      notify: this.one("SELECT COUNT(*) n FROM notify WHERE at < ?", since).n, orders: this.one("SELECT COUNT(*) n FROM orders WHERE created < ? AND COALESCE(test, 0) = 0 AND COALESCE(livemode, 1) = 1", since).n };
    return { since, records: W.size, copied: this.one("SELECT COUNT(*) n FROM hs_sync WHERE note_id IS NOT NULL AND err IS NULL").n, waiting: p.waiting, failed, older_not_copied: older, last: (this.one("SELECT MAX(at) t FROM hs_sync WHERE err IS NULL") || {}).t || null };
  }
  notifyList(a) {
    const rows = this.all("SELECT email, lang, at FROM notify WHERE course = ? ORDER BY at", String(a.course || ""));
    const tests = this.all("SELECT email, lang, at FROM notify_test WHERE course = ? ORDER BY at", String(a.course || ""));
    return { course: a.course, count: rows.length, people: rows, test_count: tests.length, test_people: tests };
  }
  notifyClearTest(a) { const n = this.run("DELETE FROM notify_test"); this._log(a.actor, "notify.test_cleared", "test list", { rows: n }, { ip: a.ip }); return { ok: true, removed: n }; }
  enrolments(a) {
    const from = a.from || "0000", rows = this.all("SELECT course, COUNT(*) n, SUM(CASE WHEN expires > ? THEN 1 ELSE 0 END) active FROM ents WHERE source LIKE 'beta:%' AND revoked IS NULL AND granted >= ? GROUP BY course", this.t(), from);
    return { enrolments: rows };
  }

  _uidFor(email) { const m = email && this.one("SELECT uid FROM members WHERE email = ? ORDER BY last_seen DESC LIMIT 1", email); return m ? m.uid : null; }

  // Admin grant: {uid | email, courses, expires?, note, actor}. Works before the person signs up.
  grant(a) {
    const courses = asList(a.courses); if (!courses.length) throw bad("bad_courses", "courses: e.g. [\"b1\"] or [\"*\"].");
    const email = a.email ? String(a.email).toLowerCase().trim() : null;
    const uid = a.uid || this._uidFor(email);
    if (!uid && !email) throw bad("no_user", "Give an email or uid.");
    if (a.expires && !(Date.parse(a.expires) > this.now())) throw bad("bad_date", "expires must be a future date.");
    const exp = a.expires ? iso(Date.parse(a.expires)) : null;
    const seq = this._log(a.actor, "access.granted", uid || email, { email, courses, expires: exp, note: a.note || "" }, { ip: a.ip });
    this._grantRows(uid, email, courses, "grant:" + seq, exp, a.note, a.actor);
    if (a.reviewer === true || a.reviewer === false) this.setReviewer({ uid, email, on: a.reviewer, actor: a.actor, ip: a.ip });
    return { ok: true, uid, email, courses, expires: exp, pending: !uid, reviewer: this.reviewer({ uid, email }).on, message: uid ? "Access given." : "Saved. Access starts when this email signs in to Jaemi Member." };
  }

  // Admin revoke: removes every active source of these courses (orders, grants, subscriptions).
  // Has this member paid real money (not a test order) for this course and not been fully refunded?
  liveOrderFor(a) { return !!this.one("SELECT 1 x FROM orders WHERE uid = ? AND test = 0 AND status != 'refunded' AND (',' || courses || ',') LIKE ?", String(a.uid || ""), "%," + String(a.course || "") + ",%"); }

  clearTestAccess(a) {
    const n = this.run("UPDATE ents SET revoked = ?, note = COALESCE(note,'') || ' | revoked: test access cleared' WHERE revoked IS NULL AND (source IN (SELECT 'order:' || id FROM orders WHERE test = 1) OR source LIKE 'place-test:%')", this.t());
    const nt = this.run("DELETE FROM notify_test");
    this._log(a.actor, "uat.cleared", "test access", { rows: n, test_notify: nt }, { ip: a.ip });
    return { ok: true, removed: n };
  }

  revoke(a) {
    const courses = asList(a.courses); if (!courses.length) throw bad("bad_courses", "courses: e.g. [\"b1\"].");
    const email = a.email ? String(a.email).toLowerCase().trim() : null;
    const uid = a.uid || this._uidFor(email);
    if (!uid && !email) throw bad("no_user", "Give an email or uid.");
    const t = this.t(), marks = courses.map(() => "?").join(",");
    const n = uid
      ? this.run(`UPDATE ents SET revoked = ?, note = COALESCE(note,'') || ? WHERE uid = ? AND course IN (${marks}) AND revoked IS NULL`, t, " | revoked: " + (a.note || ""), uid, ...courses)
      : this.run(`UPDATE ents SET revoked = ? WHERE uid IS NULL AND email = ? AND course IN (${marks}) AND revoked IS NULL`, t, email, ...courses);
    this._log(a.actor, "access.revoked", uid || email, { email, courses, rows: n, note: a.note || "" }, { ip: a.ip });
    return { ok: true, uid, email, courses, removed: n };
  }

  /* ---------- orders ---------- */

  // Records a paid Checkout Session once, whoever reports it first (learner's confirm call, webhook, reconciliation).
  recordOrder(o) {
    if (!/^cs_/.test(o.id || "")) throw bad("bad_order", "Order id must be a Checkout Session id.");
    const courses = asList(o.courses); if (!o.uid || !courses.length) throw bad("bad_order", "Order needs uid and courses.");
    const t = this.t();
    const n = this.run(`INSERT OR IGNORE INTO orders (id, site, uid, email, customer, product, courses, mode, currency, subtotal, discount, tax, total, promo, pi, sub, status, livemode, test, policy, created, updated)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, o.id, o.site || "education", o.uid, o.email ? String(o.email).toLowerCase() : null, o.customer || null, o.product || null, courses.join(","), o.mode || "payment",
      (o.currency || "gbp").toLowerCase(), o.subtotal | 0, o.discount | 0, o.tax | 0, o.total | 0, o.promo || null, o.pi || null, o.sub || null, "paid", o.livemode ? 1 : 0, o.test ? 1 : 0, /^(cancel|promise|none)[:\w]{0,30}$/.test(o.policy || "") ? o.policy : null, o.created || t, t);
    if (!n) return { created: false, order: this.order({ id: o.id }).order };
    const exp = o.sub ? null : null; // subscriptions get their own rows (sub:<id>) with an end date
    if (!o.sub) this._grantRows(o.uid, o.email, courses, "order:" + o.id, exp, o.product, o.via || "stripe");
    this._log(o.via || "stripe", "order.paid", o.id, { uid: o.uid, email: o.email || null, product: o.product, courses, total: o.total | 0, discount: o.discount | 0, currency: o.currency, promo: o.promo || null, site: o.site || "education" }, { site: o.site || "education" });
    return { created: true, order: this.order({ id: o.id }).order };
  }

  order(a) {
    const o = this.one("SELECT * FROM orders WHERE id = ?", String(a.id || ""));
    if (!o) return { order: null };
    return { order: o, refunds: this.all("SELECT * FROM refunds WHERE order_id = ? ORDER BY created", o.id), disputes: this.all("SELECT * FROM disputes WHERE order_id = ?", o.id),
      access: this.all("SELECT course, source, expires, revoked, suspended FROM ents WHERE source IN (?, ?)", "order:" + o.id, "sub:" + (o.sub || "-")),
      timeline: this.all("SELECT seq, at, actor, type, data FROM events WHERE target = ? ORDER BY seq", o.id).map((r) => ({ ...r, data: P(r.data, {}) })) };
  }

  orderByPi(a) { return this.one("SELECT * FROM orders WHERE pi = ?", String(a.pi || "")); }

  orders(a) {
    const w = [], b = [];
    if (a.q) { const q = "%" + String(a.q).toLowerCase() + "%"; w.push("(lower(email) LIKE ? OR id LIKE ? OR uid LIKE ? OR product LIKE ? OR pi LIKE ?)"); b.push(q, q, q, q, q); }
    if (a.status) { w.push("status = ?"); b.push(a.status); }
    if (a.disputed) w.push("dispute IS NOT NULL");
    if (a.site) { w.push("site = ?"); b.push(a.site); }
    if (a.product) { w.push("product = ?"); b.push(a.product); }
    if (a.uid) { w.push("uid = ?"); b.push(a.uid); }
    if (a.from) { w.push("created >= ?"); b.push(a.from); }
    if (a.to) { w.push("created < ?"); b.push(a.to); }
    const lim = Math.min(Math.max(+a.limit || 50, 1), 500), off = Math.max(+a.offset || 0, 0);
    const where = w.length ? "WHERE " + w.join(" AND ") : "";
    return { total: this.one(`SELECT COUNT(*) n FROM orders ${where}`, ...b).n, orders: this.all(`SELECT * FROM orders ${where} ORDER BY created DESC LIMIT ${lim} OFFSET ${off}`, ...b) };
  }

  /* ---------- refunds ---------- */

  // A refund we made (admin or the learner's own money-back request), recorded with Stripe's refund id.
  // removeAccess: "auto" (full refund removes it, partial keeps it), "yes" or "no".
  refund(a) {
    const o = this.one("SELECT * FROM orders WHERE id = ?", a.order_id);
    if (!o) throw bad("not_found", "No such order.", 404);
    const amt = a.amount | 0;
    if (amt < 0 || amt > o.total - o.refunded) throw bad("bad_amount", `Refund must be between £0 and what is left (${o.total - o.refunded}p).`);
    const rid = a.refund_id || (amt === 0 ? "free_" + o.id + "_" + (this.one("SELECT COUNT(*) n FROM refunds WHERE order_id = ?", o.id).n + 1) : null);
    if (!rid) throw bad("no_refund_id", "Missing Stripe refund id.");
    const fresh = this.run("INSERT OR IGNORE INTO refunds (id, order_id, amount, currency, reason, status, actor, access, created) VALUES (?,?,?,?,?,?,?,?,?)",
      rid, o.id, amt, o.currency, a.reason || "requested_by_customer", a.status || "succeeded", a.actor || "system", a.remove_access || "auto", this.t());
    if (!fresh) return { duplicate: true, ...this.order({ id: o.id }) };
    return this._afterRefund(o, a.actor, a.remove_access || "auto", rid, amt, a.reason, a.ip);
  }

  _afterRefund(o, actor, policy, rid, amt, reason, ip) {
    const refunded = this.one("SELECT COALESCE(SUM(amount),0) s FROM refunds WHERE order_id = ? AND status != 'failed'", o.id).s;
    const full = refunded >= o.total;
    const status = full ? "refunded" : refunded > 0 ? "partially_refunded" : o.status;
    this.run("UPDATE orders SET refunded = ?, status = ?, updated = ? WHERE id = ?", refunded, status, this.t(), o.id);
    const remove = policy === "yes" || (policy === "auto" && full);
    if (remove) this.run("UPDATE ents SET revoked = ? WHERE source = ? AND revoked IS NULL", this.t(), "order:" + o.id);
    this._log(actor || "stripe", "order.refunded", o.id, { refund: rid, amount: amt, refunded_total: refunded, full, access_removed: remove, reason: reason || "" }, { site: o.site, ip });
    return { ok: true, full, access_removed: remove, ...this.order({ id: o.id }) };
  }

  // charge.refunded from Stripe (dashboard refunds included): make our refunds match Stripe's list exactly.
  syncRefunds(a) {
    const o = a.order_id ? this.one("SELECT * FROM orders WHERE id = ?", a.order_id) : this.one("SELECT * FROM orders WHERE pi = ?", a.pi || "");
    if (!o) return { ok: false, unknown: true };
    let changed = 0, last = null;
    for (const r of a.refunds || []) {
      const ex = this.one("SELECT * FROM refunds WHERE id = ?", r.id);
      if (!ex) { this.run("INSERT INTO refunds (id, order_id, amount, currency, reason, status, actor, access, created) VALUES (?,?,?,?,?,?,?,?,?)", r.id, o.id, r.amount | 0, o.currency, r.reason || "stripe", r.status || "succeeded", "stripe", "auto", r.created || this.t()); changed++; last = r; }
      else if (ex.status !== (r.status || "succeeded")) { this.run("UPDATE refunds SET status = ? WHERE id = ?", r.status, r.id); changed++; last = r; }
    }
    if (!changed) return { ok: true, changed: 0 };
    return this._afterRefund(o, "stripe", "auto", last.id, last.amount | 0, "stripe:" + (last.reason || "refund"));
  }

  /* ---------- disputes (chargebacks) ---------- */

  // Upsert from charge.dispute.* events. Opening suspends access; won restores it; lost removes it.
  dispute(a) {
    const o = a.order_id ? this.one("SELECT * FROM orders WHERE id = ?", a.order_id) : this.one("SELECT * FROM orders WHERE pi = ?", a.pi || "");
    const t = this.t(), ex = this.one("SELECT * FROM disputes WHERE id = ?", a.id);
    if (ex && ex.status === a.status) return { ok: true, unchanged: true };
    if (ex) this.run("UPDATE disputes SET status = ?, due_by = COALESCE(?, due_by), updated = ? WHERE id = ?", a.status, a.due_by || null, t, a.id);
    else this.run("INSERT INTO disputes (id, order_id, amount, currency, reason, status, due_by, created, updated) VALUES (?,?,?,?,?,?,?,?,?)", a.id, o ? o.id : null, a.amount | 0, a.currency || null, a.reason || null, a.status, a.due_by || null, t, t);
    if (o) {
      this.run("UPDATE orders SET dispute = ?, updated = ? WHERE id = ?", a.status, t, o.id);
      const src = "order:" + o.id;
      if (a.status === "won" || a.status === "warning_closed") this.run("UPDATE ents SET suspended = NULL WHERE source = ? AND suspended = ?", src, a.id);
      else if (a.status === "lost") this.run("UPDATE ents SET revoked = ?, suspended = NULL WHERE source = ? AND revoked IS NULL", t, src);
      else this.run("UPDATE ents SET suspended = ? WHERE source = ? AND revoked IS NULL AND suspended IS NULL", a.id, src);
    }
    this._log("stripe", "dispute." + a.status, o ? o.id : a.id, { dispute: a.id, amount: a.amount | 0, reason: a.reason || null, due_by: a.due_by || null }, { site: o ? o.site : "" });
    return { ok: true, order: o ? o.id : null };
  }

  disputesList() { return { disputes: this.all("SELECT d.*, o.email, o.product FROM disputes d LEFT JOIN orders o ON o.id = d.order_id ORDER BY d.created DESC LIMIT 200") }; }

  /* ---------- subscriptions ---------- */

  // Upsert from checkout (mode subscription) and customer.subscription.* / invoice.* events.
  // Access runs to the end of the paid period plus a grace period while Stripe retries a failed card.
  sub(a) {
    const t = this.t(), ex = this.one("SELECT * FROM subs WHERE id = ?", a.id);
    const courses = asList(a.courses || (ex && ex.courses)); const uid = a.uid || (ex && ex.uid);
    if (!uid) return { ok: false, unknown: true };
    const graceDays = a.grace_days == null ? 3 : +a.grace_days;
    const end = a.period_end ? iso(Date.parse(a.period_end) + graceDays * 864e5) : null;
    if (ex) this.run("UPDATE subs SET status = ?, period_end = COALESCE(?, period_end), cancel_at_end = ?, updated = ? WHERE id = ?", a.status, a.period_end || null, a.cancel_at_end ? 1 : 0, t, a.id);
    else this.run("INSERT INTO subs (id, uid, email, site, product, courses, status, period_end, cancel_at_end, created, updated) VALUES (?,?,?,?,?,?,?,?,?,?,?)", a.id, uid, a.email || null, a.site || "education", a.product || null, courses.join(","), a.status, a.period_end || null, a.cancel_at_end ? 1 : 0, t, t);
    const src = "sub:" + a.id;
    const live = ["active", "trialing", "past_due"].includes(a.status);
    if (live) {
      this._grantRows(uid, a.email, courses, src, end, a.product, "stripe");
      if (end) this.run("UPDATE ents SET expires = ?, revoked = NULL WHERE source = ?", end, src);
    } else this.run("UPDATE ents SET expires = ? WHERE source = ? AND (expires IS NULL OR expires > ?)", t, src, t);
    if (!ex || ex.status !== a.status || (a.period_end && ex.period_end !== a.period_end) || (!!ex.cancel_at_end !== !!a.cancel_at_end))
      this._log("stripe", "subscription." + a.status, a.id, { uid, courses, period_end: a.period_end || null, cancel_at_end: !!a.cancel_at_end, note: a.note || "" }, { site: a.site || (ex && ex.site) || "" });
    return { ok: true };
  }

  subsList(a) { return { subscriptions: this.all(`SELECT * FROM subs ${a.status ? "WHERE status = ?" : ""} ORDER BY updated DESC LIMIT 500`, ...(a.status ? [a.status] : [])) }; }
  subGet(a) { return this.one("SELECT * FROM subs WHERE id = ?", a.id); }

  /* ---------- customers ---------- */

  customer(a) {
    const email = a.email ? String(a.email).toLowerCase().trim() : null;
    const uid = a.uid || this._uidFor(email);
    const ents = this.all("SELECT * FROM ents WHERE " + (uid ? "uid = ? OR (uid IS NULL AND email = ?)" : "uid IS NULL AND email = ?") + " ORDER BY granted DESC", ...(uid ? [uid, email || ""] : [email || ""]));
    return {
      found: !!uid, uid, email: email || (uid && (this.one("SELECT email FROM members WHERE uid = ?", uid) || {}).email) || null,
      member: uid ? this.one("SELECT * FROM members WHERE uid = ?", uid) : null,
      access: uid ? this.access({ uid }) : null, ents,
      orders: this.all("SELECT * FROM orders WHERE " + (uid ? "uid = ?" : "email = ?") + " ORDER BY created DESC", uid || email || ""),
      subscriptions: uid ? this.all("SELECT * FROM subs WHERE uid = ?", uid) : [],
      usage: uid ? this.all("SELECT course, kind, item, at FROM usage WHERE uid = ? ORDER BY at DESC LIMIT 200", uid) : [],
      reviewer: this.reviewer({ uid, email }),
      events: this.all("SELECT seq, at, actor, type, target, data FROM events WHERE target IN (?, ?) OR data LIKE ? ORDER BY seq DESC LIMIT 100", uid || "-", email || "-", email ? "%" + email + "%" : "-").map((r) => ({ ...r, data: P(r.data, {}) })),
    };
  }

  members(a) {
    const q = a.q ? "%" + String(a.q).toLowerCase() + "%" : null;
    return { members: this.all(`SELECT m.*, (SELECT COUNT(*) FROM orders o WHERE o.uid = m.uid) orders FROM members m ${q ? "WHERE lower(m.email) LIKE ? OR m.uid LIKE ?" : ""} ORDER BY last_seen DESC LIMIT 200`, ...(q ? [q, q] : [])) };
  }

  /* ---------- Stripe event de-duplication ---------- */
  stripeSeen(a) { return !!this.one("SELECT 1 x FROM stripe_events WHERE id = ?", a.id); }
  stripeDone(a) { this.run("INSERT OR IGNORE INTO stripe_events (id, type, at) VALUES (?,?,?)", a.id, a.type, this.t()); return true; }

  /* ---------- counters (hard caps for AI use) ---------- */

  // Atomically add `amount` (default 1) to a counter unless that would pass the limit. {key, limit, amount, ttl_s}
  take(a) {
    const t = this.t();
    if (Math.random() < 0.01) this.run("DELETE FROM counters WHERE exp < ?", t);
    const c = this.one("SELECT n, exp FROM counters WHERE k = ?", a.key);
    const n = c && c.exp > t ? c.n : 0, add = Math.max(1, a.amount | 0);
    if (n + add > a.limit) return { ok: false, n, limit: a.limit };
    this.run("INSERT INTO counters (k, n, exp) VALUES (?,?,?) ON CONFLICT(k) DO UPDATE SET n = excluded.n, exp = CASE WHEN counters.exp > ? THEN counters.exp ELSE excluded.exp END", a.key, n + add, iso(this.now() + (a.ttl_s || 86400) * 1000), t);
    return { ok: true, n: n + add, limit: a.limit };
  }
  // Give back `amount` (default 1) to a counter, never below 0 (an abandoned mock that is not counted). {key, amount}
  give(a) {
    const c = this.one("SELECT n, exp FROM counters WHERE k = ?", a.key);
    if (!c || c.exp <= this.t()) return { n: 0 };
    const n = Math.max(0, c.n - Math.max(1, a.amount | 0));
    this.run("UPDATE counters SET n = ? WHERE k = ?", n, a.key);
    return { n };
  }
  peek(a) { const c = this.one("SELECT n, exp FROM counters WHERE k = ?", a.key); return { n: c && c.exp > this.t() ? c.n : 0 }; }
  // Workers AI daily units (Cloudflare "neurons"), in ONE transaction: the call's pool ("mock" or "help") and the
  // day's total must both have room, or nothing is taken. {pool, day, amount, poolLimit, dayLimit}
  takeUnits(a) {
    if (!unitsOk(a.amount) || !unitsOk(a.poolLimit) || !unitsOk(a.dayLimit)) return { ok: false, bad: true }; // nothing changed
    const kp = `waiu:${a.pool}:${a.day}`, kd = `waiu:all:${a.day}`, o = { amount: a.amount, ttl_s: 172800 };
    const p = this.peek({ key: kp }).n, d = this.peek({ key: kd }).n;
    if (p + a.amount > a.poolLimit || d + a.amount > a.dayLimit) return { ok: false, pool: p, day: d };
    this.take({ key: kp, limit: 1e12, ...o }); this.take({ key: kd, limit: 1e12, ...o });
    return { ok: true, pool: p + a.amount, day: d + a.amount };
  }
  // After the call: hand back what the estimate over-booked (delta > 0), or add what it under-booked (delta < 0).
  adjustUnits(a) {
    if (!Number.isInteger(a.delta)) return false; // no NaN or fractions in the day's totals
    const kp = `waiu:${a.pool}:${a.day}`, kd = `waiu:all:${a.day}`;
    if (a.delta > 0) { this.give({ key: kp, amount: a.delta }); this.give({ key: kd, amount: a.delta }); }
    else if (a.delta < 0) { this.take({ key: kp, amount: -a.delta, limit: 1e12, ttl_s: 172800 }); this.take({ key: kd, amount: -a.delta, limit: 1e12, ttl_s: 172800 }); }
    return true;
  }
  /* Starts a mock in ONE transaction (Jamie 26 Dec 14:59: two Starts at the same moment both passed the 1-a-day
     limit): block, month, day, network (free), the day's free-AI booking (free/place) and the whole mock's examiner
     voice are all checked, then all counted, or nothing is. A retry with the same start id gets the same answer and
     counts nothing more. a = {id?, uid, pass, mk, passKey, d, ttl_s, now_s, kMon, kDay, kIp?, mon, day, ip,
     faim?: {limit}, voice?: {chars, dayKey, dayLimit, monKey, monLimit}} -> {ok, pass?} | {ok:false, why} */
  /* What real free-place learners may still need (31 Dec, coordinator: test mocks must never squeeze real learners out):
     every claimed place, and up to openCap places not yet claimed, keep today's mock and the rest of their month.
     {courses, places, openCap?, perDay, perMonth, d, m} -> {day: mocks still owed today, month: mocks still owed this month} */
  placeReserve(a) {
    let day = 0, month = 0;
    for (const course of a.courses || []) {
      const rows = this.all("SELECT DISTINCT uid FROM ents WHERE course = ? AND source LIKE 'place:%' AND revoked IS NULL", course);
      for (const r of rows) {
        day += Math.max(0, a.perDay - this.peek({ key: `mock:day:${r.uid}:${a.d}` }).n);
        month += Math.max(0, a.perMonth - this.peek({ key: `mock:mon:${r.uid}:${a.m}` }).n);
      }
      const open = Math.min(Math.max(0, a.places - rows.length), a.openCap == null ? Infinity : a.openCap);
      day += open * a.perDay; month += open * a.perMonth;
    }
    return { day, month };
  }
  admitMock(a) {
    const t = this.t(), idk = a.id ? `${a.uid}|${a.id}` : null;
    if (idk) {
      this.run("DELETE FROM mock_admit WHERE exp < ?", t);
      const r = this.one("SELECT pass, out FROM mock_admit WHERE id = ?", idk);
      if (r) return { ...JSON.parse(r.out), pass: r.pass, again: true };
    }
    const no = (why) => ({ ok: false, why });
    if (this.isBlocked({ uid: a.uid })) return no("blocked");
    if (this.peek({ key: a.kMon }).n >= a.mon) return no("month");
    if (this.peek({ key: a.kDay }).n >= a.day) return no("day");
    if (a.kIp && this.peek({ key: a.kIp }).n >= a.ip) return no("ip");
    if (a.faim && this.peek({ key: "faim:" + a.d }).n + 1 > a.faim.limit) return no("free_ai");
    const v = a.voice && a.voice.chars > 0 ? a.voice : null;
    if (v && (this.peek({ key: v.dayKey }).n + v.chars > v.dayLimit || this.peek({ key: v.monKey }).n + v.chars > v.monLimit)) return no("voice");
    // A test account's mock may use only what is left after every real free place keeps today's mock and its month's
    // voice (a.reserve, test accounts only). Real learners never meet this check.
    if (a.reserve) {
      const rs = this.placeReserve(a.reserve);
      if (a.faim && this.peek({ key: "faim:" + a.d }).n + 1 + rs.day > a.faim.limit) return no("test_reserve");
      if (a.units && a.units.amount > 0 && this.peek({ key: `waiu:mock:${a.units.day}` }).n + a.units.amount * (1 + rs.day) > a.units.poolLimit - (a.units.buffer || 0)) return no("test_reserve");
      if (v && this.peek({ key: v.monKey }).n + v.chars * (1 + rs.month) > v.monLimit) return no("test_reserve");
    }
    // The whole mock's free-AI units (Jaemi 26 Dec 15:46: a started mock must never stop because the free allowance ran
    // out). New mocks may book only up to the pool minus a finish buffer; a mock already running may use that buffer.
    // Voice capacity (B1 thread, Jaemi 26 Dec 15:46): a spoken mock starts only when the examiner voice can keep up with
    // every mock already running (rows mockrun|<mk> in rate_hits, removed when the mock ends; a mock left open drops out
    // after window_ms). Otherwise the page shows a friendly wait before Start, with when to try again.
    const vr = v && a.vrun && a.vrun.limit > 0 ? a.vrun : null, vnow = vr ? (a.vrun.now_ms == null ? Date.now() : a.vrun.now_ms) : 0;
    if (vr) {
      this.sql.exec("DELETE FROM rate_hits WHERE k LIKE 'mockrun|%' AND t <= ?", vnow - vr.window_ms);
      const run = this.sql.exec("SELECT t FROM rate_hits WHERE k LIKE 'mockrun|%' ORDER BY t").toArray();
      if (run.length >= vr.limit) { const frees = run[run.length - vr.limit].t + (vr.est_ms || 720000); return { ok: false, why: "voice_busy", wait_s: Math.max(30, Math.min(900, Math.ceil((frees - vnow) / 1000))), running: run.length }; }
    }
    const u = a.units && a.units.amount > 0 ? a.units : null, ku = u ? `waiu:mock:${u.day}` : null, ka = u ? `waiu:all:${u.day}` : null;
    if (u && (this.peek({ key: ku }).n + u.amount > u.poolLimit - (u.buffer || 0) || this.peek({ key: ka }).n + u.amount > u.dayLimit)) return no("free_ai");
    // Part practice (B1 design 31 Dec): places first. A part run starts only if the mock pool still holds a full mock's
    // units for every place-holder who hasn't had today's full mock (a.unitReserve, worked out by the caller).
    if (a.part && u && this.peek({ key: ku }).n + u.amount + (a.unitReserve || 0) > u.poolLimit - (u.buffer || 0)) return no("part_reserve");
    const big = 1e12, ttl = a.ttl_s, mk = a.mk;
    if (a.faim) { this.take({ key: "faim:" + a.d, limit: big, ttl_s: 172800 }); this.take({ key: "msfree:" + mk, limit: 1, ttl_s: ttl }); }
    if (v) {
      this.take({ key: v.dayKey, amount: v.chars, limit: big, ttl_s: 172800 });
      this.take({ key: v.monKey, amount: v.chars, limit: big, ttl_s: 40 * 86400 });
      this.take({ key: "vres:" + mk, amount: v.chars, limit: big, ttl_s: 86400 });
      this.take({ key: "vresd:" + mk, amount: Date.parse(a.d + "T00:00:00Z") / 86400000, limit: big, ttl_s: 86400 });
    }
    if (u) {
      this.take({ key: ku, amount: u.amount, limit: big, ttl_s: 172800 }); this.take({ key: ka, amount: u.amount, limit: big, ttl_s: 172800 });
      this.take({ key: "mres:" + mk, amount: u.amount, limit: big, ttl_s: 86400 }); this.take({ key: "mresd:" + mk, amount: Date.parse(u.day + "T00:00:00Z") / 86400000, limit: big, ttl_s: 86400 });
    }
    this.take({ key: a.kMon, limit: big, ttl_s: 40 * 86400 });
    this.take({ key: a.kDay, limit: big, ttl_s: 172800 });
    // What a give-back needs (ms, msip) and who owns the pass (pown) are kept 2 days, longer than the pass itself, so a
    // cancel the page saved and retries later, or the 5-minute recovery, still works after the pass expired (Jamie 27 Dec 02:57).
    const keep = Math.max(ttl, 172800);
    if (a.kIp) { this.take({ key: a.kIp, limit: big, ttl_s: 172800 }); this.take({ key: "msip:" + mk + "|" + a.kIp, limit: 1, ttl_s: keep }); }
    this.take({ key: a.passKey, limit: 1, ttl_s: ttl });
    this.take({ key: "pown:" + a.passKey, limit: 1, ttl_s: keep });
    this.take({ key: "ms:" + mk, amount: (Date.parse(a.d + "T00:00:00Z") / 86400000) * 10 + (a.kIp ? 1 : 0), limit: big, ttl_s: keep });
    this.take({ key: "mst:" + mk, amount: a.now_s, limit: big, ttl_s: ttl });
    if (a.part) this.take({ key: "mpart:" + mk, limit: 1, ttl_s: keep }); // a part run: its own counters, no full-mock give-back rules
    if (vr) this.sql.exec("INSERT INTO rate_hits (k, t) VALUES (?, ?)", "mockrun|" + mk, vnow);
    const out = { ok: true, voice: v ? v.chars : 0 };
    if (idk) this.run("INSERT INTO mock_admit (id, pass, out, exp) VALUES (?,?,?,?)", idk, a.pass, JSON.stringify(out), iso(this.now() + 600000));
    // Every new mock is watched until it has more than a few turns or a report (Jamie 29 Dec 19:05): one whose Start
    // answer never reached the page, or that was left at once without a cancel, is given back like a cancel would.
    this.run("INSERT OR REPLACE INTO mock_open (mk, uid, pass_key, t) VALUES (?,?,?,?)", mk, a.uid, a.passKey, Date.now());
    return { ...out, pass: a.pass };
  }
  /* A mock's free-AI units, in ONE step each. drawUnits books a call from the mock's own reservation first, then (only
     if that is used up) from the mock pool, buffer included, on the reservation's day. settleMockUnits gives the over-booking
     back to the reservation (so the mock keeps it) and records truthfully what the booking missed. releaseUnits returns
     what is left once, when the mock ends. */
  drawUnits(a) {
    if (!unitsOk(a.amount) || !unitsOk(a.poolLimit) || !unitsOk(a.dayLimit)) return { ok: false, bad: true };
    const big = 1e12, dnum = (d) => Date.parse(d + "T00:00:00Z") / 86400000;
    let left = this.peek({ key: "mres:" + a.mk }).n;
    const dn = this.peek({ key: "mresd:" + a.mk }).n, rday = dn ? new Date(dn * 86400000).toISOString().slice(0, 10) : a.day;
    // Past midnight UTC (Jamie 26 Dec 16:00): Cloudflare's free units reset, so the rest of the reservation moves to the
    // new day, in this same step, if the new day has room; otherwise the call books from the new day like any other.
    if (left > 0 && rday !== a.day) {
      this.adjustUnits({ pool: "mock", day: rday, delta: left });
      this.give({ key: "mres:" + a.mk, amount: left });
      const t = this.takeUnits({ pool: "mock", day: a.day, amount: left, poolLimit: a.poolLimit, dayLimit: a.dayLimit });
      if (t.ok) this.take({ key: "mres:" + a.mk, amount: left, limit: big, ttl_s: 86400 }); else left = 0;
      this.give({ key: "mresd:" + a.mk, amount: dn }); this.take({ key: "mresd:" + a.mk, amount: dnum(a.day), limit: big, ttl_s: 86400 });
    }
    const r = Math.min(left, a.amount), rest = a.amount - r;
    if (rest > 0) { const t = this.takeUnits({ pool: "mock", day: a.day, amount: rest, poolLimit: a.poolLimit, dayLimit: a.dayLimit }); if (!t.ok) return { ok: false }; }
    if (r > 0) this.give({ key: "mres:" + a.mk, amount: r });
    return { ok: true, fromRes: r, fromPool: rest, day: a.day };
  }
  settleMockUnits(a) {
    if (!unitsOk(a.booked) || !unitsOk(a.real) || !unitsOk(a.fromRes || 0)) return false;
    const back = a.booked - a.real;
    if (a.real > 0) this.take({ key: "mu:" + a.mk, amount: a.real, limit: 1e12, ttl_s: 86400 }); // measured units per mock
    // A mock that has already ended (report or cancel while this call was running): its over-booking goes straight
    // back to the day's pool, never to the ended mock (Jamie 26 Dec 16:00).
    const ended = this.peek({ key: "mend:" + a.mk }).n > 0;
    if (back > 0) {
      const toRes = ended ? 0 : Math.min(back, a.fromRes);
      if (toRes > 0) this.take({ key: "mres:" + a.mk, amount: toRes, limit: 1e12, ttl_s: 86400 });
      if (back - toRes > 0) this.adjustUnits({ pool: "mock", day: a.day, delta: back - toRes });
    } else if (back < 0) this.adjustUnits({ pool: "mock", day: a.day, delta: back });
    return true;
  }
  releaseUnits(a) {
    this.take({ key: "mend:" + a.mk, limit: 1, ttl_s: 86400 }); // ended: late results settle to the pool from now on
    const left = this.peek({ key: "mres:" + a.mk }).n, dn = this.peek({ key: "mresd:" + a.mk }).n;
    if (!(left > 0 && dn)) return { left: 0 };
    const d = new Date(dn * 86400000).toISOString().slice(0, 10);
    this.adjustUnits({ pool: "mock", day: d, delta: left });
    this.give({ key: "mres:" + a.mk, amount: left });
    return { left };
  }

  // The examiner voice reserved for a mock, used and given back in ONE step each (Jamie 26 Dec 14:59: two give-backs
  // at once both counted). useVoice takes up to `chars` from the reservation; unuseVoice puts a failed call's share back;
  // releaseVoice claims what is left once and returns it to the day and month it was taken from.
  useVoice(a) {
    let left = this.peek({ key: "vres:" + a.mk }).n;
    const dn = this.peek({ key: "vresd:" + a.mk }).n;
    // Past the end of the month (Azure's free characters reset monthly): the rest of the reservation moves to the new
    // month's count in this same step if it has room; otherwise the line is counted like any other (Jamie 26 Dec 16:00).
    if (left > 0 && dn && a.month && a.day) {
      const rd = new Date(dn * 86400000).toISOString().slice(0, 10);
      if (rd.slice(0, 7) !== a.month) {
        this.give({ key: `tts:all:${rd.slice(0, 7)}`, amount: left });
        const t = this.take({ key: `tts:all:${a.month}`, amount: left, limit: a.monLimit || 1e12, ttl_s: 40 * 86400 });
        if (!t.ok) { this.give({ key: "vres:" + a.mk, amount: left }); left = 0; }
        this.give({ key: "vresd:" + a.mk, amount: dn }); this.take({ key: "vresd:" + a.mk, amount: Date.parse(a.day + "T00:00:00Z") / 86400000, limit: 1e12, ttl_s: 86400 });
      }
    }
    const use = Math.min(left, Math.max(0, a.chars | 0)); if (use > 0) this.give({ key: "vres:" + a.mk, amount: use }); return { use };
  }
  // A failed line's share goes back to the mock, or, if the mock has already ended, to the day and month it came from.
  unuseVoice(a) {
    const n = a.chars | 0; if (n <= 0) return true;
    if (this.peek({ key: "vend:" + a.mk }).n && a.uid) {
      const dn = this.peek({ key: "vresd:" + a.mk }).n, d = dn ? new Date(dn * 86400000).toISOString().slice(0, 10) : a.day;
      if (d) { this.give({ key: `tts:${a.uid}:${d}`, amount: n }); this.give({ key: `tts:all:${d.slice(0, 7)}`, amount: n }); }
      return true;
    }
    this.take({ key: "vres:" + a.mk, amount: n, limit: 1e12, ttl_s: 86400 }); return true;
  }
  // Rolling window (B1 thread, Jamie 26 Dec 16:00): a slot only if fewer than `limit` were taken in the last window_ms;
  // otherwise wait_ms says when the oldest one leaves the window. One step, so two callers never take the same slot.
  mocksRunning(a) {
    const now = a.now_ms == null ? Date.now() : a.now_ms;
    return { n: this.sql.exec("SELECT COUNT(*) n FROM rate_hits WHERE k LIKE 'mockrun|%' AND t > ?", now - Math.max(1, a.window_ms | 0)).toArray()[0].n };
  }
  rateTake(a) {
    const now = a.now_ms == null ? Date.now() : a.now_ms, win = Math.max(1, a.window_ms | 0), lim = Math.max(1, a.limit | 0);
    this.sql.exec("DELETE FROM rate_hits WHERE k = ? AND t <= ?", a.key, now - win);
    const rows = this.sql.exec("SELECT t FROM rate_hits WHERE k = ? ORDER BY t LIMIT ?", a.key, lim).toArray();
    if (rows.length >= lim) return { ok: false, wait_ms: Math.max(1, rows[0].t + win - now) };
    this.sql.exec("INSERT INTO rate_hits (k, t) VALUES (?, ?)", a.key, now);
    return { ok: true, used: rows.length + 1 };
  }
  // A running spoken mock says it is still alive on every request it makes (Jaemi Pay review of PR 213): its place is
  // kept while it is in use, and a mock that has gone quiet for the window drops out by itself.
  touchRun(a) {
    const now = a.now_ms == null ? Date.now() : a.now_ms;
    this.sql.exec("UPDATE rate_hits SET t = ? WHERE k = ?", now, "mockrun|" + a.mk);
    this.sql.exec("UPDATE mock_fail SET t = ? WHERE mk = ?", now, a.mk); // still in use after a failure: not abandoned
    this.sql.exec("UPDATE mock_open SET t = ? WHERE mk = ?", now, a.mk);
    return { ok: true };
  }
  // One examiner turn per turn id, one report per mock (Jamie 29 Dec 14:59): a retry or a late duplicate never runs the
  // AI (or settles the mock) a second time. onceBegin -> "new" (go ahead), "busy" (the first is still running) or "done"
  // with its stored answer. A "busy" row older than stale_ms is taken over (the first Worker died); a failed run is dropped.
  onceBegin(a) {
    const now = a.now_ms == null ? Date.now() : a.now_ms;
    this.run("DELETE FROM req_once WHERE t < ?", now - 86400000);
    const r = this.one("SELECT state, out, t FROM req_once WHERE k = ?", a.k);
    if (r && r.state === "done") return { state: "done", out: JSON.parse(r.out) };
    if (r && now - r.t < (a.stale_ms || 90000)) return { state: "busy" };
    this.run("INSERT OR REPLACE INTO req_once (k, state, out, t) VALUES (?, 'busy', NULL, ?)", a.k, now);
    return { state: "new" };
  }
  onceEnd(a) { this.run("UPDATE req_once SET state = 'done', out = ?, t = ? WHERE k = ?", JSON.stringify(a.out), Date.now(), a.k); return true; }
  onceDrop(a) { this.run("DELETE FROM req_once WHERE k = ? AND state = 'busy'", a.k); return true; }
  // A mock our service failed (an examiner or report call, mfx:) and that never got a report, then left without a
  // cancel (tab closed): given back by the learner's next mock status or start, once it has been quiet for quiet_ms
  // (B1 thread 26 Dec 20:38). Its pass ends, its units and voice go back. refundMock gives back only once.
  noteMockFail(a) {
    // A late failure (e.g. a voice request still in flight) after the mock was settled by a cancel or a report changes nothing.
    if (this.peek({ key: "mcx:" + a.mk }).n || this.peek({ key: "mr:" + a.mk }).n) return false;
    this.run("INSERT OR REPLACE INTO mock_fail (mk, uid, pass_key, t) VALUES (?,?,?,?)", a.mk, a.uid, a.passKey || null, a.now_ms == null ? Date.now() : a.now_ms); return true; }
  // The whole cancel in ONE ledger step (Jamie 27 Dec 04:56): marking it settled, ending the pass, releasing voice and
  // units, and any give-back happen together or not at all, so an interrupted Worker can't leave it "settled" half-done.
  // A repeat answers first: false and changes nothing.
  cancelSettle(a) {
    const mk = String(a.mk || "");
    if (!mk || this.peek({ key: "mcx:" + mk }).n) return { first: false };
    const st = this.peek({ key: "ms:" + mk }).n, turns = this.peek({ key: "mt:" + mk }).n, reported = this.peek({ key: "mr:" + mk }).n;
    const service = a.why === "service" && (this.peek({ key: "mfx:" + mk }).n > 0 || this.peek({ key: "mvx:" + mk }).n > 0);
    this.take({ key: "mcx:" + mk, limit: 1, ttl_s: 172800 });
    this.run("DELETE FROM mock_fail WHERE mk = ?", mk);
    if (a.passKey) this.give({ key: a.passKey });
    this.releaseVoice({ mk, uid: a.uid });
    this.releaseUnits({ mk });
    let reload = false, serv = false;
    if (st && !reported && turns > a.maxTurns && !service && (a.why === "reload" || a.why === "service") && !this.peek({ key: "mpart:" + mk }).n) {
      reload = this.take({ key: `mreload:${a.uid}:${a.ukDay}`, limit: 1, ttl_s: 2 * 86400 }).ok;
      if (!reload && a.why === "service") serv = reload = this.take({ key: `mserv:${a.uid}:${String(a.ukDay).slice(0, 7)}`, limit: 1, ttl_s: 40 * 86400 }).ok;
    }
    const refunded = !!(st && !reported && (turns <= a.maxTurns || service || reload) && this.refundMock({ mk, uid: a.uid }).ok);
    return { first: true, refunded, turns, reported: !!reported, service, reload, serv };
  }
  // A part run that ran to its end: settled once (voice and unused units back, pass closed, never given back later).
  partEnd(a) {
    const mk = String(a.mk || "");
    if (!mk || !this.peek({ key: "mpart:" + mk }).n) return { ok: false, not_part: true };
    if (!this.take({ key: "mpe:" + mk, limit: 1, ttl_s: 172800 }).ok || this.peek({ key: "mcx:" + mk }).n) return { ok: true, first: false };
    this.take({ key: "mr:" + mk, limit: 1e9, ttl_s: 86400 });
    this.run("DELETE FROM mock_fail WHERE mk = ?", mk); this.run("DELETE FROM mock_open WHERE mk = ?", mk);
    if (a.passKey) this.give({ key: a.passKey });
    this.releaseVoice({ mk, uid: a.uid });
    this.releaseUnits({ mk });
    return { ok: true, first: true, turns: this.peek({ key: "mt:" + mk }).n };
  }
  // A cancel settles the mock once: true the first time, false after (the page may retry a saved cancel).
  settleCancel(a) {
    const mk = String(a.mk || "");
    if (!this.take({ key: "mcx:" + mk, limit: 1, ttl_s: 172800 }).ok) return { first: false };
    this.run("DELETE FROM mock_fail WHERE mk = ?", mk);
    return { first: true };
  }
  settleFailedMocks(a) {
    const now = a.now_ms == null ? Date.now() : a.now_ms, out = [];
    for (const r of this.sql.exec("SELECT mk, pass_key, t FROM mock_fail WHERE uid = ?", a.uid).toArray()) {
      if (this.peek({ key: "mr:" + r.mk }).n || this.peek({ key: "mcx:" + r.mk }).n) { this.run("DELETE FROM mock_fail WHERE mk = ?", r.mk); continue; } // reported or cancelled: settled
      if (now - r.t < (a.quiet_ms || 300000)) continue; // may still be running
      const done = this.refundMock({ mk: r.mk, uid: a.uid }).ok;
      if (r.pass_key) this.give({ key: r.pass_key });
      this.releaseUnits({ mk: r.mk }); this.releaseVoice({ mk: r.mk, uid: a.uid });
      this.run("DELETE FROM mock_fail WHERE mk = ?", r.mk);
      if (done) out.push(r.mk);
    }
    // Mocks left with 3 turns or fewer (or never reached the page) and no report or cancel: given back once quiet; a mock
    // that went further is a real attempt and stays counted (its row is just dropped).
    for (const r of this.sql.exec("SELECT mk, pass_key, t FROM mock_open WHERE uid = ?", a.uid).toArray()) {
      const turns = this.peek({ key: "mt:" + r.mk }).n;
      const settled = this.peek({ key: "mr:" + r.mk }).n || this.peek({ key: "mcx:" + r.mk }).n;
      if (settled || turns > (a.max_turns ?? 3)) { this.run("DELETE FROM mock_open WHERE mk = ?", r.mk); continue; }
      if (now - r.t < (a.open_quiet_ms || 1200000)) continue; // 20 quiet minutes: well past any real start
      this.take({ key: "mcx:" + r.mk, limit: 1, ttl_s: 172800 }); // settled now: a later cancel answers "settled"
      const done = this.refundMock({ mk: r.mk, uid: a.uid }).ok;
      if (r.pass_key) this.give({ key: r.pass_key });
      this.releaseUnits({ mk: r.mk }); this.releaseVoice({ mk: r.mk, uid: a.uid });
      this.run("DELETE FROM mock_open WHERE mk = ?", r.mk);
      if (done) out.push(r.mk);
    }
    return { given_back: out.length };
  }
  releaseVoice(a) {
    this.sql.exec("DELETE FROM rate_hits WHERE k = ?", "mockrun|" + a.mk); // the mock no longer needs live voice
    this.take({ key: "vend:" + a.mk, limit: 1, ttl_s: 86400 });
    const left = this.peek({ key: "vres:" + a.mk }).n, dn = this.peek({ key: "vresd:" + a.mk }).n;
    if (!(left > 0 && dn)) return { left: 0 };
    const d = new Date(dn * 86400000).toISOString().slice(0, 10);
    this.give({ key: `tts:${a.uid}:${d}`, amount: left });
    this.give({ key: `tts:all:${d.slice(0, 7)}`, amount: left });
    this.give({ key: "vres:" + a.mk, amount: left });
    return { left };
  }

  // Gives one mock back in ONE transaction (Jamie 26 Dec 14:01: two give-backs at the same moment both counted):
  // claims ms:<mk> and restores the day and month counts, the per-IP count recorded at Start (msip:<mk>|<ip key>),
  // and the day's free-AI booking if no report was made. A second call finds ms:<mk> empty and does nothing. {mk, uid}
  refundMock(a) {
    const mk = String(a.mk || ""), st = this.peek({ key: "ms:" + mk }).n;
    if (!mk || !st) return { ok: false };
    const d = new Date(Math.floor(st / 10) * 86400000).toISOString().slice(0, 10);
    if (this.peek({ key: "mpart:" + mk }).n) { // a part run gives back its own counts, never a full mock's
      this.give({ key: `part:day:${a.uid}:${d}` }); this.give({ key: `part:all:${d}` }); this.give({ key: "ms:" + mk, amount: st });
      return { ok: true, part: true };
    }
    this.give({ key: `mock:day:${a.uid}:${d}` });
    this.give({ key: `mock:mon:${a.uid}:${d.slice(0, 7)}` });
    if (st % 10 === 1) { const r = this.one("SELECT k FROM counters WHERE k LIKE ? AND exp > ? LIMIT 1", "msip:" + mk + "|%", this.t()); if (r) this.give({ key: r.k.split("|")[1] }); }
    if (this.peek({ key: "msfree:" + mk }).n && !this.peek({ key: "mr:" + mk }).n) this.give({ key: "faim:" + d });
    this.give({ key: "ms:" + mk, amount: st });
    return { ok: true };
  }

  /* ---------- what a buyer has used (for the money-back promise) ---------- */
  // One row per paid lesson opened / full mock finished; the first time counts. {uid, course, kind: "lesson"|"mock", item}
  useRecord(a) { return { added: this.run("INSERT OR IGNORE INTO usage (uid, course, kind, item, at) VALUES (?,?,?,?,?)", a.uid, a.course, a.kind, String(a.item).slice(0, 80), this.t()) > 0 }; }
  // {uid, course?, since?} -> {lessons, mocks, rows}
  usage(a) {
    const rows = this.all("SELECT course, kind, item, at FROM usage WHERE uid = ?" + (a.course ? " AND course = ?" : "") + (a.since ? " AND at >= ?" : "") + " ORDER BY at", a.uid, ...(a.course ? [a.course] : []), ...(a.since ? [a.since] : []));
    return { lessons: rows.filter((r) => r.kind === "lesson").length, mocks: rows.filter((r) => r.kind === "mock").length, rows };
  }

  /* ---------- abuse guard: blocked accounts and top users ---------- */
  block(a) {
    if (!a.uid) throw bad("bad_uid", "uid needed.");
    this.run("INSERT INTO blocks (uid, at, actor, reason) VALUES (?,?,?,?) ON CONFLICT(uid) DO UPDATE SET at = excluded.at, actor = excluded.actor, reason = excluded.reason", a.uid, this.t(), a.actor || "system", a.reason || "");
    this._log(a.actor || "system", "member.blocked", a.uid, { reason: a.reason || "" }, { ip: a.ip });
    return true;
  }
  unblock(a) {
    const n = this.sql.exec("DELETE FROM blocks WHERE uid = ?", a.uid).rowsWritten;
    if (n) this._log(a.actor || "system", "member.unblocked", a.uid, {}, { ip: a.ip });
    return n > 0;
  }
  isBlocked(a) { return !!this.one("SELECT 1 x FROM blocks WHERE uid = ?", a.uid); }
  blocksList() { return { blocks: this.all("SELECT b.*, m.email FROM blocks b LEFT JOIN members m ON m.uid = b.uid ORDER BY b.at DESC LIMIT 500") }; }
  // This month's heaviest users of the mock exam (counters mock:mon:<uid>:<month>), with today's AI turns and voice use.
  topUsers(a) {
    const month = a.month || this.t().slice(0, 7), day = this.t().slice(0, 10), t = this.t();
    const n = (k) => { const c = this.one("SELECT n, exp FROM counters WHERE k = ?", k); return c && c.exp > t ? c.n : 0; };
    const rows = this.all("SELECT k, n FROM counters WHERE k LIKE ? AND exp > ? ORDER BY n DESC LIMIT ?", "mock:mon:%:" + month, t, Math.min(+a.limit || 50, 200)).map((r) => {
      const uid = r.k.slice(9, -(month.length + 1));
      const m = this.one("SELECT email, first_seen, last_seen FROM members WHERE uid = ?", uid) || {};
      return { uid, email: m.email || null, mocks_month: r.n, mocks_today: n(`mock:day:${uid}:${day}`), turns_today: n(`use:turn:${uid}:${day}`), tts_today: n(`tts:${uid}:${day}`),
        hit_days: this.one("SELECT COUNT(*) c FROM counters WHERE k LIKE ? AND exp > ?", `hit:${uid}:%`, t).c,
        first_seen: m.first_seen || null, last_seen: m.last_seen || null, blocked: !!this.one("SELECT 1 x FROM blocks WHERE uid = ?", uid),
        paid: !!this.one("SELECT 1 x FROM ents WHERE uid = ? AND revoked IS NULL AND suspended IS NULL AND (expires IS NULL OR expires > ?)", uid, t) };
    });
    const ips = this.all("SELECT k, n FROM counters WHERE k LIKE 'ipn:%' AND exp > ? ORDER BY n DESC LIMIT 20", t).map((r) => { const m = r.k.split(":"); return { ip: m[1], day: m[2], accounts: r.n }; });
    return { month, users: rows, busy_ips: ips, blocked: this.all("SELECT b.*, m.email FROM blocks b LEFT JOIN members m ON m.uid = b.uid ORDER BY b.at DESC LIMIT 200") };
  }

  /* ---------- AI usage ---------- */
  aiLog(a) {
    const day = this.t().slice(0, 10);
    this.run(`INSERT INTO ai_calls (day, tier, kind, provider, model, ok, calls, tok_in, tok_out, cost_micros, ms) VALUES (?,?,?,?,?,?,1,?,?,?,?)
      ON CONFLICT(day, tier, kind, provider, model, ok) DO UPDATE SET calls = calls + 1, tok_in = tok_in + excluded.tok_in, tok_out = tok_out + excluded.tok_out, cost_micros = cost_micros + excluded.cost_micros, ms = ms + excluded.ms`,
      day, a.tier, a.kind, a.provider, a.model, a.ok ? 1 : 0, a.tok_in | 0, a.tok_out | 0, a.cost_micros | 0, a.ms | 0);
    return true;
  }
  aiStats(a) {
    const from = a.from || this.t().slice(0, 7) + "-01", to = a.to || "9999";
    return {
      from, to,
      by_model: this.all("SELECT provider, model, tier, SUM(calls) calls, SUM(CASE WHEN ok=0 THEN calls ELSE 0 END) errors, SUM(tok_in) tok_in, SUM(tok_out) tok_out, SUM(cost_micros) cost_micros, CAST(SUM(ms) AS REAL)/MAX(SUM(calls),1) avg_ms FROM ai_calls WHERE day >= ? AND day < ? GROUP BY provider, model, tier ORDER BY calls DESC", from, to),
      by_day: this.all("SELECT day, SUM(calls) calls, SUM(cost_micros) cost_micros FROM ai_calls WHERE day >= ? AND day < ? GROUP BY day ORDER BY day", from, to),
    };
  }
  // Money (Jamie 26 Dec 16:25): every paid AI attempt books its worst-case cost on every counter that limits it, all or
  // nothing in one step, BEFORE the call, so two calls at the same moment can never both pass a cap. A counter that is
  // new this month starts from what is already spent (seed). settleSpend gives back only what real usage shows unused.
  bookSpend(a) {
    for (const c of a.counters) if (c.seed > 0 && this.peek({ key: c.key }).n === 0) this.take({ key: c.key, amount: c.seed, limit: 1e15, ttl_s: 40 * 86400 });
    for (const c of a.counters) if (this.peek({ key: c.key }).n + c.amount > c.limit) return { ok: false, key: c.key };
    for (const c of a.counters) this.take({ key: c.key, amount: c.amount, limit: 1e15, ttl_s: 40 * 86400 });
    return { ok: true };
  }
  settleSpend(a) { for (const c of a.counters) { if (c.back > 0) this.give({ key: c.key, amount: Math.min(c.back, this.peek({ key: c.key }).n) }); else if (c.back < 0) this.take({ key: c.key, amount: -c.back, limit: 1e15, ttl_s: 40 * 86400 }); } return true; } // real above the booking: counted in full
  // One exact model and its settings for a whole mock (Jamie 16:25: not a position in the list, which changes when the
  // admin settings change). Set when the mock's first answer arrives; replaced only after a real failure.
  pinGet(a) { const r = this.one("SELECT spec FROM mock_pin WHERE mk = ? AND exp > ?", a.mk, this.t()); return r ? P(r.spec) : null; }
  pinSet(a) { this.run("INSERT OR REPLACE INTO mock_pin (mk, spec, exp) VALUES (?,?,?)", a.mk, JSON.stringify(a.spec), iso(this.now() + 86400000)); return true; }
  aiMonth(a) {
    const m = (a.month || this.t().slice(0, 7)) + "-";
    return this.one("SELECT COALESCE(SUM(calls),0) calls, COALESCE(SUM(cost_micros),0) cost_micros FROM ai_calls WHERE day LIKE ? AND provider = ?", m + "%", a.provider);
  }

  /* ---------- settings ---------- */
  getSetting(a) { const r = this.one("SELECT v FROM settings WHERE k = ?", a.k); return r ? P(r.v) : null; }
  settingsAll() { return Object.fromEntries(this.all("SELECT k, v FROM settings").map((r) => [r.k, P(r.v)])); }
  setSetting(a) {
    const before = this.getSetting(a);
    this.run("INSERT INTO settings (k, v, updated, by) VALUES (?,?,?,?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, updated = excluded.updated, by = excluded.by", a.k, J(a.v), this.t(), a.actor || "");
    this._log(a.actor, "settings.changed", a.k, { before, after: a.v }, { ip: a.ip });
    return a.v;
  }

  /* ---------- staff (extra admin logins with roles) ---------- */
  staffAdd(a) {
    if (!/^[a-f0-9]{64}$/.test(a.token_hash || "")) throw bad("bad_hash", "token_hash must be a SHA-256 hex.");
    const id = "stf_" + a.token_hash.slice(0, 10);
    this.run("INSERT INTO staff (id, name, role, token_hash, created) VALUES (?,?,?,?,?)", id, String(a.name || "staff").slice(0, 60), a.role, a.token_hash, this.t());
    this._log(a.actor, "staff.added", id, { name: a.name, role: a.role }, { ip: a.ip });
    return { id, name: a.name, role: a.role };
  }
  staffList() { return { staff: this.all("SELECT id, name, role, created, revoked, last_used FROM staff ORDER BY created DESC") }; }
  staffRevoke(a) { const n = this.run("UPDATE staff SET revoked = ? WHERE id = ? AND revoked IS NULL", this.t(), a.id); if (n) this._log(a.actor, "staff.revoked", a.id, {}, { ip: a.ip }); return { ok: !!n }; }
  staffByHash(a) {
    const s = this.one("SELECT id, name, role FROM staff WHERE token_hash = ? AND revoked IS NULL", a.token_hash);
    if (s) this.run("UPDATE staff SET last_used = ? WHERE id = ?", this.t(), s.id);
    return s;
  }

  /* ---------- idempotency for admin writes ---------- */
  idemGet(a) { const r = this.one("SELECT body FROM idem WHERE k = ?", a.k); return r ? P(r.body) : null; }
  idemPut(a) { this.run("DELETE FROM idem WHERE at < ?", iso(this.now() - 2 * 864e5)); this.run("INSERT OR IGNORE INTO idem (k, at, body) VALUES (?,?,?)", a.k, this.t(), J(a.body)); return true; }

  /* ---------- reports ---------- */

  // Money summary for [from, to): sales by when they were paid, refunds by when they were made (cash basis).
  summary(a) {
    const from = a.from, to = a.to, site = a.site && a.site !== "*" ? a.site : null;
    const sw = site ? " AND site = ?" : "", sb = site ? [site] : [];
    const sales = this.all(`SELECT currency, COUNT(*) orders, SUM(subtotal) gross, SUM(discount) discounts, SUM(tax) tax, SUM(total) collected, SUM(CASE WHEN total = 0 THEN 1 ELSE 0 END) free_orders
      FROM orders WHERE created >= ? AND created < ?${sw} AND test = 0 GROUP BY currency`, from, to, ...sb);
    const refunds = this.all(`SELECT r.currency, COUNT(*) n, SUM(r.amount) amount FROM refunds r JOIN orders o ON o.id = r.order_id
      WHERE r.created >= ? AND r.created < ? AND r.status != 'failed'${site ? " AND o.site = ?" : ""} GROUP BY r.currency`, from, to, ...sb);
    const cur = {};
    for (const s of sales) cur[s.currency] = { ...s, refunds: 0, refund_count: 0 };
    for (const r of refunds) { cur[r.currency] = cur[r.currency] || { currency: r.currency, orders: 0, gross: 0, discounts: 0, tax: 0, collected: 0, free_orders: 0 }; cur[r.currency].refunds = r.amount; cur[r.currency].refund_count = r.n; }
    for (const c of Object.values(cur)) c.net = c.collected - c.refunds;
    const q = (sel, grp) => this.all(`SELECT ${sel}, currency, COUNT(*) orders, SUM(total) collected, SUM(discount) discounts, SUM(refunded) refunded FROM orders WHERE created >= ? AND created < ?${sw} AND test = 0 GROUP BY ${grp}, currency ORDER BY collected DESC`, from, to, ...sb);
    return {
      from, to, site: site || "*",
      totals: Object.values(cur),
      by_product: q("product", "product"),
      by_site: q("site", "site"),
      by_promo: q("COALESCE(promo, '(none)') promo", "promo"),
      by_day: this.all(`SELECT substr(created,1,10) day, currency, COUNT(*) orders, SUM(total) collected FROM orders WHERE created >= ? AND created < ?${sw} AND test = 0 GROUP BY day, currency ORDER BY day`, from, to, ...sb),
      refunds_list: this.all(`SELECT r.*, o.email, o.product FROM refunds r JOIN orders o ON o.id = r.order_id WHERE r.created >= ? AND r.created < ?${site ? " AND o.site = ?" : ""} ORDER BY r.created`, from, to, ...sb),
      disputes_opened: this.one("SELECT COUNT(*) n, COALESCE(SUM(amount),0) amount FROM disputes WHERE created >= ? AND created < ?", from, to),
      open_disputes: this.all("SELECT * FROM disputes WHERE status NOT IN ('won','lost','warning_closed') ORDER BY due_by"),
      new_members: this.one("SELECT COUNT(*) n FROM members WHERE first_seen >= ? AND first_seen < ?", from, to).n,
      grants: this.one("SELECT COUNT(*) n FROM events WHERE type = 'access.granted' AND at >= ? AND at < ?", from, to).n,
      subscriptions: this.all("SELECT status, COUNT(*) n FROM subs GROUP BY status"),
      ai: this.all("SELECT provider, model, SUM(calls) calls, SUM(CASE WHEN ok=0 THEN calls ELSE 0 END) errors, SUM(tok_in) tok_in, SUM(tok_out) tok_out, SUM(cost_micros) cost_micros FROM ai_calls WHERE day >= ? AND day < ? GROUP BY provider, model ORDER BY calls DESC", from.slice(0, 10), to.slice(0, 10)),
    };
  }

  ordersBetween(a) { return this.all("SELECT * FROM orders WHERE created >= ? AND created < ? AND test = 0 ORDER BY created", a.from, a.to); }
  refundsFor(a) { return this.all("SELECT * FROM refunds WHERE order_id = ?", a.order_id); }

  saveReport(a) {
    this.run("INSERT INTO reports (kind, period, site, created, by, data) VALUES (?,?,?,?,?,?)", a.kind, a.period, a.site || "*", this.t(), a.by || "", J(a.data));
    const id = this.one("SELECT last_insert_rowid() id").id;
    this._log(a.by || "system", "report.created", "report:" + id, { kind: a.kind, period: a.period, site: a.site || "*" });
    return { id };
  }
  reportsList(a) { return { reports: this.all(`SELECT id, kind, period, site, created, by FROM reports ${a.kind ? "WHERE kind = ?" : ""} ORDER BY id DESC LIMIT 200`, ...(a.kind ? [a.kind] : [])) }; }
  reportGet(a) { const r = this.one("SELECT * FROM reports WHERE id = ?", +a.id); return r ? { ...r, data: P(r.data) } : null; }
  hasReport(a) { return !!this.one("SELECT 1 x FROM reports WHERE kind = ? AND period = ? AND site = ?", a.kind, a.period, a.site || "*"); }

  /* ---------- overview for the admin home page ---------- */
  overview() {
    const now = this.now(), d30 = iso(now - 30 * 864e5), d7 = iso(now - 7 * 864e5), today = this.t().slice(0, 10);
    const money = (from) => this.all("SELECT currency, COUNT(*) orders, COALESCE(SUM(total),0) collected, COALESCE(SUM(refunded),0) refunded FROM orders WHERE created >= ? AND test = 0 GROUP BY currency", from);
    return {
      today: money(today), last7: money(d7), last30: money(d30),
      members: this.one("SELECT COUNT(*) n FROM members").n,
      members_30: this.one("SELECT COUNT(*) n FROM members WHERE first_seen >= ?", d30).n,
      paying: this.one("SELECT COUNT(DISTINCT uid) n FROM ents WHERE revoked IS NULL AND source NOT LIKE 'grant:%' AND source NOT LIKE 'beta:%'").n,
      open_disputes: this.all("SELECT * FROM disputes WHERE status NOT IN ('won','lost','warning_closed') ORDER BY due_by"),
      active_subs: this.one("SELECT COUNT(*) n FROM subs WHERE status IN ('active','trialing','past_due')").n,
      past_due_subs: this.one("SELECT COUNT(*) n FROM subs WHERE status = 'past_due'").n,
      pending_grants: this.one("SELECT COUNT(*) n FROM ents WHERE uid IS NULL AND revoked IS NULL").n,
      last_reconcile: this.reportGet({ id: (this.one("SELECT id FROM reports WHERE kind = 'reconcile' ORDER BY id DESC LIMIT 1") || {}).id || 0 }),
      by_day: this.all("SELECT substr(created,1,10) day, currency, COUNT(*) orders, SUM(total) collected FROM orders WHERE created >= ? AND test = 0 GROUP BY day, currency ORDER BY day", d30),
      recent: this.all("SELECT seq, at, actor, type, target, data FROM events ORDER BY seq DESC LIMIT 15").map((r) => ({ ...r, data: P(r.data, {}) })),
      chain: { events: this.one("SELECT COUNT(*) n FROM events").n },
    };
  }

  /* ---------- one-off import of the old KV records ---------- */
  importLegacy(a) {
    let orders = 0, ents = 0;
    for (const s of a.sales || []) {
      if (!s || !/^cs_/.test(s.id || "") || !s.uid) continue;
      const n = this.run(`INSERT OR IGNORE INTO orders (id, site, uid, email, product, courses, mode, currency, subtotal, discount, tax, total, refunded, pi, status, created, updated) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        s.id, "education", s.uid, s.email || null, s.product || null, asList(s.courses).join(","), "payment", s.currency || "gbp", s.amount | 0, 0, 0, s.amount | 0, s.status === "refunded" ? s.amount | 0 : 0, s.pi || null, s.status || "paid", s.at || this.t(), this.t());
      if (n) { orders++; if (!s.status) ents += this._grantRows(s.uid, s.email, asList(s.courses), "order:" + s.id, null, s.product, "import"); }
    }
    for (const e of a.ents || []) for (const [c, v] of Object.entries((e && e.courses) || {})) {
      if (v && String(v.how || "").startsWith("stripe:")) continue; // covered by the order above
      ents += this.run("INSERT OR IGNORE INTO ents (uid, email, course, source, granted, note, actor) VALUES (?,?,?,?,?,?,?)", e.uid || null, e.email || null, c, "legacy:" + (e.uid || e.email), (v && v.at) || this.t(), (v && v.how) || "", "import");
    }
    this._log(a.actor || "system", "legacy.imported", "kv", { orders, ents });
    return { orders, ents };
  }
}

const OPS = new Set(Object.getOwnPropertyNames(Ledger.prototype).filter((k) => k !== "constructor" && k !== "fetch" && !["all", "one", "run", "t"].includes(k)));
const reply = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });

// Worker side: ledger(env).op(args)
export function ledger(env) {
  const stub = env.LEDGER.get(env.LEDGER.idFromName("main"));
  return new Proxy({}, {
    get: (_, op) => async (args = {}) => {
      const r = await stub.fetch("https://ledger/", { method: "POST", body: JSON.stringify({ op, args }) });
      const j = await r.json();
      if (!j.ok) throw Object.assign(new Error(j.message || j.error), { status: j.status || r.status, code: j.error });
      return j.result;
    },
  });
}
