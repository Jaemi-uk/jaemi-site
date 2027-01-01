// B1 learner walk in any engine and screen (Jaemi 1 Jan 2027: "ok on desktop, laptop, iPhone, Android, any platform").
// Every lesson, every screen: presses every listen button and answer box, answers with an offered answer, goes on to the end.
// Fails on: a page error, a screen that doesn't change (stuck), a listen press that plays nothing, a lesson that never ends.
// env: ENGINE chromium|webkit|firefox  DEV desktop|laptop|ipad|iphone|iphone-land|pixel|pixel-land  LANG en|zh
//      LESSONS l1,l2 (default: all the learner can open)  PAID path to paid lessons.json (omit = free lessons only)
//      SIGNED 0 = signed out  BASE http://localhost:8765  PAGE /lab/b1-speak/
const pw=require('playwright');const fs=require('fs');const path=require('path');
const E=process.env,ENGINE=E.ENGINE||'chromium',DEV=E.DEV||'desktop',LANG=E.LANG||'en',BASE=E.BASE||'http://localhost:8765',PAGE=E.PAGE||'/lab/b1-speak/';
const D={desktop:{viewport:{width:1366,height:900}},laptop:{viewport:{width:1280,height:720}},ipad:pw.devices['iPad (gen 7)'],iphone:pw.devices['iPhone 13'],'iphone-land':pw.devices['iPhone 13 landscape'],pixel:pw.devices['Pixel 7'],'pixel-land':pw.devices['Pixel 7 landscape']}[DEV];
const dev={...D};if(ENGINE==='firefox')delete dev.isMobile;
const here=f=>fs.readFileSync(path.join(__dirname,f),'utf8');
const PAID=E.PAID&&fs.existsSync(E.PAID)?E.PAID:null;const signed=E.SIGNED!=='0';
const PAY=here('pay-fake.js').replace("const ent={b1:false}",`const ent={b1:${PAID&&signed?'true':'false'}}`).replace('me:async()=>({signedIn:true',`me:async()=>({signedIn:${signed}`).replace('signedIn:async()=>true',`signedIn:async()=>${signed}`);
let bad=0;const res=[];const ok=(n,c,x='')=>{if(!c)bad++;res.push((c?'ok  ':'FAIL')+' '+n+(x?' '+x:''));console.log((c?'ok  ':'FAIL')+' '+n+(x?' '+x:''))};
(async()=>{const b=await pw[ENGINE].launch();const ctx=await b.newContext(dev);const pg=await ctx.newPage();const errs=[];pg.on('pageerror',e=>errs.push(e.message));
await pg.addInitScript(here('sr-fake.js'));
await pg.addInitScript(l=>{if(!sessionStorage.x){localStorage.clear();sessionStorage.x=1;localStorage.setItem('jb1_lang',JSON.stringify(l))}localStorage.setItem('jb1_tour',JSON.stringify(1));localStorage.setItem('jb1_devok',JSON.stringify(1));window.__SAID=[]},LANG);
await pg.route(/\/lab\/b1-speak\/(index\.html)?(\?.*)?$/,async r=>{const rs=await r.fetch();let h=await rs.text();h=h.replace('function say(t,who,cb){',"function say(t,who,cb){{let rec=null;try{rec=!!audioPieces(String(t).replace(/[{}]/g,''),who||'f')}catch(e){}window.__SAID.push({t:String(t),rec});cb&&setTimeout(cb,0);return}");r.fulfill({response:rs,body:h})});
await pg.route('**/assets/jaemi-pay.js*',r=>r.fulfill({body:PAY,contentType:'text/javascript'}));
if(PAID)await pg.route('**/__paid/lessons.json',r=>r.fulfill({path:PAID,contentType:'application/json'}));
await pg.route('**/www.gstatic.com/**',r=>r.abort());await pg.route('**/www.googletagmanager.com/**',r=>r.abort());
const txt=s=>pg.evaluate(s=>{const e=document.querySelector(s);return e?e.innerText.replace(/\n{2,}/g,'\n').trim():''},s);
const vis=s=>pg.evaluate(s=>{const e=document.querySelector(s);return !!(e&&e.getClientRects().length&&!e.disabled)},s);
const said=()=>pg.evaluate(()=>{const a=window.__SAID;window.__SAID=[];return a});
await pg.goto(BASE+PAGE);await pg.waitForTimeout(1500);
ok(`${ENGINE} ${DEV} ${LANG} home loads`,(await txt('#app')).length>50);
const ids=await pg.evaluate(()=>(0,eval)('LESSONS').map(l=>l.id));const want=E.LESSONS?E.LESSONS.split(','):PAID&&signed?ids:ids.slice(0,2);
for(const id of ids.filter(i=>want.includes(i))){
 await pg.goto(BASE+PAGE+'#'+id);await pg.waitForTimeout(1200);let last='',step=0,silent=0,ended=false,presses=0,answered=0;
 for(;step<90;step++){await pg.waitForTimeout(350);const app=await txt('#app');const key=app.slice(0,400)+'|'+(await txt('#dock')).slice(0,80);
  if(key===last){ok(`${id} screen ${step} changes after Next`,false,app.slice(0,120).replace(/\n/g,' / '));break}last=key;
  await said();
  // every listen button / answer box must play something
  const btns=await pg.evaluate(()=>[...document.querySelectorAll('#app [data-ch], #app #quickListen, #app #play, #app #playa, #app [data-tx]')].filter(e=>e.getClientRects().length).length);
  for(let i=0;i<btns;i++){await pg.evaluate(i=>{const e=[...document.querySelectorAll('#app [data-ch], #app #quickListen, #app #play, #app #playa, #app [data-tx]')].filter(e=>e.getClientRects().length)[i];e&&e.click()},i);await pg.waitForTimeout(40);presses++;const s=await said();if(!s.length){silent++;if(silent<4)console.log('   silent press',id,step,i)}}
  if(await vis('#go')){await pg.click('#go');continue}
  if(await vis('#mic')){const ans=await pg.evaluate(()=>{const a=document.querySelector('#app .askq');if(a)return a.textContent.trim();const c=document.querySelector('#app .ch .che, #app .che');return c?c.textContent.trim():"I'm not sure."});
   await pg.evaluate(t=>window.__SAY.push(t),ans);await pg.click('#mic');await pg.waitForTimeout(900);answered++;
   if(!(await vis('#nx'))&&(await vis('#again'))){await pg.evaluate(t=>window.__SAY.push(t),ans);await pg.click('#again');await pg.waitForTimeout(400);if(await vis('#mic')){await pg.evaluate(t=>window.__SAY.push(t),ans);await pg.click('#mic');await pg.waitForTimeout(900)}}
   await said()}
  const nx=await pg.evaluate(()=>{for(const s of ['#nx','#tnx','#later']){const e=document.querySelector(s);if(e&&e.getClientRects().length&&!e.disabled){e.click();return s}}return ''});
  if(!nx){ended=true;break}}
 ok(`${id} reaches the end (${step} screens, ${answered} spoken answers)`,ended&&step>2);
 ok(`${id} every listen button and answer box plays (${presses} presses)`,silent===0,silent?silent+' silent':'');
 const end=(await txt('#app'))+' || '+(await txt('#dock'));ok(`${id} end screen says what to do next`,/全部做完|All done|下一課|下一步|Next lesson|Next:/i.test(end)&&await pg.evaluate(()=>[...document.querySelectorAll('#app a,#app button,#dock a,#dock button')].some(e=>e.getClientRects().length)),end.slice(-120).replace(/\n/g,' / '))}
// locked lessons (signed out / not enrolled): clear way in, never a blank page
if(!(PAID&&signed)){await pg.goto(BASE+PAGE+'#'+ids[2]);await pg.waitForTimeout(1500);const t=await txt('#app');ok('locked lesson shows a way in',t.length>40&&await pg.evaluate(()=>!!document.querySelector('#app button, #app a.btn')),t.slice(0,100).replace(/\n/g,' / '))}
// language switch keeps working
const other=LANG==='en'?'zh':'en';await pg.goto(BASE+PAGE+'#'+ids[0]);await pg.waitForTimeout(800);await pg.selectOption('#lang',other);await pg.waitForTimeout(1500);
ok('switching language shows the other language',other==='zh'?/[\u4e00-\u9fff]{6}/.test(await txt('#app')):!/[\u4e00-\u9fff]{30}/.test(await txt('#app')));
// nothing overflows sideways
const ov=await pg.evaluate(()=>document.documentElement.scrollWidth-innerWidth);ok('no sideways scrolling',ov<=2,String(ov));
ok('no page errors',!errs.length,errs.slice(0,3).join(' | '));
await b.close();console.log(bad?`FAIL ${bad}`:'ALL OK');process.exit(bad?1:0)})().catch(e=>{console.log('CRASH',e.message);process.exit(2)});
