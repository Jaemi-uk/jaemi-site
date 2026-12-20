/* Execute every real generated AI prompt handler with fictional, stubbed browser APIs. */
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert');
const root=process.env.JAEMI_COPY_FIXTURE_ROOT||path.resolve(__dirname,'../..');
const pages=[];for(const locale of['','zh/'])for(const dir of fs.readdirSync(path.join(root,'education',locale,'topics/ai-and-tech'))){const p=path.join(root,'education',locale,'topics/ai-and-tech',dir,'index.html');if(fs.existsSync(p)){const s=fs.readFileSync(p,'utf8');if(/<(?:button|a)\b[^>]*class="[^"]*\bcp\b/.test(s))pages.push({p,s,lang:locale?'zh':'en'});}}
assert(pages.length>=20,'All20 affected lab outputs must be covered, not only template fixtures');
const affectedSlugs=["chatgpt-meeting-notes-actions", "chatgpt-plan-with-constraints", "find-hidden-deadline-with-chatgpt", "practise-conversations-with-chatgpt", "practise-job-interview-with-chatgpt", "reconcile-csv-totals-with-chatgpt", "screenshot-to-checklist-with-chatgpt", "translate-business-message-with-chatgpt", "use-chatgpt-as-a-tutor", "write-customer-updates-with-chatgpt"];
for(const slug of affectedSlugs)for(const lang of ["en","zh"]){assert(pages.some(p=>p.lang===lang&&p.p.endsWith("/"+slug+"/index.html")),"Missing actual affected prompt widget: "+lang+"/"+slug);}

async function run({p,s,lang},mode){
 let click,selected=false,removed=false,events=0,pendingResolve;
 const labels=lang==='zh'?['已複製 ✓','複製','請選取提示文字，再手動複製']:['Copied ✓','Copy','Select the prompt and copy it manually'];
 const code={textContent:'FICTIONAL PROMPT ONLY'};const b={textContent:labels[1],classList:{add(){},remove(){}},setAttribute(k,v){if(k==='aria-live')assert.equal(v,'polite')},closest(){return{querySelector(s){return s==='code'?code:{textContent:'Fictional practice'}}}},addEventListener(n,f){if(n==='click')click=f}};
 const document={querySelectorAll(s){return s==='.cp'?[b]:[]},querySelector(){return null},createElement(){return{value:'',style:{},setAttribute(){},select(){}}},body:{appendChild(){},removeChild(){removed=true}},execCommand(){if(mode==='fallback-throw')throw Error('fictional failure');return mode==='fallback-success'},createRange(){return{selectNodeContents(n){assert.equal(n,code)}}}};
 const ctx={document,navigator:mode==='missing'?{}:{clipboard:{writeText(v){assert.equal(v,code.textContent);if(mode==='resolve')return Promise.resolve();if(mode==='pending')return new Promise(r=>pendingResolve=r);return Promise.reject(Error('fictional denied'))}}},window:{isSecureContext:mode!=='insecure',getSelection(){return{removeAllRanges(){},addRange(){selected=true}}},jtrack:true},jtrack(){events++},location:{pathname:'/fictional-only',href:'https://jaemispace.com/fictional-only'},localStorage:{getItem(){return null}},setTimeout(){}};
 const source=[...s.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(x=>x.includes('document.querySelectorAll(".cp")')&&x.includes('navigator.clipboard'));
 assert(source,p);vm.runInNewContext(source,ctx);assert(click,p);const pending=click();
 if(mode==='pending'){assert.equal(b.textContent,labels[1],'No success before Promise resolves: '+p);assert.equal(events,0);pendingResolve();}
 await pending;await Promise.resolve();const success=['resolve','pending','fallback-success'].includes(mode);
 assert.equal(b.textContent,success?labels[0]:labels[2],p+' '+mode);assert.equal(events,success?1:0,'Only actual success emits copy event');assert.equal(selected,!success,'Manual selection recovery');
 if(!['resolve','pending'].includes(mode))assert(removed,'Temporary fallback field removed');
}
(async()=>{let cases=0;for(const page of pages)for(const mode of['resolve','pending','reject','missing','insecure','fallback-success','fallback-throw']){await run(page,mode);cases++}console.log('ACTUAL GENERATED PROMPT COPY PASS: '+pages.length+' pages, '+cases+' cases; no real clipboard');})().catch(e=>{console.error(e);process.exitCode=1});
