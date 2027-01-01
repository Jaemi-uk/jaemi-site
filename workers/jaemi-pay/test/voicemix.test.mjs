// Jaemi 26 Dec 16:04: the examiner's voice must never change. Fails if a mock could mix voices:
// every live line goes to Azure with the one fixed voice, even with a stored or env override, and every saved
// mock line has the format of that same route (so none came from another voice service).
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { token, makeEnv, caller } from "./harness.mjs";
import { VOICES } from "../src/media.js";

test("live lines use the fixed voice whatever a setting or env says", async () => {
  const env = makeEnv({ TTS_VOICE_M: "en-GB-ThomasNeural", TTS_VOICE_F: "en-GB-LibbyNeural", TTS_PER_MINUTE: "1000", TTS_PER_10S: "1000" });
  const call = caller(env), real = globalThis.fetch, sent = [];
  globalThis.fetch = async (url, init) => { if (!String(url).includes(".tts.speech.microsoft.com/")) return real(url, init); sent.push(String(init.body)); return new Response(Buffer.from("ID3fake"), { headers: { "content-type": "audio/mpeg" } }); };
  env.AZURE_SPEECH_KEY = "az-test";
  try {
    await call("POST", "/v1/admin/grant", { auth: env.ADMIN_KEY, json: { uid: "vm1", courses: ["b1"] } });
    const t = await token("vm1", "vm1@example.com");
    const s = await call("POST", "/v1/mock/start", { auth: t, json: {} });
    for (const v of ["m", "f"]) assert.equal((await call("POST", "/v1/mock/tts", { auth: t, json: { text: "One voice " + v, voice: v }, headers: { "x-jaemi-mock-pass": s.body.mock_pass } })).status, 200);
    assert.match(sent[0], new RegExp(`name="${VOICES.m}"`)); assert.match(sent[1], new RegExp(`name="${VOICES.f}"`));
    assert.ok(!sent.some((b) => /Thomas|Libby/.test(b)), "an override voice reached Azure");
  } finally { globalThis.fetch = real; }
});

test("every saved examiner line has the format of the live voice route (24 kHz, 48 kbps mono MP3)", () => {
  let ff = true; try { execFileSync("ffprobe", ["-version"], { stdio: "ignore" }); } catch { ff = false; }
  if (!ff) return; // CI without ffprobe: the voice lock above still runs
  const root = new URL("../../../lab/b1-speak/audio/", import.meta.url).pathname, bad = [];
  for (const d of ["m2", "f2"]) for (const f of readdirSync(root + d)) {
    const out = execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=sample_rate,bit_rate,channels", "-of", "csv=p=0", root + d + "/" + f]).toString().trim();
    if (out !== "24000,1,48000") bad.push(d + "/" + f + " " + out);
  }
  assert.deepEqual(bad.slice(0, 5), [], bad.length + " saved lines in another format");
});
