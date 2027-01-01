// Listen while the mic is open: iPhone holds the sound and says so (no abort, no play); Android/desktop close the mic and play.
const {chromium}=require('playwright');(async()=>{const b=await chromium.launch();let f=0;
for(const dev of ['ios','android'])for(const lang of ['en','zh']){const c=await b.newContext({viewport:{width:390,height:844}});const p=await c.newPage();
 await p.addInitScript(()=>{window.__plays=0;const P=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(){window.__plays++;return P.call(this)};window.__tts=0;try{const S=speechSynthesis.speak.bind(speechSynthesis);speechSynthesis.speak=u=>{window.__tts++;return S(u)}}catch(e){}});
 await p.goto(`http://localhost:8794/lab/b1-speak/?dev=${dev}&fresh=1&lang=${lang}#l1`);await p.waitForTimeout(2500);
 const vis=s=>p.evaluate(s=>{const e=[...document.querySelectorAll(s)].find(x=>x.offsetParent);return !!e},s);
 if(await vis('#go')){await p.click('#go');await p.waitForTimeout(1200)}
 for(let i=0;i<6&&!(await vis('#mic'));i++){const n=await p.$('#nx');if(n&&await n.isVisible())await n.click();await p.waitForTimeout(800)}
 await p.evaluate(()=>window.__SRHOLD=true);const m=p.locator('#mic:visible').first();await m.scrollIntoViewIfNeeded();await m.click();await p.waitForTimeout(700);
 const before=await p.evaluate(()=>({plays:window.__plays,tts:window.__tts,on:!!window.__srOn}));
 const L=p.locator('#play:visible, #playa:visible, #hearq:visible').first();await L.click();await p.waitForTimeout(900);
 const mid=await p.evaluate(()=>({plays:window.__plays,tts:window.__tts,on:!!window.__srOn,note:(document.getElementById('practiceAudioNotice')||{}).textContent||''}));
 let ok;if(dev==='ios')ok=before.on&&mid.on&&mid.plays===before.plays&&mid.tts===before.tts&&/Finish speaking|講完先/.test(mid.note);
 else ok=before.on&&!mid.on&&(mid.plays>before.plays||mid.tts>before.tts);
 // then finish speaking and Listen works
 if(dev==='ios'){const m2=p.locator('#mic:visible').first();if(await m2.count())await m2.click().catch(()=>{});await p.waitForTimeout(1500);}await p.evaluate(()=>window.__SRHOLD=false);
 const b2=await p.evaluate(()=>({plays:window.__plays,tts:window.__tts,on:!!window.__srOn}));const L2=p.locator('#play:visible, #playa:visible, #hearq:visible').first();if(await L2.count())await L2.click();await p.waitForTimeout(900);
 const after=await p.evaluate(()=>({plays:window.__plays,tts:window.__tts,errs:window.__errs}));const ok2=!b2.on&&(after.plays>b2.plays||after.tts>b2.tts)&&!after.errs.length;
 if(!ok||!ok2)f++;console.log((ok&&ok2)?'ok':'FAIL',dev,lang,JSON.stringify({before,mid,b2,after}));await c.close()}
console.log(f?'FAILS '+f:'ALL OK');await b.close()})();
