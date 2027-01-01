// Builder taps survive Retry (two retries), and changing one group keeps the other (Jamie 1 Jan 22:04)
const {chromium}=require('playwright');const PORT=process.env.PORT||8811;let f=0;const R=(ok,...m)=>{if(!ok)f++;console.log(ok?'ok':'FAIL',...m)};
(async()=>{const b=await chromium.launch();
for(const [lang,pg] of [['lab','/lab/b1-speak/'],['en','/education/uk-b1-speaking/'],['zh','/education/zh/uk-b1-speaking/']])for(const dev of ['','?dev=ios']){
 const c=await b.newContext({viewport:{width:dev?390:1200,height:900}});const p=await c.newPage();
 await p.goto(`http://localhost:${PORT}${pg}${dev}#l1`);await p.waitForTimeout(2500);const vis=s=>p.evaluate(s=>!![...document.querySelectorAll(s)].find(x=>x.offsetParent),s);
 if(await vis('#go')){await p.click('#go');await p.waitForTimeout(1200)}for(let i=0;i<6&&!(await vis('#mic'));i++){const n=await p.$('#nx');if(n&&await n.isVisible())await n.click();await p.waitForTimeout(800)}
 // go to question 2 (it has a two-part sentence builder)
 {await p.evaluate(()=>window.__SAY.push('banana telephone'));await p.locator('#mic:visible').first().click();await p.waitForTimeout(4000);
  const r=await p.evaluate(()=>((document.querySelector('#res')||{}).innerText||''));const t=(r.match(/(?:Try|可以咁答)[:：]\s*(.+?)\s*🔊/)||[])[1];
  await p.evaluate(t=>window.__SAY.push(t),t);await p.locator('#again:visible').first().click();await p.waitForTimeout(4000);await p.locator('#nx:visible').first().click();await p.waitForTimeout(1500)}
 const openD=()=>p.evaluate(()=>{const d=[...document.querySelectorAll('details')].find(x=>x.querySelector('.chip'));if(d)d.open=true});await openD();await p.waitForTimeout(200);
 const gs=await p.evaluate(()=>[...new Set([...document.querySelectorAll('.chip')].map(x=>x.dataset.g))]);
 const tap=(g,i)=>p.click(`.chip[data-g="${g}"][data-i="${i}"]`);await tap(gs[0],1);if(gs.length>1)await tap(gs[gs.length-1],1);
 const on=()=>p.evaluate(()=>[...document.querySelectorAll('.chip.on')].map(x=>x.dataset.g+':'+x.dataset.i).sort().join(','));const mine=()=>p.evaluate(()=>((document.querySelector('#mine')||{}).innerText||'').trim());
 const on0=await on(),m0=await mine();
 for(let r=0;r<2;r++){await p.evaluate(()=>window.__SAY.push('banana telephone'));await p.locator(r?'#again:visible':'#mic:visible').first().click();await p.waitForTimeout(4000);}
 await p.evaluate(()=>window.__SAY.push('banana telephone'));await p.locator('#again:visible').first().click();await p.waitForTimeout(4000);
 await openD();await p.waitForTimeout(200);const on1=await on(),m1=await mine();
 R(on0&&on0===on1&&m0===m1,lang,dev||'desktop','two retries keep builder taps + sentence',on0,'->',on1);
 await tap(gs[0],0);await p.waitForTimeout(200);const on2=await on();R(gs.length>1&&on2.includes(gs[gs.length-1]+':1'),lang,dev||'desktop','changing one group keeps the other',on2);
 await c.close()}
await b.close();console.log(f?'FAILS '+f:'ALL OK');process.exit(f?1:0)})();
