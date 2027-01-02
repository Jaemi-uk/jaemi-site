// Combined private build check (Jamie 2 Jan 15:00 #3). Serves this checkout with the REAL assets/jaemi-pay.js, and a FAKE
// HTTP /v1 API on the same port that follows the speech route's contract (b1-speech): signed-in bearer, attempt id format,
// lesson token bound to the lesson, mock pass for mock answers, one run per attempt id (a repeat gets 409 already_done),
// real audio bytes required. No network, no AI, no money. Firebase is replaced in the browser by the test (page.route).
'use strict';
const http=require('http'),fs=require('fs'),path=require('path');
const ROOT=process.env.ROOT||path.resolve(__dirname,'../../../../..'),PORT=+process.env.PORT||8891;
const PAID=process.env.PAID||'/mnt/project-files/education/b1/paid/lessons.json';
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.json':'application/json','.mp3':'audio/mpeg','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.webp':'image/webp','.mp4':'video/mp4'};
const S={tokens:new Map(),passes:new Set(),done:new Map(),log:[],next:[],tokSeq:0,passSeq:0};
const head=`<script>window.JAEMI_PAY_API=location.origin+'/v1';(()=>{const q=new URLSearchParams(location.search);if(q.get('dev'))sessionStorage.dev=q.get('dev');const d=sessionStorage.dev;
 const UA={ios:'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1'}[d];
 if(UA){Object.defineProperty(navigator,'userAgent',{get:()=>UA});Object.defineProperty(navigator,'maxTouchPoints',{get:()=>5});Object.defineProperty(navigator,'platform',{get:()=>'iPhone'})}
 if(q.get('fresh')){localStorage.clear();localStorage.setItem('jb1_lang',JSON.stringify(q.get('lang')||'en'));localStorage.setItem('jb1_tour','1');localStorage.setItem('jb1_devok','1')}
 window.__errs=[];addEventListener('error',e=>window.__errs.push(String(e.message)));
 setInterval(()=>{if(window.__NOAUTOTAP||!window.__eng)return;const c=window.__eng.c;if(c.state==='recording'&&c.cap&&c.cap.mime!==undefined&&!window.__tapAt)window.__tapAt=performance.now();if(c.state!=='recording')window.__tapAt=0;if(window.__tapAt&&performance.now()-window.__tapAt>1200){window.__tapAt=0;c.stop()}},100);
})();</script>`;
const json=(res,code,o)=>{res.writeHead(code,{'content-type':'application/json'});res.end(JSON.stringify(o))};
const body=req=>new Promise(r=>{const a=[];let n=0;req.on('data',c=>{n+=c.length;if(n<=3e6)a.push(c)});req.on('end',()=>r(Buffer.concat(a)))});
async function api(req,res,u,q){const h=req.headers,auth=h.authorization||'';
 if(u==='/__ctl'){if(q.get('reset')){S.tokens.clear();S.passes.clear();S.done.clear();S.log=[];S.next=[]}if(q.get('next'))S.next.push(q.get('next'));return json(res,200,{log:S.log})}
 const uid=/^Bearer idt-/.test(auth)?auth.slice(11):null;
 if(u==='/v1/me')return json(res,200,uid?{signedIn:true,uid,email:null,courses:{b1:true},all:false}:{signedIn:false,courses:{}});
 if(u.startsWith('/v1/offer/'))return json(res,200,{course:'b1',mode:'free_places',open:true});
 if(u==='/v1/content/b1/lessons.json'){if(!uid)return json(res,401,{error:'sign_in'});res.writeHead(200,{'content-type':'application/json'});return fs.createReadStream(PAID).pipe(res)}
 if(u.startsWith('/v1/mock/status'))return json(res,200,{ai:'full',tts:false,can_start:true});
 if(u==='/v1/mock/start'){if(!uid)return json(res,401,{error:'sign_in'});const p='mp'+(++S.passSeq);S.passes.add(p);return json(res,200,{ok:true,mock_pass:p,expires_at:new Date(Date.now()+1800000).toISOString()})}
 if(u==='/v1/b1/speech/token'){if(!uid)return json(res,401,{error:'sign_in'});const l=q.get('lesson')||'';if(!/^l\d{1,2}$/.test(l))return json(res,400,{error:'bad_lesson'});const t='tok'+(++S.tokSeq);S.tokens.set(t,{uid,lesson:l});S.log.push({k:'token',lesson:l});return json(res,200,{token:t,lesson:l,expires_in:1800})}
 if(u==='/v1/b1/speech'){if(req.method==='OPTIONS'){res.writeHead(204);return res.end()}
  const b=await body(req);const e={k:'speech',uid,attempt:h['x-jaemi-attempt'],ctx:h['x-jaemi-context'],lesson:h['x-jaemi-lesson'],token:h['x-jaemi-speech-token'],pass:h['x-jaemi-mock-pass'],ms:+h['x-jaemi-ms'],type:h['content-type'],bytes:b.length};S.log.push(e);
  const out=(c,o)=>{e.reply=c+' '+(o.error||'text');return json(res,c,o)};
  if(!uid)return out(401,{error:'sign_in'});
  if(!/^[A-Za-z0-9_-]{1,60}:\d{1,6}$/.test(e.attempt||''))return out(400,{error:'attempt_needed'});
  if(e.ctx==='mock'){if(!S.passes.has(e.pass))return out(403,{error:'mock_pass_needed'})}
  else{const t=S.tokens.get(e.token);if(!t||t.uid!==uid||t.lesson!==e.lesson)return out(403,{error:'speech_token_needed'})}
  if(b.length<500||!(e.ms>0))return out(415,{error:'bad_audio'});
  const key=[uid,e.ctx,e.ctx==='mock'?e.pass:e.lesson,e.attempt].join('|');if(S.done.has(key))return out(409,{error:'already_done'});S.done.set(key,1);
  const n=S.next.shift();if(n==='try_again')return out(503,{error:'try_again'});if(n==='slow'){await new Promise(r=>setTimeout(r,4000))}
  return out(200,{text:'I usually go by bus because it is cheap.'})}
 if(u.startsWith('/v1/'))return json(res,404,{error:'not_in_fake'});}
http.createServer(async(req,res)=>{const url=new URL(req.url,'http://x');let u=decodeURIComponent(url.pathname);
 if(u==='/__ctl'||u.startsWith('/v1/'))return api(req,res,u,url.searchParams);
 if(u.endsWith('/'))u+='index.html';const f=path.join(ROOT,u);if(!f.startsWith(ROOT)||!fs.existsSync(f)){res.writeHead(404);return res.end('nf')}
 const ext=path.extname(f);if(ext==='.html'&&/b1-speak/.test(u)){let h=fs.readFileSync(f,'utf8');h=h.replace('<head>','<head>'+head);res.writeHead(200,{'content-type':types['.html']});return res.end(h)}
 res.writeHead(200,{'content-type':types[ext]||'application/octet-stream'});fs.createReadStream(f).pipe(res)}).listen(PORT,()=>console.log('combined on',PORT,'root',ROOT));
