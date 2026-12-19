/* Purpose-first behaviour fixtures; fictional inputs only, no browser/device claim. */
const assert=require('node:assert/strict');
const {fixture,directory}=require('./test_finder_helper.cjs');
const report=[];
function click(f,key,value='true'){f.get('finderHelper').emit('click',{target:{closest:()=>({dataset:{[key]:value},hasAttribute:n=>n==='data-'+key})}})}
function count(f){return(f.get('fh-results').innerHTML.match(/data-result-school=/g)||[]).length}
async function run(){
for(const locale of ['en','zh']){
 const f=fixture(locale),get=f.get;
 assert.equal(get('fh-radius').value,'5');assert.equal(get('fh-by-area').attrs['aria-pressed'],'true');assert.equal(count(f),0);assert.doesNotMatch(get('fh-result-title').textContent,/163|229/);
 await f.search('MK8');assert.equal(count(f),0);assert.match(get('fh-result-title').textContent,locale==='en'?/No mapped schools within 5 miles/:/5英里內冇/);assert.match(get('fh-pagination').innerHTML,/data-outside="true"/);assert.doesNotMatch(get('fh-results').innerHTML,/Royal Latin School/);
 click(f,'outside');assert.equal(count(f),3);assert.match(get('fh-results').innerHTML,/Royal Latin School/);assert.match(get('fh-result-title').textContent,locale==='en'?/outside 5 miles/:/超出5英里/);assert.equal((get('fh-results').innerHTML.match(/fh-outside/g)||[]).length,3);
 get('fh-radius').value='20';get('fh-radius').emit('change');assert.equal(count(f),3);assert.match(get('fh-results').innerHTML,/Royal Latin School/);assert.match(get('fh-results').innerHTML,/8\.1 (?:miles|英里)/);assert.match(get('fh-pagination').innerHTML,/data-more=/);assert.doesNotMatch(get('fh-results').innerHTML,/fh-outside/);
 const before=get('fh-results').innerHTML;assert.ok(before.indexOf('Royal Latin School')<before.indexOf('Aylesbury Grammar School'));click(f,'more');assert.equal(count(f),4);assert.match(get('fh-results').innerHTML,/Aylesbury High School/);assert.doesNotMatch(get('fh-pagination').innerHTML,/data-more=/);
 get('fh-radius').value='10';get('fh-radius').emit('change');assert.equal(count(f),1);assert.doesNotMatch(get('fh-results').innerHTML,/Aylesbury Grammar School/);assert.match(get('fh-location-notice').textContent,locale==='en'?/district reference/:/大約郵區參考點/);
 get('fh-radius').value='1';get('fh-radius').emit('change');assert.equal(count(f),0);assert.match(get('fh-result-title').textContent,locale==='en'?/within 1 mile/:/1英里內/);assert.match(get('fh-pagination').innerHTML,/data-outside="true"/);
 await f.search('NK8');assert.equal(count(f),0);assert.match(get('fh-result-title').textContent,locale==='en'?/not available/:/未有資料/);assert.equal(get('fh-query').value,'NK8');assert.doesNotMatch(get('fh-pagination').innerHTML,/data-outside/);
 await f.search('MK8 1AA junk');assert.equal(count(f),0);assert.match(get('fh-result-title').textContent,locale==='en'?/format/:/格式/);
 get('fh-radius').value='20';await f.search('MK8 1AA');assert.equal(count(f),3);assert.equal(get('fh-query').value,'MK8 1AA');assert.equal(f.storage.size,0);assert.match(get('fh-results').innerHTML,locale==='en'?/Can I apply\?/:/我可唔可以申請/);assert.match(get('fh-results').innerHTML,locale==='en'?/Catchment and priority/:/校網同優先次序/);assert.match(get('fh-results').innerHTML,locale==='en'?/What next\?/:/下一步做乜/);
 get('fh-yeargroup').value='y8';get('fh-yeargroup').emit('change');assert.match(get('fh-results').innerHTML,/2027 · Year 8/);assert.match(get('fh-results').innerHTML,/Induction Form/);assert.doesNotMatch(get('fh-results').innerHTML,/121 \/ Selection Review/);
 const royal=directory.schools.find(s=>s.id==='eng-137344');f.panel(royal,'admissions');assert.match(get('fh-detail').innerHTML,/Induction Form/);assert.match(get('fh-detail').innerHTML,/value="y8" selected/);
 get('fh-intake').value='2028';get('fh-intake').emit('change');assert.equal(get('fh-detail').hidden,true);f.panel(royal,'admissions');assert.match(get('fh-detail').innerHTML,locale==='en'?/not checked for 2028/:/2028呢個年級嘅途徑未核對/);
 get('fh-evidence').value='checked';get('fh-evidence').emit('change');assert.equal(count(f),0);assert.match(get('fh-result-title').textContent,locale==='en'?/match these filters/:/篩選條件冇學校結果/);assert.doesNotMatch(get('fh-pagination').innerHTML,/data-outside/);
 get('fh-reset').emit('click');assert.equal(count(f),0);assert.equal(get('fh-radius').value,'5');assert.equal(get('fh-yeargroup').value,'y7');get('fh-by-name').emit('click');assert.equal(count(f),12);assert.match(get('fh-result-title').textContent,/229/);await f.search('Tiffin');assert.ok(count(f)>0);
 report.push({locale,cases:14,status:'passed'});
}
console.log(JSON.stringify({test:'Nearby purpose fixtures (not browser/layout acceptance)',results:report},null,2));

}
module.exports={run};if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1});
