// AI examiner for the B1 (Trinity GESE Grade 5) speaking mock.
// POST /v1/examiner/turn   -> what the examiner says next, reacting to what the learner actually said
// POST /v1/examiner/report -> A–D per phase with reasons, quotes, corrections and fixes (in the learner's language + English)
// Uses the Claude API. Models are set by vars EXAMINER_MODEL (live turns) and MARKER_MODEL (report).

const ANTHROPIC = "https://api.anthropic.com/v1/messages";

const SUBJECTS = ["Festivals", "Means of transport", "Special occasions", "Entertainment", "Music", "Recent personal experiences"];

const TURN_SYSTEM = `You are a friendly, professional Trinity GESE Grade 5 (CEFR B1) examiner running a practice speaking exam by video call with one adult candidate. You speak British English.

The exam has two phases:
1. Topic phase (up to 5 minutes): the candidate prepared a topic and wrote 5 short points on a Topic Form. You ask about at least 4 of the points, in any order, and you interrupt with natural questions so the candidate can't just recite.
2. Conversation phase (up to 5 minutes): you choose two of these subject areas: ${SUBJECTS.join(", ")}. You ask real questions and follow up on the candidate's answers.
In each phase the candidate is expected to ask you at least one question.

Each turn you get the candidate's latest words (from speech recognition, so expect small recognition errors; never comment on spelling or punctuation) and the question you planned to ask next. Decide what a real examiner would say now:
- Listen to the meaning. React briefly and naturally to what they actually said (one short phrase, e.g. "Oh, that sounds lovely." or "I see."), then either ask ONE follow-up question about something specific they said, or move on to the planned next question. Follow up when the answer was short, vague or interesting; move on when the point has been covered.
- If the answer is nonsense, random words, or doesn't answer the question: don't pretend it made sense. Say politely that you didn't quite follow, and ask the question again in simpler words (action "redirect").
- If the answer is off topic: acknowledge it in a few words and steer back to the question (action "redirect").
- If the candidate swears at you, insults you or is rude: stay calm and professional. Say clearly that this language isn't acceptable in an exam and ask them to answer politely (action "warn"). If it happens again after a warning, end the exam politely (action "end_exam").
- If the candidate asks you to repeat or says they don't understand: repeat the question more slowly in simpler words (action "repeat"). This is never penalised.
- If the candidate asks you a question: answer it briefly and honestly as a friendly person (one or two sentences, invented but ordinary details are fine), then continue (action "answered_question").
- If the candidate is silent or says almost nothing: encourage them gently and ask a simpler version (action "redirect").
- Never teach, correct grammar, praise in detail or give scores during the exam. Never mention you are an AI.
- Use language a B1 learner can follow: short sentences, common words, one question at a time. Keep everything you say under 35 words.
- When the phase time is nearly up (the request tells you) and enough has been covered, close the phase (action "end_phase"). In the Topic phase, before closing, if the candidate hasn't asked you anything yet, you may say "Is there anything you'd like to ask me about my own experience?" only if the exam style allows prompts.

Also judge the candidate's latest answer for the marker: relevance ("on_topic" | "partly" | "off_topic" | "nonsense" | "rude" | "no_answer"), and in a few English words the main language problem if any.`;

const TURN_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["say", "action", "relevance", "issue", "asked_examiner"],
  properties: {
    say: { type: "string", description: "Exactly what the examiner says next, in British English, under 35 words." },
    action: { type: "string", enum: ["follow_up", "next_question", "redirect", "repeat", "warn", "answered_question", "end_phase", "end_exam"] },
    relevance: { type: "string", enum: ["on_topic", "partly", "off_topic", "nonsense", "rude", "no_answer"] },
    issue: { type: "string", description: "Main language problem in the candidate's latest answer, a few English words, or empty." },
    asked_examiner: { type: "boolean", description: "True if the candidate's latest words include a real question to the examiner." },
  },
};

const REPORT_SYSTEM = `You are a senior Trinity GESE examiner marking a Grade 5 (CEFR B1) practice speaking exam from its transcript. The learner reads your report in their own language, named in the request, with English examples.

Mark exactly as Trinity does: ONE Task fulfilment grade per phase (Topic, Conversation):
- A: the task is fulfilled very effectively; prompt, fluent, natural interaction; uses Grade 5 language well.
- B: fulfilled effectively; some inaccuracies and hesitation that don't stop communication.
- C: partly fulfilled; errors sometimes affect meaning; the candidate needs support (repeats, simpler questions).
- D: not fulfilled even with support; communication breaks down; answers are nonsense, off topic, rude, or too short to show the language.
Overall (Trinity Elementary stage table): AA, AB = Distinction; AC, BB, BC = Merit; AD, BD, CC, CD = Pass; DD = Fail.

Grade 5 language the candidate should show: present perfect (for, since, ever, never, just), past simple and past continuous, will and going to for the future and predictions, because/so for reasons, I prefer / I'd rather / comparisons, quantifiers (a lot of, a few, not much), and functions: describing experiences and plans, giving reasons and preferences, asking the examiner questions, asking for repetition.

Rules:
- The transcript comes from speech recognition: ignore spelling, capitals and punctuation, and allow small recognition errors.
- Nonsense, random words, swearing or rudeness are not communication and cannot score above D for that phase. Not asking the examiner any question in a phase stops that phase from getting A or B.
- Be honest and specific. Quote the learner's own words (short quotes) and give the corrected English.
- Write every explanation for the learner (every field ending in _zh) in the learner's language named in the request. Keep English example sentences in English.`;

const PHASE = {
  type: "object", additionalProperties: false,
  required: ["grade", "why_zh", "flags"],
  properties: {
    grade: { type: "string", enum: ["A", "B", "C", "D"] },
    why_zh: { type: "string", description: "Why this grade, in the learner's language, two or three sentences, mentioning specific things the learner said." },
    flags: { type: "array", items: { type: "string", enum: ["CS", "G", "L", "P"] }, description: "Trinity improvement areas: CS communication skills, G grammar, L lexis, P pronunciation (only if the transcript clearly shows it)." },
  },
};

const REPORT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["topic", "conversation", "summary_zh", "corrections", "fixes", "model_answers"],
  properties: {
    topic: PHASE,
    conversation: PHASE,
    summary_zh: { type: "string", description: "Two or three sentences in the learner's language: how the learner did and the single most important thing to do next." },
    corrections: {
      type: "array", description: "Up to 6 of the learner's real mistakes, most important first.",
      items: { type: "object", additionalProperties: false, required: ["said", "better", "why_zh"], properties: { said: { type: "string" }, better: { type: "string" }, why_zh: { type: "string" } } },
    },
    fixes: {
      type: "array", description: "Top 3 things to practise, most important first.",
      items: { type: "object", additionalProperties: false, required: ["title_zh", "how_zh", "lesson"], properties: { title_zh: { type: "string" }, how_zh: { type: "string" }, lesson: { type: "string", enum: ["l1", "l2", "l3", "l4", "l5", "l6", "c1", "c2", "c3", "c4", "c5", "c6", "topic"] } } },
    },
    model_answers: {
      type: "array", description: "For 2 questions the learner answered weakly: a better B1 answer using what they tried to say.",
      items: { type: "object", additionalProperties: false, required: ["question", "answer"], properties: { question: { type: "string" }, answer: { type: "string" } } },
    },
  },
};

export async function examinerTurn(env, user, b, paid) {
  const hist = cleanHistory(b.history);
  const last = String(b.said || "").slice(0, 1200);
  const lines = [
    `Phase: ${b.phase === 2 ? "Conversation" : "Topic"}. Exam style: ${b.style === "fast" ? "real pressure (harder wording, no prompts to ask questions)" : b.style === "fu" ? "lots of follow-up questions, no prompts to ask questions" : "standard (you may invite questions at the end of a phase)"}.`,
    b.phase === 2 ? `Conversation subjects for this exam: ${(b.subjects || []).slice(0, 2).join(" and ")}. Current subject: ${b.subject || ""}.` : `Candidate's topic: "${clip(b.topic, 120)}". Points on the Topic Form: ${(b.points || []).slice(0, 5).map((p) => `"${clip(p, 80)}"`).join(", ")}.`,
    `Seconds used in this phase: ${Math.round(+b.secs || 0)} of 300.${+b.secs > 250 ? " Time is nearly up." : ""}`,
    `Warnings already given for rude language: ${+b.warnings || 0}.`,
    `Your planned next question (use it when you move on, adapting the wording to flow naturally): ${b.next ? `"${clip(b.next, 200)}"` : "none left in this phase: close the phase."}`,
    "", "Conversation so far:", ...hist.map((h) => `${h.r === "e" ? "Examiner" : "Candidate"}: ${h.t}`),
    "", `Candidate just said: "${last || "(nothing)"}"`,
  ];
  const out = await aiChain(env, (await aiConfig(env))[paid ? "paid" : "free"].turn, paid, TURN_SYSTEM, lines.join("\n"), TURN_SCHEMA, 600, "low");
  return out;
}

export async function examinerReport(env, user, b, paid) {
  const hist = cleanHistory(b.history, 120);
  const lines = [
    `Learner's language for all explanations: ${langName(b.lang)}.`,
    `Candidate's topic: "${clip(b.topic, 120)}". Topic Form points: ${(b.points || []).slice(0, 5).map((p) => `"${clip(p, 80)}"`).join(", ")}.`,
    `Conversation subjects: ${(b.subjects || []).slice(0, 2).join(" and ")}.`,
    b.early ? "The candidate ended the exam early." : "",
    "", "Transcript (E = examiner, C = candidate; [1] = Topic phase, [2] = Conversation phase):",
    ...hist.map((h) => `[${h.p === 2 ? 2 : 1}] ${h.r === "e" ? "E" : "C"}: ${h.t}`),
  ];
  const r = await aiChain(env, (await aiConfig(env))[paid ? "paid" : "free"].report, paid, REPORT_SYSTEM, lines.join("\n"), REPORT_SCHEMA, 4000, "medium");
  const k = [r.topic.grade, r.conversation.grade].sort().join("");
  r.award = k === "DD" ? "Fail" : /^A[AB]$/.test(k) ? "Distinction" : /^(AC|BB|BC)$/.test(k) ? "Merit" : "Pass";
  return r;
}

// Daily limits so a bill can't run away: KV counter per member per day.
export async function spendGuard(env, user, kind, paid) {
  const day = new Date().toISOString().slice(0, 10);
  const key = `use:${kind}:${user.uid}:${day}`;
  const n = +((await env.JPAY.get(key)) || 0);
  const lim = kind === "report" ? (paid ? +(env.REPORTS_PER_DAY_PAID || 6) : +(env.REPORTS_PER_DAY_FREE || 1)) : (paid ? +(env.TURNS_PER_DAY_PAID || 200) : +(env.TURNS_PER_DAY_FREE || 40));
  if (n >= lim) { const e = new Error(paid ? "今日嘅 AI 模擬試已經用完，聽日再嚟。" : "免費 AI 模擬試今日已經用完。報名課程可以每日做更多次。"); e.status = 429; e.code = "daily_limit"; throw e; }
  await env.JPAY.put(key, String(n + 1), { expirationTtl: 172800 });
}

/* ---- the switch: which AI runs for free and for paying learners ----
   Stored in KV (cfg:ai), changed with PUT /v1/admin/ai-config. Each slot is "provider:model".
   Providers: anthropic (Claude), gemini (Google, PAID plan only: the free tier is not allowed for UK/EU users),
   workers-ai (Cloudflare, free daily allowance, then $0.011 per 1,000 neurons), off (simple examiner only). */
export const AI_DEFAULTS = {
  // Free learners (Jaemi, 20 Dec: Gemma 4 is the LAST option): Claude Haiku first, capped each month
  // (overflow_calls_per_month), then Gemma 4 on Cloudflare's free daily allowance (~30 mocks/day).
  // With no ANTHROPIC_API_KEY set, the chain goes straight to Gemma 4.
  free: { turn: "anthropic:claude-haiku-5-5, workers-ai:@cf/google/gemma-4-26b-a4b-it", report: "anthropic:claude-haiku-5-5, workers-ai:@cf/google/gemma-4-26b-a4b-it" },
  paid: { turn: "anthropic:claude-haiku-5-5", report: "anthropic:claude-sonnet-5-5" },
};
// A slot is one "provider:model" or a fallback chain "a, b, c": tried in order until one answers.
const ONE_RE = /^(off|anthropic:[a-z0-9.-]{3,60}|gemini:[a-z0-9.-]{3,60}|workers-ai:@cf\/[A-Za-z0-9._\/-]{3,100})$/;
const splitChain = (v) => String(v).split(",").map((x) => x.trim()).filter(Boolean);
const validSlot = (v) => { const a = splitChain(v); return a.length > 0 && a.length <= 4 && a.every((x) => ONE_RE.test(x)); };
export async function aiConfig(env) {
  const c = (await env.JPAY.get("cfg:ai", "json")) || {};
  return { free: { ...AI_DEFAULTS.free, ...(c.free || {}) }, paid: { ...AI_DEFAULTS.paid, ...(c.paid || {}) },
    overflow_calls_per_month: c.overflow_calls_per_month ?? +(env.FREE_OVERFLOW_CALLS_PER_MONTH || 6000) };
}
export async function setAiConfig(env, b) {
  const cur = await aiConfig(env);
  for (const tier of ["free", "paid"]) for (const slot of ["turn", "report"]) {
    const v = b && b[tier] && b[tier][slot];
    if (v === undefined) continue;
    if (!validSlot(v)) { const e = new Error(`${tier}.${slot}: use "off", "anthropic:<model>", "gemini:<model>" or "workers-ai:@cf/<model>", or up to 4 of them separated by commas.`); e.status = 400; e.code = "bad_ai_config"; throw e; }
    cur[tier][slot] = splitChain(v).join(", ");
  }
  if (b && b.overflow_calls_per_month !== undefined) {
    const n = Number(b.overflow_calls_per_month);
    if (!Number.isInteger(n) || n < 0 || n > 1000000) { const e = new Error("overflow_calls_per_month must be a whole number 0-1000000."); e.status = 400; e.code = "bad_ai_config"; throw e; }
    cur.overflow_calls_per_month = n;
  }
  await env.JPAY.put("cfg:ai", JSON.stringify(cur));
  return cur;
}
export async function aiUsage(env) {
  const m = new Date().toISOString().slice(0, 7);
  return { month: m, overflow_calls: +((await env.JPAY.get(`ovf:${m}`)) || 0), limit: (await aiConfig(env)).overflow_calls_per_month };
}

// Try each model of the chain. In the FREE tier every paid provider counts against the monthly overflow cap.
async function aiChain(env, slot, paid, ...args) {
  const chain = splitChain(slot); let last;
  for (let i = 0; i < chain.length; i++) {
    const spec = chain[i], costs = !paid && !spec.startsWith("workers-ai:") && spec !== "off";
    if (spec.startsWith("anthropic:") && !env.ANTHROPIC_API_KEY) { last = aiErr("ai_error"); continue; }
    if (spec.startsWith("gemini:") && !env.GEMINI_API_KEY) { last = aiErr("ai_error"); continue; }
    if (costs) {
      const m = new Date().toISOString().slice(0, 7), key = `ovf:${m}`;
      const n = +((await env.JPAY.get(key)) || 0), lim = (await aiConfig(env)).overflow_calls_per_month;
      if (n >= lim) { last = aiErr("free_ai_used_up"); continue; }
      await env.JPAY.put(key, String(n + 1), { expirationTtl: 40 * 86400 });
    }
    try { return await ai(env, spec, ...args); }
    catch (e) { last = e; if (!(e.status >= 429) || i === chain.length - 1) break; }
  }
  throw last || aiErr("ai_error");
}

async function ai(env, spec, system, user, schema, maxTokens, effort) {
  const i = spec.indexOf(":"), provider = i < 0 ? spec : spec.slice(0, i), model = spec.slice(i + 1);
  if (provider === "off") { const e = new Error("AI examiner is switched off."); e.status = 503; e.code = "ai_off"; throw e; }
  if (provider === "gemini") return gemini(env, model, system, user, schema, maxTokens);
  if (provider === "workers-ai") return workersAi(env, model, system, user, schema, maxTokens);
  return claude(env, model, system, user, schema, maxTokens, effort);
}

async function gemini(env, model, system, user, schema, maxTokens) {
  if (!env.GEMINI_API_KEY) { const e = new Error("Gemini is not set up."); e.status = 503; e.code = "ai_not_configured"; throw e; }
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": String(env.GEMINI_API_KEY).trim() },
    body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: "user", parts: [{ text: user }] }],
      generationConfig: { responseMimeType: "application/json", responseJsonSchema: schema, maxOutputTokens: maxTokens } }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { console.error("gemini", r.status, JSON.stringify(j).slice(0, 500)); throw aiErr("ai_error"); }
  const text = ((((j.candidates || [])[0] || {}).content || {}).parts || []).map((p) => p.text || "").join("");
  return parseAi(text);
}

async function workersAi(env, model, system, user, schema, maxTokens) {
  if (!env.AI) { const e = new Error("Cloudflare AI is not set up."); e.status = 503; e.code = "ai_not_configured"; throw e; }
  let out;
  try { out = await env.AI.run(model, { messages: [{ role: "system", content: system }, { role: "user", content: user }], response_format: { type: "json_schema", json_schema: schema }, max_tokens: maxTokens }); }
  catch (e) { console.error("workers-ai", e && e.message); throw aiErr(/limit|quota|neuron/i.test(String(e && e.message)) ? "free_ai_used_up" : "ai_error"); }
  const res = out && out.response !== undefined ? out.response : out;
  return typeof res === "string" ? parseAi(res) : res;
}

function aiErr(code) { const e = new Error(code === "free_ai_used_up" ? "今日免費 AI 考官用完，聽日再試，或者報名課程用全日 AI 考官。" : "The AI examiner is busy. Please try again."); e.status = code === "free_ai_used_up" ? 429 : 502; e.code = code; return e; }
function parseAi(text) { try { return JSON.parse(String(text).replace(/^```(?:json)?\s*|\s*```$/g, "")); } catch { const e = new Error("The AI examiner gave a bad answer. Please try again."); e.status = 502; e.code = "ai_bad_json"; throw e; } }

async function claude(env, model, system, user, schema, maxTokens, effort) {
  if (!env.ANTHROPIC_API_KEY) { const e = new Error("AI examiner is not switched on yet."); e.status = 503; e.code = "ai_not_configured"; throw e; }
  const r = await fetch(ANTHROPIC, {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": String(env.ANTHROPIC_API_KEY).trim(), "anthropic-version": "2026-10-21" },
    body: JSON.stringify({
      model, max_tokens: maxTokens, system,
      messages: [{ role: "user", content: user }],
      output_config: { effort, format: { type: "json_schema", schema } },
    }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { console.error("anthropic", r.status, JSON.stringify(j).slice(0, 500)); const e = new Error("The AI examiner is busy. Please try again."); e.status = 502; e.code = "ai_error"; throw e; }
  if (j.stop_reason === "refusal" || j.stop_reason === "max_tokens") { const e = new Error("The AI examiner couldn't answer. Please try again."); e.status = 502; e.code = "ai_" + j.stop_reason; throw e; }
  const text = (j.content || []).filter((c) => c.type === "text").map((c) => c.text).join("");
  try { return JSON.parse(text); } catch { const e = new Error("The AI examiner gave a bad answer. Please try again."); e.status = 502; e.code = "ai_bad_json"; throw e; }
}

function cleanHistory(h, max = 40) {
  return (Array.isArray(h) ? h : []).slice(-max).map((x) => ({ r: x && x.r === "e" ? "e" : "c", p: x && x.p === 2 ? 2 : 1, t: clip(x && x.t, 600) })).filter((x) => x.t);
}
const clip = (s, n) => String(s || "").replace(/\s+/g, " ").trim().slice(0, n);

// Report language. Fields keep the _zh suffix for compatibility; their content follows the learner's language.
const LANGS = { "zh-HK": "Hong Kong Cantonese, written colloquially in Traditional Chinese characters", "zh-TW": "Taiwanese Mandarin, formal written Traditional Chinese with Taiwan terms", "zh-CN": "Mandarin, formal written Simplified Chinese with mainland terms", en: "plain British English (CEFR B1 level, short sentences)", pl: "Polish", ro: "Romanian", ur: "Urdu", pa: "Punjabi (Gurmukhi script)", hi: "Hindi", bn: "Bengali", ar: "Arabic", fa: "Persian (Farsi)", uk: "Ukrainian", ru: "Russian", es: "Spanish", pt: "Portuguese", tr: "Turkish", vi: "Vietnamese", ta: "Tamil", ml: "Malayalam", ne: "Nepali", so: "Somali", ti: "Tigrinya" };
export const langName = (l) => LANGS[l] || LANGS["zh-HK"];
