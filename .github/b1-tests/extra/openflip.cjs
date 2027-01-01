// Full opening: status.json listen_only:true still switches an open public tab back to listening only (and back again).
const {chromium}=require('playwright');(async()=>{const b=await chromium.launch();let f=0;const R=(ok,...a)=>{if(!ok)f++;console.log(ok?'ok':'FAIL',...a)};
for(const P of ['/education/uk-b1-speaking/','/education/zh/uk-b1-speaking/']){const c=await b.newContext({viewport:{width:390,height:844}});let LO=false;
 await c.route('**/lab/b1-speak/status.json*',r=>r.fulfill({body:JSON.stringify({paused:false,listen_only:LO}),contentType:'application/json'}));
 const p=await c.newPage();await p.addInitScript(()=>localStorage.setItem('jb1_tour','1'));await p.goto(`http://localhost:8801${P}?dev=ios&signed=0#home`);await p.waitForTimeout(2500);
 R(!(await p.$('#lonote')),P,'opens with speaking on');LO=true;await p.evaluate(()=>pauseCheck());await p.waitForTimeout(1500);
 R(!!(await p.$('#lonote')),P,'status listen_only:true switches the open tab to listening only');LO=false;await p.evaluate(()=>pauseCheck());await p.waitForTimeout(1500);
 R(!(await p.$('#lonote')),P,'and back to speaking when it turns false');await c.close()}
console.log(f?'FAILS '+f:'ALL OK');await b.close()})();
