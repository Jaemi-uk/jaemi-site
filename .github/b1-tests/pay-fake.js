window.__calls=[];const ent={b1:false};
window.JaemiPay={me:async()=>({signedIn:true,courses:ent}),has:async c=>!!ent[c],signedIn:async()=>true,signInURL:()=>'/member/',
 offer:async c=>(window.__OFFER||{course:c,mode:'free_beta',beta_until:'2027-01-31'}),
 content:async(c,f)=>{__calls.push('content '+f);if(!ent[c])throw {code:'not_purchased'};return (await fetch('/__paid/lessons.json')).json()},
 enrol:async c=>{__calls.push('enrol');ent[c]=true;window.dispatchEvent(new CustomEvent('jaemipay',{detail:{enrolled:c}}));return {entitled:true,mode:'free_beta'}},
 post:async(p,b)=>{__calls.push('post '+p);throw {code:'x'}},
 mock:{status:async()=>({ai:'full',tts:true,can_start:true,mocks_left_today:1,mocks_left_month:3}),start:async(...a)=>{__calls.push('start');if(window.__START_IMPL)return window.__START_IMPL(...a);return {ok:true}},
  tts:async(t,v,r)=>{__calls.push('tts '+r+' '+t);throw {code:'tts_not_configured'}},end:()=>__calls.push('end'),cancel:async(c,why)=>{__calls.push('cancel '+why);return {ok:true}},active:()=>!!window.__ACTIVE}};
