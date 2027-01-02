// One daily budget for ALL free AI work: speech-to-text (recorded answers), the mock examiner + report, lesson help.
// Pure logic (no I/O): the same class is meant to run inside the existing Ledger Durable Object, which is single-threaded,
// so every call below is atomic. Units = Cloudflare Neurons. Private build 2 Jan 2027; NOT deployed. The server (Jaemi Pay
// speech.js) mirrors these rules; this file is the model and its tests, not the production ledger.
//
// Rules after Jamie's 12:03 review (groups 1 and 2):
//  - every check happens BEFORE any state changes; a refused call leaves every counter, hold and outcome exactly as it was
//    (apart from one "denied" log line);
//  - inputs are validated: units are positive whole numbers, seconds are finite and positive, the model is known;
//  - holds survive midnight: a mock started at 23:59 keeps its whole hold in the new day; the new day starts with the
//    outstanding holds already counted;
//  - every hold has a lease; when it runs out, whatever it had not settled is counted as SPENT (never given back blind),
//    because a dispatched call may already have been charged;
//  - every recorded answer has one id and one life: reserved -> dispatched -> settled (charged), or cancelled (only if it
//    was never dispatched), or expired (unknown = charged in full). The same id never runs or charges twice;
//  - a lesson answer is settled at its REAL length, even above what was booked (flagged as overage, never clamped);
//  - the per-learner cap counts that learner's outstanding holds too;
//  - help is idempotent per id.
'use strict';
const RATE={whisper:41.14,'whisper-large-v3-turbo':46.63}; // Neurons per audio minute (Cloudflare pricing page, checked 2 Jan 2027)
const DEFAULTS={
 day:9000,            // our hard stop; Cloudflare's free allowance is 10,000/day (resets 00:00 UTC)
 model:'whisper-large-v3-turbo',
 mockLLM:420,         // held per mock for examiner turns + report (31 Dec measured 404)
 mockSpeechMin:5,     // held per recorded mock for the learner's answers (the 10-minute mock has about 4 minutes of answers)
 mockRetryMin:1,      // plus one minute for the single allowed retry of failed answers
 mockFinish:600,      // kept back so a running mock can finish
 mockPool:7000,       // mocks may hold at most this much (LLM + speech), finish buffer included
 lessonPool:1400,     // recorded lesson answers, all learners together
 learnerSpeechMin:8,  // recorded lesson speech per learner per day
 helpPool:600,        // "How do I say this?" and lesson checks
 helpMax:100,         // largest single help call
 clipMaxSec:45,       // longest lesson answer accepted (page stops at 45 s)
 clipSettleMaxSec:60, // the most a settled answer may claim (anything else is impossible: charged as booked + flagged)
 leaseMs:{mock:30*60000,clip:2*60000}};
const isInt=n=>Number.isInteger(n)&&n>0;
const isSec=n=>typeof n==='number'&&Number.isFinite(n)&&n>0;
const unitsFor=(sec,model)=>{if(!RATE[model])throw new Error('unknown model');return Math.ceil(sec/60*RATE[model])};
const dayOf=t=>new Date(t).toISOString().slice(0,10);
class Budget{
 constructor(cfg={}){
  this.c={...DEFAULTS,...cfg};this.c.leaseMs={...DEFAULTS.leaseMs,...(cfg.leaseMs||{})};
  if(!RATE[this.c.model])throw new Error('unknown model '+this.c.model);
  this.dayKey='';this.used={mock:0,lesson:0,help:0};this.learnerUsed=new Map();
  this.holds=new Map();   // id -> {kind, learner, units, spent, exp, state, over}
  this.done=new Map();    // id -> final outcome (kept until the day after, so a repeat never runs or charges again)
  this.log=[];
 }
 /* New UTC day: counters start again, but holds that are still open are carried in full (held() counts them). */
 rollover(day){this.dayKey=day;this.used={mock:0,lesson:0,help:0};this.learnerUsed=new Map();
  for(const [k,v] of this.done)if(v.keepUntil<day)this.done.delete(k)}
 check(now){
  if(!Number.isFinite(now))throw new Error('bad time');
  const d=dayOf(now);if(d!==this.dayKey)this.rollover(d);
  for(const [k,h] of this.holds)if(now>h.exp){this.holds.delete(k);const rest=h.units-h.spent;this.used[h.kind]+=rest;
   if(h.kind==='lesson')this.learnerUsed.set(h.learner,(this.learnerUsed.get(h.learner)||0)+rest);
   this.finish(k,{state:'expired-unknown',charged:h.spent+h.over+rest},now);this.log.push({t:now,key:k,expired:rest})}
 }
 finish(id,v,now){this.done.set(id,{...v,keepUntil:dayOf(now+86400000)})}
 held(kind){let n=0;for(const h of this.holds.values())if(!kind||h.kind===kind)n+=h.units-h.spent;return n}
 total(){return this.used.mock+this.used.lesson+this.used.help+this.held()}
 poolUse(kind){return this.used[kind]+this.held(kind)}
 learnerUse(learner){let n=this.learnerUsed.get(learner)||0;for(const h of this.holds.values())if(h.kind==='lesson'&&h.learner===learner)n+=h.units-h.spent;return n}
 deny(code,now,key){this.log.push({t:now,key,deny:code});return{ok:false,code}}
 mockUnits(speech){return this.c.mockLLM+(speech?unitsFor((this.c.mockSpeechMin+this.c.mockRetryMin)*60,this.c.model):0)}
 /* Mock start: the WHOLE worst-case mock is held before Start, or the learner is told kindly at Start and nothing is used. */
 startMock(key,{speech}={},now){this.check(now);if(typeof key!=='string'||!key)return this.deny('bad_id',now,key);
  if(this.holds.has(key))return{ok:true,already:true};if(this.done.has(key))return this.deny('already_done',now,key);
  const units=this.mockUnits(!!speech);
  if(this.poolUse('mock')+units>this.c.mockPool-this.c.mockFinish)return this.deny('mock_full',now,key);
  if(this.total()+units>this.c.day-this.c.mockFinish)return this.deny('day_full',now,key);
  this.holds.set(key,{kind:'mock',units,spent:0,exp:now+this.c.leaseMs.mock,state:'running',over:0});return{ok:true,units}}
 /* A running mock spends from its own hold first, then from the finish buffer. Checked before anything changes: a refusal
    leaves everything as it was and tells the page to give the mock back (exactly once, through endMock(...,{failed:true})). */
 spendMock(key,units,now){this.check(now);if(!isInt(units))return this.deny('bad_units',now,key);
  const h=this.holds.get(key);if(!h||h.kind!=='mock')return this.deny('no_hold',now,key);
  const fromHold=Math.min(units,h.units-h.spent),over=units-fromHold;
  if(over>0&&this.total()+over>this.c.day)return Object.assign(this.deny('day_hard_stop',now,key),{giveBack:true});
  h.spent+=fromHold;h.over+=over;this.used.mock+=units;return{ok:true,over}}
 endMock(key,now,{failed=false}={}){this.check(now);const h=this.holds.get(key);
  if(!h||h.kind!=='mock'){const d=this.done.get(key);return d?{ok:true,already:true,givenBack:!!d.givenBack}:{ok:false}}
  this.holds.delete(key);this.finish(key,{state:failed?'failed':'ended',charged:h.spent+h.over,givenBack:failed},now);
  return{ok:true,returned:h.units-h.spent,givenBack:failed}}
 /* One recorded lesson answer. Held from a length the server has CHECKED from the audio itself (not the page's claim). */
 reserveClip(key,learner,sec,now){this.check(now);
  if(typeof key!=='string'||!key||typeof learner!=='string'||!learner)return this.deny('bad_id',now,key);
  if(this.holds.has(key))return{ok:true,already:true};
  if(this.done.has(key))return Object.assign(this.deny('already_done',now,key),{outcome:this.done.get(key).state});
  if(!isSec(sec)||sec>this.c.clipMaxSec)return this.deny('bad_length',now,key);
  const units=unitsFor(sec,this.c.model),cap=unitsFor(this.c.learnerSpeechMin*60,this.c.model);
  if(this.learnerUse(learner)+units>cap)return this.deny('learner_today',now,key);
  if(this.poolUse('lesson')+units>this.c.lessonPool)return this.deny('lesson_full',now,key);
  if(this.total()+units>this.c.day-this.c.mockFinish)return this.deny('day_full',now,key);
  this.holds.set(key,{kind:'lesson',learner,units,spent:0,exp:now+this.c.leaseMs.clip,state:'reserved',over:0});return{ok:true,units}}
 /* The call is about to go to the provider: from now on the hold can no longer be cancelled, only settled or expire. */
 dispatch(key,now){this.check(now);const h=this.holds.get(key);if(!h||h.kind!=='lesson')return this.deny('no_hold',now,key);
  if(h.state==='dispatched')return this.deny('in_flight',now,key);h.state='dispatched';return{ok:true}}
 /* Settled at the REAL billed length, even above the booking (flagged). An impossible length is charged as booked + flagged. */
 settleClip(key,realSec,now){this.check(now);const h=this.holds.get(key);
  if(!h||h.kind!=='lesson'){const d=this.done.get(key);return d?{ok:true,already:true,units:d.charged}:{ok:false,code:'no_hold'}}
  let u,flag=false;
  /* Like the server: settled to max(booked, real), never below the booking (a dispatched clip settled at 0 s still costs what was booked). */
  if(typeof realSec==='number'&&Number.isFinite(realSec)&&realSec>=0&&realSec<=this.c.clipSettleMaxSec)u=Math.max(h.units,unitsFor(realSec,this.c.model));
  else{u=h.units;flag=true}
  const over=Math.max(0,u-h.units);this.holds.delete(key);this.used.lesson+=u;
  this.learnerUsed.set(h.learner,(this.learnerUsed.get(h.learner)||0)+u);
  this.finish(key,{state:'charged',charged:u},now);return{ok:true,units:u,over,flag}}
 /* Only an answer that never reached the provider can be given back. */
 cancelClip(key,now){this.check(now);const h=this.holds.get(key);if(!h||h.kind!=='lesson')return{ok:false};
  if(h.state==='dispatched')return this.deny('in_flight',now,key);
  this.holds.delete(key);this.finish(key,{state:'uncharged',charged:0},now);return{ok:true}}
 help(key,units,now){this.check(now);if(typeof key!=='string'||!key)return this.deny('bad_id',now,key);
  if(!isInt(units)||units>this.c.helpMax)return this.deny('bad_units',now,key);
  if(this.done.has(key))return{ok:true,already:true};
  if(this.poolUse('help')+units>this.c.helpPool)return this.deny('help_full',now,key);
  if(this.total()+units>this.c.day-this.c.mockFinish)return this.deny('day_full',now,key);
  this.used.help+=units;this.finish(key,{state:'charged',charged:units},now);return{ok:true}}
 /* Everything except the log, for "a refusal changes nothing" tests. */
 snapshot(){return JSON.stringify({d:this.dayKey,u:this.used,l:[...this.learnerUsed],h:[...this.holds],x:[...this.done]})}
}
/* Honest capacity at £0, before any lesson use: how many mocks can be running at once. */
function capacity(cfg={}){const B=new Budget(cfg),c=B.c,ios=B.mockUnits(true),other=B.mockUnits(false),room=c.mockPool-c.mockFinish;
 return{perRecordedMock:ios,perRecogniserMock:other,simultaneousRecorded:Math.floor(room/ios),simultaneousRecogniser:Math.floor(room/other)}}
module.exports={Budget,DEFAULTS,RATE,unitsFor,capacity};
