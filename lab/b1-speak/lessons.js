/* B1 speaking course data (Trinity GESE Grade 5).
   Exam facts: Trinity GESE Grade 5 SELT page and exam information, checked 20 Dec 2026.
   Questions and answers are original practice material.
   {x} in an answer = the learner may say their own words there.
   who: 'f' = female examiner voice, 'm' = male examiner voice. */
/* Lessons 3-12 are paid: only titles here; content comes from JaemiPay.content("b1","lessons.json") after enrolment. */
window.INTRO = [
 {
  "t": "呢個係咩試",
  "b": "<b>Trinity GESE Grade 5</b> 係英國簽證用嘅 <b>B1 英文聽講</b>考試。冇筆試，冇讀寫，全程同一位考官用英文傾計，大約 <b>10 分鐘</b>。"
 },
 {
  "t": "B1 同 B2 分別",
  "b": "<b>B1</b>：講日常生活、經歷、計劃，例如你份工、你屋企、你做過咩、打算做咩。<br><b>B2</b>：高一級，要講意見、比較好壞、提建議，同埋主動帶住對話走。"
 },
 {
  "t": "B1 同 B2 點考",
  "b": "<table class=\"t\"><tr><th></th><th>B1 · Grade 5</th><th>B2 · Grade 7</th></tr><tr><td>時間</td><td>約 10 分鐘</td><td>約 15 分鐘</td></tr><tr><td>Part 1</td><td>Topic ≤5 分鐘</td><td>Topic ≤5 分鐘</td></tr><tr><td>Part 2</td><td>Conversation ≤5 分鐘</td><td>Interactive ≤4 分鐘</td></tr><tr><td>Part 3</td><td>—</td><td>Conversation ≤5 分鐘</td></tr></table>"
 },
 {
  "t": "你要考 B1 定 B2？",
  "b": "<b>而家</b>：好多簽證同定居（ILR）申請要 B1 聽講。<br><b>2027 年 3 月 26 日起</b>：大部分定居申請（例如工作簽證、伴侶、10 年居留）要 B2；有啲路線例外，例如 BN(O) 暫時仍然係 B1。<br>每條簽證路線要求唔同，報名前一定要喺 GOV.UK 睇清楚你嗰條路線嘅最新要求。"
 },
 {
  "t": "考試日流程",
  "b": "1. 網上報名（£160）<br>2. 準備好 <b>Topic Form</b>（寫 5 個短點），考試要帶<br>3. 經視像同真人考官一對一傾 10 分鐘<br>4. 翌日早上 9 點前收初步結果，4–7 日後收證書。用嚟申請簽證，成績要喺兩年之內。"
 },
 {
  "t": "Part 1 · Topic",
  "b": "你自己揀一個熟悉嘅題目（例如你份工、興趣），喺 Topic Form 寫 5 個短點。考官會就<b>最少 4 點</b>問你，次序唔一定。<b>唔好背稿</b>，考官會打斷你問新嘢。"
 },
 {
  "t": "Part 2 · Conversation",
  "b": "考官喺 6 個題目揀 2 個同你傾，事前唔會話你知：<br><b>Festivals</b> 節日 · <b>Means of transport</b> 交通 · <b>Special occasions</b> 特別日子 · <b>Entertainment</b> 娛樂 · <b>Music</b> 音樂 · <b>Recent personal experiences</b> 最近經歷"
 },
 {
  "t": "一定要做嘅兩件事",
  "b": "1. <b>每個部分都要問考官最少一條問題</b>，唔問會失分。<br>2. <b>聽唔明可以叫考官講多次</b>：Sorry, could you say that again, please? 唔會扣分。"
 },
 {
  "t": "考官睇咩",
  "b": "唔係逐個字扣分，亦唔使英國口音。考官睇你：有冇答到問題、傾唔傾得落去、講唔講得清楚，同埋有冇用到 Grade 5 要嘅文法：<b>過去式、I've done（present perfect）、將來式、because、I prefer / I'd rather、數量詞</b>。"
 },
 {
  "t": "點樣用呢個課程",
  "b": "每課都係 <b>考官問 → 你答</b>：<br>① 考官會問乜、點答（你開口答）<br>② 你問考官<br>③ 考官問，你自己答（即刻評分 + 一個改善位）<br><b>一定要開口講</b>，淨係聽唔練係學唔識㗎！"
 }
];

window.LESSONS = [
 {
  "id": "l1",
  "grp": "基本功",
  "t": "How long have you…?",
  "zh": "講你…咗幾耐",
  "g": "present perfect + for / since",
  "focus": {
   "re": "have (lived|been|worked|had|studied|known|done|learned|learnt|tried|made|met|seen|eaten|visited)|have (never|ever|just|also|already)",
   "good": "用咗 I've + 動詞（present perfect）",
   "fix": "用 <b>I've + 動詞</b> 答，例如 <b>I've lived… / I've worked…</b>，唔好講 I live here three years。"
  },
  "qa": [
   {
    "who": "f",
    "q": "How long have you lived in the UK?",
    "tip": "How long have you…? 即係問「你…咗幾耐」。答案要用返 <b>I've + 動詞 + for / since</b>。",
    "ans": "I've lived in the UK for {three} years.",
    "zh": "for + 一段時間"
   },
   {
    "who": "m",
    "q": "And how long have you lived in your town?",
    "tip": "試用 <b>since + 開始嘅時間</b>。",
    "ans": "I've lived in {Leeds} since {2022}.",
    "zh": "since + 年份 / last year"
   },
   {
    "who": "f",
    "q": "How long have you had your job?",
    "tip": "冇返工可以講讀書或者照顧屋企：I've looked after my family for…",
    "ans": "I've worked as a {cleaner} for {two} years.",
    "zh": "I've worked as a … for …"
   },
   {
    "who": "m",
    "q": "Have you ever been to London?",
    "tip": "Have you ever…? =「你有冇試過…」。先答 <b>Yes, I have / No, I haven't</b>，再加一句。",
    "ans": "Yes, I have. I went there {last summer} with my family.",
    "zh": "有確實時間就轉用過去式 went"
   }
  ],
  "ask": [
   {
    "zh": "問考官佢喺呢度住咗幾耐。",
    "ans": "How long have you lived here?",
    "who": "f",
    "reply": "I've lived here for about ten years. I really like it."
   },
   {
    "zh": "問考官有冇去過蘇格蘭。",
    "ans": "Have you ever been to Scotland?",
    "who": "m",
    "reply": "Yes, I have. I went to Edinburgh last year. It was beautiful."
   }
  ],
  "own": [
   {
    "who": "f",
    "q": "How long have you lived in the UK, and why did you come here?",
    "zh": "你喺英國住咗幾耐？點解嚟？",
    "model": "I've lived in the UK for five years. I came here because I wanted a better future for my children."
   },
   {
    "who": "m",
    "q": "What have you learned since you moved here?",
    "zh": "你搬嚟之後學識咗啲咩？",
    "model": "I've learned to drive on the left. I've also made some good friends at church."
   },
   {
    "who": "f",
    "q": "Have you ever tried any British food?",
    "zh": "你有冇試過英國嘢食？",
    "model": "Yes, I have. I've tried fish and chips many times. I like it because it's simple and hot."
   }
  ]
 },
 {
  "id": "l2",
  "grp": "基本功",
  "t": "What did you do…?",
  "zh": "講過去發生嘅事",
  "g": "past simple",
  "focus": {
   "re": "\\b(went|was|were|had|did|saw|made|got|came|took|bought|ate|met|left|gave|found|told|felt|spent|\\w+ed)\\b",
   "good": "用咗過去式（went / visited…）",
   "fix": "講過去要用過去式：<b>go → went, have → had, visit → visited</b>。"
  },
  "qa": [
   {
    "who": "f",
    "q": "What did you do last weekend?",
    "tip": "What did you…? 問過去。答案一定要用<b>過去式</b>，唔好再講 did。",
    "ans": "Last weekend I {visited my friend} in {Leeds}.",
    "zh": "visit → visited"
   },
   {
    "who": "m",
    "q": "Where did you go on your last holiday?",
    "tip": "go 嘅過去式係 <b>went</b>。",
    "ans": "I went to {Spain} last {summer}. We stayed there for a week.",
    "zh": "go → went, stay → stayed"
   },
   {
    "who": "f",
    "q": "When did you come to the UK?",
    "tip": "come 嘅過去式係 <b>came</b>。",
    "ans": "I came to the UK in {2021}.",
    "zh": "come → came"
   },
   {
    "who": "m",
    "q": "What were you doing at this time yesterday?",
    "tip": "What were you doing…? 問你<b>嗰陣做緊咩</b>。用 <b>I was + 動詞-ing</b>。一時諗唔到，用過去式答都得：I worked all day.",
    "ans": "At this time yesterday I was {working} at {the hospital}.",
    "zh": "I was + -ing（嗰陣做緊）"
   },
   {
    "who": "m",
    "q": "What did you have for dinner yesterday?",
    "tip": "have 嘅過去式係 <b>had</b>。",
    "ans": "I had {rice and chicken}. My {wife} cooked it.",
    "zh": "have → had, cook → cooked"
   }
  ],
  "ask": [
   {
    "zh": "問考官上個週末做咗咩。",
    "ans": "What did you do last weekend?",
    "who": "f",
    "reply": "I went for a long walk by the sea. It was cold but lovely."
   },
   {
    "zh": "問考官上次去咗邊度旅行。",
    "ans": "Where did you go on your last holiday?",
    "who": "m",
    "reply": "I went to Portugal in October. The food was wonderful."
   }
  ],
  "own": [
   {
    "who": "f",
    "q": "Tell me about a good day you had recently.",
    "zh": "講吓最近過得開心嘅一日。",
    "model": "Last Sunday was a good day. We went to the park and had a picnic because the weather was sunny."
   },
   {
    "who": "m",
    "q": "What did you do on your last birthday?",
    "zh": "你上次生日做咗咩？",
    "model": "On my last birthday I went out for dinner with my family. My son gave me a lovely card."
   },
   {
    "who": "f",
    "q": "Tell me about your first week in the UK.",
    "zh": "講吓你嚟英國第一個星期。",
    "model": "My first week was difficult because it rained every day. But I found a nice flat and I met my neighbours."
   }
  ]
 },
 {
  "id": "l3",
  "grp": "基本功",
  "t": "What are you going to do?",
  "zh": "講將來同估計",
  "g": "going to / will",
  "locked": true,
  "n": 9
 },
 {
  "id": "l4",
  "grp": "基本功",
  "t": "Why? Which do you prefer?",
  "zh": "講原因同喜好",
  "g": "because · I prefer · I'd rather",
  "locked": true,
  "n": 10
 },
 {
  "id": "l5",
  "grp": "基本功",
  "t": "How much? How many?",
  "zh": "講數量",
  "g": "many · much · a lot of · a few",
  "locked": true,
  "n": 9
 },
 {
  "id": "l6",
  "grp": "基本功",
  "t": "Sorry, could you say that again?",
  "zh": "聽唔明點救 + 問考官",
  "g": "澄清 · 確認 · 爭取時間",
  "locked": true,
  "n": 9
 },
 {
  "id": "c1",
  "grp": "Conversation 題目",
  "t": "Festivals",
  "zh": "節日",
  "g": "六大題目之一",
  "locked": true,
  "n": 9
 },
 {
  "id": "c2",
  "grp": "Conversation 題目",
  "t": "Means of transport",
  "zh": "交通",
  "g": "六大題目之一",
  "locked": true,
  "n": 9
 },
 {
  "id": "c3",
  "grp": "Conversation 題目",
  "t": "Special occasions",
  "zh": "特別日子",
  "g": "六大題目之一",
  "locked": true,
  "n": 9
 },
 {
  "id": "c4",
  "grp": "Conversation 題目",
  "t": "Entertainment",
  "zh": "娛樂",
  "g": "六大題目之一",
  "locked": true,
  "n": 9
 },
 {
  "id": "c5",
  "grp": "Conversation 題目",
  "t": "Music",
  "zh": "音樂",
  "g": "六大題目之一",
  "locked": true,
  "n": 9
 },
 {
  "id": "c6",
  "grp": "Conversation 題目",
  "t": "Recent personal experiences",
  "zh": "最近經歷",
  "g": "六大題目之一",
  "locked": true,
  "n": 9
 }
];

window.TOPIC_SAMPLE = {
 "topic": "My job as a care worker",
 "pts": [
  "How I started",
  "A normal day",
  "The hardest part",
  "What I have learned",
  "My plans for next year"
 ]
};
