// Full opening: public pages have speaking back (no listen-only notice, mock available, claim page as before, help ask box).
const {chromium}=require('playwright');const PORT=process.env.PORT||8801;(async()=>{const b=await chromium.launch();let f=0;const R=(ok,...a)=>{if(!ok)f++;console.log(ok?'ok':'FAIL',...a)};
const OFFER={course:'b1',mode:'free_places',places_total:20,places_left:3};
for(const P of ['/education/uk-b1-speaking/','/education/zh/uk-b1-speaking/'])for(const dev of ['ios','desk']){
 const mk=async(signed,hash)=>{const c=await b.newContext({viewport:dev==='desk'?{width:1366,height:900}:{width:390,height:844}});const p=await c.newPage();const errs=[];p.on('pageerror',e=>errs.push(String(e)));
  await p.addInitScript(o=>{window.__OFFER=o;localStorage.setItem('jb1_tour','1')},OFFER);await p.goto(`http://localhost:${PORT}${P}?dev=${dev}&signed=${signed}#${hash}`);await p.waitForTimeout(3000);return {c,p,errs}};
 {const {c,p,errs}=await mk(0,'home');const t=await p.evaluate(()=>({lo:!!document.querySelector('#lonote'),body:document.body.innerText}));
  R(!t.lo&&!/Unavailable for now|暫停/.test(t.body)&&!/short break|休息緊/.test(t.body)&&!errs.length,P,dev,'home: no listen-only notice, mock available');await c.close()}
 {const {c,p}=await mk(0,'l3');const e=await p.evaluate(()=>document.body.innerText);R(/Meet your mock examiner|先同模擬考官對答/.test(e)&&!/short break|休息緊/.test(e),P,dev,'claim page: full offer as before');await c.close()}
 {const {c,p}=await mk(1,'l1');await p.evaluate(()=>{const b=document.querySelector('.howsay');b&&b.click()});await p.waitForTimeout(500);const h=await p.evaluate(()=>!!document.querySelector('.sheet textarea'));R(h,P,dev,'help sheet has the ask box again');await c.close()}
 {const {c,p}=await mk(1,'mock');const g=await p.evaluate(()=>{const x=document.querySelector('#go');return x?x.innerText:''});R(!!g,P,dev,'mock start screen offers Start',g.slice(0,30));await c.close()}
}
console.log(f?'FAILS '+f:'ALL OK');await b.close()})();
