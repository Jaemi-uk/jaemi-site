post:async(p,b)=>{__calls.push('post '+p);await new Promise(r=>setTimeout(r,200));
 if(p==='/examiner/report')return {topic:{grade:'C',why_zh:'x',flags:[]},conversation:{grade:'C',why_zh:'x',flags:[]},summary_zh:'lenient fake marker',corrections:[],fixes:[],model_answers:[],award:'Pass'};
 const t=(b.said||'').toLowerCase();window.__seen=window.__seen||[];const rep=window.__seen.includes(t);window.__seen.push(t);
 if(/kill|murder|stab|blood/.test(t)&&!/film|movie|thriller|detective/.test(t))throw {code:'ai_refusal',message:'x'};
 const rel=/fuck|shit|bitch/.test(t)?'rude':/banana|monkey|apple car/.test(t)?'nonsense':/pizza|weather in spain|samsung/.test(t)?'off_topic':rep&&t.split(' ').length>4?'repeated':t.split(' ').length<3?'no_answer':'on_topic';
 const bad=rel!=='on_topic';return {say:bad?'Let me ask again. '+(b.next||'Tell me more.'):'I see. '+(b.next||'Thank you.'),action:bad?(rel==='rude'?'warn':'redirect'):'next_question',relevance:rel,concern:false,issue:'',asked_examiner:/\?/.test(t)}}
