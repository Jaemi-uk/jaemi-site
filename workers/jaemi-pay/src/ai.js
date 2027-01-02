// Multi-provider AI for every Jaemi feature (today: the B1 examiner). One switch, many providers.
//
// A "slot" is one "provider:model" or a fallback chain "a, b, c" (up to 6), tried in order when one is
// missing its key, over its monthly cap or budget, rate-limited or down.
//
// Providers with the same OpenAI-style API share one adapter, so adding a new one is one line in PROVIDERS.
// Each provider reads its own secret (e.g. OPENAI_API_KEY) that Jaemi adds in Cloudflare herself.
// Every call is logged (tokens, time, estimated cost) in the ledger; reports show it by provider and model.

import { ledger } from "./ledger.js";
import { usageAlert, onceAlert } from "./media.js";

// Cloudflare Workers AI gives 10,000 free neurons a day; we count calls as an estimate (about 20 neurons a call).
export const waiDailyCalls = (env) => +(env.WORKERS_AI_CALLS_PER_DAY || 450);
const day = () => new Date().toISOString().slice(0, 10);

export const PROVIDERS = {
  anthropic:   { label: "Anthropic Claude", fmt: "anthropic", key: "ANTHROPIC_API_KEY", url: "https://api.anthropic.com/v1/messages" },
  openai:      { label: "OpenAI", fmt: "openai", key: "OPENAI_API_KEY", url: "https://api.openai.com/v1/chat/completions", json: "schema" },
  gemini:      { label: "Google Gemini (paid plan only in UK/EU)", fmt: "gemini", key: "GEMINI_API_KEY" },
  "workers-ai":{ label: "Cloudflare Workers AI (free daily allowance)", fmt: "workers-ai", free: true },
  mistral:     { label: "Mistral", fmt: "openai", key: "MISTRAL_API_KEY", url: "https://api.mistral.ai/v1/chat/completions", json: "schema" },
  groq:        { label: "Groq", fmt: "openai", key: "GROQ_API_KEY", url: "https://api.groq.com/openai/v1/chat/completions", json: "object" },
  deepseek:    { label: "DeepSeek", fmt: "openai", key: "DEEPSEEK_API_KEY", url: "https://api.deepseek.com/chat/completions", json: "object" },
  xai:         { label: "xAI Grok", fmt: "openai", key: "XAI_API_KEY", url: "https://api.x.ai/v1/chat/completions", json: "schema" },
  openrouter:  { label: "OpenRouter (hundreds of models)", fmt: "openai", key: "OPENROUTER_API_KEY", url: "https://openrouter.ai/api/v1/chat/completions", json: "schema" },
  together:    { label: "Together AI", fmt: "openai", key: "TOGETHER_API_KEY", url: "https://api.together.xyz/v1/chat/completions", json: "schema" },
  fireworks:   { label: "Fireworks AI", fmt: "openai", key: "FIREWORKS_API_KEY", url: "https://api.fireworks.ai/inference/v1/chat/completions", json: "schema" },
  cerebras:    { label: "Cerebras", fmt: "openai", key: "CEREBRAS_API_KEY", url: "https://api.cerebras.ai/v1/chat/completions", json: "schema" },
  custom:      { label: "Any OpenAI-compatible API (URL in AI settings)", fmt: "openai", key: "CUSTOM_AI_API_KEY", json: "schema" },
  off:         { label: "Off (simple examiner only)", fmt: "off", free: true },
};

const ONE_RE = /^([a-z-]+)(?::(.{2,120}))?$/;
const MODEL_RE = /^[A-Za-z0-9@._\/:+-]{2,120}$/;
export const splitChain = (v) => String(v || "").split(",").map((x) => x.trim()).filter(Boolean);
export function parseSpec(spec) {
  const m = ONE_RE.exec(spec); if (!m) return null;
  const p = PROVIDERS[m[1]]; if (!p) return null;
  if (m[1] === "off") return m[2] ? null : { provider: "off", model: "", p };
  if (!m[2] || !MODEL_RE.test(m[2])) return null;
  if (m[1] === "workers-ai" && !m[2].startsWith("@cf/")) return null;
  return { provider: m[1], model: m[2], p };
}
export const validSlot = (v) => { const a = splitChain(v); return a.length > 0 && a.length <= 6 && a.every((x) => parseSpec(x)); };

// Which providers are ready (key present: yes/no only, never the key).
export function providerStatus(env) {
  return Object.entries(PROVIDERS).map(([id, p]) => ({ id, label: p.label, ready: p.fmt === "off" || (p.fmt === "workers-ai" ? !!env.AI : !!(p.key && env[p.key])), secret: p.key || null, free: !!p.free }));
}

/* ---- settings stored in the ledger (settings key "ai_limits"):
   { monthly_calls: {openai: 5000, ...}, monthly_budget_usd: {anthropic: 20, ...},
     prices: {"anthropic:claude-haiku-5-5": [in_usd_per_mtok, out_usd_per_mtok], ...}, custom_url: "https://..." } */
export async function aiLimits(env) { return (await ledger(env).getSetting({ k: "ai_limits" })) || {}; }

// Runs the chain. ctx = {tier: "free"|"paid", kind: "turn"|"report"|"test", overflowLimit}
// Cloudflare Workers AI units (neurons) per million tokens [input, output], from Cloudflare's price list (26 Dec 2026).
export const WAI_UNITS = { "@cf/google/gemma-4-26b-a4b-it": [9091, 27273], "@cf/zai-org/glm-4.7-flash": [5500, 36400] };
// Qwen3 30B (@cf/qwen/qwen3-30b-a3b-fp8) left out: Cloudflare retired it on 20 Nov 2026 (HTTP 410, code 5028).
// Reasoning models: thinking switched off (chat_template_kwargs.enable_thinking, per their Cloudflare model pages), or
// they spend the whole allowance thinking and answer nothing (real run, 26 Dec).
const WAI_NO_THINK = new Set(["@cf/google/gemma-4-26b-a4b-it", "@cf/zai-org/glm-4.7-flash"]);
// Daily unit limits: mock 7,000 + help 1,500 = 8,500, leaving 1,500 of Cloudflare's 10,000 free a day in reserve.
// Upper bound on input tokens: Latin text at 2 characters a token (real tokenisers average about 4), any other
// character (Chinese, emoji) at 1.5 tokens, the JSON answer format too, and 64 for the chat template.
export function tokensUpper(system, user, schema) {
  const txt = String(system || "") + String(user || "") + (schema ? JSON.stringify(schema) : "");
  let a = 0, o = 0; for (const ch of txt) (ch.charCodeAt(0) < 128 ? a++ : o++);
  return Math.ceil(a / 2) + Math.ceil(o * 1.5) + 64;
}
// After a Workers AI call: real usage known -> give back the over-booking. Unknown usage -> the full booking stays
// (fail closed). Real usage ABOVE the booking (should never happen with the bound above) is recorded truthfully and
// stops all further free-AI calls that day.
async function settleUnits(L, booked, usage) {
  if (!booked || !usage || !Number.isFinite(usage.in) || !Number.isFinite(usage.out)) return;
  const real = Math.ceil((usage.in * booked.price[0] + usage.out * booked.price[1]) / 1e6);
  if (booked.mk) await L.settleMockUnits({ mk: booked.mk, day: booked.day, booked: booked.est, real, fromRes: booked.fromRes }).catch(() => {});
  else await L.adjustUnits({ pool: booked.pool, day: booked.day, delta: booked.est - real }).catch(() => {});
  if (real > booked.est) await L.take({ key: "waiu:over:" + booked.day, limit: 1, ttl_s: 172800 }).catch(() => {});
}
// Units reserved for a whole free-AI mock at Start (all turns, retries and the report, from the measured run), and the
// part of the mock pool kept back so a mock that is already running can always finish.
export const unitsPerMock = (env) => +(env.WAI_UNITS_PER_MOCK || 300);
export const mockFinishBuffer = (env) => +(env.WAI_MOCK_FINISH_BUFFER || 1000);
export const unitsFor = (env, pool) => pool === "help" ? +(env.WAI_UNITS_HELP || 1500) : pool === "speech" ? +(env.WAI_UNITS_SPEECH || 1400) : pool === "speechtest" ? +(env.SPEECH_TEST_UNITS_DAY || 1500) : pool === "mock" ? +(env.WAI_UNITS_MOCK || 7000) : Math.min(+(env.WAI_UNITS_DAY || 8500), 9500);
export async function runChain(env, slot, ctx, system, user, schema, maxTokens, effort) {
  const L = ledger(env), limits = await aiLimits(env);
  // One model for the whole mock (Jaemi 26 Dec 16:04, Jamie 16:25): the exact model and answer format that first answered
  // in a mock are kept for it (ledger pinGet/pinSet), even if the admin list changes meanwhile; it is asked first for the
  // rest of the mock, and another is used only after a real failure, which then stays for the rest of it.
  const base = splitChain(slot), pinKey = ctx.mock ? ctx.mock + ":" + ctx.kind : null, pin = pinKey ? await L.pinGet({ mk: pinKey }) : null; // turns and the report each keep their own
  const chain = pin && pin.spec ? [pin.spec, ...base.filter((x) => x !== pin.spec)] : base;
  const fmtFor = (k) => (pin && pin.spec === chain[k] && pin.fmt) || waiFormat(env, ctx.kind);
  let last;
  for (let i = 0; i < chain.length; i++) {
    const s = parseSpec(chain[i]);
    if (!s) { last = aiErr("ai_error"); continue; }
    if (s.provider === "off") { last = Object.assign(new Error("AI examiner is switched off."), { status: 503, code: "ai_off" }); break; }
    // Free learners, free places, visitors and lesson helpers for them never reach a provider that costs money,
    // whatever the admin settings say (Jaemi 26 Dec: free must cost £0). Only paying customers and tests do.
    // (env._aisample is set only inside the one-off locked test route, never from settings: it lets that run try Groq.)
    if (ctx.tier !== "paid" && ctx.tier !== "test" && !s.p.free && !(env._aisample && s.provider === "groq")) { last = last || aiErr("free_ai_used_up"); continue; }
    if (s.p.key && !env[s.p.key]) { last = aiErr("ai_not_configured"); continue; }
    if (s.provider === "workers-ai" && !env.AI) { last = aiErr("ai_not_configured"); continue; }
    // Money (Jamie 26 Dec 16:25, Jaemi 16:15 "must cap at 5 pounds per month"): every attempt at a provider that costs
    // money books its worst-case cost before it runs, on every limit at once (ledger bookSpend, one step), so calls at
    // the same moment can never pass a cap together. Limits: the per-provider monthly calls and dollars (admin) and
    // ONE cap for all paid AI together in pounds (PAID_CAP_GBP), counted with tax and a cautious exchange rate. A model
    // with no known price can't be booked, so it isn't called.
    let spend = null;
    if (!s.p.free) {
      const m = new Date().toISOString().slice(0, 7), pkey = s.provider + ":" + s.model;
      const price = (limits.prices && limits.prices[pkey]) || DEFAULT_PRICES[pkey];
      const capCalls = limits.monthly_calls && limits.monthly_calls[s.provider], capUsd = limits.monthly_budget_usd && limits.monthly_budget_usd[s.provider], capGbp = paidCapGbp(env);
      if (!price && (capUsd != null || capGbp != null)) { last = aiErr("ai_cap_reached"); continue; }
      const worstUsd = price ? Math.ceil(tokensUpper(system, user, schema) * price[0] + maxTokens * price[1]) : 0; // micro-dollars
      const used = capCalls != null || capUsd != null ? await L.aiMonth({ provider: s.provider }) : null;
      const counters = [];
      if (capCalls != null) counters.push({ key: `aicalls:${s.provider}:${m}`, amount: 1, limit: capCalls, seed: used.calls, per: null });
      if (capUsd != null) counters.push({ key: `aiusd:${s.provider}:${m}`, amount: worstUsd, limit: capUsd * 1e6, seed: used.cost_micros, per: 1 });
      if (capGbp != null) counters.push({ key: `paidgbp:${m}`, amount: toGbpMicros(env, worstUsd), limit: capGbp * 1e6, seed: 0, per: "gbp" });
      if (counters.length) {
        const b = await L.bookSpend({ counters });
        if (!b.ok) { last = aiErr(ctx.tier === "free" ? "free_ai_used_up" : "ai_cap_reached"); if (b.key.startsWith("paidgbp:")) await onceAlert(env, "paid-cap", "month", "Jaemi Pay: the monthly cap for paid AI is reached", "All paid AI together has reached this month's cap (PAID_CAP_GBP). No more paid AI calls until the 1st."); continue; }
        spend = { counters, price, worstUsd };
      }
    }
    // Free learners: every paid provider counts against the monthly overflow cap (atomic, can't overshoot).
    if (ctx.tier === "free" && !s.p.free) {
      const m = new Date().toISOString().slice(0, 7);
      const t = await L.take({ key: "ovf:" + m, limit: ctx.overflowLimit, ttl_s: 40 * 86400 });
      if (!t.ok) { last = aiErr("free_ai_used_up"); continue; }
      await usageAlert(env, "Claude for free learners (overflow cap)", "ovf", t.n - 1, t.n, ctx.overflowLimit, "AI calls");
    }
    if (s.provider === "workers-ai") {
      if ((await L.peek({ key: "wai:out:" + day() })).n > 0) { last = aiErr("free_ai_used_up"); continue; } // Cloudflare said "used up" in the last 10 minutes
      const w = await L.take({ key: "wai:" + day(), limit: 1e9, ttl_s: 172800 });
      await usageAlert(env, "Gemma 4 free daily allowance (estimate)", "wai", w.n - 1, w.n, waiDailyCalls(env), "AI calls", "day");
    }
    // Workers AI: a hard daily stop counted in Cloudflare's units (neurons), not calls (Jamie 26 Dec 14:01). The call
    // is booked before it runs from an estimate (its whole prompt and the most it may write), in its pool: "help"
    // (lesson help and answer checks) or "mock" (examiner and report), so a mock rush can't take the beginners' help.
    // Both pools together stay under the 10,000 free a day with a reserve. A model we have no unit price for is refused.
    let booked = null;
    if (s.provider === "workers-ai") {
      const price = WAI_UNITS[s.model];
      if (!price) { last = aiErr("free_ai_used_up"); continue; }
      const pool = ctx.kind === "help" || ctx.kind === "check" ? "help" : "mock";
      // A safe UPPER bound, not a guess (Jamie 26 Dec 14:59): every input token counted high (2 Latin characters or
      // 1/1.5 of a Chinese character per token, the answer format too, plus the chat template) and the most it may write.
      // Booked per provider attempt (a retry books again), on the day it was booked; real usage only gives back.
      const est = Math.ceil((tokensUpper(system, user, schema) * price[0] + maxTokens * price[1]) / 1e6);
      const bd = day();
      if ((await L.peek({ key: "waiu:over:" + bd })).n > 0) { last = aiErr("free_ai_used_up"); continue; }
      if (pool === "mock" && ctx.mock) {
        // A started mock books from the units reserved for it at Start (guard.js startMock), then from the pool's buffer.
        const d = await L.drawUnits({ mk: ctx.mock, amount: est, day: bd, poolLimit: unitsFor(env, "mock"), dayLimit: unitsFor(env, "all") });
        if (!d.ok) { last = aiErr("free_ai_used_up"); continue; }
        booked = { pool, est, price, day: d.day, mk: ctx.mock, fromRes: d.fromRes };
      } else {
        const b = await L.takeUnits({ pool, day: bd, amount: est, poolLimit: unitsFor(env, pool), dayLimit: unitsFor(env, "all") });
        if (!b.ok) { last = aiErr("free_ai_used_up"); continue; }
        booked = { pool, est, price, day: bd };
      }
    }
    const t0 = Date.now();
    try {
      const { out, usage } = await callOne(env, s, limits, system, user, schema, maxTokens, effort, { ...ctx, fmt: fmtFor(i) });
      await logCall(env, ctx, s, true, usage, Date.now() - t0, limits);
      await settleUnits(L, booked, usage);
      await settleSpend(env, L, spend, usage, false);
      if (pinKey && (!pin || pin.spec !== chain[i])) await L.pinSet({ mk: pinKey, spec: { spec: chain[i], fmt: s.provider === "workers-ai" ? fmtFor(i) : null } });
      return out;
    } catch (e) {
      await logCall(env, ctx, s, false, {}, Date.now() - t0, limits);
      await settleUnits(L, booked, e.usage);
      await settleSpend(env, L, spend, e.usage, !!e.refused);
      if (s.provider === "workers-ai" && e.code === "free_ai_used_up") {
        await L.take({ key: "wai:out:" + day(), limit: 1, ttl_s: 600 }); // skip Gemma for 10 minutes, then try again
        await onceAlert(env, "wai-out", "day", "Jaemi Pay: Gemma 4 free allowance used up today", "Cloudflare's free daily AI allowance (Gemma 4) is used up for today. Free learners get the simple examiner until 00:00 UTC.");
      }
      last = e;
      if (!(e.status >= 429) || i === chain.length - 1) break;
    }
  }
  throw last || aiErr("ai_error");
}

// One cap for all paid AI together, in pounds a month (Jaemi 26 Dec 16:15). Unset or blank = no pound cap (the admin
// per-provider caps still apply); 0 = no paid AI at all. Counted high: tax added (PAID_TAX, default 20%) and a cautious
// exchange rate (PAID_FX_USD_PER_GBP, default 1.15 dollars to the pound, below the real rate, so pounds are overstated).
export function paidCapGbp(env) { const v = String(env.PAID_CAP_GBP ?? "").trim(); return v === "" ? null : Math.max(0, +v || 0); }
export function toGbpMicros(env, usdMicros) { return Math.ceil(usdMicros * (1 + +(env.PAID_TAX ?? 0.2)) / Math.max(0.5, +(env.PAID_FX_USD_PER_GBP || 1.15))); }
// After the call: give back what real usage shows unused. Usage unknown (timeout, lost answer) = the whole booking stays;
// the provider refused the request outright (HTTP error) = nothing was generated, so it all goes back.
async function settleSpend(env, L, spend, usage, refused) {
  if (!spend) return;
  const known = usage && (usage.in != null || usage.out != null);
  if (!known && !refused) return;
  const realUsd = refused && !known ? 0 : Math.ceil((usage.in || 0) * spend.price[0] + (usage.out || 0) * spend.price[1]);
  const backUsd = spend.worstUsd - realUsd; // negative = real use above the booking, counted in full
  try {
    await L.settleSpend({ counters: spend.counters.map((c) => ({ key: c.key, back: c.per === 1 ? backUsd : c.per === "gbp" ? c.amount - toGbpMicros(env, realUsd) : 0 })) });
  } catch (e) { console.error("settleSpend", e.message); }
}

// Fallback prices ($ per million tokens, in, out) so costs are measured even before admin sets prices.
// Groq gpt-oss-120b: its paid list price, so it is booked against the pound cap even though the free plan charges nothing.
export const DEFAULT_PRICES = { "anthropic:claude-haiku-5-5": [0.1, 0.5], "anthropic:claude-sonnet-5-5": [2, 10], "groq:openai/gpt-oss-120b": [0.15, 0.75] };
async function logCall(env, ctx, s, ok, usage, ms, limits) {
  const price = (limits.prices && limits.prices[s.provider + ":" + s.model]) || DEFAULT_PRICES[s.provider + ":" + s.model];
  const cost = price ? Math.round(((usage.in || 0) * price[0] + (usage.out || 0) * price[1])) : 0; // $/Mtok * tokens = micro-dollars
  // Per mock: add this call's cost to the mock's running total (finished in the report route).
  if (ctx.mock && cost > 0) try { await ledger(env).take({ key: "mc:" + ctx.mock, amount: cost, limit: 1e12, ttl_s: 86400 }); } catch (e) { console.error("mock cost", e.message); }
  try { await ledger(env).aiLog({ tier: ctx.tier, kind: ctx.kind, provider: s.provider, model: s.model, ok, tok_in: usage.in, tok_out: usage.out, cost_micros: cost, ms }); } catch (e) { console.error("aiLog", e.message); }
}

async function callOne(env, s, limits, system, user, schema, maxTokens, effort, ctx = {}) {
  if (s.p.fmt === "anthropic") return claude(env, s, system, user, schema, maxTokens, effort);
  if (s.p.fmt === "gemini") return gemini(env, s, system, user, schema, maxTokens);
  if (s.p.fmt === "workers-ai") return workersAi(env, s, system, user, schema, maxTokens, ctx.fmt || waiFormat(env, ctx.kind));
  return openaiLike(env, s, limits, system, user, schema, maxTokens);
}

async function claude(env, s, system, user, schema, maxTokens, effort) {
  const r = await fetch(s.p.url, {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": String(env[s.p.key]).trim(), "anthropic-version": "2026-10-21" },
    body: JSON.stringify({ model: s.model, max_tokens: maxTokens, system, messages: [{ role: "user", content: user }], output_config: { effort, format: { type: "json_schema", schema } },
      // Haiku at low/medium effort: no thinking, so short examiner turns are never cut off by thinking tokens (ai_max_tokens) and cost less.
      ...(/haiku/.test(s.model) && /^(low|medium)$/.test(effort || "") ? { thinking: { type: "disabled" } } : {}) }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { console.error("anthropic", r.status, JSON.stringify(j).slice(0, 400)); throw httpErr(r.status); }
  if (j.stop_reason === "refusal" || j.stop_reason === "max_tokens") throw Object.assign(new Error("The AI examiner couldn't answer. Please try again."), { status: 502, code: "ai_" + j.stop_reason });
  const text = (j.content || []).filter((c) => c.type === "text").map((c) => c.text).join("");
  return { out: parseAi(text), usage: { in: j.usage && j.usage.input_tokens, out: j.usage && j.usage.output_tokens } };
}

async function openaiLike(env, s, limits, system, user, schema, maxTokens) {
  const url = s.provider === "custom" ? limits.custom_url : s.p.url;
  if (!url || !/^https:\/\//.test(url)) throw aiErr("ai_not_configured");
  const sys = s.p.json === "object" ? system + "\n\nReply with ONLY a JSON object matching this JSON Schema:\n" + JSON.stringify(schema) : system;
  const body = { model: s.model, max_tokens: maxTokens, messages: [{ role: "system", content: sys }, { role: "user", content: user }],
    response_format: s.p.json === "object" ? { type: "json_object" } : { type: "json_schema", json_schema: { name: "answer", strict: true, schema } } };
  // gpt-oss on Groq is a reasoning model: low effort and its reasoning left out of the reply, so short answers aren't cut off.
  if (s.provider === "groq" && /gpt-oss/.test(s.model)) Object.assign(body, { reasoning_effort: "low", include_reasoning: false });
  const r = await (env._fetch || fetch)(url, { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + String(env[s.p.key]).trim() }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { console.error(s.provider, r.status, JSON.stringify(j).slice(0, 400)); throw httpErr(r.status); }
  const c = (j.choices || [])[0] || {};
  if (c.finish_reason === "length") throw Object.assign(aiErr("ai_error"), { code: "ai_max_tokens", usage: { in: j.usage && j.usage.prompt_tokens, out: j.usage && j.usage.completion_tokens } });
  return { out: parseAi((c.message && c.message.content) || ""), usage: { in: j.usage && j.usage.prompt_tokens, out: j.usage && j.usage.completion_tokens } };
}

async function gemini(env, s, system, user, schema, maxTokens) {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(s.model)}:generateContent`, {
    method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": String(env.GEMINI_API_KEY).trim() },
    body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: "user", parts: [{ text: user }] }],
      generationConfig: { responseMimeType: "application/json", responseJsonSchema: schema, maxOutputTokens: maxTokens } }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { console.error("gemini", r.status, JSON.stringify(j).slice(0, 400)); throw httpErr(r.status); }
  const text = ((((j.candidates || [])[0] || {}).content || {}).parts || []).map((p) => p.text || "").join("");
  return { out: parseAi(text), usage: { in: j.usageMetadata && j.usageMetadata.promptTokenCount, out: j.usageMetadata && j.usageMetadata.candidatesTokenCount } };
}

// How Workers AI is asked for its JSON answer, per pool (env WAI_FORMAT_MOCK / WAI_FORMAT_HELP):
//   "strict": the answer format enforced (json_schema, strict) - Gemma 4's turns and reports were clean this way (26 Dec);
//   "loose":  the same format, not enforced; "object": any JSON object, with the keys listed in the instructions.
// In test 2 Gemma's strictly-enforced lesson help and checks filled with blank spaces until cut off.
export const WAI_FORMATS = ["strict", "loose", "object"];
export function waiFormat(env, kind) {
  const f = String((kind === "help" || kind === "check" ? env.WAI_FORMAT_HELP : env.WAI_FORMAT_MOCK) || "strict");
  return WAI_FORMATS.includes(f) ? f : "strict";
}
function keysLine(schema) {
  const p = (schema && schema.properties) || {};
  return "Reply with ONE JSON object and nothing else, with exactly these keys: " + Object.entries(p).map(([k, v]) => k + " (" + (v.enum ? "one of " + v.enum.join("/") : v.type || "any") + ")").join(", ") + ". No other keys, no text outside the object.";
}
async function workersAi(env, s, system, user, schema, maxTokens, fmt = "strict") {
  let out;
  const input = { messages: [{ role: "system", content: fmt === "object" ? system + "\n\n" + keysLine(schema) : system }, { role: "user", content: user }],
    response_format: fmt === "object" ? { type: "json_object" } : { type: "json_schema", json_schema: { name: "answer", schema, strict: fmt === "strict" } }, max_tokens: maxTokens };
  // Gemma 4 and GLM 4.7 Flash take the OpenAI-style format {name, schema, strict} (their Cloudflare model pages, 26 Dec).
  if (WAI_NO_THINK.has(s.model)) input.chat_template_kwargs = { enable_thinking: false };
  // A call that never answers would hold the learner's turn forever (29 Dec: a real mock froze for 7 minutes): give up
  // after AI_TIMEOUT_MS (default 20 s) as a service failure, so the mock is recorded as ours (mfx) and given back.
  const tmo = +(env.AI_TIMEOUT_MS || 20000);
  let timer;
  try { out = await Promise.race([env.AI.run(s.model, input), new Promise((_, rej) => { timer = setTimeout(() => rej(new Error("ai timeout after " + tmo + " ms")), tmo); })]); }
  catch (e) { const msg = String((e && e.message) || e).slice(0, 300); console.error("workers-ai", msg); throw Object.assign(aiErr(/limit|quota|neuron/i.test(msg) ? "free_ai_used_up" : "ai_error"), { cf: msg }); }
  finally { clearTimeout(timer); }
  const usage = { in: out && out.usage && out.usage.prompt_tokens, out: out && out.usage && out.usage.completion_tokens };
  // Two answer shapes: {response} (older models) or an OpenAI-style chat completion (Gemma 4, seen in the real run on
  // 26 Dec). A reasoning model can spend every token thinking and give empty content (finish "length"): that is a
  // failure, never an answer, so the page gets the honest "temporarily unavailable" and the mock is given back.
  let res = out && out.response !== undefined ? out.response : undefined;
  if (res === undefined && out && Array.isArray(out.choices)) res = ((out.choices[0] || {}).message || {}).content;
  // Cut off at max_tokens (Jamie 26 Dec 19:59): a failure even if what came back happens to parse, as on the Groq path.
  if (out && Array.isArray(out.choices) && (out.choices[0] || {}).finish_reason === "length") throw Object.assign(aiErr("ai_error"), { status: 502, code: "ai_max_tokens", usage });
  if (res === undefined || res === null || res === "") throw Object.assign(aiErr("ai_error"), { status: 502, usage });
  const parsed = typeof res === "string" ? parseAi(res) : res;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw Object.assign(aiErr("ai_error"), { status: 502, usage });
  return { out: parsed, usage };
}

// 429 and 5xx move on to the next model in the chain; other errors stop.
// e.refused: the provider answered with an error, so nothing was generated
// refused: a 4xx means nothing was generated; a 5xx may still have been billed, so its booking stays (Jamie 16:59)
function httpErr(status) { const e = aiErr("ai_error"); e.refused = status >= 400 && status < 500; e.status = status === 429 ? 429 : status >= 500 ? 502 : 400; e.code = status === 429 ? "ai_rate_limited" : "ai_error"; return e; }
export function aiErr(code) {
  if (code === "ai_cap_reached") return Object.assign(new Error("The AI examiner has reached this month's limit. Please try again later."), { status: 429, code });
  const msg = code === "free_ai_used_up" ? "今日免費 AI 考官用完，聽日再試，或者報名課程用全日 AI 考官。" : code === "ai_not_configured" ? "AI examiner is not switched on yet." : "The AI examiner is busy. Please try again.";
  return Object.assign(new Error(msg), { status: code === "free_ai_used_up" ? 429 : code === "ai_not_configured" ? 503 : 502, code });
}
function parseAi(text) {
  try { return JSON.parse(String(text).trim().replace(/^```(?:json)?\s*|\s*```$/g, "")); }
  catch { throw Object.assign(new Error("The AI examiner gave a bad answer. Please try again."), { status: 502, code: "ai_bad_json" }); }
}
