/* Node VM fixtures; asserts clipboard outcomes, not browser API availability. */
const fs=require('fs'),vm=require('vm'),assert=require('assert');
const template=fs.readFileSync(__dirname+'/prompt-copy.js.template','utf8');
async function run({mode,fallback,lang}){
 let handler,selected=false,removed=false,events=0;
 const labels=lang==='zh'?['已複製 ✓','複製','請選取提示文字，再手動複製']:['Copied ✓','Copy','Select the prompt and copy it manually'];
 const source=template.replace('__OK__',JSON.stringify(labels[0])).replace('__COPY__',JSON.stringify(labels[1])).replace('__FAIL__',JSON.stringify(labels[2]));
 const code={textContent:'Fictional prompt'};
 const button={textContent:labels[1],classList:{add(){},remove(){}},setAttribute(){},closest(){return{querySelector(sel){return sel==='code'?code:{textContent:'Practice'}}}},addEventListener(n,fn){handler=fn}};
 const document={querySelectorAll(){return[button]},createElement(){return{setAttribute(){},style:{},select(){}}},body:{appendChild(){},removeChild(){removed=true}},execCommand(){return fallback},createRange(){return{selectNodeContents(node){assert.equal(node,code)}}}};
 const context={document,navigator:{clipboard:mode==='absent'?undefined:{async writeText(text){assert.equal(text,'Fictional prompt');if(mode==='reject')throw Error('denied')}}},window:{isSecureContext:true,getSelection(){return{removeAllRanges(){},addRange(){selected=true}}}},location:{pathname:'/fictional'},setTimeout(){}};
 vm.runInNewContext(source,context);const pending=handler();
 if(mode==='resolve')assert.equal(button.textContent,labels[1],'must await clipboard resolution');
 await pending;
 const success=mode==='resolve'||fallback===true;
 assert.equal(button.textContent,success?labels[0]:labels[2]);assert.equal(selected,!success);
 if(mode!=='resolve')assert.equal(removed,true);
}
(async()=>{let count=0;for(const lang of ['en','zh'])for(const [mode,fallback]of [['resolve',false],['reject',true],['reject',false],['absent',false]]){await run({mode,fallback,lang});count++}console.log('PROMPT COPY OK: '+count+' EN/ZH async-success, fallback-success and total-failure fixtures; no false success')})().catch(e=>{console.error(e);process.exitCode=1});

require("./test_generated_prompt_copy.cjs");
