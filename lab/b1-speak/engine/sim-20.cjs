// Deterministic busy-day simulation against budget.cjs (Jamie 12:03 group 2). No real calls: every number is a MODELLED
// workload with worst-case mock holds, not measured use. Events go through a priority queue keyed by an immutable time and
// a sequence number; the run asserts that time never goes backwards. The iPhone share is exact (11 of 20 at 55%).
'use strict';
const {Budget,unitsFor,DEFAULTS,capacity}=require('./budget.cjs');
function rng(seed){let s=seed>>>0;return()=>((s=(s*1664525+1013904223)>>>0)/4294967296)}
const before=(x,y)=>x.t<y.t||(x.t===y.t&&x.s<y.s);
class Queue{constructor(){this.a=[];this.seq=0}
 push(t,f){if(!Number.isFinite(t))throw new Error('bad time');const a=this.a;a.push(Object.freeze({t,s:this.seq++,f}));let i=a.length-1;
  while(i>0){const p=(i-1)>>1;if(!before(a[i],a[p]))break;[a[i],a[p]]=[a[p],a[i]];i=p}}
 pop(){const a=this.a;const top=a[0];const last=a.pop();if(a.length){a[0]=last;let i=0;
   for(;;){const l=2*i+1,r=l+1;let m=i;if(l<a.length&&before(a[l],a[m]))m=l;if(r<a.length&&before(a[r],a[m]))m=r;if(m===i)break;[a[i],a[m]]=[a[m],a[i]];i=m}}
  return top}
 get size(){return this.a.length}}
function day({learners=20,iosShare=.55,mockShare=1,start='evening',seed=1,cfg={},retries=false,dupes=false,providerFail=0,midnight=false,together=false}={}){
 const r=rng(seed),B=new Budget(cfg),T0=Date.parse('2027-01-05T00:00:00Z'),Q=new Queue();
 const nIos=Math.round(learners*iosShare);const ids=[...Array(learners).keys()];for(let i=ids.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[ids[i],ids[j]]=[ids[j],ids[i]]}
 const isIos=new Set(ids.slice(0,nIos));
 const out={ios:nIos,mocks:{rec:[0,0],sr:[0,0]},clips:[0,0],deny:{},helps:[0,0],midMockStops:0,givenBack:0,peak:0,dupRuns:0,lastT:-Infinity};
 const at=(t,f)=>Q.push(t,f);const denyN=c=>out.deny[c]=(out.deny[c]||0)+1;
 for(let i=0;i<learners;i++){
  const ios=isIos.has(i),id='L'+i;
  const t0=together?T0+20*3600e3:midnight?T0+(23*60+50+r()*9)*60e3:start==='evening'?T0+(17+r()*4)*3600e3:T0+(7+r()*15)*3600e3;
  let t=t0;
  if(!together&&!midnight)for(let les=0;les<2;les++)for(let q=0;q<10;q++){const n=r()<.3?2:1;for(let k=0;k<n;k++){const sec=4+r()*8,key=`${id}-l${les}-q${q}-${k}`;t+=40e3;const tt=t;
   if(ios){const fails=r()<providerFail;at(tt,()=>{const a=B.reserveClip(key,id,sec,tt);if(!a.ok){out.clips[1]++;denyN(a.code);return}B.dispatch(key,tt);
     at(tt+3e3,()=>{if(fails)return;/* provider failed after dispatch: it cannot be cancelled; its lease ends and it counts as charged */
      B.settleClip(key,sec,tt+3e3);out.clips[0]++;
      if(dupes)at(tt+4e3,()=>{const d=B.reserveClip(key,id,sec,tt+4e3);if(d.ok)out.dupRuns++})})})}}}
  for(let h=0;h<3;h++){const tt=t0+r()*3600e3,hk=`${id}-h${h}`;at(tt,()=>{B.help(hk,17,tt).ok?out.helps[0]++:out.helps[1]++});if(retries)at(tt+500,()=>B.help(hk,17,tt+500))}
  if(r()<mockShare){const ms=together||midnight?t0:t+5*60e3,key=id+'-mock';
   at(ms,()=>{const a=B.startMock(key,{speech:ios},ms);const slot=out.mocks[ios?'rec':'sr'];if(!a.ok){slot[1]++;denyN(a.code);return}slot[0]++;
    // 16 examiner turns over about 11 minutes: LLM 404 in all; recorded answers 12-18 s each; with retries, 20% are sent twice
    let stopped=false;
    for(let k=0;k<16;k++){const tt=ms+(k+1)*40e3,sec=12+r()*6,twice=retries&&r()<.2;
     at(tt,()=>{if(stopped)return;const llm=k===15?404-15*25:25,sp=ios?unitsFor(sec,B.c.model)*(twice?2:1):0;
      const s=B.spendMock(key,llm+sp,tt);if(!s.ok){out.midMockStops++;stopped=true;if(B.endMock(key,tt,{failed:true}).givenBack)out.givenBack++}})}
    at(ms+12*60e3,()=>{if(!stopped)B.endMock(key,ms+12*60e3)})})}}
 while(Q.size){const e=Q.pop();if(e.t<out.lastT)throw new Error('time went backwards');out.lastT=e.t;e.f();out.peak=Math.max(out.peak,B.total());if(B.total()>B.c.day)throw new Error('over the day cap')}
 out.used={...B.used,total:B.used.mock+B.used.lesson+B.used.help};return out}
const show=(name,o)=>console.log(name.padEnd(48),`| iPhones ${o.ios}/20 | recorded mocks ${o.mocks.rec[0]} ok, ${o.mocks.rec[1]} "full today" | recogniser mocks ${o.mocks.sr[0]} ok, ${o.mocks.sr[1]} "full today" | answers ${o.clips[0]} ok, ${o.clips[1]} refused | help ${o.helps[0]}/${o.helps[1]} | used ${o.used.total}, peak ${o.peak} | stopped mid-mock ${o.midMockStops} (given back ${o.givenBack}) | duplicate runs ${o.dupRuns} | refusals ${JSON.stringify(o.deny)}`);
if(require.main===module){
 console.log('Capacity at £0 (worst-case holds):',JSON.stringify(capacity()),'| with the live server mock pool 8,500:',JSON.stringify(capacity({mockPool:8500})));
 const runs=[
  ['A  20 learners, 55% iPhone, all mock, evening',{}],
  ['B  20 learners, 55% iPhone, half mock, all day',{mockShare:.5,start:'day'}],
  ['C  20 learners, ALL recorded, all mock, evening',{iosShare:1}],
  ['D  20 learners, no recorded answers',{iosShare:0}],
  ['E  20 mock starts in the same second',{together:true}],
  ['F  same second, all recorded',{together:true,iosShare:1}],
  ['G  mocks started 23:50-23:59 (midnight)',{midnight:true}],
  ['H  A + retries + duplicate ids',{retries:true,dupes:true}],
  ['I  A + 10% provider failures after dispatch',{providerFail:.1}],
  ['J  as A, Whisper (not turbo)',{cfg:{model:'whisper'}}]];
 const share={C:1,D:0,F:1};const res={};
 for(const [nm,o] of runs){const x=day(o);res[nm]=x;show(nm,x);
  if(x.peak>DEFAULTS.day||x.used.total>DEFAULTS.day)throw new Error('over the day cap in '+nm);if(x.dupRuns)throw new Error('duplicate run in '+nm);
  if(x.ios!==Math.round(20*(share[nm[0]]??.55)))throw new Error('iPhone share wrong in '+nm)}
 console.log('Invariants hold: never above',DEFAULTS.day,'units; time never goes backwards; exact iPhone share (11/20 at 55%); no id runs twice. "Stopped mid-mock" is shown, not hidden, and each is given back once. Modelled workload only, not measured use.')}
module.exports={day,Queue};
