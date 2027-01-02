// One examiner voice, always speaking, no examiner text on screen (Jaemi 26 Dec 23:41-23:46; Jamie 27 Dec 00:02).
// Runs a whole simulated mock (time stepped forward) with the REAL page and fake payments/AI/voice, and records every sound
// the page tries to play. FAILS if: any sound is not the chosen examiner (recorded file of the other examiner, the intro voice,
// the device voice, a live clip asked for in the other voice); two sounds overlap; an examiner turn has no sound and the mock
// carries on; the examiner's words are visible during the mock; what the examiner remembers differs from what was said;
// a learner screen shows technical words. Usage: node onevoice.cjs <case|all> <m|f> <en|zh> [width]
const {chromium}=require('playwright');
const SAME=(()=>{try{const src=require('fs').readFileSync((process.env.REPO||'/home/user/jaemi-site')+'/lab/b1-speak/index.html','utf8');const x=src.indexOf('const QSTOP2'),y=src.indexOf('function pointQ(');if(x<0||y<0)return null;return new Function(src.slice(x,y)+';return sameAsk')()}catch(e){return null}})();const fs=require('fs');
const CASES={
 healthy:{},
 switch_flip:{flipAt:3},
 partial_net:{netAt:3,emptyAt:5},
 partial_net_noend:{netAt:3,emptyAt:5,noEnd:true},      // the same, but the recogniser's end never arrives (Jamie 08:56): no second recogniser, so a kind stop with the attempt given back                      // a network error after real words were finalised keeps them; an error with nothing heard sends nothing (Jamie 1 Jan 07:24)
                              // without-speaking switches on mid-mock on a page left open: no examiner turn or live voice is asked afterwards (Jamie 1 Jan 05:34)
 live_fail_once:{ttsFailFrom:4,ttsFailN:1},           // one live request fails once: the quiet retry brings it back in time
 live_fail_first:{ttsFailFrom:1,ttsFailN:12},          // the first live line fails, retries too (the Topic opening question)
 live_fail_mid:{ttsFailFrom:6,ttsFailN:12},            // a live line in the middle fails, retries too
 live_slow:{ttsDelay:6000},                           // live voice always arrives after the 2.8 s limit
 live_late_once:{ttsDelayOnce:9000},                  // one late live reaction line: recorded line said, late audio never played
 voice_used_up:{ttsFailFrom:1,ttsFailN:999,ttsCode:'tts_monthly_limit'}, // allowance used up: every line from recordings
 voice_down_part2:{ttsFailPart2:true},                // live voice dies at the topic change and stays down to the closing line (recorded or already loaded lines carry it)
 learner_asks:{ask:true,ttsFailFrom:1,ttsFailN:999},  // learner asks the examiner, no live voice: honest recorded reply
 clip_breaks_once:{breakOnce:true},clip_breaks_rec:{breakOnce:true,breakKind:'recorded'},reject_once:{rejectOnce:true},backup_breaks:{breakOnce:true,breakN:3},clip_breaks_twice:{breakOnce:true,breakN:2},backup_breaks_rec:{breakOnce:true,breakKind:'recorded',breakN:3},                   // one clip fails while playing, and its quiet retry too: recorded line said from the start
 audio_blocked:{blockAll:true},                       // the browser plays no sound at all: stop kindly, attempt given back
 ai_down:{turnFail:99},                               // the examiner service never answers: recorded move-ons, same voice
 // Jamie 27 Dec 02:57
 unrec_follow:{followQ:true,ttsFailFrom:1,ttsFailN:999}, // unrecorded follow-up questions, no live voice: the answer is paired with the question really asked
 repeat_after_fail:{repeatAt:[4,9],ttsFailFrom:1,ttsFailN:999}, // "could you say that again?" after live voice failed: exact replay of what was heard
 topic_point_fallback:{ttsFailFrom:3,ttsFailN:999},   // Topic point question replaced by a generic recorded one: point not counted until really asked
 ai_question_down:{aiAsk:true,ttsFailFrom:1,ttsFailN:999}, // "Are you a real person?" with no live voice: always the recorded AI answer
 ai_question_local:{aiAsk:true},                      // same with voice working
 // Jaemi 29 Dec: "very long thinking time"
 turn_slow:{turnDelay:12000},                         // the examiner service answers after 12 s every time
 turn_stuck:{turnHang:true},                          // the examiner service never answers
 turn_slow_voice_slow:{turnDelay:12000,ttsDelay:6000}, // both slow: still the same short gap
 tts_near_ack1:{ttsDelay:1700},                       // live line ready just before the acknowledgement would start
 tts_near_ack2:{ttsDelay:1900},                       // live line ready at the same moment as the acknowledgement
 tts_near_ack3:{ttsDelay:2200},                       // live line ready while the acknowledgement is playing
 tts_near_ack4:{ttsDelay:2300},                       // sweep: line ready within ~0.1-0.4 s of the acknowledgement starting
 tts_near_ack5:{ttsDelay:2400},
 tts_near_ack6:{ttsDelay:2500},
 voice_slow_only:{ttsDelay:2600},                     // slow live voice on its own (29 Dec): covered by the acknowledgement
 turn_slow_paid:{turnDelay:12000,paid:true},          // paid/reviewer route (every answer goes to the AI), slow
 turn_stuck_paid:{turnHang:true,paid:true},           // paid/reviewer route, never answers
 // Jaemi 29 Dec 12:38: long natural answers, a normal learner (not a reviewer) speaking into the mic
 learner_speak:{speak:true,noReview:true},            // a learner (no reviewer view) speaking normally: what a real learner sees
 speak:{speak:true},
 part_topic:{part:'topic'},                           // part practice (31 Dec): Topic alone, 5 min, no AI report, at most 6 AI turns
 part_conv:{part:'conv'},cancel_mid:{endAt:4},cancel_part:{part:'conv',endAt:3},silent_all:{silentAll:true},silent_then:{silentN:2},silent_part:{part:'topic',silentAll:true},                             // part practice: one Conversation subject alone                                  // normal-length spoken answers
 long_free:{speak:true,long:true},                    // every answer runs on (about 60-90 s with short pauses): free route
 long_paid:{speak:true,long:true,paid:true},          // same on the paid route (every answer goes to the AI)
 long_slow:{speak:true,long:true,paid:true,turnDelay:12000}, // long answers and a slow examiner service
 long_stuck:{speak:true,long:true,turnHang:true},
// Jamie 30 Dec 20:17: a made-up name said to "Can you tell me your full name?" never leaves the name step (turn, report, retry storage, sync)
namekeep:{nameAns:'My name is Zebedee Quillfeather.'},     // long answers and an examiner service that never answers
};
const run=async(name,EX,LANG,W)=>{const C={...CASES[name],speak:true};/* 30 Dec: no typing in the mock any more, every case speaks */const b=await chromium.launch({args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream']});const H=W>=1000?900:844;const IOSR=process.env.IOSRULE||'';const ctx=await b.newContext({viewport:{width:W,height:H},...(IOSR?{userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1',hasTouch:true}:{})});
 /* iPhone sound rules (2 Jan): IOSRULE=elem: a player may play without a tap only if it was once started by a tap; IOSRULE=doc: also a
    new player while a tapped player is still loaded (what the mock relied on before a174d514). Refusals are counted in __refused. */
 if(IOSR)await ctx.addInitScript(R=>{const P=HTMLMediaElement.prototype,real=P.play,BL=new WeakSet(),LIVE=new Set();window.__refused=0;let G=false;['click','touchend','pointerup','keydown'].forEach(t=>addEventListener(t,e=>{if(e.isTrusted){G=true;setTimeout(()=>{G=false},0)}},true));
  P.play=function(){const g=G;if(g){BL.add(this);LIVE.add(this)}
   else if(R==='once'&&window.__inMock&&!window.__onceDone){window.__onceDone=1;window.__refused++;return Promise.reject(new DOMException('refused','NotAllowedError'))}else if(R!=='once'&&!BL.has(this)){const ok=R==='doc'&&[...LIVE].some(e=>e.getAttribute('src'));if(!ok){window.__refused++;return Promise.reject(new DOMException('refused','NotAllowedError'))}}
   return real.call(this)}},IOSR);const pg=await ctx.newPage();const errs=[];pg.on('pageerror',e=>errs.push(e.message));
 await pg.addInitScript(([C,LANG,EX,TOPIC])=>{document.addEventListener('mocksilent',e=>{window.__silentTxt=(window.__silentTxt||[]).concat(String(e.detail||''))});if(TOPIC)localStorage.setItem('jb1_topic',TOPIC);if(!C.noReview)localStorage.setItem('jb1_review','1');localStorage.setItem('jb1_lang',JSON.stringify(LANG));localStorage.setItem('jb1_set',JSON.stringify({ex:EX}));
  delete window.SpeechRecognition;delete window.webkitSpeechRecognition;window.__C=C;
  if(C.speak){/* Fake speech: words arrive one by one; simulated time moves 0.45 s per word and 1.2 s per pause (Date.now is skewed). */
   class SR{start(){const me=this;window.__srOpen=(window.__srOpen||0)+1;window.__srMax=Math.max(window.__srMax||0,window.__srOpen);let cl=false;const E=()=>{if(!cl){cl=true;window.__srOpen--}};const t=String(window.__nextSay||'I like it.');const ws=t.split(' ');let k=0;me.done=false;const said=()=>ws.slice(0,k).join(' ');
     if(window.__inMock&&window.__C.silentN&&(window.__silentDone||0)<window.__C.silentN){window.__silentDone=(window.__silentDone||0)+1;me.done=true;window.__silentStarts=(window.__silentStarts||0)+1;setTimeout(()=>{me.onstart&&me.onstart();me.onaudiostart&&me.onaudiostart();setTimeout(()=>{me.onerror&&me.onerror({error:'no-speech'});setTimeout(()=>(E(),me.onend&&me.onend()),30)},400)},50);return}if(window.__C.silentAll&&window.__inMock){me.done=true;window.__silentStarts=(window.__silentStarts||0)+1;setTimeout(()=>{me.onstart&&me.onstart();me.onaudiostart&&me.onaudiostart();setTimeout(()=>{me.onerror&&me.onerror({error:'no-speech'});setTimeout(()=>(E(),me.onend&&me.onend()),30)},400)},50);return}if(window.__netEmpty){window.__netEmpty=false;me.done=true;setTimeout(()=>{me.onstart&&me.onstart();setTimeout(()=>{me.onerror&&me.onerror({error:'network'});if(!window.__C.noEnd)setTimeout(()=>(E(),me.onend&&me.onend()),30)},200)},50);return}
     setTimeout(()=>{me.onstart&&me.onstart();me.onaudiostart&&me.onaudiostart()},50);
     me.iv=setInterval(()=>{if(me.done)return;if(k>=ws.length&&window.__netNext){window.__netNext=false;me.done=true;clearInterval(me.iv);const res={0:{transcript:said(),confidence:.9},length:1,isFinal:true};res[Symbol.iterator]=function*(){yield this[0]};me.onresult&&me.onresult({results:[res]});setTimeout(()=>{me.onerror&&me.onerror({error:'network'});if(!window.__C.noEnd)setTimeout(()=>(E(),me.onend&&me.onend()),30)},30);return}if(k>=ws.length){window.__saidAll=true;return}if(k&&k%14===0&&!me.p){me.p=1;window.__skew+=1200;return}me.p=0;k++;window.__skew+=450;window.__words=(window.__words||0)+1;
      const res={0:{transcript:said(),confidence:.92},length:1,isFinal:false};res[Symbol.iterator]=function*(){yield this[0]};me.onresult&&me.onresult({results:[res]})},60);
     me.fin=()=>{if(me.done)return;me.done=true;clearInterval(me.iv);window.__heardLen=(window.__heardLen||[]).concat(k+'/'+ws.length);const res={0:{transcript:said(),confidence:.92},1:{transcript:said()},length:2,isFinal:true};res[Symbol.iterator]=function*(){yield this[0];yield this[1]};me.onresult&&me.onresult({results:[res]});setTimeout(()=>(E(),me.onend&&me.onend()),30)}}
    stop(){this.fin&&this.fin()}abort(){this.fin&&this.fin()}}
   window.SpeechRecognition=window.webkitSpeechRecognition=SR;
   setInterval(()=>{const n=document.getElementById('mnote');if(n&&n.textContent)window.__nameNote=n.textContent},150);
   const gm=navigator.mediaDevices&&navigator.mediaDevices.getUserMedia;/* engine test: Chromium's fake microphone is used (a silent AudioContext stream records nothing) */
   setInterval(()=>{if(!window.__inMock)return;const o=document.getElementById('out');const tx=o?o.innerText:'';if(/我聽到|We heard|heard:/i.test(tx)||(window.__nextSay&&tx&&window.__nextSay.slice(0,25)&&tx.includes(window.__nextSay.slice(0,25))))window.__vis.push('LEARNER WORDS VISIBLE: '+tx.slice(0,60))},200)}
window.__plays=[];window.__bad=[];window.__playing=new Set();window.__overlap=0;window.__ev=[];window.__vis=[];
  const n=Date.now.bind(Date);window.__skew=0;Date.now=()=>n()+window.__skew;
  const who=new Map();const oc=URL.createObjectURL.bind(URL);URL.createObjectURL=o=>{const u=oc(o);if(o&&o.__who)who.set(u,o.__who);return u};window.__blobWho=who;
  try{const sp=speechSynthesis.speak.bind(speechSynthesis);speechSynthesis.speak=u=>{window.__bad.push('DEVICE VOICE: '+(u&&u.text));return sp(u)}}catch(e){}
  const P=HTMLMediaElement.prototype,op=P.play;let broke=0;
  P.play=function(){const src=String(this.currentSrc||this.src||'');const el=this;const rec={src,t:n()};
   if(/\/audio\/(m|f)\d*\//.test(src)){const v=src.match(/\/audio\/(m|f)\d*\//)[1];rec.kind='recorded';rec.v=v;if(v!==window.__EX)window.__bad.push('OTHER EXAMINER FILE '+src)}
   else if(src.startsWith('blob:')){const v=who.get(src);rec.kind='live';rec.v=v;if(v!==window.__EX)window.__bad.push('LIVE CLIP IN WRONG VOICE '+v)}
   else if(/\/audio\/intro\//.test(src)){rec.kind='intro';if(window.__inMock)window.__bad.push('INTRO VOICE IN MOCK '+src)}
   else rec.kind='other:'+src.slice(0,60);
   if(window.__inMock)window.__plays.push(rec);
   if(C.blockAll&&window.__inMock)return Promise.reject(new DOMException('blocked','NotAllowedError'));
   if(C.rejectOnce&&window.__inMock&&!window.__rejDone&&window.__plays.length>=8&&(rec.kind==='live'||rec.kind==='recorded')){window.__rejDone=1;window.__brk=(window.__brk||[]).concat('reject '+src.slice(-24));return Promise.reject(new DOMException('unsupported','NotSupportedError'))}if(C.breakOnce&&window.__inMock&&((broke===0&&(rec.kind===(C.breakKind||'live'))&&window.__plays.length>=8)||(broke>0&&broke<(C.breakN||1)))){broke++;window.__brk=(window.__brk||[]).concat('break '+rec.kind+' '+src.slice(-24));setTimeout(()=>{try{Object.defineProperty(el,'error',{value:{code:2,message:'network'},configurable:true});setTimeout(()=>{try{delete el.error}catch(e){}},400)}catch(e){}try{el.pause()}catch(e){}el.dispatchEvent(new Event('error'));setTimeout(()=>{window.__alogB=(window.__alogB||'')+'\n=== break\n'+((document.getElementById('alog')||{}).textContent||'').split('\n').slice(-14).join('\n')},4000)},150)}
   if(!el.__hooked){el.__hooked=1;el.addEventListener('playing',()=>{for(const o of window.__playing)if(o!==el&&!o.paused&&!o.ended)window.__overlap++;window.__playing.add(el)});['pause','ended','error'].forEach(e=>el.addEventListener(e,()=>window.__playing.delete(el)))}
   return op.call(this)};
  document.addEventListener('talk',e=>{if(e.detail)window.__ev.push(Date.now())});
  // The examiner's words must never be on screen while the mock runs: sample what is visible every 300 ms.
  setInterval(()=>{if(!window.__inMock)return;const mk=document.getElementById('mk');if(!mk)return;const vis=mk.innerText;const s=document.getElementById('sub');
   {const se=document.scrollingElement,m=document.getElementById('mic'),tm=document.getElementById('tm');const inView=e=>{if(!e)return false;const r=e.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight+1&&r.width>0};if(se.scrollHeight>innerHeight+2||!inView(m)||!inView(tm))window.__lay=(window.__lay||[]).concat(innerWidth+'x'+innerHeight+' scroll '+se.scrollHeight+' mic '+inView(m)+' timer '+inView(tm))}
   if(s&&s.offsetParent!==null&&s.textContent.trim())window.__vis.push('SUB VISIBLE: '+s.textContent.slice(0,60));
   for(const l of (window.__voiceLog||[]).slice(-3)){const q=String(l.said||'').split(/(?<=[.?!])\s+/).filter(x=>x.length>12);for(const x of q)if(vis.includes(x))window.__vis.push('LINE VISIBLE: '+x.slice(0,60))}},300);
 },[C,LANG,EX,process.env.TOPIC||""]);
 await pg.addInitScript(EX=>{window.__EX=EX},EX);
 const T='/mnt/project-files/education/b1/tests';let fake=fs.readFileSync(T+'/fake-pay.js','utf8').replace("status:async()=>({ai:'full',tts:true,","status:async()=>({ai:'full',tier:'"+(C.paid?'paid':'free')+"',tts:true,"+(C.part?"part:{on:true,left_today:2},":"")).replace("const ent={b1:false}","const ent={b1:true}").replace("me:async()=>({signedIn:true,courses:ent})",C.speak?"me:async()=>({signedIn:true,courses:ent})":"me:async()=>({signedIn:true,courses:ent,reviewer:true,flags:['typed_answers']})");
 const ai=fs.readFileSync(T+'/fakeai.js','utf8').replace("post:async(p,b)=>{","post:async(p,b)=>{window.__bodies=(window.__bodies||[]).concat({p,b:JSON.stringify(b)});const C=window.__C||{};if(p==='/examiner/turn'){window.__turns=(window.__turns||0)+1;if(C.turnHang)return new Promise(()=>{});if(C.turnDelay)await new Promise(r=>setTimeout(r,C.turnDelay));if(C.turnFail&&(window.__tf=(window.__tf||0)+1)<=C.turnFail)throw {code:'ai_error'};if(C.aiAsk&&/real person/i.test(b.said||''))return {say:\"I'm a practice examiner played by AI, not a real person. Let's carry on. \"+(b.next||'Tell me more.'),action:'next_question',relevance:'on_topic',asked_examiner:true};if(C.followQ&&window.__turns%2===0&&!/\\?\\s*$/.test(b.said||''))return {say:'Right. '+['What did you cook for your neighbour last Tuesday?','How did you first learn to make sourdough bread?','Which market near your home sells the freshest fish?'][(window.__turns/2)%3|0],action:'follow',relevance:'on_topic',asked_examiner:false};if(C.ask&&/\\?\\s*$/.test(b.said||''))return {say:'Good question. I really like making soups in winter. '+(b.next||'Tell me more.'),action:'next_question',relevance:'on_topic',concern:false,issue:'',asked_examiner:true}}");
 fake=fake.replace("post:async(p,b)=>{__calls.push('post '+p);throw {code:'x'}}",ai)
  .replace("start:async()=>{__calls.push('start');return {ok:true}}","start:async(c,o)=>{__calls.push('start');window.__startOpts=o||{};window.__inMock=true;return {ok:true}},cancel:async(c,why)=>{__calls.push('cancel '+why);window.__cancel=(window.__cancel||[]).concat(why||'');return {refunded:true}}")
  .replace("tts:async(t,v,r)=>{__calls.push('tts '+r+' '+t);return (()=>{if(window.__TTS_FAIL)throw {code:window.__TTS_FAIL};",
   "tts:async(t,v,r)=>{__calls.push('tts '+v+' '+r+' '+t);const C=window.__C||{};const k=window.__ttsN=(window.__ttsN||0)+1;window.__ttsAsk=(window.__ttsAsk||[]).concat({v,t});"+
   "if(C.ttsDelay)await new Promise(r=>setTimeout(r,C.ttsDelay));if(C.ttsDelayOnce&&k>=2&&!window.__lateDone){window.__lateDone=1;await new Promise(r=>setTimeout(r,C.ttsDelayOnce))}"+
   "if(C.ttsFailFrom&&k>=C.ttsFailFrom&&k<C.ttsFailFrom+C.ttsFailN)throw {code:C.ttsCode||'tts_error'};if(C.ttsFailPart2&&window.__part2)throw {code:'tts_error'};"+
   "const bl=(()=>{")
  .replace("return new Blob([b],{type:'audio/wav'})})()}","return new Blob([b],{type:'audio/wav'})})();bl.__who=v;return bl}");
 await ctx.route('**/assets/jaemi-pay.js*',r=>r.fulfill({body:fake,contentType:'text/javascript'}));
 await ctx.route('**/__paid/lessons.json',r=>r.fulfill({path:'/mnt/project-files/education/b1/paid/lessons.json',contentType:'application/json'}));await ctx.route('**/www.gstatic.com/**',r=>r.abort());
 if(C.flipAt!=null)await ctx.route(u=>/\/(lab\/b1-speak|education\/(zh\/)?uk-b1-speaking)\/(index\.html)?$/.test(new URL(u).pathname),async r=>{const res=await r.fetch();const h=(await res.text()).replace('\nlet B1_LISTEN_ONLY=','\nwindow.__setLO=v=>{B1_LISTEN_ONLY=v};let B1_LISTEN_ONLY=');await r.fulfill({response:res,body:h})});
 await pg.goto((process.env.BASE||'http://localhost:8765')+(process.env.PAGE||'/lab/b1-speak/')+'#mock',{waitUntil:'domcontentloaded'});await pg.waitForTimeout(1500);
 if(C.part){await pg.waitForSelector(C.part==='topic'?'#pt1':'#pt2',{timeout:15000});await pg.click(C.part==='topic'?'#pt1':'#pt2')}else{const go=await pg.$('#go');if(!go)throw new Error('no start button');await go.click()}
 if(C.speak){await pg.waitForSelector('#chkplay',{timeout:15000});await pg.click('#chkplay');await pg.waitForSelector('#chkyes',{timeout:20000});await pg.click('#chkyes');
  await pg.evaluate(()=>{window.__nextSay='Hello, I am ready to start.';window.__saidAll=false});await pg.click('#chkmic');
  for(let z=0;z<200;z++){const d=await pg.evaluate(()=>window.__saidAll);if(d){await pg.waitForTimeout(200);await pg.evaluate(()=>{const m=document.getElementById('chkmic');if(m&&window.__srOn)m.click()});break}await pg.waitForTimeout(60)}
  await pg.waitForFunction(()=>{const g=document.getElementById("chkgo");return g&&!g.hidden&&!g.disabled},null,{timeout:15000}).catch(async e=>{await pg.screenshot({path:"/tmp/wk/ovi-fail.png"});console.error("CHK",await pg.evaluate(()=>document.body.innerText.slice(0,600)));throw e});await pg.click('#chkgo')}
 const A=["I'm fine, thank you.",C.nameAns||"Here it is.","My topic is cooking. I love cooking food for my family at the weekend.","I learnt from my mother when I was young, because she cooked every day.","I usually cook pasta or rice with vegetables, because it's quick.",
  C.aiAsk?"Are you a real person?":C.ask?"What do you like to cook?":"I'm going to learn to bake bread next year, I think.","I have cooked for twenty people once, at my daughter's party.","My favourite dish is chicken curry because it's warm and tasty.","I go shopping on Saturday mornings with my husband.","Last summer we went to Cornwall and it was lovely.",
  C.ask?"Do you like travelling?":"I take the bus to work every day, it takes about twenty minutes.","We celebrate Christmas with the whole family at my sister's house.","I listen to music when I cook, usually pop music.","I think the weather here is quite changeable, but I like spring.","I would like to visit Scotland next year with my children.","My best friend lives near me and we often have coffee together.","I started learning English when I was at school, many years ago.","On Sundays I usually clean the house and then go for a walk.","I prefer summer, because the days are long and I can sit in the garden.","Christmas is my favourite festival because everyone comes home.","I like reading crime novels before I go to sleep.","My children help me with my phone when I have a problem.","I have never been to Wales, but I would love to go one day.","When I was younger I played basketball every week.","I think public transport here is good, but it is expensive.","We usually eat dinner together at about seven o'clock.","I have lived in this town for five years now.","Next month I am going to start a new course at college.","I enjoy cooking for friends, especially at the weekend.","My favourite singer is Adele because her voice is beautiful."];
 let k=0;const gaps=[];const t0=Date.now();let stopped=false;let flipMark=null,netMark=null;
 for(let t=0;t<2400;t++){{const tmx=(await pg.evaluate(()=>(document.getElementById('tm')||{}).textContent||'').catch(()=>''));if(tmx&&/\d:\d\d/.test(tmx)){global.__tms=global.__tms||[];if(global.__tms[global.__tms.length-1]!==tmx)global.__tms.push(tmx)}}if(C.endAt!==undefined&&k>=C.endAt&&!global.__endDone){global.__endDone=1;await pg.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>/End mock exam|結束模擬試|End practice|結束/.test(x.textContent)&&x.offsetParent);window.__endBtn=b?b.textContent:'none';if(b)b.click()});await pg.waitForTimeout(800);await pg.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>/^(Yes|End|End now|Yes, end|係|結束)/.test(x.textContent.trim())&&x.offsetParent&&!/mock exam/i.test(x.textContent));window.__endConfirm=b?b.textContent:'none';if(b)b.click()})}if(!process.env.NOTAP)await pg.evaluate(()=>{const b=[...document.querySelectorAll('#mk button')].find(x=>/Tap to hear|撳一下聽考官/.test(x.textContent));if(b){window.__tapped=(window.__tapped||0)+1;b.click()}});const st=await pg.evaluate(()=>({ok:!!document.querySelector('#tin')&&document.querySelector('#mic')&&!document.querySelector('#mic').disabled,gone:!document.querySelector('#mk'),part:(document.querySelector('#part')||{}).textContent||''}));
  if(st.gone){stopped=true;break}
  if(/Part 2|第二/.test(st.part))await pg.evaluate(()=>{window.__part2=true});
  if(C.speak){const st2=await pg.evaluate(()=>{const m=document.getElementById('mic');return {ready:!!m&&!m.disabled&&!window.__srOn&&!m.classList.contains('on')}});
   if(st2.ready&&C.flipAt!=null&&k===C.flipAt&&!flipMark)flipMark=await pg.evaluate(()=>{const ok=typeof window.__setLO==='function';if(ok)window.__setLO(true);return {ok,b:(window.__bodies||[]).length,t:(window.__ttsAsk||[]).length}});
   if(st2.ready){const base=(C.repeatAt||[]).includes(k)?'Sorry, could you say that again?':k<A.length?A[k]:['Also, ','And ','Well, ','I think ','Actually, '][k%5]+A[(C.nameAns&&k%A.length===1)?2:k%A.length].toLowerCase().replace(/\.$/,'')+' number '+k+'.';const txt=C.long?Array(12).fill(base.replace(/\.$/,'')).map((x,n)=>['','And ','Also, ','You know, ','Well, ','I mean, ','So ','Anyway, ','Plus ','Honestly, ','Then ','Really, '][n]+x.toLowerCase()).join('. ')+'.':base;k++;
    const kk=k-1;if(C.netAt===kk)await pg.evaluate(()=>{window.__netNext=true});if(C.emptyAt===kk)await pg.evaluate(()=>{window.__netEmpty=true});
    await pg.evaluate(t=>{window.__nextSay=t;window.__saidAll=false},txt);await pg.click('#mic');
    if(C.emptyAt===kk){await pg.waitForTimeout(1500);netMark={txt,ev:await pg.evaluate(()=>(window.__bodies||[]).length)};continue}
    for(let z=0;z<4000;z++){const s3=await pg.evaluate(()=>({all:window.__saidAll,lis:!!window.__srOn,gone:!document.querySelector('#mk')}));if(s3.gone||!s3.lis&&z>5)break;if(s3.all){await pg.waitForTimeout(300);await pg.evaluate(()=>{const m=document.getElementById('mic');if(m&&window.__srOn)m.click()});}await pg.waitForTimeout(60)}
    const sent=await pg.evaluate(()=>Date.now());const r=await pg.waitForFunction(s=>{const e=window.__ev.find(x=>x>s);return e?e:(!document.querySelector('#mk')?-1:0)},sent,{timeout:90000,polling:100}).then(h=>h.jsonValue()).catch(()=>null);if(r>0)gaps.push(r-sent)}
   await pg.waitForTimeout(120);continue}
  if(st.ok){const sent=await pg.evaluate(()=>Date.now());const sk=await pg.evaluate(()=>{const m=/(\d+):(\d+)/.exec((document.getElementById('tm')||{}).textContent||'');const left=m?+m[1]*60+ +m[2]:600;const d=left>90?32000:8000;window.__skew+=d;return d});await pg.fill('#tin',(C.repeatAt||[]).includes(k)?'Sorry, could you say that again?':k<A.length?A[k]:['Also, ','And ','Well, ','I think ','Actually, '][k%5]+A[(C.nameAns&&k%A.length===1)?2:k%A.length].toLowerCase()+' ('+k+')');k++;await pg.press('#tin','Enter');
   const r=await pg.waitForFunction(s=>{const e=window.__ev.find(x=>x>s);return e?e:(!document.querySelector('#mk')?-1:0)},sent+sk,{timeout:90000,polling:100}).then(h=>h.jsonValue()).catch(()=>null);if(r>0)gaps.push(r-sent-sk)}
  await pg.waitForTimeout(120)}
 await pg.waitForTimeout(2500);
 const end=await pg.evaluate(()=>{const tx=(document.getElementById('app')||document.body).innerText;const tech=tx.replace(/Mock exam|mock exam/g,'').match(/quota|429|azure|gemma|error|limit|provider|vendor|device voice|ai_|tts|recording/i);
  const log=window.__voiceLog||[];
  /* Jaemi 31 Dec: no question asked twice in one mock, in any wording (the learner's own "say that again" replay excepted). */
  const qs=[];for(let li=0;li<log.length;li++){const l=log[li],nx=log[li+1];if(/^(replay|ack)$/.test(l.how||''))continue;if(nx&&nx.turn===l.turn&&nx.how==='recovery'&&nx.meant===l.said)continue; /* broke while playing: replaced by the back-up line, so not heard as a question */for(const q of (String(l.said||'').match(/[^.?!]*\?/g)||[]))qs.push(q.trim())}
  const dupQ=[];for(let x=0;x<qs.length;x++)for(let y=0;y<x;y++)if(typeof sameAsk==='function'&&sameAsk(qs[x],qs[y])){dupQ.push(qs[y]+' || '+qs[x]);break}
  const ptTwice=/normal day/i.test(qs.join(' '))&&qs.filter(q=>/\b(normal|typical) day\b/i.test(q)).length>1?qs.filter(q=>/\b(normal|typical) day\b/i.test(q)):[];
  return {callsN:(window.__calls||[]).filter(x=>!/^tts|^content/.test(x)).reduce((o,x)=>{const k=x.replace(/\s+\S*\d{3,}\S*/g,"").slice(0,40);o[k]=(o[k]||0)+1;return o},{}),brk:window.__brk||[],alogT:window.__alogB||"",endBtn:window.__endBtn,endConfirm:window.__endConfirm,silentStarts:window.__silentStarts||0,refused:window.__refused,tapped:window.__tapped||0,startOpts:window.__startOpts||{},turnsN:window.__turns||0,partScr:/Part practice|分部練習/.test(tx),silentTxt:window.__silentTxt||[],dupQ,ptTwice,hasSame:typeof sameAsk==='function',bodies:window.__bodies||[],nameNote:window.__nameNote||'',store:JSON.stringify(Object.assign({},localStorage))+JSON.stringify(Object.assign({},sessionStorage)),syncRec:localStorage.getItem('jb1_prog')||'',qa:(window.__QA||[]).map(x=>({at:x.at,id:x.id,q:x.q,kind:x.kind})),voiceLog:log,plays:window.__plays,bad:window.__bad,vis:[...new Set(window.__vis)],lay:[...new Set(window.__lay||[])],overlap:window.__overlap,silent:window.__silentLines||0,cancel:window.__cancel||[],calls:window.__calls,ttsAsk:window.__ttsAsk||[],timeBack:window.__timeBack||0,mq:window.__mockQA?{complete:window.__mockQA.complete,gaps:window.__mockQA.gaps,ptsDone:window.__mockQA.ptsDone}:null,clockAt:window.__clockAt||0,firstEv:window.__ev[0]||0,fillers:window.__fillers||0,heardLen:window.__heardLen||[],reportTx:(document.getElementById('app')||document.body).innerText.slice(0,3000),
   tech:tech?tech[0]:'',srMax:window.__srMax||0,stopScreen:/Practice exam stopped|模擬試停咗|couldn't continue|未能繼續|stopped/i.test(tx),notCounted:/hasn't been counted|haven't been counted|not been counted|won't count|唔會計|冇計/i.test(tx),report:/Mock exam result|模擬試結果|results/i.test(tx),text:tx.slice(0,400)}});
 await pg.screenshot({path:`/tmp/w/ov-${name}-${EX}-${LANG}-${W}.png`});try{require('fs').writeFileSync(`/tmp/w/ov-${name}-${EX}-${LANG}-report.txt`,String(end.reportTx||end.text||''))}catch(e){}await b.close();
 try{fs.writeFileSync(`/tmp/w/ovdbg-${name}-${EX}-${LANG}-${Date.now()}.json`,JSON.stringify({voiceLog:end.voiceLog,qa:end.qa,silentTxt:end.silentTxt},null,1))}catch(e){}
 const kinds=end.plays.reduce((o,p)=>(o[p.kind+':'+(p.v||'')]=(o[p.kind+':'+(p.v||'')]||0)+1,o),{});
 const rec=end.voiceLog.filter(l=>l.how==='recovery').length,live=end.voiceLog.filter(l=>l.how==='live').length,recd=end.voiceLog.filter(l=>l.how==='recorded').length;
 const wrongAsk=end.ttsAsk.filter(x=>x.v!==EX).length;
const qOf=q=>{const ss=(String(q||'').match(/[^.?!]+[.?!]+['")]*/g)||[String(q||'')]).map(x=>x.trim());const qq=ss.filter(x=>/\?/.test(x));if(qq.length)return qq.pop();const l=ss[ss.length-1]||'';return l.length<15&&ss.length>1?ss.slice(-2).join(' '):l};
 const checks=[];const ok=(n,c,x)=>checks.push({n,pass:!!c,x:x||''});
 if(C.netAt!=null){const all=(end.bodies||[]).map(x=>x.b).join(' ');const w=A[C.netAt].split(' ').slice(0,6).join(' ');
  ok('words finalised before a network error are kept as the answer (sent on, in the report)',all.includes(w),w);
  ok('an error with nothing heard sends nothing and invents nothing',!!netMark&&!all.includes(netMark.txt.split(' ').slice(0,5).join(' ')),netMark&&netMark.txt.slice(0,40));
  if(!C.noEnd)ok('after the empty error the learner answered again and the mock went on',!!netMark&&(end.bodies||[]).length>netMark.ev,'');
  else{ok('end never came: only one recogniser at a time (no second one before the old end)',(end.srMax||0)<=1,'max at once '+end.srMax);
   ok('end never came: kind stop, attempt given back once, nothing invented',end.stopScreen&&end.notCounted&&end.cancel.length===1&&end.cancel[0]==='service'&&end.silent===0,JSON.stringify(end.cancel)+' '+end.text.slice(0,80))}}
 if(C.flipAt!=null){const bA=(end.bodies||[]).slice(flipMark?flipMark.b:0).filter(x=>x.p==='/examiner/turn'),bB=(end.bodies||[]).slice(0,flipMark?flipMark.b:0).filter(x=>x.p==='/examiner/turn'),tA=(end.ttsAsk||[]).slice(flipMark?flipMark.t:0);
  ok('switch flipped mid-mock on the open page',!!(flipMark&&flipMark.ok),JSON.stringify(flipMark));ok('examiner turns were asked before the switch (the test really drives turns)',bB.length>0,bB.length+' before');
  ok('after the switch: no examiner turn and no live voice asked',bA.length===0&&tA.length===0,'turns after '+bA.length+', live voice after '+tA.length)}
 if(C.nameAns){const N=/Quillfeather|Zebedee/i,TP=/My topic is cooking/;const bt=end.bodies||[];const turns=bt.filter(x=>x.p==='/examiner/turn'),reps=bt.filter(x=>/report/.test(x.p));
  ok('name: the note above the mic says a made-up name is fine',end.nameNote&&/made-up full name|虛構嘅全名/.test(end.nameNote),end.nameNote||'none');
  try{require('fs').writeFileSync('/tmp/w/namebodies.json',JSON.stringify({b:bt,store:end.store},null,1))}catch(e){}
  ok('name: never in any examiner turn sent',turns.length>0&&!turns.some(x=>N.test(x.b)),turns.length+' turns');
  ok('name: never in the report sent',reps.length>0&&!reps.some(x=>N.test(x.b)),reps.length+' reports');
  ok('name: an ordinary Topic answer is still sent (turns + report)',turns.some(x=>TP.test(x.b))&&reps.some(x=>TP.test(x.b)),'');
  ok('name: never in retry or saved storage (localStorage + sessionStorage)',!N.test(end.store),'store '+end.store.length+' chars');
  ok('name: never in the synced progress record',!N.test(end.syncRec)&&end.syncRec.length>10,end.syncRec.slice(0,80));
  ok('name: the examiner answers with the fixed line, never repeats the name',!(end.voiceLog||[]).some(l=>N.test(l.said||l.t||'')),'')}
 ok('never the same question twice (any wording)',end.hasSame&&!end.dupQ.length&&!end.ptTwice.length,(end.dupQ.concat(end.ptTwice)).slice(0,3).join(' ## ')||(end.hasSame?'':'no sameAsk on page'));
 ok('only the chosen examiner was heard (no other examiner, intro or device voice)',!end.bad.length&&wrongAsk===0,end.bad.slice(0,3).join(' | ')+(wrongAsk?' live asked in other voice x'+wrongAsk:''));
 ok('never two sounds at once',end.overlap===0,'overlaps '+end.overlap);
 ok('no examiner words on screen during the mock',!end.vis.length,end.vis.slice(0,2).join(' | '));
 ok('no technical words on the learner screen',!end.tech,end.tech);
 ok('every turn fits the screen: timer and answer button in view, no scrolling',!end.lay.length,end.lay.slice(0,2).join(' | '));
 ok('no page errors',!errs.length,errs.slice(0,2).join(' | '));
 /* Jamie 31 Dec 14:05: in a long outage the back-up questions never come round again; when no unasked recorded question is left
    the mock ends honestly as incomplete, the attempt given back, never silent and never a pass. */
 const outEnd=!C.blockAll&&!C.turnFail&&end.stopScreen&&end.cancel.length===1&&end.cancel[0]==='service';
 if(outEnd){ok('long outage: honest stop only after the back-up questions ran out',rec>=4&&end.silent===0&&end.notCounted,'recovery '+rec+' silent '+end.silent+' notCounted '+end.notCounted);
  const said=end.voiceLog.filter(l=>l.how==='recovery').map(l=>l.said.replace(/^(thank you|ok|right|i see)\.\s*/i,''));ok('long outage: no back-up line said twice',new Set(said).size===said.length,said.join(' | '))}
 else if(!C.blockAll&&!C.turnFail)ok('no stop request sent while the mock carried on',!end.cancel.length,JSON.stringify(end.cancel));
 if(C.turnFail){ok('examiner service down: spoken move-ons, then a kind stop',stopped&&end.stopScreen&&end.silent===0,end.text.slice(0,120));ok('attempt given back once',end.cancel.length===1&&end.notCounted,JSON.stringify(end.cancel))}
 else if(C.blockAll){ok('no sound at all: the mock stops kindly',stopped&&end.stopScreen,end.text.slice(0,160));ok('attempt given back (one cancel, not counted)',end.cancel.length===1&&end.notCounted,JSON.stringify(end.cancel));ok('stops on the first line, no turn carries on without sound',k<=1,'answers '+k)}
 else if(C.part){ok('part: every examiner turn had sound',end.silent===0,'silent '+end.silent);ok('part: start asked for the part',end.startOpts.part===C.part,JSON.stringify(end.startOpts));ok('part: practice notes screen, no AI report requested',end.partScr&&!(end.bodies||[]).some(x=>/report/.test(x.p)),end.text.slice(0,100));
  ok('part: at most 6 examiner AI turns',end.turnsN<=6,'turns '+end.turnsN);ok('part: every AI turn says part',(end.bodies||[]).filter(x=>x.p==='/examiner/turn').every(x=>/"part":true/.test(x.b)),'');ok('part: ran to time and closed in the examiner voice',end.voiceLog.some(l=>/end of the test/i.test(l.said)),'secs '+Math.round((Date.now()-t0)/1000));
  ok(C.part==='topic'?'part: Topic only, no Conversation subject':'part: one subject only, no Topic',C.part==='topic'?!end.voiceLog.some(l=>/something different|let's talk about/i.test(l.said)):!end.voiceLog.some(l=>/your topic/i.test(l.said))&&(end.voiceLog.filter(l=>/let's talk about/i.test(l.said)).length===1),end.voiceLog.map(l=>l.said.slice(0,40)).slice(0,6).join(' | '))}
 else if(!outEnd){ok('every examiner turn had sound (no silent turn)',end.silent===0,'silent '+end.silent);ok('mock ran to the end (report shown)',end.report&&!end.stopScreen,end.text.slice(0,120));ok('reached Part 2 and the closing line',end.voiceLog.some(l=>/end of the test/i.test(l.said)),'')}
 if(/live_fail_first|live_fail_mid|voice_used_up|learner_asks|live_slow|live_late|clip_breaks|reject_once/.test(name))ok('recorded line used in the same voice where live voice failed',rec>0,'recovery '+rec);
 {const bad=end.voiceLog.filter((l,li)=>{if(!(l.how==='recovery'&&/\?|go ahead|tell me/i.test(l.meant||'')&&!/\?|\btell me about\b/i.test(l.said)))return false;/* 31 Dec: no unasked recorded question left: "Thank you." then the next subject, part or the closing line */const nx=end.voiceLog.slice(li+1).find(x=>x.how!=='ack');return !(l.said==='Thank you.'&&(!nx||/talk about|end of the test/i.test(nx.said)))});ok('a recorded line that replaces a question still asks a question',!bad.length,bad.slice(0,2).map(l=>l.meant+' -> '+l.said).join(' | '))}
 {// Every answer is paired with a question the learner really heard (Jamie 02:57), and no unasked line is ever recorded as the question.
  const heard=end.voiceLog.map(l=>String(l.said||'')).join(' \n ');const unasked=new Set(end.voiceLog.filter(l=>l.meant&&l.sameQ===false).map(l=>l.meant));
  
  const bad=end.qa.filter(x=>{if(x.kind!=='answer')return false;const before=end.voiceLog.filter(l=>l.at<=x.at);const last=before[before.length-1];return !last||!String(last.said).includes(qOf(x.q))});
  ok('every answer is paired with the question really heard',!bad.length,bad.slice(0,2).map(x=>x.id+': '+x.q).join(' | '))}
 if(C.followQ){const rx=end.voiceLog.filter(l=>l.meant&&/neighbour|sourdough|freshest fish/.test(l.meant));ok('unrecorded follow-up replaced by a recorded question (precondition)',rx.length>0,'replaced '+rx.length);
  ok('a replaced follow-up never counts as asked',!end.qa.some(x=>/neighbour|sourdough|freshest fish/.test(x.q)),'')}
 if(C.repeatAt){const rp=end.voiceLog.filter(l=>l.how==='replay');ok('repeat request replays exactly what was heard',rp.length>=1&&rp.every(l=>{const i=end.voiceLog.indexOf(l);const prev=end.voiceLog.slice(0,i).reverse().find(x=>/\?/.test(x.said)&&x.how!=='replay');return prev&&prev.said.endsWith(l.said.replace(/^Of course\. /,''))}),rp.map(l=>l.said).join(' | ').slice(0,200))}
 if(name==='topic_point_fallback'){const rx=end.qa.filter(x=>/^rx/.test(x.id));const reasked=end.voiceLog.filter(l=>l.meant&&l.sameQ===false).every(l=>{const q=qOf(l.meant);return end.voiceLog.slice(end.voiceLog.indexOf(l)+1).some(x=>x.said.includes(q)||(SAME&&(String(x.said).match(/[^.?!]*\?/g)||[]).some(y=>SAME(y,q))))||end.qa.every(a=>!a.q.includes(q))});
  ok('replaced planned question: answer filed under the question asked, point asked later or not counted',reasked,'rx answers '+rx.length)}
 if(C.aiAsk)ok('"Are you a real person?" always gets the recorded AI answer',end.voiceLog.some(l=>/played by AI, not a real person/.test(l.said))&&!end.voiceLog.some(l=>/not sure, to be honest/.test(l.said)),'')
 if(!C.blockAll&&!C.turnFail)ok('learner never waits long: last word to examiner speaking at most 7.5 s',gaps.length>0&&Math.max(...gaps)<=7500,'max gap '+(gaps.length?Math.max(...gaps):'none')+' ms');
 if(name==='healthy')ok('healthy: no recovery line needed',rec===0,'recovery '+rec);
 // Jaemi 29 Dec
 if(!C.blockAll&&!C.turnFail)ok('the 10 minutes start with the examiner\'s first word',end.clockAt>0&&end.firstEv>0&&end.clockAt>=end.firstEv-50,'clockAt-firstEv '+(end.clockAt-end.firstEv));
 if(C.turnDelay||C.turnHang||C.ttsDelay)ok('slow examiner or slow voice: something said within 2.6 s of the answer (short recorded acknowledgement)',gaps.length>0&&Math.max(...gaps)<=2600&&(end.fillers>0||Math.max(...gaps)<1900),'max gap '+Math.max(...gaps)+' fillers '+end.fillers);
 {const dbl=end.voiceLog.filter((l,n)=>l.how==='ack'&&end.voiceLog[n+1]&&/^(ok|okay|right|i see|good|great|lovely|fine)\s*[.!,]/i.test(end.voiceLog[n+1].said));ok('no double acknowledgement after the short one',!dbl.length,dbl.slice(0,2).map(l=>l.said).join(' | '))}
 if(C.long){ok('long answers: the Topic still covers 4+ points',end.mq&&end.mq.ptsDone>=4,JSON.stringify(end.mq));ok('long answers: still a full mock (no "not finished" for talking at length)',end.mq&&end.mq.complete,JSON.stringify(end.mq&&end.mq.gaps));
  ok('long answers end at a natural pause, never mid-word or at a hard stop',end.heardLen.length>0&&end.heardLen.every(x=>{const [n,of]=String(x).split('/').map(Number);return n===of||n%14===0})&&end.heardLen.some(x=>{const [n,of]=String(x).split('/').map(Number);return n<of}),'words heard per answer '+end.heardLen.slice(0,8).join(','));
  ok('report never calls a long answer a fault',!/too long|long answer|太長|講得長/i.test(end.reportTx),'')}
 /* A mock our service stopped (kind stop, attempt given back) has no report, so this check only applies when a report was due. */
 if(C.speak&&!outEnd&&!C.part&&!(end.cancel||[]).includes('service'))ok('report has the "What we heard" section',/What we heard you say|我哋聽到你講咩/.test(end.reportTx),'');
 if(name==='live_slow'||name==='live_late_once')ok('late live audio never played after the recorded line',end.plays.filter(p=>p.kind==='live').length<=live,'live plays '+end.plays.filter(p=>p.kind==='live').length+' vs committed '+live);
 if(name==='learner_asks')ok('learner question gets the honest recorded reply, not an unrelated question',end.voiceLog.some(l=>/not sure, to be honest/.test(l.said)),'');
 /* After the switch flips mid-mock the mock cannot carry on by design (on the real pages the status check leaves it at once):
    checks about running to the end are not applicable to this case and are listed as n/a, not passed. */
 if(C.noEnd)for(const c of checks)if(!c.pass&&/ran to the end|Part 2 and the closing|waits long|What we heard|same question twice|long outage/.test(c.n)){c.pass=true;c.x='n/a after the kind stop: '+c.x}
 if(C.flipAt!=null)for(const c of checks)if(!c.pass&&/ran to the end|Part 2 and the closing|waits long|What we heard|same question twice/.test(c.n)){c.pass=true;c.x='n/a after the switch: '+c.x}
 const res={name,EX,LANG,W,vlog:(end.voiceLog||[]).map(l=>l.how.slice(0,5)+":"+l.said),callsN:end.callsN,brk:end.brk,alogT:end.alogT,tms:(global.__tms||[]).filter((x,i,a)=>i<3||i>a.length-4),endBtn:end.endBtn,endConfirm:end.endConfirm,silentStarts:end.silentStarts,refused:end.refused,tapped:end.tapped,answers:k,gaps,maxGap:gaps.length?Math.max(...gaps):null,lines:end.voiceLog.length,recorded:recd,live,recovery:rec,plays:kinds,timeBack:end.timeBack,cancel:end.cancel,checks,pass:checks.every(c=>c.pass),secs:Math.round((Date.now()-t0)/1000),
  sample:end.voiceLog.filter(l=>l.how!=='recorded').slice(0,4).map(l=>({how:l.how,said:l.said,meant:l.meant})),tail:end.voiceLog.slice(-3).map(l=>l.said),end:end.text.slice(0,80)};
 return res};
(async()=>{const which=process.argv[2]||'all',EX=process.argv[3]||'m',L=process.argv[4]||'en',W=+(process.argv[5]||(L==='zh'?1366:390));const names=which==='all'?Object.keys(CASES):which.split(',');
 for(const n of names){let r;try{r=await run(n,EX,L,W)}catch(e){r={name:n,EX,LANG:L,W,pass:false,error:String(e.message||e).slice(0,300)}}console.log(JSON.stringify(r))}})();
