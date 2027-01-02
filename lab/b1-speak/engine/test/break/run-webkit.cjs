const {Builder,By}=require('/tmp/wk/node_modules/selenium-webdriver');const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{const d=await new Builder().usingServer('http://127.0.0.1:4444').withCapabilities({browserName:'MiniBrowser','webkitgtk:browserOptions':{binary:'/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser',args:['--automation','--enable-media-stream=true','--enable-mock-capture-devices=true','--media-playback-requires-user-gesture=true']}}).build();
try{await d.get('http://localhost:8881/'+(process.argv[2]||''));await sleep(800);await d.findElement(By.id('go')).click();
 const t0=Date.now();while(Date.now()-t0<600000){if(await d.executeScript('return !!window.__DONE'))break;await sleep(2000)}
 const R=await d.executeScript('return window.__R||[]');const txt=await d.executeScript('return document.getElementById("out").textContent');
 if(!R.length)console.log(txt);for(const r of R)console.log((r.ok?'ok   ':'FAIL ')+r.name+(r.detail?' - '+r.detail:''));console.log(R.length&&R.every(r=>r.ok)?'ALL OK':'FAILURES '+R.filter(r=>!r.ok).length)}
catch(e){console.log('CRASH',e.message)}finally{await d.quit()}})();
