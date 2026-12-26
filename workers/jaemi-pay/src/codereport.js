// The practice report our own code builds (26 Dec, after free-AI test 4: no free-AI report was fit for a learner).
// Every line in it is something the code can show from the mock itself: which questions were answered, the learner's
// own words quoted, Grade 5 language found in those words, and mistakes found by fixed rules with a fixed correction.
// Nothing is guessed and no AI is called, so it costs nothing, can't invent facts and can't fail at the end of a mock.
// The estimate is labelled as a practice estimate from these checks, never an exam result.

const BAD = /^(off_topic|nonsense|rude|violent|repeated|no_answer)$/;
const clip = (s, n) => String(s || "").replace(/\s+/g, " ").trim().slice(0, n);
const low = (s) => String(s || "").toLowerCase().replace(/[’]/g, "'");
export const sentences = (t) => String(t || "").replace(/\s+/g, " ").trim().split(/(?<=[.!?])\s+/).map((x) => x.trim()).filter(Boolean);
const words = (t) => low(t).replace(/[^a-z0-9' ]/g, " ").split(/\s+/).filter(Boolean);

// Asking to repeat or explain, or asking the examiner a question, is not an answer to the examiner's question.
const REPAIR = /\b(say (that|it) again|repeat( that| it| the question)?|pardon|what does .{1,30} mean|what do you mean|didn'?t (catch|hear|understand)|more slowly|can you explain)\b/i;
export const isRepair = (t) => REPAIR.test(String(t || "")) && words(t).length <= 14;
export const isQuestionToExaminer = (t) => /\?\s*$/.test(String(t || "").trim()) || /\b(and you|what about you|how about you)\b/i.test(String(t || ""));

const VERBISH = /\b(am|is|are|was|were|be|been|have|has|had|do|does|did|can|could|will|would|like|likes|want|wants|need|needs|go|goes|went|feel|felt|love|get|got|make|made|i'm|it's|i've|they're|we're|\w+ed|\w+s)\b/i;
const VERB_STRICT = /\b(am|is|are|was|were|be|been|have|has|had|do|does|did|can|could|will|would|like|likes|want|wants|need|needs|go|goes|went|feel|felt|love|loves|get|gets|got|make|makes|made|i'm|it's|i've|they're|we're|there's)\b/i;
const qclip = (s, n) => { s = String(s || "").replace(/\s+/g, " ").trim(); if (s.length <= n) return s; const c = s.slice(0, n); return c.slice(0, Math.max(c.lastIndexOf(" "), n * 0.6)).replace(/[,;:]$/, "") + "…"; };
/* ---------- Grade 5 language found in the learner's own words ---------- */
const PP = "been|done|gone|seen|made|had|eaten|taken|met|known|bought|tried|lived|worked|visited|studied|finished|started|learned|learnt|travelled|traveled|played|watched|liked|loved|wanted|moved|cooked|found|got|given|heard|read|said|told|written|become|come|felt|kept|left|lost|spent|taught|thought|won|driven|flown|swum|sung|grown|chosen|forgotten|broken|spoken";
const PAST_IRR = "was|were|went|came|saw|ate|had|took|made|bought|got|met|left|felt|began|drove|wrote|spent|found|lost|kept|taught|learnt|ran|swam|flew|sat|spoke|chose|brought|grew|knew|gave|told|said|thought|did|became|won|heard|sang|slept|paid|sold|sent|stood|understood|wore|caught|fell|forgot|broke|hurt|put|read|cut|let|set";
const USED = [
  ["pp", new RegExp(`\\b(i've|we've|they've|you've|he's|she's|it's|i have|we have|they have|you have|he has|she has|it has|have you|has he|has she)\\s+(not\\s+|never\\s+|ever\\s+|just\\s+|already\\s+|always\\s+|recently\\s+)?(${PP}|\\w+ed)\\b`, "i")],
  ["past", new RegExp(`\\b(i|we|they|he|she|it|you|my \\w+|our \\w+)\\s+(also\\s+|really\\s+|just\\s+|first\\s+|then\\s+)?(${PAST_IRR}|(?!need|feed|seed|speed|bleed)\\w{2,}ed)\\b`, "i")],
  ["pastc", /\b(i|we|they|he|she|it|you) (was|were) \w+ing\b/i],
  ["future", /\b(will|won't|i'll|we'll|it'll|they'll|going to|gonna) (\w+)\b/i],
  ["reason", /\bbecause\b|(,|\.)\s*so\b|\bso (i|we|it|they|he|she|my|the)\b/i],
  ["compare", /\b\w+er than\b|\bmore \w+ than\b|\bless \w+ than\b|\bthe (best|worst|most|least)\b|\bas \w+ as\b/i],
  ["prefer", /\bi prefer\b|\bi'd rather\b|\bi would rather\b|\bi'd like\b|\bi would like\b/i],
  ["quant", /\b(a lot of|lots of|a few|a little|not much|not many|a bit of|too much|too many|enough)\b/i],
];
export function languageUsed(answers) {
  const found = {};
  for (const a of answers) for (const s of sentences(a)) for (const [k, re] of USED) {
    if (found[k]) continue;
    if (k === "future" && /\bgoing to (the|a|my|school|work|bed|church|london|\w+ (shop|park))\b/i.test(s)) continue; // "going to the shop" is not the future
    if (k === "past" && /\b(i|we|they|you) (have|'ve)\b/i.test(s) && !new RegExp(`\\b(${PAST_IRR})\\b`, "i").test(s.replace(/\b(have|has|'ve) \w+/gi, ""))) continue;
    if (k === "reason" && /\bbecause\b/i.test(s) && !/\bso\b/i.test(s) && !VERBISH.test(s.split(/\bbecause\b/i)[1] || "")) continue; // "Because hungry." shows no reason clause
    if (re.test(s)) found[k] = clip(s, 140);
  }
  return found; // { kind: the learner's sentence that shows it }
}

/* ---------- Mistakes found by fixed rules, each with a fixed correction ---------- */
const PAST_OF = { go: "went", goes: "went", eat: "ate", see: "saw", take: "took", make: "made", buy: "bought", come: "came", get: "got", meet: "met", leave: "left", find: "found", give: "gave", drive: "drove", fly: "flew", write: "wrote", run: "ran", swim: "swam", sit: "sat", speak: "spoke", bring: "brought", tell: "told", say: "said", spend: "spent", sleep: "slept", pay: "paid", lose: "lost", win: "won", sing: "sang", buys: "bought", eats: "ate", watch: "watched", visit: "visited", play: "played", cook: "cooked", travel: "travelled", stay: "stayed", start: "started", walk: "walked", move: "moved", celebrate: "celebrated", try: "tried", study: "studied", decide: "decided", help: "helped", dance: "danced" };
// Verbs of state (feel, like, know, think, have, be) are left alone: "My mum died last month and I feel very sad" is right.
const PAST_TIME = /\b(yesterday|last (night|week|weekend|month|year|summer|winter|spring|autumn|time|christmas|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|\d+ (days?|weeks?|months?|years?) ago|(a|one|two|three|four|five|six|ten|many|few) (days?|weeks?|months?|years?) ago|in (19|20)\d\d|when i was (a child|young|little|a teenager|at school|\d+))\b/i;
const HABIT = /\b(every|usually|always|often|sometimes|never|normally|each)\b/i;
const UNCOUNT = "food|money|information|advice|furniture|homework|bread|water|rice|traffic|luggage|news|equipment|fun|music|weather|knowledge|milk|sugar|meat|work|time|rain|snow";
const SUBJ = "i|we|they|you";
const RULES = [
  { id: "past_time", lesson: "l2", find(s) {
    if (!PAST_TIME.test(s) || HABIT.test(s) || /\bused to\b/i.test(s)) return null;
    let changed = false;
    let out = s.replace(new RegExp(`\\b(${SUBJ}|he|she|it|my \\w+|our \\w+)(\\s+(?:also|really|just|then|all)\\s+|\\s+)(\\w+)\\b`, "gi"), (m, sub, sp, v) => {
      const lv = v.toLowerCase();
      if (/^(will|would|can|could|should|might|must|didn't|did|don't|do|was|were|had|have|has|'ve|to)$/.test(lv)) return m;
      const p = PAST_OF[lv];
      if (!p) return m;
      changed = true;
      return sub + sp + (v[0] === v[0].toUpperCase() ? p[0].toUpperCase() + p.slice(1) : p);
    });
    if (changed) out = out.replace(/\b(i|we|they|you|he|she)(\s+(?:also|really|just|then|all)\s+|\s+)have (a|an|lunch|dinner|breakfast|fun|a good time|a party|a picnic|a meal)\b/gi, (m, sub, sp, w) => sub + sp + "had " + w);
    return changed ? out : null;
  } },
  { id: "many_uncount", lesson: "l5", find(s) {
    const re = new RegExp(`\\b(how many|many) (${UNCOUNT})\\b`, "i");
    if (!re.test(s)) return null;
    return s.replace(new RegExp(`\\b(h)ow many (${UNCOUNT})\\b`, "gi"), "$1ow much $2").replace(new RegExp(`\\b(very )?many (${UNCOUNT})\\b`, "gi"), "a lot of $2");
  } },
  { id: "plural_uncount", lesson: "l5", find(s) {
    const re = /\b(information|advice|furniture|homework|equipment|luggage|knowledge|vocabulary)s\b/gi;
    return re.test(s) ? s.replace(re, "$1") : null;
  } },
  { id: "more_er", lesson: "l4", find(s) {
    const re = /\bmore (better|worse|bigger|smaller|easier|cheaper|faster|older|younger|happier|nicer|busier|quieter|healthier|harder)\b/gi;
    return re.test(s) ? s.replace(re, "$1") : null;
  } },
  { id: "since_length", lesson: "l1", find(s) {
    const re = /\bsince (\d+|a few|two|three|four|five|six|seven|eight|nine|ten|many|several) (years?|months?|weeks?|days?)\b(?! ago)/gi;
    return re.test(s) ? s.replace(re, "for $1 $2") : null;
  } },
  { id: "for_year", lesson: "l1", find(s) {
    const re = /\bfor ((19|20)\d\d)\b/gi;
    return re.test(s) ? s.replace(re, "since $1") : null;
  } },
  { id: "am_agree", lesson: "l4", find(s) {
    const re = /\b(i|we|they|you) (am|are|'m|'re) (agree|disagree)\b/gi;
    return re.test(s) ? s.replace(re, "$1 $3") : null;
  } },
  { id: "he_base", lesson: "l5", find(s) {
    if (/^\s*(did|does|do|can|could|will|would|should|may|might|must)\b/i.test(s)) return null; // a question: "Did he and she go?"
    const F = { have: "has", do: "does", "don't": "doesn't", go: "goes", like: "likes", want: "wants", live: "lives", work: "works", love: "loves", play: "plays", watch: "watches", need: "needs", make: "makes", cook: "cooks", help: "helps", get: "gets", come: "comes", take: "takes", eat: "eats", drive: "drives", study: "studies", teach: "teaches", know: "knows", think: "thinks", feel: "feels", use: "uses", speak: "speaks", say: "says", enjoy: "enjoys", visit: "visits", buy: "buys", walk: "walks", start: "starts", finish: "finishes" };
    const re = new RegExp(`(^|[^a-z'])(he|she|it|my (?:son|daughter|husband|wife|mother|father|mum|dad|brother|sister|friend|boss|manager))\\s+(${Object.keys(F).join("|")})\\b`, "gi");
    let changed = false;
    const out = s.replace(re, (m, pre, sub, v, at, str) => {
      const before = low(str.slice(Math.max(0, at - 12), at + pre.length));
      if (/\b(did|does|do|will|can|could|would|should|might|must|let|make|help|to|didn't|doesn't|don't)\s*$/.test(before)) return m;
      if (/^it$/i.test(sub) && /^(do|have|make)$/i.test(v)) return m; // "make it work", "have it done": too risky
      changed = true; return pre + sub + " " + F[v.toLowerCase()];
    });
    if (changed && PAST_TIME.test(s)) return null; // past context: the tense rule handles it
    return changed ? out : null;
  } },
  { id: "did_past", lesson: "l2", find(s) {
    const B = { went: "go", came: "come", saw: "see", ate: "eat", bought: "buy", made: "make", took: "take", got: "get", had: "have", told: "tell", said: "say", thought: "think", felt: "feel", left: "leave", met: "meet", liked: "like", wanted: "want", watched: "watch", visited: "visit", played: "play", enjoyed: "enjoy" };
    const re = new RegExp(`\\b(did|didn't|did not)\\s+((?:i|you|we|they|he|she|it)\\s+)?(${Object.keys(B).join("|")})\\b`, "gi");
    return re.test(s) ? s.replace(re, (m, d, who, v) => d + " " + (who || "") + B[v.toLowerCase()]) : null;
  } },
  { id: "pres_for_since", lesson: "l1", find(s) {
    if (!/\b(for (\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten|many|several|a few) (years?|months?|weeks?|days?)|since (19|20)\d\d|since (last|i was|january|february|march|april|may|june|july|august|september|october|november|december))\b/i.test(s)) return null;
    if (PAST_TIME.test(s) && !/\bsince\b/i.test(s)) return null;
    if (/\b(ago|will|going to|next|last (week|month|year) i)\b/i.test(s)) return null;
    const PPF = { live: "lived", work: "worked", study: "studied", know: "known", have: "had", am: "been", "'m": "been", is: "been" };
    const re = /\b(i|we|they)\s*(am|'m|live|work|study|know|have)\b(?!\s+(been|lived|worked|studied|known|had|to|got)\b)/i;
    const m = s.match(re);
    if (!m) return null;
    if (/^(have)$/i.test(m[2]) && /\bhave (a|an|two|three|\d+) (children|kids|sons?|daughters?|car|dog|cat)\b/i.test(s)) {
      // "I have two children for ten years" is rare; "I have a car for two years" is the error we want. Keep it.
    }
    const v = m[2].toLowerCase(), sub = m[1];
    const rep = (v === "am" || v === "'m") ? `${sub}'ve been` : `${sub}'ve ${PPF[v]}`;
    return s.replace(re, sub[0] === sub[0].toUpperCase() ? rep[0].toUpperCase() + rep.slice(1) : rep);
  } },
];
// Answers with no verb after "because" ("Because hungry.") get a fix to practise, not a corrected sentence:
// the code can't know which subject and tense the learner meant.
const NO_VERB_BECAUSE = /^\s*because\s+(\w+\s*){1,3}[.!]?\s*$/i;

export function findIssues(answer) {
  const out = [];
  for (const s of sentences(answer)) {
    let better = s; const ids = [];
    for (const r of RULES) { const fixed = r.find(better); if (fixed && fixed !== better) { better = fixed; ids.push(r.id); } }
    if (ids.length) out.push({ said: s, better, rules: ids });
  }
  if (NO_VERB_BECAUSE.test(String(answer || "")) && !VERB_STRICT.test(String(answer || "").replace(/^\s*because/i, ""))) out.push({ said: clip(answer, 140), better: "", rules: ["because_verb"] });
  return out;
}
const LESSON_OF = { plural_uncount: "l5", past_time: "l2", did_past: "l2", many_uncount: "l5", he_base: "l5", more_er: "l4", am_agree: "l4", since_length: "l1", for_year: "l1", pres_for_since: "l1", because_verb: "l4" };

/* ---------- Words for the learner (English and Hong Kong Cantonese) ---------- */
const T = {
  en: {
    used: { pp: "present perfect", past: "past simple", pastc: "past continuous", future: "the future (will / going to)", reason: "reasons with because / so", compare: "comparisons", prefer: "preferences", quant: "quantity words (a lot of, a few…)" },
    why: {
      past_time: "For a finished time in the past (yesterday, last year…), use the past simple: went, ate, saw.",
      did_past: "After did / didn't, use the base verb: I didn't go (not \"didn't went\").",
      plural_uncount: "Information, advice, homework and similar words have no plural: some information, a lot of homework.",
      many_uncount: "Food, money, information and similar words are uncountable: use a lot of or much, not many.",
      he_base: "With he, she or it in the present, add -s: she works, he has, it doesn't.",
      more_er: "Use more OR -er, not both: better, not \"more better\".",
      am_agree: "Agree is a verb: I agree (not \"I am agree\").",
      since_length: "Use for with a length of time (for two years) and since with a starting point (since 2022).",
      for_year: "Use since with a starting point (since 2022) and for with a length of time (for two years).",
      pres_for_since: "With for / since about something that is still true, use the present perfect: I've lived here for two years.",
      because_verb: "After because, say a whole reason with a subject and a verb: because I was hungry.",
    },
    fix: { l1: "How long: present perfect with for and since", l2: "Talking about the past", l4: "Reasons, opinions and preferences", l5: "Quantity and how often", ask: "Ask the examiner one question in each part", more: "Give longer answers with a reason or an example", answer: "Answer the question you are asked" },
    fixHow: { l1: "Practise Lesson 1: I've lived here for two years / since 2022.", l2: "Practise Lesson 2: yesterday I went…, last year I visited…", l4: "Practise Lesson 4: because + a whole reason; I prefer…, I'd rather…", l5: "Practise Lesson 5: a lot of food, a few friends, she works every day.", ask: "In each part, ask the examiner one short question, for example \"Do you like cooking?\" or \"How do you travel to work?\"", more: "Add one more sentence to each answer: a reason (because…) or an example.", answer: "Listen for the question word (why, when, how long…) and answer that first." },
  },
  zh: {
    used: { pp: "現在完成式", past: "過去式", pastc: "過去進行式", future: "將來式（will / going to）", reason: "用 because / so 講原因", compare: "比較", prefer: "講喜好", quant: "數量詞（a lot of、a few…）" },
    why: {
      past_time: "講已經過去嘅時間（yesterday、last year…），要用過去式：went、ate、saw。",
      did_past: "did / didn't 後面用原形動詞：I didn't go（唔係 didn't went）。",
      plural_uncount: "information、advice、homework 呢類字冇複數：some information、a lot of homework。",
      many_uncount: "food、money、information 呢類係不可數名詞，要用 a lot of 或 much，唔用 many。",
      he_base: "he、she、it 講現在嘅事，動詞要加 -s：she works、he has、it doesn't。",
      more_er: "more 同 -er 揀一個用：better，唔好講 more better。",
      am_agree: "agree 本身係動詞：I agree（唔係 I am agree）。",
      since_length: "for 跟一段時間（for two years），since 跟開始嘅時間（since 2022）。",
      for_year: "since 跟開始嘅時間（since 2022），for 跟一段時間（for two years）。",
      pres_for_since: "用 for / since 講到而家仲係咁嘅事，要用現在完成式：I've lived here for two years。",
      because_verb: "because 後面要講完整原因，有主語同動詞：because I was hungry。",
    },
    fix: { l1: "講幾耐：現在完成式 + for / since", l2: "講過去嘅事", l4: "講原因、意見同喜好", l5: "數量同幾經常", ask: "每部分問考官一條問題", more: "答長啲：加原因或者例子", answer: "答考官問嘅嗰條問題" },
    fixHow: { l1: "練第 1 課：I've lived here for two years / since 2022。", l2: "練第 2 課：yesterday I went…、last year I visited…", l4: "練第 4 課：because + 完整原因；I prefer…、I'd rather…", l5: "練第 5 課：a lot of food、a few friends、she works every day。", ask: "每部分問考官一條簡短問題，例如「Do you like cooking?」或者「How do you travel to work?」", more: "每個答案加多一句：原因（because…）或者例子。", answer: "留意問題字（why、when、how long…），先答佢問嘅嘢。" },
  },
};
const tr = (lang) => /^zh/.test(String(lang || "")) ? T.zh : T.en;

/* ---------- The checks per phase, and an estimate that only uses them ---------- */
// pairs: [{part, q, a, rel}] from the page (rel = the examiner's own label for that answer during the mock, if any).
export function phaseFacts(pairs, hist, ph, ctx = {}) {
  const ps = (pairs || []).filter((x) => (+x.part === 2 ? 2 : 1) === ph);
  const answers = ps.filter((x) => String(x.a || "").trim() && !isRepair(x.a));
  const rel = (x) => String(x.rel || "");
  const bad = answers.filter((x) => BAD.test(rel(x)));
  const ok = answers.filter((x) => !BAD.test(rel(x)));
  const learnerLines = (hist || []).filter((h) => h.r === "c" && (h.p === 2 ? 2 : 1) === ph).map((h) => String(h.t || ""));
  const asked = ctx.asked != null ? !!ctx.asked : learnerLines.some((t) => isQuestionToExaminer(t) && !isRepair(t));
  const okText = ok.map((x) => String(x.a));
  const used = languageUsed(okText);
  const issues = okText.flatMap(findIssues);
  const avgWords = ok.length ? ok.reduce((n, x) => n + words(x.a).length, 0) / ok.length : 0;
  return { n: answers.length, ok: ok.length, bad: bad.length, asked, used, issues, avgWords: Math.round(avgWords * 10) / 10, points: ctx.points };
}
// Practice estimate from the checks above, highest first. Each cap names the check that set it, so the learner sees why.
export function estimate(f) {
  const caps = [];
  if (f.ok < 2) return { grade: "D", caps: ["few_ok"] };
  const share = f.n ? f.bad / f.n : 0;
  if (share >= 0.5) return { grade: "D", caps: ["many_bad"] };
  // Our checks can't hear fluency, pronunciation or how natural the talk was, so the estimate never goes above B
  // (Merit overall at most). Distinction needs things only a person can judge.
  let g = "B";
  const cap = (to, why) => { if (to > g) g = to; caps.push(why); };
  const kinds = Object.keys(f.used).length, nIss = f.issues.reduce((n, x) => n + x.rules.length, 0);
  if (share >= 1 / 3) cap("C", "some_bad");
  if (!f.asked) cap("C", "no_question");
  if (kinds < 2) cap("C", "little_language");
  if (f.avgWords < 5) cap("C", "short");
  if (nIss >= 3) cap("C", "mistakes");

  return { grade: g, caps };
}
const awardOf = (a, b) => { const k = [a, b].sort().join(""); return k === "DD" ? "Fail" : /^A[AB]$/.test(k) ? "Distinction" : /^(AC|BB|BC)$/.test(k) ? "Merit" : "Pass"; };

const CAPWORD = {
  en: { few_ok: "Fewer than two answers answered the examiner's question.", many_bad: "Half or more of the answers didn't answer the question.", some_bad: "Some answers didn't answer the question.", no_question: "You didn't ask the examiner a question in this part.", little_language: "We found little Grade 5 language in your answers.", short: "Most answers were very short.", mistakes: "We found several grammar mistakes (below).", some_language: "Use a wider range of Grade 5 language.", shortish: "Some answers were short: add a reason or an example." },
  zh: { few_ok: "答到考官問題嘅答案少過兩個。", many_bad: "一半或者以上嘅答案冇答到問題。", some_bad: "有啲答案冇答到問題。", no_question: "呢部分你冇問考官問題。", little_language: "你嘅答案入面搵到嘅 Grade 5 語言好少。", short: "大部分答案都好短。", mistakes: "我哋搵到幾個文法錯誤（見下面）。", some_language: "可以用多啲唔同嘅 Grade 5 語言。", shortish: "有啲答案比較短：加原因或者例子。" },
};

// b = the page's report request (history, pairs, lang, complete, points, asked, point_ids...). Returns the report shape the page shows.
export function codeReport(b, opt = {}) {
  const zh = /^zh/.test(String(b.lang || "zh-HK"));
  const L = tr(b.lang), CW = zh ? CAPWORD.zh : CAPWORD.en;
  const hist = (Array.isArray(b.history) ? b.history : []).map((h) => ({ r: h && h.r === "e" ? "e" : "c", p: h && h.p === 2 ? 2 : 1, t: clip(h && h.t, 600) })).filter((h) => h.t);
  const pairs = (Array.isArray(b.pairs) ? b.pairs : []).slice(0, 40).map((x) => ({ part: +x.part === 2 ? 2 : 1, q: clip(x.q, 200), a: clip(x.a, 400), rel: x.rel || "", id: x.id }));
  const askedFlags = b.asked && typeof b.asked === "object" ? b.asked : {};
  const cN = (ph) => hist.filter((h) => h.r === "c" && h.p === ph).length;
  const incomplete = b.complete === false || !!b.early || cN(1) < 2 || cN(2) < 2;
  const facts = [1, 2].map((ph) => phaseFacts(pairs, hist, ph, { asked: askedFlags[ph], points: ph === 1 ? b.points_done : undefined }));
  const est = facts.map(estimate);
  const q = (s) => (zh ? "「" + s + "」" : "\"" + s + "\"");
  const why = (f, e, ph) => {
    const out = [];
    if (!f.n) return zh ? "呢次模擬試未去到呢部分。" : "The mock didn't reach this part.";
    if (zh) out.push(`你答咗 ${f.n} 條問題，其中 ${f.ok} 個答案答到問題。`);
    else out.push(`You answered ${f.n} question${f.n === 1 ? "" : "s"}; ${f.ok} of your answers answered the question.`);
    if (ph === 1 && Number.isFinite(+b.points_done) && Number.isFinite(+b.points_total)) out.push(zh ? `Topic Form 上面 ${b.points_total} 點，你講咗 ${b.points_done} 點。` : `You covered ${b.points_done} of the ${b.points_total} points on your Topic Form.`);
    if (f.asked) out.push(zh ? "你有問考官問題，做得好。" : "You asked the examiner a question. Well done.");
    // Each quoted sentence once, with every kind of Grade 5 language it shows ("past simple and reasons: …").
    const bySent = new Map();
    for (const [k, s] of Object.entries(f.used)) bySent.set(s, (bySent.get(s) || []).concat(L.used[k]));
    const u = [...bySent.entries()].slice(0, 3);
    if (u.length) out.push((zh ? "你用咗：" : "You used: ") + u.map(([s, ks]) => `${ks.join(zh ? "、" : " and ")} ${q(qclip(s, 90))}`).join(zh ? "；" : "; ") + (zh ? "。" : "."));
    const c = [...new Set(e.caps)].filter((k) => !(k === "mistakes" && !f.issues.length)).map((k) => CW[k]).filter(Boolean);
    if (c.length) out.push((zh ? "未到更高等級嘅原因：" : "What held this part back: ") + c.join(zh ? "" : " "));
    return out.join(" ");
  };
  const phaseOut = (i) => ({ grade: est[i].grade, why_zh: why(facts[i], est[i], i + 1), flags: [...new Set([facts[i].issues.length ? "G" : "", !facts[i].asked || est[i].caps.includes("some_bad") || est[i].caps.includes("many_bad") || est[i].caps.includes("few_ok") ? "CS" : ""].filter(Boolean))] });

  // One correction per sentence (all rules for that sentence together), never the same sentence twice.
  const seen = new Set(), corrections = [], fixesBy = new Map();
  for (const f of facts) for (const it of f.issues) {
    const key = low(it.said);
    if (seen.has(key)) continue; seen.add(key);
    for (const r of it.rules) fixesBy.set(LESSON_OF[r], (fixesBy.get(LESSON_OF[r]) || 0) + 1);
    if (!it.better) continue;
    corrections.push({ said: it.said, better: it.better, why_zh: [...new Set(it.rules.map((r) => L.why[r]))].join(" ") });
  }
  const fixes = [];
  const fixRow = (k, lesson) => fixes.push({ title_zh: L.fix[k], how_zh: L.fixHow[k], lesson });
  if (facts.some((f) => f.n && !f.asked)) fixRow("ask", "l6");
  if (facts.some((f) => f.bad > 0)) fixRow("answer", "l6");
  for (const [lesson] of [...fixesBy.entries()].sort((a, b) => b[1] - a[1])) fixRow(lesson, lesson);
  // A mistake with no safe corrected sentence ("Because hungry.") is quoted in its lesson's fix, so it isn't lost.
  const noFix = facts.flatMap((f) => f.issues).filter((it) => !it.better);
  for (const it of noFix) { const row = fixes.find((x) => x.lesson === LESSON_OF[it.rules[0]]); if (row && !row.quoted) { row.how_zh = (zh ? `你講：${q(it.said.replace(/[.!]$/, ""))}。` : `You said ${q(it.said.replace(/[.!]$/, ""))}. `) + L.why[it.rules[0]] + (zh ? "" : " ") + row.how_zh; row.quoted = true; } }
  if (facts.some((f) => f.ok && f.avgWords < 8)) fixRow("more", "l4");
  fixes.forEach((x) => delete x.quoted);
  const fixesTop = fixes.filter((x, i, a) => a.findIndex((y) => y.title_zh === x.title_zh) === i).slice(0, 3);

  const r = {
    source: "code",
    topic: phaseOut(0),
    conversation: phaseOut(1),
    corrections: corrections.slice(0, 6),
    fixes: fixesTop,
    model_answers: [], // the page adds the course's own model answers for questions taken from the lessons
    used: { topic: facts[0].used, conversation: facts[1].used },
  };
  const top = fixesTop[0];
  if (incomplete) r.summary_zh = zh ? `呢次唔係完整模擬試，所以冇整體估計。上面係你已經答咗嘅部分嘅練習回饋。${top ? "下一步：" + top.title_zh + "。" : ""}` : `This was not a full mock, so there is no overall estimate. Above is practice feedback on what you answered.${top ? " Next step: " + top.title_zh + "." : ""}`;
  else r.summary_zh = zh ? `呢個係根據上面嘅檢查得出嘅練習估計，唔係正式考試結果。我哋嘅檢查聽唔到流利程度同發音，所以估計最高係 B（整體 Merit）。${top ? "最重要嘅下一步：" + top.title_zh + "。" : ""}` : `This is a practice estimate from the checks above, not an official exam result. Our checks can't hear fluency or pronunciation, so the estimate goes up to B in each part (Merit overall).${top ? " Most important next step: " + top.title_zh + "." : ""}`;
  r.award = incomplete ? null : awardOf(r.topic.grade, r.conversation.grade);
  r.complete = !incomplete; if (incomplete) r.status = "incomplete";
  return r;
}
