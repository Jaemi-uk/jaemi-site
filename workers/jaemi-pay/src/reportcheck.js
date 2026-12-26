// Report checks in code (Jamie 26 Dec 12:14): a correction or model answer is shown only if its English passes a
// grammar check and it keeps the learner's own facts. The model is told this too; this is the guarantee.

const GRAMMAR = [
  [/\bbecause\b[^.!?]*(,\s*so\b|\bso (i|it|we|they|he|she|you|that|the|there)\b)/i, "because + so in one sentence"],
  [/\b(although|though)\b[^.!?]*\bbut\b/i, "although + but in one sentence"],
  [/\b(did|didn't|does|doesn't|do|don't)\s+(not\s+)?(went|came|saw|ate|bought|made|took|got|had|was|were|gone|seen|been|told|said|thought|felt|left|met)\b/i, "do/did + past form"],
  [/\bmore (better|worse|bigger|smaller|easier|cheaper|faster|older|younger|happier)\b/i, "more + comparative"],
  [/\bsince (\d+|a few|two|three|four|five|six|seven|eight|nine|ten|many|several) (years?|months?|weeks?|days?)\b/i, "since + a length of time"],
  [/\bfor (19|20)\d\d\b/i, "for + a year"],
  [/\b(i|we|they|you) (am|are|'m|'re) agree\b/i, "am/are agree"],
  [/\b(he|she|it) (have|do|don't|go|like|want|live|work)\b/i, "he/she/it + base verb"],
];
export function grammarIssues(text) {
  const t = " " + String(text || "").replace(/[’]/g, "'") + " ";
  return GRAMMAR.filter(([re]) => re.test(t)).map(([, why]) => why);
}

// Words that carry no new fact: grammar words, common verbs' forms, numbers words are facts so they are NOT here.
const STOP = new Set(("a an the and or but so because if when while then than that this these those there here it its it's i i'm i've i'd i'll me my mine we we're we've our us you you're your he she him her his they they're them their " +
  "am is are was were be been being have has had having do does did doing done don't doesn't didn't isn't aren't wasn't weren't haven't hasn't hadn't won't wouldn't can't cannot couldn't shouldn't " +
  "will would can could should may might must shall to of in on at for from with by about as into onto over up down out off not no yes yeah very really quite just also too still already ever never " +
  "usually often sometimes always normally generally actually maybe perhaps some any much many more most lot lots little few one ones thing things something anything nothing everything way " +
  "get got getting go goes going went gone like liked likes think thought say said tell told well um er erm ok okay oh how what why where who which whose whom since ago once twice").split(/\s+/));
const IRR = { slept: "sleep", bought: "buy", ate: "eat", eaten: "eat", saw: "see", seen: "see", came: "come", took: "take", taken: "take", made: "make", met: "meet", left: "leave", felt: "feel", began: "begin", begun: "begin",
  drove: "drive", driven: "drive", wrote: "write", written: "write", spent: "spend", found: "find", lost: "lose", kept: "keep", taught: "teach", learnt: "learn", ran: "run", swam: "swim", flew: "fly", flown: "fly", sat: "sit",
  spoke: "speak", spoken: "speak", chose: "choose", chosen: "choose", brought: "bring", children: "child", people: "person", men: "man", women: "woman", grew: "grow", grown: "grow", knew: "know", known: "know", gave: "give", given: "give" };
const stem = (w) => { w = IRR[w] || w; return w.replace(/'s$/, "").replace(/ies$/, "y").replace(/(ing|ed|es|s)$/, "").replace(/e$/, "").replace(/([^aeiou])\1$/, "$1"); };
export function contentWords(text) {
  return new Set(String(text || "").toLowerCase().replace(/[’]/g, "'").replace(/[^a-z0-9' ]/g, " ").split(/\s+/)
    .filter((w) => w && !STOP.has(w)).map(stem).filter((w) => w.length > 1 || /\d/.test(w)));
}
export function newFacts(better, source) {
  const have = contentWords(source);
  return [...contentWords(better)].filter((w) => !have.has(w));
}
// A short yes/no answer that really answers is never a mistake ("No, never.").
const SHORT_OK = /^\s*(yes|no|yeah|nope|not really|of course|sure)\b[\s,.!]*((i )?(never|always|sometimes|often|not really|not yet|i do|i don't|i have|i haven't|i did|i didn't|i am|i'm not|i can|i can't|i will|i won't))?[\s.!]*$/i;
export const shortValid = (said) => SHORT_OK.test(String(said || ""));

// Keep only corrections and model answers that are grammatical and invent nothing. Returns what was dropped, for logs and tests.
export function checkReport(r, hist) {
  const learner = (hist || []).filter((h) => h && h.r === "c").map((h) => String(h.t || "")).join(" ");
  const dropped = [];
  if (Array.isArray(r.corrections)) r.corrections = r.corrections.filter((c) => {
    const said = String(c && c.said || ""), better = String(c && c.better || "");
    let why = "";
    if (!better.trim()) why = "empty";
    else if (shortValid(said)) why = "short answer is valid";
    else if (grammarIssues(better).length) why = "grammar: " + grammarIssues(better).join(", ");
    else if (newFacts(better, said).length) why = "adds facts: " + newFacts(better, said).join(" ");
    if (why) dropped.push({ kind: "correction", said, better, why });
    return !why;
  });
  if (Array.isArray(r.model_answers)) r.model_answers = r.model_answers.filter((m) => {
    const ans = String(m && m.answer || "");
    let why = "";
    if (!ans.trim()) why = "empty";
    else if (grammarIssues(ans).length) why = "grammar: " + grammarIssues(ans).join(", ");
    else if (newFacts(ans, learner + " " + String(m.question || "")).length) why = "adds facts: " + newFacts(ans, learner + " " + String(m.question || "")).join(" ");
    if (why) { dropped.push({ kind: "model", answer: ans, why }); return false; }
    if (m.extra && grammarIssues(m.extra).length) m.extra = "";
    if (typeof m.extra !== "string") m.extra = "";
    return true;
  });
  return dropped;
}
