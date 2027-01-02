// Page checks for Jamie's 12:03 group 5 on the REAL lab page with ?engine=1 (Chromium, fake mic, fake transcriber, fake payments).
// Needs test/engserve.cjs running twice: PORT=8871 (normal) and PORT=8872 NOSRFAKE=1 (no fake recogniser).
// Cases: iPhone with NO speech recogniser still answers by recording; English/Chinese button labels; leaving the page (hidden)
// during an answer restores the button and an old 45 s timer never stops the next answer; a tap while a line plays does not
// stop or replace it; stable answer ids (route + button position + session, no counter).
'use strict';
const pw=require('playwright');
const BASE=process.env.BASE||'http://localhost:8871',NOSR=process.env.NOSR||'http://localhost:8872',LONG=process.env.LONG!=='0';
let bad=0;const ok=(n,c,x='')=>{if(!c)bad++;console.log((c?'ok  ':'FAIL')+' '+n+(x?' - '+x:''))};
async function open(b,base,lang,init){const ctx=await b.newContext({...pw.devices['iPhone 13']});await ctx.grantPermissions(['microphone']);const pg=await ctx.newPage();const errs=[];pg.on('pageerror',e=>errs.push(e.message));
 if(init)await pg.addInitScript(init);
 await pg.goto(base+`/lab/b1-speak/?engine=1&dev=ios&fresh=1&lang=${lang}#l1`);await pg.waitForTimeout(1500);
 for(let i=0;i<40;i++){if(await pg.evaluate(()=>{const e=document.querySelector('#mic');return !!(e&&e.getClientRects().length&&!e.disabled)}))break;
  await pg.evaluate(()=>{for(const s of ['#go','#nx','#tnx']){const e=document.querySelector(s);if(e&&e.getClientRects().length&&!e.disabled){e.click();return}}});await pg.waitForTimeout(500)}
 return{pg,ctx,errs}}
const st=pg=>pg.evaluate(()=>window.__eng?window.__eng.c.state:'none');
async function waitFor(pg,f,ms=8000){const t=Date.now();while(Date.now()-t<ms){if(await pg.evaluate(f))return true;await pg.waitForTimeout(100)}return false}
(async()=>{const b=await pw.chromium.launch({args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--autoplay-policy=no-user-gesture-required']});
 // A. iPhone without any speech recogniser: recording route still answers (no "this browser can't hear you")
 {const {pg,ctx,errs}=await open(b,NOSR,'en',()=>{Object.defineProperty(window,'SpeechRecognition',{value:undefined,configurable:true});Object.defineProperty(window,'webkitSpeechRecognition',{value:undefined,configurable:true});window.__NOAUTOTAP=1});
  const hasMic=await pg.evaluate(()=>!!document.querySelector('#mic'));ok('A iPhone with no recogniser: the answer button is there',hasMic);
  await pg.evaluate(()=>window.__SAY&&window.__SAY.push('I usually go by bus.'));await pg.click('#mic');await waitFor(pg,()=>window.__eng.c.state==='recording');
  const lab=await pg.textContent('#mic');ok('A English label while recording',/Tap when you finish/.test(lab)&&!/[\u4e00-\u9fff]/.test(lab),lab);
  await pg.waitForTimeout(900);await pg.click('#mic');await waitFor(pg,()=>window.__STT_LOG&&window.__STT_LOG.length>0);
  const log=await pg.evaluate(()=>window.__STT_LOG);ok('A the recording is made and sent once',log.length===1&&log[0].bytes>1000,JSON.stringify(log));
  const id=log[0]&&log[0].id||'';ok('A answer id: route + button position + session + a fresh token for this capture',/^#l1\|mic-\d+\|[a-z0-9]{6,10}~[0-9a-z]{12}:1$/.test(id),id);
  ok('A no page errors',!errs.length,errs.join(' | '));await ctx.close()}
 // B. Chinese labels
 {const {pg,ctx}=await open(b,BASE,'zh',()=>{window.__NOAUTOTAP=1});await pg.click('#mic');await waitFor(pg,()=>window.__eng.c.state==='recording');const lab=await pg.textContent('#mic');ok('B Chinese label while recording',/講完撳我/.test(lab),lab);
  await pg.click('#mic');await pg.waitForTimeout(800);await ctx.close()}
 // C. hidden mid-answer: button restored; old timer never stops the next answer
 {const {pg,ctx,errs}=await open(b,BASE,'en',()=>{window.__NOAUTOTAP=1});const t0=Date.now();await pg.click('#mic');await waitFor(pg,()=>window.__eng.c.state==='recording');
  await pg.waitForTimeout(1000);await pg.evaluate(()=>{Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'))});await pg.waitForTimeout(300);
  const after=await pg.evaluate(()=>{const e=document.querySelector('#mic');return{t:e&&e.textContent,d:e&&e.disabled,s:window.__eng.c.state}});
  ok('C leaving the page mid-answer: mic released and the button is back',after.s==='idle'&&!after.d&&!/■|…/.test(after.t||''),JSON.stringify(after));
  await pg.evaluate(()=>{Object.defineProperty(document,'hidden',{value:false,configurable:true});document.dispatchEvent(new Event('visibilitychange'))});
  await pg.waitForTimeout(4000);await pg.click('#mic');await waitFor(pg,()=>window.__eng.c.state==='recording');const t1=Date.now();
  if(LONG){const wait=Math.max(0,47000-(Date.now()-t0));await pg.waitForTimeout(wait);const s=await st(pg);ok('C the first answer\'s 45 s timer does not stop the second answer',s==='recording'&&Date.now()-t1<44000,`state ${s} at ${Math.round((Date.now()-t0)/1000)} s after the first press, ${Math.round((Date.now()-t1)/1000)} s into the second`)}
  await pg.evaluate(()=>{const e=document.querySelector('#mic');e&&e.click()});await pg.waitForTimeout(800);ok('C no page errors',!errs.length,errs.join(' | '));await ctx.close()}
 // D. a tap while a line plays never stops or replaces it
 {const {pg,ctx}=await open(b,BASE,'en');const btn=await pg.evaluate(()=>{const e=document.querySelector('#play,#quickListen,[data-tx]');if(!e)return '';e.click();return e.id||e.getAttribute('data-tx')||'x'});
  const playing=await waitFor(pg,()=>{const a=window.__eng.player.el;return !a.paused&&a.currentTime>0.1},6000);const src=await pg.evaluate(()=>window.__eng.player.el.src);
  await pg.mouse.click(5,5);await pg.evaluate(()=>document.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true})));await pg.waitForTimeout(400);
  const still=await pg.evaluate(()=>{const a=window.__eng.player.el;return{p:!a.paused,src:a.src}});
  ok('D a tap while a line plays: it keeps playing, same clip',playing&&still.p&&still.src===src,`button ${btn}, playing ${playing}, still ${still.p}`);await ctx.close()}
 await b.close();console.log(bad?`FAIL ${bad}`:'ALL OK');process.exit(bad?1:0)})().catch(e=>{console.log('CRASH',e.message);process.exit(2)});
