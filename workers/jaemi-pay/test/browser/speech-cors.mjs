// Real-browser check of the speech call across origins (Jamie 2 Jan 12:59 point 1): Chromium loads a page from
// https://jaemispace.com and runs the real JaemiPay.speech code from assets/jaemi-pay.js against the real Worker
// (in-memory ledger, fake Whisper) at https://api.jaemispace.com, so the browser does its own CORS preflight.
// Both host names point at a local HTTPS server with a throwaway certificate. Run: node test/browser/speech-cors.mjs
import https from "node:https";
import { execSync } from "node:child_process";
import { readFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { makeEnv, token, worker } from "../harness.mjs";

const dir = mkdtempSync(join(tmpdir(), "cors-"));
execSync(`openssl req -x509 -newkey rsa:2048 -nodes -keyout ${dir}/k.pem -out ${dir}/c.pem -days 1 -subj /CN=jaemispace.com -addext "subjectAltName=DNS:jaemispace.com,DNS:api.jaemispace.com,DNS:evil.example" 2>/dev/null`);
const env = makeEnv({ FREE_ONLY_COURSES: "b1", B1_SPEECH: "on", WAI_UNITS_DAY: "9000", WAI_UNITS_SPEECH: "1400", WAI_MOCK_FINISH_BUFFER: "600" });
const whisper = []; const base = env.AI.run.bind(env.AI);
env.AI.run = async (m, i) => (m.includes("whisper") ? (whisper.push(1), { text: "hello there", transcription_info: { duration: 2 } }) : base(m, i));
env._ledger.inst.grant({ uid: "br1", courses: ["b1"], actor: "t" });
const tok = await token("br1", "br1@example.com");
const src = readFileSync(new URL("../../../../assets/jaemi-pay.js", import.meta.url), "utf8");
const fn = src.match(/\n    async speech\(blob, meta = \{\}, signal\) \{[\s\S]*?\n    \},\n/)[0].trim().replace(/^async speech/, "async function speech").replace(/\},$/, "}");
const seen = [];
const page = (origin) => `<!doctype html><script>
const API = "https://api.jaemispace.com/v1", MOCK = { pass: null }, mockLive = () => false, idToken = async () => ${JSON.stringify(tok)};
${fn}
function wav(ms){const n=Math.round(ms*32),b=new Uint8Array(44+n),v=new DataView(b.buffer),w=(o,s)=>[...s].forEach((c,i)=>b[o+i]=c.charCodeAt(0));w(0,"RIFF");v.setUint32(4,36+n,true);w(8,"WAVE");w(12,"fmt ");v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,16000,true);v.setUint32(28,32000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);w(36,"data");v.setUint32(40,n,true);return new Blob([b],{type:"audio/wav"});}
window.run = async () => { try {
  const k = await (await fetch(API + "/b1/speech/token?lesson=l3", { headers: { authorization: "Bearer " + (await idToken()) } })).json();
  return speech(wav(3000), { type: "audio/wav", ms: 3000, attempt: "br-l3q1:1", lesson: "l3", context: "lesson", token: k.token }, undefined).then((r) => ({ ok: true, r }), (e) => ({ ok: false, e: String(e) }));
} catch (e) { return { ok: false, e: String(e) }; } };
</script>`;
const server = https.createServer({ key: readFileSync(dir + "/k.pem"), cert: readFileSync(dir + "/c.pem") }, async (req, res) => {
  const host = req.headers.host;
  if (host !== "api.jaemispace.com") { res.writeHead(200, { "content-type": "text/html" }); return res.end(page("https://" + host)); }
  seen.push(req.method + " " + req.url);
  const chunks = []; for await (const c of req) chunks.push(c);
  const r = await worker.fetch(new Request("https://api.jaemispace.com" + req.url, { method: req.method, headers: req.headers, body: ["GET", "HEAD", "OPTIONS"].includes(req.method) ? undefined : Buffer.concat(chunks) }), env, {});
  const h = {}; r.headers.forEach((v, k) => (h[k] = v)); res.writeHead(r.status, h); res.end(Buffer.from(await r.arrayBuffer()));
});
await new Promise((ok) => server.listen(443, "127.0.0.1", ok));
const noProxy = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/proxy/i.test(k)));
const browser = await chromium.launch({ env: noProxy, args: ["--no-proxy-server", "--host-resolver-rules=MAP jaemispace.com 127.0.0.1, MAP api.jaemispace.com 127.0.0.1, MAP evil.example 127.0.0.1", "--ignore-certificate-errors"] });
let failures = 0; const check = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) failures++; };
try {
  const p = await browser.newPage({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" }); p.on("pageerror", (e) => console.log("pageerror", e.message)); p.on("console", (m) => console.log("console", m.text()));
  await p.goto("https://jaemispace.com/"); const good = await p.evaluate(() => window.run());
  check(good.ok && good.r.status === 200 && good.r.body.text === "hello there", "jaemispace.com: preflight passes, answer transcribed " + JSON.stringify(good));
  check(seen.some((s) => s.startsWith("OPTIONS /v1/b1/speech")), "the browser sent its own preflight");
  const n = whisper.length;
  await p.goto("https://evil.example/"); const bad = await p.evaluate(() => window.run());
  check(!bad.ok, "another origin: the browser blocks the call " + JSON.stringify(bad));
  check(whisper.length === n, "no Whisper call from another origin");
} finally { await browser.close(); server.close(); }
console.log(failures ? failures + " failed" : "all passed"); process.exit(failures ? 1 : 0);
