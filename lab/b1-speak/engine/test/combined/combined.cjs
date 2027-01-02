// Combined private build check (Jamie 2 Jan 15:00 #3): the real lab page (?engine=1) + the REAL assets/jaemi-pay.js helper,
// against api-serve.cjs (fake HTTP route with the speech route's contract). iPhone, recording route, Chromium fake mic.
// Start: PORT=8891 node api-serve.cjs  (PAID=<paid lessons file>, not in the repo). No network, no AI, no money.
'use strict';
const pw=require('playwright');const BASE=process.env.BASE||'http://localhost:8891';
let bad=0;const ok=(n,c,x='')=>{if(!c)bad++;console.log((c?'ok  ':'FAIL')+' '+n+(x?' - '+x:''))};
const FBAPP=`export const getApps=()=>window.__fbApps||[];export const getApp=()=>window.__fbApps[0];export const initializeApp=c=>{window.__fbApps=[{c}];return window.__fbApps[0]}`;
const FBAUTH=`const U={uid:'u-test',getIdToken:async()=>'idt-u-test'};const A={currentUser:U};export const getAuth=()=>A;export const onAuthStateChanged=(a,cb)=>{setTimeout(()=>cb(U),0);return()=>{}};export class GoogleAuthProvider{setCustomParameters(){}};export const signInWithPopup=async()=>({user:U});export const signOut=async()=>{}`;
const FBFS=`export const getFirestore=()=>({});export const doc=()=>({});export const getDoc=async()=>({exists:()=>false,data:()=>null});export const setDoc=async()=>{}`;
const ctl=async q=>(await fetch(BASE+'/__ctl?'+q)).json();
const speech=async()=>(await ctl('')).log.filter(e=>e.k==='speech');
async function open(b,hash='#l1'){const ctx=await b.newContext({...pw.devices['iPhone 13']});await ctx.grantPermissions(['microphone']);
 await ctx.route('https://www.gstatic.com/firebasejs/**',r=>{const u=r.request().url();r.fulfill({contentType:'text/javascript',body:/auth/.test(u)?FBAUTH:/firestore/.test(u)?FBFS:FBAPP})});
 await ctx.route(/googletagmanager|google-analytics|hubspot|hs-scripts/,r=>r.abort());
 const pg=await ctx.newPage();const errs=[];pg.on('pageerror',e=>errs.push(e.message));
 await pg.addInitScript(()=>{Object.defineProperty(window,'SpeechRecognition',{value:undefined,configurable:true});Object.defineProperty(window,'webkitSpeechRecognition',{value:undefined,configurable:true})});
 await pg.goto(BASE+'/lab/b1-speak/?engine=1&dev=ios&fresh=1&lang=en'+hash);await ready(pg);return{pg,ctx,errs}}
async function ready(pg){await pg.waitForTimeout(1200);for(let i=0;i<40;i++){if(await pg.evaluate(()=>{const e=document.querySelector('#mic');return !!(e&&e.getClientRects().length&&!e.disabled)}))return true;
 await pg.evaluate(()=>{for(const s of ['#go','#nx','#tnx']){const e=document.querySelector(s);if(e&&e.getClientRects().length&&!e.disabled){e.click();return}}});await pg.waitForTimeout(500)}return false}
async function againUI(pg){await pg.evaluate(()=>{const e=document.querySelector('#again');if(e&&e.getClientRects().length)e.click()});await ready(pg)}
async function waitFor(pg,f,ms=10000){const t=Date.now();while(Date.now()-t<ms){if(await pg.evaluate(f))return true;await pg.waitForTimeout(100)}return false}
async function answer(pg){const n=(await speech()).length;await pg.click('#mic');await waitFor(pg,()=>window.__eng&&window.__eng.c.state==='recording');
 const t=Date.now();while(Date.now()-t<12000){if((await speech()).length>n)break;await pg.waitForTimeout(150)}await waitFor(pg,()=>!['recording','releasing','transcribing','thinking','opening'].includes(window.__eng.c.state),8000);
 const log=await speech();return log.slice(n)}
(async()=>{await ctl('reset=1');const b=await pw.chromium.launch({args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--autoplay-policy=no-user-gesture-required']});
 const ids=[];
 {const {pg,ctx,errs}=await open(b);
  const helper=await pg.evaluate(()=>({speech:typeof (window.JaemiPay&&JaemiPay.speech),token:typeof (window.JaemiPay&&JaemiPay.speechToken),src:[...document.scripts].map(s=>s.src).find(s=>/jaemi-pay/.test(s))}));
  ok('A the page loads the real payments helper with speech() and speechToken()',helper.speech==='function'&&helper.token==='function'&&/v=893d4265/.test(helper.src),JSON.stringify(helper));
  let r=await answer(pg);const e=r[0]||{};ids.push(e.attempt);
  ok('A lesson answer: one real recording sent through the real helper, signed lesson token for l1, accepted',r.length===1&&e.reply==='200 text'&&e.ctx==='lesson'&&e.lesson==='l1'&&/^tok\d+$/.test(e.token||'')&&e.bytes>1000&&e.ms>500&&/audio\//.test(e.type),JSON.stringify(r));
  ok('A the page shows the answer as done (engine complete)',await pg.evaluate(()=>window.__eng.c.state)==='complete');
  // say it again on the same question
  const again=await pg.evaluate(()=>{const e=document.querySelector('#again');return !!(e&&e.getClientRects().length)});await againUI(pg);r=await answer(pg);ids.push(r[0]&&r[0].attempt);
  ok('B say it again: a distinct new capture id, accepted by the server (no 409)',again&&r.length===1&&r[0].reply==='200 text'&&r[0].attempt!==ids[0],JSON.stringify(r.map(x=>[x.attempt,x.reply])));
  // leave and come back to the same question
  await pg.evaluate(()=>{location.hash='#l2'});await pg.waitForTimeout(1200);await pg.evaluate(()=>{location.hash='#l1'});await ready(pg);r=await answer(pg);ids.push(r[0]&&r[0].attempt);
  ok('C route away and back: new id, accepted, not refused as a repeat',r.length===1&&r[0].reply==='200 text'&&!ids.slice(0,-1).includes(r[0].attempt),JSON.stringify(r.map(x=>[x.attempt,x.reply])));
  // background (hidden) then answer
  await pg.evaluate(()=>{Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'))});await pg.waitForTimeout(300);
  await pg.evaluate(()=>{Object.defineProperty(document,'hidden',{value:false,configurable:true});document.dispatchEvent(new Event('visibilitychange'))});await ready(pg);
  await againUI(pg);
  r=await answer(pg);ids.push(r[0]&&r[0].attempt);ok('D after the page was hidden: new id, accepted',r.length===1&&r[0].reply==='200 text'&&!ids.slice(0,-1).includes(r[0].attempt),JSON.stringify(r.map(x=>[x.attempt,x.reply])));
  // server says try_again: no resend of the same id; the next press is a new capture that works
  await ctl('next=try_again');await againUI(pg);r=await answer(pg);
  const st=await pg.evaluate(()=>window.__eng.c.state);ok('E server try_again: sent once, not resent, question ready again, nothing marked',r.length===1&&r[0].reply==='503 try_again'&&st==='ready',JSON.stringify(r.map(x=>[x.attempt,x.reply]))+' state '+st);
  const failed=r[0]&&r[0].attempt;r=await answer(pg);ids.push(failed,r[0]&&r[0].attempt);
  ok('E next press: a new capture id, accepted',r.length===1&&r[0].reply==='200 text'&&r[0].attempt!==failed,JSON.stringify(r.map(x=>[x.attempt,x.reply])));
  // aborted: leave while the server is still working; nothing is marked and the later answer gets a new id
  await ctl('next=slow');await againUI(pg);const n0=(await speech()).length;await pg.click('#mic');await waitFor(pg,()=>window.__eng.c.state==='transcribing',8000);
  await pg.evaluate(()=>{location.hash='#l2'});await pg.waitForTimeout(600);const s2=await pg.evaluate(()=>({s:window.__eng.c.state,h:location.hash}));
  await pg.waitForTimeout(4200);const s3=await pg.evaluate(()=>window.__eng.c.state);
  ok('F leaving while the answer is checked: request cancelled on the page, nothing marked afterwards',s2.s==='idle'&&s3!=='complete',JSON.stringify(s2)+' later '+s3);
  await pg.evaluate(()=>{location.hash='#l1'});await ready(pg);await againUI(pg);
  r=await answer(pg);const slowId=(await speech())[n0].attempt;ids.push(slowId,r[0]&&r[0].attempt);ok('F the next answer after the cancelled one: new id, accepted',r.length===1&&r[0].reply==='200 text'&&r[0].attempt!==slowId,JSON.stringify(r.map(x=>[x.attempt,x.reply])));
  // the helper itself: no token -> refused; mock answer carries the running mock's pass
  const h=await pg.evaluate(async()=>{const blob=new Blob([new Uint8Array(4000)],{type:'audio/mp4'});const out={};
   const a=await JaemiPay.speech(blob,{type:'audio/mp4',ms:2000,attempt:'x_plain:1',lesson:'l3',context:'lesson'});out.noTok=a.status+' '+(a.body&&a.body.error);
   const t=await JaemiPay.speechToken('l3');const c=await JaemiPay.speech(blob,{type:'audio/mp4',ms:2000,attempt:'x_l2:1',lesson:'l2',context:'lesson',token:t.body.token});out.wrongLesson=c.status+' '+(c.body&&c.body.error);
   const s=await JaemiPay.mock.start('b1',{}).catch(e=>({err:String(e&&e.message||e)}));out.start=!!(s&&!s.err);
   const srv=B1Audio.serverTranscriber((b,m,sg)=>JaemiPay.speech(b,m,sg),async()=>({context:'mock'}));
   try{out.mock=(await srv({blob,bytes:4000,ms:2000,format:'audio/mp4'},{signal:new AbortController().signal,idempotencyId:'m1|turn-1~abc:1'})).text}catch(e){out.mock='ERR '+e.code}
   try{await srv({blob,bytes:4000,ms:2000,format:'audio/mp4'},{signal:new AbortController().signal,idempotencyId:'m1|turn-1~abc:1'});out.mockRepeat='ran twice'}catch(e){out.mockRepeat=e.code}
   return out});
  const lg=(await speech()).slice(-2);
  ok('G lesson answer without the signed token is refused; a token for another lesson is refused',h.noTok==='403 speech_token_needed'&&h.wrongLesson==='403 speech_token_needed',JSON.stringify(h));
  ok('G mock answer through the real helper carries the mock pass and context mock; a repeat of the same id never runs again',h.start&&/bus/.test(h.mock||'')&&lg[0].ctx==='mock'&&/^mp\d+$/.test(lg[0].pass||'')&&lg[1].reply==='409 already_done'&&h.mockRepeat!=='ran twice',JSON.stringify(h)+' '+JSON.stringify(lg.map(x=>[x.ctx,x.pass,x.reply])));
  ok('A-G no page errors',!errs.length,errs.join(' | '));await ctx.close()}
 // reload: a new page on the same question
 {const {pg,ctx,errs}=await open(b);const r=await answer(pg);ok('H after a reload: new id, accepted ',r.length===1&&r[0].reply==='200 text'&&!ids.includes(r[0].attempt),JSON.stringify(r.map(x=>[x.attempt,x.reply])));
  ok('H no page errors',!errs.length,errs.join(' | '));ids.push(r[0]&&r[0].attempt);await ctx.close()}
 const all=(await speech()).filter(e=>e.ctx==='lesson'&&/^#?l1/.test(e.attempt||'')||e.lesson==='l1');
 const runs=all.filter(e=>e.reply==='200 text').map(e=>e.attempt);ok('I no lesson answer id ran twice on the server',new Set(runs).size===runs.length,runs.length+' runs');
 console.log(bad?'FAILURES '+bad:'ALL OK');await b.close();process.exit(bad?1:0)})();
