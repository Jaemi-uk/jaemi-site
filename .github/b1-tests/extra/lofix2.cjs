// Jamie 1 Jan 07:07 listen-only fixes: home button label, claim page describes what is open now, no AI help call and no mic in help sheets.
const {chromium}=require('playwright');const PORT=process.env.PORT||8796;(async()=>{const b=await chromium.launch();let f=0;const R=(ok,...a)=>{if(!ok)f++;console.log(ok?'ok':'FAIL',...a)};
const OFFER={course:'b1',mode:'free_places',places_total:20,places_left:3};
const PAGES=(process.env.PAGES||'/education/uk-b1-speaking/,/education/zh/uk-b1-speaking/').split(',');
for(const P of PAGES)for(const dev of ['ios','android','desk']){
 const mk=async(signed,prog,hash='home')=>{const c=await b.newContext({viewport:dev==='desk'?{width:1366,height:900}:{width:390,height:844}});const p=await c.newPage();const errs=[],posts=[];p.on('pageerror',e=>errs.push(String(e)));
  await p.addInitScript(([o,pr])=>{window.__OFFER=o;localStorage.setItem('jb1_tour','1');if(pr&&!sessionStorage.pp){sessionStorage.pp=1;localStorage.setItem('jb1_prog',pr)}
   const t=setInterval(()=>{if(window.JaemiPay&&!window.JaemiPay.__w){window.JaemiPay.__w=1;const o=window.JaemiPay.post;window.JaemiPay.post=(...a)=>{(window.__posts=window.__posts||[]).push(a[0]);return o?o.apply(window.JaemiPay,a):Promise.reject({})}}},20)},[OFFER,pr=prog?JSON.stringify(prog):null]);
  await p.goto(`http://localhost:${PORT}${P}?dev=${dev}&signed=${signed}#${hash}`);await p.waitForTimeout(3000);return {c,p,errs}};
 const now=Date.now(),l=(id)=>({v:2,qs:{},skipped:['q0'],best:null,complete:false,at:now,passed:false,resume:null});
 // 1. home button label after listening
 for(const [prog,want,lab] of [[null,'#l1',/Start lesson 1|開始第一課/],[{lessons:{l1:l()},topic:null,mocks:[]},'#l2',/Go to lesson 2|去第 2 課/],[{lessons:{l1:l(),l2:l()},topic:null,mocks:[]},'#l3',/Go to lesson 3|去第 3 課/]]){
  const {c,p,errs}=await mk(1,prog);const t=await p.evaluate(()=>{const a=document.querySelector('.hero2 .btn.big');return a?{h:a.getAttribute('href'),t:a.innerText}:{}});
  R(t.h===want&&lab.test(t.t)&&!(want!=='#l1'&&/Start lesson 1|開始第一課/.test(t.t))&&!errs.length,P,dev,'home button',want,JSON.stringify(t));await c.close()}
 // 2. claim page
 {const {c,p,errs}=await mk(0,null,'l3');const e=await p.evaluate(()=>document.body.innerText);
  R(/12 lessons|12 課/.test(e)&&/short break|休息緊/.test(e)&&/Get my free place|攞我嘅免費名額/.test(e),P,dev,'claim page: 12 lessons, break note, same button');
  R(!/They ask\. You answer out loud|考官問，你開聲答|Up to 4 mock|每月最多 4 次|Meet your mock examiner|先同模擬考官對答|what went well|邊度答得好|played by AI|由 AI 扮演/.test(e)&&!errs.length,P,dev,'claim page: no speaking or mock promise',e.replace(/\n/g,' | ').slice(0,300));await c.close()}
 // 3. help sheets on lesson 1, signed in
 {const {c,p,errs}=await mk(1,null,'l1');await p.evaluate(()=>{const b=document.querySelector('.howsay');b&&b.click()});await p.waitForTimeout(500);
  const h=await p.evaluate(()=>{const s=document.querySelector('.sheet');return s?{t:s.innerText,ta:!!s.querySelector('textarea'),mic:!!s.querySelector('#hmic,.mic,#hgo')}:null});
  R(h&&!h.ta&&!h.mic&&/Close|關閉/.test(h.t)&&/pattern|句式/i.test(h.t),P,dev,'How do I say this: patterns only, no ask box, no mic',h&&h.t.replace(/\n/g,' | ').slice(0,160));
  await p.evaluate(()=>{const x=document.querySelector('#hx');x&&x.click()});
  const posts=await p.evaluate(()=>(window.__posts||[]).filter(x=>/lesson\/(help|check)/.test(x)));R(!posts.length,P,dev,'no /lesson/help or /lesson/check request',JSON.stringify(posts));
  // Help me answer this
  await p.evaluate(()=>{const b=document.querySelector('.helpme');b&&b.click()});await p.waitForTimeout(400);
  let hm=await p.evaluate(()=>{const s=document.querySelector('.sheet');return s?{t:s.innerText,mic:!!s.querySelector('#hmtry'),play:!!s.querySelector('.hmplay')}:'none'});
  if(hm==='none'){ // teach screen first: move on to the first question
   for(let i=0;i<4&&hm==='none';i++){await p.evaluate(()=>{const b=[...document.querySelectorAll('button,a.btn')].filter(x=>x.offsetParent).find(x=>/Start practising|開始練習|Next|下一/.test(x.innerText));b&&b.click()});await p.waitForTimeout(700);
    await p.evaluate(()=>{const b=document.querySelector('.helpme');b&&b.click()});await p.waitForTimeout(400);hm=await p.evaluate(()=>{const s=document.querySelector('.sheet');return s?{t:s.innerText,mic:!!s.querySelector('#hmtry'),play:!!s.querySelector('.hmplay')}:'none'})}}
  R(hm!=='none'&&!hm.mic&&hm.play&&!/Now say yours|而家講你自己嘅答案/.test(hm.t)&&!errs.length,P,dev,'Help me answer this: answer + Listen, no "Now say yours"',typeof hm==='string'?hm:hm.t.replace(/\n/g,' | ').slice(0,120),errs.join(';').slice(0,200));await c.close()}
}
// full version (lab page, speaking on) keeps what it had
{const c=await b.newContext({viewport:{width:1366,height:900}});const p=await c.newPage();await p.addInitScript(o=>{window.__OFFER=o;localStorage.setItem('jb1_tour','1')},OFFER);
 await p.goto(`http://localhost:${PORT}/lab/b1-speak/?dev=desk&signed=0#l3`);await p.waitForTimeout(3000);const e=await p.evaluate(()=>document.querySelector('#app').innerText);
 R(/Meet your mock examiner/.test(e)&&/They ask\. You answer out loud/.test(e)&&/Up to 4 mock/.test(e)&&!/short break/.test(e),'lab full version: claim page unchanged');await c.close()}
console.log(f?'FAILS '+f:'ALL OK');await b.close()})();
