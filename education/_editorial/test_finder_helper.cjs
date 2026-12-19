/* Executable event/render regression fixtures. A minimal DOM adapter is not a browser/layout test. */
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const base=__dirname;
const directory=JSON.parse(fs.readFileSync(path.join(base,'finder-directory.json'),'utf8'));
const areas=JSON.parse(fs.readFileSync(path.join(base,'finder-areas.json'),'utf8'));
const records=JSON.parse(fs.readFileSync(path.join(base,'finder-records.json'),'utf8'));
const original=fs.readFileSync(path.join(base,'finder.js.template'),'utf8');
const helper=fs.readFileSync(path.join(base,'finder-helper.js.template'),'utf8');
function fixture(locale='en',dir=directory,options={}){
 const nodes=new Map(),storage=new Map(),scrolls=[];let focus=null;
 class E{
  constructor(id){this.id=id;this.value='';this.hidden=false;this.handlers={};this.attrs={};this._html='';this.textContent='';this.dataset={};}
  set innerHTML(s){this._html=s;for(const m of s.matchAll(/<([a-z][a-z0-9]*)\b([^>]*\bid="([^"]+)"[^>]*)>/g)){const e=nodes.get(m[3])||new E(m[3]);nodes.set(m[3],e);e.attrs=Object.fromEntries([...m[2].matchAll(/([a-zA-Z-]+)="([^"]*)"/g)].map(x=>[x[1],x[2]]));if(m[1]==='select'){const rest=s.slice(m.index+m[0].length).split('</select>')[0],os=[...rest.matchAll(/<option(?: value="([^"]*)")?([^>]*)>([^<]*)/g)],o=os.find(x=>/\bselected\b/.test(x[2]))||os[0];if(o)e.value=o[1]??o[3];}}}
  get innerHTML(){return this._html}
  setAttribute(k,v){this.attrs[k]=String(v)}
  addEventListener(k,f){(this.handlers[k]??=[]).push(f)}
  emit(k,event={}){for(const f of this.handlers[k]||[])f({preventDefault(){},target:this,...event})}
  focus(){focus=this.id}scrollIntoView(options){scrolls.push({id:this.id,options})}insertBefore(){}
 }
 nodes.set('finderHelper',new E('finderHelper'));
 const context=vm.createContext({document:{documentElement:{lang:locale==='zh'?'zh-HK':'en-GB'},getElementById:id=>nodes.get(id),createElement:()=>new E('anonymous'),querySelector:()=>({getBoundingClientRect:()=>({height:options.headerHeight||61})})},location:{origin:'https://jaemispace.com'},URL,console,localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},matchMedia:()=>({matches:true}),window:{print(){}},dual:(a,b)=>[a,b],data:records});
 vm.runInContext(original.slice(original.indexOf('const flows='),original.indexOf('function drawTimeline'))+'\nthis.flows=flows;this.timelineSources=timelineSources;',context);
 vm.runInContext(helper.replace('__SCHOOL_PROFILES_JSON__',JSON.stringify([JSON.parse(fs.readFileSync(path.join(__dirname,'school-profiles/royal-latin-profile.v1.json'),'utf8'))])).replace('__PROFILE_HELPER__',fs.readFileSync(path.join(__dirname,'finder-royal-latin.js.template'),'utf8')).replace('__DIRECTORY_JSON__',JSON.stringify(dir)).replace('__AREA_JSON__',JSON.stringify(options.areaData||areas)),context);
 const get=id=>nodes.get(id);
 const search=(q)=>{get('fh-query').value=q;get('fh-search').emit('submit')};
 const panel=(school,p)=>{get('finderHelper').emit('click',{target:{closest:()=>({dataset:{school:school.id,panel:p},hasAttribute:k=>false})}})};
 return{get,search,panel,storage,scrolls,focus:()=>focus};
}
const report=[];
for(const locale of ['en','zh']){
 const f=fixture(locale),get=f.get;
 assert.match(get('fh-result-title').textContent,/229/);assert.match(get('fh-coverage').textContent,/229/);assert.match(get('fh-coverage').textContent,/7/);
 get('fh-nation').value='northern_ireland';get('fh-nation').emit('change');f.search('');assert.match(get('fh-result-title').textContent,/66/);
 get('fh-nation').value='';get('fh-nation').emit('change');f.search('Royal Latin');assert.match(get('fh-result-title').textContent,/1 /);assert.match(get('fh-results').innerHTML,/Royal Latin/);
 get('fh-by-area').emit('click');f.search('MK8');assert.match(get('fh-results').innerHTML,/Royal Latin School/);assert.ok(get('fh-results').innerHTML.indexOf('Royal Latin School')<get('fh-results').innerHTML.indexOf('Aylesbury Grammar School'));assert.match(get('fh-results').innerHTML,/13\.0 km/);assert.match(get('fh-result-title').textContent,/66/);
 get('fh-nation').value='northern_ireland';get('fh-nation').emit('change');f.search('MK8');assert.match(get('fh-result-title').textContent,locale==='en'?/unavailable/:/未有距離/);assert.match(get('fh-results').innerHTML,/66/);
 get('fh-nation').value='';f.search('BT1');assert.match(get('fh-result-title').textContent,locale==='en'?/not enabled/:/未開放/);
 f.search('AA1');assert.match(get('fh-result-title').textContent,locale==='en'?/not available/:/未有資料/);
 f.search('MK8 1AL');assert.match(get('fh-result-title').textContent,/163/);assert.equal(get('fh-query').value,'MK8');assert.match(get('fh-location-notice').textContent,locale==='en'?/not your home/:/唔係你屋企/);
 get('fh-reset').emit('click');assert.equal(f.focus(),'fh-query');assert.equal(get('fh-nation').value,'');assert.equal(get('fh-intake').value,'2027');
 get('fh-nation').value='wales';f.search('');assert.match(get('fh-result-title').textContent,locale==='en'?/nation/:/當地/);
 get('fh-reset').emit('click');f.search('xxxxxxxxnoexistingname');assert.match(get('fh-result-title').textContent,locale==='en'?/No directory match/:/冇名冊結果/);
 const school=directory.schools.find(s=>/Dr Challoner/.test(s.name));assert.ok(school);f.panel(school,'checklist');assert.equal(get('fh-detail').hidden,false);get('fh-intake').value='2028';get('fh-intake').emit('change');assert.equal(get('fh-detail').hidden,true);
 get('finderHelper').emit('change',{target:{matches:()=>true,dataset:{fhCheck:'1'},checked:true}});assert.equal(f.storage.size,0,'A stale2027checklist must not write2028state');
 get('fh-intake').value='2027';f.panel(school,'admissions');assert.match(get('fh-detail').innerHTML,/2027/);assert.match(get('fh-detail').innerHTML,/https:\/\/www\.challoners\.com/);
 const pates=directory.schools.find(s=>/Pate/.test(s.name));get('fh-intake').value='2028';f.panel(pates,'timeline');assert.doesNotMatch(get('fh-detail').innerHTML,/No school-specific verified timetable/);get('fh-intake').value='2027';
 assert.equal(f.scrolls.at(-1).id,'fh-school-title');assert.equal(f.scrolls.at(-1).options.behavior,'instant');assert.equal(get('fh-school-title').attrs.style,'scroll-margin-top:84px');
 const missing=directory.schools.find(s=>s.id==='ni-542-0314');assert.ok(missing);f.panel(missing,'details');assert.doesNotMatch(get('fh-detail').innerHTML,/href="https:\/\/jaemispace\.com\/(null|undefined)/);assert.match(get('fh-detail').innerHTML,/eani\.org\.uk/);
 const ni=directory.schools.find(s=>s.nation==='Northern Ireland');f.panel(ni,'timeline');assert.doesNotMatch(get('fh-detail').innerHTML,/2027-01-27/);assert.doesNotMatch(get('fh-detail').innerHTML,/2027-03-03/);assert.match(get('fh-detail').innerHTML,locale==='en'?/year group/:/收生年級/);
 report.push({locale,cases:17,status:'passed'});
}
const empty=fixture('en',{coverage:{},schools:[]});assert.match(empty.get('fh-result-title').textContent,/Directory data unavailable/);report.push({fixture:'source unavailable',status:'passed'});
const injected=fixture('en',{coverage:{},schools:[{id:'fixture',national_id:'fixture',name:'<img src=x onerror=alert(1)>',nation:'England'}]});assert.doesNotMatch(injected.get('fh-results').innerHTML,/<img src=x/);assert.match(injected.get('fh-results').innerHTML,/&lt;img/);report.push({fixture:'unsafe record text escaped',status:'passed'});
const tallHeader=fixture('en',directory,{headerHeight:105});tallHeader.panel(directory.schools[0],'details');assert.equal(tallHeader.get('fh-school-title').attrs.style,'scroll-margin-top:125px');assert.equal(tallHeader.scrolls.at(-1).id,'fh-school-title');report.push({fixture:'heading target and dynamic sticky-header inset',status:'passed'});

for(const locale of ['en','zh']){
 const f=fixture(locale),get=f.get;get('fh-by-area').emit('click');
 f.search('MK8');const districtResults=get('fh-results').innerHTML;
 for(const full of ['mk81aa',' MK8  1AA ','m k 8 1 a a']){
  f.search(full);assert.equal(get('fh-query').value,'MK8');assert.equal(get('fh-results').innerHTML,districtResults);assert.match(get('fh-location-notice').textContent,/MK8/);assert.equal(get('fh-location-notice').hidden,false);assert.equal(f.storage.size,0);
 }
 for(const [full,district]of [['SW1A1AA','SW1A'],['W1A 1HQ','W1A'],['M1 1AA','M1'],['M60 1NW','M60'],['CR2 6XH','CR2'],['DN55 1PT','DN55'],['EC1A 1BB','EC1A']]){
  f.search(full);assert.equal(get('fh-query').value,district);if(district==='DN55')assert.match(get('fh-result-title').textContent,locale==='en'?/not available/:/未有資料/);else assert.match(get('fh-location-notice').textContent,new RegExp(district));
 }
 for(const partial of ['MK8 1','MK8 1A','MK81A','SW']){f.search(partial);assert.match(get('fh-result-title').textContent,locale==='en'?/Finish/:/填完整/);}
 for(const invalid of ['MK8 1AA junk','MK8 1AA!','Q1 1AA','EC1D 1BB','MK8 1CC','12345','GIR1AA']){f.search(invalid);assert.match(get('fh-result-title').textContent,locale==='en'?/format/:/格式/);assert.equal(get('fh-location-notice').hidden,true);}
 f.search('GIR0AA');assert.equal(get('fh-query').value,'GIR');assert.match(get('fh-result-title').textContent,locale==='en'?/not available/:/未有資料/);
 f.search('BT1 1AA');assert.equal(get('fh-query').value,'BT1');assert.match(get('fh-result-title').textContent,locale==='en'?/not enabled/:/未開放/);
 f.search('BT1 1AA junk');assert.match(get('fh-result-title').textContent,locale==='en'?/format/:/格式/);
 f.search('AA1 1AA');assert.equal(get('fh-query').value,'AA1');assert.match(get('fh-result-title').textContent,locale==='en'?/not available/:/未有資料/);
 get('fh-nation').value='scotland';f.search('SW1A 1AA');assert.equal(get('fh-query').value,'SW1A');assert.match(get('fh-result-title').textContent,locale==='en'?/nation/:/當地/);get('fh-nation').value='';
 const unavailable=fixture(locale,directory,{areaData:{districts:[]}});unavailable.get('fh-by-area').emit('click');unavailable.search('MK8 1AA');assert.match(unavailable.get('fh-result-title').textContent,locale==='en'?/data unavailable/:/資料暫時未能載入/);assert.equal(unavailable.get('fh-query').value,'MK8');
 report.push({locale,fixture:'full postcode to district approximation, syntax, privacy and failure-state cases',cases:27,status:'passed'});
}

for(const locale of ['en','zh']){
 const f=fixture(locale),get=f.get,royal=directory.schools.find(s=>s.id==='eng-137344');assert.ok(royal);
 const body=()=>get('fh-detail').innerHTML;
 const group=value=>{get('fh-entry-group').value=value;get('finderHelper').emit('change',{target:{value,matches:sel=>sel==='[data-fh-group]'}})};
 f.search('Royal Latin');assert.match(get('fh-results').innerHTML,locale==='en'?/Checked 2027 example/:/已核對2027例子/);
 f.panel(royal,'details');assert.match(body(),/180/);assert.match(body(),locale==='en'?/not available vacancies/:/唔係剩餘空缺/);
 f.panel(royal,'admissions');assert.match(body(),/2027/);assert.match(body(),/2026-12-19/);assert.match(body(),locale==='en'?/up to 12 places/:/最多12個/);assert.doesNotMatch(body(),/up to 6 places/);assert.match(body(),/115–120/);assert.match(body(),/121/);assert.match(body(),/Service Premium/);assert.match(body(),locale==='en'?/31 October 2026/:/2026年10月31日/);assert.match(body(),locale==='en'?/not already been deemed qualified/:/未被裁定達標/);assert.match(body(),locale==='en'?/Late evidence is not guaranteed/:/唔保證接受/);
 assert.match(body(),locale==='en'?/looked-after or previously looked-after children living anywhere/:/住任何地方/);assert.match(body(),locale==='en'?/not require it from every family/:/唔係要求每個家庭都交/);
 assert.match(body(),/milton-keynes\.gov\.uk/);assert.match(body(),locale==='en'?/7 March 2027/:/2027年3月7日/);assert.match(body(),locale==='en'?/18 June 2027/:/2027年6月18日/);assert.match(body(),locale==='en'?/not a published evidence-submission deadline/:/唔係已公布嘅交證明限期/);
 assert.match(body(),locale==='en'?/12 June 2026/:/2026年6月12日/);assert.match(body(),locale==='en'?/2 June 2026 at 15:00/:/2026年6月2日15:00/);assert.match(body(),/6\(e\)/);assert.match(body(),/13\.1/);assert.match(body(),/1LrwpOwlJX7PNOAdNE6uv8nFqope_TVWA/);assert.match(body(),locale==='en'?/two multiple-choice papers/:/兩份選擇題/);assert.match(body(),locale==='en'?/about 60 minutes/:/大約60分鐘/);assert.match(body(),/Familiarisation_Booklet/);assert.match(body(),/adjustments-to-the-testing/);
 f.panel(royal,'timeline');assert.match(body(),locale==='en'?/10 September 2026/:/2026年9月10日/);assert.match(body(),locale==='en'?/passed/:/已過/);assert.doesNotMatch(body(),/2027-03-19|2026-04-01/);assert.match(body(),locale==='en'?/1 March 2027/:/2027年3月1日/);
 group('y8');assert.equal(get('fh-entry-group').value,'y8');assert.match(body(),/Induction Form/);assert.match(body(),locale==='en'?/return it directly to Royal Latin/:/直接交Royal Latin/);assert.match(body(),locale==='en'?/Council informs you/:/議會通知/);assert.match(body(),locale==='en'?/15 school days/:/15個上課日/);assert.match(body(),locale==='en'?/not a promise to finish/:/唔係承諾15日內考完/);assert.doesNotMatch(body(),/1FAIpQLScle6/);
 f.panel(royal,'admissions');assert.equal(get('fh-entry-group').value,'y8');assert.match(body(),/Induction Form/);assert.doesNotMatch(body(),locale==='en'?/up to 12 places/:/最多12個/);
 group('y9-11');assert.equal(get('fh-entry-group').value,'y9-11');assert.match(body(),/1FAIpQLScle6/);assert.match(body(),locale==='en'?/Modern Foreign Language/:/現代外語/);assert.doesNotMatch(body(),/Induction Form/);
 f.panel(royal,'checklist');assert.match(body(),/Years 9–11/);get('finderHelper').emit('change',{target:{matches:sel=>sel==='[data-fh-check]',dataset:{fhCheck:'1'},checked:true}});assert.equal(f.storage.get('jaemi-fh:eng-137344:2027:y9-11:1'),'1');group('y7');assert.match(body(),/Year 7/);assert.doesNotMatch(body(),/data-fh-check="1" checked/);
 get('fh-intake').value='2028';get('fh-intake').emit('change');assert.equal(get('fh-detail').hidden,true);f.panel(royal,'admissions');assert.match(body(),locale==='en'?/Planning information only/:/只作規劃資料/);assert.match(body(),locale==='en'?/all catchment applicants/:/所有校網內申請人/);assert.match(body(),locale==='en'?/May–June 2027/:/2027年5至6月/);assert.match(body(),locale==='en'?/not a confirmed exact closing day/:/未確認確實截數日/);assert.match(body(),locale==='en'?/has not been confirmed for 2028 sixth-form/:/未確認適用於2028 Sixth Form/);assert.doesNotMatch(body(),/7 March 2027|2027年3月7日/);
 assert.match(body(),/1NV1uARg2QXTZnjuBFwFbN491Xr8PxK5i/);group('y8');assert.match(body(),locale==='en'?/not checked for 2028/:/2028呢個年級嘅途徑未核對/);assert.doesNotMatch(body(),/Induction Form|1FAIpQLScle6/);
 f.search('Royal Latin');assert.doesNotMatch(get('fh-results').innerHTML,/Checked 2028 example|已核對2028例子/);get('fh-evidence').value='checked';f.search('Royal Latin');assert.match(get('fh-result-title').textContent,locale==='en'?/No directory match/:/冇名冊結果/);
 report.push({locale,fixture:'Royal Latin 2027 seventh profile; 2028 planning; year-group authority, dates, sources, SIF and checklist isolation',cases:10,status:'passed'});
}

console.log(JSON.stringify({testKind:'NodeVM event/render fixtures; not browser or layout certification',results:report},null,2));
