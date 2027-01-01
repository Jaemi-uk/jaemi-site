// iPhone volume preview (?audiofix=1): off by default; when on, play-and-record only before a recogniser, playback only when the
// mic is fully free and a sound is about to play (never while a recogniser is running or stopping). Fake navigator.audioSession.
const {chromium}=require('playwright');const PORT=process.env.PORT||8807;(async()=>{const b=await chromium.launch();let f=0;const R=(ok,...a)=>{if(!ok)f++;console.log(ok?'ok':'FAIL',...a)};
for(const lang of ['en','zh'])for(const on of [false,true]){const c=await b.newContext({viewport:{width:390,height:844}});const p=await c.newPage();const errs=[];p.on('pageerror',e=>errs.push(String(e)));
 await p.addInitScript(()=>{window.__AS=[];const s={_t:'auto',get type(){return this._t},set type(v){this._t=v;window.__AS.push(v+(window.__srOn||((window.__srStopN&&window.__srStopN())>0)?' BUSY':''))}};Object.defineProperty(navigator,'audioSession',{value:s,configurable:true});
  window.__plays=0;const P=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(){window.__plays++;window.__AS.push('PLAY@'+navigator.audioSession.type);return P.call(this)}});
 await p.goto(`http://localhost:${PORT}/lab/b1-speak/?dev=ios&fresh=1&lang=${lang}${on?'&audiofix=1':''}#l1`);await p.waitForTimeout(2500);
 const vis=s=>p.evaluate(s=>!![...document.querySelectorAll(s)].find(x=>x.offsetParent),s);if(await vis('#go')){await p.click('#go');await p.waitForTimeout(1200)}
 for(let i=0;i<6&&!(await vis('#mic'));i++){const n=await p.$('#nx');if(n&&await n.isVisible())await n.click();await p.waitForTimeout(800)}
 const tapL=async()=>{const L=p.locator('#play:visible').first();await L.click();await p.waitForTimeout(1200)};
 await tapL();await p.evaluate(()=>{window.__SRHOLD=true});await p.locator('#mic:visible').first().click();await p.waitForTimeout(600);
 await tapL(); // while the mic is open: held, no mode change
 await p.evaluate(()=>window.__closeMic());await p.waitForTimeout(600);await p.evaluate(()=>{window.__SRHOLD=false});await tapL();
 const as=await p.evaluate(()=>window.__AS);
 if(!on)R(!as.some(x=>!/^PLAY/.test(x)),lang,'preview off: audio mode never touched',as.join(','));
 else{const i=as.indexOf('play-and-record'),j=as.lastIndexOf('playback');const lastPlay=as.filter(x=>/^PLAY/.test(x)).pop();
  R(i>=0&&!as.some(x=>/BUSY/.test(x)&&/^playback/.test(x)),lang,'preview on: play-and-record before the recogniser, never playback while the mic is busy',as.join(','));
  R(j>i&&lastPlay==='PLAY@playback',lang,'preview on: after the real end, the next sound plays in playback mode',lastPlay)}
 R(!errs.length,lang,on?'on':'off','no page errors',errs.join(';').slice(0,120));await c.close()}
console.log(f?'FAILS '+f:'ALL OK');await b.close()})();
