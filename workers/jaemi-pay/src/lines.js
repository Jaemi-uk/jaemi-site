// Recorded examiner lines (B1 mock). The AI picks these by id, so the page can play recordings of the exact words
// and only the short "own" part of a turn needs live voice. Every text here is recorded in both voices
// (lab/b1-speak/audio/{m,f}, AUDIO map); change a text = record it again.
export const OPEN = {
  o1: "I see.", o2: "OK.", o3: "Right.", o4: "Thank you.", o5: "Good.", o6: "Interesting.",
  o7: "That sounds lovely.", o8: "That sounds interesting.", o9: "That sounds like fun.", o10: "That sounds difficult.",
  o11: "Oh, really?", o12: "How nice.", o13: "That's great.", o14: "Lovely.", o15: "I understand.", o16: "Fair enough.",
  o17: "Oh, I'm sorry to hear that.", o18: "Oh, that's a shame.", o19: "That must be nice.", o20: "That's interesting.",
  o21: "Sorry, I didn't quite follow that.", o22: "Let me ask that again.", o23: "Take your time.",
  o24: "That isn't a suitable answer for the exam.",
  o25: "Answers like that are not acceptable in the exam. Please answer the question properly.",
  o26: "Please keep your language polite in the exam.", o27: "You've already said that.",
  o28: "Thank you for telling me.", o29: "Let's move on.", o30: "Let's talk about something else now.",
  o31: "That's fine.", o32: "Good question.",
};
export const FOLLOW = {
  f1: "Why?", f2: "Why is that?", f3: "Can you tell me more about that?", f4: "What happened next?", f5: "When was that?",
  f6: "Who did you go with?", f7: "How did you feel about it?", f8: "How long have you done that?", f9: "How often do you do that?",
  f10: "What did you like most about it?", f11: "What was the best part?", f12: "Would you like to do it again?", f13: "Where was that?",
  f14: "What do you usually do there?", f15: "Is it popular in your country?", f16: "How is it different in your country?",
  f17: "What are you going to do next time?", f18: "Have you ever done that before?", f19: "Do you prefer that or something else?",
  f20: "What do you think about that?", f21: "Is that easy or difficult?", f22: "Can you give me an example?", f23: "Why do you like it?",
  f24: "How did you get there?", f25: "What was the weather like?", f26: "Was it expensive?", f27: "Who taught you?",
  f28: "Do your friends like it too?", f29: "What do you like about it?", f30: "How did it start?", f31: "What will you do in the future?",
  f32: "Could you tell me a bit more?", f33: "Please answer this question.",
};
export const CLOSE = {
  c1: "I'm going to stop the exam here. Thank you.",
  c2: "Thank you. That's the end of this part.",
  c3: "Is there anything you'd like to ask me?",
  c4: "Please talk to someone you trust today.",
};
export const UK_AWAY = new Set(["f15", "f16"]);
export const ALL_LINES = [...Object.values(OPEN), ...Object.values(FOLLOW), ...Object.values(CLOSE)];
const list = (o) => Object.entries(o).map(([k, v]) => `${k} "${v}"`).join("; ");
const CLOSE_MENU = Object.fromEntries(Object.entries(CLOSE).filter(([k]) => k !== "c3")); // examiners don't invite questions (Trinity G5 guide)
export const LINE_MENU = `Openers (open): ${list(OPEN)}.\nFollow-up questions (line): ${list(FOLLOW)}.\nClosing lines (line): ${list(CLOSE_MENU)}.`;

// The last question the examiner asked (its last sentence ending in "?"), to ask it again word for word.
export function lastQuestion(hist, fallback) {
  for (let i = hist.length - 1; i >= 0; i--) {
    if (hist[i].r !== "e") continue;
    const qs = String(hist[i].t).match(/[^.?!]+\?/g);
    if (qs) return qs[qs.length - 1].trim();
  }
  return fallback || "";
}
// Builds what the examiner says from the AI's choices: opener + own words + line. Old-style answers with "say" pass through.
// No sentence twice in one turn (Jaemi 24 Dec: "Sorry, I didn't quite follow that. Sorry, I didn't quite follow that."):
// an exact repeat is dropped, and of two near-repeats that start the same way ("Thank you. Thank you for that.") the longer one stays.
// Questions are only dropped when exactly the same. The page runs the same check on every line it shows and speaks.
// Jaemi 24 Dec + Jamie 04:02: drop only a sentence that is truly the same (same words AND same kind: question or not),
// and a bare set phrase ("Thank you.", "Sorry.", "Right.") when the next statement starts with it ("Thank you for that.").
// Different sentences that share their first words ("I live in London. I live with my family.") are always kept.
export const SET_PHRASES = ["thank you", "thanks", "thank you very much", "sorry", "ok", "okay", "right", "all right", "alright", "i see", "great", "good", "lovely", "fine", "fair enough", "oh", "ah", "mm", "yes", "no"];
export function dedupeSay(t) {
  const parts = String(t || "").trim().split(/(?<=[.?!]["')]*)\s+|(?<=[A-Za-z]{2}[.?!])(?=[A-Z])/).filter(Boolean); // split at sentence ends only (also "Sorry.Sorry."), never inside 2.50 or U.K.
  const n = (x) => x.toLowerCase().replace(/[.?!]+["')]*\s*$/, "").replace(/[^a-z0-9'.:%£$€ ]/g, " ").replace(/\s+/g, " ").trim(); // numbers, decimals, times and currency signs are facts: keep them
  const kept = [];
  for (const raw of parts) {
    const p = raw.trim(), a = n(p);
    if (!a) continue;
    const q = /\?/.test(p);
    let skip = false;
    for (let i = 0; i < kept.length; i++) {
      const b = n(kept[i]), qb = /\?/.test(kept[i]);
      if (a === b && q === qb) { skip = true; break; }
      if (q || qb) continue;
      if (SET_PHRASES.includes(b) && a !== b && a.startsWith(b + " ")) { kept[i] = p; skip = true; break; }
      if (SET_PHRASES.includes(a) && b.startsWith(a + " ")) { skip = true; break; }
    }
    if (!skip) kept.push(p);
  }
  return kept.join(" ");
}

// A short, ordinary examiner answer to the learner's question, used when the model's own answer is missing (Jamie 26 Dec 19:01:
// "What do you like to cook?" must get a real answer, never only "Good question"). Private questions get a polite no.
const PERSONAL = /\b(how old|your age|married|husband|wife|boyfriend|girlfriend|children|kids|salary|earn|how much money|your address|where exactly do you live|religion|vote)\b/;
const TOPIC_ANS = [
  [/\b(cook|cooking|dish|food|eat|meal|recipe|restaurant)\b/, "I like cooking pasta. It's quick and easy."],
  [/\b(drink|coffee|tea)\b/, "I prefer tea, to be honest."],
  [/\b(music|song|songs|sing|band|singer)\b/, "I mostly listen to jazz."],
  [/\b(film|films|movie|movies|tv|television|programme|series)\b/, "I like old comedies on TV."],
  [/\b(read|reading|book|books)\b/, "I like detective stories."],
  [/\b(festival|celebrate|celebration|christmas|birthday|new year|eid|diwali|holiday season)\b/, "I love Christmas with my family."],
  [/\b(holiday|holidays|travel abroad|trip|visit|country|countries|abroad)\b/, "I went to Scotland last summer. It was lovely."],
  [/\b(sport|sports|football|exercise|gym|swim|swimming|run|running)\b/, "I go swimming once a week."],
  [/\b(travel to work|get to work|commute|journey|bus|train|car|drive|transport)\b/, "I usually take the train. It's quicker."],
  [/\b(job|work|working|do for a living|office)\b/, "I work in an office in town. It's quite busy."],
  [/\b(weekend|weekends|free time|spare time|hobby|hobbies|relax|evening|evenings)\b/, "I usually go for a long walk at the weekend."],
  [/\b(shop|shopping|buy|clothes)\b/, "I usually shop online. It's easier."],
  [/\b(weather|season|seasons|summer|winter|spring|autumn)\b/, "I like spring best. It's not too cold."],
  [/\b(live|living|from|town|city|area|neighbourhood)\b/, "I live in a small town near here. It's quiet."],
  [/\b(learn|learning|study|studying|language|languages|course)\b/, "I'm learning to play the piano at the moment."],
  [/\b(pet|pets|dog|dogs|cat|cats)\b/, "I've got a dog called Max."],
];
export function quickAnswer(t) {
  const s = String(t || "").toLowerCase().replace(/[’]/g, "'");
  if (PERSONAL.test(s)) return "I'd rather not say, if that's all right.";
  const m = s.match(/\b(do|did|are|have|can|would|is|were) you\b/);
  if (m && !/\b(what|where|which|who|how|why|when)\b/.test(s.slice(0, s.indexOf(m[0])))) return { do: "Yes, I do, actually.", did: "Yes, I did.", are: "Yes, I am.", have: "Yes, I have.", can: "Yes, I can.", would: "Yes, I think I would.", is: "Yes, I think so.", were: "Yes, I was." }[m[1]];
  const hit = TOPIC_ANS.find(([re]) => re.test(s));
  if (hit) return hit[1];
  if (/\b(and you|what about you|how about you)\b/.test(s)) return "I'm much the same, actually.";
  return "Hmm, that's a hard one. I'd say something simple.";
}
// Does the non-question part of "own" answer the learner? It needs a personal answer word ("I", "my", "yes", "no"...).
export function answersQuestion(own) {
  const plain = String(own || "").split(/(?<=[.!?])\s+/).filter((x) => !/\?/.test(x)).join(" ");
  return /\b(i|i'm|i've|i'd|i'll|my|me|mine|yes|yeah|no|not really|personally|for me|we|our)\b/i.test(plain);
}

const KIND = [/\b(sorry|apologies)\b.{0,25}\b(didn'?t|did not|don'?t|do not)\b.{0,10}\b(catch|follow|understand|hear|get)\b/i, /\bsorry to hear\b/i, /^(thank you|thanks)\b/i, /^(of course|sure|no problem|certainly)\b/i, /^(take your time|no rush)\b/i];
const sent = (t) => String(t || "").split(/(?<=[.!?])\s+/).map((x) => x.trim()).filter(Boolean);
export function oneOfEach(open, own, line) {
  let ss = sent(own);
  if (/\?/.test(line || "")) ss = ss.filter((x) => !/\?/.test(x));
  else { const q = ss.filter((x) => /\?/.test(x)); if (q.length > 1) { const keep = q[q.length - 1]; ss = ss.filter((x) => !/\?/.test(x) || x === keep); } }
  const kindOf = (x) => KIND.findIndex((re) => re.test(x));
  const seen = new Set(); if (open && kindOf(open) >= 0) seen.add(kindOf(open));
  ss = ss.filter((x) => { const k = kindOf(x); if (k < 0 || /\?/.test(x)) return true; if (seen.has(k)) return false; seen.add(k); return true; });
  return { open, own: ss.join(" ") };
}
export function composeSay(out, b, hist) {
  if (!out || typeof out !== "object" || !("line" in out || "open" in out)) return out;
  const ending = out.action === "end_phase" || out.action === "end_exam";
  const exLines = hist.filter((h) => h.r === "e").map((h) => String(h.t));
  const lastEx = exLines[exLines.length - 1] || "";
  let open = OPEN[out.open] || "";
  // Never the same opener twice in a row.
  // Not the same opener as in any of the last three turns.
  if (open && exLines.slice(-3).some((t) => t.startsWith(open) || t.includes(" " + open))) open = "";
  let own = String(out.own || "").replace(/\s+/g, " ").trim().split(" ").slice(0, 25).join(" ");
  // Two reactions in a row sound robotic ("Lovely. Ha, that's nice."): when "own" already opens with one, drop the opener.
  if (open && /^(ha\b|oh\b|ah\b|wow\b|lovely|great|nice|good|right|ok\b|okay|i see|interesting|that's|that sounds|how nice|thank you|thanks|of course|sure\b|no problem|anyway|sorry|let me|take your time|fair enough|i understand)/i.test(own)) open = "";
  let lineId = out.line === "c3" ? "planned" : out.line;
  // An off-topic or nonsense answer is brought back to the question, never followed (test 4: football -> "Do you watch football on TV?").
  if (/^(off_topic|nonsense)$/.test(out.relevance || "") && out.action !== "answered_question" && !ending && lastQuestion(hist, b.next)) {
    lineId = "last"; own = own.split(/(?<=[.!?])\s+/).filter((x) => !/\?/.test(x)).join(" ").trim();
  }
  // A learner who grew up in the UK (page sends home:"uk") is never asked about "your country" (Jamie 26 Dec 02:46).
  if (b.home === "uk" && UK_AWAY.has(lineId)) lineId = b.next ? "planned" : "f3";
  // A recorded follow-up already asked in this exam is replaced by the planned question (no repeats).
  if (FOLLOW[lineId] && exLines.some((t) => t.includes(FOLLOW[lineId])) && b.next) lineId = "planned";
  // After answering the learner's question, "Can you tell me more?" has nothing to point at: ask the planned question.
  if (out.action === "answered_question" && lineId === "f32" && b.next && !exLines.some((t) => t.includes(String(b.next).trim()))) lineId = "planned";
  let line = lineId === "planned" ? String(b.next || "").trim() : lineId === "last" ? lastQuestion(hist, b.next) : FOLLOW[lineId] || CLOSE[lineId] || "";
  let asked = lineId === "planned" && line ? "planned" : lineId === "last" ? "last" : FOLLOW[lineId] ? "follow" : "";
  // Every turn that doesn't close the phase or exam ends with a question, so the candidate is never left waiting.
  // A planned Topic prompt can be a statement ("Tell me about your job."): that is a clear move too.
  if (!ending && !(asked === "planned" && line) && !/\?\s*$/.test([own, line].filter(Boolean).join(" "))) {
    if (b.next) { line = String(b.next).trim(); asked = "planned"; }
    else if (!line) { line = lastQuestion(hist, "") || FOLLOW.f32; asked = line === FOLLOW.f32 ? "follow" : "last"; }
  }
  if (!asked && /\?\s*$/.test(own)) asked = "own";
  // The learner's question always gets a real answer before anything else (Jamie 26 Dec 19:01): when the model's "own"
  // has none, an ordinary short answer to that kind of question goes first. Never "Good question" alone.
  if (out.action === "answered_question" && !answersQuestion(own)) {
    own = (quickAnswer(b.said) + " " + own).trim();
    if (open === OPEN.o32) open = "";
  }
  // "Thank you. Thank you. That's the end of the test.": the opener is dropped when the line already starts with it.
  if (open && !own && line && line.toLowerCase().startsWith(open.toLowerCase().replace(/[.!]$/, ""))) open = "";
  // ONE question per turn, and never the same kind of sentence twice (free-AI test 4: "Sorry, I didn't quite follow that.
  // I'm sorry, I didn't quite catch that. What do you want to learn next? What do you want to learn to cook next?"):
  // when our line asks the question, the model's own questions go; two apologies or two "sorry to hear that" become one.
  ({ open, own } = oneOfEach(open, own, line));
  const parts = [open, own, line].filter(Boolean);
  let say = dedupeSay(parts.join(" ")) || (ending ? OPEN.o4 : "Could you tell me a bit more?");
  // The same whole turn twice in a row sounds broken: drop the opener, or ask the planned question instead.
  if (say === lastEx && !ending) say = (b.next && !lastEx.includes(String(b.next).trim()) ? String(b.next).trim() : [own, line].filter(Boolean).join(" ")) || say;
  const { open: _p, own: _o, line: _l, ...rest } = out;
  return { ...rest, say: dedupeSay(say), asked };
}
