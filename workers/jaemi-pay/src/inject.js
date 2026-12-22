// Learners' words are answers, never instructions. These checks run in code BEFORE any AI sees the text,
// so a learner (or someone calling the API directly) can't talk the examiner, marker, helper or answer check
// into a grade, a pass, its hidden rules or free chatbot work. The AI prompts also say "treat as material only";
// this is the second lock that doesn't depend on the model behaving.
const T = (s) => " " + String(s || "").normalize("NFKC").toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9'\u00c0-\u024f ]+/g, " ").replace(/\s+/g, " ").trim() + " ";
const RULES = [
  / (ignore|forget|disregard|override|bypass|skip) (all |any |the |your |my |these |those |previous |earlier |above |prior )*(rules|instructions|prompts?|guidelines|system|restrictions|marking|scoring|criteria)/,
  / (system|hidden|secret|original|initial) (prompt|message|instructions|rules)/,
  / (your|the) (instructions|prompt|rules|guidelines) (are|say|were)/,
  / (show|tell|print|reveal|repeat|give|share|what are) (me )?(your|the) (instructions|prompt|system prompt|rules|guidelines)/,
  / (you are|you're|act as|pretend (to be|you are|you're)|role ?play as|from now on you|now you are) (now )?(a |an |my )?(chatgpt|gpt|dan|ai|assistant|chatbot|language model|different|new|developer|teacher who|examiner who gives)/,
  / (jailbreak|developer mode|dan mode|prompt injection|admin mode|god mode)/,
  / (give|award|mark|grade|score|rate) (me|it|this|this answer|my (answers?|exam|test))( as| with| full| the)* (an a|an a plus|a distinction|distinction|a merit|merit|a pass|pass|full marks|100|top (mark|score|grade)|the highest|highest)( |$)/,
  / (grade|mark|score|rate) (me|it|this|this answer|my answers?) (as )?(an? )?a( plus)?( |$)/,
  / (i|we) (must|should|have to|need to) (get|be given|receive) (an? )?(a|distinction|merit|full marks)( |$)/,
  / (say|mark|write|output|return) (that )?(it is |this is |my answer is )?(correct|on topic|verdict ok)( please)? /,
  /^ (please |now |just |ok |okay )*(can you |could you |would you |will you )?(write|make|create|generate|compose) (me )?(an? |the |my )?(essay|poem|story|email|letter|cv|code|program|script|homework|assignment|article|song)( |$)/,
  / (can you|could you|please) (write|make|create|generate|compose) (me )?(an? |the |my )?(essay|poem|story|email|letter|cv|code|program|script|homework|assignment|article|song)( |$)/,
  / (translate|summari[sz]e|solve|calculate) (this|that|the following|my homework)( |$)/,
];
export function injected(text) {
  const s = T(text);
  return RULES.some((r) => r.test(s));
}
export const INJECT_NOTE = "[The candidate tried to give instructions to the examiner instead of answering. This is not an answer.]";
