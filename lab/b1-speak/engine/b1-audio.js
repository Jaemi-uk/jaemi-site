/* B1 shared sound and mic engine (PRIVATE BUILD, 2 Jan 2027; not on any public page).
   One reused player, one active capture, one turn id. Built on Jamie's reference contract (audio-contract.mjs, 2 Jan 10:24),
   with the changes listed in engine/REVIEW.md. No page reloads. No network call unless the page passes a transcriber.
   Works as a classic <script> (window.B1Audio) and under Node (module.exports) for the synthetic tests. */
(function(root){
'use strict';
const err=(code,message)=>Object.assign(new Error(message||code),{code});
/* States: idle, playing, play-retry, line-failed, ready, opening, recording, releasing, transcribing, thinking, complete, recover.
   line-failed = the question could not be played (twice): no answer is possible on this turn. recover = the answer could not be
   assessed: the learner may say it again (again()). The two are kept apart (Jamie 12:03 group 4). */
const BUSY=new Set(['opening','recording','releasing','transcribing','thinking']);

class Controller{
 constructor(adapter,o={}){
  this.a=adapter;
  this.t={play:o.playMs||15000,open:o.openMs||60000,finish:o.finishMs||5000,stt:o.sttMs||20000,think:o.thinkMs||20000};
  this.maxBytes=o.maxBytes||3000000;this.maxMs=o.maxMs||60000;this.minMs=o.minMs||300;
  this.state='idle';this.g=0;this.turn=null;this.cap=null;this.abort=null;this.listenAbort=null;this.autoStop=0;this.history=[];
 }
 set(s){this.state=s;this.history.push(s);if(this.history.length>400)this.history.splice(0,200);try{this.a.onState&&this.a.onState(s,this.turn&&this.turn.id)}catch(e){}}
 current(g){return g===this.g}
 busy(){return BUSY.has(this.state)}
 fresh(){if(this.abort)this.abort.abort();this.abort=new AbortController();return this.abort.signal}
 deadline(work,signal,ms){
  let timer,fn;
  const cut=new Promise((_,rej)=>{timer=setTimeout(()=>rej(err('timeout')),ms);fn=()=>rej(err('cancelled'));signal.addEventListener('abort',fn,{once:true});if(signal.aborted)fn()});
  return Promise.race([work,cut]).finally(()=>{clearTimeout(timer);signal.removeEventListener('abort',fn)});
 }
 dropCapture(){clearTimeout(this.autoStop);this.autoStop=0;if(this.cap){const c=this.cap;this.cap=null;c.onEnded=null;try{c.abort&&c.abort()}finally{c.release()}}}
 /* Leave everything: route change, page hidden, pagehide, a new question. Idempotent. */
 reset(reason='cancelled'){
  this.g++;if(this.abort){this.abort.abort();this.abort=null}if(this.listenAbort){this.listenAbort.abort();this.listenAbort=null}
  this.a.stopPlayer();this.dropCapture();this.turn=null;this.set('idle');return reason;
 }
 /* A question that wants a spoken answer. line = what the examiner/teacher says first (null when the page already played it).
    The same id while the turn is alive returns false: a re-render never asks twice. */
 async prompt(id,line,{requiresAnswer=true,lineMs=0}={}){
  if(this.turn&&this.turn.id===id)return false;
  if(this.busy()||this.state==='playing')return false;
  this.reset('new-prompt');const g=this.g;
  this.turn={id,line,lineMs,requiresAnswer,played:!line,retries:0,answered:false,captureSeq:0};
  if(!line){this.set(requiresAnswer?'ready':'complete');return true}
  return this.play(g);
 }
 async play(g=this.g){
  if(!this.current(g)||!this.turn||this.turn.answered||!['idle','play-retry'].includes(this.state))return false;
  if(this.cap)throw err('overlap');
  const t=this.turn,sig=this.fresh();this.set('playing');
  try{
   await this.deadline(Promise.resolve().then(()=>this.a.play(t.line,{signal:sig,turn:t.id,attempt:t.retries})),sig,this.t.play+(t.lineMs||0));
   if(!this.current(g))return false;
   t.played=true;this.set(t.requiresAnswer?'ready':'complete');return true;
  }catch(e){
   if(!this.current(g))return false;
   this.a.stopPlayer();if(this.abort)this.abort.abort();
   this.set(t.retries===0?'play-retry':'line-failed');
   try{this.a.notice&&this.a.notice(t.retries===0?'tap-to-hear':'line-unavailable',e.code)}catch(x){}
   return false;
  }
 }
 /* One tap-to-hear retry of the SAME line after a refused or broken play. */
 async replay(){if(this.state!=='play-retry'||!this.turn||this.turn.retries!==0)return false;this.turn.retries++;return this.play()}
 /* Listen buttons (model answers, examples, the examiner line again): the one player, never during capture. */
 async listen(line,{lineMs=0}={}){
  if(this.busy()||this.state==='playing')throw err('busy');
  if(this.listenAbort)this.listenAbort.abort();
  const ac=new AbortController();this.listenAbort=ac;
  try{await this.deadline(Promise.resolve().then(()=>this.a.play(line,{signal:ac.signal,turn:'listen',attempt:0})),ac.signal,this.t.play+lineMs)}
  catch(e){/* A timeout or failure stops the sound too (Jamie 12:03 group 4): nothing keeps playing after the button gave up. */
   if(this.listenAbort===ac){ac.abort();this.listenAbort=null;if(!this.busy())this.a.stopPlayer()}throw e}
  finally{if(this.listenAbort===ac)this.listenAbort=null}
  return true;
 }
 stopListening(){if(this.listenAbort){this.listenAbort.abort();this.listenAbort=null}if(!this.busy())this.a.stopPlayer()}
 /* A deliberate new answer on the same question (the lesson's "say it again"): a new capture number, never a second question. */
 again(){const t=this.turn;if(!t||this.busy()||!t.requiresAnswer||!t.played)return false;if(!['complete','recover','ready'].includes(this.state))return false;t.answered=false;this.set('ready');return true}
 async mic(){
  if(this.state!=='ready'||!this.turn||!this.turn.played||this.turn.answered)return false;
  const g=this.g,sig=this.fresh();if(this.listenAbort){this.listenAbort.abort();this.listenAbort=null}this.a.stopPlayer();this.set('opening');
  try{
   const pending=Promise.resolve().then(()=>this.a.capture(sig)).then(c=>{
    if(!this.current(g)||sig.aborted){try{c.abort&&c.abort()}finally{c.release()}throw err('cancelled')}
    return c});
   /* A late stream after a timeout is still released by the .then above (the controller moved on: g or signal changed). */
   const c=await this.deadline(pending,sig,this.t.open);
   if(!this.current(g)||sig.aborted){try{c.abort&&c.abort()}finally{c.release()}return false}
   /* A fresh id for every capture, unique across resets, redraws, route changes and reloads (Jamie 15:00 #1). The question id
      stays the same; only a retransmission of this same clip (the one retry below) reuses this capture id. */
   this.cap=c;this.turn.captureSeq++;this.turn.captureId=this.turn.id+'~'+captureToken()+':'+this.turn.captureSeq;this.set('recording');
   /* The capture ended by itself. The recogniser's own normal end (final words, no error) is an answer like ■; a recorder whose
      track ended or was muted (a call, Siri, another app took the mic) is an interruption: released, not marked (Jamie 12:03 g3). */
   c.onEnded=why=>{if(this.cap!==c||this.state!=='recording')return;if(why==='finished')this.stop();else this.interrupt(why||'interrupted')};
   this.autoStop=setTimeout(()=>{if(this.cap===c&&this.state==='recording')this.stop()},this.maxMs);
   return true;
  }catch(e){
   if(this.current(g)){if(this.abort)this.abort.abort();this.cap=null;this.set('ready');try{this.a.notice&&this.a.notice(e&&e.code==='recogniser-busy'?'recogniser-busy':'mic-unavailable',e&&(typeof e.code==='string'?e.code:e.name))}catch(x){}}
   return false;
  }
 }
 /* An answer cut off by the device: everything released, nothing sent or marked, the same question stays ready. */
 interrupt(why='interrupted'){
  if(this.state!=='recording'||!this.cap)return false;const c=this.cap;this.cap=null;clearTimeout(this.autoStop);this.autoStop=0;c.onEnded=null;
  if(this.abort)this.abort.abort();try{c.abort&&c.abort()}finally{c.release()}
  this.set('ready');try{this.a.notice&&this.a.notice('interrupted',why)}catch(x){}return true}
 async stop(){
  if(this.state!=='recording'||!this.cap||!this.turn)return false;
  clearTimeout(this.autoStop);this.autoStop=0;
  const g=this.g,t=this.turn,c=this.cap,sig=this.fresh();c.onEnded=null;this.set('releasing');
  let sample;
  try{sample=await this.deadline(Promise.resolve().then(()=>c.finish(sig)),sig,this.t.finish)}
  catch(e){}
  finally{if(this.cap===c){this.cap=null;try{c.abort&&c.abort()}finally{c.release()}}}
  if(!this.current(g))return false;
  if(this.abort)this.abort.abort();
  const local=sample&&typeof sample.text==='string';
  /* Recogniser words are used only when they are final and the recogniser really ended without an error (Jamie 12:03 g3). */
  if(local&&(sample.error||sample.ended===false)){this.set('ready');const k=sample.ended===false?'recogniser-busy':sample.error==='no-speech'?'no-words':'try-again';try{this.a.notice&&this.a.notice(k,sample.error||'no-end')}catch(x){}return false}
  if(!sample||(!local&&(!sample.bytes||sample.bytes>this.maxBytes))||!(sample.ms>0)||sample.ms>this.maxMs+2000||(!local&&sample.ms<this.minMs)){
   this.set('ready');try{this.a.notice&&this.a.notice(sample&&sample.ms<this.minMs?'too-short':'try-again')}catch(x){}return false}
  this.set('transcribing');let heard;
  for(let i=0;i<2;i++){
   const asig=this.fresh();
   try{heard=await this.deadline(Promise.resolve().then(()=>this.a.transcribe(sample,{signal:asig,turn:t.id,idempotencyId:t.captureId,attempt:i})),asig,this.t.stt);break}
   catch(e){
    if(!this.current(g))return false;
    if(this.abort)this.abort.abort();
    if(i===1||!['temporarily-unavailable','timeout'].includes(e.code)){this.set('ready');try{this.a.notice&&this.a.notice(e.code==='capacity'?'busy-today':'try-again',e.code)}catch(x){}return false}
   }
  }
  sample=null;
  if(!this.current(g))return false;
  const words=typeof heard==='string'?{text:heard,alts:[],conf:0}:(heard||{});
  if(!words.text||typeof words.text!=='string'||!words.text.trim()){this.set('ready');try{this.a.notice&&this.a.notice('no-words')}catch(x){}return false}
  this.set('thinking');
  const tsig=this.fresh();
  try{
   const result=this.a.think?await this.deadline(Promise.resolve().then(()=>this.a.think(words,{signal:tsig,turn:t.id})),tsig,this.t.think):words;
   if(!this.current(g))return false;
   /* The page's own commit is part of the answer: if it throws, nothing counts as answered and the learner can say it again. */
   t.answered=true;this.set('complete');
   try{this.a.accept&&this.a.accept(t.id,result,words)}
   catch(x){if(this.current(g)&&this.turn===t){t.answered=false;this.set('recover');try{this.a.notice&&this.a.notice('try-again','accept')}catch(y){}}return false}
   return true;
  }catch(e){
   if(this.current(g)){if(this.abort)this.abort.abort();this.set('recover');try{this.a.notice&&this.a.notice('try-again',e.code)}catch(x){}}
   return false;
  }
 }
}

/* ---------- Browser adapters (not used under Node) ---------- */
const SILENT='data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';
/* ONE player for every sound on the page: the first tap unlocks it, and it is never unloaded (1 Jan 00:41: an untapped new Audio was refused).
   One OWNER at a time (Jamie 12:03 group 4): every use takes a new token; the previous owner is cancelled first, and every event,
   including a late play() promise or error, is checked against its own token before it touches anything. take() lets the page's
   older sound paths claim the same element through the same rule. */
function makePlayer(o={}){
 const A=new Audio();A.preload='auto';let cur=null,unlocked=false,tok=0;const stallMs=o.stallMs||8000;
 const stop=()=>{tok++;if(cur){const c=cur;cur=null;c.cancel()}try{A.pause()}catch(e){}};
 const take=()=>{stop();A.onplay=A.onplaying=A.onended=A.onerror=A.ontimeupdate=A.onpause=null;try{o.onTake&&o.onTake()}catch(e){}return tok};
 function one(url,signal){return new Promise((res,rej)=>{
  const my=take();const mine=()=>my===tok;
  let last=-1,lastAt=Date.now(),wd=0,done=false,armed=false;
  const end=(f,v)=>{if(done)return;done=true;clearInterval(wd);if(mine()){A.onended=A.onerror=A.ontimeupdate=A.onplaying=A.onpause=null}signal.removeEventListener('abort',ab);if(cur===me)cur=null;f(v)};
  const ab=()=>{if(mine())try{A.pause()}catch(e){}end(rej,err('cancelled'))};
  const me={cancel:()=>end(rej,err('cancelled'))};cur=me;signal.addEventListener('abort',ab,{once:true});if(signal.aborted)return ab();
  A.onended=()=>{if(mine())end(res)};
  A.onerror=()=>{if(mine()&&A.error)end(rej,err('media-error'))};/* iOS can fire error with no A.error while swapping src: ignored (1 Jan). */
  A.ontimeupdate=()=>{if(mine()&&A.currentTime!==last){last=A.currentTime;lastAt=Date.now()}};
  /* The system paused the line (a call, Siri, an alarm, headphones unplugged): offer "tap to hear" now instead of waiting for the
     deadline (break test 2 Jan). Armed only once it is really playing; the pause that comes just before "ended" is ignored. */
  A.onplaying=()=>{if(mine())armed=true};
  A.onpause=()=>{if(!mine()||!armed||A.ended||(A.duration&&A.currentTime>=A.duration-0.25))return;end(rej,err('interrupted'))};
  wd=setInterval(()=>{if(!mine())return end(rej,err('cancelled'));if(!A.paused&&Date.now()-lastAt>stallMs)end(rej,err('stall'))},1000);
  try{A.src=url;A.currentTime=0}catch(e){}
  const p=A.play();if(p&&p.catch)p.catch(e=>{if(mine())end(rej,err(e&&e.name==='NotAllowedError'?'not-allowed':'play-failed'))});
 })}
 return{
  el:A,take,
  busy:()=>!!cur,
  /* The first tap unlocks the element, only while it has never been used: it never replaces or cancels a sound in use. */
  unlock(){if(unlocked||cur||A.getAttribute('src'))return;unlocked=true;const my=take();try{A.src=SILENT;const p=A.play();if(p&&p.catch)p.catch(()=>{if(my===tok)unlocked=false})}catch(e){unlocked=false}},
  async play(line,{signal}){const urls=Array.isArray(line)?line:[line];for(const u of urls){await one(u,signal)}},
  stop
 };
}
function pickMime(){const M=root.MediaRecorder;if(!M||!M.isTypeSupported)return'';/* Only the formats the server reads in full: MP4/AAC (iPhone, iPad) and WebM/Opus. No Ogg (Jamie 15:59), no browser default. */for(const m of['audio/mp4;codecs=mp4a.40.2','audio/mp4','audio/webm;codecs=opus'])if(M.isTypeSupported(m))return m;return''}
/* Recorder capture (iPhone and iPad): getUserMedia only after the learner's press; every track stopped, exactly once, on every way
   out, including a failure anywhere after the stream arrived and a stream that arrives after the learner already left (Jamie 12:03
   group 3). The length counts from the recorder's real start, not from the press. A track that ends or is muted while recording (a
   call, Siri, another app) is reported as an interruption, never as a finished answer. */
async function recorderCapture(signal,o={}){
 const st=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
 let rec=null,released=false;
 const release=()=>{if(released)return;released=true;try{st.getTracks().forEach(t=>{t.onended=t.onmute=null;try{t.stop()}catch(e){}})}catch(e){}
  if(rec){rec.ondataavailable=rec.onstop=rec.onerror=rec.onstart=null;try{if(rec.state!=='inactive')rec.stop()}catch(e){}}};
 try{
  if(signal.aborted)throw err('cancelled');
  const mime=o.mime!==undefined?o.mime:pickMime();
  if(!mime)throw err('recorder-unavailable');
  try{rec=new MediaRecorder(st,mime?{mimeType:mime}:undefined)}catch(e){throw Object.assign(err('recorder-unavailable'),{name:e&&e.name})}
  const chunks=[];const now=()=>(root.performance?performance.now():Date.now());let t0=0,tStop=0;
  rec.ondataavailable=e=>{if(e.data&&e.data.size)chunks.push(e.data)};
  const started=new Promise((res,rej)=>{
   rec.onstart=()=>{t0=now();res()};rec.onerror=e=>rej(Object.assign(err('recorder-error'),{name:e&&e.error&&e.error.name}));
   const onAb=()=>rej(err('cancelled'));signal.addEventListener('abort',onAb,{once:true});
   setTimeout(()=>{if(rec&&rec.state==='recording'&&!t0){t0=now();res()}else rej(err('recorder-start-timeout'))},o.startMs||4000)});
  started.catch(()=>{});/* if start() throws below, this promise is never awaited: a later abort or timeout must not surface as an error */
  /* A browser that has MediaRecorder but cannot start it (WebKit without an encoder threw NotSupportedError here in the break tests,
     2 Jan) lands in the catch below, which releases the microphone. */
  try{rec.start(1000)}catch(e){throw Object.assign(err('recorder-unavailable'),{name:e&&e.name})}
  await started;
  if(signal.aborted)throw err('cancelled');
  const h={onEnded:null,mime:rec.mimeType||mime,
   finish(){return new Promise((res,rej)=>{
    tStop=tStop||now();
    const build=()=>{const blob=new Blob(chunks,{type:rec.mimeType||mime||'audio/mp4'});res({blob,bytes:blob.size,ms:Math.max(0,tStop-t0),format:blob.type})};
    if(rec.state==='inactive')return build();
    rec.onstop=build;rec.onerror=()=>rej(err('recorder-error'));try{rec.stop()}catch(e){rej(err('recorder-error'))}})},
   abort(){try{if(rec&&rec.state!=='inactive')rec.stop()}catch(e){}},
   release};
  rec.onerror=()=>h.onEnded&&h.onEnded('recorder-error');
  st.getTracks().forEach(t=>{t.onended=()=>h.onEnded&&h.onEnded('track-ended');t.onmute=()=>h.onEnded&&h.onEnded('track-muted')});
  return h;
 }catch(e){release();throw e}
}
/* Recogniser capture (computers and Android), behind the same interface: finish() gives the words, nothing leaves the browser
   except what the browser's own recogniser does today. Tap to start, tap to finish, same as on iPhone.
   Only FINAL words count, and only when the recogniser really ended without an error (Jamie 12:03 group 3). A recogniser we stopped
   or gave up on stays latched until its own end event arrives: the next capture waits for it (a few seconds at most) and otherwise
   says "just a moment" instead of starting a second one. No page reload. */
/* Random per capture: a new page, controller or visit can never reuse an earlier capture's id. */
function captureToken(){try{const c=root.crypto||(typeof require==='function'?require('crypto').webcrypto:null);const b=new Uint8Array(8);c.getRandomValues(b);return Array.from(b,x=>x.toString(36).padStart(2,'0')).join('').slice(0,12)}catch(e){return (Date.now().toString(36)+Math.random().toString(36).slice(2,10)).slice(-12)}}
let srLatch=null;
const latchBusy=()=>!!srLatch;
async function recogniserCapture(signal,o={}){
 const SR=root.SpeechRecognition||root.webkitSpeechRecognition;if(!SR)throw err('recogniser-unavailable');
 if(srLatch){const prev=srLatch;const free=await Promise.race([prev.p.then(()=>true),new Promise(r=>setTimeout(()=>r(false),o.latchMs||3000))]);if(!free)throw err('recogniser-busy')}
 if(signal.aborted)throw err('cancelled');
 const r=new SR();r.lang='en-GB';r.interimResults=true;r.maxAlternatives=3;r.continuous=true;
 let fin='',alts=[],conf=0,ended=false,started=false,error=null,endWait=null,endRes,gone=false,syncFail=false;
 const latch={p:new Promise(res=>endRes=res)};srLatch=latch;
 const markEnd=()=>{ended=true;if(srLatch===latch)srLatch=null;endRes()};
 const now=()=>(root.performance?performance.now():Date.now());let t0=now();
 const h={onEnded:null,
  finish(){return new Promise(res=>{const out=()=>{endWait=null;res({bytes:0,ms:now()-t0,text:fin.replace(/\s+/g,' ').trim(),alts,conf,local:true,error,ended})};
   if(ended)return out();endWait=out;try{r.stop()}catch(e){}setTimeout(()=>endWait&&endWait(),o.endMs||3000)})},
  abort(){try{r.abort()}catch(e){}},
  /* Let go: no more words or callbacks, but the end event still clears the latch when it really comes. */
  release(){if(gone)return;gone=true;r.onstart=r.onresult=r.onerror=null;r.onend=()=>markEnd();if(!ended)try{r.abort()}catch(e){}}};
 await new Promise((res,rej)=>{
  const onAbort=()=>rej(err('cancelled'));
  r.onstart=()=>{started=true;t0=now();signal.removeEventListener('abort',onAbort);res()};
  r.onerror=e=>{error=e.error||'error';if(!started&&/not-allowed|service-not-allowed|audio-capture/.test(error))rej(Object.assign(err('mic-blocked'),{name:error}))};
  r.onend=()=>{markEnd();if(!started)return rej(err('start-failed'));if(endWait)endWait();else if(h.onEnded)h.onEnded(error?'recogniser-error':'finished')};
  r.onresult=ev=>{let f='';for(let i=0;i<ev.results.length;i++){const x=ev.results[i];if(x.isFinal){f+=x[0].transcript+' ';if(!alts.length)alts=[...x].slice(1).map(a=>a.transcript);conf=x[0].confidence||conf}}fin=f};
  signal.addEventListener('abort',onAbort,{once:true});
  try{r.start()}catch(e){syncFail=true;rej(Object.assign(err('start-failed'),{name:e&&e.name}))}
  setTimeout(()=>rej(err('start-timeout')),o.startMs||8000);
 }).catch(e=>{
  /* start() threw at once: the browser never accepted this recogniser, so no end event will come. Free the latch now, or every
     later press would say busy (Jamie 15:00 #2). Any other failure keeps the latch until the recogniser's own end. */
  if(syncFail&&!started){gone=true;r.onstart=r.onresult=r.onerror=r.onend=null;markEnd()}else h.release();throw e});
 return h;
}
/* The transcriber for recorded answers. Private build: there is NO real route; a page must pass one explicitly.
   The real one (after Jaemi's yes and the plan checks) posts to /v1/b1/speech with a turn token and idempotency id. */
function localTranscriber(){return async(sample)=>{if(typeof sample.text==='string')return{text:sample.text,alts:sample.alts||[],conf:sample.conf||0};throw err('no-route')}}

/* The real transcriber for recorded answers (iPhone/iPad): sends the recording to our server route POST /v1/b1/speech through
   send(blob, meta, signal) -> {status, body}, which the payments helper provides (sign-in token, mock pass, headers).
   The server already retries once, so its "try_again" is final here; only a network failure or a timeout is worth one more
   try (the controller's bounded retry). Words that come back on their own (recogniser) are used as they are. */
function serverTranscriber(send,meta){return async(sample,o)=>{
 if(typeof sample.text==='string')return{text:sample.text,alts:sample.alts||[],conf:sample.conf||0};
 let base;try{base=await (typeof meta==='function'?meta():meta)}catch(e){throw err('temporarily-unavailable')}
 if(o.signal&&o.signal.aborted)throw err('cancelled');
 const m=Object.assign({},base,{ms:Math.round(sample.ms),attempt:cleanAttempt(o.idempotencyId),type:sample.format||'audio/mp4'});
 let r;try{r=await send(sample.blob,m,o.signal)}catch(e){if(o.signal&&o.signal.aborted)throw err('cancelled');throw err('temporarily-unavailable')}
 const b=(r&&r.body)||{},code=b.error||'';
 if(r.status===200&&typeof b.text==='string')return{text:b.text,alts:b.alts||[],conf:b.conf||0};
 if(r.status===422||code==='no_words')return{text:'',alts:[],conf:0};
 if(code==='busy_today'||code==='speech_daily_limit'||r.status===429)throw err('capacity');
 if(r.status===0||r.status>=500&&code!=='try_again'&&code!=='busy_today')throw err('temporarily-unavailable');
 throw err(code||'failed');
}}
/* Attempt id for the server: letters, digits, _ and - only before ":n", at most 60 characters (server rule). */
function cleanAttempt(id){const s=String(id||''),i=s.lastIndexOf(':'),head=(i>0?s.slice(0,i):s).replace(/[^A-Za-z0-9_-]+/g,'_').replace(/^_+|_+$/g,'').slice(-60)||'a',n=i>0?s.slice(i+1).replace(/\D/g,'').slice(0,6)||'1':'1';return head+':'+n}

const api={Controller,makePlayer,recorderCapture,recogniserCapture,latchBusy,localTranscriber,serverTranscriber,cleanAttempt,pickMime,err,BUSY};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.B1Audio=api;
})(typeof window!=='undefined'?window:globalThis);
