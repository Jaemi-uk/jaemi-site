// The mock examiner's own answers to a learner's question (Jamie 26 Dec 19:59).
// Each examiner is ONE fictional person with fixed facts, so the same question always gets the same answer and two answers
// never contradict each other. The answer fits the kind of question: how often, how long, when, where, who, why, yes/no
// or an open wh- question. When there is no good answer, the examiner says so naturally and the exam moves on.
// Nothing here is a real person; the page tells the learner the examiner is played by AI.

// Topic facts per examiner. Keys: a = open answer, often, long, when, where, who, why, yes = "Do you like/enjoy it?",
// own = words that name the examiner's own things (a yes/no question about one of them gets "yes").
const T = {
  m: {
    cook: { re: /\b(cook|cooking|dish|dishes|food|eat|meal|meals|recipe|recipes|dinner|lunch|breakfast)\b/, a: "I like cooking pasta. It's quick and easy.", often: "Most evenings, unless I'm very tired.", long: "Since I was a student, so for quite a long time.", when: "Usually in the evening, after work.", where: "At home. My kitchen is quite small, though.", who: "Usually just for myself, and sometimes for friends at the weekend.", why: "Because it helps me relax after a long day.", yes: "Yes, I do. Pasta is my favourite thing to make.", own: /\b(pasta|italian)\b/, past: "I made pasta, of course!" },
    eatout: { re: /\b(restaurant|restaurants|eat out|eating out|takeaway|takeaways|cafe|cafes|café)\b/, a: "I like a small Italian restaurant near my home.", often: "About once a month, usually at the weekend.", long: "I've been going to the same place for about five years.", when: "Usually on a Saturday evening.", where: "There's a small Italian place near my home.", who: "Usually with a couple of old friends.", why: "Because the food is good and it's never too busy.", yes: "Yes, I do, but not very often.", own: /\b(italian)\b/ },
    drink: { re: /\b(drink|drinks|coffee|tea)\b/, a: "I prefer tea, to be honest.", often: "Three or four cups a day.", long: "Since I was a teenager.", when: "First thing in the morning, and again in the afternoon.", where: "Mostly at home or at my desk.", who: "Usually on my own.", why: "Because coffee keeps me awake at night.", yes: "Yes, I do. Tea, mostly.", own: /\b(tea)\b/ },
    music: { re: /\b(music|song|songs|sing|singing|band|bands|singer|singers|concert|concerts|instrument|guitar|piano|jazz|rock|pop|classical|hip hop|rap|k-pop|opera)\b/, a: "I mostly listen to jazz.", often: "Almost every day, usually in the car.", long: "Since I was about fifteen.", when: "Usually when I'm driving or cooking.", where: "In the car, mostly.", who: "I like Ella Fitzgerald a lot.", why: "Because it's relaxing, and every song sounds a bit different.", yes: "Yes, I do. Jazz, mostly.", own: /\b(jazz)\b/ },
    film: { re: /\b(film|films|movie|movies|cinema|tv|television|programme|programmes|series|show|shows|watch|watching)\b/, a: "I like old comedies.", often: "Once or twice a week, usually at home.", long: "I've liked comedies since I was a child.", when: "Usually on Friday evenings.", where: "At home, mostly. The cinema is quite expensive.", who: "Usually with my family.", why: "Because they make me laugh after a busy week.", yes: "Yes, I do. Comedies, mostly.", own: /\b(comed(y|ies))\b/, past: "I watched an old comedy on Friday. It was very funny." },
    read: { re: /\b(read|reading|book|books|novel|novels|newspaper|magazine)\b/, a: "I like detective stories.", often: "Most nights, just before I go to sleep.", long: "Since I was at school.", when: "Usually in bed, before I go to sleep.", where: "In bed, or on the train.", who: "I like Agatha Christie.", why: "Because I like trying to guess the ending.", yes: "Yes, I do. Detective stories, mostly.", own: /\b(detective|crime|mystery|christie)\b/ },
    festival: { re: /\b(festival|festivals|celebrate|celebration|celebrations|christmas|birthday|birthdays|new year|eid|diwali|bonfire|easter)\b/, a: "My favourite is Christmas.", often: "Once a year, of course!", long: "We've had the same family dinner for as long as I can remember.", when: "At the end of December.", where: "At my sister's house, usually.", who: "With my family.", why: "Because the whole family gets together.", yes: "Yes, I do. Christmas is my favourite.", own: /\b(christmas)\b/ },
    holiday: { re: /\b(holiday|holidays|travel|travelling|traveling|trip|trips|visit|visited|abroad|country|countries|beach|city break|been to|went to|go to (spain|france|italy|japan|china|india|america|the usa|scotland|wales|ireland|london|paris|rome))\b/, a: "I went to Scotland last summer. It was lovely.", often: "About once a year, usually in the summer.", long: "Just a week, but it was enough.", when: "Usually in the summer.", where: "Scotland, last time. I loved the mountains.", who: "With a couple of friends.", why: "Because I love walking in the mountains.", yes: "Yes, I do. I try to go away once a year.", own: /\b(scotland|edinburgh|highlands|mountains?)\b/ },
    sport: { re: /\b(sport|sports|football|exercise|gym|swim|swimming|run|running|tennis|cricket|cycle|cycling|fit|keep fit)\b/, a: "I go swimming.", often: "Once a week, on Sunday mornings.", long: "For about three years now.", when: "Early on Sunday mornings, when the pool is quiet.", where: "At the leisure centre near my home.", who: "On my own, usually.", why: "Because it's good for my back.", yes: "Yes, I do. I go swimming every week.", own: /\b(swim|swimming|pool)\b/ },
    commute: { re: /\b(get to work|travel to work|go to work|commute|commuting|journey|bus|buses|train|trains|car|drive|driving|transport|traffic)\b/, a: "I usually take the train.", often: "Every working day.", long: "It takes about forty minutes.", when: "I leave home at about half past seven.", where: "From my town into the city centre.", who: "On my own.", why: "Because it's quicker than driving.", yes: "Yes, I do. I take the train most days.", own: /\b(train|trains)\b/ },
    job: { re: /\b(job|jobs|work|working|career|do for a living|office|colleague|colleagues|boss)\b/, a: "I work in education. I talk to a lot of learners, like you!", often: "Five days a week.", long: "For about fifteen years.", when: "Usually from nine to five.", where: "In an office in town, and sometimes at exam centres.", who: "With a small, friendly team.", why: "Because I enjoy meeting new people.", yes: "Yes, I do. Most days, anyway!", own: /\b(education|teach|teaching|exam|exams|examiner)\b/ },
    free: { re: /\b(weekend|weekends|free time|spare time|hobby|hobbies|relax|relaxing|evening|evenings|day off|stress|stressed|tired|bored)\b/, a: "I usually go for a long walk.", often: "Most weekends, if the weather's OK.", long: "For years. I've always liked walking.", when: "On Saturday mornings, usually.", where: "In the countryside near my town.", who: "Sometimes on my own, sometimes with friends.", why: "Because it clears my head after a busy week.", yes: "Yes, I do. Walking, mostly.", own: /\b(walk|walking|countryside)\b/, past: "I went for a long walk in the countryside." },
    shop: { re: /\b(shop|shops|shopping|buy|buying|clothes|supermarket|online)\b/, a: "I usually shop online. It's easier.", often: "About once a week for food.", long: "I've shopped online for a few years now.", when: "Usually on Sunday evenings.", where: "Online, mostly, and the supermarket near my home.", who: "On my own.", why: "Because it saves time.", yes: "Not really, to be honest. I shop online.", own: /\b(online)\b/ },
    weather: { re: /\b(weather|season|seasons|summer|winter|spring|autumn|rain|snow|sun|sunny)\b/, a: "I like spring best.", often: "It seems to rain most days here!", long: "Spring has always been my favourite.", when: "Around April and May.", where: "I like it best in the countryside.", who: "", why: "Because it's not too hot or too cold.", yes: "Yes, I do. Spring especially.", own: /\b(spring)\b/ },
    home: { re: /\b(live|living|lived|home|house|flat|town|city|area|neighbourhood|neighborhood|grow up|grew up|from)\b/, a: "I live in a small town not far from here. It's quiet.", often: "", long: "For about ten years now.", when: "I moved there about ten years ago.", where: "In a small town not far from here.", who: "", why: "Because it's quiet, and there are lots of places to walk.", yes: "Yes, I do. It's a nice, quiet place.", own: /\b(small town|quiet)\b/ },
    learn: { re: /\b(learn|learning|study|studying|language|languages|speak|course|courses|class|classes|lesson|lessons|school|college|university)\b/, a: "I'm learning to play the piano at the moment.", often: "I have a lesson once a week.", long: "For about six months.", when: "On Wednesday evenings.", where: "At my teacher's house.", who: "With a very patient teacher!", why: "Because I always wanted to play an instrument.", yes: "Yes, I do. I'm learning the piano right now.", own: /\b(piano)\b/ },
    pet: { re: /\b(pet|pets|dog|dogs|cat|cats|animal|animals)\b/, a: "I've got a dog called Max.", often: "I walk him twice a day.", long: "I've had him for about four years.", when: "In the morning and in the evening.", where: "In the park near my home.", who: "", why: "Because he's great company.", yes: "Yes, I do. I've got a dog called Max.", own: /\b(dog|dogs|max)\b/, not: /\b(cat|cats|kitten)\b/, notA: "I haven't got a cat, but I've got a dog called Max." },
    tech: { re: /\b(phone|phones|mobile|internet|computer|computers|app|apps|social media|technology|online games?)\b/, a: "I use my phone mostly for messages and the news.", often: "Too often, probably!", long: "I've had the same phone for about three years.", when: "Mostly in the evenings.", where: "At home, mostly.", who: "", why: "Because it's the easiest way to keep in touch.", yes: "Yes, but I try not to use it too much.", own: /\b(phone|news|messages)\b/ },
    colour: { re: /\b(colou?r|colou?rs)\b/, a: "Blue, I think.", often: "", long: "Since I was a child.", when: "", where: "", who: "", why: "Because it's calm, like the sea.", yes: "Yes, I do. Blue especially.", own: /\b(blue)\b/ },
    friend: { re: /\b(friend|friends|friendship|neighbour|neighbours|neighbor|neighbors)\b/, a: "I have a few old friends from school.", often: "We meet about once a month.", long: "I've known them since school.", when: "Usually at the weekend.", where: "Usually at a cafe in town.", who: "A few old school friends.", why: "Because we always have a good laugh.", yes: "Yes, I do. We meet about once a month.", own: /\b(school)\b/ },
  },
  f: {
    cook: { re: null, a: "I love making curries. They're easy to make for lots of people.", often: "Three or four times a week.", long: "Since I left home, so for many years.", when: "Mostly at the weekend, when I've got more time.", where: "At home, in my kitchen.", who: "Usually for friends.", why: "Because I love sharing food with people.", yes: "Yes, I do. Curries, mostly.", own: /\b(curry|curries|spicy)\b/, past: "I made a chicken curry for some friends." },
    eatout: { re: null, a: "I like a little Turkish restaurant in town.", often: "Maybe twice a month.", long: "I've been going there for about three years.", when: "Usually on Friday evenings.", where: "In the town centre.", who: "Usually with friends from work.", why: "Because the food is fresh and the staff are lovely.", yes: "Yes, I do, when I have time.", own: /\b(turkish)\b/ },
    drink: { re: null, a: "I prefer coffee, definitely.", often: "Two cups a day, no more.", long: "Since I was at university.", when: "In the morning and after lunch.", where: "At a cafe near my office, usually.", who: "Sometimes with a colleague.", why: "Because it wakes me up!", yes: "Yes, I do. Coffee, mostly.", own: /\b(coffee)\b/ },
    music: { re: null, a: "I like classical music, especially piano music.", often: "Most evenings.", long: "Since I was a child. My mother played the piano.", when: "Usually in the evening, when I'm relaxing.", where: "At home, mostly.", who: "I like Chopin a lot.", why: "Because it helps me relax.", yes: "Yes, I do. Classical music, mostly.", own: /\b(classical|piano|chopin)\b/ },
    film: { re: null, a: "I like nature documentaries.", often: "About once a week.", long: "For years. I've always loved them.", when: "Usually on Sunday evenings.", where: "At home, on the sofa.", who: "Usually on my own.", why: "Because I learn something new every time.", yes: "Yes, I do. Documentaries, mostly.", own: /\b(documentar(y|ies)|nature|wildlife)\b/, past: "I watched a documentary about whales. It was amazing." },
    read: { re: null, a: "I like history books.", often: "Every day, on the bus.", long: "Since I was a teenager.", when: "On my way to work.", where: "On the bus, mostly.", who: "", why: "Because I like learning about the past.", yes: "Yes, I do. History books, mostly.", own: /\b(history|historical)\b/ },
    festival: { re: null, a: "I love Bonfire Night.", often: "Once a year, in November.", long: "Since I was a little girl.", when: "On the fifth of November.", where: "At the big fireworks display in the park.", who: "With my nieces and nephews.", why: "Because I love the fireworks.", yes: "Yes, I do. Bonfire Night is my favourite.", own: /\b(bonfire|fireworks|guy fawkes)\b/ },
    holiday: { re: null, a: "I went to Cornwall last year. The beaches were beautiful.", often: "Once or twice a year.", long: "About ten days.", when: "Usually in September, when it's quieter.", where: "Cornwall, last time. I loved the beaches.", who: "With my sister.", why: "Because I love the sea.", yes: "Yes, I do. I love going to the seaside.", own: /\b(cornwall|beach|beaches|seaside|sea)\b/ },
    sport: { re: null, a: "I play tennis.", often: "Twice a week in the summer.", long: "For about five years.", when: "On Tuesday and Thursday evenings.", where: "At a club near my home.", who: "With a friend from work.", why: "Because it's fun and it keeps me fit.", yes: "Yes, I do. I play tennis.", own: /\b(tennis)\b/ },
    commute: { re: null, a: "I usually take the bus.", often: "Every working day.", long: "About twenty-five minutes.", when: "I leave home at about eight.", where: "From my flat to the town centre.", who: "On my own, with a good book.", why: "Because parking in town is so expensive.", yes: "Yes, I do. I take the bus most days.", own: /\b(bus|buses)\b/ },
    job: { re: null, a: "I work in education. I meet lots of interesting people.", often: "Four days a week.", long: "For about twelve years.", when: "Usually from half past eight.", where: "In an office in town, and sometimes at exam centres.", who: "With a lovely team.", why: "Because I like helping people reach their goals.", yes: "Yes, I do. It's never boring!", own: /\b(education|teach|teaching|exam|exams|examiner)\b/ },
    free: { re: null, a: "I like gardening.", often: "Most weekends.", long: "Since I moved into my flat. I've got a small garden.", when: "On Saturday afternoons, usually.", where: "In my small garden.", who: "On my own. It's very peaceful.", why: "Because it's relaxing to grow things.", yes: "Yes, I do. Gardening, mostly.", own: /\b(garden|gardening|plants?|flowers?)\b/, past: "I did some gardening, and then I met a friend for coffee." },
    shop: { re: null, a: "I like going to the market on Saturdays.", often: "Once a week.", long: "For a few years now.", when: "On Saturday mornings.", where: "At the market in the town centre.", who: "Sometimes with my sister.", why: "Because the fruit and vegetables are fresh.", yes: "Yes, I do. I love the market.", own: /\b(market|markets)\b/ },
    weather: { re: null, a: "I like autumn best.", often: "It rains a lot here, doesn't it?", long: "Autumn has always been my favourite.", when: "Around October.", where: "I love the parks in autumn.", who: "", why: "Because of the colours of the leaves.", yes: "Yes, I do. Autumn especially.", own: /\b(autumn|fall|leaves)\b/ },
    home: { re: null, a: "I live in a flat in town. It's small but cosy.", often: "", long: "For about six years.", when: "I moved there about six years ago.", where: "In a flat in the town centre.", who: "", why: "Because everything is close by.", yes: "Yes, I do. It's very handy.", own: /\b(flat|town centre)\b/ },
    learn: { re: null, a: "I'm learning Spanish at the moment.", often: "I have a class once a week.", long: "For about a year.", when: "On Monday evenings.", where: "At the local college.", who: "In a small class.", why: "Because I'd like to travel in Spain.", yes: "Yes, I do. I'm learning Spanish.", own: /\b(spanish|spain)\b/ },
    pet: { re: null, a: "I've got a cat called Luna.", often: "I feed her twice a day.", long: "For about three years.", when: "In the morning and in the evening.", where: "She sleeps on my sofa all day!", who: "", why: "Because cats are easy to look after.", yes: "Yes, I do. I've got a cat called Luna.", own: /\b(cat|cats|luna)\b/, not: /\b(dog|dogs|puppy)\b/, notA: "I haven't got a dog, but I've got a cat called Luna." },
    tech: { re: null, a: "I use my phone for maps and photos, mostly.", often: "Quite a lot, to be honest.", long: "I've had this phone for about two years.", when: "Mostly when I'm out.", where: "Everywhere, really.", who: "", why: "Because it's so useful when I'm out.", yes: "Yes, but I turn it off in the evenings.", own: /\b(phone|photos?|maps?)\b/ },
    colour: { re: null, a: "Green, probably.", often: "", long: "Since I was a child.", when: "", where: "", who: "", why: "Because it reminds me of my garden.", yes: "Yes, I do. Green especially.", own: /\b(green)\b/ },
    friend: { re: null, a: "I have a close friend I met at university.", often: "We talk every week and meet once a month.", long: "I've known her for about fifteen years.", when: "Usually on Sunday afternoons.", where: "At her house or a cafe.", who: "My friend from university.", why: "Because she always makes me laugh.", yes: "Yes, I do. We meet about once a month.", own: /\b(university)\b/ },
  },
};
for (const k of Object.keys(T.f)) T.f[k].re = T.m[k].re; // same topic words for both examiners
const ORDER = ["colour", "eatout", "cook", "drink", "music", "film", "read", "festival", "holiday", "sport", "commute", "pet", "learn", "shop", "weather", "friend", "tech", "free", "job", "home"];

// Private questions get a polite no, the same for both examiners.
// Asked whether it is a person or AI: always the honest answer, never "not sure" (Jaemi 26 Dec 19:38: AI is never hidden
// and the examiner is never implied to be a real person).
export const AI_Q = /\b(are you (a |an )?(real|human|person|people|robot|bot|ai|a\.i\.|computer|machine|recording|program)|is this (an? )?(ai|a\.i\.|robot|bot|real person|real|recording|computer)|am i (talking|speaking) to (a |an )?(real|human|person|robot|bot|ai|computer|machine)|chatgpt|chat gpt|artificial intelligence)\b/;
export const AI_LINE = "I'm a practice examiner played by AI, not a real person. Let's carry on.";
export const NAME_Q = /\b(what'?s|what is) your name\b|\bwho are you\b/;
export const PERSONAL = /\b(how old|your age|married|husband|wife|boyfriend|girlfriend|partner|children|kids|son|daughter|salary|earn|how much money|your address|where exactly do you live|religion|religious|vote|politics|phone number)\b/;
const NOT_SURE = "Hmm, I'm not sure, to be honest. I haven't really thought about it.";

// The kind of question: often, long, when, where, who, why, yes/no ("yn") or an open question ("a").
export function questionKind(q) {
  const s = norm(q);
  if (/\bhow (often|many times)\b|\bhow regularly\b/.test(s)) return "often";
  if (/\bhow long\b/.test(s)) return "long";
  if (/\bwhy\b|\bwhat (do|did) you like about\b|\bwhat makes you\b/.test(s)) return "why";
  if (/\bwho\b/.test(s)) return "who";
  if (/\bwhere\b/.test(s)) return "where";
  if (/\bwhen\b(?! do you| did you| you)/.test(s) && !/\bwhat (do|did) you do when\b/.test(s)) return "when";
  if (/\bwhat time\b|\bwhat days?\b|^when (do|did|are|is|will) you\b/.test(s)) return "when";
  if (/\bwhat (do|did|would) you do when\b/.test(s)) return "a";
  if (/\bprefer\b.*\bor\b|\bwhich\b/.test(s)) return "a";
  if (/^(and )?(do|does|did|are|is|have|has|can|could|would|will|were|was) you\b/.test(s)) return "yn";
  return "a";
}
// Only the question itself: "I like jazz. Do you like jazz?" -> "do you like jazz?".
export function askedPart(q) {
  const s = norm(q), qs = s.match(/[^.?!]+\?/g);
  if (qs) return qs[qs.length - 1].trim();
  const parts = s.split(/(?<=[.!])\s+/).filter(Boolean);
  return (parts[parts.length - 1] || s).trim();
}
const norm = (q) => String(q || "").toLowerCase().replace(/[’]/g, "'").replace(/\s+/g, " ").trim();

// The topic of a question: the first match in ORDER, or "" when none fits.
export function questionTopic(q) {
  const s = norm(q);
  for (const k of ORDER) if (T.m[k].re.test(s)) return k;
  for (const k of ORDER) if ((T.m[k].own && T.m[k].own.test(s)) || (T.f[k].own && T.f[k].own.test(s))) return k;
  return "";
}

// The examiner's answer. q = the learner's question; prev = the examiner's own last question (for "And you?").
export function personaAnswer(q, ex, prev) {
  const P = T[ex === "f" ? "f" : "m"];
  let s = askedPart(q);
  if (AI_Q.test(s)) return AI_LINE;
  if (NAME_Q.test(s)) return ex === "f" ? "My name's Helen." : "My name's Michael.";
  if (PERSONAL.test(s)) return "I'd rather not say, if that's all right.";
  // "And you?" / "What about you?" asks the examiner's own last question back.
  if (/^(and you|what about you|how about you|you\??$|and yourself|what about yourself)\b/.test(s.replace(/[?.!]/g, "").trim()) && prev) s = norm(prev);
  if (/\bhow are you\b/.test(s)) return "I'm very well, thank you.";
  let topic = questionTopic(s);
  // "How long does it take?" is about what the examiner just asked about.
  if (!topic && prev && /\b(it|that|there|this|them)\b/.test(s)) topic = questionTopic(prev);
  if (!topic) return NOT_SURE;
  const f = P[topic], kind = questionKind(s);
  if (f.not && f.not.test(s) && !(f.own && f.own.test(s))) return f.notA;
  const past = /\b(did you|last (week|weekend|night|year|month|summer|christmas)|yesterday)\b/.test(s) && kind !== "yn";
  if (past && f.past && (kind === "a" || kind === "when")) return f.past;
  if (kind === "yn") return yesNo(s, f);
  if (kind === "a") return f.a;
  return f[kind] || f.a;
}

// A yes/no question: "yes" with the examiner's own thing, or a natural "no" that still answers.
function yesNo(s, f) {
  const aux = (s.match(/^(?:and )?(do|does|did|are|is|have|has|can|could|would|will|were|was) you\b/) || [])[1] || "do";
  const mine = f.own && f.own.test(s);
  const general = (/\b(like|enjoy|love)\b/.test(s) && !/\b(like|enjoy|love) [a-z]+ing [a-z]+/.test(s) && specific(s, f) === "") || /\bhave (you )?(got )?(a|an|any)\b/.test(s);
  if (aux === "would") return "Yes, I think I would.";
  if (/\b(every day|every week|every weekend|often|a lot|much|regularly)\b/.test(s) && f.often) return "Quite often, yes. " + f.often;
  if (mine || general) {
    if (aux === "have" || aux === "has") return "Yes, I have. " + f.a;
    if (aux === "did") return "Yes, I did. " + f.a;
    if (aux === "can" || aux === "could") return "Yes, I can, a little. " + f.a;
    if (aux === "are" || aux === "is" || aux === "were" || aux === "was") return "Yes, I am. " + f.a;
    return f.yes;
  }
  const lead = aux === "have" || aux === "has" ? "No, I haven't, but I'd like to one day." : aux === "did" ? "No, I didn't." : aux === "can" || aux === "could" ? "Not really, no." : aux === "are" || aux === "is" || aux === "were" || aux === "was" ? "Not really." : "Not really, to be honest.";
  return lead + " " + f.a.replace(/,? to be honest\.?$/, ".");
}
// A named thing in the question that isn't the examiner's own (e.g. "Do you like football?" when the examiner swims).
function specific(s, f) {
  const words = s.replace(/^(and )?(do|does|did|are|is|have|has|can|could|would|will|were|was) you (ever )?(like|enjoy|love|play|watch|listen to|go to|been to|visit|eat|drink|cook)?\s*/, "").replace(/[?.!]/g, "").trim();
  if (!words || /^(your|the|living|working) /.test(words) || /^(it|that|this|them|cooking|music|films?|movies|sports?|reading|books|travelling|shopping|festivals|holidays|tea or coffee|animals|pets)$/.test(words)) return "";
  return f.own && f.own.test(words) ? "" : words;
}

// Does the model's own reply really answer the learner? It needs a statement (not a question) that isn't only a set phrase
// ("I understand.", "I see.", "Thank you.", "Sorry, I didn't catch that."), and for how often / how long / why / yes-no it
// must answer that kind of question.
const EMPTY = /^(i understand|i see|i know|i agree|right|ok|okay|good|great|lovely|nice|interesting|thank you|thanks|sure|of course|certainly|no problem|good question|that's (a )?(good|great|nice|interesting) question|that's interesting|that's nice|sorry|i'm sorry|let me think|hmm|well|fair enough|that sounds (good|nice|great|lovely|interesting))\b[^.!?]*[.!?]?$/i;
export function realAnswer(own, q) {
  const ss = String(own || "").split(/(?<=[.!?])\s+/).map((x) => x.trim()).filter((x) => x && !/\?/.test(x));
  const content = ss.filter((x) => !EMPTY.test(x) && !/\b(didn'?t|did not|couldn'?t) (quite )?(catch|follow|hear|understand)\b/i.test(x));
  if (!content.length) return false;
  const t = content.join(" ").toLowerCase();
  if (!/\b(i|i'm|i've|i'd|i'll|my|me|mine|yes|yeah|no|not really|we|our|it's|it is|there's)\b/.test(t)) return false;
  const kind = questionKind(q);
  if (kind === "often") return /\b(every|once|twice|three times|times a|a week|a day|a month|a year|most (days|evenings|weekends|mornings|nights)|usually|often|always|never|sometimes|rarely|daily|weekly)\b/.test(t);
  if (kind === "long") return /\b(for (about |nearly |almost |over )?(a |an |one |two |three |four |five |six |seven |eight |nine |ten |\d+|many |a few |years|months|ages)|since|minutes|hours|years|months|weeks|days)\b/.test(t);
  if (kind === "why") return /\b(because|so that|as it|since it|that's why|i like|i love|i enjoy|it helps|it's (fun|easy|good|relaxing|cheaper|quicker))\b/.test(t);
  if (kind === "yn") return /^(yes|yeah|no|not really|not very|i do|i don't|i have|i haven't|i did|i didn't|i am|i'm not|i can|i can't|i would|i think so|sometimes|definitely|of course)\b/.test(t);
  return true;
}
