const {chromium}=require('playwright');(async()=>{const b=await chromium.launch({args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--autoplay-policy=user-gesture-required']});
const ctx=await b.newContext();await ctx.grantPermissions(['microphone'],{origin:'http://localhost:8881'});const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://localhost:8881/'+(process.argv[2]||''));await p.click('#go');await p.waitForFunction(()=>window.__DONE,null,{timeout:600000});
const R=await p.evaluate(()=>window.__R);for(const r of R)console.log((r.ok?'ok   ':'FAIL ')+r.name+(r.detail?' - '+r.detail:''));console.log('page errors:',errs.length?errs.join(' | '):'none');
console.log(R.every(r=>r.ok)&&!errs.length?'ALL OK':'FAILURES '+R.filter(r=>!r.ok).length);await b.close()})();
