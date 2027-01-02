// jaemi-pay.js sign-up copy to HubSpot (Website thread 2 Jan, c5f908e1): marked sent only on a 2xx; a failure can retry; one send per page.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const src = readFileSync(new URL("../../../assets/jaemi-pay.js", import.meta.url), "utf8");
const m = src.match(/const HUB = [^\n]+\n[\s\S]*?\n  function hub\(u, opt\) \{[\s\S]*?\n  \}\n/);
async function run(status) {
  const store = {}, g = globalThis, saved = { localStorage: g.localStorage, window: g.window, location: g.location, fetch: g.fetch };
  g.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } }; g.window = {}; g.location = { href: "https://x/" };
  let sent = 0; g.fetch = (u, o) => { sent++; assert.equal(o.keepalive, true); return status === "net" ? Promise.reject(new Error("x")) : Promise.resolve({ ok: status < 300 }); };
  try {
    const hub = new Function(m[0] + "\nreturn hub;")(), u = { uid: "u1", email: "a@b.c", displayName: "A B" };
    hub(u, true); hub(u, true); const sameTick = sent; await new Promise((r) => setTimeout(r, 5));
    const flag = store.jm_hub_u1; hub(u, true); await new Promise((r) => setTimeout(r, 5));
    return { sameTick, flag, opt: store.jm_opt_u1, total: sent };
  } finally { Object.assign(g, saved); }
}
test("hub(): flag only after HubSpot accepts; failures retry; never two at once", async () => {
  assert.ok(m, "hub() found");
  assert.deepEqual(await run(200), { sameTick: 1, flag: "1", opt: "1", total: 1 });
  assert.deepEqual(await run(400), { sameTick: 1, flag: undefined, opt: "1", total: 2 });
  assert.deepEqual(await run("net"), { sameTick: 1, flag: undefined, opt: "1", total: 2 });
});
