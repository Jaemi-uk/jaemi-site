"""Hub search: ranked matches (title first), whole-word matching for short Latin words, spacing and everyday-word aliases.

Every guide stays in the page; the script only orders and shows cards. The first 12 matches show, with a button for more.
"""
import json,re
# Everyday words people type that the guide's own title does not use. Key: a word in the record's slug text.
ALIASES={
 'fix-phone-storage-full':'phone storage full out of space \u96fb\u8a71\u5132\u5b58\u6eff \u624b\u6a5f\u5bb9\u91cf \u5514\u5920\u4f4d \u8a18\u61b6\u9ad4',
 'return-faulty-online-shopping-uk':'return unwanted item changed my mind refund send back \u9000\u8ca8 \u9000\u6b3e \u5514\u937e\u610f \u5514\u5571 \u63db\u8ca8',
 'late-secondary-school-application-year-seven':'missed deadline late application secondary school place \u9072\u5831 \u9072\u4ea4 \u904e\u54af\u671f \u4e2d\u5b78\u5b78\u4f4d \u6d3e\u4f4d \u9072\u4ea4\u5347\u4e2d\u7533\u8acb \u932f\u904e\u5347\u4e2d\u7533\u8acb \u5347\u4e2d\u9072\u5497\u7533\u8acb',
 'exam-invigilator-first-job-uk':'exam supervisor invigilation part time school job \u76e3\u8003 \u76e3\u8003\u54e1 \u5b78\u6821\u517c\u8077',
 'switch-home-broadband-one-touch-switch-uk':'change internet provider wifi wi-fi switch broadband cheaper \u8f49\u53f0 \u8f49\u5bec\u983b \u4e0a\u7db2 \u5bec\u983b\u5e73\u5572',
 'ucas-2027-january-deadline':'university application deadline apply to uni \u5927\u5b78\u7533\u8acb \u5831\u5927\u5b78 \u622a\u6b62',
 'register-with-a-gp-in-england':'gp doctor surgery family doctor \u5bb6\u5ead\u91ab\u751f \u7747\u91ab\u751f \u767b\u8a18',
}
NEW=r"""function norm(v){return v.toLowerCase().replace(/[\u2018\u2019]/g,"'").replace(/eleven plus|11 plus/g,"11+").replace(/(\d)\s+\+/g,"$1+").replace(/\s+/g," ").trim()}
var CJK=/[\u3400-\u9fff]/,STOP={a:1,an:1,the:1,to:1,for:1,of:1,"in":1,on:1,my:1,i:1,how:1,"do":1,is:1,and:1,or:1},N=I.map(function(x){return{t:norm(x.t),q:norm(x.q)}});
function has(s,w){if(CJK.test(w))return s.indexOf(w)>-1;var e=w.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"),k=w.replace(/[^a-z0-9]/g,"").length;return new RegExp("(^|[^a-z0-9])"+e+(k<4?"(s?)(?![a-z0-9])":"")).test(s)}
var SYN=[["\u96fb\u8a71","\u624b\u6a5f"],["\u5beb\u4f5c","\u4f5c\u6587","writing"],["\u53e3\u8a66","\u8aaa\u8a71","speaking"],["\u8046\u807d","\u807d\u529b","listening"],["\u95b1\u8b80","reading"],["\u898b\u5de5","\u9762\u8a66","interview"],["\u79df\u5c4b","\u79df\u623f","\u79df\u4f4f"],["\u99d5\u7167","\u8eca\u724c","\u99d5\u99db\u57f7\u7167"],["cv","resume","\u5c65\u6b77"],["mobile","phone"],["uni","university"]];
function hit(s,w){if(has(s,w))return 1;for(var i=0;i<SYN.length;i++)if(SYN[i].indexOf(w)>-1&&SYN[i].some(function(x){return has(s,x)}))return 1;if(CJK.test(w)&&w.length>2){for(var n=0,j=0;j<w.length-1;j++){var b=w.substr(j,2);if(has(s,b)||SYN.some(function(g){return g.indexOf(b)>-1&&g.some(function(x){return has(s,x)})}))n++}if(n*2>=w.length-1)return .15*n/(w.length-1)}return 0}
function rank(v){var w=v.replace(/([a-z0-9+])([\u3400-\u9fff])/g,"$1 $2").replace(/([\u3400-\u9fff])([a-z0-9])/g,"$1 $2").split(" ").filter(function(x){return x&&!STOP[x]});if(!w.length)w=[v];var r=[];N.forEach(function(x,i){var s=0,m=0;w.forEach(function(y){var a=hit(x.t,y),b=a<1?hit(x.q,y):0;if(a||b){s+=Math.max(a*10,b*2);m++}});if(!m)return;if(w.length>1&&has(x.t,v))s+=15;else if(w.length>1&&has(x.q,v))s+=5;r.push({i:i,s:s,m:m})});var best=r.reduce(function(a,x){return Math.max(a,x.m)},0);if(best<w.length&&best*2<w.length)return[];return r.filter(function(x){return x.m===best}).sort(function(a,b){return b.s-a.s||a.i-b.i})}
if(!q)return;var box=cs.length?cs[0].parentNode:null,shown=12,hits=[],more=document.createElement("button");more.type="button";more.id="srmore";more.textContent="__MORE__";more.className="hide";box&&box.parentNode.insertBefore(more,box.nextSibling);
function draw(){hits.forEach(function(x,n){cs[x.i].classList.toggle("hide",n>=shown)});more.classList.toggle("hide",hits.length<=shown)}
more.addEventListener("click",function(){var n=shown;shown+=12;draw();hits[n]&&cs[hits[n].i].focus()});
q.addEventListener("input",function(){var v=norm(q.value);sr.classList.toggle("hide",!v);mn.classList.toggle("hide",!!v);hits=v?rank(v):[];shown=12;cs.forEach(function(c){c.classList.add("hide")});hits.forEach(function(x){box.appendChild(cs[x.i])});draw();m.textContent=v?(hits.length?(hits.length>12?"__BEST__":"__FOUND__".replace("{n}",hits.length)):"__NONE__"):"";clearTimeout(window.__st);if(v.length>1)window.__st=setTimeout(function(){window.jtrack&&jtrack("search",{search_term:v,results:hits.length})},900)})})();"""
TEXT={'en':{'MORE':'Show more results','BEST':'Best matches first.','FOUND':'{n} found','NONE':'Nothing found. Try a shorter word, or browse by topic.'},
      'zh':{'MORE':'\u7747\u591a\u5572\u7d50\u679c','BEST':'\u6700\u5571\u5605\u6392\u5148\u3002','FOUND':'\u6435\u5230 {n} \u500b\u7d50\u679c','NONE':'\u6435\u5514\u5230\u3002\u8a66\u5413\u77ed\u5572\u5605\u5b57\uff0c\u6216\u8005\u8ddf\u4e3b\u984c\u6435\u3002'}}
def upgrade_search(page,lang):
 m=re.search(r'\bI=(\[.*?\])(?=,cs=)',page,re.S);index=json.loads(m[1]);cards=re.findall(r'<a class="ac[^"]*" href="([^"]+)"',page[page.index('id="sra"'):])[:len(index)]
 assert len(cards)==len(index),'Search cards and records must line up'
 for href,row in zip(cards,index):
  extra=ALIASES.get(href.rstrip('/').split('/')[-1])
  if extra and extra not in row['q']:row['q']+=' '+extra
 page=page[:m.start(1)]+json.dumps(index,ensure_ascii=False).replace('</','<\\/')+page[m.end(1):]
 old=re.search(r'if\(!q\)return;q\.addEventListener\("input",function\(\)\{var v=q\.value\.trim\(\)\.toLowerCase\(\),n=0;.*?\}\)\}\)\(\);',page,re.S);assert old,'Expected hub search script missing'
 js=NEW
 for k,v in TEXT[lang].items():js=js.replace('__'+k+'__',v)
 page=page[:old.start()]+js+page[old.end():]
 css='\n#srmore{margin:20px auto 0;min-height:44px;padding:10px 22px;border-radius:999px;border:1px solid currentColor;background:none;color:inherit;font:inherit;font-weight:700;cursor:pointer}#srmore:not(.hide){display:block}\n'
 return page.replace('</style>',css+'</style>',1)
