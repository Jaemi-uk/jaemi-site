/* Executable state/render fixtures, not browser or device acceptance. Only public/synthetic fixtures. */
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const base=__dirname,read=n=>fs.readFileSync(path.join(base,n),'utf8'),json=n=>JSON.parse(read(n));
const directory=json('finder-directory.json'),areas=json('finder-areas.json'),records=json('finder-records.json');
function fixture(locale='en',dir=directory,options={}){
 const nodes=new Map(),storage=new Map(),scrolls=[],requests=[];let focus=null;
 class E{
  constructor(id){this.id=id;this.value='';this.hidden=false;this.handlers={};this.attrs={};this._html='';this.textContent='';this.dataset={};}
  set innerHTML(s){this._html=s;for(const m of s.matchAll(/<([a-z][a-z0-9]*)\b([^>]*\bid="([^"]+)"[^>]*)>/g)){const e=nodes.get(m[3])||new E(m[3]);nodes.set(m[3],e);e.attrs=Object.fromEntries([...m[2].matchAll(/([a-zA-Z-]+)="([^"]*)"/g)].map(x=>[x[1],x[2]]));if(m[1]==='select'){const rest=s.slice(m.index+m[0].length).split('</select>')[0],os=[...rest.matchAll(/<option(?: value="([^"]*)")?([^>]*)>([^<]*)/g)],o=os.find(x=>/\bselected\b/.test(x[2]))||os[0];if(o)e.value=o[1]??o[3];}}}
  get innerHTML(){return this._html}setAttribute(k,v){this.attrs[k]=String(v)}
  addEventListener(k,f){(this.handlers[k]??=[]).push(f)}
  emit(k,event={}){let result;for(const f of this.handlers[k]||[])result=f({preventDefault(){},target:this,...event});return result;}
  focus(){focus=this.id}scrollIntoView(options){scrolls.push({id:this.id,options})}insertBefore(){}appendChild(){}
 }
 nodes.set('finderHelper',new E('finderHelper'));
 const publicRows=json('finder-origin-mk8.fixture.json').features.map(f=>({attributes:{...f.attributes,doterm:null}}));
 // Original observed fixture omits doterm; null here is a test fixture for the new explicit active-field contract.
 const defaultFetch=async u=>{const q=new URL(u).searchParams;if(!q.get('where').includes("'MK8 %'"))throw Error('No fixture for that district');return{ok:true,json:async()=>q.get('returnCountOnly')?{count:505}:{features:publicRows.slice(+q.get('resultOffset'),+q.get('resultOffset')+1000)}}};
 const context=vm.createContext({document:{documentElement:{lang:locale==='zh'?'zh-HK':'en-GB'},getElementById:id=>nodes.get(id),createElement:()=>new E('anonymous'),querySelector:()=>({getBoundingClientRect:()=>({height:options.headerHeight||61})})},location:{origin:'https://jaemispace.com'},URL,console,AbortController,setTimeout,clearTimeout,fetch:async(u,o)=>{requests.push({url:u,credentials:o.credentials,referrerPolicy:o.referrerPolicy});return(options.fetch||defaultFetch)(u,o)},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},window:{print(){}},dual:(a,b)=>[a,b],data:records});
 const original=read('finder.js.template');vm.runInContext(original.slice(original.indexOf('const flows='),original.indexOf('function drawTimeline'))+'\nthis.flows=flows;this.timelineSources=timelineSources;',context);
 let helper=read('finder-helper.js.template').replace('__DIRECTORY_JSON__',JSON.stringify(dir)).replace('__AREA_JSON__',JSON.stringify(options.areaData||areas)).replace('__SCHOOL_PROFILES_JSON__',JSON.stringify([json('school-profiles/royal-latin-profile.v1.json')])).replace('__PROFILE_HELPER__',read('finder-royal-latin.js.template')).replace('__ORIGIN_HELPER__',read('finder-origin.js.template')).replace('__ORIGIN_CONTRACT_JSON__',read('finder-origin-contract.json')).replace('__PURPOSE_CARDS_JSON__',JSON.stringify(json('finder-purpose-cards.json').cards));
 // Test-only instrumentation. Product source/output has no exported testing surface.
 helper=helper.replace("setMode('area');\n})();","globalThis.originTest={districtPostcodeRows,postcodeUnitReference,parsePostcodeQuery,state:()=>({originStatus,activeReference,queryDirty})};setMode('area');\n})();");vm.runInContext(helper,context);
 const get=id=>nodes.get(id),search=q=>{get('fh-query').value=q;return get('fh-search').emit('submit')};
 const panel=(school,p)=>get('finderHelper').emit('click',{target:{closest:()=>({dataset:{school:school.id,panel:p},hasAttribute:()=>false})}});
 if(options.startMode==='name')get('fh-by-name').emit('click');
 return{get,search,panel,storage,scrolls,requests,api:context.originTest,focus:()=>focus};
}
module.exports={fixture,directory,areas,records};
async function run(){
 const report=[];
 for(const locale of ['en','zh']){
  const f=fixture(locale,directory,{startMode:'name'}),get=f.get,body=()=>get('fh-detail').innerHTML;
  assert.match(get('fh-result-title').textContent,/229/);assert.match(get('fh-coverage').textContent,/7/);get('fh-nation').value='northern_ireland';get('fh-nation').emit('change');await f.search('');assert.match(get('fh-result-title').textContent,/66/);
  get('fh-reset').emit('click');get('fh-by-name').emit('click');await f.search('Royal Latin');assert.match(get('fh-result-title').textContent,/1 /);
  const royal=directory.schools.find(s=>s.id==='eng-137344'),challoner=directory.schools.find(s=>/Dr Challoner/.test(s.name)),pates=directory.schools.find(s=>/Pate/.test(s.name));
  f.panel(royal,'details');assert.match(body(),/180/);assert.match(body(),locale==='en'?/not available vacancies/:/唔係剩餘空缺/);
  f.panel(royal,'admissions');for(const term of [/115–120/,/121/,/Service Premium/,/6\(e\)/,/13\.1/,/Familiarisation_Booklet/,/adjustments-to-the-testing/,/milton-keynes\.gov\.uk/])assert.match(body(),term);
  assert.match(body(),locale==='en'?/up to 12 places/:/最多12個/);assert.match(body(),locale==='en'?/not already been deemed qualified/:/未被裁定達標/);assert.match(body(),locale==='en'?/Late evidence is not guaranteed/:/唔保證接受/);assert.match(body(),locale==='en'?/not a published evidence-submission deadline/:/唔係已公布嘅交證明限期/);
  const group=value=>{get('fh-entry-group').value=value;get('finderHelper').emit('change',{target:{value,matches:s=>s==='[data-fh-group]'}})};
  group('y8');assert.match(body(),/Induction Form/);assert.match(body(),locale==='en'?/Council informs you/:/議會通知/);assert.doesNotMatch(body(),/1FAIpQLScle6/);group('y9-11');assert.match(body(),/1FAIpQLScle6/);assert.doesNotMatch(body(),/Induction Form/);assert.match(body(),locale==='en'?/15 school days/:/15個上課日/);
  f.panel(royal,'checklist');get('finderHelper').emit('change',{target:{matches:s=>s==='[data-fh-check]',dataset:{fhCheck:'1'},checked:true}});assert.equal(f.storage.get('jaemi-fh:eng-137344:2027:y9-11:1'),'1');group('y7');assert.doesNotMatch(body(),/data-fh-check="1" checked/);
  get('fh-intake').value='2028';get('fh-intake').emit('change');assert.equal(get('fh-detail').hidden,true);f.panel(royal,'admissions');assert.match(body(),locale==='en'?/all catchment applicants/:/所有校網內申請人/);assert.match(body(),locale==='en'?/not a confirmed exact closing day/:/未確認確實截數日/);assert.match(body(),locale==='en'?/has not been confirmed for 2028 sixth-form/:/未確認適用於2028 Sixth Form/);group('y8');assert.match(body(),locale==='en'?/not checked for 2028/:/2028呢個年級嘅途徑未核對/);
  get('fh-yeargroup').value='y7';get('fh-yeargroup').emit('change');f.panel(pates,'timeline');assert.match(body(),/2027-03-19/);f.panel(challoner,'timeline');assert.doesNotMatch(body(),/2027-03-19/);
  const missing=directory.schools.find(s=>s.id==='ni-542-0314');f.panel(missing,'details');assert.doesNotMatch(body(),/href="https:\/\/jaemispace\.com\/(null|undefined)/);assert.match(body(),/eani\.org\.uk/);f.panel(missing,'timeline');assert.doesNotMatch(body(),/2027-01-27/);
  assert.equal(f.scrolls.at(-1).id,'fh-school-title');assert.equal(get('fh-school-title').attrs.style,'scroll-margin-top:84px');
  for(const[district,full]of [['SW1A','SW1A1AA'],['W1A','W1A1HQ'],['M1','M11AA'],['M60','M601NW'],['CR2','CR26XH'],['DN55','DN551PT'],['EC1A','EC1A1BB'],['GIR','GIR0AA']])assert.equal(f.api.parsePostcodeQuery(full).district,district);
  for(const invalid of ['MK8 1AA junk','Q1 1AA','EC1D 1BB','MK8 1CC','GIR1AA'])assert.equal(f.api.parsePostcodeQuery(invalid).kind,'invalid');
  const before=f.requests.length;get('fh-by-area').emit('click');await f.search('BT1 1AA');assert.equal(f.requests.length,before);assert.match(get('fh-result-title').textContent,locale==='en'?/not enabled/:/未開放/);
  report.push({locale,fixture:'Directory, exact cohort/group, Royal branches, source scopes, postcode syntax, null URL and sticky heading regressions',status:'passed'});
 }
 const empty=fixture('en',{schools:[],coverage:{}});assert.match(empty.get('fh-result-title').textContent,/Directory data unavailable/);
 const unsafe=fixture('en',{schools:[{id:'x',national_id:'x',nation:'England',name:'<img src=x onerror=alert(1)>'}],coverage:{}},{startMode:'name'});assert.doesNotMatch(unsafe.get('fh-results').innerHTML,/<img src=x/);assert.match(unsafe.get('fh-results').innerHTML,/&lt;img/);
 await require('./test_nearby_purpose.cjs').run();await require('./test_finder_origin.cjs').run();
 console.log(JSON.stringify({test:'Finder regression suite; includes nearby and provider suites',results:report},null,2));
}
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1});
