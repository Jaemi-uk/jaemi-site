// Without-speaking live fixes (Jamie 1 Jan 05:34): true notice for guests vs enrolled, mock marked unavailable, no speaking-feedback claims, next lesson after listening, claim screen note.
const {chromium}=require('playwright');(async()=>{const b=await chromium.launch();let f=0;const R=(ok,...a)=>{if(!ok)f++;console.log(ok?'ok':'FAIL',...a)};
const OFFER={course:'b1',mode:'free_places',places_total:20,places_left:3};
for(const [P,zh] of [['/education/uk-b1-speaking/',0],['/education/zh/uk-b1-speaking/',1]])for(const dev of ['ios','desk']){
 const mk=async(signed,prog)=>{const c=await b.newContext({viewport:dev==='desk'?{width:1366,height:900}:{width:390,height:844}});const p=await c.newPage();
  await p.addInitScript(([o,pr])=>{window.__OFFER=o;localStorage.setItem('jb1_tour','1');if(pr&&!sessionStorage.pp){sessionStorage.pp=1;localStorage.setItem('jb1_prog',pr)}},[OFFER,prog?JSON.stringify(prog):null]);
  await p.goto(`http://localhost:8790${P}?dev=${dev}&signed=${signed}#home`);await p.waitForTimeout(3500);return {c,p}};
 const txt=p=>p.evaluate(()=>({note:(document.querySelector('#lonote')||{}).innerText||'',body:document.querySelector('#app').innerText,cta:(document.querySelector('.hero2 .btn.big')||{}).getAttribute?.('href')}));
 // guest
 {const {c,p}=await mk(0);const t=await txt(p);
  R(/Lessons 1 and 2|第 1、2 課/.test(t.note)&&/free place|免費名額/.test(t.note)&&!/All 12|12 課同/.test(t.note),P,dev,'guest notice: L1-2 open, rest need a free place',t.note.slice(0,160));
  R(/Unavailable for now|暫停/.test(t.body)&&/short break, back soon|暫時休息緊，好快就返嚟/.test(t.body),P,dev,'mock card marked unavailable');
  R(!/I tell you straight|我即刻話你知|mock exams with a mock examiner|模擬考官模擬試|practice feedback and what to fix|練習評估同改善建議/.test(t.body),P,dev,'home makes no speaking-feedback or mock claim');
  await p.goto(`http://localhost:8790${P}?dev=${dev}&signed=0#l3`);await p.waitForTimeout(2500);const e=await p.evaluate(()=>document.querySelector('#app').innerText);
  R(/speaking practice and the mock exam are taking a short break|開口練習同模擬試暫時休息緊/i.test(e),P,dev,'claim screen says speaking and mock are on a break',e.slice(0,120).replace(/\n/g,' | '));await c.close()}
 // enrolled, lesson 1 finished by listening
 {const now=Date.now();const prog={lessons:{l1:{v:2,qs:{},skipped:['q0','q1'],best:null,complete:false,at:now,passed:false,resume:null}},topic:null,mocks:[]};
  const {c,p}=await mk(1,prog);const t=await txt(p);
  R(/All 12 lessons|12 課同所有錄音/.test(t.note)&&/saved|保留/.test(t.note),P,dev,'enrolled notice: all 12 open, progress saved');
  R(t.cta==='#l2',P,dev,'next button goes to lesson 2 after listening to lesson 1',t.cta);
  R(/0\/12/.test(t.body)&&/Listened|聽完/.test(t.body),P,dev,'no pass awarded (0/12), lesson 1 shows Listened');
  const stored=await p.evaluate(()=>JSON.parse(localStorage.getItem('jb1_prog')).lessons.l1);R(stored.passed===false&&!Object.keys(stored.qs||{}).length,P,dev,'stored lesson 1 unchanged, no score');await c.close()}
}
console.log(f?'FAILS '+f:'ALL OK');await b.close()})();
