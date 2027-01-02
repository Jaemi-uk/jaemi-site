// One daily budget for ALL free AI work: speech-to-text (iPhone/iPad answers), the mock examiner + report, lesson help.
// Pure logic (no I/O): the same class is meant to run inside the existing Ledger Durable Object, which is single-threaded,
// so every reserve/settle is atomic. Units = Cloudflare Neurons. Private build 2 Jan 2027; NOT deployed.
'use strict';
const RATE={whisper:41.14,'whisper-large-v3-turbo':46.63}; // Neurons per audio minute (Cloudflare pricing page, checked 2 Jan 2027)
const DEFAULTS={
 day:9000,            // our hard stop; Cloudflare's free allowance is 10,000/day (resets 00:00 UTC)
 model:'whisper-large-v3-turbo',
 mockLLM:420,         // held per mock for examiner turns + report (31 Dec measured 404)
 mockSpeechMin:5,     // held per mock for the learner's recorded answers (iPhone/iPad only; computers/Android use the browser's own recogniser)
 mockFinish:600,      // kept back so a running mock always finishes
 mockPool:7000,       // mocks may hold at most this much (LLM + speech), finish buffer included
 lessonPool:1400,     // recorded lesson answers, all learners together
 learnerSpeechMin:8,  // recorded lesson speech per learner per day (about 60 answers of 8 s)
 helpPool:600,        // "How do I say this?" and lesson checks
 clipMaxSec:45,       // longest lesson answer accepted (page stops at 45 s)
 holdTtlMs:{mock:25*60000,clip:2*60000,help:60000}};
const unitsFor=(sec,model)=>Math.ceil(sec/60*RATE[model]);
class Budget{
 constructor(cfg={}){this.c={...DEFAULTS,...cfg};this.c.holdTtlMs={...DEFAULTS.holdTtlMs,...(cfg.holdTtlMs||{})};this.rollover('1970-01-01')}
 rollover(day){this.dayKey=day;this.used={mock:0,lesson:0,help:0};this.holds=new Map();this.learner=new Map();this.log=[]}
 check(now){const d=new Date(now).toISOString().slice(0,10);if(d!==this.dayKey)this.rollover(d);for(const [k,h] of this.holds)if(now>h.exp&&!h.running)this.holds.delete(k)}
 held(kind){let n=0;for(const h of this.holds.values())if(!kind||h.kind===kind)n+=h.units-h.spent;return n}
 total(){return this.used.mock+this.used.lesson+this.used.help+this.held()}
 poolUse(kind){return this.used[kind]+this.held(kind)}
 deny(code,now,key){this.log.push({t:now,key,deny:code});return{ok:false,code}}
 /* Mock start: the WHOLE mock is held before Start (Jamie: reserve complete before start), or the learner is told at Start and
    nothing is used. speech=true only for iPhone/iPad (recorded answers). */
 startMock(key,{speech},now){this.check(now);if(this.holds.has(key))return{ok:true,already:true};
  const units=this.c.mockLLM+(speech?unitsFor(this.c.mockSpeechMin*60,this.c.model):0);
  if(this.poolUse('mock')+units>this.c.mockPool-this.c.mockFinish)return this.deny('mock_full',now,key);
  if(this.total()+units>this.c.day-this.c.mockFinish)return this.deny('day_full',now,key);
  this.holds.set(key,{kind:'mock',units,spent:0,exp:now+this.c.holdTtlMs.mock,running:true});return{ok:true,units}}
 /* A running mock spends from its own hold first, then from the finish buffer: never stopped half-way. */
 spendMock(key,units,now){this.check(now);const h=this.holds.get(key);if(!h)return this.deny('no_hold',now,key);
  const fromHold=Math.min(units,h.units-h.spent);h.spent+=fromHold;const over=units-fromHold;
  if(over>0){if(this.total()+over>this.c.day)return this.deny('day_hard_stop',now,key);this.used.mock+=over}
  this.used.mock+=fromHold;return{ok:true,over}}
 endMock(key,now){this.check(now);const h=this.holds.get(key);if(!h)return{ok:false};this.holds.delete(key);return{ok:true,returned:h.units-h.spent}}
 /* One recorded lesson answer: held from the declared length (server re-checks size/length), settled to the real length. */
 reserveClip(key,learner,sec,now){this.check(now);if(this.holds.has(key))return{ok:true,already:true};
  if(!(sec>0)||sec>this.c.clipMaxSec)return this.deny('bad_length',now,key);
  const units=unitsFor(sec,this.c.model),mine=this.learner.get(learner)||0,cap=unitsFor(this.c.learnerSpeechMin*60,this.c.model);
  if(mine+units>cap)return this.deny('learner_today',now,key);
  if(this.poolUse('lesson')+units>this.c.lessonPool)return this.deny('lesson_full',now,key);
  if(this.total()+units>this.c.day-this.c.mockFinish)return this.deny('day_full',now,key);
  this.holds.set(key,{kind:'lesson',learner,units,spent:0,exp:now+this.c.holdTtlMs.clip});return{ok:true,units}}
 settleClip(key,realSec,now){this.check(now);const h=this.holds.get(key);if(!h)return{ok:false};this.holds.delete(key);
  const u=Math.min(h.units,unitsFor(realSec,this.c.model));this.used.lesson+=u;this.learner.set(h.learner,(this.learner.get(h.learner)||0)+u);return{ok:true,units:u}}
 cancelClip(key){return this.holds.delete(key)}
 help(key,units,now){this.check(now);if(this.poolUse('help')+units>this.c.helpPool)return this.deny('help_full',now,key);
  if(this.total()+units>this.c.day-this.c.mockFinish)return this.deny('day_full',now,key);this.used.help+=units;return{ok:true}}
}
module.exports={Budget,DEFAULTS,RATE,unitsFor};
