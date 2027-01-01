// Fake speech recognition: answers come from window.__SAY queue (or a default answer)
window.__SAY=window.__SAY||[];
class FakeSR{constructor(){this.lang='en-GB'}start(){if(window.__SAYERR){const er=window.__SAYERR;window.__SAYERR=null;this._t=setTimeout(()=>{this.onerror&&this.onerror({error:er});setTimeout(()=>this.onend&&this.onend(),50)},300);return}const t=window.__SAY.length?window.__SAY.shift():'I usually go by bus because it is cheap and I like it. Last week I went to the park with my family.';
 this._t=setTimeout(()=>{const res=[{0:{transcript:t,confidence:.9},length:1,isFinal:true}];res[0][Symbol.iterator]=function*(){yield this[0]};this.onresult&&this.onresult({results:[res[0]]});setTimeout(()=>this.onend&&this.onend(),50)},300)}
 stop(){}abort(){}}
window.SpeechRecognition=window.webkitSpeechRecognition=FakeSR;
