/* B1 speaking course data (Trinity GESE Grade 5).
   Exam facts: Trinity GESE Grade 5 SELT page and exam information, checked 20 Dec 2026.
   Questions and answers are original practice material.
   {x} in an answer = the learner may say their own words there.
   who: 'f' = female examiner voice, 'm' = male examiner voice. */
window.INTRO = [
  {t: '呢個係咩試', b: '<b>Trinity GESE Grade 5</b> 係英國簽證用嘅 <b>B1 英文聽講</b>考試。冇筆試，冇讀寫，全程同一位考官用英文傾計，大約 <b>10 分鐘</b>。'},
  {t: 'B1 同 B2 分別', b: '<b>B1</b>：講日常生活、經歷、計劃，例如你份工、你屋企、你做過咩、打算做咩。<br><b>B2</b>：高一級，要講意見、比較好壞、提建議，同埋主動帶住對話走。'},
  {t: 'B1 同 B2 點考', b: '<table class="t"><tr><th></th><th>B1 · Grade 5</th><th>B2 · Grade 7</th></tr><tr><td>時間</td><td>約 10 分鐘</td><td>約 15 分鐘</td></tr><tr><td>Part 1</td><td>Topic ≤5 分鐘</td><td>Topic ≤5 分鐘</td></tr><tr><td>Part 2</td><td>Conversation ≤5 分鐘</td><td>Interactive ≤4 分鐘</td></tr><tr><td>Part 3</td><td>—</td><td>Conversation ≤5 分鐘</td></tr></table>'},
  {t: '你要考 B1 定 B2？', b: '<b>而家</b>：好多簽證同定居（ILR）申請要 B1 聽講。<br><b>2027 年 3 月 26 日起</b>：大部分定居申請（例如工作簽證、伴侶、10 年居留）要 B2；有啲路線例外，例如 BN(O) 暫時仍然係 B1。<br>每條簽證路線要求唔同，報名前一定要喺 GOV.UK 睇清楚你嗰條路線嘅最新要求。'},
  {t: '考試日流程', b: '1. 網上報名（£160）<br>2. 準備好 <b>Topic Form</b>（寫 5 個短點），考試要帶<br>3. 經視像同真人考官一對一傾 10 分鐘<br>4. 翌日早上 9 點前收初步結果，4–7 日後收證書。用嚟申請簽證，成績要喺兩年之內。'},
  {t: 'Part 1 · Topic', b: '你自己揀一個熟悉嘅題目（例如你份工、興趣），喺 Topic Form 寫 5 個短點。考官會就<b>最少 4 點</b>問你，次序唔一定。<b>唔好背稿</b>，考官會打斷你問新嘢。'},
  {t: 'Part 2 · Conversation', b: '考官喺 6 個題目揀 2 個同你傾，事前唔會話你知：<br><b>Festivals</b> 節日 · <b>Means of transport</b> 交通 · <b>Special occasions</b> 特別日子 · <b>Entertainment</b> 娛樂 · <b>Music</b> 音樂 · <b>Recent personal experiences</b> 最近經歷'},
  {t: '一定要做嘅兩件事', b: '1. <b>每個部分都要問考官最少一條問題</b>，唔問會失分。<br>2. <b>聽唔明可以叫考官講多次</b>：Sorry, could you say that again, please? 唔會扣分。'},
  {t: '考官睇咩', b: '唔係逐個字扣分，亦唔使英國口音。考官睇你：有冇答到問題、傾唔傾得落去、講唔講得清楚，同埋有冇用到 Grade 5 要嘅文法：<b>過去式、I\'ve done（present perfect）、將來式、because、I prefer / I\'d rather、數量詞</b>。'},
  {t: '點樣用呢個課程', b: '每課都係 <b>考官問 → 你答</b>：<br>① 考官會問乜、點答（你開口答）<br>② 你問考官<br>③ 考官問，你自己答（即刻評分 + 一個改善位）<br><b>一定要開口講</b>，淨係聽唔練係學唔識㗎！'}
];

window.LESSONS = [
 {id:'l1', grp:'基本功', t:'How long have you…?', zh:'講你…咗幾耐', g:'present perfect + for / since',
  focus:{re:'have (lived|been|worked|had|studied|known|done|learned|learnt|tried|made|met|seen|eaten|visited)|have (never|ever|just|also|already)', good:"用咗 I've + 動詞（present perfect）", fix:"用 <b>I've + 動詞</b> 答，例如 <b>I've lived… / I've worked…</b>，唔好講 I live here three years。"},
  qa:[
   {who:'f',q:"How long have you lived in the UK?",tip:"How long have you…? 即係問「你…咗幾耐」。答案要用返 <b>I've + 動詞 + for / since</b>。",ans:"I've lived in the UK for {three} years.",zh:"for + 一段時間"},
   {who:'m',q:"And how long have you lived in your town?",tip:"試用 <b>since + 開始嘅時間</b>。",ans:"I've lived in {Leeds} since {2022}.",zh:"since + 年份 / last year"},
   {who:'f',q:"How long have you had your job?",tip:"冇返工可以講讀書或者照顧屋企：I've looked after my family for…",ans:"I've worked as a {cleaner} for {two} years.",zh:"I've worked as a … for …"},
   {who:'m',q:"Have you ever been to London?",tip:"Have you ever…? =「你有冇試過…」。先答 <b>Yes, I have / No, I haven't</b>，再加一句。",ans:"Yes, I have. I went there {last summer} with my family.",zh:"有確實時間就轉用過去式 went"}],
  ask:[
   {zh:"問考官佢喺呢度住咗幾耐。",ans:"How long have you lived here?",who:'f',reply:"I've lived here for about ten years. I really like it."},
   {zh:"問考官有冇去過蘇格蘭。",ans:"Have you ever been to Scotland?",who:'m',reply:"Yes, I have. I went to Edinburgh last year. It was beautiful."}],
  own:[
   {who:'f',q:"How long have you lived in the UK, and why did you come here?",zh:"你喺英國住咗幾耐？點解嚟？",model:"I've lived in the UK for five years. I came here because I wanted a better future for my children."},
   {who:'m',q:"What have you learned since you moved here?",zh:"你搬嚟之後學識咗啲咩？",model:"I've learned to drive on the left. I've also made some good friends at church."},
   {who:'f',q:"Have you ever tried any British food?",zh:"你有冇試過英國嘢食？",model:"Yes, I have. I've tried fish and chips many times. I like it because it's simple and hot."}]},

 {id:'l2', grp:'基本功', t:'What did you do…?', zh:'講過去發生嘅事', g:'past simple',
  focus:{re:'\\b(went|was|were|had|did|saw|made|got|came|took|bought|ate|met|left|gave|found|told|felt|spent|\\w+ed)\\b', good:'用咗過去式（went / visited…）', fix:'講過去要用過去式：<b>go → went, have → had, visit → visited</b>。'},
  qa:[
   {who:'f',q:"What did you do last weekend?",tip:"What did you…? 問過去。答案一定要用<b>過去式</b>，唔好再講 did。",ans:"Last weekend I {visited my friend} in {Leeds}.",zh:"visit → visited"},
   {who:'m',q:"Where did you go on your last holiday?",tip:"go 嘅過去式係 <b>went</b>。",ans:"I went to {Spain} last {summer}. We stayed there for a week.",zh:"go → went, stay → stayed"},
   {who:'f',q:"When did you come to the UK?",tip:"come 嘅過去式係 <b>came</b>。",ans:"I came to the UK in {2021}.",zh:"come → came"},
   {who:'m',q:"What did you have for dinner yesterday?",tip:"have 嘅過去式係 <b>had</b>。",ans:"I had {rice and chicken}. My {wife} cooked it.",zh:"have → had, cook → cooked"}],
  ask:[
   {zh:"問考官上個週末做咗咩。",ans:"What did you do last weekend?",who:'f',reply:"I went for a long walk by the sea. It was cold but lovely."},
   {zh:"問考官上次去咗邊度旅行。",ans:"Where did you go on your last holiday?",who:'m',reply:"I went to Portugal in October. The food was wonderful."}],
  own:[
   {who:'f',q:"Tell me about a good day you had recently.",zh:"講吓最近過得開心嘅一日。",model:"Last Sunday was a good day. We went to the park and had a picnic because the weather was sunny."},
   {who:'m',q:"What did you do on your last birthday?",zh:"你上次生日做咗咩？",model:"On my last birthday I went out for dinner with my family. My son gave me a lovely card."},
   {who:'f',q:"Tell me about your first week in the UK.",zh:"講吓你嚟英國第一個星期。",model:"My first week was difficult because it rained every day. But I found a nice flat and I met my neighbours."}]},

 {id:'l3', grp:'基本功', t:'What are you going to do?', zh:'講將來同估計', g:'going to / will',
  focus:{re:'going to|\\bwill\\b', good:'用咗將來式（going to / will）', fix:'計劃用 <b>I\'m going to…</b>，估計用 <b>I think I\'ll…</b>。'},
  qa:[
   {who:'f',q:"What are you going to do this weekend?",tip:"問你嘅計劃 → 用 <b>I'm going to + 動詞</b>。",ans:"I'm going to {visit my sister} this weekend.",zh:"已經諗好嘅計劃 → going to"},
   {who:'m',q:"What will you do after the exam?",tip:"未肯定、估計 → 用 <b>I think I'll…</b>。",ans:"I think I'll {celebrate with my family}.",zh:"I think I'll = I think I will"},
   {who:'f',q:"Where are you going to go on holiday next year?",tip:"going to go 係啱嘅，唔好怕重複。",ans:"I'm going to go to {Scotland} next {summer}.",zh:"next summer / next year"},
   {who:'m',q:"Do you think it will rain tomorrow?",tip:"估天氣 → <b>I think it will…</b>，加個原因。",ans:"I think it will {rain}, because it's very cloudy today.",zh:"預測 + because"}],
  ask:[
   {zh:"問考官今個週末有咩計劃。",ans:"What are you going to do this weekend?",who:'f',reply:"I'm going to see my parents. We're going to have lunch together."},
   {zh:"問考官佢覺得聽日會唔會落雨。",ans:"Do you think it will rain tomorrow?",who:'m',reply:"Probably! It's England, so I think it will."}],
  own:[
   {who:'f',q:"What are your plans for next year?",zh:"你明年有咩計劃？",model:"Next year I'm going to look for a better job. I think I'll also start driving lessons."},
   {who:'m',q:"What will you do when you pass this exam?",zh:"考過呢個試之後你會做咩？",model:"I'm going to apply for my settlement. Then I think I'll have a small party with my friends."},
   {who:'f',q:"How do you think your town will change in the future?",zh:"你覺得你住嘅地方將來會點變？",model:"I think there will be more houses, because a lot of people are moving here. It will be busier."}]},

 {id:'l4', grp:'基本功', t:'Why? Which do you prefer?', zh:'講原因同喜好', g:"because · I prefer · I'd rather",
  focus:{re:"because|prefer|would rather|i'd rather", good:'用咗 because / prefer / rather', fix:"講原因用 <b>because…</b>；講喜好用 <b>I prefer… / I'd rather…</b>。"},
  qa:[
   {who:'f',q:"Why do you like living here?",tip:"Why…? 一定要用 <b>because</b> 答。",ans:"I like it because {the people are friendly}.",zh:"because + 原因"},
   {who:'m',q:"Do you prefer tea or coffee?",tip:"兩樣揀一樣：<b>I prefer…</b>，再講原因。",ans:"I prefer {tea} because {it's relaxing}.",zh:"I prefer A"},
   {who:'f',q:"Would you rather live in a city or the countryside?",tip:"Would you rather…? 就用 <b>I'd rather…</b> 答。",ans:"I'd rather live in {the countryside} because {it's quieter}.",zh:"I'd rather = I would rather"},
   {who:'m',q:"Why are you learning English?",tip:"可以直接用 <b>Because I want to…</b> 開始。",ans:"Because I want to {get a better job}.",zh:"Because I want to + 動詞"}],
  ask:[
   {zh:"問考官佢鍾意夏天定冬天多啲。",ans:"Do you prefer summer or winter?",who:'f',reply:"I prefer summer because I love long evenings."},
   {zh:"問考官點解佢鍾意佢份工。",ans:"Why do you like your job?",who:'m',reply:"Because I meet lots of interesting people every day."}],
  own:[
   {who:'f',q:"Do you prefer cooking at home or eating out? Why?",zh:"你鍾意喺屋企煮定出去食？點解？",model:"I prefer cooking at home because it's cheaper and healthier. But I eat out on special days."},
   {who:'m',q:"Would you rather travel by train or by car? Why?",zh:"你寧願坐火車定揸車？點解？",model:"I'd rather travel by train because I can read or sleep. Driving makes me tired."},
   {who:'f',q:"Why did you choose to live in your town?",zh:"點解你揀住喺你而家嗰個地方？",model:"I chose it because my friends live there. Also the schools are good for my children."}]},

 {id:'l5', grp:'基本功', t:'How much? How many?', zh:'講數量', g:'many · much · a lot of · a few',
  focus:{re:'a lot of|lots of|\\bmany\\b|\\bmuch\\b|a few|a little|not much|not many|too much|some', good:'用咗數量詞（a lot of / not much…）', fix:'用數量詞：可以數嘅用 <b>many / a few</b>，唔可以數嘅用 <b>much / a little</b>，兩樣都得用 <b>a lot of</b>。'},
  qa:[
   {who:'f',q:"How many people live in your home?",tip:"How many…? 問數目，答 <b>There are … people</b>。",ans:"There are {four} people in my home.",zh:"There are + 數目"},
   {who:'m',q:"Do you watch much TV?",tip:"答 <b>Not much</b> 或 <b>Yes, a lot</b>，再講多少。",ans:"Not much. I watch {about an hour} a day.",zh:"not much = 唔多"},
   {who:'f',q:"Do you have many friends here?",tip:"<b>a lot of</b> 最易用，乜都配得。",ans:"Yes, I have a lot of friends here. I've met them {at work}.",zh:"a lot of friends"},
   {who:'m',q:"How much time do you spend on your phone?",tip:"How much time…? 答時間長度。",ans:"Too much! I spend about {three} hours a day on it.",zh:"too much = 太多"}],
  ask:[
   {zh:"問考官佢有冇好多空閒時間。",ans:"Do you have much free time?",who:'f',reply:"Not much, unfortunately. I work a lot."},
   {zh:"問考官佢屋企有幾多人。",ans:"How many people live in your home?",who:'m',reply:"Just two, me and my wife."}],
  own:[
   {who:'f',q:"How much free time do you have, and what do you do with it?",zh:"你有幾多空閒時間？用嚟做咩？",model:"I don't have much free time because I work long hours. When I'm free, I watch a few films."},
   {who:'m',q:"Do you have many friends in the UK? How did you meet them?",zh:"你喺英國有冇好多朋友？點識㗎？",model:"I have a lot of friends here. I met most of them at my children's school."},
   {who:'f',q:"How much exercise do you do?",zh:"你做幾多運動？",model:"Not much, to be honest. I walk a little every day, but I'm going to join a gym."}]},

 {id:'l6', grp:'基本功', t:'Sorry, could you say that again?', zh:'聽唔明點救 + 問考官', g:'澄清 · 確認 · 爭取時間',
  focus:{re:"sorry|could you|do you mean|what does|let me think|because|i think", good:'識得救場或者有講意見', fix:'聽唔明就講 <b>Sorry, could you say that again, please?</b> 或 <b>What does … mean?</b>，唔好靜晒。'},
  qa:[
   {who:'f',q:"How do you usually commute?",tip:"唔識 <b>commute</b>（返工途中）？直接問個字點解，唔會扣分。",ans:"Sorry, what does commute mean?",zh:"問一個字嘅意思"},
   {who:'m',q:"Doyouhaveanyhobbiesyouparticularlyenjoy?",tip:"考官講得太快？請佢再講一次。",ans:"Sorry, could you say that again, please?",zh:"請考官再講一次"},
   {who:'f',q:"Have you been to any festivals?",tip:"唔肯定佢問邊種？用 <b>Do you mean…?</b> 確認。",ans:"Do you mean {music} festivals?",zh:"確認意思"},
   {who:'m',q:"What's your view on public transport?",tip:"要諗一諗？講 <b>Let me think for a moment</b>，然後答。",ans:"Let me think for a moment. I think it's {quite good}, but it's {expensive}.",zh:"爭取時間 + 答"}],
  ask:[
   {zh:"問考官佢鍾唔鍾意佢住嘅地方。",ans:"Do you like the place where you live?",who:'f',reply:"Yes, I do. It's small but very friendly."},
   {zh:"問考官佢有冇養寵物。",ans:"Have you got any pets?",who:'m',reply:"I've got a cat called Biscuit. She's very lazy."}],
  own:[
   {who:'f',q:"What do you usually do to unwind at the weekend?",zh:"（unwind = 放鬆）唔識就先問，再答。",model:"Sorry, what does unwind mean? ... Oh, relax. I usually go for a walk because it helps me feel calm."},
   {who:'m',q:"How do you get on with your neighbours?",zh:"（get on with = 相處）唔肯定就用 Do you mean…?",model:"Do you mean, are we friendly? Yes, we get on well. We sometimes have tea together."},
   {who:'f',q:"What's the biggest challenge of living in a new country?",zh:"要諗一諗就講 Let me think…",model:"Let me think for a moment. I think the biggest challenge is the language, because people speak very fast."}]},

 {id:'c1', grp:'Conversation 題目', t:'Festivals', zh:'節日', g:'六大題目之一',
  focus:{re:'\\b(have|went|was|were|will|going to|celebrate|celebrated|because)\\b', good:'有用時態或者原因', fix:'答節日題可以講<b>過去點過</b>（we celebrated…）同<b>原因</b>（because…）。'},
  qa:[
   {who:'f',q:"What's your favourite festival?",tip:"講名 + because。",ans:"My favourite festival is {Chinese New Year} because {the whole family gets together}.",zh:"最鍾意嘅節日 + 原因"},
   {who:'m',q:"How do you celebrate it?",tip:"講習慣用現在式：We usually…",ans:"We usually {have a big dinner} and {give red packets}.",zh:"We usually…"},
   {who:'f',q:"Have you ever celebrated Bonfire Night?",tip:"Have you ever → Yes, I have / No, I haven't。",ans:"Yes, I have. I watched the fireworks {in the park} last year.",zh:"Yes, I have + 過去式"},
   {who:'m',q:"What will you do for the next festival?",tip:"計劃 → I'm going to…",ans:"I'm going to {cook dumplings} with my {children}.",zh:"going to"}],
  ask:[
   {zh:"問考官佢最鍾意邊個節日。",ans:"What's your favourite festival?",who:'f',reply:"Christmas, definitely. I love the lights."},
   {zh:"問考官佢聖誕節會做咩。",ans:"What are you going to do at Christmas?",who:'m',reply:"I'm going to visit my brother in Wales."}],
  own:[
   {who:'f',q:"Tell me about a festival in your home country.",zh:"講吓你家鄉一個節日。",model:"In my country we celebrate the Mid-Autumn Festival. We eat mooncakes and look at the moon because it's very bright."},
   {who:'m',q:"How are festivals in the UK different from festivals in your country?",zh:"英國嘅節日同你家鄉有咩唔同？",model:"In the UK Christmas is the biggest festival. In my country, New Year is bigger because families travel home."},
   {who:'f',q:"What did you do at the last festival you celebrated?",zh:"上一個節日你做咗咩？",model:"At Christmas I cooked a turkey for the first time. It was difficult, but everyone enjoyed it."}]},

 {id:'c2', grp:'Conversation 題目', t:'Means of transport', zh:'交通', g:'六大題目之一',
  focus:{re:'\\b(usually|take|takes|prefer|rather|have|went|will|because)\\b', good:'有講習慣、喜好或者原因', fix:'交通題常考 <b>I usually take…</b>、<b>I prefer… because…</b>。'},
  qa:[
   {who:'f',q:"How do you usually get to work?",tip:"usually + 現在式，再講幾耐。",ans:"I usually {take the bus}. It takes about {twenty} minutes.",zh:"It takes about … minutes"},
   {who:'m',q:"Do you prefer the bus or the train?",tip:"I prefer + because。",ans:"I prefer {the train} because {it's faster}.",zh:"喜好 + 原因"},
   {who:'f',q:"Have you ever driven in the UK?",tip:"冇揸過都可以講計劃。",ans:"{No, I haven't}. I'm going to {learn} next year.",zh:"No, I haven't + 計劃"},
   {who:'m',q:"What do you think of public transport here?",tip:"講意見：I think it's… but…",ans:"I think it's {quite good}, but it's {expensive}.",zh:"意見 + but"}],
  ask:[
   {zh:"問考官佢點樣返工。",ans:"How do you get to work?",who:'f',reply:"I cycle most days. It's only fifteen minutes."},
   {zh:"問考官有冇踩過單車返工。",ans:"Have you ever cycled to work?",who:'m',reply:"Yes, I have, but only in summer."}],
  own:[
   {who:'f',q:"What's the best way to travel around your town? Why?",zh:"喺你住嘅地方點去最好？點解？",model:"The best way is by bus because the buses are frequent. Parking is very expensive in the town centre."},
   {who:'m',q:"Tell me about a long journey you've made.",zh:"講吓一次長途旅程。",model:"I've travelled from London to Edinburgh by train. It took about five hours, but the views were beautiful."},
   {who:'f',q:"How will you travel on your next holiday?",zh:"下次去旅行點樣去？",model:"I'm going to fly to Spain because it's quick. Then I think we'll rent a car."}]},

 {id:'c3', grp:'Conversation 題目', t:'Special occasions', zh:'特別日子', g:'六大題目之一',
  focus:{re:'\\b(went|was|were|had|have|will|going to|celebrated|because)\\b', good:'有用時態或者原因', fix:'特別日子題多數講<b>過去</b>（I went…, it was…）。'},
  qa:[
   {who:'f',q:"What's the most special day of your year?",tip:"講邊日 + because。",ans:"My {birthday}, because {my family always cooks for me}.",zh:"邊日 + 原因"},
   {who:'m',q:"How did you celebrate your last birthday?",tip:"How did you…? → 過去式。",ans:"I {went out for dinner} with my {friends}.",zh:"過去式"},
   {who:'f',q:"Have you ever been to a wedding in the UK?",tip:"Yes, I have + 幾時。",ans:"Yes, I have. I went to my {colleague's} wedding last {year}.",zh:"Yes, I have + went"},
   {who:'m',q:"What are you going to do for your next birthday?",tip:"計劃 → going to。",ans:"I'm going to {have a party at home}.",zh:"going to"}],
  ask:[
   {zh:"問考官佢幾時生日。",ans:"When is your birthday?",who:'f',reply:"It's in March, so it's often still cold."},
   {zh:"問考官上次生日點樣慶祝。",ans:"How did you celebrate your last birthday?",who:'m',reply:"I went to a nice restaurant with my family."}],
  own:[
   {who:'f',q:"Tell me about a special occasion you remember well.",zh:"講吓一個你記得好清楚嘅特別日子。",model:"I remember my daughter's graduation. We were very proud because she worked so hard."},
   {who:'m',q:"How do people in your country celebrate a wedding?",zh:"你家鄉點樣慶祝婚禮？",model:"We usually have a big dinner with many tables. The couple visit every table and say thank you."},
   {who:'f',q:"What special occasion are you looking forward to?",zh:"你期待緊邊個特別日子？",model:"I'm looking forward to my son's birthday next month. We're going to take him to the zoo."}]},

 {id:'c4', grp:'Conversation 題目', t:'Entertainment', zh:'娛樂', g:'六大題目之一',
  focus:{re:"\\b(usually|have|just|seen|went|watched|prefer|going to|because)\\b", good:'有用時態、喜好或者原因', fix:"娛樂題常考 <b>I've just seen…</b>、<b>I prefer… because…</b>。"},
  qa:[
   {who:'f',q:"What do you do in your free time?",tip:"習慣 → I usually…",ans:"I usually {watch films} or {go for a walk}.",zh:"I usually…"},
   {who:'m',q:"Have you seen a good film recently?",tip:"<b>I've just seen…</b> = 啱啱睇完。",ans:"Yes, I've just seen {a comedy}. It was {really funny}.",zh:"I've just seen…"},
   {who:'f',q:"Do you prefer watching films at home or at the cinema?",tip:"I prefer + because。",ans:"I prefer {watching at home} because {it's cheaper}.",zh:"喜好 + 原因"},
   {who:'m',q:"What are you going to watch this weekend?",tip:"going to。",ans:"I'm going to watch {a football match} with my {son}.",zh:"going to"}],
  ask:[
   {zh:"問考官最近有冇睇過好戲。",ans:"Have you seen any good films recently?",who:'f',reply:"Yes, I saw a great thriller last week."},
   {zh:"問考官得閒做咩。",ans:"What do you do in your free time?",who:'m',reply:"I play football and I read a lot."}],
  own:[
   {who:'f',q:"Tell me about a TV programme you enjoy.",zh:"講吓一個你鍾意嘅電視節目。",model:"I enjoy cooking programmes because I learn new recipes. I've tried some of them at home."},
   {who:'m',q:"What did you do the last time you went out for fun?",zh:"上次出去玩做咗咩？",model:"Last month I went bowling with my colleagues. I was terrible, but it was really fun."},
   {who:'f',q:"How has the way you relax changed since you came to the UK?",zh:"嚟咗英國之後，你放鬆嘅方法有冇變？",model:"I've started walking in the countryside. Back home I usually went shopping, but here I prefer nature."}]},

 {id:'c5', grp:'Conversation 題目', t:'Music', zh:'音樂', g:'六大題目之一',
  focus:{re:"\\b(like|prefer|have|since|went|because|would like)\\b", good:'有講喜好、時態或者原因', fix:"音樂題常考 <b>I like… because…</b>、<b>I've liked… since…</b>。"},
  qa:[
   {who:'f',q:"What kind of music do you like?",tip:"I like + because。",ans:"I like {pop music} because {it makes me happy}.",zh:"喜好 + 原因"},
   {who:'m',q:"How long have you liked this singer?",tip:"How long have you… → I've … since …",ans:"I've liked {her} since I was {at school}.",zh:"since I was…"},
   {who:'f',q:"Have you ever been to a concert?",tip:"Yes, I have + 幾時、喺邊。",ans:"Yes, I have. I went to a concert in {Manchester} last {year}.",zh:"Yes, I have + went"},
   {who:'m',q:"Do you play a musical instrument?",tip:"唔識都可以講想學：I'd like to learn…",ans:"{No, I don't}, but I'd like to learn {the piano}.",zh:"I'd like to = 想"}],
  ask:[
   {zh:"問考官鍾意咩音樂。",ans:"What kind of music do you like?",who:'f',reply:"I like jazz, especially in the evening."},
   {zh:"問考官有冇去過演唱會。",ans:"Have you ever been to a concert?",who:'m',reply:"Many times! My last one was in Glasgow."}],
  own:[
   {who:'f',q:"Tell me about your favourite singer or band.",zh:"講吓你最鍾意嘅歌手或者樂隊。",model:"My favourite singer is Adele. I've liked her since 2011 because her songs are very emotional."},
   {who:'m',q:"When do you usually listen to music?",zh:"你通常幾時聽歌？",model:"I usually listen to music on the bus. It helps me relax before work."},
   {who:'f',q:"Tell me about a song that is special to you.",zh:"講吓一首對你有特別意義嘅歌。",model:"There's a song my mother sang to me in our language. It's special because it reminds me of home."}]},

 {id:'c6', grp:'Conversation 題目', t:'Recent personal experiences', zh:'最近經歷', g:'六大題目之一',
  focus:{re:"\\b(have|just|went|was|did|had|going to|will)\\b", good:'有用時態', fix:"最近經歷題最考時態：<b>I've just…</b>（啱啱）、<b>Yesterday I went…</b>（過去）、<b>I'm going to…</b>（將來）。"},
  qa:[
   {who:'f',q:"What have you done this week?",tip:"this week 未完 → <b>I've + 動詞</b>。",ans:"I've {worked a lot} this week, and I've just {finished a course}.",zh:"I've done / I've just…"},
   {who:'m',q:"What did you do yesterday?",tip:"yesterday 已經過咗 → 過去式。",ans:"Yesterday I {went shopping} with my {daughter}.",zh:"yesterday → 過去式"},
   {who:'f',q:"Has anything interesting happened to you recently?",tip:"Has anything happened → <b>Yes. I've just…</b>",ans:"Yes. I've just {started a new job}.",zh:"I've just…"},
   {who:'m',q:"What are you going to do after this exam?",tip:"計劃 → going to。",ans:"I'm going to {go home and relax}.",zh:"going to"}],
  ask:[
   {zh:"問考官今個星期做過啲咩。",ans:"What have you done this week?",who:'f',reply:"I've been very busy. I've done lots of exams like this one!"},
   {zh:"問考官琴日做咗咩。",ans:"What did you do yesterday?",who:'m',reply:"I stayed at home and cooked a big lunch."}],
  own:[
   {who:'f',q:"Tell me about something new you've done recently.",zh:"講吓最近做過嘅新嘢。",model:"I've just joined a choir. I went to my first practice last Tuesday and I really enjoyed it."},
   {who:'m',q:"What was the best part of your week?",zh:"今個星期最開心係咩？",model:"The best part was Saturday, because my sister visited us. We went to the beach together."},
   {who:'f',q:"Tell me about a problem you had recently and how you solved it.",zh:"講吓最近遇到嘅問題同點樣解決。",model:"Last week my boiler broke. I called a plumber and he fixed it the next day, so it wasn't too bad."}]}
];

window.TOPIC_SAMPLE = {topic:'My job as a care worker', pts:['How I started','A normal day','The hardest part','What I have learned','My plans for next year']};
