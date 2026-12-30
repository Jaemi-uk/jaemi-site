// The practice report our own code builds (26 Dec, after free-AI test 4: no free-AI report was fit for a learner).
// Every line in it is something the code can show from the mock itself: which questions were answered, the learner's
// own words quoted, Grade 5 language found in those words, and mistakes found by fixed rules with a fixed correction.
// Nothing is guessed and no AI is called, so it costs nothing, can't invent facts and can't fail at the end of a mock.
// It gives no grade, no predicted award and no readiness: words alone can't show how the real examiner would grade.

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
    if (k === USED[0][0] && findIssues(s).some((x) => x.better)) break; // a sentence with a mistake is never shown as good language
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
// Every rule below must PROVE the mistake from the sentence itself (Jamie 26 Dec 19:01: a wrong correction is worse than a
// missed one). When the sentence could be right in another reading, the rule stays silent. Checked on 187 spoken
// sentences (test/fixtures/spoken-correct.txt) and on 33,182 sentences of edited published English (offline).
const THIS_YEAR = new Date().getUTCFullYear();
const PAST_TIME = /\b(yesterday|last (night|week|weekend|month|year|summer|winter|spring|autumn|christmas|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|\d+ (days?|weeks?|months?|years?) ago|(a|one|two|three|four|five|six|ten|many|few) (days?|weeks?|months?|years?) ago|in (19|20)\d\d)\b/i;
const pastYearOk = (s) => { const m = s.match(/\bin ((19|20)\d\d)\b/i); return !m || +m[1] < THIS_YEAR; };
// Anything that can make a present verb right in the same sentence: now, today, habits, plans, reported thoughts.
const NOT_ONLY_PAST = /\b(now|today|tonight|these days|nowadays|at the moment|currently|still|tomorrow|next|will|'ll|going to|gonna|want|hope|plan|every|usually|always|often|sometimes|never|normally|each|used to|since|would)\b/i;
const HABIT = /\b(every|usually|always|often|sometimes|never|normally|each)\b/i;
const UNCOUNT = "food|money|information|advice|furniture|homework|bread|water|rice|traffic|luggage|news|equipment|fun|music|weather|knowledge|milk|sugar|meat|work|time|rain|snow";
const SUBJ = "i|we|they|you";
// Clauses: the past-time word only proves the tense in its own clause and the ones that follow it with "and" / "then".
const clauses = (s) => s.split(/(?=,|;|\b(?:and|but|then|so|because|when|while|after|before|which|that|who)\b)/i);
const PRON = "i|we|they|you|he|she";
const RULES = [
  { id: "past_time", lesson: "l2", find(s) {
    if (!PAST_TIME.test(s) || !pastYearOk(s) || NOT_ONLY_PAST.test(s)) return null;
    let changed = false, marked = false;
    const parts = clauses(s).map((c) => {
      if (PAST_TIME.test(c)) marked = true;
      else if (!/^\s*(,\s*)?(and|then)\b/i.test(c)) marked = false; // "but…", "because…", "which…": the mark doesn't carry
      if (!marked) return c;
      return c.replace(new RegExp(`\\b(${PRON}|my \\w+|our \\w+)(\\s+(?:also|really|just|then|all)\\s+|\\s+)(\\w+)\\b`, "gi"), (m, sub, sp, v) => {
        const p = PAST_OF[v.toLowerCase()];
        if (!p) return m;
        changed = true;
        return sub + sp + (v[0] === v[0].toUpperCase() ? p[0].toUpperCase() + p.slice(1) : p);
      });
    });
    if (!changed) return null;
    let out = parts.join("");
    out = out.replace(/\b(i|we|they|you|he|she)(\s+(?:also|really|just|then|all)\s+|\s+)have (a|an|lunch|dinner|breakfast|fun|a good time|a party|a picnic|a meal)\b/gi, (m, sub, sp, w) => sub + sp + "had " + w);
    return out;
  } },
  { id: "many_uncount", lesson: "l5", find(s) {
    // Only when the uncountable word is the noun itself ("many food." / "many money for"), never a modifier ("many food shops").
    const after = "(?=\\s*([.,!?;]|$|\\s+(do|did|does|is|are|was|were|have|has|in|at|for|to|from|with|on|every|each|and (i|you|we|they)\\b)))";
    const re = new RegExp(`\\b(how many|many) (${UNCOUNT})\\b${after}`, "i");
    if (!re.test(s)) return null;
    return s.replace(new RegExp(`\\b(h)ow many (${UNCOUNT})\\b${after}`, "gi"), "$1ow much $2").replace(new RegExp(`\\b(very )?many (${UNCOUNT})\\b${after}`, "gi"), "a lot of $2");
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
    // Only after the present perfect ("I've lived here for 2019"): "saving for 2027" and "the budget for 1961" are right.
    const re = /\b((?:i|we|they|you)(?:'ve| have)|(?:he|she|it)(?:'s| has)) (lived|worked|been|known|studied|had)\b([^.?!]{0,30}?)\bfor ((19|20)\d\d)\b/gi;
    let ok = false;
    const out = s.replace(re, (m, sub, v, mid, y) => { if (+y > THIS_YEAR) return m; ok = true; return `${sub} ${v}${mid}since ${y}`; });
    return ok ? out : null;
  } },
  { id: "am_agree", lesson: "l4", find(s) {
    const re = /\b(i|we|they|you) (am|are|'m|'re) (agree|disagree)\b/gi;
    return re.test(s) ? s.replace(re, "$1 $3") : null;
  } },
  { id: "he_base", lesson: "l5", find(s) {
    if (/^\s*(did|does|do|can|could|will|would|should|may|might|must|why|what|where|when|how|who|which)\b/i.test(s)) return null; // questions
    // "need" (also a modal: "he need only") is left out; "like" only with a person ("it like a…" is a preposition).
    const F = { have: "has", do: "does", "don't": "doesn't", go: "goes", like: "likes", want: "wants", live: "lives", work: "works", love: "loves", play: "plays", watch: "watches", make: "makes", cook: "cooks", get: "gets", come: "comes", take: "takes", eat: "eats", drive: "drives", study: "studies", teach: "teaches", know: "knows", think: "thinks", speak: "speaks", say: "says", enjoy: "enjoys", visit: "visits", buy: "buys", walk: "walks", start: "starts", finish: "finishes" };
    const re = new RegExp(`(^|[^a-z'])(he|she|it|my (?:son|daughter|husband|wife|mother|father|mum|dad|brother|sister|friend|boss|manager))\\s+(${Object.keys(F).join("|")})\\b`, "gi");
    let changed = false;
    const out = s.replace(re, (m, pre, sub, v, at, str) => {
      const before = low(str.slice(Math.max(0, at - 16), at + pre.length));
      const after = str.slice(at + m.length, at + m.length + 6);
      // After a verb that takes a bare infinitive ("I saw him go", "help my friend cook"), after "and"/"or" ("He and she work"),
      // in a reported or relative clause, or when "it" isn't the start of a clause: the base form can be right.
      if (/\b(did|does|do|will|can|could|would|should|might|must|let|make|made|makes|help|helped|helps|see|saw|watch|watched|hear|heard|have|had|to|didn't|doesn't|don't|and|or|nor|that|who|which|if|whether|wish|insist|suggest|why|what|where|when|how|couldn't|wouldn't|shouldn't|can't|won't|mustn't)\s*$/.test(before)) return m;
      if (/^it$/i.test(sub) && !(before.trim() === "" || /([,.;]|\b(and|but|because|so))\s*$/.test(before))) return m;
      if (/^it$/i.test(sub) && /^like$/i.test(v)) return m; // "pecked it like a rooster"
      if (/^\s*(and|or)\b/i.test(str.slice(at + pre.length + sub.length, at + pre.length + sub.length + 5))) return m;
      void after; changed = true; return pre + sub + " " + F[v.toLowerCase()];
    });
    if (changed && PAST_TIME.test(s)) return null; // past context: the tense rule handles it
    return changed ? out : null;
  } },
  { id: "did_past", lesson: "l2", find(s) {
    const B = { went: "go", came: "come", saw: "see", ate: "eat", bought: "buy", made: "make", took: "take", got: "get", had: "have", told: "tell", said: "say", thought: "think", felt: "feel", left: "leave", met: "meet", liked: "like", wanted: "want", watched: "watch", visited: "visit", played: "play", enjoyed: "enjoy" };
    const V = Object.keys(B).join("|");
    // "didn't went" anywhere; "did you saw" only as a question (start, or after a question word): "When he finally did he had…" is right.
    const re = new RegExp(`\\b(didn't|did not)\\s+(${V})\\b|(^\\s*|\\b(?:what|where|when|why|how|who|which)\\s+)(did)\\s+((?:i|you|we|they|he|she|it)\\s+)(${V})\\b`, "gi");
    let ok = false;
    const out = s.replace(re, (m, neg, v1, pre, d, who, v2) => { ok = true; return neg ? `${neg} ${B[v1.toLowerCase()]}` : `${pre}${d} ${who}${B[v2.toLowerCase()]}`; });
    return ok ? out : null;
  } },
  { id: "pres_for_since", lesson: "l1", find(s) {
    // "I live here for five years" / "I work here since 2021": a present simple verb with a length of time up to now.
    // Silent when anything else can explain it: frequency ("two days a week"), plans, habits, a past story, other verbs.
    if (/\b(ago|will|'ll|going to|next|want|hope|plan|would|until|then|before|after|if|when)\b/i.test(s) || HABIT.test(s)) return null;
    if (new RegExp(`\\b(${PAST_IRR})\\b`, "i").test(s) || /\b\w{3,}ed\b/i.test(s.replace(/\b(lived|worked|studied|married)\b/gi, ""))) return null;
    const forLen = /\bfor (\d+|a few|two|three|four|five|six|seven|eight|nine|ten|many|several) (years|months)\b(?!\s+(a|an|per|every|each)\b)/i;
    const sinceStart = /\bsince ((19|20)\d\d|last (week|month|year|summer|christmas)|january|february|march|april|may|june|july|august|september|october|november|december)\b/i;
    const hasFor = forLen.test(s), hasSince = sinceStart.test(s) && !/^\s*(ever )?since\b/i.test(s);
    if (!hasFor && !hasSince) return null;
    const PPF = { live: "lived", work: "worked", study: "studied", know: "known", am: "been", "'m": "been" };
    const re = hasSince ? /\b(i|we|they)\s*(am|'m|live|work|study|know)\b(?!\s+(always|already|been|lived|worked|studied|known|to|for (a|the|my|an)\b))/i : /\b(i|we|they)\s+(live|work|study|know)\b(?!\s+(always|already|for (a|the|my|an|\w+'s)\b|to\b))/i;
    const m = s.match(re);
    if (!m) return null;
    const v = m[2].toLowerCase(), sub = m[1];
    const rep = (v === "am" || v === "'m") ? `${sub}'ve been` : `${sub}'ve ${PPF[v]}`;
    return s.replace(re, sub[0] === sub[0].toUpperCase() ? rep[0].toUpperCase() + rep.slice(1) : rep);
  } },
];
// Answers with no subject and no verb after "because" ("Because hungry.") get a fix to practise, not a corrected sentence:
// the code can't know which subject and tense the learner meant. "Because I cook" and "Because of the weather" are fine.
const NO_VERB_BECAUSE = /^\s*because\s+(\w+\s*){1,3}[.!]?\s*$/i;
const HAS_SUBJECT = /\b(i|we|they|you|he|she|it|it's|there|that|this|my|our|his|her|their|of|people|everyone|everybody)\b/i;

export function findIssues(answer) {
  const out = [];
  for (const s of sentences(answer)) {
    let better = s; const ids = [];
    for (const r of RULES) { const fixed = r.find(better); if (fixed && fixed !== better) { better = fixed; ids.push(r.id); } }
    if (ids.length) out.push({ said: s, better, rules: ids });
  }
  const rest = String(answer || "").replace(/^\s*because/i, "");
  if (NO_VERB_BECAUSE.test(String(answer || "")) && !HAS_SUBJECT.test(rest) && !VERB_STRICT.test(rest)) out.push({ said: clip(answer, 140), better: "", rules: ["because_verb"] });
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
    fix: { l1: "How long: for and since", l2: "Talking about the past", l4: "Giving reasons", l5: "Quantity and how often", ask: "Ask the examiner a question", more: "Say a bit more", answer: "Answer the question asked" },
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
    fix: { l1: "講幾耐：for 同 since", l2: "講過去嘅事", l4: "講原因", l5: "數量同幾經常", ask: "問考官一條問題", more: "講多少少", answer: "答返考官問嘅嘢" },
    fixHow: { l1: "練第 1 課：I've lived here for two years / since 2022。", l2: "練第 2 課：yesterday I went…、last year I visited…", l4: "練第 4 課：because + 完整原因；I prefer…、I'd rather…", l5: "練第 5 課：a lot of food、a few friends、she works every day。", ask: "每部分問考官一條簡短問題，例如「Do you like cooking?」或者「How do you travel to work?」", more: "每個答案加多一句：原因（because…）或者例子。", answer: "留意問題字（why、when、how long…），先答佢問嘅嘢。" },
  },
};
const tr = (lang) => /^zh/.test(String(lang || "")) ? T.zh : T.en;

/* ---------- The checks per phase, and what to work on next ---------- */
// pairs: [{part, q, a, rel}] from the page (rel = the examiner's own label for that answer during the mock, if any).
const NEG = /\b(not|no|never|don't|doesn't|didn't|haven't|isn't|wasn't|can't|won't|nothing)\b/;
const STOPW = new Set("the a an and or but so to of in on at for with my our we i i'm i've it it's is am are was were be been do did does have has had very really just also too there that this then yes".split(" "));
// Every content word of the later answer is already in the earlier one, with the same yes/no polarity.
export function sameText(a, b) {
  const w = (t) => [...new Set(words(t).filter((x) => !STOPW.has(x) && !NEG.test(x)))];
  if (NEG.test(low(a)) !== NEG.test(low(b))) return false;
  const x = w(a), y = new Set(w(b));
  return x.length >= 2 && x.every((t) => y.has(t));
}
// ONE rule for "complete", the same as the page's (Jamie 29 Dec 14:59): real question-and-answer evidence, not history lines.
// An answer counts unless it was judged off topic/nonsense/rude/repeated with the words clearly heard (confidence 0.7+);
// repair never counts. Complete = the page says complete, not early, Topic 2+ answers and min(4, points) covered,
// Conversation 2+ answers with every subject answered.
export function evidence(b) {
  // A request with no question-and-answer list (an older page) falls back to the learner's lines in the transcript.
  const ps = (Array.isArray(b.pairs) && b.pairs.length ? b.pairs : (Array.isArray(b.history) ? b.history : []).filter((h) => h && h.r === "c").map((h) => ({ part: h.p, a: h.t }))).filter((x) => String(x.a || "").trim() && !isRepair(x.a));
  const counts = (x) => !(BAD.test(String(x.rel || "")) && (+x.conf || 0) >= 0.7);
  const rel = ps.filter(counts), n = (ph) => rel.filter((x) => (+x.part === 2 ? 2 : 1) === ph).length;
  const total = +b.points_total || 0, done = +b.points_done || 0, need = Math.min(4, total);
  const subs = Array.isArray(b.subject_ids) ? b.subject_ids : [];
  const subsOk = !subs.length || !(Array.isArray(b.pairs) && b.pairs.length) || subs.every((id) => rel.some((x) => +x.part === 2 && x.sub === id));
  const ptsOk = !total || done >= need;
  const complete = b.complete !== false && !b.early && n(1) >= 2 && n(2) >= 2 && ptsOk && subsOk;
  return { complete, n1: n(1), n2: n(2), ptsOk, subsOk };
}
export function mayMishear(x, issues) {
  // Recognition must be sure for a correction to stand (Jamie 29 Dec 14:59): unknown (0) or low confidence supports nothing.
  const conf = +x.conf || 0;
  if (!(conf >= 0.7)) return [];
  // Only whole-utterance alternatives count (a stray segment reading proves nothing about the rest of the answer).
  const n = words(x.a).length;
  const alts = (Array.isArray(x.alts) ? x.alts : []).map(String).filter((a) => { const m = words(a).length; return m >= n * 0.7 && m <= n * 1.3 && m > 0; });
  if (!alts.length) return issues;
  const altRules = alts.map((a) => new Set(findIssues(a).flatMap((it) => it.rules)));
  return issues.filter((it) => altRules.every((rs) => it.rules.some((r) => rs.has(r))));
}
export function phaseFacts(pairs, hist, ph, ctx = {}) {
  const ps = (pairs || []).filter((x) => (+x.part === 2 ? 2 : 1) === ph);
  const answers = ps.filter((x) => String(x.a || "").trim() && !isRepair(x.a));
  const rel = (x) => String(x.rel || "");
  // The same answer again (a learner repeating one prepared answer) is not a new answer (Jamie 26 Dec 19:01).
  const all = (pairs || []).filter((x) => String(x.a || "").trim() && !isRepair(x.a));
  // A repeat counts only when both were clearly heard; an unclear repeat is neutral (may be a mishearing, Jamie 30 Dec 01:03).
  const clear = (x) => (+x.conf || 0) >= 0.7;
  const same = (x) => all.slice(0, all.indexOf(x)).filter((y) => sameText(x.a, y.a));
  const rep = new Set(answers.filter((x) => clear(x) && same(x).some(clear)));
  const unsureRep = new Set(answers.filter((x) => !rep.has(x) && same(x).length));
  // A judged-irrelevant answer counts against the learner only when the words were clearly heard (confidence 0.7+).
  const badRel = (x) => BAD.test(rel(x)) && (+x.conf || 0) >= 0.7;
  const bad = answers.filter((x) => badRel(x) || rep.has(x));
  const ok = answers.filter((x) => !badRel(x) && !rep.has(x) && !unsureRep.has(x));
  const learnerLines = (hist || []).filter((h) => h.r === "c" && (h.p === 2 ? 2 : 1) === ph).map((h) => String(h.t || ""));
  const asked = ctx.asked != null ? !!ctx.asked : learnerLines.some((t) => isQuestionToExaminer(t) && !isRepair(t));
  const okText = ok.map((x) => String(x.a));
  const used = languageUsed(okText);
  // Speech recognition can mishear (Jaemi 29 Dec): a mistake is never marked when it may be a mishearing: the browser was
  // unsure of the words (confidence below 0.7), or one of its other readings of the same answer doesn't have that mistake.
  const issues = ok.flatMap((x) => mayMishear(x, findIssues(String(x.a))));
  const avgWords = ok.length ? ok.reduce((n, x) => n + words(x.a).length, 0) / ok.length : 0;
  return { n: answers.length, ok: ok.length, bad: bad.length, rep: rep.size, asked, used, issues, avgWords: Math.round(avgWords * 10) / 10, points: ctx.points };
}
// What to work on, from the checks above (internal level only, never shown as a grade). Each cap names its check.
export function estimate(f) {
  const caps = [];
  if (f.ok < 2) return { grade: "D", caps: f.rep ? ["repeated", "few_ok"] : ["few_ok"] };
  const share = f.n ? f.bad / f.n : 0;
  if (share >= 0.5) return { grade: "D", caps: f.rep ? ["repeated", "many_bad"] : ["many_bad"] };
  // Our checks can't hear fluency, pronunciation or how natural the talk was, so the estimate never goes above B
  // (Merit overall at most). Distinction needs things only a person can judge.
  let g = "B";
  const cap = (to, why) => { if (to > g) g = to; caps.push(why); };
  const kinds = Object.keys(f.used).length, nIss = f.issues.reduce((n, x) => n + x.rules.length, 0);
  if (f.rep) caps.push("repeated");
  if (share >= 1 / 3) cap("C", "some_bad");
  if (!f.asked) cap("C", "no_question");
  if (kinds < 2) cap("C", "little_language");
  if (f.avgWords < 5) cap("C", "short");
  if (nIss >= 3) cap("C", "mistakes");

  return { grade: g, caps };
}

const CAPWORD = {
  en: { missed: "answer every question, even with a short sentence.", repeated: "give a new answer to each question, not the same one again.", few_ok: "try to answer each question the examiner asks.", many_bad: "try to answer each question the examiner asks.", some_bad: "make sure each answer matches the question.", no_question: "ask the examiner one question in this part.", little_language: "try a past or future sentence, or a reason with because.", short: "say a bit more, with a reason or an example.", mistakes: "look at the corrections below.", some_language: "try a wider mix of tenses.", shortish: "add a reason or an example." },
  zh: { missed: "每條問題都要答，一句短句都好。", repeated: "每條問題都要俾新嘅答案，唔好重複同一個答案。", few_ok: "試下逐條答考官嘅問題。", many_bad: "試下逐條答考官嘅問題。", some_bad: "留意每個答案都要答返條問題。", no_question: "呢部分問考官一條問題。", little_language: "試下用過去式、將來式，或者用 because 講原因。", short: "講多少少，加原因或者例子。", mistakes: "睇下面嘅改正。", some_language: "試下用多啲唔同嘅時態。", shortish: "加原因或者例子。" },
};


// Unofficial practice result (Jaemi 29 Dec 23:38, coordinator): one plain verdict per part and overall, from the words only.
// Levels: "pass" (on track for a pass), "border" (borderline), "notyet", "unknown" (too little to judge / not finished).
// Our faults and uncertain hearing never lower it: an answer counts against the learner only when it was judged off topic,
// nonsense, rude or repeated with the words clearly heard (0.7+). An answer with no judgement counts FOR the learner only when
// our own check can see it is English and about the question; otherwise it is left out (neither good nor bad).
const STOP_U = new Set("the and you your what about tell with that this have has had for are was were they them there their from when where which would could should does did do can will just very really some much many more most like also then than been into over only other such its it's i'm i've don't".split(" "));
const cw = (t) => new Set(words(t).filter((w) => w.length >= 3 && !STOP_U.has(w)).map((w) => w.replace(/(ing|ed|es|s)$/, "")));
const englishish = (a) => { const raw = String(a || "").trim().split(/\s+/).filter(Boolean); const w = words(a); return w.length >= 4 && w.length >= raw.length * 0.8 && VERB_STRICT.test(a); };
export function unofficialResult(b, pairs, hist, facts, ev) {
  const zh = /^zh/.test(String(b.lang || "zh-HK"));
  const q = (s) => (zh ? "「" + s + "」" : "\u201c" + s + "\u201d");
  const all = pairs.filter((x) => String(x.a || "").trim() && !isRepair(x.a));
  const part = (ph) => {
    const f = facts[ph - 1];
    const ps = all.filter((x) => x.part === ph);
    // Questions left unanswered never help (Jamie 30 Dec 00:04): they cap the part like weak answers do.
    // Skipped = examiner questions (by id) the page saw go unanswered (b.unanswered); a learner's own question or a repeat
    // request never counts, and a question cut off by the clock is left out by the page (Jamie 30 Dec 01:03).
    const un = Array.isArray(b.unanswered) ? b.unanswered.filter((x) => x && (+x.part === 2 ? 2 : 1) === ph) : [];
    const missed = Math.max(un.length, pairs.filter((x) => x.part === ph && !String(x.a || "").trim()).length);
    const askedN = pairs.filter((x) => x.part === ph && String(x.a || "").trim() && !isRepair(x.a)).length + missed;
    const missShare = askedN ? missed / askedN : 0;
    const heard = (x) => (+x.conf || 0) >= 0.7;
    const same = (x) => all.slice(0, all.indexOf(x)).filter((y) => sameText(x.a, y.a));
    const rep = new Set(ps.filter((x) => heard(x) && same(x).some(heard)));
    const unsureRep = new Set(ps.filter((x) => !rep.has(x) && same(x).length));
    const bad = ps.filter((x) => rep.has(x) || (BAD.test(String(x.rel || "")) && heard(x)));
    const ctx = ph === 1 ? String(b.topic || "") + " " + (Array.isArray(b.points) ? b.points.join(" ") : "") : "";
    const own = (x) => { const a = cw(x.a), c = cw(x.q + " " + ctx); return englishish(x.a) && [...a].some((w) => c.has(w)); };
    const good = ps.filter((x) => !bad.includes(x) && !unsureRep.has(x) && (x.rel && !BAD.test(String(x.rel)) ? true : own(x)));
    const judged = good.length + bad.length;
    const avg = good.length ? good.reduce((n, x) => n + words(x.a).length, 0) / good.length : 0;
    const kinds = Object.keys(languageUsed(good.map((x) => String(x.a)))).length;
    const nIss = f.issues.reduce((n, x) => n + x.rules.length, 0);
    const caps = [];
    let level;
    if ((bad.length >= 3 && bad.length >= judged * 0.5) || (missed >= 3 && missShare >= 0.5)) level = "notyet";
    else if (good.length < 3) level = "unknown";
    else {
      const share = judged ? bad.length / judged : 0;
      if (share >= 1 / 3) caps.push("some_bad");
      if (!f.asked) caps.push("no_question");
      if (kinds < 2) caps.push("little_language");
      if (avg < 6) caps.push("short");
      if (nIss >= 3) caps.push("mistakes");
      if (missShare >= 0.25) caps.push("missed");
      level = avg < 4 || caps.length >= 3 ? "notyet" : caps.length ? "border" : "pass";
    }
    // Reasons, each quoting the learner where we can: the strongest answer, then what held it back.
    const reasons = [];
    const best = [...good].sort((x, y) => words(y.a).length - words(x.a).length)[0];
    if (best && level !== "notyet") reasons.push((zh ? "答得好：" : "A strong answer: ") + q(qclip(best.a, 90)));
    if (bad[0]) reasons.push((zh ? "呢個冇答到問題：" : "This didn't answer the question: ") + q(qclip(bad[0].a, 70)) + (zh ? `（問題：${qclip(bad[0].q, 60)}）` : ` (the question was: ${qclip(bad[0].q, 60)})`));
    const short = good.filter((x) => words(x.a).length <= 4)[0];
    if (caps.includes("short") && short) reasons.push((zh ? "答案太短：" : "Too short: ") + q(qclip(short.a, 50)) + (zh ? "，要加原因或者例子。" : ". Add a reason or an example."));
    if (caps.includes("no_question")) reasons.push(zh ? "你冇問考官問題（真試每部分要問一條）。" : "You didn't ask the examiner a question (the real exam needs one in each part).");
    if (caps.includes("little_language")) reasons.push(zh ? "差唔多冇用過去式、將來式或者 because。" : "Hardly any past, future or because sentences.");
    if (missed && (caps.includes("missed") || level === "notyet")) reasons.push(zh ? `有 ${missed} 條問題你冇答。` : `You didn't answer ${missed} question${missed === 1 ? "" : "s"}.`);
    if (level === "unknown") reasons.push(zh ? "呢部分我哋清楚聽到、又答到問題嘅答案太少，判斷唔到。" : "Too few answers we could clearly hear and check, so we can't judge this part.");
    return { level, caps, reasons: reasons.slice(0, 3), good: good.length, bad: bad.length };
  };
  const p1 = part(1), p2 = part(2);
  const lv = [p1.level, p2.level];
  // Same completion rule as the rest of the report: no overall result unless the evidence says the mock was complete.
  const ran = !!(ev && ev.complete) && b.complete !== false && !b.early;
  // A mock that ran to time but lacks evidence because answers were clearly off topic can still say Not yet (never a pass).
  const ranTime = b.complete !== false && !b.early;
  const overall = !ran ? (ranTime && lv.includes("notyet") ? "notyet" : "unknown") : lv.includes("notyet") ? "notyet" : lv.includes("unknown") ? "unknown" : lv.every((x) => x === "pass") ? "pass" : "border";
  const CW = zh ? CAPWORD.zh : CAPWORD.en;
  const worst = [p1, p2].sort((x, y) => y.caps.length - x.caps.length)[0];
  const order = ["missed", "some_bad", "no_question", "short", "little_language", "mistakes"];
  const firstCap = order.find((k) => worst.caps.includes(k)) || (p1.bad || p2.bad ? "some_bad" : "");
  return { overall, finished: ran, topic: p1, conversation: p2, fix: firstCap ? CW[firstCap] : "" };
}
// b = the page's report request (history, pairs, lang, complete, points, asked, point_ids...). Returns the report shape the page shows.
export function codeReport(b, opt = {}) {
  const zh = /^zh/.test(String(b.lang || "zh-HK"));
  const L = tr(b.lang), CW = zh ? CAPWORD.zh : CAPWORD.en;
  const hist = (Array.isArray(b.history) ? b.history : []).map((h) => ({ r: h && h.r === "e" ? "e" : "c", p: h && h.p === 2 ? 2 : 1, t: clip(h && h.t, 600) })).filter((h) => h.t);
  const pairs = (Array.isArray(b.pairs) ? b.pairs : []).slice(0, 40).map((x) => ({ part: +x.part === 2 ? 2 : 1, q: clip(x.q, 200), a: clip(x.a, 400), rel: x.rel || "", id: x.id, sub: x.sub || "", conf: +x.conf || 0, alts: (Array.isArray(x.alts) ? x.alts : []).slice(0, 3).map((a) => clip(a, 400)) }));
  const askedFlags = b.asked && typeof b.asked === "object" ? b.asked : {};
  const cN = (ph) => hist.filter((h) => h.r === "c" && h.p === ph).length;
  const incomplete = !evidence(b).complete;
  const facts = [1, 2].map((ph) => phaseFacts(pairs, hist, ph, { asked: askedFlags[ph], points: ph === 1 ? b.points_done : undefined }));
  const est = facts.map(estimate);
  const q = (s) => (zh ? "「" + s + "」" : "\"" + s + "\"");
  // Warm, short and human (Jaemi 26 Dec 18:29): what went well first, then at most one or two things to do better.
  const why = (f, e, ph) => {
    if (!f.n) return zh ? "今次未去到呢部分。" : "You didn't reach this part this time.";
    const out = [];
    if (f.ok === f.n) out.push(zh ? (f.n > 1 ? `${f.n} 條問題你全部都答到。` : "你答到考官嘅問題。") : (f.n > 1 ? `You answered all ${f.n} questions.` : "You answered the question."));
    else out.push(zh ? `${f.n} 條問題你答到 ${f.ok} 條。` : `You answered ${f.ok} of ${f.n} questions.`);
    if (ph === 1 && Number.isFinite(+b.points_done) && +b.points_total > 0) out.push(+b.points_done >= +b.points_total ? (zh ? `Topic Form 上面 ${b.points_total} 點你都講齊。` : `You covered all ${b.points_total} points on your Topic Form.`) : (zh ? `Topic Form 上面 ${b.points_total} 點，你講咗 ${b.points_done} 點。` : `You covered ${b.points_done} of the ${b.points_total} points on your Topic Form.`));
    if (f.asked) out.push(zh ? "你有問考官問題，好好。" : "Nice: you asked the examiner a question.");
    // Each quoted sentence once, with every kind of Grade 5 language it shows.
    const bySent = new Map();
    for (const [k, s] of Object.entries(f.used)) bySent.set(s, (bySent.get(s) || []).concat(L.used[k]));
    const u = [...bySent.entries()].slice(0, 2);
    if (u.length) out.push((zh ? "用得好：" : "Good use of ") + u.map(([s, ks]) => `${ks.join(zh ? "、" : " and ")} ${q(qclip(s, 70).replace(/[.!?]$/, ""))}`).join(zh ? "；" : "; ") + (zh ? "。" : "."));
    const c = [...new Set(e.caps)].filter((k) => !(k === "mistakes" && !f.issues.length)).map((k) => CW[k]).filter(Boolean).slice(0, 2);
    if (c.length) out.push((zh ? "下次：" : "Next time: ") + c.map((x, i) => (i && !zh ? x[0].toUpperCase() + x.slice(1) : x)).join(zh ? "" : " "));
    return out.join(" ");
  };
  const phaseOut = (i) => ({ grade: "", why_zh: why(facts[i], est[i], i + 1), flags: [...new Set([facts[i].issues.length ? "G" : "", !facts[i].asked || est[i].caps.includes("some_bad") || est[i].caps.includes("many_bad") || est[i].caps.includes("few_ok") ? "CS" : ""].filter(Boolean))] });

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
  if (facts.some((f) => f.bad > 0)) fixRow("answer", "l6");
  if (facts.some((f) => f.n && !f.asked)) fixRow("ask", "l6");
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
  // No grade and no predicted award (Jamie 26 Dec 19:01): our checks read the words only. They can't hear pronunciation or
  // fluency, so they can't say how the real examiner would grade this, or whether the learner is ready to book.
  // What the report can show honestly: what went well, what to work on, and the mistakes our rules can prove.
  const scope = zh ? "我哋只檢查常見嘅文法錯誤，所以冇列出嚟唔代表全部啱晒。" : "We only check common grammar mistakes, so others may not be listed.";
  const noGrade = zh ? "我哋只睇你講嘅字，聽唔到發音同流利程度，所以呢份回饋唔俾成績，亦唔話你準備好報考未。" : "We only read your words and can't hear your pronunciation or fluency, so this feedback gives no grade and doesn't say whether you're ready to book.";
  const next = top ? (zh ? `下一步：${top.title_zh}。` : ` Next: ${top.title_zh}.`) : "";
  r.summary_zh = incomplete ? `${scope}${next}` : (zh ? `${noGrade}${scope}${next}` : `${noGrade} ${scope}${next}`);
  r.award = null;
  r.unofficial = unofficialResult(b, pairs, hist, facts, evidence(b));
  r.complete = !incomplete; r.status = incomplete ? "incomplete" : "practice";
  return r;
}
