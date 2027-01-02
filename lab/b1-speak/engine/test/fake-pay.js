window.__calls=[];const ent={b1:false};
window.JaemiPay={me:async()=>({signedIn:true,courses:ent}),has:async c=>!!ent[c],signedIn:async()=>true,signInURL:()=>'/member/',
 offer:async c=>({course:c,mode:'free_beta',beta_until:'2027-01-31'}),
 content:async(c,f)=>{__calls.push('content '+f);if(!ent[c])throw {code:'not_purchased'};return (await fetch('/__paid/lessons.json')).json()},
 enrol:async c=>{__calls.push('enrol');ent[c]=true;window.dispatchEvent(new CustomEvent('jaemipay',{detail:{enrolled:c}}));return {entitled:true,mode:'free_beta'}},
 post:async(p,b)=>{__calls.push('post '+p);throw {code:'x'}},
 mock:{status:async()=>({ai:'full',tts:true,can_start:true,mocks_left_today:1,mocks_left_month:3}),start:async()=>{__calls.push('start');return {ok:true}},
  tts:async(t,v,r)=>{__calls.push('tts '+r+' '+t);return (()=>{if(window.__TTS_FAIL)throw {code:window.__TTS_FAIL};const sr=8000,n=2400,b=new ArrayBuffer(44+n*2),d=new DataView(b);const w=(o,s)=>{for(let i=0;i<s.length;i++)d.setUint8(o+i,s.charCodeAt(i))};w(0,'RIFF');d.setUint32(4,36+n*2,true);w(8,'WAVEfmt ');d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,sr,true);d.setUint32(28,sr*2,true);d.setUint16(32,2,true);d.setUint16(34,16,true);w(36,'data');d.setUint32(40,n*2,true);return new Blob([b],{type:'audio/wav'})})()},end:()=>__calls.push('end'),active:()=>false}};
