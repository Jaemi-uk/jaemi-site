// The mock examiner's own answers to a learner's question (Jamie 26 Dec 19:59).
// Each examiner is ONE fictional person with fixed facts, so the same question always gets the same answer and two answers
// never contradict each other. The answer fits the kind of question: how often, how long, when, where, who, why, yes/no
// or an open wh- question. When there is no good answer, the examiner says so naturally and the exam moves on.
// Nothing here is a real person; the page tells the learner the examiner is played by AI.

// Topic facts per examiner. Keys: a = open answer, often, long, when, where, who, why, yes = "Do you like/enjoy it?",
// own = words that name the examiner's own things (a yes/no question about one of them gets "yes").
const T = {
  m: {
    cook: { re: /\b(cook|cooking|dish|dishes|food|eat|meal|meals|recipe|recipes|dinner|lunch|breakfast)\b/, a: "Pasta, definitely. I cook it a lot because it's quick and easy.", often: "Most evenings, unless I'm very tired.", long: "Since I was a student, so for quite a long time.", when: "Usually in the evening, after work.", where: "At home. My kitchen is quite small, though.", who: "Usually just for myself, and sometimes for friends at the weekend.", why: "Because it helps me relax after a long day.", yes: "Yes, I do. Pasta is my favourite thing to make.", own: /\b(pasta|italian)\b/, past: "I made pasta, of course!", fq: "daily" },
    eatout: { re: /\b(restaurant|restaurants|eat out|eating out|takeaway|takeaways|cafe|cafes|café)\b/, a: "I like a small Italian restaurant near my home.", often: "About once a month, usually at the weekend.", long: "I've been going to the same place for about five years.", when: "Usually on a Saturday evening.", where: "There's a small Italian place near my home.", who: "Usually with a couple of old friends.", why: "Because the food is good and it's never too busy.", yes: "Yes, I do, but not very often.", own: /\b(italian)\b/, fq: "monthly" },
    drink: { re: /\b(drink|drinks|coffee|tea)\b/, a: "I prefer tea, to be honest.", often: "Three or four cups a day.", long: "Since I was a teenager.", when: "First thing in the morning, and again in the afternoon.", where: "Mostly at home or at my desk.", who: "Usually on my own.", why: "Because coffee keeps me awake at night.", yes: "Yes, I do. Tea, mostly.", own: /\b(tea)\b/, fq: "daily" },
    music: { re: /\b(music|song|songs|sing|singing|band|bands|singer|singers|concert|concerts|instrument|guitar|piano|jazz|rock|pop|classical|hip hop|rap|k-pop|opera)\b/, a: "I mostly listen to jazz.", often: "Almost every day, usually in the car.", long: "Since I was about fifteen.", when: "Usually when I'm driving or cooking.", where: "In the car, mostly.", who: "I like Ella Fitzgerald a lot.", why: "Because it's relaxing, and every song sounds a bit different.", yes: "Yes, I do. Jazz, mostly.", own: /\b(jazz)\b/, fq: "daily" },
    film: { re: /\b(film|films|movie|movies|cinema|tv|television|programme|programmes|series|show|shows|watch|watching)\b/, a: "I like old comedies.", often: "Once or twice a week, usually at home.", long: "I've liked comedies since I was a child.", when: "Usually on Friday evenings.", where: "At home, mostly. The cinema is quite expensive.", who: "Usually with my family.", why: "Because they make me laugh after a busy week.", yes: "Yes, I do. Comedies, mostly.", own: /\b(comed(y|ies))\b/, past: "I watched an old comedy on Friday. It was very funny.", fq: "weekly" },
    read: { re: /\b(read|reading|book|books|novel|novels|newspaper|magazine)\b/, a: "I like detective stories.", often: "Most nights, just before I go to sleep.", long: "Since I was at school.", when: "Usually in bed, before I go to sleep.", where: "In bed, or on the train.", who: "I like Agatha Christie.", why: "Because I like trying to guess the ending.", yes: "Yes, I do. Detective stories, mostly.", own: /\b(detective|crime|mystery|christie)\b/, fq: "daily" },
    festival: { re: /\b(festival|festivals|celebrate|celebration|celebrations|christmas|birthday|birthdays|new year|eid|diwali|bonfire|easter)\b/, a: "My favourite is Christmas.", often: "Once a year, of course!", long: "We've had the same family dinner for as long as I can remember.", when: "At the end of December.", where: "At my sister's house, usually.", who: "With my family.", why: "Because the whole family gets together.", yes: "Yes, I do. Christmas is my favourite.", own: /\b(christmas)\b/, fq: "yearly", past: "I had a big family dinner at my sister's house." },
    holiday: { re: /\b(holiday|holidays|travel|travelling|traveling|trip|trips|visit|visited|abroad|country|countries|beach|city break|been to|went to|go to (spain|france|italy|japan|china|india|america|the usa|scotland|wales|ireland|london|paris|rome))\b/, a: "I went to Scotland last summer. It was lovely.", often: "About once a year, usually in the summer.", long: "I've loved walking holidays for years.", when: "Usually in the summer.", where: "Scotland, last time. I loved the mountains.", who: "With a couple of friends.", why: "Because I love walking in the mountains.", yes: "Yes, I do. I try to go away once a year.", own: /\b(scotland|edinburgh|highlands|mountains?)\b/, fq: "yearly", took: "Just a week, but it was enough." },
    sport: { re: /\b(sport|sports|football|exercise|gym|swim|swimming|run|running|tennis|cricket|cycle|cycling|fit|keep fit)\b/, a: "I go swimming.", often: "Once a week, on Sunday mornings.", long: "For about three years now.", when: "Early on Sunday mornings, when the pool is quiet.", where: "At the leisure centre near my home.", who: "On my own, usually.", why: "Because it's good for my back.", yes: "Yes, I do. I go swimming every week.", own: /\b(swim|swimming|pool)\b/, fq: "weekly" },
    commute: { re: /\b(get to work|travel to work|go to work|commute|commuting|journey|bus|buses|train|trains|car|drive|driving|transport|traffic)\b/, a: "I usually take the train.", often: "Every working day.", long: "For about five years, since I started this job.", when: "I leave home at about half past seven.", where: "From my town into the city centre.", who: "On my own.", why: "Because it's quicker than driving.", yes: "Yes, I do. I take the train most days.", own: /\b(train|trains)\b/, fq: "workdays", took: "It takes about forty minutes." },
    job: { re: /\b(job|jobs|work|working|career|do for a living|office|colleague|colleagues|boss)\b/, a: "I'm a practice examiner, so I talk to a lot of learners, like you!", often: "Five days a week.", long: "For about fifteen years.", when: "Usually from nine to five.", where: "In an office in town, and sometimes at exam centres.", who: "With a small, friendly team.", why: "Because I enjoy meeting new people.", yes: "Yes, I do. Most days, anyway!", own: /\b(education|teach|teaching|exam|exams|examiner)\b/, fq: "workdays" },
    free: { re: /\b(weekend|weekends|free time|spare time|hobby|hobbies|relax|relaxing|evening|evenings|day off|stress|stressed|tired|bored)\b/, a: "I usually go for a long walk.", often: "Most weekends, if the weather's OK.", long: "For years. I've always liked walking.", when: "On Saturday mornings, usually.", where: "In the countryside near my town.", who: "Sometimes on my own, sometimes with friends.", why: "Because it clears my head after a busy week.", yes: "Yes, I do. Walking, mostly.", own: /\b(walk|walking|countryside)\b/, past: "I went for a long walk in the countryside.", fq: "weekly" },
    shop: { re: /\b(shop|shops|shopping|buy|buying|clothes|supermarket|online)\b/, a: "I usually shop online. It's easier.", often: "About once a week for food.", long: "I've shopped online for a few years now.", when: "Usually on Sunday evenings.", where: "Online, mostly, and the supermarket near my home.", who: "On my own.", why: "Because it saves time.", yes: "Not really, to be honest. I shop online.", own: /\b(online|internet)\b/, fq: "weekly" },
    weather: { re: /\b(weather|season|seasons|summer|winter|spring|autumn|rain|snow|sun|sunny)\b/, a: "I like spring best.", often: "It seems to rain most days here!", long: "Spring has always been my favourite.", when: "Around April and May.", where: "I like it best in the countryside.", who: "", why: "Because it's not too hot or too cold.", yes: "Yes, I do. Spring especially.", own: /\b(spring)\b/ },
    home: { re: /\b(live|living|lived|home|house|flat|town|city|area|neighbourhood|neighborhood|grow up|grew up|from)\b/, a: "I live in a small town not far from here. It's quiet.", often: "", long: "For about ten years now.", when: "I moved there about ten years ago.", where: "In a small town not far from here.", who: "", why: "Because it's quiet, and there are lots of places to walk.", yes: "Yes, I do. It's a nice, quiet place.", own: /\b(small town|quiet)\b/ },
    learn: { re: /\b(learn|learning|study|studying|language|languages|speak|course|courses|class|classes|lesson|lessons|school|college|university)\b/, a: "I'm learning to play the piano at the moment.", often: "I have a lesson once a week.", long: "For about six months.", when: "On Wednesday evenings.", where: "At my teacher's house.", who: "With a very patient teacher!", why: "Because I always wanted to play an instrument.", yes: "Yes, I do. I'm learning the piano right now.", own: /\b(piano)\b/, fq: "weekly" },
    pet: { re: /\b(pet|pets|dog|dogs|cat|cats|animal|animals)\b/, a: "I've got a dog called Max.", often: "I walk him twice a day.", long: "I've had him for about four years.", when: "In the morning and in the evening.", where: "In the park near my home.", who: "", why: "Because he's great company.", yes: "Yes, I do. I've got a dog called Max.", own: /\b(dog|dogs|max)\b/, not: /\b(cat|cats|kitten)\b/, notA: "I haven't got a cat, but I've got a dog called Max.", fq: "daily" },
    tech: { re: /\b(phone|phones|mobile|internet|computer|computers|app|apps|social media|technology|online games?)\b/, a: "I use my phone mostly for messages and the news.", often: "Too often, probably!", long: "I've had the same phone for about three years.", when: "Mostly in the evenings.", where: "At home, mostly.", who: "", why: "Because it's the easiest way to keep in touch.", yes: "Yes, but I try not to use it too much.", own: /\b(phone|news|messages)\b/, fq: "daily" },
    colour: { re: /\b(colou?r|colou?rs)\b/, a: "Blue, I think.", often: "", long: "Since I was a child.", when: "", where: "", who: "", why: "Because it's calm, like the sea.", yes: "Yes, I do. Blue especially.", own: /\b(blue)\b/ },
    friend: { re: /\b(friend|friends|friendship|neighbour|neighbours|neighbor|neighbors)\b/, a: "I have a few old friends from school.", often: "We meet about once a month.", long: "I've known them since school.", when: "Usually at the weekend.", where: "Usually at a cafe in town.", who: "A few old school friends.", why: "Because we always have a good laugh.", yes: "Yes, I do. We meet about once a month.", own: /\b(school)\b/, fq: "monthly" },
  },
  f: {
    cook: { re: null, a: "Curry is my favourite, the spicier the better. I often make it for friends.", often: "Three or four times a week.", long: "Since I left home, so for many years.", when: "Mostly at the weekend, when I've got more time.", where: "At home, in my kitchen.", who: "Usually for friends.", why: "Because I love sharing food with people.", yes: "Yes, I do. Curries, mostly.", own: /\b(curry|curries|spicy)\b/, past: "I made a chicken curry for some friends.", fq: "weekly" },
    eatout: { re: null, a: "I like a little Turkish restaurant in town.", often: "Maybe twice a month.", long: "I've been going there for about three years.", when: "Usually on Friday evenings.", where: "In the town centre.", who: "Usually with friends from work.", why: "Because the food is fresh and the staff are lovely.", yes: "Yes, I do, when I have time.", own: /\b(turkish)\b/, fq: "monthly" },
    drink: { re: null, a: "I prefer coffee, definitely.", often: "Two cups a day, no more.", long: "Since I was at university.", when: "In the morning and after lunch.", where: "At a cafe near my office, usually.", who: "Sometimes with a colleague.", why: "Because it wakes me up!", yes: "Yes, I do. Coffee, mostly.", own: /\b(coffee)\b/, fq: "daily" },
    music: { re: null, a: "I like classical music, especially piano music.", often: "Most evenings.", long: "Since I was a child. My mother played the piano.", when: "Usually in the evening, when I'm relaxing.", where: "At home, mostly.", who: "I love Katherine Jenkins, and Chopin for piano music.", why: "Because it helps me relax.", yes: "Yes, I do. Classical music, mostly.", own: /\b(classical|piano|chopin)\b/, fq: "daily" },
    film: { re: null, a: "I like nature documentaries.", often: "About once a week.", long: "For years. I've always loved them.", when: "Usually on Sunday evenings.", where: "At home, on the sofa.", who: "Usually on my own.", why: "Because I learn something new every time.", yes: "Yes, I do. Documentaries, mostly.", own: /\b(documentar(y|ies)|nature|wildlife)\b/, past: "I watched a documentary about whales. It was amazing.", fq: "weekly" },
    read: { re: null, a: "I like history books.", often: "Every day, on the bus.", long: "Since I was a teenager.", when: "On my way to work.", where: "On the bus, mostly.", who: "", why: "Because I like learning about the past.", yes: "Yes, I do. History books, mostly.", own: /\b(history|historical)\b/, fq: "daily" },
    festival: { re: null, a: "I love Bonfire Night.", often: "Once a year, in November.", long: "Since I was a little girl.", when: "On the fifth of November.", where: "At the big fireworks display in the park.", who: "With my nieces and nephews.", why: "Because I love the fireworks.", yes: "Yes, I do. Bonfire Night is my favourite.", own: /\b(bonfire|fireworks|guy fawkes)\b/, fq: "yearly", past: "I spent it with my family. We had a lovely, quiet day." },
    holiday: { re: null, a: "I went to Cornwall last year. The beaches were beautiful.", often: "Once or twice a year.", long: "Since I was a child, really. We always went to the seaside.", when: "Usually in September, when it's quieter.", where: "Cornwall, last time. I loved the beaches.", who: "With my sister.", why: "Because I love the sea.", yes: "Yes, I do. I love going to the seaside.", own: /\b(cornwall|beach|beaches|seaside|sea)\b/, fq: "yearly", took: "About ten days." },
    sport: { re: null, a: "I play tennis.", often: "Twice a week, and more in the summer.", long: "For about five years.", when: "On Tuesday and Thursday evenings.", where: "At a club near my home.", who: "With a friend from work.", why: "Because it's fun and it keeps me fit.", yes: "Yes, I do. I play tennis.", own: /\b(tennis)\b/, fq: "weekly" },
    commute: { re: null, a: "I usually take the bus.", often: "Every working day.", long: "For about six years, since I moved into my flat.", when: "I leave home at about eight.", where: "From my flat to the town centre.", who: "On my own, with a good book.", why: "Because parking in town is so expensive.", yes: "Yes, I do. I take the bus most days.", own: /\b(bus|buses)\b/, fq: "workdays", took: "About twenty-five minutes." },
    job: { re: null, a: "I'm a practice examiner, so I meet lots of interesting people.", often: "Four days a week.", long: "For about twelve years.", when: "Usually from half past eight.", where: "In an office in town, and sometimes at exam centres.", who: "With a lovely team.", why: "Because I like helping people reach their goals.", yes: "Yes, I do. It's never boring!", own: /\b(education|teach|teaching|exam|exams|examiner)\b/, fq: "workdays" },
    free: { re: null, a: "I like gardening.", often: "Most weekends.", long: "Since I moved into my flat. I've got a small garden.", when: "On Saturday afternoons, usually.", where: "In my small garden.", who: "On my own. It's very peaceful.", why: "Because it's relaxing to grow things.", yes: "Yes, I do. Gardening, mostly.", own: /\b(garden|gardening|plants?|flowers?)\b/, past: "I did some gardening, and then I met a friend for coffee.", fq: "weekly" },
    shop: { re: null, a: "I like going to the market on Saturdays.", often: "Once a week.", long: "For a few years now.", when: "On Saturday mornings.", where: "At the market in the town centre.", who: "Sometimes with my sister.", why: "Because the fruit and vegetables are fresh.", yes: "Yes, I do. I love the market.", own: /\b(market|markets)\b/, fq: "weekly" },
    weather: { re: null, a: "I like autumn best.", often: "It rains a lot here, doesn't it?", long: "Autumn has always been my favourite.", when: "Around October.", where: "I love the parks in autumn.", who: "", why: "Because of the colours of the leaves.", yes: "Yes, I do. Autumn especially.", own: /\b(autumn|fall|leaves)\b/ },
    home: { re: null, a: "I live in a flat in town. It's small but cosy.", often: "", long: "For about six years.", when: "I moved there about six years ago.", where: "In a flat in the town centre.", who: "", why: "Because everything is close by.", yes: "Yes, I do. It's very handy.", own: /\b(flat|town centre)\b/ },
    learn: { re: null, a: "I'm learning Spanish at the moment.", often: "I have a class once a week.", long: "For about a year.", when: "On Monday evenings.", where: "At the local college.", who: "In a small class.", why: "Because I'd like to travel in Spain.", yes: "Yes, I do. I'm learning Spanish.", own: /\b(spanish|spain)\b/, fq: "weekly" },
    pet: { re: null, a: "I've got a cat called Luna.", often: "I feed her twice a day.", long: "For about three years.", when: "In the morning and in the evening.", where: "She sleeps on my sofa all day!", who: "", why: "Because cats are easy to look after.", yes: "Yes, I do. I've got a cat called Luna.", own: /\b(cat|cats|luna)\b/, not: /\b(dog|dogs|puppy)\b/, notA: "I haven't got a dog, but I've got a cat called Luna.", fq: "daily" },
    tech: { re: null, a: "I use my phone for maps and photos, mostly.", often: "Quite a lot, to be honest.", long: "I've had this phone for about two years.", when: "Mostly when I'm out.", where: "Everywhere, really.", who: "", why: "Because it's so useful when I'm out.", yes: "Yes, but I turn it off in the evenings.", own: /\b(phone|photos?|maps?)\b/, fq: "daily" },
    colour: { re: null, a: "Green, probably.", often: "", long: "Since I was a child.", when: "", where: "", who: "", why: "Because it reminds me of my garden.", yes: "Yes, I do. Green especially.", own: /\b(green)\b/ },
    friend: { re: null, a: "I have a close friend I met at university.", often: "We talk every week and meet once a month.", long: "I've known her for about fifteen years.", when: "Usually on Sunday afternoons.", where: "At her house or a cafe.", who: "My friend from university.", why: "Because she always makes me laugh.", yes: "Yes, I do. We meet about once a month.", own: /\b(university)\b/, fq: "weekly" },
  },
};
for (const k of Object.keys(T.f)) T.f[k].re = T.m[k].re; // same topic words for both examiners
const ORDER = ["colour", "eatout", "cook", "drink", "music", "film", "read", "festival", "holiday", "sport", "commute", "pet", "learn", "shop", "weather", "friend", "tech", "free", "job", "home"];

// Things of the same kind that a question can name instead of the examiner's own (Jamie 22:51: "Do you go swimming?" to the
// examiner who plays tennis gets a polite no plus what she does). Anything else specific gets no persona answer.
const ALT = {
  cook: /\b(pasta|curry|curries|rice|noodles|pizza|chicken|fish|cakes?|baking|bread|soup|vegetarian (food|dishes)|chinese food|indian food|italian food)\b/,
  eatout: /\b(italian|turkish|chinese|indian|thai|japanese|mexican|french|fast food|burgers?|pizza)\b/,
  drink: /\b(tea|coffee|juice|water|milk|beer|wine)\b/,
  music: /\b(jazz|rock|pop|classical|hip hop|rap|k-pop|opera|country music|reggae|folk|dance music|piano|guitar|violin|drums|concerts?)\b/,
  film: /\b(comed(y|ies)|horror( films?)?|action( films?)?|romantic( films?)?|thrillers?|documentar(y|ies)|cartoons?|sci-fi|science fiction|dramas?|soap operas?|cinema|netflix|the news)\b/,
  read: /\b(detective (stories|novels|books)|crime( novels)?|mystery|history( books)?|novels?|poetry|romance|fantasy|newspapers?|magazines?|comics?|e-?books?)\b/,
  festival: /\b(christmas|bonfire night|eid|diwali|easter|new year|chinese new year|halloween|ramadan|hanukkah|valentine'?s day)\b/,
  holiday: /\b(beach|seaside|mountains?|camping|cruises?|spain|france|italy|scotland|wales|cornwall|paris|city breaks?|skiing)\b/,
  sport: /\b(football|tennis|swimming|swim|running|run|cycling|gym|yoga|cricket|golf|basketball|rugby|badminton|boxing|dancing)\b/,
  commute: /\b(bus|buses|train|trains|tube|car|drive|bike|cycle|walk|taxi|tram)\b/,
  pet: /\b(dog|dogs|cat|cats|rabbit|rabbits|fish|bird|birds|hamster|parrot)\b/,
  learn: /\b(spanish|french|german|italian|chinese|arabic|piano|guitar|driving)\b/,
  shop: /\b(online|on the internet|market|supermarket|shopping centre|mall|charity shops?)\b/,
  weather: /\b(spring|summer|autumn|winter)\b/,
  home: /\b(flat|house|city|countryside|village)\b/,
};

// Private questions get a polite no, the same for both examiners.
// Asked whether it is a person or AI: always the honest answer, never "not sure" (Jaemi 26 Dec 19:38: AI is never hidden
// and the examiner is never implied to be a real person).
export const AI_Q = /\b(are you (a |an |some kind of |a kind of |a sort of |just )?(an? )?(real|human|person|people|robot|bot|ai|a\.i\.|computer|machine|recording|program)(?!\s+(who|that|which))|is (this|your voice|it) (an? )?(ai|a\.i\.|robot|bot|real person|real|recording|computer|machine)|am i (talking|speaking) to (a |an )?(real|human|person|robot|bot|ai|computer|machine)|chatgpt|chat gpt|artificial intelligence|real examiner|real teacher|human examiner|is it a (machine|computer|robot|recording|program)|or (is it )?(a |an )?(machine|robot|computer|ai|bot|recording)|(a|an) (ai|robot|machine|bot) or)\b/;
export const AI_LINE = "I'm a practice examiner played by AI, not a real person. Let's carry on.";
export const NAME_Q = /\b(what'?s|what is) your name\b|\bwho are you\b/;
export const PERSONAL = /\b(how old|your age|married|husband|wife|boyfriend|girlfriend|partner|children|kids|son|daughter|salary|earn|how much (money )?do you earn|your address|where exactly do you live|religion|religious|vote|politics|phone number)\b/;

// The kind of question: often, long, many (how many / how much), when, where, who, why, yes/no ("yn") or open ("a").
export function questionKind(q) {
  const s = norm(q);
  if (/\bhow many times (a|an|per|each|every) (day|week|month|year)\b/.test(s)) return "often";
  if (/\bhow (often|regularly)\b/.test(s)) return "often";
  if (/\bhow (many|much)\b/.test(s)) return "many";
  if (/\bhow long\b|\bsince when\b/.test(s)) return "long";
  if (/\bwhy\b|\bwhat (do|did) you like about\b|\bwhat makes you\b/.test(s)) return "why";
  if (/\bwho\b/.test(s)) return "who";
  if (/\bwhere\b/.test(s)) return "where";
  if (/\bwhat (do|did|would) you do when\b/.test(s)) return "a";
  if (/\bwhat time\b|\bwhat days?\b|^(and )?when\b/.test(s)) return "when";
  if (/\bprefer\b.*\bor\b|\bwhich\b/.test(s)) return "a";
  if (/^(and )?(do|does|did|are|is|have|has|can|could|would|will|were|was) you\b|^(and )?(don't|didn't|haven't|aren't) you\b/.test(s)) return / or /.test(s) ? "a" : "yn";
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

// Words that name a topic only weakly (a verb or a time word). When a question names two topics, the weak one gives way;
// when two strong ones are left, the examiner is not sure which is meant and no persona answer is given.
const WEAK = /^(watch|watching|live|living|lived|from|work|working|visit|visited|evening|evenings|weekend|weekends|speak|online|sun|school|buy|buying|eat|meal|meals|show|shows|go to|been to|went to|class|classes|lesson|lessons|car|drive|driving|tired|relax|relaxing|book|books|journey|country|countries|city break|trip|trips)$/;
const TO_WORK = /\b(travel|travelling|travelled|get|getting|go|going|went|come|coming|commute|commuting|journey|drive|driving|drove|cycle|cycling|cycled|walk|walking|walked|ride|riding|rode|ridden)\b[^?.!]*\bto (work|the office|college|school)\b|\bcommut(e|es|ing)\b|\bjourney to (work|the office)\b|\b(take|taking|catch|catching|been taking|been using|use|using) the (bus|train|tube)\b/;
export function questionTopics(q) {
  const s = norm(q);
  if (TO_WORK.test(s)) return ["commute"];
  const hits = [];
  for (const k of ORDER) {
    const re = new RegExp(T.m[k].re.source, "g"), m = s.match(re);
    if (m) hits.push({ k, strong: m.some((w) => !WEAK.test(w)) });
  }
  let ks = hits.filter((h) => h.strong).map((h) => h.k);
  if (!ks.length) ks = hits.map((h) => h.k);
  if (!ks.length) for (const k of ORDER) if ((T.m[k].own && T.m[k].own.test(s)) || (T.f[k].own && T.f[k].own.test(s))) ks.push(k);
  // Pairs where one topic contains the other: eating out beats cooking, a festival beats free time, etc.
  const beats = { eatout: ["cook", "free"], festival: ["free", "holiday"], pet: ["home", "free"], commute: ["job"], music: ["learn", "film", "free"], sport: ["film", "free"], cook: ["free", "home"], read: ["free"], learn: ["free"], holiday: ["free"], shop: ["free", "tech"], colour: ["free"], friend: ["free"], drink: ["cook"] };
  ks = ks.filter((k) => !ks.some((o) => o !== k && (beats[o] || []).includes(k)));
  return [...new Set(ks)];
}
// The topic of a question, or "" when none fits or it is not clear which one is meant.
export function questionTopic(q) { const ks = questionTopics(q); return ks.length === 1 ? ks[0] : ""; }

// Time frame and polarity of the question.
const PAST = /\b(did you|were you|was it|was there|last (night|week|weekend|month|year|summer|winter|spring|autumn|christmas|birthday|time|holiday|sunday|saturday)|yesterday|ago|this morning|when you were (young|a child|little))\b/;
const FUTURE = /\b(will you|are you going to|going to|next (week|weekend|month|year|summer|winter|christmas|holiday)|tomorrow|tonight|plans?|planning)\b/;
const PERFECT = /\bhave you (ever |always |just |recently )?(been|done|seen|tried|visited|watched|played|read|eaten|cooked|gone|met|heard|learned|learnt|studied|travelled|traveled|lived|used|worked|cycled|ridden|made|taken|had)\b/;
const NEG = /\b(hate|dislike|can't stand|don't like|do not like|don't enjoy)\b/;
const HAVE = /\bhave you got (a|an|any)\b|\bdo you have (a|an|any)\b|\bhave you got\b/;
const FREQ = (s) => /\b(every day|everyday|each day|daily|every morning|every evening|every night)\b/.test(s) ? "day" : /\b(every week|every weekend|each week|once a week|weekly)\b/.test(s) ? "week" : /\b(often|a lot|much|regularly|very often)\b/.test(s) ? "often" : "";
const RANK = { daily: 4, workdays: 3.5, weekly: 3, monthly: 2, yearly: 1 };
const NOT_SURE = "Hmm, I'm not sure, to be honest. I haven't really thought about it.";
export { NOT_SURE };

// The examiner's answer when it is SURE to fit the question, else null (Jamie 26 Dec 22:51: never an answer about a
// different action, time frame, amount or polarity; when unsure, the model's own fitting answer or an honest "not sure").
// q = the learner's question; prev = the examiner's own last question (for "And you?" and "it/that").
export function personaSure(q, ex, prev) {
  const P = T[ex === "f" ? "f" : "m"];
  let s = askedPart(q);
  if (AI_Q.test(s)) return AI_LINE;
  if (NAME_Q.test(s)) return ex === "f" ? "My name's Helen." : "My name's Michael.";
  if (PERSONAL.test(s)) return "I'd rather not say, if that's all right.";
  if (/^(and you|what about you|how about you|you\??$|and yourself|what about yourself)\b/.test(s.replace(/[?.!]/g, "").trim()) && prev) s = norm(prev);
  if (/\bhow are you\b/.test(s)) return "I'm very well, thank you.";
  let ks = questionTopics(s);
  if (!ks.length && prev && /\b(it|that|there|this|them)\b/.test(s)) ks = questionTopics(prev);
  if (ks.length !== 1) return null;
  const topic = ks[0], f = P[topic], kind = /\band why\b/.test(s) ? "a" : questionKind(s), mine = !!(f.own && f.own.test(s));
  if (f.not && f.not.test(s) && !mine) return f.notA;
  // Not about the examiner's own habits: plans, wishes, opinions, things happening right now, or someone else as the subject.
  if (FUTURE.test(s) || /\bwould you\b|\b(do|don't) you think\b|\bis it true\b|\bat the moment\b|\bright now\b|\bcurrently\b|\bthese days\b|\bare you (reading|watching|listening|learning|doing)\b/.test(s)) return null;
  // A named thing of the same kind that isn't the examiner's own (other = in ALT); any other named thing: not sure.
  const alt = ALT[topic], otherAlt = alt && alt.test(s) && !mine;
  if (/ or /.test(s)) { const m = mine && s.match(f.own); if (!m) return null; if (new RegExp("\\b" + m[0] + "\\b").test(f.a.toLowerCase())) return f.a; const w = /s$/.test(m[0]) ? m[0] : "the " + m[0]; return w[0].toUpperCase() + w.slice(1) + ", I think. " + f.a; } // "Do you drive or take the bus?", "dogs or cats?"
  if (kind === "many") return f.many || null;
  if (kind === "long") {
    if (!/\byou\b/.test(s) || otherAlt) return null;
    const occasion = /\bhow long (does|did|will|would) (it|the journey|your journey|the trip|your trip|that|the drive) take\b|\bhow long (is|was) (the|your) (journey|trip|holiday|flight|drive)\b|\bhow long (do|did) you (stay|spend|go for)\b/.test(s);
    const habit = /\bhow long have you\b|\bhow long has\b|\bsince when\b|\bhow long you\b/.test(s);
    if (occasion) return /\b(did|was)\b/.test(s) ? null : f.took || null;
    if (habit) return f.long || null;
    return f.took ? null : f.long || null;
  }
  if (PAST.test(s)) {
    if (topic === "free" && /\b(yesterday|last night|this morning)\b/.test(s)) return null; // the weekend fact isn't about yesterday
    if (kind === "a" && /\bwhat did you (do|cook|make|watch)\b|\bhow did you (spend|celebrate)\b/.test(s) && (!otherAlt || topic === "festival")) return f.past || null;
    return null; // a past question needs a past fact we don't have
  }
  if (kind === "yn") return yesNo(s, f, mine, topic);
  if (topic === "pet" && /\bwhat (pets?|animals?)\b/.test(s)) return f.a;
  if (topic === "commute" && /\bhow do you (usually |normally )?(get|go|travel|come)\b/.test(s)) return f.a;
  if (/\b(have you got|do you have)\b/.test(s)) return null; // "What kind of phone have you got?": no such fact
  if (kind === "a") {
    if (otherAlt) return null;
    const fav = /\b(what|which) (kind|sort|type)s? of\b|\bfavourite\b|\btell me (about|more about)\b/.test(s);
    const likeX = new RegExp("\\b(what|which) (" + T.m[topic].re.source.replace(/^\\b\(|\)\\b$/g, "") + ") (do|did) you (like|prefer|enjoy|usually|normally)\\b").test(s);
    const doX = /\bwhat (do|did) you (like|love|enjoy|prefer|usually|normally) (to )?(cook|make|eat|drink|watch|read|listen to|play)\b/.test(s);
    const freeDo = topic === "free" && /\bwhat (do|did) you (usually |normally )?(like to do|like doing|enjoy doing|do)\b[^?]*\b(free time|spare time|weekends?|evenings?)\b/.test(s);
    if (!(fav || likeX || doX || freeDo)) return null;
    return /\band why\b/.test(s) && f.why ? f.a.replace(/[.!]\s*$/, "") + ", " + f.why[0].toLowerCase() + f.why.slice(1) : f.a;
  }
  // how often / when / where / who / why: only about the examiner's own habit ("... do you ...").
  if (!/\b(do|did|are|have|can|were) you\b|\byou (usually|normally|go|do)\b/.test(s) || otherAlt) return null;
  if (kind === "who") return /\bwho (do|did) you\b[^?]*\b(with|for)\b|\bwho with\b|\bwith whom\b/.test(s) || (/\bwho is your favourite\b/.test(s) && (topic === "music" || topic === "read")) ? f.who || null : null;
  if (kind === "why" && !/\bwhy (do|did|are|have) you\b/.test(s)) return null;
  return f[kind] || null;
}
// Compatibility: always a line (the sure answer, else "not sure").
export function personaAnswer(q, ex, prev) { return personaSure(q, ex, prev) || NOT_SURE; }

// A yes/no question, only when the facts settle it.
function yesNo(s, f, mine, topic) {
  const aux = (s.match(/^(?:and )?(do|does|did|are|is|have|has|can|could|would|will|were|was) you\b/) || [])[1] || "do";
  if (aux === "would" || aux === "will" || aux === "could") return null;
  let other = specific(s, f);
  // A word that just names the topic ("any hobbies", "a foreign language", "any apps") counts as the topic itself.
  if (other && other.split(" ").length <= 3 && T.m[topic].re.test(other) && !(ALT[topic] && ALT[topic].test(other))) other = "";
  if (other && !(ALT[topic] && ALT[topic].test(other) && other.replace(new RegExp(ALT[topic].source, "g"), " ").trim().split(/\s+/).filter(Boolean).length <= 1)) return null; // something specific we have no fact about
  const general = other === "" && (/\b(like|enjoy|love)\b/.test(s) || HAVE.test(s) || PERFECT.test(s));
  const freq = FREQ(s);
  // Asked about something that isn't the examiner's own ("Do you play football?" when the examiner swims): a polite no.
  if (other && !mine) {
    if (aux === "have" || aux === "has") return PERFECT.test(s) ? null : "No, I haven't. " + f.a;
    if (aux === "are" || aux === "is" || aux === "can") return null;
    return "Not really, to be honest. " + f.a.replace(/,? to be honest\.?$/, ".");
  }
  if (NEG.test(s)) return mine || other === "" ? "No, not at all. " + f.a : null;
  if (PERFECT.test(s) && !HAVE.test(s)) return mine || general ? "Yes, I have. " + f.a : null;
  if (freq && f.often && f.fq) {
    const r = RANK[f.fq] || 0, how = /\b(once|twice|times|every|most|days?|week|month|year)\b/i.test(f.often) ? f.often : f.a;
    if (freq === "day") return f.fq === "daily" ? "Yes, more or less. " + how : f.fq === "workdays" ? "On working days, yes. " + how : "No, not every day. " + how;
    if (freq === "week") return r >= 3 ? "Yes, I do. " + how : "No, not every week. " + how;
    return r >= 3 ? "Yes, quite often. " + how : "Not very often. " + how;
  }
  if (mine || general) {
    if (HAVE.test(s)) return "Yes, I have. " + f.a;
    if (aux === "do" || aux === "does") return /\b(like|enjoy|love)\b/.test(s) || !mine ? (/^yes/i.test(f.yes) ? f.yes : "Yes, I do. " + f.a) : "Yes, I do. " + (f.often || f.a);
  }
  return null;
}
// A named thing in the question that isn't the examiner's own (e.g. "Do you like football?" when the examiner swims).
function specific(s, f) {
  const words = s.replace(/^(and )?(do|does|did|are|is|have|has|can|could|would|will|were|was) you (ever |often |usually |still )?(?:(like|enjoy|love|hate|dislike|play|watch|listen to|go to|got|go|been to|visit|eat|drink|cook|have|use|take|read|speak|keep|work)\b)?\s*(to |a |an |any |some |the )?/, "").replace(/\b(every day|everyday|every week|every weekend|often|a lot|regularly|at the weekend|at weekends|in the evening|in your free time|very much|much)\b/g, "").replace(/[?.!]/g, "").replace(/\s+/g, " ").trim();
  if (!words || /^(your|living|working|it|that|this|them)\b/.test(words) || /^(cooking|music|films?|movies|sports?|reading|books|travelling|traveling|shopping|festivals|holidays|tea or coffee|animals|pets?|food|tv|television|exercise|your job|work|got (a|any) pets?)$/.test(words)) return "";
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
