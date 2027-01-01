// Computer mic help (Jaemi 1 Jan 23:32): each getUserMedia failure gets its own message, with steps for the browser in use; a stale chosen
// mic falls back to the default; a blocked mic starts no recogniser (so no "Sound needs a quick reset"); the notice sits above an open sheet.
const {chromium}=require('playwright');const PORT=process.env.PORT||8811;let f=0;const R=(ok,...m)=>{if(!ok)f++;console.log(ok?'ok':'FAIL',...m)};
const SAF='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15';
const CHR='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
(async()=>{const b=await chromium.launch();
const run=async(pg,ua,mode,check)=>{const c=await b.newContext({viewport:{width:1280,height:900},userAgent:ua});const p=await c.newPage();
 await p.addInitScript(mode=>{window.__gum=[];window.__srNew=0;const ok={getAudioTracks:()=>[{readyState:'live',stop(){},getSettings:()=>({deviceId:'d1'})}],getTracks:()=>[{stop(){}}]};
  Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{enumerateDevices:async()=>[{kind:'audioinput',deviceId:'d1',label:mode==='ok'?'MacBook Microphone':''}],
   getUserMedia:async c=>{const id=c.audio&&c.audio.deviceId&&c.audio.deviceId.exact;window.__gum.push(id||'default');
    if(mode==='stale'&&id)throw Object.assign(new Error('x'),{name:'OverconstrainedError'});if(mode==='blocked')throw Object.assign(new Error('x'),{name:'NotAllowedError'});
    if(mode==='none')throw Object.assign(new Error('x'),{name:'NotFoundError'});if(mode==='busy')throw Object.assign(new Error('x'),{name:'NotReadableError'});return ok}}});
  if(mode==='stale')localStorage.setItem('jb1_mic',JSON.stringify('gone-id'));
  const W=window;const patch=()=>{const S=W.webkitSpeechRecognition||W.SpeechRecognition;if(!S||S.__p)return;const P=function(){W.__srNew++;return new S()};P.__p=1;W.webkitSpeechRecognition=W.SpeechRecognition=P};document.addEventListener('DOMContentLoaded',patch);setTimeout(patch,0)},mode);
 await p.goto(`http://localhost:${PORT}${pg}#l1`);await p.waitForTimeout(2500);await check(p);await c.close()};
const sheet=async p=>{await p.evaluate(()=>window.__micHelp&&window.__micHelp());await p.waitForTimeout(1200)};const sout=p=>p.evaluate(()=>(document.querySelector('#sout')||{}).innerText||'');
for(const [lang,pg] of [['en','/education/uk-b1-speaking/'],['zh','/education/zh/uk-b1-speaking/']]){
 await run(pg,SAF,'blocked',async p=>{await sheet(p);let t=await sout(p);R(/Safari/.test(t)&&/jaemispace|localhost/.test(t)&&/(Privacy|私隱)/.test(t)&&!/address bar|網址列/.test(t),lang,'Safari blocked: Safari steps, no address-bar advice',t.slice(0,90));
  await p.click('#smic');await p.waitForTimeout(1500);t=await sout(p);const n=await p.evaluate(()=>window.__srNew);R(/Safari/.test(t)&&n===0,lang,'Safari blocked + Test: same help, no recogniser started',n);
  await p.click('#smic');await p.waitForTimeout(7000);await p.click('#smic');await p.waitForTimeout(800);const nt=await p.evaluate(()=>{const e=document.getElementById('practiceAudioNotice');return e&&!e.hidden?e.innerText:''});R(!/reset|重設/i.test(nt),lang,'no "Sound needs a quick reset" after repeated Tests',nt)});
 await run(pg,CHR,'blocked',async p=>{await sheet(p);const t=await sout(p);R(/(left of the web address|網址列左邊)/.test(t)&&/(Privacy|私隱)/.test(t),lang,'Chrome blocked: address-bar + system privacy steps',t.slice(0,90))});
 await run(pg,SAF,'none',async p=>{await sheet(p);const t=await sout(p);R(/(can't find a microphone|搵唔到咪)/.test(t),lang,'no microphone: says so',t.slice(0,70))});
 await run(pg,CHR,'busy',async p=>{await sheet(p);const t=await sout(p);R(/(Another app|另一個 app)/.test(t),lang,'mic busy: says another app is using it',t.slice(0,70))});
 await run(pg,SAF,'stale',async p=>{await sheet(p);const t=await sout(p);const g=await p.evaluate(()=>window.__gum.join(','));R(!t&&/gone-id,default/.test(g)&&!(await p.evaluate(()=>JSON.parse(localStorage.getItem('jb1_mic')||'""'))),lang,'stale chosen mic falls back to default, no error, choice forgotten',g)});
 await run(pg,SAF,'ok',async p=>{await sheet(p);const t=await sout(p),o=await p.evaluate(()=>[...document.querySelectorAll('#sdev option')].map(x=>x.textContent).join(','));R(!t&&/MacBook/.test(o),lang,'mic allowed: no message, real mic name listed',o)});
 await run(pg,SAF,'blocked',async p=>{await p.evaluate(()=>{const e=document.createElement('div');e.className='sheet';document.body.appendChild(e)});await p.evaluate(()=>{const n=document.createElement('div');n.id='practiceAudioNotice';n.textContent='x';document.body.appendChild(n)});
  const z=await p.evaluate(()=>+getComputedStyle(document.getElementById('practiceAudioNotice')).zIndex>+getComputedStyle(document.querySelector('.sheet')).zIndex);R(z,lang,'notice shows above an open sheet')})}
await b.close();console.log(f?'FAILS '+f:'ALL OK');process.exit(f?1:0)})();
