// Private engine test server: serves /tmp/ro-pv; B1 lab page gets fake payments, a fake recogniser (computers) and a fake
// transcriber for recorded answers (iPhone) that takes words from window.__SAY, like sr-fake. Chromium gives a fake mic.
const http=require('http'),fs=require('fs'),path=require('path');const ROOT=process.env.ROOT||'/tmp/ro-pv',T=ROOT+'/.github/b1-tests/';
const PAID=process.env.PAID||'/mnt/project-files/education/b1/paid/lessons.json';const PORT=+process.env.PORT||8871;
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.json':'application/json','.mp3':'audio/mpeg','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.webp':'image/webp','.mp4':'video/mp4'};
const head=`<script>(()=>{const q=new URLSearchParams(location.search);if(q.get('dev'))sessionStorage.dev=q.get('dev');const d=sessionStorage.dev;
 const UA={ios:'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1',android:'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36'}[d];
 if(UA){Object.defineProperty(navigator,'userAgent',{get:()=>UA});Object.defineProperty(navigator,'maxTouchPoints',{get:()=>5});Object.defineProperty(navigator,'platform',{get:()=>d==='ios'?'iPhone':'Linux armv8l'})}
 if(q.get('fresh')){localStorage.clear();localStorage.setItem('jb1_lang',JSON.stringify(q.get('lang')||'en'));localStorage.setItem('jb1_tour','1');localStorage.setItem('jb1_devok','1')}
 window.__SAID=[];window.__errs=[];addEventListener('error',e=>window.__errs.push(String(e.message)));
 /* Fake transcriber (no network): checks the recording is real (bytes, duration), then returns the next queued answer. */
 window.__STT_LOG=[];window.__B1_STT=async(s,o)=>{window.__STT_LOG.push({bytes:s.bytes,ms:Math.round(s.ms),fmt:s.format,id:o.idempotencyId});if(window.__STTFAIL){const c=window.__STTFAIL;window.__STTFAIL=null;throw Object.assign(new Error(c),{code:c})}await new Promise(r=>setTimeout(r,150));if(window.__nextSay!==undefined){const t=String(window.__nextSay||'I like it.');window.__saidAll=true;window.__words=(window.__words||0)+t.split(' ').length;return {text:t,alts:[],conf:0.92}}const t=(window.__SAY&&window.__SAY.length)?window.__SAY.shift():'I usually go by bus because it is cheap and I like it. Last week I went to the park with my family.';return {text:t,alts:[],conf:0.9}};
 /* The learner taps ■ about a second after the mic opens (only on the recorder route; the fake recogniser ends by itself). */
 setInterval(()=>{if(window.__NOAUTOTAP||!window.__eng)return;const c=window.__eng.c;if(c.state==='recording'&&c.cap&&!c.cap.text&&!window.__tapAt)window.__tapAt=Date.now();if(c.state!=='recording')window.__tapAt=0;if(window.__tapAt&&Date.now()-window.__tapAt>(window.__TAPMS||1200)){window.__tapAt=0;if(c.cap&&c.cap.mime!==undefined)c.stop()}},100);
})();</script><script>${fs.readFileSync(T+'sr-fake.js','utf8')}</script>`;
http.createServer((req,res)=>{let u=decodeURIComponent(req.url.split('?')[0]);
 if(u==='/__paid/lessons.json'){res.writeHead(200,{'content-type':'application/json'});return fs.createReadStream(PAID).pipe(res)}
 if(/^\/assets\/jaemi-pay\.js/.test(u)){let b=fs.readFileSync(T+'pay-fake.js','utf8');b=b.replace("const ent={b1:false}","const ent={b1:true}");res.writeHead(200,{'content-type':'text/javascript'});return res.end(b)}
 if(u.endsWith('/'))u+='index.html';const f=path.join(ROOT,u);if(!f.startsWith(ROOT)||!fs.existsSync(f)){res.writeHead(404);return res.end('nf')}
 const ext=path.extname(f);if(ext==='.html'&&/b1-speak/.test(u)){let h=fs.readFileSync(f,'utf8');h=h.replace('<head>','<head>'+head);res.writeHead(200,{'content-type':types['.html']});return res.end(h)}
 res.writeHead(200,{'content-type':types[ext]||'application/octet-stream'});fs.createReadStream(f).pipe(res)}).listen(PORT,()=>console.log('serving',PORT));
