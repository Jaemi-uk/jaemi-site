// Paid-episode loader: valid content replaces placeholders; empty, malformed, 403 and network
// failures keep the placeholder and show owners a retry card (never the pay lock).
// Uses a synthetic payload cloned from free Episode 1, so no paid content is needed.
const {chromium}=require('playwright');const http=require('http'),fs=require('fs'),path=require('path');
const ROOT=path.resolve(__dirname,'../..');const T={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json'};
const srv=http.createServer((q,r)=>{let f=path.join(ROOT,decodeURIComponent(q.url.split('?')[0]));if(f.endsWith('/'))f+='index.html';fs.readFile(f,(e,d)=>{if(e){r.writeHead(404);r.end();return}r.writeHead(200,{'content-type':T[path.extname(f)]||'application/octet-stream'});r.end(d)})});
const ALL=null;
(async()=>{await new Promise(r=>srv.listen(8766,r));const b=await chromium.launch();const out=[];
async function run(name,mode,check,w=390,L='en'){const p=await b.newPage({viewport:{width:w,height:800}});const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.route(/jaemi-pay\.js|account\.js|^https?:\/\/(?!localhost)/,r=>r.abort());
 await p.addInitScript(([mode,ALL,L])=>{localStorage.setItem('jcd_lang',JSON.stringify(L));window.__mode=mode;
  window.JaemiPay={async has(){if(window.__mode==='haserr')throw new TypeError('Failed to fetch');return window.__mode!=='nopay'},
   async content(c,f){const m=window.__mode;await new Promise(r=>setTimeout(r,50));
    if(m==='net')throw new TypeError('Failed to fetch');
    if(f!=='all.json'){const e=new Error('not found');e.code=m==='403'?403:404;throw e}
    if(m==='403'){const e=new Error('forbidden');e.code=403;throw e}
    if(m==='empty')return {};if(m==='null')return null;if(m==='str')return 'oops';
    const t=x=>[x+' 測試',x+' 测试',x+' test'];
    const mk=()=>{const a={};for(let n=3;n<=12;n++){a['ep'+n]={title:t('Episode '+n),lead:t('Lead'),recap:t('Recap'),drill:'ball',tease:t('Next'),teaseP:t('Next time'),
      parts:[{t:t('Part A'),n:2,min:3},{t:t('Part B'),n:2,min:3}],
      sc:[0,1,2,3].map(k=>({art:'zebra',bub:[t('Hi'),'l'],say:[['n',t('Narration '+k)],['j',t('Jamcat line')]],rule:[t('Rule')],hook:t('Hook'),trap:t('Trap')})),
      words:[['give way','讓路','让路']],quiz:[{q:t('Question'),o:[t('A'),t('B'),t('C')],a:1,e:t('Because')}]}}return a};
    if(m==='bad'){const a=mk();delete a.ep7.quiz;a.ep8='garbage';a.ep9.sc[0].art='nope';a.ep10.quiz[0].a=9;return a}
    return mk()},buy(){window.__buy=1}}},[mode,ALL,L]);
 await p.goto('http://localhost:8766/lab/driving/');await p.waitForTimeout(900);
 const r=await check(p);out.push(name+' '+(r===true&&!errs.length?'OK':'FAIL '+JSON.stringify(r)+' '+errs.join('|')));await p.close()}
const st=async(p,n)=>{await p.evaluate(n=>location.hash='#ep'+n,n);await p.waitForTimeout(150);return p.evaluate(()=>({panels:document.querySelectorAll('#app section.panel').length,lock:!!document.getElementById('buy'),retry:!!document.getElementById('retry'),h2:(document.querySelector('#app .lock h2')||{}).textContent||''}))};
const tags=p=>p.evaluate(()=>[...document.querySelectorAll('.epc .tag')].map(t=>t.textContent.trim()));
await run('success','ok',async p=>{const t=await tags(p);if(t.slice(2).some(x=>!x.includes('Unlocked')))return t;for(let n=3;n<=12;n++){const s=await st(p,n);if(s.panels<4||s.lock||s.retry)return [n,s]}return true});
for(const m of ['empty','null','str','403','net'])await run('fail-'+m,m,async p=>{const t=await tags(p);if(t.slice(2).some(x=>!x.includes("Couldn't load")))return t;for(let n=3;n<=12;n++){const s=await st(p,n);if(s.panels||s.lock||!s.retry||!/own this course/.test(s.h2))return [n,s]}return true});
await run('malformed','bad',async p=>{const t=await tags(p);for(let n=3;n<=12;n++){const s=await st(p,n);const bad=[7,8,9,10].includes(n);if(bad?(!s.retry||s.lock||s.panels):(s.panels<4||s.retry))return [n,s,t]}return true});
await run('retry-recovers','empty',async p=>{await st(p,7);await p.evaluate(()=>{window.__mode='ok';document.getElementById('retry').click()});await p.waitForTimeout(900);const s=await st(p,7);return s.panels>=4&&!s.retry?true:s});
await run('has-error','haserr',async p=>{const s=await st(p,7);const txt=await p.evaluate(()=>document.querySelector('#app .lock').textContent);return s.lock&&s.retry&&/don't pay again/.test(txt)?true:s});
await run('not-bought','nopay',async p=>{const s=await st(p,7);return s.lock&&!s.retry?true:s});
await run('zh-fail','empty',async p=>{const s=await st(p,7);return /已經買咗/.test(s.h2)&&s.retry?true:s},360,'zh');
for(const w of [360,820,1366])await run('success-'+w,'ok',async p=>{for(const n of [3,7,12]){await st(p,n);const ov=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);if(ov>1)return [n,ov]}return true},w);
console.log(out.join('\n'));await b.close();srv.close();if(out.some(x=>!/ OK$/.test(x)))process.exit(1)})();
