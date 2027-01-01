// "Ask the examiner" (Jaemi 1 Jan 01:38): an answer instead of a question, or misheard words, never get a percentage, "Almost" or a red box.
const pw=require('playwright');const fs=require('fs');const path=require('path');const E=process.env,BASE=E.BASE||'http://localhost:8765',PAGE=E.PAGE||'/lab/b1-speak/',PAID=E.PAID||'/mnt/project-files/education/b1/paid/lessons.json';
let bad=0;const ok=(n,c,x='')=>{if(!c)bad++;console.log((c?'ok  ':'FAIL')+' '+n+(x?' '+x:''))};const here=f=>fs.readFileSync(path.join(__dirname,f),'utf8');
(async()=>{const b=await pw[E.ENGINE||'chromium'].launch();for(const lang of ['en','zh']){const c=await b.newContext(pw.devices['iPhone 13']);const p=await c.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.addInitScript(here('sr-fake.js'));await p.addInitScript(l=>{if(!sessionStorage.x){localStorage.clear();sessionStorage.x=1;localStorage.setItem('jb1_lang',JSON.stringify(l))}localStorage.setItem('jb1_tour','1');localStorage.setItem('jb1_devok','1')},lang);
 await p.route('**/assets/jaemi-pay.js*',r=>r.fulfill({body:here('pay-fake.js').replace("const ent={b1:false}","const ent={b1:true}"),contentType:'text/javascript'}));await p.route('**/__paid/lessons.json',r=>r.fulfill({path:PAID,contentType:'application/json'}));await p.route('**/www.gstatic.com/**',r=>r.abort());
 const L=JSON.parse(fs.readFileSync(PAID,'utf8')).lessons.l3;const ai=L.ask.findIndex(a=>/weekend/i.test(a.ans));
 await p.goto(BASE+PAGE+'#l3');await p.waitForTimeout(1500);
 await p.evaluate(i=>{LS('lesson_jump',null)},0).catch(()=>{});
 // jump straight to step 2, question ai
 await p.evaluate(()=>{const P=JSON.parse(localStorage.getItem('jb1_p')||'{}')});
 const go=async()=>{for(let k=0;k<40;k++){const t=await p.evaluate(()=>document.body.innerText);if(/Now you ask|今次輪到你問考官/.test(t)&&t.includes(L.ask[ai].ans))return true;const n=await p.evaluate(()=>{for(const s of ['#go','#later','#nx','#tnx']){const e=document.querySelector(s);if(e&&e.getClientRects().length&&!e.disabled){e.click();return s}}const sk=document.querySelector('[data-skip]');if(sk){sk.click();return 'skip'}return ''});if(!n)return false;await p.waitForTimeout(350)}return false};
 ok(lang+' reaches the weekend "ask" question',await go());
 const t0=await p.evaluate(()=>document.body.innerText);ok(lang+' says clearly it is your turn to ask',/Now you ask|今次輪到你問考官/.test(t0));ok(lang+' mic button says ask this question',/Ask this question|問呢條問題/.test(await p.evaluate(()=>document.querySelector('#mic').textContent)));
 const tryIt=async(said)=>{await p.evaluate(s=>window.__SAY.push(s),said);await p.evaluate(()=>{const m=document.querySelector('#mic')||document.querySelector('#again');m.click()});await p.waitForTimeout(900);return p.evaluate(()=>({res:document.querySelector('#res')?document.querySelector('#res').innerText:'',red:!!document.querySelector('#res .fb.bad'),pct:!!document.querySelector('#res .score')}))};
 for(const [name,said] of [['answer "I\'m going to see doctor"',"I'm going to see doctor"],['misheard "Might this weekend I will really go to see daughter again too bad"','Might this weekend I will really go to see daughter again too bad'],['garbled "the blue of window seven"','the blue of window seven'],['silent',null]]){
  if(said===null){await p.evaluate(()=>{window.__SAYERR='no-speech';const m=document.querySelector('#mic')||document.querySelector('#again');m.click()});await p.waitForTimeout(1500);const r=await p.evaluate(()=>document.body.innerText);ok(lang+' silent: says we didn\'t hear, no score',/didn't hear you speak|未聽到你講嘢/.test(r)&&!/\d+%/.test(await p.evaluate(()=>document.querySelector('#res').innerText)));await p.waitForTimeout(800);continue}
  const r=await tryIt(said);ok(`${lang} ${name}: no %, no red box, no "Almost"`,!r.pct&&!r.red&&!/Almost|差少少/.test(r.res),r.res.slice(0,120).replace(/\n/g,' / '));
  ok(`${lang} ${name}: can hear the question, try again or move on`,await p.evaluate(()=>!!document.querySelector('#hearq')&&!!document.querySelector('#again')&&!!document.querySelector('#later')));
  await p.evaluate(()=>document.querySelector('#again').click());await p.waitForTimeout(400)}
 const r=await tryIt(L.ask[ai].ans);ok(lang+' the right question scores and goes on',r.pct&&/✅|\d+%/.test(r.res)&&await p.evaluate(()=>!!document.querySelector('#nx')),r.res.slice(0,80).replace(/\n/g,' / '));
 ok(lang+' no page errors',!errs.length,errs.join('|'));await c.close()}
await b.close();console.log(bad?'FAIL '+bad:'ALL OK');process.exit(bad?1:0)})();
