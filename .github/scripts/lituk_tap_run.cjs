// Full Life in the UK tap-through (education/COURSE-STANDARD.md section 9).
// usage: node lituk_tap_run.cjs BASE DEVICE LANG AUTH [ENGINE]   ENGINE = chromium | firefox | webkit | msedge
// Prints one JSON array of {dev,lang,auth,lesson,control,ok,note}; exit 1 if any check fails.
const pw=require('playwright');const {devices}=pw;
const [base,dev,lang,auth,engine='chromium']=process.argv.slice(2);
const DEV={iphone:{...devices['iPhone 13']},iphoneSE:{...devices['iPhone SE']},pixel:{...devices['Pixel 7']},landscape:{...devices['iPhone 13 landscape']},ipad:{...devices['iPad (gen 7)']},laptop:{viewport:{width:1280,height:800}},desktop:{viewport:{width:1920,height:1080}},narrow:{viewport:{width:700,height:900}}}[dev];
const out=[];const rec=(lesson,control,ok,note='')=>out.push({engine,dev,lang,auth,lesson,control,ok,note});
(async()=>{const type=engine==='msedge'?pw.chromium:pw[engine];const opts=engine==='msedge'?{channel:'msedge'}:{};if(engine==='chromium'||engine==='msedge')opts.args=['--autoplay-policy=no-user-gesture-required'];if(engine==='firefox')opts.firefoxUserPrefs={'media.autoplay.default':0};
const br=await type.launch(opts);const D={...DEV};delete D.defaultBrowserType;// Chromium's phone emulation (isMobile) drops taps far down very long pages (seen on the Chinese lesson 1 quiz at ~20,000px; real taps and JS clicks work, Firefox/WebKit phones pass), so run it like Firefox: phone size + touch, no isMobile.
if(engine==='firefox'||engine==='chromium'){delete D.isMobile}
const ctx=await br.newContext(D);
// Signed-in simulation: with no real account, Firebase reports 'signed out' and clears the member flag, so keep Firebase away in that run.
if(auth==='in')await ctx.route(/gstatic\.com\/firebasejs|identitytoolkit|securetoken/,r=>r.abort());
await ctx.addInitScript(a=>{try{localStorage.setItem('jrg-consent','no');if(a==='in'){localStorage.setItem('lituk10_member','1');localStorage.setItem('jaemi_member','1')}}catch(e){}
 window.__plays=[];const op=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(){const rec={src:this.currentSrc||this.src,playing:false,err:null};window.__plays.push(rec);this.addEventListener('playing',()=>rec.playing=true,{once:true});this.addEventListener('error',()=>rec.err='error',{once:true});return op.call(this)}},auth);
const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(String(e).slice(0,150)));
const root=base+(lang==='zh'?'/education/zh/life-in-the-uk/':'/education/life-in-the-uk/');
const tap=async(sel,opt={})=>{const el=typeof sel==='string'?await p.$(sel):sel;if(!el)return false;await el.scrollIntoViewIfNeeded().catch(()=>{});try{if(DEV.hasTouch)await el.tap({timeout:5000});else await el.click({timeout:5000});return true}catch(e){return false}};
const plays=()=>p.evaluate(()=>window.__plays.length);
const waitPlay=async(n0,ms=9000)=>{const t=Date.now();while(Date.now()-t<ms){const r=await p.evaluate(n=>window.__plays.slice(n),n0);const ok=r.find(x=>x.playing);if(ok)return {ok:true,src:ok.src};const bad=r.find(x=>x.err);if(bad)return{ok:false,src:bad.src,err:bad.err};await p.waitForTimeout(250)}const r=await p.evaluate(n=>window.__plays.slice(n),n0);return {ok:false,src:r.map(x=>x.src).join(' '),err:r.length?'not playing':'no play call'}};
const stop=()=>p.evaluate(()=>{try{stopA()}catch(e){}});
await p.goto(root,{waitUntil:'networkidle'});await p.waitForTimeout(800);
// course home controls
rec('home','page loads',!!await p.$('.hero'));
rec('home','updated line',await p.evaluate(()=>/2027 年 1 月更新|Updated January 2027/.test(document.body.innerText)));
for(let i=0;i<10;i++){
 const n=i+1;
 // open lesson via the ☰ menu (the standard way) for even lessons, via course cards for odd
 let opened=false;
 if(i%2){await tap('#mbtn');await p.waitForTimeout(250);opened=await tap(`#menu [data-m="${i}"]`)}
 else{await p.goto(root,{waitUntil:'domcontentloaded'});await p.waitForTimeout(500);const cards=await p.$$('#app .ls');opened=cards[i]?await tap(cards[i]):false}
 await p.waitForTimeout(700);
 const gateOpen=!!await p.$('.modal[role=dialog]');
 if(gateOpen){const href=await p.$eval('.modal a',a=>a.href).catch(()=>'');rec(n,'locked lesson shows sign-up box',true,href.includes('/member/')?'join link ok':'join link '+href);
  const cl=await p.$('.modal .gx');const closed=cl?(await tap(cl),await p.waitForTimeout(300),!await p.$('.modal[role=dialog]')):false;rec(n,'sign-up box closes',closed);continue}
 const h1=await p.$eval('#app h1',e=>e.textContent).catch(()=>'');
 rec(n,'opens ('+(i%2?'menu':'course card')+')',opened&&(h1.includes('第 '+n+' 堂')||h1.includes('Lesson '+n)),h1.slice(0,40));
 const bc=await p.$eval('#bccur',e=>e.textContent).catch(()=>'');if(DEV.viewport.width<=640)rec(n,'breadcrumb shows lesson',bc.includes(String(n)),bc);
 // section jump links
 for(const a of await p.$$('#app a[href^="#sec-"]')){const t=await a.getAttribute('href');await tap(a);let y0=-1;for(let k=0;k<20;k++){await p.waitForTimeout(150);const y=await p.evaluate(()=>scrollY);if(y===y0)break;y0=y}const top=await p.$eval(t,e=>e.getBoundingClientRect().top).catch(()=>9999);rec(n,'jump '+t,top>-5&&top<Math.max(260,DEV.viewport.height*0.5)||(await p.evaluate(()=>innerHeight+scrollY>=document.documentElement.scrollHeight-2)),'top '+Math.round(top))}
 // whole story
 let n0=await plays();const all=await tap('#all');const w=await waitPlay(n0);rec(n,'play whole story',all&&w.ok,w.ok?w.src.split('/').pop():w.err+' '+w.src);await stop();
 // player visible and not covering? check #pl shown during play
 // each part
 const says=[];for(const s of await p.$$('#app .para .say'))if(await s.isVisible())says.push(s);let ok=0,bad=[];
 for(const s of says){n0=await plays();await tap(s);const r=await waitPlay(n0,7000);if(r.ok)ok++;else bad.push((await s.getAttribute('data-p'))+':'+r.err);await stop()}
 rec(n,'part play buttons ('+says.length+')',bad.length===0&&says.length>0,bad.join(' '));
 const skipped=await p.evaluate(i=>{const l=L[i];return l.u?Object.keys(l.u).length:0},i);if(skipped)rec(n,'out-of-date parts have no play button',await p.evaluate(i=>Object.keys(L[i].u).every(k=>!document.querySelector('#para'+k+' .say')),i));
 n0=await plays();const hk=await tap('#hk');const wh=await waitPlay(n0);rec(n,'play hooks',hk&&wh.ok,wh.ok?'':wh.err);await stop();
 // no correction notes
 rec(n,'no correction notes',!await p.evaluate(()=>/更新及更正|Updates and corrections|outdated|過時資料|查核|checked \d+ Dec|原版錄音|follows the handbook/.test(document.getElementById('app').innerText)));
 // quiz: answer each question (pick first option; multi-answer needs two)
 const qs=await p.$$('#qs .q');let answered=0;
 for(const q of qs){const os=await q.$$('.o');const multi=await q.evaluate(e=>/TWO|兩個|兩項/.test(e.textContent));await tap(os[0]);if(multi&&os[1])await tap(os[1]);if(await q.evaluate(e=>e.dataset.done==='1'))answered++}
 rec(n,'quiz answers ('+qs.length+')',answered===qs.length,answered+'/'+qs.length);
 const fin=await tap('#fin');await p.waitForTimeout(800);const rh=await p.$eval('#app h1',e=>e.textContent).catch(()=>'');rec(n,'finish and review',fin&&/檢討|Review/.test(rh),rh.slice(0,30));
 const nx=await p.$('#next');if(nx){await tap(nx);await p.waitForTimeout(800);const h=await p.$eval('#app h1',e=>e.textContent).catch(()=>'');const g=!!await p.$('.modal[role=dialog]');rec(n,'next lesson button',n<10?(g||h.includes(String(n+1))):/10 堂|10 story|Life in the UK/.test(h),g?'sign-up box':h.slice(0,30));if(g){const cl=await p.$('.modal .gx');if(cl)await tap(cl)}}
 else rec(n,'next lesson button',false,'missing');
}
// breadcrumb + language + menu links
await p.goto(root+'#lesson-2',{waitUntil:'networkidle'});await p.waitForTimeout(600);
if(DEV.viewport.width<=640){await tap('#bctrk');await p.waitForTimeout(500);rec('nav','breadcrumb course link',!!await p.$('#app .ls'));
 await p.goto(root+'#lesson-2',{waitUntil:'networkidle'});await p.waitForTimeout(500);const hh=await p.$eval('.bchome',a=>a.href);rec('nav','breadcrumb Education link',/\/education\/(zh\/)?$/.test(hh),hh);
 await tap('#lgb');await p.waitForTimeout(200);const pop=await p.isVisible('#lgpop');await tap(`#lgpop [data-l="${lang==='zh'?'en':'zh'}"]`);await p.waitForTimeout(1500);rec('nav','language button keeps lesson',pop&&/#lesson-2$/.test(p.url())&&!p.url().includes(lang==='zh'?'/zh/':'/education/life'),p.url())}
else{const s=await p.$('select.jx-lang');rec('nav','language box visible',!!s&&await s.isVisible())}
await p.goto(root,{waitUntil:'networkidle'});await p.waitForTimeout(500);
await tap('#mbtn');await p.waitForTimeout(300);const links=await p.$$eval('#menu a',as=>as.map(a=>a.href));rec('nav','menu opens with links',links.length>=5,links.length+' links');
for(const u of [...new Set(links)]){const r=await p.request.get(u).catch(()=>null);rec('nav','menu link '+u.replace(base,''),!!r&&r.status()===200,r?String(r.status()):'err')}
rec('all','no script errors',errs.length===0,errs.slice(0,3).join(' | '));
console.log(JSON.stringify(out));const bad=out.filter(x=>!x.ok);for(const x of bad)console.error(`::error::${engine} ${dev} ${lang} ${auth} lesson ${x.lesson}: ${x.control} ${x.note}`);console.error(`${engine} ${dev} ${lang} ${auth}: ${out.length} checks, ${bad.length} failed`);await br.close();process.exit(bad.length?1:0)})().catch(e=>{console.log(JSON.stringify(out));console.error('CRASH',String(e).slice(0,300));process.exit(1)});
