// Real check: shuffled answers keep the right answer and reason, first try and on "Take another mock".
const {chromium}=require('playwright');const fs=require('fs');
const url=process.argv[2]||'file://'+require('path').resolve('lab/driving/mock.html');
(async()=>{
let src=url.startsWith('file:')?fs.readFileSync(url.slice(7),'utf8'):await (await fetch(url,{headers:{'user-agent':'Mozilla/5.0 (X11; Linux x86_64) Chrome/130'}})).text();
const i=src.indexOf('const BANK=')+11,j=src.indexOf('];',i)+1;const BANK=JSON.parse(src.slice(i,j));
const byId=Object.fromEntries(BANK.map(q=>[q.id,q]));let fail=0;const bad=m=>{fail++;console.log('FAIL',m)};
const b=await chromium.launch();const p=await b.newPage({viewport:{width:390,height:844}});
const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.clock.install();await p.goto(url);await p.clock.runFor(500);
for(const run of [1,2]){
 await p.fill('#nm','J CAT');await p.check('#c1');await p.check('#c2');await p.click('#ok');await p.clock.runFor(300);
 await p.click('#sk');await p.clock.runFor(300);
 const plan={};let n=0;
 while(true){
  const card=await p.$('.card[data-qid]');if(!card)break;
  const qid=+await card.getAttribute('data-qid');const q=byId[qid];if(!q){bad('no id '+qid);break}
  const shown=await p.$$eval('.opt',x=>x.map(y=>({k:+y.dataset.k,t:y.textContent.trim()})));
  // every shown button text must match the bank option with the same original index
  for(const s of shown){if(!s.t.includes(q.o[s.k][0]))bad(`q${qid} k${s.k} text "${s.t}" != "${q.o[s.k][0]}"`)}
  const right=n%3!==0;plan[qid]=right; // answer 2 of 3 right, 1 wrong
  const pick=right?q.a:[shown.map(s=>s.k).find(k=>!q.a.includes(k))];
  for(const k of pick){await p.click(`.opt[data-k="${k}"]`)}
  n++;const nx=await p.$('#nx');
  if(nx&&await nx.isEnabled()&&n<50){await nx.click()}else break;
  await p.clock.runFor(50);
 }
 if(n!==50)bad('answered '+n);
 // finish: review screen > end > confirm > break > HP
 const seen=[];
 for(let t=0;t<80&&!(await p.$('#again'));t++){
  const btn=await p.$('button:text-matches("^(Review$|End test|Yes, end|Yes|End the test|Start hazard|Start the hazard|Start clip|Next clip|Play|Start|Continue|See|Show)","i")');
  if(btn&&await btn.isVisible()){seen.push((await btn.textContent()).trim());await btn.click().catch(()=>{});await p.clock.runFor(300)}
  else await p.clock.runFor(15000);
 }
 console.log('steps',[...new Set(seen)].join(' | '));
 if(!await p.$('#again')){bad('no results run '+run);break}
 const rv=await p.$$eval('.rv[data-qid]',x=>x.map(y=>({id:+y.dataset.qid,ok:+y.dataset.ok,c:[...y.querySelectorAll('p.c')].map(z=>z.textContent).find(t=>t.startsWith('Correct:'))||'',e:y.querySelector('p.mute')?.textContent||''})));
 if(rv.length!==50)bad('review rows '+rv.length);
 for(const r of rv){const q=byId[r.id];const want=q.a.map(k=>q.o[k][0]).join(', ');
  if(!r.c.includes(want))bad(`run${run} q${r.id} correct shows "${r.c}" want "${want}"`);
  if(q.e&&!r.e.includes(q.e[0]))bad(`run${run} q${r.id} reason mismatch`);
  if(!!r.ok!==plan[r.id])bad(`run${run} q${r.id} scored ${r.ok} expected ${plan[r.id]}`)}
 const sc=await p.textContent('body');console.log(`run ${run}: ${rv.length} reviewed, planned right ${Object.values(plan).filter(Boolean).length}`);
 await p.click('#again');await p.clock.runFor(500);
}
console.log(fail?`${fail} problems`:'0 problems',errs.slice(0,3));await b.close();process.exit(fail?1:0)})()
