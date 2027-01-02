// Break tests for the shared engine with the REAL browser adapters (one <audio>, getUserMedia + MediaRecorder).
// Only the transcriber is fake (no network). Runs the same in Chromium and WebKit. Results in window.__R, done flag window.__DONE.
(function(){
const B=window.B1Audio,R=[],out=document.getElementById('out');
const log=(ok,name,detail='')=>{R.push({ok,name,detail});out.textContent+=(ok?'ok   ':'FAIL ')+name+(detail?' - '+detail:'')+'\n'};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const LIVE=[];const gum=navigator.mediaDevices&&navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
if(gum)navigator.mediaDevices.getUserMedia=async c=>{const s=await gum(c);LIVE.push(s);return s};
const liveTracks=()=>LIVE.reduce((n,s)=>n+s.getTracks().filter(t=>t.readyState==='live').length,0);
const STT={delay:80,fail:null,calls:0,ids:[]};window.__STT=STT;
let player=null,notices=[],accepted=[],states=[];
function make(o={}){
 if(!player)player=B.makePlayer({stallMs:o.stallMs||3000});
 notices=[];accepted=[];states=[];
 const c=new B.Controller({
  play:(l,x)=>player.play(l,x),stopPlayer:()=>player.stop(),
  capture:s=>B.recorderCapture(s),
  transcribe:async(s,x)=>{STT.calls++;STT.ids.push(x.idempotencyId);await new Promise((res,rej)=>{const t=setTimeout(res,STT.delay);x.signal.addEventListener('abort',()=>{clearTimeout(t);rej(Object.assign(Error('cancelled'),{code:'cancelled'}))},{once:true})});
   if(STT.fail){const f=STT.fail;if(!STT.sticky)STT.fail=null;throw Object.assign(Error(f),{code:f})}return{text:'I usually go by bus.',alts:[],conf:.9}},
  notice:(k,d)=>notices.push(k+(d?':'+d:'')),accept:(id,r,w)=>accepted.push(id),onState:s=>states.push(s)},
  {playMs:o.playMs||4000,openMs:o.openMs||8000,finishMs:2000,sttMs:o.sttMs||1500,thinkMs:2000,maxMs:o.maxMs||60000});
 return c;
}
// overlap watch: sound playing while a microphone track is live
let overlap=0,watch=0;const startWatch=()=>{overlap=0;clearInterval(watch);watch=setInterval(()=>{if(player&&!player.el.paused&&player.el.currentTime>0&&liveTracks()>0)overlap++},20)};
async function waitState(c,set,ms){const t0=performance.now();while(performance.now()-t0<ms){if(set.includes(c.state))return performance.now()-t0;await sleep(20)}return -1}
async function record(c,ms=900){const ok=await c.mic();if(!ok)return false;await sleep(ms);return c.stop()}
// A fake recogniser for the computer/Android route: events are driven by the test (Jamie 12:03 group 3).
function FakeSR(){FakeSR.last=this;FakeSR.made++;this.stopped=false}
FakeSR.made=0;FakeSR.mode='normal';
FakeSR.prototype.start=function(){setTimeout(()=>this.onstart&&this.onstart(),20)};
FakeSR.prototype.res=function(list){const results=list.map(([t,f])=>{const a=[{transcript:t,confidence:.9}];a.isFinal=f;return a});this.onresult&&this.onresult({results})};
FakeSR.prototype.stop=function(){this.stopped=true;const m=FakeSR.mode;if(m==='noend')return;setTimeout(()=>{if(m==='normal')this.res([['Since March',true]]);this.onend&&this.onend()},30)};
FakeSR.prototype.abort=function(){if(FakeSR.mode==='noend')return;setTimeout(()=>this.onend&&this.onend(),10)};
function makeSR(){const r1=window.SpeechRecognition,r2=window.webkitSpeechRecognition;window.SpeechRecognition=window.webkitSpeechRecognition=FakeSR;const c=make();c.a.capture=s=>B.recogniserCapture(s,{endMs:600,latchMs:800});c.a.transcribe=async s=>({text:s.text});return{c,done(){window.SpeechRecognition=r1;window.webkitSpeechRecognition=r2}}}
const T={
 async recorderStartThrows(){const c=make();const orig=MediaRecorder.prototype.start;MediaRecorder.prototype.start=function(){throw new DOMException('no encoder','NotSupportedError')};
  await c.prompt('q1',null);const ok=await c.mic();MediaRecorder.prototype.start=orig;await sleep(100);
  log(!ok&&liveTracks()===0&&notices.some(n=>n.startsWith('mic-unavailable')),'G3: the recorder cannot start: every mic track is stopped, kind notice',`live ${liveTracks()}, ${notices.join(',')}`);c.reset()},
 async lateGrantAfterLeaving(){const c=make();const g0=navigator.mediaDevices.getUserMedia;navigator.mediaDevices.getUserMedia=async x=>{await sleep(500);return g0(x)};let errs=0;const onErr=()=>errs++;addEventListener('error',onErr);addEventListener('unhandledrejection',onErr);
  await c.prompt('q1',null);const p=c.mic();await sleep(100);c.reset('route');await p;await sleep(800);navigator.mediaDevices.getUserMedia=g0;removeEventListener('error',onErr);removeEventListener('unhandledrejection',onErr);
  log(liveTracks()===0&&errs===0,'G3: permission answered after the learner left: stream released, no script error',`live ${liveTracks()}, errors ${errs}`);c.reset()},
 async lengthFromRealStart(){const c=make();let ms=0;c.a.transcribe=async s=>{ms=s.ms;return{text:'x'}};await c.prompt('q1',null);await c.mic();await sleep(1000);await c.stop();
  log(ms>850&&ms<1400,'G3: the answer length counts from the recorder\'s real start',`${Math.round(ms)} ms for about 1000 ms of recording`);c.reset()},
 async mutedMidRecording(){const c=make();STT.calls=0;await c.prompt('q1',null);await c.mic();await sleep(500);const s=LIVE[LIVE.length-1];s.getTracks().forEach(t=>t.dispatchEvent(new Event('mute')));await sleep(200);
  log(c.state==='ready'&&liveTracks()===0&&STT.calls===0&&notices.some(n=>n.startsWith('interrupted')),'G3: the mic is muted by the system during an answer: released, not sent',`${c.state}, ${notices.join(',')}`);c.reset()},
 async unlockDuringSound(){const c=make();const p=c.listen('/long.mp3',{lineMs:9000});await sleep(700);const src=player.el.src;player.unlock();await sleep(300);
  log(player.el.src===src&&!player.el.paused,'G4: a tap while a line plays never replaces or stops it',`same src ${player.el.src===src}, playing ${!player.el.paused}`);c.stopListening();await p.catch(()=>{});c.reset()},
 async ownerTakesOver(){const c=make();let rej=null;const t0=performance.now();const p=c.listen('/long.mp3',{lineMs:9000}).catch(e=>{rej=e.code;return performance.now()-t0});await sleep(600);player.take();const took=await p;
  log(rej==='cancelled'&&took<1200,'G4: another sound path takes the player: the earlier owner is cancelled at once',`${rej} after ${Math.round(took)} ms`);c.reset()},
 async listenDeadline(){const c=make({playMs:800});let code='';try{await c.listen('/long.mp3')}catch(e){code=e.code}await sleep(150);
  log(code==='timeout'&&player.el.paused,'G4: a listen button that runs past its deadline also stops the sound',`${code}, paused ${player.el.paused}`);c.reset()},
 async srNormal(){const {c,done}=makeSR();FakeSR.mode='normal';await c.prompt('s1',null);await c.mic();await sleep(100);FakeSR.last.res([['Since Mar',false]]);await c.stop();done();
  log(accepted.length===1,'G3: computer/Android recogniser: final words after a real end are accepted',`${states.join('>')}`);c.reset()},
 async srInterimThenError(){const {c,done}=makeSR();FakeSR.mode='error';await c.prompt('s2',null);await c.mic();await sleep(80);const r=FakeSR.last;r.res([['Since March',false]]);r.onerror({error:'network'});r.onend();await sleep(100);done();
  log(accepted.length===0&&c.state==='ready'&&notices.some(n=>n.startsWith('interrupted')),'G3: network error with only interim words: nothing marked',`${c.state}, ${notices.join(',')}`);c.reset()},
 async srNoEndLatch(){const {c,done}=makeSR();FakeSR.mode='noend';await c.prompt('s3',null);await c.mic();await sleep(80);FakeSR.last.res([['Since March',true]]);await c.stop();const first=notices.slice();
  const made=FakeSR.made;c.again();const ok=await c.mic();const blocked=!ok&&FakeSR.made===made&&notices.includes('recogniser-busy:recogniser-busy');
  FakeSR.mode='normal';const old=FakeSR.last;old.onend&&old.onend();await sleep(50);const ok2=await c.mic();await sleep(60);await c.stop();done();
  log(first.some(n=>n.startsWith('recogniser-busy'))&&blocked&&ok2&&accepted.length===1,'G3: recogniser never ends: not marked, no second recogniser until the real end, then it works',`first ${first.join(',')}; blocked ${blocked}; after end ok ${ok2}`);c.reset()},
 async srStartThrows(){const {c,done}=makeSR();FakeSR.mode='normal';const orig=FakeSR.prototype.start,ab=FakeSR.prototype.abort;let throws=1;
  FakeSR.prototype.start=function(){if(throws){throws--;const e=new Error('start');e.name='InvalidStateError';throw e}return orig.call(this)};
  FakeSR.prototype.abort=function(){if(!this._ok)throw Object.assign(new Error('abort'),{name:'InvalidStateError'});return ab.call(this)};
  await c.prompt('s4',null);const ok1=await c.mic();const free=!B.latchBusy();FakeSR.prototype.abort=ab;
  const ok2=await c.mic();await sleep(60);FakeSR.last.res([['Since March',true]]);await c.stop();FakeSR.prototype.start=orig;done();
  log(!ok1&&free&&ok2&&accepted.length===1,'J15 #2: recogniser start() throws at once: latch freed, the next press records (no reload, no second live recogniser)',`first ${ok1}; latch free ${free}; second ${ok2}; accepted ${accepted.length}`);c.reset()},
 async realRecording(){const c=make();await c.prompt('q1','/short.mp3',{lineMs:1100});const r=await record(c,1200);
  log(r&&accepted.length===1,'a real recording is made, sent once and accepted',`states ${states.join('>')}; notices ${notices.join(',')||'none'}`);
  log(liveTracks()===0,'the microphone is fully released after the answer',`live tracks ${liveTracks()}`);c.reset()},
 async playAfterRecording(){const c=make();await c.prompt('q1',null);await record(c,700);const t0=performance.now();let ok=true;try{await c.listen('/short.mp3',{lineMs:1100})}catch(e){ok=false}
  log(ok&&player.el.ended,'a listen button plays to the end straight after a recording',`${Math.round(performance.now()-t0)} ms`);c.reset()},
 async fastTaps(){const c=make();startWatch();let seed=11;const rnd=()=>(seed=(seed*1103515245+12345)%2147483648)/2147483648;let leakAt=0;
  for(let i=0;i<250;i++){const r=rnd();try{
   if(r<.14)c.prompt('Q'+Math.floor(rnd()*12),rnd()<.5?'/short.mp3':null,{lineMs:1100});
   else if(r<.36)c.mic();else if(r<.56)c.stop();else if(r<.64)c.again();
   else if(r<.78)c.listen(rnd()<.5?'/short.mp3':'/long.mp3',{lineMs:9000}).catch(()=>{});
   else if(r<.86)c.reset('route');else if(r<.92)c.replay();else c.stopListening()}catch(e){}
   await sleep(rnd()*120);if(!['opening','recording','releasing'].includes(c.state)&&liveTracks()>0)leakAt++}
  c.reset();await sleep(400);clearInterval(watch);
  log(overlap===0,'250 fast random taps: sound never plays while the mic is open',`overlap samples ${overlap}`);
  log(liveTracks()===0,'250 fast random taps: no microphone left open at the end',`live ${liveTracks()}, moments with a mic open outside recording ${leakAt}`)},
 async doubleTapMic(){const c=make();await c.prompt('q1',null);const a=c.mic(),b=c.mic(),d=c.mic();const rs=await Promise.all([a,b,d]);await sleep(400);const opened=LIVE.slice(-3).length;await c.stop();
  log(rs.filter(Boolean).length===1&&liveTracks()===0,'three taps on the mic at once open it only once',`results ${rs}`);c.reset()},
 async routeMidRecording(){const c=make();STT.calls=0;await c.prompt('q1',null);await c.mic();await sleep(500);c.reset('route');await sleep(150);
  log(liveTracks()===0&&STT.calls===0&&c.state==='idle','leaving the page part-way through an answer stops the mic and sends nothing',`live ${liveTracks()}, sent ${STT.calls}`)},
 async routeMidOpening(){const c=make();STT.calls=0;await c.prompt('q1',null);const p=c.mic();c.reset('route');await p;await sleep(500);
  log(liveTracks()===0&&STT.calls===0,'leaving the page while the mic is opening: the late mic is released',`live ${liveTracks()}`)},
 async routeMidTranscribe(){const c=make();STT.delay=800;await c.prompt('q1',null);await c.mic();await sleep(600);const p=c.stop();await sleep(300);c.reset('route');await c.prompt('q2',null);await p;STT.delay=80;
  log(accepted.length===0&&c.turn.id==='q2'&&c.state==='ready','leaving while the answer is being checked: the old result never lands on the next question',`accepted ${accepted.join(',')||'none'}, state ${c.state}`);c.reset()},
 async routeMidSound(){const c=make();const p=c.prompt('q1','/long.mp3',{lineMs:9000});await sleep(700);const wasPlaying=!player.el.paused;c.reset('route');await p;await sleep(100);
  const paused=player.el.paused;await c.prompt('q2','/short.mp3',{lineMs:1100});
  log(wasPlaying&&paused&&c.state==='ready','leaving the page mid-sound stops it at once, and the next line still plays',`was playing ${wasPlaying}, stopped ${paused}, next ${c.state}`);c.reset()},
 async hiddenMidRecording(){const c=make();await c.prompt('q1',null);await c.mic();await sleep(400);c.reset('hidden');await sleep(120);
  log(liveTracks()===0,'screen locked / app switched during an answer: mic stopped',`live ${liveTracks()}`);c.reset()},
 async callMidRecording(){const c=make();STT.calls=0;await c.prompt('q1',null);await c.mic();await sleep(900);const s=LIVE[LIVE.length-1];s.getTracks().forEach(t=>{t.stop();t.dispatchEvent(new Event('ended'))});
  const w=await waitState(c,['complete','ready'],3000);
  log(w>=0&&liveTracks()===0&&STT.calls===0&&accepted.length===0&&notices.some(n=>n.startsWith('interrupted')),'a phone call takes the mic during an answer: released, nothing sent or marked, same question ready',`state ${c.state} after ${Math.round(w)} ms, sent ${STT.calls}, notices ${notices.join(',')||'none'}`);c.reset()},
 async interruptedSound(){const c=make();const p=c.prompt('q1','/long.mp3',{lineMs:9000});await sleep(800);player.el.pause();/* the system pauses the sound (call, Siri, alarm) */const t0=performance.now();await p;const took=performance.now()-t0;
  log(c.state==='play-retry'&&took<2500,'the system pauses the examiner line (call, alarm): "tap to hear" is offered quickly',`state ${c.state} after ${Math.round(took)} ms`);c.reset()},
 async slowAudio(){const c=make({playMs:4000,stallMs:3000});const t0=performance.now();await c.prompt('q1','/slow.mp3?ms=12000',{lineMs:1100});const took=performance.now()-t0;
  log(c.state==='play-retry'&&notices.includes('tap-to-hear:stall')||notices.some(n=>n.startsWith('tap-to-hear')),'very slow network for a line: "tap to hear" instead of waiting for ever',`${c.state} after ${Math.round(took)} ms, ${notices.join(',')}`);
  const t1=performance.now();await c.replay();log(['ready','line-failed'].includes(c.state),'then one more try, and the question is never stuck',`${c.state} after ${Math.round(performance.now()-t1)} ms`);c.reset()},
 async hangingAudio(){const c=make({playMs:4000,stallMs:3000});const t0=performance.now();await c.prompt('q1','/hang.mp3',{lineMs:9000});
  log(c.state==='play-retry','the network stops in the middle of a line: "tap to hear", not a frozen screen',`${c.state} after ${Math.round(performance.now()-t0)} ms, ${notices.join(',')}`);c.reset()},
 async missingAudio(){const c=make();await c.prompt('q1','/nope.mp3');await c.replay();
  log(c.state==='line-failed'&&!(await c.mic())&&!c.again(),'a missing recording: one retry, then a clear stop with no mic',`${states.join('>')}`);c.reset()},
 async slowTranscribe(){const c=make({sttMs:1500});STT.delay=4000;STT.calls=0;await c.prompt('q1',null);await record(c,700);STT.delay=80;
  log(c.state==='ready'&&STT.calls===2&&notices.includes('try-again:timeout')&&accepted.length===0,'checking the answer is too slow: one retry, then "try again", nothing marked',`calls ${STT.calls}, ${notices.join(',')}`);
  const ok=await record(c,700);log(ok&&accepted.length===1,'and the next try works on the same question',`ids ${STT.ids.slice(-3).join(',')}`);c.reset()},
 async busyToday(){const c=make();STT.fail='capacity';STT.calls=0;await c.prompt('q1',null);await record(c,700);
  log(STT.calls===1&&notices.includes('busy-today:capacity')&&c.state==='ready','daily limit reached: no retry, a kind message, nothing marked',notices.join(','));c.reset()},
 async tooShort(){const c=make();STT.calls=0;await c.prompt('q1',null);await c.mic();await sleep(60);await c.stop();
  log(STT.calls===0&&notices.some(n=>n==='too-short'||n==='try-again'),'a tap that records almost nothing is not sent',notices.join(','));c.reset()},
 async autoStop(){const c=make({maxMs:1500});STT.calls=0;await c.prompt('q1',null);await c.mic();const w=await waitState(c,['complete','ready'],5000);
  log(w>0&&liveTracks()===0&&STT.calls===1,'a learner who forgets to tap stop: the answer ends by itself',`after ${Math.round(w)} ms`);c.reset()},
 async longSession(){const c=make();let fails=0;const t0=performance.now();const n=+(new URLSearchParams(location.search).get('long')||60);
  for(let i=0;i<n;i++){await c.prompt('L'+i,i%3?null:'/short.mp3',{lineMs:1100});if(!(await record(c,350)))fails++;if(i%5===0){try{await c.listen('/short.mp3',{lineMs:1100})}catch(e){fails++}}}
  const heap=performance.memory?Math.round(performance.memory.usedJSHeapSize/1e6)+' MB':'n/a';
  log(fails===0&&liveTracks()===0&&accepted.length===n,`long session: ${n} answers and ${Math.ceil(n/5)} listens in a row`,`fails ${fails}, live mics ${liveTracks()}, streams opened ${LIVE.length}, heap ${heap}, ${Math.round((performance.now()-t0)/1000)} s`);c.reset()}
};
async function run(){const only=new URLSearchParams(location.search).get('only');
 log(!!window.MediaRecorder,'this browser records (MediaRecorder)',`mime ${B.pickMime()||'default'}`);
 for(const [k,f] of Object.entries(T)){if(only&&!only.split(',').includes(k))continue;try{await f()}catch(e){log(false,k+' crashed',String(e&&e.message||e))}await sleep(150)}
 window.__R=R;window.__DONE=true;out.textContent+='DONE\n'}
document.getElementById('go').onclick=()=>{player=player||B.makePlayer({stallMs:3000});player.unlock();setTimeout(run,300)};
window.__run=()=>document.getElementById('go').click();
})();
