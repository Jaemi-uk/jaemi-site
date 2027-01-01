// One gate for every recognition start (Jamie 1 Jan 08:56). On iPhone, after a network error with no real end, the enabled
// Retry button must make NO second recogniser until the old one has really ended, then exactly one. A missing end offers
// Reset sound after 6 s (same question after reload). If start() throws before capture, nothing is latched and Retry works at once.
// The same gate covers "Test speaking" in Settings and the mock's mic check. Uses the real buttons, no paid calls.
const {chromium}=require('playwright');const PORT=process.env.PORT||8802,PG=process.env.PAGE||'/lab/b1-speak/';(async()=>{const b=await chromium.launch();let f=0;const R=(ok,...a)=>{if(!ok)f++;console.log(ok?'ok':'FAIL',...a)};
const N=p=>p.evaluate(()=>({made:(window.__srAll||[]).length,starts:window.__srStarts||0,stop:window.__srStopN?window.__srStopN():-1,note:((document.getElementById('practiceAudioNotice')||{}).textContent||'').slice(0,60),reset:!!(document.getElementById('sndreset')||{}).offsetParent}));
async function lesson(c,lang,extra=''){const p=await c.newPage();p.__errs=[];p.on('pageerror',e=>p.__errs.push(String(e)));
 await p.goto(`http://localhost:${PORT}${PG}?dev=ios&fresh=1&lang=${lang}${extra}#l1`);await p.waitForTimeout(2500);
 const vis=s=>p.evaluate(s=>!![...document.querySelectorAll(s)].find(x=>x.offsetParent),s);
 if(await vis('#go')){await p.click('#go');await p.waitForTimeout(1200)}
 for(let i=0;i<6&&!(await vis('#mic'));i++){const n=await p.$('#nx');if(n&&await n.isVisible())await n.click();await p.waitForTimeout(800)}
 return p}
const mic=p=>p.locator('#mic:visible').first();
const wait=/Just a moment|請等一等/;
for(const lang of ['en','zh']){
 // 1. network error, no end, then the real Retry tap
 {const c=await b.newContext({viewport:{width:390,height:844}});const p=await lesson(c,lang);
  await p.evaluate(()=>{window.__srAll=[];window.__srStarts=0;window.__SRNOEND=true;window.__SAYERR='network'});
  await mic(p).click();await p.waitForTimeout(1600);
  const en=await mic(p).isEnabled();const a=await N(p);R(en&&a.made===1&&a.stop===1,lang,'network: Retry is enabled while the old recogniser is still stopping',JSON.stringify(a));
  await mic(p).click();await p.waitForTimeout(700);const b1=await N(p);R(b1.made===1&&b1.starts===1&&wait.test(b1.note),lang,'network: real Retry tap makes NO new recogniser before the old end',JSON.stringify(b1));
  await mic(p).click();await mic(p).click();await p.waitForTimeout(500);const b2=await N(p);R(b2.made===1,lang,'network: repeated taps still none',b2.made);
  await p.evaluate(()=>window.__srEndNow());await p.waitForTimeout(300);const c0=await N(p);R(c0.stop===0&&c0.made===1,lang,'network: the real end frees the latch and starts nothing',JSON.stringify(c0));
  await p.evaluate(()=>{window.__SRNOEND=false});await mic(p).click();await p.waitForTimeout(1500);const c1=await N(p);R(c1.made===2&&c1.starts===2,lang,'network: after the real end, Retry makes exactly one',JSON.stringify(c1));
  R(!p.__errs.length,lang,'network: no page errors',p.__errs.join(';').slice(0,150));await c.close()}
 // 2. the end never comes: Reset sound after 6 s, same question after reload
 {const c=await b.newContext({viewport:{width:390,height:844}});const p=await lesson(c,lang);
  await p.evaluate(()=>{window.__srAll=[];window.__srStarts=0;window.__SRNOEND=true;window.__SAYERR='network'});
  await mic(p).click();await p.waitForTimeout(1600);await p.waitForTimeout(6500);
  await mic(p).click();await p.waitForTimeout(700);const a=await N(p);R(a.made===1&&a.reset,lang,'no end: after 6 s Retry makes none and offers Reset sound',JSON.stringify(a));
  const pos=()=>p.evaluate(()=>{const r=JSON.parse(localStorage.getItem('jb1_prog')).lessons.l1.resume;return JSON.stringify(r&&[r.stage,r.idx])});const p0=await pos();
  await p.evaluate(()=>{history.replaceState(null,'',location.pathname+location.hash);window.__mark=1});await p.locator('#sndreset').click({timeout:3000});/* a real tap: the button must take pointer events */await p.waitForTimeout(3500);
  const p1=await pos();R(await p.evaluate(()=>!window.__mark)&&p0===p1,lang,'no end: Reset reloads at the same question',p0,p1);
  const vis=s=>p.evaluate(s=>!![...document.querySelectorAll(s)].find(x=>x.offsetParent),s);for(let i=0;i<6&&!(await vis('#mic'));i++){const n=await p.$('#nx');if(n&&await n.isVisible())await n.click();await p.waitForTimeout(800)}
  await p.evaluate(()=>{window.__srAll=[];window.__srStarts=0});await mic(p).click();await p.waitForTimeout(1500);const d=await N(p);R(d.made===1&&d.starts===1,lang,'no end: after reset, speaking makes exactly one',JSON.stringify(d));await c.close()}
 // 3. start() throws before capture: nothing latched, Retry works at once
 {const c=await b.newContext({viewport:{width:390,height:844}});const p=await lesson(c,lang);
  await p.evaluate(()=>{window.__srAll=[];window.__srStarts=0;window.__SRTHROW=1});
  await mic(p).click();await p.waitForTimeout(400);const a=await N(p);const en=await mic(p).isEnabled();
  R(a.made===1&&a.stop===0&&en&&await p.evaluate(()=>window.__srThrown===1),lang,'throw: nothing latched, Retry enabled at once',JSON.stringify(a),en);
  await mic(p).click();await p.waitForTimeout(1500);const b1=await N(p);R(b1.made===2&&b1.starts===1,lang,'throw: Retry makes exactly one that really starts',JSON.stringify(b1));
  R(!p.__errs.length,lang,'throw: no page errors',p.__errs.join(';').slice(0,150));await c.close()}
 // 4. Settings "Test speaking" goes through the same gate
 {const c=await b.newContext({viewport:{width:390,height:844}});const p=await lesson(c,lang);
  await p.evaluate(()=>{window.__srAll=[];window.__srStarts=0;window.__SRNOEND=true;window.__SAYERR='network'});await mic(p).click();await p.waitForTimeout(1600);
  await p.evaluate(()=>settingsSheet());await p.waitForTimeout(800);const sm=p.locator('.sheet.set #smic');const has=await sm.count();
  if(has){await sm.click();await p.waitForTimeout(700)}const a=await N(p);R(has&&a.made===1&&wait.test(a.note),lang,'settings: Test speaking makes none while stopping',has,JSON.stringify(a));
  await p.evaluate(()=>{window.__srEndNow();window.__SRNOEND=false});await p.waitForTimeout(300);if(has){await sm.click();await p.waitForTimeout(1500)}const b1=await N(p);R(b1.made===2,lang,'settings: after the real end, exactly one',JSON.stringify(b1));await c.close()}
 // 5. the mock's mic check (Start) goes through the same gate, and costs nothing
 {const c=await b.newContext({viewport:{width:390,height:844}});const p=await lesson(c,lang,'&check=1');
  await p.evaluate(()=>{window.__srAll=[];window.__srStarts=0;window.__SRNOEND=true;window.__SAYERR='network'});await mic(p).click();await p.waitForTimeout(1600);
  await p.evaluate(()=>{location.hash='#mock'});await p.waitForTimeout(2500);const go=p.locator('#go');const has=await go.count()&&await go.isEnabled();
  if(has){await go.click();await p.waitForTimeout(1500)}const a=await N(p);const st=await p.evaluate(()=>({mk:!!document.querySelector('#mk'),go:!!document.querySelector('#go')&&!document.querySelector('#go').disabled&&!document.querySelector('#go').dataset.busy,starts:window.__mockStarts||0}));
  R(has&&a.made===1&&wait.test(a.note)&&!st.mk&&st.go,lang,'mock: Start makes no mic-check recogniser while stopping, stays on the start screen, Start unlocked',has,JSON.stringify(a),JSON.stringify(st));
  await p.evaluate(()=>{window.__srEndNow();window.__SRNOEND=false});await p.waitForTimeout(300);if(has){await go.click();await p.waitForTimeout(2500)}const b1=await N(p);R(b1.made===2,lang,'mock: after the real end, Start makes exactly one mic-check recogniser',JSON.stringify(b1));await c.close()}
}
console.log(f?'FAILS '+f:'ALL OK');await b.close()})();
