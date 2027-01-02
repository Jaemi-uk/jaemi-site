// Deterministic 20-learner day against budget.cjs. No real calls: every number is a modelled workload, not measured use.
'use strict';
const {Budget,unitsFor,DEFAULTS}=require('./budget.cjs');
function rng(seed){let s=seed>>>0;return()=>((s=(s*1664525+1013904223)>>>0)/4294967296)}
function day({learners=20,iosShare=.55,mockShare=1,peak=true,seed=1,cfg={}}={}){
 const r=rng(seed),B=new Budget(cfg),T0=Date.parse('2027-01-05T00:00:00Z'),ev=[];const add=(t,f)=>ev.push({t,f});
 const out={mocks:{ios:[0,0],other:[0,0]},clips:[0,0],clipDeny:{},helps:[0,0],midMockStops:0,peak:0,learnersBlocked:0};
 for(let i=0;i<learners;i++){
  const ios=r()<iosShare,id='L'+i,start=T0+(peak?(17+r()*4):(7+r()*15))*3600e3;let t=start;
  // two lessons: about 10 answers each, 30% said again; recorded (units) only on iPhone/iPad
  for(let les=0;les<2;les++)for(let q=0;q<10;q++){const n=r()<.3?2:1;for(let k=0;k<n;k++){const sec=4+r()*8,key=`${id}-l${les}-q${q}-${k}`;t+=40e3;
   if(ios)add(t,()=>{const a=B.reserveClip(key,id,sec,t);if(!a.ok){out.clips[1]++;out.clipDeny[a.code]=(out.clipDeny[a.code]||0)+1;return}B.settleClip(key,sec*(0.9+r()*0.1),t+3e3);out.clips[0]++})}}
  for(let h=0;h<3;h++){const tt=start+r()*3600e3;add(tt,()=>{B.help(`${id}-h${h}`,17,tt).ok?out.helps[0]++:out.helps[1]++})}
  if(r()<mockShare){const ms=t+5*60e3,key=id+'-mock';
   add(ms,()=>{const a=B.startMock(key,{speech:ios},ms);const slot=out.mocks[ios?'ios':'other'];if(!a.ok){slot[1]++;return}slot[0]++;
    // 16 examiner turns over ~11 minutes: LLM ~404 in all; iPhone answers ~15 s each (about 4 minutes of speech)
    for(let k=0;k<16;k++){const tt=ms+(k+1)*40e3;add(tt,()=>{const llm=k===15?404-15*25:25,sp=ios?unitsFor(12+r()*6,B.c.model):0;const s=B.spendMock(key,llm+sp,tt);if(!s.ok)out.midMockStops++})}
    add(ms+12*60e3,()=>B.endMock(key,ms+12*60e3))})}}
 ev.sort((a,b)=>a.t-b.t);for(const e of ev){e.f();out.peak=Math.max(out.peak,B.total())}
 out.used={...B.used,total:B.used.mock+B.used.lesson+B.used.help};return out}
const show=(name,o)=>console.log(name.padEnd(46),`mocks iPhone ${o.mocks.ios[0]} ok/${o.mocks.ios[1]} told "full today"`.padEnd(38),`others ${o.mocks.other[0]}/${o.mocks.other[1]}`.padEnd(14),`answers ${o.clips[0]}/${o.clips[1]} ${JSON.stringify(o.clipDeny)}`.padEnd(44),`help ${o.helps[0]}/${o.helps[1]}`,`| used ${o.used.total} peak ${o.peak} | mid-mock stops ${o.midMockStops}`);
console.log('Pools:',JSON.stringify({day:DEFAULTS.day,mockPool:DEFAULTS.mockPool,finish:DEFAULTS.mockFinish,lessonPool:DEFAULTS.lessonPool,help:DEFAULTS.helpPool,perIPhoneMock:DEFAULTS.mockLLM+unitsFor(DEFAULTS.mockSpeechMin*60,DEFAULTS.model),perOtherMock:DEFAULTS.mockLLM}));
const runs=[
 ['A  20 learners, 55% iPhone, all mock, evening',{}],
 ['B  20 learners, 55% iPhone, half mock, all day',{mockShare:.5,peak:false}],
 ['C  20 learners, ALL iPhone, all mock, evening',{iosShare:1}],
 ['D  20 learners, no iPhone (today, no speech)',{iosShare:0}],
 ['E  as A, Whisper (not turbo)',{cfg:{model:'whisper'}}]];
const res={};for(const [n,o] of runs){res[n]=day(o);show(n,res[n])}
// invariants
for(const [n,o] of Object.entries(res)){if(o.peak>DEFAULTS.day||o.used.total>DEFAULTS.day||o.midMockStops)throw new Error('budget broken in '+n)}
console.log('Invariants hold in every run: never above',DEFAULTS.day,'units, no mock stopped half-way. Modelled workload only, not measured use.');
