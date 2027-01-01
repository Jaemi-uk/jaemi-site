// Fake speech recognition: answers come from window.__SAY queue (or a default answer)
window.__SAY=window.__SAY||[];
class FakeSR{constructor(){this.lang='en-GB';(window.__srAll=window.__srAll||[]).push(this)}start(){/* window.__SRTHROW: start() throws once, before any capture (Jamie 08:56). */if(window.__SRTHROW){window.__SRTHROW=0;window.__srThrown=(window.__srThrown||0)+1;const e=new Error('start failed');e.name='InvalidStateError';throw e}window.__srStarts=(window.__srStarts||0)+1;if(window.__SAYERR){const er=window.__SAYERR;window.__SAYERR=null;this._on=true;this._t=setTimeout(()=>{this._on=false;this.onerror&&this.onerror({error:er});if(!window.__SRNOEND)setTimeout(()=>{this._on=false;this.onend&&this.onend()},50)},300);return}this._on=true;setTimeout(()=>{if(this._on&&this.onstart)this.onstart()},20);const t=window.__SAY.length?window.__SAY.shift():'I usually go by bus because it is cheap and I like it. Last week I went to the park with my family.';
 const go=()=>{const res=[{0:{transcript:t,confidence:.9},length:1,isFinal:true}];res[0][Symbol.iterator]=function*(){yield this[0]};this.onresult&&this.onresult({results:[res[0]]});setTimeout(()=>{this._on=false;this.onend&&this.onend()},50)};
 /* window.__SRHOLD: keep listening until stop() (to test taps while the mic is open). */
 this._go=go;if(!window.__SRHOLD)this._t=setTimeout(go,300)}
 stop(){if(this._on&&window.__SRHOLD){clearTimeout(this._t);this._t=setTimeout(this._go,100)}}
 /* Like a real recogniser: abort ends capture at once with 'aborted' and then onend, and no late result. */
 abort(){if(!this._on)return;this._on=false;clearTimeout(this._t);setTimeout(()=>{this.onerror&&this.onerror({error:'aborted'});if(!window.__SRNOEND)setTimeout(()=>this.onend&&this.onend(),window.__ENDMS||20)},10)}}
/* window.__SRNOEND: abort or an error never sends the end event (Jamie 07:24 fixture); window.__srEndNow() sends it late. */
window.__srEndNow=()=>(window.__srAll||[]).forEach(r=>{r._on=false;r.onend&&r.onend()});
window.SpeechRecognition=window.webkitSpeechRecognition=FakeSR;
