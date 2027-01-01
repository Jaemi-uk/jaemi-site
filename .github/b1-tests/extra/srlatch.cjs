// Stopping latch (Jamie 1 Jan 07:24): after our own close, or a network error, sound waits for the recogniser's real end.
// If the end never comes: no autoplay; the learner's next tap after 6 s plays; speaking again still works.
const {chromium}=require('playwright');const PORT=process.env.PORT||8797;(async()=>{const b=await chromium.launch();let f=0;const R=(ok,...a)=>{if(!ok)f++;console.log(ok?'ok':'FAIL',...a)};
for(const lang of ['en','zh'])for(const mode of ['close','network','neverend']){const c=await b.newContext({viewport:{width:390,height:844}});const p=await c.newPage();const errs=[];p.on('pageerror',e=>errs.push(String(e)));
 await p.addInitScript(()=>{window.__plays=0;const P=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(){window.__plays++;return P.call(this)};window.__tts=0;try{const S=speechSynthesis.speak.bind(speechSynthesis);speechSynthesis.speak=u=>{window.__tts++;return S(u)}}catch(e){}});
 await p.goto(`http://localhost:${PORT}/lab/b1-speak/?dev=ios&fresh=1&lang=${lang}#l1`);await p.waitForTimeout(2500);
 const vis=s=>p.evaluate(s=>!![...document.querySelectorAll(s)].find(x=>x.offsetParent),s);
 if(await vis('#go')){await p.click('#go');await p.waitForTimeout(1200)}
 for(let i=0;i<6&&!(await vis('#mic'));i++){const n=await p.$('#nx');if(n&&await n.isVisible())await n.click();await p.waitForTimeout(800)}
 const snd=()=>p.evaluate(()=>window.__plays+window.__tts);const note=()=>p.evaluate(()=>(document.getElementById('practiceAudioNotice')||{}).textContent||'');
 const tapL=async()=>{const L=p.locator('#play:visible, #playa:visible, #hearq:visible').first();await L.click();await p.waitForTimeout(900)};
 await p.evaluate(m=>{window.__SRNOEND=true;if(m==='network')window.__SAYERR='network';else window.__SRHOLD=true},mode);
 await p.locator('#mic:visible').first().click();await p.waitForTimeout(700);
 if(mode!=='network')await p.evaluate(()=>window.__closeMic());await p.waitForTimeout(900);
 const s0=await snd();await tapL();const s1=await snd();const n1=await note();
 R(s1===s0&&/Finish speaking|講完先/.test(n1),lang,mode,'Listen held while the stopped recogniser has not ended',s0,s1,n1.slice(0,40));
 if(mode==='neverend'){await p.waitForTimeout(6500);const s2=await snd();R(s2===s1,lang,mode,'nothing plays by itself while waiting');await tapL();const s3=await snd();const rb=await p.evaluate(()=>{const b=document.getElementById('sndreset');return b&&b.offsetParent?b.innerText:''});
  R(s3===s2&&/Reset sound|重設聲音/.test(rb),lang,mode,'after 6 s a tap still plays nothing and offers Reset sound',s2,s3,rb);
  const pos0=await p.evaluate(()=>{const r=JSON.parse(localStorage.getItem('jb1_prog')).lessons.l1.resume;return r&&[r.stage,r.idx]});
  await p.evaluate(()=>history.replaceState(null,'',location.pathname+location.hash));const t0=await p.evaluate(()=>{window.__mark=1;return 1});await p.evaluate(()=>document.getElementById('sndreset').click());await p.waitForTimeout(3500);R(await p.evaluate(()=>!window.__mark),lang,mode,'Reset sound reloads the page');
  const pos1=await p.evaluate(()=>{const r=JSON.parse(localStorage.getItem('jb1_prog')).lessons.l1.resume;return r&&[r.stage,r.idx]});
  const s4=await snd();await tapL();const s5=await snd();R(JSON.stringify(pos0)===JSON.stringify(pos1)&&pos1&&s5>s4,lang,mode,'Reset reloads at the same question and Listen plays',JSON.stringify(pos0),JSON.stringify(pos1),s4,s5)}
 else{await p.evaluate(()=>window.__srEndNow());await p.waitForTimeout(300);const s2=await snd();R(s2===s1,lang,mode,'real end alone plays nothing');await tapL();const s3=await snd();R(s3>s2,lang,mode,'after the real end, a tap plays once',s2,s3)}
 // speaking again still works
 await p.evaluate(()=>{window.__SRHOLD=false;window.__SRNOEND=false;window.__srStarts=0});const m=p.locator('#mic:visible, #again:visible').first();if(await m.count()){await m.click();await p.waitForTimeout(1200)}
 const st=await p.evaluate(()=>window.__srStarts||0);R(st>=1&&!errs.length,lang,mode,'learner can speak again, no page errors',st,errs.join(';').slice(0,150));await c.close()}
console.log(f?'FAILS '+f:'ALL OK');await b.close()})();
