// HubSpot copy (Jaemi 31 Dec 20:46): records from HUBSPOT_SINCE become notes on the contact; deletes follow; no marketing; cron-only.
import test from "node:test";
import assert from "node:assert/strict";
import { makeEnv, caller, token, worker } from "./harness.mjs";
import { hubspotSync, HS_CRON } from "../src/index.js";

function fakeHub() {
  const H = { contacts: new Map(), notes: new Map(), calls: [], n: 100, fail: 0 };
  globalThis.hsFake = async (url, init) => {
    const u = new URL(url), m = init.method || "GET", b = init.body ? JSON.parse(init.body) : null; H.calls.push({ m, path: u.pathname, b, auth: init.headers.authorization });
    if (H.deny && H.deny.test(u.pathname)) return new Response('{"category":"MISSING_SCOPES"}', { status: 403 });
    if (H.fail) { H.fail--; return new Response('{"message":"down"}', { status: 503 }); }
    let x;
    if ((x = u.pathname.match(/^\/crm\/v3\/objects\/contacts\/(.+)$/)) && m === "GET") { const id = H.contacts.get(decodeURIComponent(x[1])); return id ? new Response(JSON.stringify({ id })) : new Response("{}", { status: 404 }); }
    if (u.pathname === "/crm/v3/objects/contacts" && m === "POST") { const id = String(H.n++); H.contacts.set(b.properties.email, id); return new Response(JSON.stringify({ id }), { status: 201 }); }
    if (u.pathname === "/crm/v3/objects/notes" && m === "POST") { const id = String(H.n++); H.notes.set(id, { ...b.properties, contact: b.associations[0].to.id, type: b.associations[0].types[0].associationTypeId }); if (H.loseCreate) { H.loseCreate--; return new Response('{"message":"timeout"}', { status: 504 }); } return new Response(JSON.stringify({ id }), { status: 201 }); }
    if ((x = u.pathname.match(/^\/crm\/v4\/objects\/contacts\/(\d+)\/associations\/notes$/))) return new Response(JSON.stringify({ results: [...H.notes].filter(([, n]) => n.contact === x[1]).map(([id]) => ({ toObjectId: +id })) }));
    if (u.pathname === "/crm/v3/objects/notes/batch/read") return new Response(JSON.stringify({ results: b.inputs.filter((i) => H.notes.has(i.id)).map((i) => ({ id: i.id, properties: { hs_note_body: H.notes.get(i.id).hs_note_body } })) }));
    if ((x = u.pathname.match(/^\/crm\/v3\/objects\/notes\/(\d+)$/))) {
      if (!H.notes.has(x[1])) return new Response("{}", { status: 404 });
      if (m === "PATCH") { Object.assign(H.notes.get(x[1]), b.properties); return new Response("{}"); }
      if (m === "DELETE") { H.notes.delete(x[1]); return new Response(null, { status: 204 }); }
    }
    return new Response('{"message":"?"}', { status: 400 });
  };
  return H;
}

test("HubSpot: off without a key; with one, new records become notes, edits update, deletes remove, failures retry later", async () => {
  const env = makeEnv({ FREE_ONLY_COURSES: "b1", HUBSPOT_SINCE: "2000-01-01T00:00:00Z" }), call = caller(env), L = env._ledger.inst, H = fakeHub();
  const t = await token("hs1", "hs1@example.com"); L.grant({ uid: "hs1", courses: ["b1"], actor: "t" });
  assert.equal((await call("POST", "/v1/feedback", { auth: t, json: { course: "b1", kind: "exam", result: "passed", text: "Great <b>course</b>", consent_quote: true, consent_text: "You may quote me." } })).status, 200);
  L.notifyOn({ uid: "hs1", email: "hs1@example.com", course: "b2" });
  assert.deepEqual(await hubspotSync(env), { off: true }); assert.equal(H.calls.length, 0);
  const A = (m, p) => call(m, p, { auth: env.ADMIN_KEY });
  let st = (await A("GET", "/v1/admin/hubspot")).body; assert.equal(st.key, false); assert.equal(st.waiting, 2);
  env.HUBSPOT_TOKEN = "pat-test";
  let r = await hubspotSync(env); assert.deepEqual(r, { up: 2, gone: 0, failed: 0 });
  assert.equal(H.contacts.size, 1); assert.equal(H.notes.size, 2);
  const fb = [...H.notes.values()].find((n) => n.hs_note_body.includes("Exam result"));
  assert.equal(fb.type, 202); assert.ok(fb.hs_note_body.includes("May quote: YES")); assert.ok(fb.hs_note_body.includes("&lt;b&gt;"), "HTML escaped");
  assert.ok(H.calls.every((c) => c.auth === "Bearer pat-test")); assert.ok(!H.calls.some((c) => /subscri|communication/.test(c.path)), "never touches subscriptions");
  assert.deepEqual(await hubspotSync(env), { up: 0, gone: 0, failed: 0 }, "nothing new, nothing sent");
  // edit -> same note updated; delete -> note gone
  L.sql.exec("DELETE FROM rate_hits");
  await call("POST", "/v1/feedback", { auth: t, json: { course: "b1", kind: "exam", result: "passed", text: "Changed", consent_quote: false } });
  r = await hubspotSync(env); assert.equal(r.up, 1); assert.equal(H.notes.size, 2); assert.ok([...H.notes.values()].some((n) => n.hs_note_body.includes("Changed") && n.hs_note_body.includes("May quote: NO")));
  await call("DELETE", "/v1/feedback/exam?course=b1", { auth: t });
  L.notifyOff({ uid: "hs1", course: "b2" });
  r = await hubspotSync(env); assert.equal(r.gone, 2); assert.equal(H.notes.size, 0);
  // HubSpot down: learner unaffected, record waits and is retried later
  L.sql.exec("DELETE FROM rate_hits"); H.fail = 5;
  assert.equal((await call("POST", "/v1/feedback", { auth: t, json: { course: "b1", kind: "mock", rating: 4 } })).status, 200);
  r = await hubspotSync(env); assert.equal(r.failed, 1);
  st = (await A("GET", "/v1/admin/hubspot")).body; assert.equal(st.failed.length, 1); assert.equal(st.waiting, 0, "waits until its retry time");
  L.sql.exec("UPDATE hs_sync SET next_at = '2000-01-01T00:00:00.000Z'"); H.fail = 0;
  r = await hubspotSync(env); assert.equal(r.up, 1); assert.equal(H.notes.size, 1);
  assert.equal((await A("GET", "/v1/admin/hubspot")).body.failed.length, 0);
});

test("HubSpot: only records from HUBSPOT_SINCE; older ones are counted, not copied; test orders never; cron beat runs only the copy", async () => {
  const env = makeEnv({ FREE_ONLY_COURSES: "b1", HUBSPOT_TOKEN: "pat-test" }), L = env._ledger.inst, H = fakeHub();
  L.notifyOn({ uid: "old1", email: "old@example.com", course: "b2" });
  env.HUBSPOT_SINCE = new Date(Date.now() + 1000).toISOString();
  await new Promise((r) => setTimeout(r, 1100));
  L.notifyOn({ uid: "new1", email: "new@example.com", course: "b2" });
  L.notifyOn({ uid: "tst", email: "tst@example.com", course: "b2", test: true });
  const st = (await caller(env)("GET", "/v1/admin/hubspot", { auth: env.ADMIN_KEY })).body;
  assert.equal(st.older_not_copied.notify, 1); assert.equal(st.waiting, 1);
  const waits = []; await worker.scheduled({ cron: HS_CRON, scheduledTime: Date.now() }, env, { waitUntil: (p) => waits.push(p) }); await Promise.all(waits);
  assert.equal(waits.length, 1, "the 5-minute beat runs only the HubSpot copy");
  assert.deepEqual([...H.contacts.keys()], ["new@example.com"]);
});

const free = (L) => { L.sql.exec("DELETE FROM rate_hits"); L.sql.exec("UPDATE hs_sync SET next_at = NULL, lease_at = NULL"); };

test("HubSpot (Jamie 21:06): test/reviewer/owner feedback and older unknown rows are never copied; genuine ones are", async () => {
  const env = makeEnv({ FREE_ONLY_COURSES: "b1", HUBSPOT_SINCE: "2000-01-01T00:00:00Z", HUBSPOT_TOKEN: "pat-test" }), call = caller(env), L = env._ledger.inst, H = fakeHub();
  const real = await token("r1", "r1@example.com"), own = await token("o1", "o1@example.com"), rev = await token("v1", "v1@example.com"), unv = await token("u1", "u1@example.com", { email_verified: false });
  L.grant({ uid: "o1", courses: ["*"], actor: "t" });
  await call("POST", "/v1/admin/reviewers", { auth: env.ADMIN_KEY, json: { email: "v1@example.com" } }).catch(() => {});
  L.sql.exec("INSERT OR IGNORE INTO reviewers (k, uid, email, added) VALUES ('v1','v1','v1@example.com','2000')");
  for (const [t, kind] of [[real, "l2"], [own, "l2"], [rev, "l2"], [unv, "l2"]]) assert.equal((await call("POST", "/v1/feedback", { auth: t, json: { course: "b1", kind, rating: 5, text: "fine" } })).status, 200);
  L.sql.exec("INSERT INTO feedback (uid, course, kind, email, rating, consent_quote, lang, at, test) VALUES ('old','b1','l2','old@example.com',4,0,'en','2026-12-31T21:00:00Z',NULL)");
  const r = await hubspotSync(env);
  assert.equal(r.up, 1, JSON.stringify(r)); assert.deepEqual([...H.contacts.keys()], ["r1@example.com"], "only the genuine, verified member");
  const st = (await call("GET", "/v1/admin/hubspot", { auth: env.ADMIN_KEY })).body; assert.equal(st.older_not_copied.feedback, 1); assert.ok(st.older_not_copied.test_feedback_never >= 2);
});

test("HubSpot (Jamie 21:06): same-email edit updates; changed email moves the note to the new person; delete; overlapping runs; lost create answer -> no duplicate", async () => {
  const env = makeEnv({ FREE_ONLY_COURSES: "b1", HUBSPOT_SINCE: "2000-01-01T00:00:00Z", HUBSPOT_TOKEN: "pat-test" }), call = caller(env), L = env._ledger.inst, H = fakeHub();
  L.grant({ uid: "m1", courses: ["b1"], actor: "t" });
  const a = await token("m1", "first@example.com"), b = await token("m1", "second@example.com");
  await call("POST", "/v1/feedback", { auth: a, json: { course: "b1", kind: "mock", rating: 3, text: "one" } });
  // overlapping runs: the second run sees the record leased and does nothing
  const p1 = L.hsPlan({ since: env.HUBSPOT_SINCE }), p2 = L.hsPlan({ since: env.HUBSPOT_SINCE });
  assert.equal(p1.up.length, 1); assert.equal(p2.up.length, 0, "leased"); free(L);
  // lost answer after create: the note exists in HubSpot, we never heard; next run finds it by its ref line
  H.loseCreate = 1; let r = await hubspotSync(env); assert.equal(r.failed, 1); assert.equal(H.notes.size, 1); free(L);
  r = await hubspotSync(env); assert.equal(r.up, 1); assert.equal(H.notes.size, 1, "no duplicate");
  const firstContact = H.contacts.get("first@example.com"), [nid] = [...H.notes.keys()];
  // same email edit: same note, same contact
  free(L); await call("POST", "/v1/feedback", { auth: a, json: { course: "b1", kind: "mock", rating: 4, text: "two" } });
  await hubspotSync(env); assert.deepEqual([...H.notes.keys()], [nid]); assert.ok(H.notes.get(nid).hs_note_body.includes("two"));
  // changed email: old note deleted, new note on the new person's contact; nothing sent to the old contact
  free(L); await call("POST", "/v1/feedback", { auth: b, json: { course: "b1", kind: "mock", rating: 5, text: "three" } });
  H.calls.length = 0; r = await hubspotSync(env); assert.equal(r.up, 1);
  assert.equal(H.notes.size, 1); const [n2] = [...H.notes.values()]; assert.equal(n2.contact, H.contacts.get("second@example.com")); assert.notEqual(n2.contact, firstContact);
  assert.ok(!H.calls.some((c) => c.m === "PATCH"), "never patched the old contact's note"); assert.ok(n2.hs_note_body.includes("three"));
  // delete
  free(L); await call("DELETE", "/v1/feedback/mock?course=b1", { auth: b }); r = await hubspotSync(env); assert.equal(r.gone, 1); assert.equal(H.notes.size, 0);
});

test("HubSpot key check: a missing permission stops the copy and shows in /v1 (no records made); fixed key works", async () => {
  const env = makeEnv({ FREE_ONLY_COURSES: "b1", HUBSPOT_SINCE: "2000-01-01T00:00:00Z", HUBSPOT_TOKEN: "pat-test" }), call = caller(env), L = env._ledger.inst, H = fakeHub();
  L.notifyOn({ uid: "k1", email: "k1@example.com", course: "b2" });
  H.deny = /\/notes/;
  let r = await hubspotSync(env); assert.equal(r.off, true); assert.equal(r.check.notes_write, "missing"); assert.equal(r.check.contacts_write, "ok");
  assert.equal(H.contacts.size, 0); assert.equal(H.notes.size, 0);
  assert.ok(!H.calls.some((c) => c.m === "POST" || c.m === "DELETE"), "the check makes nothing");
  const v1 = (await call("GET", "/v1")).body.setup; assert.equal(v1.hubspot, true); assert.equal(v1.hubspot_check.ok, false); assert.deepEqual(v1.hubspot_copy, { copied: 0, retrying: 0 });
  H.deny = null; r = await call("POST", "/v1/admin/hubspot/run", { auth: env.ADMIN_KEY }); assert.equal(r.body.up, 1);
  assert.equal((await call("GET", "/v1")).body.setup.hubspot_check.ok, true);
});

test("HubSpot (Jamie 23:03): lost create answer, then the record is deleted or the email changes before the next run: nothing left behind, nothing on the wrong contact", async () => {
  const env = makeEnv({ FREE_ONLY_COURSES: "b1", HUBSPOT_SINCE: "2000-01-01T00:00:00Z", HUBSPOT_TOKEN: "pat-test" }), call = caller(env), L = env._ledger.inst, H = fakeHub();
  L.grant({ uid: "c1", courses: ["b1"], actor: "t" }); L.grant({ uid: "c2", courses: ["b1"], actor: "t" });
  // (a) lost answer then delete
  const a = await token("c1", "c1@example.com");
  await call("POST", "/v1/feedback", { auth: a, json: { course: "b1", kind: "mock", rating: 3 } });
  H.loseCreate = 1; let r = await hubspotSync(env); assert.equal(r.failed, 1); assert.equal(H.notes.size, 1, "HubSpot made it, we never heard");
  await call("DELETE", "/v1/feedback/mock?course=b1", { auth: a }); free(L);
  r = await hubspotSync(env); assert.equal(r.gone, 1, JSON.stringify(r)); assert.equal(H.notes.size, 0, "found by ref line and deleted");
  assert.equal(L.one("SELECT COUNT(*) n FROM hs_sync").n, 0);
  // (b) lost answer then email change
  const b1 = await token("c2", "old2@example.com"), b2 = await token("c2", "new2@example.com");
  free(L); await call("POST", "/v1/feedback", { auth: b1, json: { course: "b1", kind: "l2", rating: 4, text: "hi" } });
  H.loseCreate = 1; r = await hubspotSync(env); assert.equal(r.failed, 1); const oldC = H.contacts.get("old2@example.com"); assert.equal([...H.notes.values()][0].contact, oldC);
  free(L); await call("POST", "/v1/feedback", { auth: b2, json: { course: "b1", kind: "l2", rating: 5, text: "hello" } });
  H.calls.length = 0; r = await hubspotSync(env); assert.equal(r.up, 1, JSON.stringify(r));
  assert.equal(H.notes.size, 1); const [n] = [...H.notes.values()]; assert.equal(n.contact, H.contacts.get("new2@example.com")); assert.ok(n.hs_note_body.includes("hello"));
  assert.ok(!H.calls.some((c) => c.m === "PATCH" && /notes/.test(c.path)), "the old contact's note was deleted, never updated");
  // (c) the lookup itself fails: the record waits, nothing deleted blindly, retried later
  free(L); await call("DELETE", "/v1/feedback/l2?course=b1", { auth: b2 }); H.fail = 1;
  r = await hubspotSync(env); assert.equal(r.failed, 1); assert.equal(H.notes.size, 1); free(L);
  r = await hubspotSync(env); assert.equal(r.gone, 1); assert.equal(H.notes.size, 0);
});
