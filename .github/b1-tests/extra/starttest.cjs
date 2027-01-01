// Mock Start: double tap, cancel then retry, denied mic then retry, a late Start error while a mock is already live.
const {chromium}=require('playwright');(async()=>{const b=await chromium.launch();let f=0;const R=(ok,...a)=>{const j=a[a.length-1];try{if(JSON.stringify(j).includes('"errs":')&&/"errs":[1-9]/.test(j))ok=false}catch(e){}if(!ok)f++;console.log(ok?'ok':'FAIL',...a)};
const gumInit=()=>{window.__gumDeny=false;try{Object.defineProperty(navigator,'mediaDevices',{value:{enumerateDevices:async()=>[],getUserMedia:async()=>{await new Promise(r=>setTimeout(r,400));if(window.__gumDeny){const e=new Error('denied');e.name='NotAllowedError';throw e}return {getAudioTracks:()=>[{readyState:'live',stop(){}}],getTracks:()=>[{stop(){}}]}}},configurable:true})}catch(e){}};
async function page(dev){const c=await b.newContext({viewport:dev==='desk'?{width:1280,height:800}:{width:390,height:844}});const p=await c.newPage();await p.addInitScript(gumInit);
 await p.goto(`http://localhost:8790/lab/b1-speak/?dev=${dev}&lang=en&check=1#mock`);await p.waitForFunction(()=>{const g=document.querySelector('#go');return g&&!g.disabled},null,{timeout:15000});return {c,p}}
async function complete(p){for(let i=0;i<30;i++){const st=await p.evaluate(()=>{const v=s=>{const e=document.querySelector(s);return e&&!e.hidden&&e.offsetParent!==null&&!e.disabled};return !document.querySelector('.sheet.chk')?'gone':v('#chkgo')?'go':v('#chkyes')?'yes':(v('#chkmic')&&!document.querySelector('#chkout').textContent)?'mic':v('#chkplay')&&!window.__pl?(window.__pl=1,'play'):'wait'});
  if(st==='gone')return false;if(st==='go'){await p.click('#chkgo');return true}if(st==='mic'){await p.evaluate(()=>window.__SAY.push("Hello, I'm ready to start."));await p.click('#chkmic');await p.waitForTimeout(1500)}if(st==='yes'){await p.click('#chkyes');continue}if(st==='wait'){await p.waitForTimeout(700);continue}if(st==='play'){await p.click('#chkplay');await p.waitForTimeout(2500)}}return false}
const S=p=>p.evaluate(()=>({calls:(window.__calls||[]).filter(x=>!/^content/.test(x)).join(','),starts:(window.__calls||[]).filter(x=>x==='start').length,sheets:document.querySelectorAll('.sheet.chk').length,mocking:document.body.classList.contains('mocking'),go:(()=>{const g=document.querySelector('#go');return g?(g.disabled?'locked':'open'):'none'})(),aist:((document.querySelector('#aist')||{}).textContent||'').slice(0,90),errs:(window.__errs||[]).length,ran:window.__RAN||0}));
for(const dev of ['ios','android','desk']){
 // 1 double tap (dblclick and two taps 300 ms apart)
 for(const mode of ['dblclick','twoTaps300']){const {c,p}=await page(dev);if(mode==='dblclick')await p.dblclick('#go');else{await p.click('#go');await p.waitForTimeout(300);await p.click('#go',{force:true}).catch(()=>{})}
  await p.waitForTimeout(2000);const s0=await S(p);await complete(p);await p.waitForTimeout(2500);const s1=await S(p);R(s0.sheets<=1&&s0.go==='locked'&&s1.starts===1&&s1.mocking,dev,'double tap',mode,JSON.stringify({s0,s1}));await c.close()}
 // 2 cancel, then retry
 {const {c,p}=await page(dev);await p.click('#go');await p.waitForSelector('#chkx',{timeout:10000});const s0=await S(p);await p.click('#chkx');await p.waitForTimeout(500);const s1=await S(p);
  await p.click('#go');await p.waitForTimeout(1500);await p.evaluate(()=>window.__pl=0);await complete(p);await p.waitForTimeout(2500);const s2=await S(p);
  R(s0.go==='locked'&&s1.go==='open'&&s1.starts===0&&s2.starts===1&&s2.mocking,dev,'cancel then retry',JSON.stringify({s0,s1,s2}));await c.close()}
 // 3 denied mic, then retry
 {const {c,p}=await page(dev);await p.evaluate(d=>{if(d==='ios')window.__SAYERR='not-allowed';else window.__gumDeny=true},dev);await p.click('#go');await p.waitForTimeout(2500);const s1=await S(p);
  await p.evaluate(()=>{window.__gumDeny=false;window.__SAYERR=null});await p.click('#go');await p.waitForTimeout(1500);await complete(p);await p.waitForTimeout(2500);const s2=await S(p);
  R(s1.go==='open'&&s1.starts===0&&s1.sheets===0&&/microphone/i.test(s1.aist)&&s2.starts===1&&s2.mocking,dev,'denied then retry',JSON.stringify({s1,s2}));await c.close()}
 // 4 late Start error (today's mock done, 429) while a mock is already live: nothing changes
 {const {c,p}=await page(dev);await p.evaluate(()=>{window.__START_IMPL=async()=>{await new Promise(r=>setTimeout(r,300));document.body.classList.add('mocking');const e=new Error("You've done today's mock");e.code='mocks_today';e.status=429;throw e}});
  await p.click('#go');await p.waitForTimeout(1500);await complete(p);await p.waitForTimeout(1500);const s=await S(p);const busy=await p.evaluate(()=>{const g=document.querySelector('#go');return g?!!g.dataset.busy:null});
  R(s.starts===1&&!/today|⚠️/.test(s.aist)&&busy!==true,dev,'late 429 while live ignored',JSON.stringify(s));await c.close()}
 // 5 same 429 with no mock live: the learner's own message shows, Start comes back
 {const {c,p}=await page(dev);await p.evaluate(()=>{window.__START_IMPL=async()=>{const e=new Error("You've done today's mock");e.code='mocks_today';e.status=429;throw e}});
  await p.click('#go');await p.waitForTimeout(1500);await complete(p);await p.waitForTimeout(1500);const s=await S(p);R(s.starts===1&&!s.mocking&&s.aist.length>0,dev,'429 with nothing live shows a message',JSON.stringify(s));await c.close()}
}
// 6 iPhone mic check ends without a confirmed start (error other than our abort) = no mic, nothing counted
{const {c,p}=await page('ios');await p.evaluate(()=>window.__SAYERR='network');await p.click('#go');await p.waitForTimeout(2500);const s=await S(p);R(s.starts===0&&s.sheets===0&&s.go==='open',"ios mic check without confirmed start = nomic",JSON.stringify(s));await c.close()}

// 7 switch flips to without-speaking while a start is in flight: the accepted start is given back, no mock runs
for(const dev of ['ios','desk']){const {c,p}=await page(dev);await p.evaluate(()=>{window.__START_IMPL=async()=>{await new Promise(r=>setTimeout(r,500));window.__setLO(true);return {ok:true}}});
 await p.click('#go');await p.waitForTimeout(1500);await complete(p);await p.waitForTimeout(2500);const s=await S(p);const calls=await p.evaluate(()=>window.__calls.join(','));
 R(s.starts===1&&/cancel switch/.test(calls)&&!s.mocking,dev,'flip during start: given back, no mock',JSON.stringify({s,calls}));await c.close()}
console.log(f?'FAILS '+f:'ALL OK');await b.close()})();
