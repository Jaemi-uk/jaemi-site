// Route 2 (iPhone lessons: public pages on, lab only with ?autoreset=1): each spoken answer in a lesson reloads the page and the same question shows the same
// feedback; then "next" and a second answer work the same. Off by default, never desktop, never the public pages, never the mock.
const {chromium}=require('playwright');const PORT=process.env.PORT||8811;(async()=>{const b=await chromium.launch();let f=0;const R=(ok,...a)=>{if(!ok)f++;console.log(ok?'ok':'FAIL',...a)};
const cases=[];for(const lang of ['en','zh']){cases.push({lang,url:`/lab/b1-speak/?dev=ios&lang=${lang}&autoreset=1#l1`,want:true,n:'lab iPhone ?autoreset=1'});cases.push({lang,url:`/lab/b1-speak/?dev=ios&fresh=1&lang=${lang}#l1`,want:false,n:'lab iPhone, flag off'});cases.push({lang,url:`/lab/b1-speak/?fresh=1&lang=${lang}&autoreset=1#l1`,want:false,n:'lab desktop ?autoreset=1'})}
for(const [lang,pg] of [['en','/education/uk-b1-speaking/'],['zh','/education/zh/uk-b1-speaking/']]){
 cases.push({lang,url:pg+'?dev=ios#l1',want:true,n:'public iPhone L1'},{lang,url:pg+'?dev=ios#l4',want:true,n:'public iPhone L4 (paid)'},{lang,url:pg+'?dev=ios#c6',want:true,n:'public iPhone L12 (paid)'});
 cases.push({lang,url:pg+'?dev=ios&autoreset=0#l1',want:false,n:'public iPhone ?autoreset=0'},{lang,url:pg+'?dev=ios#l1',want:false,off:true,n:'public iPhone, status.json autoreset:false'},{lang,url:pg+'?fresh=1#l1',want:false,n:'public desktop'})}
for(const C of cases){const c=await b.newContext({viewport:{width:390,height:844}});const p=await c.newPage();if(C.off)await p.route('**/status.json*',r=>r.fulfill({contentType:'application/json',body:JSON.stringify({paused:false,listen_only:false,autoreset:false})}));const errs=[];p.on('pageerror',e=>errs.push(String(e)));let loads=0;p.on('load',()=>loads++);
 await p.goto(`http://localhost:${PORT}${C.url}`);await p.waitForTimeout(2500);
 const vis=s=>p.evaluate(s=>!![...document.querySelectorAll(s)].find(x=>x.offsetParent),s);if(await vis('#go')){await p.click('#go');await p.waitForTimeout(1200)}
 for(let i=0;i<6&&!(await vis('#mic'));i++){const n=await p.$('#nx');if(n&&await n.isVisible())await n.click();await p.waitForTimeout(800)}
 const mark=()=>p.evaluate(()=>(document.querySelector('.card .mute')||{}).textContent||'');const res=()=>p.evaluate(()=>((document.querySelector('#res')||{}).innerText||'').trim());
 const m0=await mark(),l0=loads;await p.evaluate(()=>window.__SAY.push('banana telephone'));await p.locator('#mic:visible').first().click();await p.waitForTimeout(4000);
 const r1=await res(),m1=await mark(),welcome=await p.evaluate(()=>/歡迎返嚟|Welcome back/.test(document.body.innerText));
 R((loads>l0)===C.want,C.lang,C.n,C.want?'answer 1: page reloads':'answer 1: no reload');
 R(m1===m0&&r1.length>10,C.lang,C.n,'answer 1: same question, feedback shown',m1+' | '+r1.slice(0,60));
 if(C.want)R(!welcome,C.lang,C.n,'no welcome-back line');
 const t=(r1.match(/(?:Try|可以咁答)[:：]\s*(.+?)\s*🔊/)||[])[1];const l1=loads;if(t){await p.evaluate(t=>window.__SAY.push(t),t);await p.locator('#again:visible').first().click();await p.waitForTimeout(4000)}
 const nx=p.locator('#nx:visible').first();R(!!t&&(await nx.count())>0&&((loads>l1)===C.want),C.lang,C.n,'answer 2 (good): Next offered'+(C.want?', reloaded again':''));
 if(await nx.count()){await nx.click();await p.waitForTimeout(1500)}const m2=await mark();R(/2\//.test(m2),C.lang,C.n,'Next goes to question 2',m2);if(/public/.test(C.n))R(!(await p.evaluate(()=>!!document.getElementById('testver'))),C.lang,C.n,'no test label on the public page');
 if(C.want&&!/public/.test(C.n)){const tv=await p.evaluate(()=>(document.getElementById('testver')||{}).textContent||'');R(/reset|重設/.test(tv),C.lang,C.n,'test version label',tv)}
 R(!errs.length,C.lang,C.n,'no page errors',errs.join(';').slice(0,120));await c.close()}
// Jamie 19:52: three tries still offer "Practise later", and a chosen answer is kept through the reloads
for(const [lang,pg] of [['en','/education/uk-b1-speaking/'],['zh','/education/zh/uk-b1-speaking/']]){const c=await b.newContext({viewport:{width:390,height:844}});const p=await c.newPage();const errs=[];p.on('pageerror',e=>errs.push(String(e)));let loads=0;p.on('load',()=>loads++);
 await p.goto(`http://localhost:${PORT}${pg}?dev=ios#l1`);await p.waitForTimeout(2500);const vis=s=>p.evaluate(s=>!![...document.querySelectorAll(s)].find(x=>x.offsetParent),s);if(await vis('#go')){await p.click('#go');await p.waitForTimeout(1200)}
 for(let i=0;i<6&&!(await vis('#mic'));i++){const n=await p.$('#nx');if(n&&await n.isVisible())await n.click();await p.waitForTimeout(800)}
 const ch=p.locator('.ch[data-ch="2"]:visible').first();const want=(await ch.locator('.che').innerText()).trim();await ch.click();await p.waitForTimeout(1500);const l0=loads;
 for(let i=0;i<3;i++){await p.evaluate(()=>window.__SAY.push('banana telephone'));const B=p.locator(i?'#again:visible':'#mic:visible').first();await B.click();await p.waitForTimeout(4000)}
 const r=await p.evaluate(()=>((document.querySelector('#res')||{}).innerText||'').trim());
 R(loads-l0===3,lang,'three wrong answers: three reloads',loads-l0);
 R(await vis('#later'),lang,'after the third try "Practise later" is offered',r.slice(0,80));
 const onIdx=await p.evaluate(()=>{const e=[...document.querySelectorAll('.ch.on')].find(x=>x.offsetParent);return e?e.dataset.ch:null});R(onIdx==='2',lang,'the chosen answer is still selected after the reloads',want+' / selected '+onIdx);
 R(!errs.length,lang,'no page errors',errs.join(';').slice(0,120));await c.close()}
// Jamie 21:02 fault injection: progress write fails; tries write fails; builder taps kept
const open1=async(p,pg)=>{await p.goto(`http://localhost:${PORT}${pg}?dev=ios#l1`);await p.waitForTimeout(2500);const vis=s=>p.evaluate(s=>!![...document.querySelectorAll(s)].find(x=>x.offsetParent),s);if(await vis('#go')){await p.click('#go');await p.waitForTimeout(1200)}
 for(let i=0;i<6&&!(await vis('#mic'));i++){const n=await p.$('#nx');if(n&&await n.isVisible())await n.click();await p.waitForTimeout(800)}return vis};
const markOf=p=>p.evaluate(()=>(document.querySelector('.card .mute')||{}).textContent||'');const resOf=p=>p.evaluate(()=>((document.querySelector('#res')||{}).innerText||'').trim());
for(const [lang,pg] of [['en','/education/uk-b1-speaking/'],['zh','/education/zh/uk-b1-speaking/']]){
 {const c=await b.newContext({viewport:{width:390,height:844}});const p=await c.newPage();let loads=0;p.on('load',()=>loads++);const errs=[];p.on('pageerror',e=>errs.push(String(e)));await open1(p,pg);
  await p.evaluate(()=>window.__SAY.push('banana telephone'));await p.locator('#mic:visible').first().click();await p.waitForTimeout(4000);
  const t=((await resOf(p)).match(/(?:Try|可以咁答)[:：]\s*(.+?)\s*🔊/)||[])[1];await p.evaluate(t=>window.__SAY.push(t),t);await p.locator('#again:visible').first().click();await p.waitForTimeout(4000);
  await p.locator('#nx:visible').first().click();await p.waitForTimeout(1500);const m2=await markOf(p);
  await p.evaluate(()=>{const o=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(this===localStorage)throw new Error('QuotaExceededError');return o.call(this,k,v)}});
  const l0=loads;await p.evaluate(()=>window.__SAY.push('banana telephone'));await p.locator('#mic:visible').first().click();await p.waitForTimeout(4000);
  const m3=await markOf(p),r3=await resOf(p);R(loads>l0&&m3===m2&&/2\//.test(m3)&&r3.length>10,lang,'progress write fails on question 2: reload still lands on question 2 with its feedback',m2+' -> '+m3);
  R(!errs.length,lang,'no page errors (progress write fails)',errs.join(';').slice(0,120));await c.close()}
 {const c=await b.newContext({viewport:{width:390,height:844}});const p=await c.newPage();await p.addInitScript(()=>{const o=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(this===sessionStorage&&k==='jb1_tries')throw new Error('QuotaExceededError');return o.call(this,k,v)}});
  let loads=0;p.on('load',()=>loads++);const vis=await open1(p,pg);const l0=loads;
  for(let i=0;i<3;i++){await p.evaluate(()=>window.__SAY.push('banana telephone'));await p.locator(i?'#again:visible':'#mic:visible').first().click();await p.waitForTimeout(4000)}
  R(loads-l0===3&&await vis('#later'),lang,'tries write fails: three reloads and "Practise later" still offered',loads-l0);await c.close()}
 {const c=await b.newContext({viewport:{width:390,height:844}});const p=await c.newPage();let loads=0;p.on('load',()=>loads++);await open1(p,pg);
  await p.evaluate(()=>{const d=[...document.querySelectorAll('details')].find(x=>x.querySelector('.chip'));if(d)d.open=true});await p.waitForTimeout(300);const chips=p.locator('.chip:visible');const n=await chips.count();if(n>1){await chips.nth(1).click();await p.waitForTimeout(300)}
  const onBefore=await p.evaluate(()=>[...document.querySelectorAll('.chip.on')].map(x=>x.dataset.g+':'+x.dataset.i).join(','));const mine=await p.evaluate(()=>((document.querySelector('#mine')||{}).innerText||'').trim());
  const l0=loads;await p.evaluate(()=>window.__SAY.push('banana telephone'));await p.locator('#mic:visible').first().click();await p.waitForTimeout(4000);
  const onAfter=await p.evaluate(()=>[...document.querySelectorAll('.chip.on')].map(x=>x.dataset.g+':'+x.dataset.i).join(','));const mine2=await p.evaluate(()=>((document.querySelector('#mine')||{}).innerText||'').trim());
  R(loads>l0&&onBefore&&onBefore===onAfter&&mine===mine2,lang,'builder taps and the built sentence are kept through the reload',onBefore+' -> '+onAfter+' | '+mine2.slice(-40));await c.close()}}
console.log(f?'FAILS '+f:'ALL OK');await b.close()})();
