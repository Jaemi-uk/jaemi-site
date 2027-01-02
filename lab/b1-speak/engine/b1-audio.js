/* B1 shared sound and mic engine (PRIVATE BUILD, 2 Jan 2027; not on any public page).
   One reused player, one active capture, one turn id. Built on Jamie's reference contract (audio-contract.mjs, 2 Jan 10:24),
   with the changes listed in engine/REVIEW.md. No page reloads. No network call unless the page passes a transcriber.
   Works as a classic <script> (window.B1Audio) and under Node (module.exports) for the synthetic tests. */
(function(root){
'use strict';
const err=(code,message)=>Object.assign(new Error(message||code),{code});
/* States: idle, playing, play-retry, ready, opening, recording, releasing, transcribing, thinking, complete, recover. */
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
   this.set(t.retries===0?'play-retry':'recover');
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
  finally{if(this.listenAbort===ac)this.listenAbort=null}
  return true;
 }
 stopListening(){if(this.listenAbort){this.listenAbort.abort();this.listenAbort=null}if(!this.busy())this.a.stopPlayer()}
 /* A deliberate new answer on the same question (the lesson's "say it again"): a new capture number, never a second question. */
 again(){if(!this.turn||this.busy()||!this.turn.requiresAnswer)return false;if(!['complete','recover','ready'].includes(this.state))return false;this.turn.answered=false;this.turn.played=true;this.set('ready');return true}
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
   this.cap=c;this.turn.captureSeq++;this.set('recording');
   c.onEnded=()=>{if(this.cap===c&&this.state==='recording')this.stop()};
   this.autoStop=setTimeout(()=>{if(this.cap===c&&this.state==='recording')this.stop()},this.maxMs);
   return true;
  }catch(e){
   if(this.current(g)){if(this.abort)this.abort.abort();this.cap=null;this.set('ready');try{this.a.notice&&this.a.notice('mic-unavailable',e&&(e.name||e.code))}catch(x){}}
   return false;
  }
 }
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
  if(!sample||(!local&&(!sample.bytes||sample.bytes>this.maxBytes))||!(sample.ms>0)||sample.ms>this.maxMs+2000||(!local&&sample.ms<this.minMs)){
   this.set('ready');try{this.a.notice&&this.a.notice(sample&&sample.ms<this.minMs?'too-short':'try-again')}catch(x){}return false}
  this.set('transcribing');let heard;
  for(let i=0;i<2;i++){
   const asig=this.fresh();
   try{heard=await this.deadline(Promise.resolve().then(()=>this.a.transcribe(sample,{signal:asig,turn:t.id,idempotencyId:t.id+':'+t.captureSeq,attempt:i})),asig,this.t.stt);break}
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
   t.answered=true;this.set('complete');try{this.a.accept&&this.a.accept(t.id,result,words)}catch(x){}return true;
  }catch(e){
   if(this.current(g)){if(this.abort)this.abort.abort();this.set('recover');try{this.a.notice&&this.a.notice('try-again',e.code)}catch(x){}}
   return false;
  }
 }
}

/* ---------- Browser adapters (not used under Node) ---------- */
const SILENT='data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';
/* ONE player for every sound on the page: the first tap unlocks it, and it is never unloaded (1 Jan 00:41: an untapped new Audio was refused). */
function makePlayer(o={}){
 const A=new Audio();A.preload='auto';let cur=null,unlocked=false;const stallMs=o.stallMs||8000;
 const stop=()=>{if(cur){const c=cur;cur=null;c.cancel()}try{A.pause()}catch(e){}};
 function one(url,signal){return new Promise((res,rej)=>{
  let last=-1,lastAt=Date.now(),wd=0,done=false;
  let armed=false;
  const end=(f,v)=>{if(done)return;done=true;clearInterval(wd);A.onended=A.onerror=A.ontimeupdate=A.onplaying=A.onpause=null;signal.removeEventListener('abort',ab);if(cur===me)cur=null;f(v)};
  const ab=()=>{try{A.pause()}catch(e){}end(rej,err('cancelled'))};
  const me={cancel:ab};cur=me;signal.addEventListener('abort',ab,{once:true});if(signal.aborted)return ab();
  A.onended=()=>end(res);
  A.onerror=()=>{if(A.error)end(rej,err('media-error'))};/* iOS can fire error with no A.error while swapping src: ignored (1 Jan). */
  A.ontimeupdate=()=>{if(A.currentTime!==last){last=A.currentTime;lastAt=Date.now()}};
  /* The system paused the line (a call, Siri, an alarm, headphones unplugged): offer "tap to hear" now instead of waiting for the
     deadline (break test 2 Jan). Armed only once it is really playing; the pause that comes just before "ended" is ignored. */
  A.onplaying=()=>{armed=true};
  A.onpause=()=>{if(!armed||A.ended||(A.duration&&A.currentTime>=A.duration-0.25))return;end(rej,err('interrupted'))};
  wd=setInterval(()=>{if(!A.paused&&Date.now()-lastAt>stallMs)end(rej,err('stall'))},1000);
  try{A.src=url;A.currentTime=0}catch(e){}
  const p=A.play();if(p&&p.catch)p.catch(e=>end(rej,err(e&&e.name==='NotAllowedError'?'not-allowed':'play-failed')));
 })}
 return{
  el:A,
  unlock(){if(unlocked)return;unlocked=true;try{A.src=SILENT;const p=A.play();if(p&&p.catch)p.catch(()=>{unlocked=false})}catch(e){unlocked=false}},
  async play(line,{signal}){const urls=Array.isArray(line)?line:[line];for(const u of urls){await one(u,signal)}},
  stop
 };
}
function pickMime(){const M=root.MediaRecorder;if(!M||!M.isTypeSupported)return'';for(const m of['audio/mp4;codecs=mp4a.40.2','audio/mp4','audio/webm;codecs=opus','audio/ogg;codecs=opus','audio/webm'])if(M.isTypeSupported(m))return m;return''}
/* Recorder capture (iPhone and iPad): getUserMedia only after the learner's press; every track stopped on every way out. */
async function recorderCapture(signal,o={}){
 const st=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
 let released=false;const release=()=>{if(released)return;released=true;try{st.getTracks().forEach(t=>{t.onended=t.onmute=null;t.stop()})}catch(e){}if(rec){rec.ondataavailable=rec.onstop=rec.onerror=null}};
 if(signal.aborted){release();throw err('cancelled')}
 let rec;const mime=o.mime!==undefined?o.mime:pickMime();
 try{rec=new MediaRecorder(st,mime?{mimeType:mime}:undefined)}catch(e){release();throw err('recorder-unavailable')}
 const chunks=[];const now=()=>(root.performance?performance.now():Date.now()),t0=now();
 rec.ondataavailable=e=>{if(e.data&&e.data.size)chunks.push(e.data)};
 const h={onEnded:null,mime:rec.mimeType||mime,
  finish(){return new Promise((res,rej)=>{
   const build=()=>{const blob=new Blob(chunks,{type:rec.mimeType||mime||'audio/mp4'});res({blob,bytes:blob.size,ms:now()-t0,format:blob.type})};
   if(rec.state==='inactive')return build();
   rec.onstop=build;rec.onerror=()=>rej(err('recorder-error'));try{rec.stop()}catch(e){rej(err('recorder-error'))}})},
  abort(){try{if(rec&&rec.state!=='inactive')rec.stop()}catch(e){}},
  release};
 st.getTracks().forEach(t=>{t.onended=()=>h.onEnded&&h.onEnded()});
 /* A browser that has MediaRecorder but cannot start it (WebKit without an encoder threw NotSupportedError here in the break
    tests, 2 Jan) must not keep the microphone open: release everything, then report. */
 try{rec.start(1000)}catch(e){release();throw Object.assign(err('recorder-unavailable'),{name:e&&e.name})}
 return h;
}
/* Recogniser capture (computers and Android), behind the same interface: finish() gives the words, nothing leaves the browser
   except what the browser's own recogniser does today. Tap to start, tap to finish, same as on iPhone. */
async function recogniserCapture(signal,o={}){
 const SR=root.SpeechRecognition||root.webkitSpeechRecognition;if(!SR)throw err('recogniser-unavailable');
 const r=new SR();r.lang='en-GB';r.interimResults=true;r.maxAlternatives=3;r.continuous=true;
 let fin='',live='',alts=[],conf=0,ended=false,started=false,error=null,endWait=null;const now=()=>(root.performance?performance.now():Date.now()),t0=now();
 const detach=()=>{r.onstart=r.onresult=r.onerror=r.onend=null};
 const h={onEnded:null,
  finish(){return new Promise(res=>{const out=()=>{endWait=null;res({bytes:0,ms:now()-t0,text:(fin.length>=live.length?fin:live).replace(/\s+/g,' ').trim(),alts,conf,local:true,error})};
   if(ended)return out();endWait=out;try{r.stop()}catch(e){out()}setTimeout(()=>endWait&&endWait(),3000)})},
  abort(){try{r.abort()}catch(e){}},
  release(){detach();try{r.abort()}catch(e){}}};
 await new Promise((res,rej)=>{
  const onAbort=()=>{h.release();rej(err('cancelled'))};
  r.onstart=()=>{started=true;signal.removeEventListener('abort',onAbort);res()};
  r.onerror=e=>{error=e.error;if(!ended&&/not-allowed|service-not-allowed|audio-capture/.test(e.error||''))rej(Object.assign(err('mic-blocked'),{name:e.error}))};
  r.onend=()=>{ended=true;if(!started)return rej(err('start-failed'));if(endWait)endWait();else h.onEnded&&h.onEnded()};
  r.onresult=ev=>{let f='',l='';for(let i=0;i<ev.results.length;i++){const x=ev.results[i];if(x.isFinal){f+=x[0].transcript+' ';if(!alts.length)alts=[...x].slice(1).map(a=>a.transcript);conf=x[0].confidence||conf}else l+=x[0].transcript+' '}fin=f;live=f+l};
  signal.addEventListener('abort',onAbort,{once:true});
  try{r.start()}catch(e){rej(err('start-failed'))}
  setTimeout(()=>rej(err('start-timeout')),o.startMs||8000);
 }).catch(e=>{h.release();throw e});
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
 const m=Object.assign({},typeof meta==='function'?meta():meta,{ms:Math.round(sample.ms),attempt:cleanAttempt(o.idempotencyId),type:sample.format||'audio/mp4'});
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

const api={Controller,makePlayer,recorderCapture,recogniserCapture,localTranscriber,serverTranscriber,cleanAttempt,pickMime,err,BUSY};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.B1Audio=api;
})(typeof window!=='undefined'?window:globalThis);
