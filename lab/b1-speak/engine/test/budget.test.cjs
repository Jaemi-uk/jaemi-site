// Tests for engine/budget.cjs, including Jamie's 12:03 reproductions (groups 1 and 2). Pure logic: no network, no provider.
'use strict';
const assert=require('node:assert/strict');const {Budget,unitsFor,capacity}=require('../budget.cjs');
let n=0,fail=0;const T=(name,f)=>{try{f();console.log('PASS',++n,name)}catch(e){fail++;console.log('FAIL',++n,name,'-',e.message)}};
const D=Date.parse('2027-01-05T12:00:00Z');
const denyKeeps=(B,f)=>{const s=B.snapshot();const r=f();assert.equal(r.ok,false,'expected a refusal');assert.equal(B.snapshot(),s,'a refusal changed state');return r};
function jamie8300(){const B=new Budget();
 for(let i=0;i<15;i++)assert.equal(B.startMock('m'+i,{speech:false},D).ok,true);
 for(let i=0;i<40;i++){assert.equal(B.reserveClip('c'+i,'L'+i,45,D).ok,true);B.dispatch('c'+i,D);assert.equal(B.settleClip('c'+i,45,D).units,35)}
 for(let i=0;i<6;i++)assert.equal(B.help('h'+i,100,D).ok,true);
 assert.equal(B.total(),8300);return B}
T('G1 Jamie 9,080 case: 8,300 + spendMock(920) = 8,800; spendMock(700) refused and NOTHING changes',()=>{const B=jamie8300();
 assert.deepEqual(B.spendMock('m0',920,D+1000),{ok:true,over:500});assert.equal(B.total(),8800);
 const r=denyKeeps(B,()=>B.spendMock('m1',700,D+2000));assert.equal(r.code,'day_hard_stop');assert.equal(r.giveBack,true);
 assert.equal(B.total(),8800);assert.ok(B.total()<=9000)});
T('G1 the refused mock is given back exactly once',()=>{const B=jamie8300();B.spendMock('m0',920,D);B.spendMock('m1',700,D);
 const a=B.endMock('m1',D,{failed:true}),b=B.endMock('m1',D,{failed:true});assert.equal(a.givenBack,true);assert.equal(b.already,true);assert.equal(B.startMock('m1',{speech:false},D).ok,false)});
T('G1 never above the day cap across 2,000 random calls',()=>{const B=new Budget();let s=3;const r=()=>(s=(s*1103515245+12345)%2147483648)/2147483648;
 for(let i=0;i<2000;i++){const t=D+i*1000,x=r(),k='k'+Math.floor(r()*80);
  if(x<.2)B.startMock(k,{speech:r()<.5},t);else if(x<.45)B.spendMock(k,1+Math.floor(r()*300),t);else if(x<.55)B.endMock(k,t,{failed:r()<.2});
  else if(x<.75){B.reserveClip(k,'L'+Math.floor(r()*30),1+r()*44,t);B.dispatch(k,t)}else if(x<.9)B.settleClip(k,r()*50,t);else B.help(k,1+Math.floor(r()*100),t);
  assert.ok(B.total()<=9000,'total '+B.total())}});
T('G1 midnight: a mock started 23:59 keeps its hold and can spend at 00:01',()=>{const B=new Budget();const t=Date.parse('2027-01-05T23:59:00Z');
 assert.equal(B.startMock('m',{speech:true},t).ok,true);const held=B.held();
 assert.equal(B.spendMock('m',100,t+2*60000).ok,true);assert.equal(B.dayKey,'2027-01-06');assert.equal(B.held(),held-100);assert.equal(B.total(),held)});
T('G1 midnight: the new day starts with the carried hold counted (no double admission)',()=>{const B=new Budget({mockPool:1500,mockFinish:0,day:1500});const t=Date.parse('2027-01-05T23:59:00Z');
 assert.equal(B.startMock('a',{speech:true},t).ok,true);assert.equal(B.startMock('b',{speech:true},t+2*60000).ok,true);assert.equal(B.startMock('c',{speech:true},t+2*60000).ok,false)});
T('G1 lease: a running hold past its lease is settled as SPENT, never given back blind',()=>{const B=new Budget();B.startMock('m',{speech:true},D);const u=B.held();
 B.spendMock('m',50,D+60000);B.check(D+31*60000);assert.equal(B.held(),0);assert.equal(B.used.mock,u);assert.equal(B.done.get('m').state,'expired-unknown');
 assert.equal(B.spendMock('m',10,D+32*60000).code,'no_hold');assert.equal(B.endMock('m',D+32*60000).already,true)});
T('G1 worst-case mock hold includes speech + one retry minute',()=>{const B=new Budget();assert.equal(B.mockUnits(true),420+unitsFor(360,'whisper-large-v3-turbo'));assert.equal(B.mockUnits(false),420)});
T('G2 one learner, 12 simultaneous 45 s answers: only 10 accepted (cap 374 counts open holds)',()=>{const B=new Budget();let ok=0;
 for(let i=0;i<12;i++){if(B.reserveClip('x'+i,'L1',45,D).ok)ok++}assert.equal(ok,10);assert.equal(B.learnerUse('L1'),350)});
T('G2 reserve 1 s, settle 45 s: charged 35 (real length), overage flagged, no clamp',()=>{const B=new Budget();B.reserveClip('c','L',1,D);B.dispatch('c',D);
 const r=B.settleClip('c',45,D);assert.equal(r.units,35);assert.equal(r.over,34);assert.equal(B.used.lesson,35);assert.equal(B.learnerUse('L'),35)});
T('G2 bad inputs refused, nothing changes (NaN, negative, fraction, too long, empty id, unknown model)',()=>{const B=new Budget();B.help('seed',10,D);
 for(const f of [()=>B.help('a',NaN,D),()=>B.help('b',-100,D),()=>B.help('c',1.5,D),()=>B.help('d',101,D),()=>B.help('',5,D),()=>B.spendMock('none',5,D),
  ()=>B.reserveClip('e','L',NaN,D),()=>B.reserveClip('f','L',-3,D),()=>B.reserveClip('g','L',46,D),()=>B.reserveClip('h','',5,D),()=>B.reserveClip('i','L',Infinity,D)])denyKeeps(B,f);
 assert.throws(()=>new Budget({model:'gpt'}));assert.throws(()=>B.check(NaN))});
T('G2 help is idempotent per id: help("same",17) twice adds 17 once',()=>{const B=new Budget();B.help('same',17,D);assert.equal(B.help('same',17,D).already,true);assert.equal(B.used.help,17)});
T('G2 one life per answer id: settled id never reserved, run or charged again',()=>{const B=new Budget();B.reserveClip('a','L',10,D);B.dispatch('a',D);B.settleClip('a',10,D);
 const u=B.used.lesson;const r=denyKeeps(B,()=>B.reserveClip('a','L',10,D));assert.equal(r.code,'already_done');assert.equal(B.settleClip('a',10,D).already,true);assert.equal(B.used.lesson,u)});
T('G2 a dispatched answer cannot be cancelled; if its result is lost it expires as charged in full',()=>{const B=new Budget();B.reserveClip('a','L',20,D);B.dispatch('a',D);
 assert.equal(B.dispatch('a',D).code,'in_flight');assert.equal(B.cancelClip('a',D).code,'in_flight');B.check(D+3*60000);assert.equal(B.used.lesson,unitsFor(20,'whisper-large-v3-turbo'));assert.equal(B.done.get('a').state,'expired-unknown')});
T('G2 an answer that never reached the provider can be given back once',()=>{const B=new Budget();B.reserveClip('a','L',20,D);assert.equal(B.cancelClip('a',D).ok,true);assert.equal(B.total(),0);assert.equal(B.reserveClip('a','L',20,D).code,'already_done')});
T('G2 impossible settled length is charged as booked and flagged',()=>{const B=new Budget();B.reserveClip('a','L',20,D);B.dispatch('a',D);const r=B.settleClip('a',9999,D);assert.equal(r.flag,true);assert.equal(r.units,unitsFor(20,'whisper-large-v3-turbo'))});
T('G2 honest capacity: recorded mocks running at once at £0 (model pools) is well under 20',()=>{const c=capacity();assert.equal(c.perRecordedMock,700);assert.equal(c.simultaneousRecorded,9);
 const p=capacity({mockPool:8500});assert.equal(p.simultaneousRecorded,11)});
console.log(fail?`FAILED ${fail} of ${n}`:`ALL ${n} PASS (model only: no provider, no money)`);process.exit(fail?1:0);
