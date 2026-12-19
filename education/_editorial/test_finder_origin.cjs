/* Public/synthetic provider fixtures; no network. */
const assert=require('node:assert/strict');
const {fixture}=require('./test_finder_helper.cjs');
const letters='ABDEFGHJLNPQRSTUWXYZ';
const rows=n=>Array.from({length:n},(_,i)=>({attributes:{pcds:'MK8 '+Math.floor(i/400)+letters[Math.floor(i/20)%20]+letters[i%20],lat:52.03,long:-0.81,gridind:1,ctry26cd:'E92000001',doterm:null}}));
const service=(features,count=features.length,change=x=>x)=>async u=>{const q=new URL(u).searchParams;return{ok:true,json:async()=>change(q.get('returnCountOnly')?{count}:{features:features.slice(+q.get('resultOffset'),+q.get('resultOffset')+1000)},q)}};
async function run(){
 let cases=0;const f=fixture(),signal=new AbortController().signal;
 const ref=await f.api.postcodeUnitReference('MK8 1AA','MK8',505,signal);assert.equal(ref.precision_kind,'postcode_unit_reference');assert.equal(ref.latitude,52.031811);assert.equal(ref.source_date,'2026-11');cases++;
 assert.equal(f.requests.length,2);for(const r of f.requests){const u=new URL(r.url);assert.ok(u.searchParams.get('where').includes("pcds LIKE 'MK8 %'"));assert.ok(!decodeURIComponent(r.url).includes('MK8 1AA'));assert.ok(!r.url.includes('MK81AA'));assert.equal(r.credentials,'omit');assert.equal(r.referrerPolicy,'no-referrer');assert.ok(u.searchParams.get('outFields')?.includes('doterm')||u.searchParams.has('returnCountOnly'));}cases++;
 await f.api.postcodeUnitReference('MK8 0AB','MK8',505,signal);assert.equal(f.requests.length,2);const c=new AbortController();c.abort();await assert.rejects(f.api.postcodeUnitReference('MK8 1AA','MK8',505,c.signal),e=>e.kind==='aborted');cases++;
 const g=fixture();await g.api.postcodeUnitReference('MK8 1AA','MK8',1001,signal,service(rows(1001)));cases++;
 const batch=fixture(),issued=[];let releaseCount,settled=false;const countPending=new Promise(r=>releaseCount=r);const parallel=async u=>{const q=new URL(u).searchParams;issued.push(q.has('returnCountOnly')?'count':q.get('resultOffset'));return{ok:true,json:async()=>q.has('returnCountOnly')?await countPending:{features:rows(2792).slice(+q.get('resultOffset'),+q.get('resultOffset')+1000)}}};const waiting=batch.api.postcodeUnitReference('MK8 1AA','MK8',2792,signal,parallel).then(x=>{settled=true;return x});await new Promise(setImmediate);assert.deepEqual(issued,['count','0','1000','2000']);assert.equal(settled,false);releaseCount({count:2792});await waiting;cases++;
 async function rejected(features,count,change,kind='invalid_source_rows'){
  const q=fixture();await assert.rejects(q.api.postcodeUnitReference('MK8 0AA','MK8',features.length,signal,service(features,count,change)),e=>e.kind===kind);cases++;
 }
 for(const value of [null,'',false]){const a=rows(2);a[0].attributes.long=value;await rejected(a,2,x=>x);}
 for(const [key,value]of [['doterm','202611'],['doterm',undefined],['gridind','1'],['gridind',7],['ctry26cd','N92000002'],['pcds','MK8 0CC']]){const a=rows(2);a[0].attributes[key]=value;await rejected(a,2,x=>x);}
 const dupe=rows(2);dupe[1]=dupe[0];await rejected(dupe,2,x=>x);const reversed=rows(2).reverse();await rejected(reversed,2,x=>x);
 await rejected(rows(2),3,x=>x,'count_mismatch');await rejected(rows(2),2,(x,q)=>q.has('returnCountOnly')?x:{features:[rows(2)[0]]},'partial');
 const missing=fixture();await assert.rejects(missing.api.postcodeUnitReference('MK8 9ZZ','MK8',505,signal),e=>e.kind==='postcode_not_in_snapshot');cases++;
 const lower=rows(2);lower[0].attributes.gridind=5;const low=await fixture().api.postcodeUnitReference('MK8 0AA','MK8',2,signal,service(lower));assert.equal(low.precision_kind,'lower_precision_postcode_reference');cases++;
 let called=false;await assert.rejects(fixture().api.postcodeUnitReference('BT1 1AA','BT1',2,signal,async()=>{called=true}),e=>e.kind==='licence_unavailable');assert.equal(called,false);cases++;
 await assert.rejects(fixture().api.districtPostcodeRows("MK8' OR 1=1",2,signal,async()=>{called=true}),e=>e.kind==='source_unavailable');cases++;
 console.log(JSON.stringify({test:'ONS provider fixtures; public and synthetic data, no network',cases,status:'passed'},null,2));
}
module.exports={run};if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1});
