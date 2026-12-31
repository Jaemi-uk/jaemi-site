// HubSpot copy (Jaemi 31 Dec 20:46): records from HUBSPOT_SINCE become notes on the contact; deletes follow; no marketing; cron-only.
import test from "node:test";
import assert from "node:assert/strict";
import { makeEnv, caller, token, worker } from "./harness.mjs";
import { hubspotSync, HS_CRON } from "../src/index.js";

function fakeHub() {
  const H = { contacts: new Map(), notes: new Map(), calls: [], n: 100, fail: 0 };
  globalThis.hsFake = async (url, init) => {
    const u = new URL(url), m = init.method || "GET", b = init.body ? JSON.parse(init.body) : null; H.calls.push({ m, path: u.pathname, b, auth: init.headers.authorization });
    if (H.fail) { H.fail--; return new Response('{"message":"down"}', { status: 503 }); }
    let x;
    if ((x = u.pathname.match(/^\/crm\/v3\/objects\/contacts\/(.+)$/)) && m === "GET") { const id = H.contacts.get(decodeURIComponent(x[1])); return id ? new Response(JSON.stringify({ id })) : new Response("{}", { status: 404 }); }
    if (u.pathname === "/crm/v3/objects/contacts" && m === "POST") { const id = String(H.n++); H.contacts.set(b.properties.email, id); return new Response(JSON.stringify({ id }), { status: 201 }); }
    if (u.pathname === "/crm/v3/objects/notes" && m === "POST") { const id = String(H.n++); H.notes.set(id, { ...b.properties, contact: b.associations[0].to.id, type: b.associations[0].types[0].associationTypeId }); return new Response(JSON.stringify({ id }), { status: 201 }); }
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
