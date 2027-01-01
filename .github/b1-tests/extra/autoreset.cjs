// Route 2 backup (lab only, ?autoreset=1): on iPhone, after the learner has spoken, "next" reloads the page and lands on the next
// question (progress saved, no "welcome back" line). Off by default, never on desktop, never on the public pages.
const {chromium}=require('playwright');const PORT=process.env.PORT||8811;(async()=>{const b=await chromium.launch();let f=0;const R=(ok,...a)=>{if(!ok)f++;console.log(ok?'ok':'FAIL',...a)};
const cases=[];for(const lang of ['en','zh']){cases.push({lang,url:`/lab/b1-speak/?dev=ios&fresh=1&lang=${lang}&autoreset=1#l1`,want:true,n:'lab iPhone ?autoreset=1'});cases.push({lang,url:`/lab/b1-speak/?dev=ios&fresh=1&lang=${lang}#l1`,want:false,n:'lab iPhone, flag off'});cases.push({lang,url:`/lab/b1-speak/?fresh=1&lang=${lang}&autoreset=1#l1`,want:false,n:'lab desktop ?autoreset=1'})}
cases.push({lang:'en',url:'/education/uk-b1-speaking/?dev=ios&fresh=1&autoreset=1#l1',want:false,n:'public EN iPhone ?autoreset=1'},{lang:'zh',url:'/education/zh/uk-b1-speaking/?dev=ios&fresh=1&autoreset=1#l1',want:false,n:'public zh iPhone ?autoreset=1'});
for(const C of cases){const c=await b.newContext({viewport:{width:390,height:844}});const p=await c.newPage();const errs=[];p.on('pageerror',e=>errs.push(String(e)));let loads=0;p.on('load',()=>loads++);
 await p.goto(`http://localhost:${PORT}${C.url}`);await p.waitForTimeout(2500);
 const vis=s=>p.evaluate(s=>!![...document.querySelectorAll(s)].find(x=>x.offsetParent),s);if(await vis('#go')){await p.click('#go');await p.waitForTimeout(1200)}
 for(let i=0;i<6&&!(await vis('#mic'));i++){const n=await p.$('#nx');if(n&&await n.isVisible())await n.click();await p.waitForTimeout(800)}
 const mark=()=>p.evaluate(()=>(document.querySelector('.card .mute')||{}).textContent||'');const m0=await mark();
 await p.locator('#mic:visible').first().click();await p.waitForTimeout(3000);const l0=loads;
 for(let i=0;i<4;i++){const n=p.locator('#nx:visible').first();if(await n.count()){await n.click().catch(()=>{});break}await p.waitForTimeout(700)}
 await p.waitForTimeout(3500);const m1=await mark();const reloaded=loads>l0;const welcome=await p.evaluate(()=>/歡迎返嚟|Welcome back/.test(document.body.innerText));
 R(reloaded===C.want,C.lang,C.n,C.want?'reloads on next':'no reload',`${m0} -> ${m1}`);
 R(m1&&m1!==m0&&/2\//.test(m1),C.lang,C.n,'lands on the next question',m1);
 if(C.want)R(!welcome,C.lang,C.n,'no welcome-back line after the reset');
 R(!errs.length,C.lang,C.n,'no page errors',errs.join(';').slice(0,120));await c.close()}
console.log(f?'FAILS '+f:'ALL OK');await b.close()})();
