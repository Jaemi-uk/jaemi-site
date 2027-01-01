/* Drawn AI examiners (Michael, Helen) for the B1 mock: clearly cartoons, not real people. Mouth follows the loudness of the
   examiner's voice and closes as soon as it stops; blinks, gaze, brows and small nods make it feel alive. Jaemi 22 Dec: OK as a
   stopgap until a better lip-sync video solution. Same API as the old MOUTH: start(vc,who) / attach(audio) / pulse() / quiet() / stop(). */
(function(){
const SKIN={m:{skin:'#EDC3A3',shade:'#D9A584',hair:'#BFC3C8',hair2:'#959BA3',brow:'#868C94',iris:'#5E7383',suit:'#1F2B46',shirt:'#FFFFFF',tie:'#6E1E2E',lip:'#B87268'},
 f:{skin:'#F2CCB2',shade:'#DDAA8C',hair:'#5B3C2B',hair2:'#3E281C',brow:'#4A3022',iris:'#6A4A35',suit:'#24324F',shirt:'#EFE7DC',tie:null,lip:'#B4625E'}};
const IN='#5A2328',TEETH='#F8F5EF',TONGUE='#C9666B';
let uid=0;
function mouthShapes(lip){const sh={};
 const closed=(c,sw)=>`<path d="M-20,0 Q0,${c} 20,0" stroke="${lip}" stroke-width="${sw}" fill="none" stroke-linecap="round"/>`;
 const open=(w,h,tt,tb,tg)=>{const id='m'+(uid++);return `<defs><clipPath id="${id}"><ellipse rx="${w}" ry="${h}"/></clipPath></defs><ellipse rx="${w+4}" ry="${h+3.5}" fill="${lip}"/><ellipse rx="${w}" ry="${h}" fill="${IN}"/><g clip-path="url(#${id})">${tg?`<ellipse cx="0" cy="${h*.75-tg}" rx="${w*.6}" ry="${h*.55}" fill="${TONGUE}"/>`:''}<rect x="${-w}" y="${-h}" width="${2*w}" height="${tt}" fill="${TEETH}"/>${tb?`<rect x="${-w}" y="${h-tb}" width="${2*w}" height="${tb}" fill="${TEETH}"/>`:''}</g>`};
 sh.X=closed(3,4);sh.A=closed(1,5.5);sh.B=open(18,4,3,2);sh.C=open(19,8,3.5,0);sh.D=open(20,13,4,0,0);sh.E=open(13,10,2.5,0);sh.F=open(8,7,1.5,0);sh.G=open(18,5,5,0);sh.H=open(17,9,3,0,4);return sh}
function svgFor(w){const c=SKIN[w],M=w==='m';
 const hairBack=M?'':`<path d="M108,262 C98,168 150,124 205,126 C264,128 304,174 294,262 C298,300 296,330 284,344 Q266,358 252,340 L148,340 Q134,358 116,344 C104,330 104,300 108,262Z" fill="${c.hair}"/>`;
 const hairFront=M?`<path d="M124,236 C116,172 158,136 204,137 C252,138 286,170 277,236 C270,206 254,186 230,179 C206,173 178,176 158,186 C138,197 129,214 124,236Z" fill="${c.hair}"/><path d="M150,190 C175,176 215,172 248,186" stroke="${c.hair2}" stroke-width="2" fill="none" opacity=".6"/><path d="M123,238 C122,250 124,262 127,270 L131,268 C129,256 129,246 131,236Z M277,238 C278,250 276,262 273,270 L269,268 C271,256 271,246 269,236Z" fill="${c.hair2}"/>`
  :`<path d="M122,238 C122,180 164,148 206,150 C244,152 270,174 280,214 C258,190 230,182 204,188 C176,194 148,210 122,238Z" fill="${c.hair}"/><path d="M180,160 C200,170 230,176 262,184" stroke="${c.hair2}" stroke-width="2" fill="none" opacity=".5"/>`;
 const body=`<path d="M200,330 m-28,0 L172,384 Q200,398 228,384 L228,330Z" fill="${c.shade}"/>
  <path d="M30,400 C38,348 90,322 150,312 L200,342 L250,312 C310,322 362,348 370,400Z" fill="${c.suit}"/>
  ${M?`<path d="M164,316 L200,392 L236,316 L224,308 L200,342 L176,308Z" fill="${c.shirt}"/><path d="M193,346 L207,346 L212,400 L188,400Z" fill="${c.tie}"/><path d="M191,336 L209,336 L206,348 L194,348Z" fill="${c.tie}"/><path d="M150,312 L178,392 L164,316Z M250,312 L222,392 L236,316Z" fill="#17213A"/>`
  :`<path d="M168,316 Q200,372 232,316 L224,310 Q200,350 176,310Z" fill="${c.shirt}"/><path d="M150,312 L184,396 L170,318Z M250,312 L216,396 L230,318Z" fill="#1B2742"/><circle cx="200" cy="352" r="3" fill="#E9D9A8"/>`}`;
 const eye=(x,s)=>`<g class="eye" data-x="${x}" transform-origin="${x} 242"><ellipse cx="${x}" cy="242" rx="14" ry="8.5" fill="#fff"/><g class="iris"><circle cx="${x}" cy="242" r="6.5" fill="${c.iris}"/><circle cx="${x}" cy="242" r="3" fill="#161616"/><circle cx="${x+2}" cy="240" r="1.6" fill="#fff"/></g><path d="M${x-15},241 Q${x},${231} ${x+15},241" stroke="#5A3D30" stroke-width="2.4" fill="none"/><path class="lid" d="M${x-15},241 Q${x},${231} ${x+15},241 Q${x},${236} ${x-15},241Z" fill="${c.skin}" opacity="0"/></g>`;
 const glasses=M?'':`<g fill="none" stroke="#2A2A2E" stroke-width="3"><rect x="152" y="228" width="40" height="28" rx="10"/><rect x="208" y="228" width="40" height="28" rx="10"/><path d="M192,240 Q200,235 208,240"/><path d="M152,236 L128,232 M248,236 L272,232"/></g>`;
 const lines=M?`<path d="M181,292 Q176,306 183,318 M219,292 Q224,306 217,318" stroke="${c.shade}" stroke-width="2" fill="none" opacity=".8"/><path d="M160,206 Q200,198 240,206" stroke="${c.shade}" stroke-width="1.5" fill="none" opacity=".6"/>`:'';
 return `<svg viewBox="0 0 400 400" aria-label="AI examiner cartoon">
 <rect width="400" height="400" fill="url(#bg${w})"/><defs><linearGradient id="bg${w}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#EAF0F8"/><stop offset="1" stop-color="#D8E2EF"/></linearGradient></defs>
 <rect x="292" y="40" width="80" height="110" rx="6" fill="#F6F9FC" stroke="#C9D5E5" stroke-width="3"/><path d="M332,40 V150 M292,95 H372" stroke="#C9D5E5" stroke-width="3"/>
 <g class="all" transform-origin="200 400">
 ${body}
 <g class="head" transform-origin="200 330">
  ${hairBack}
  <ellipse cx="122" cy="256" rx="11" ry="19" fill="${c.skin}"/><ellipse cx="278" cy="256" rx="11" ry="19" fill="${c.skin}"/>
  ${M?'':'<circle cx="122" cy="276" r="3" fill="#E9D9A8"/><circle cx="278" cy="276" r="3" fill="#E9D9A8"/>'}
  <path d="M200,152 C250,152 276,192 276,246 C276,300 250,344 200,350 C150,344 124,300 124,246 C124,192 150,152 200,152Z" fill="${c.skin}"/>
  ${lines}
  <g class="brows"><path d="M154,${M?219:221} Q172,${M?211:214} 190,217" stroke="${c.brow}" stroke-width="${M?5.5:4}" fill="none" stroke-linecap="round"/><path d="M210,217 Q228,${M?211:214} 246,${M?219:221}" stroke="${c.brow}" stroke-width="${M?5.5:4}" fill="none" stroke-linecap="round"/></g>
  ${eye(172)}${eye(228)}
  <path d="M200,250 Q197,270 191,281 Q200,288 209,281" stroke="${c.shade}" stroke-width="2.6" fill="none" stroke-linecap="round"/>
  <ellipse cx="166" cy="292" rx="13" ry="7" fill="#E99A8A" opacity=".18"/><ellipse cx="234" cy="292" rx="13" ry="7" fill="#E99A8A" opacity=".18"/>
  <g class="mouth" transform="translate(200 313)"></g>
  ${glasses}
  ${hairFront}
 </g></g></svg>`}

const IOS=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const C={on:false,fake:false,ctx:null,an:null,buf:null,until:0,raf:0,svg:null,
 start(vc,who){this.stop();const w=who==='f'?'f':'m';const box=document.createElement('div');box.className='cart';box.innerHTML=svgFor(w);vc.insertBefore(box,vc.firstChild);
  const svg=box.querySelector('svg');this.svg=svg;this.on=true;
  /* No AudioContext on iPhone/iPad (sweep 1 Jan): it can hold an audio session open while answers are captured. */
  if(!IOS)try{this.ctx=this.ctx||new (window.AudioContext||window.webkitAudioContext)();this.ctx.resume()}catch(e){this.ctx=null}
  const head=svg.querySelector('.head'),mouth=svg.querySelector('.mouth'),eyes=[...svg.querySelectorAll('.eye')],irises=[...svg.querySelectorAll('.iris')],brows=svg.querySelector('.brows'),all=svg.querySelector('.all');
  const SH=mouthShapes(SKIN[w].lip);let cur='';const setM=k=>{if(k===cur)return;cur=k;mouth.innerHTML=SH[k]};setM('X');
  let energy=0,nextBlink=performance.now()+1500,blinkT=0,browT=0,gaze=0,gazeT=0,nod=0,nextNod=performance.now()+3000,lastPeak=0,flip=0;
  const frame=now=>{if(!svg.isConnected){this.on=false;return}
   let e=0,talking=false;if(this.an){this.an.getFloatTimeDomainData(this.buf);let s=0;for(const v of this.buf)s+=v*v;e=Math.min(1,Math.max(0,(Math.sqrt(s/this.buf.length)-.01)*7));talking=true}
   else if(now<this.until||this.fake){e=.35+Math.random()*.35;talking=true}
   energy+=(e-energy)*(e>energy?.5:.2);
   if(talking){if(now>flip){flip=now+70;setM(energy<.06?'X':energy<.22?'B':energy<.45?(Math.random()<.15?'E':'C'):'D')}}else setM(energy<.06?'X':'B');
   if(now>nextBlink){blinkT=now;nextBlink=now+2200+Math.random()*3500}
   const bp=(now-blinkT)/140,bs=bp<1?1-Math.sin(bp*Math.PI)*.92:1;eyes.forEach(g=>g.setAttribute('transform',`translate(0 ${242*(1-bs)}) scale(1 ${bs})`));
   if(now>gazeT){gaze=talking&&Math.random()<.35?(Math.random()<.5?-2.5:2.5):0;gazeT=now+(gaze?700:1800+Math.random()*2000)}
   irises.forEach(g=>g.setAttribute('transform',`translate(${gaze} ${gaze?-.5:0})`));
   if(talking&&energy>.55&&now-lastPeak>900&&Math.random()<.08){browT=now;lastPeak=now}
   const br=Math.max(0,1-(now-browT)/380);brows.setAttribute('transform',`translate(0 ${-3*Math.sin(Math.min(1,br)*Math.PI)})`);
   if(!talking&&now>nextNod){nod=now;nextNod=now+3500+Math.random()*3000}
   const ln=Math.max(0,1-(now-nod)/700),listen=talking?0:Math.sin(ln*Math.PI)*2.2;
   const sway=Math.sin(now/1900)*1.1+Math.sin(now/730)*.35,talkNod=talking?Math.sin(now/170)*energy*1.6:0;
   head.setAttribute('transform',`rotate(${(sway+talkNod*.5).toFixed(2)} 200 330) translate(0 ${(listen+talkNod-energy*1.5).toFixed(2)})`);
   all.setAttribute('transform',`translate(0 ${(Math.sin(now/1600)*1.2).toFixed(2)})`);
   this.raf=requestAnimationFrame(frame)};
  this.raf=requestAnimationFrame(frame)},
 attach(a){/* iPhone/iPad: Web Audio is muted by the silent switch and can stay suspended, so the examiner's voice is never routed through it there; the mouth moves on a simple pulse instead. */if(!this.on||!this.ctx||IOS||this.ctx.state!=='running'){if(this.on){a.addEventListener('playing',()=>{this.fake=true});const off=()=>{this.fake=false};a.addEventListener('ended',off);a.addEventListener('pause',off)}return false}try{const src=this.ctx.createMediaElementSource(a),an=this.ctx.createAnalyser();an.fftSize=512;src.connect(an);an.connect(this.ctx.destination);
  a.addEventListener('play',()=>{this.an=an;this.buf=new Float32Array(an.fftSize)});const off=()=>{if(this.an===an)this.an=null};a.addEventListener('ended',off);a.addEventListener('pause',off);return true}catch(e){return false}},
 pulse(){this.until=performance.now()+140},quiet(){this.an=null;this.until=0},
 stop(){cancelAnimationFrame(this.raf);this.on=false;this.an=null;this.svg=null}};
window.CARTOON=C;window.CARTOON_SVG=svgFor;
})();
