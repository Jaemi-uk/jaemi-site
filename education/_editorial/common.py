"""Shared presentation/content additions applied by every source builder."""
from pathlib import Path
import html,json,re
from datetime import date
HERE=Path(__file__).resolve().parent;LINKS=json.loads((HERE/'common-links.json').read_text())
PAY={'cscs-card-hse-test','nmc-test-overseas-nurses','cloud-ai-certificates','choose-the-right-english-test','english-for-settlement','check-if-a-job-requires-a-licence','forklift-certificate-new-employer'}
def clean_public_presentation(page,modified_date,zh,show_date=False):
 # Kenny: links keep new-tab behaviour without visible announcements.
 for phrase in (' (opens a new tab)',' (opens in a new tab)','(opens a new tab)','(opens in a new tab)','（另開分頁）','(另開分頁)','另開分頁'):
  page=page.replace(phrase,'')
 page=re.sub(r'<span class="new">\s*</span>','',page)
 # Keep detailed change logs in private handoffs, never in the reader's article.
 page=re.sub(r'<section\b[^>]*class="editorial-history"[^>]*>.*?</section>','',page,flags=re.S)
 page=re.sub(r'<section class="panel"><h2>(?:Update history|更新紀錄)</h2>.*?</section>','',page,flags=re.S)
 page=re.sub(r'<li><a href="#updates">.*?</a></li>','',page,flags=re.S)
 if show_date:
  def badge(m):
   attrs=re.sub(r'\sdata-last-updated="[^"]*"','',m.group(1))
   d=date.fromisoformat(modified_date)
   label=('更新日期：'+str(d.year)+'年'+str(d.month)+'月'+str(d.day)+'日')if zh else('Updated '+str(d.day)+' '+d.strftime('%B %Y'))
   return '<span'+attrs+' data-last-updated="'+modified_date+'">'+label+'</span>'
  page=re.sub(r'<span([^>]*class="ok"[^>]*)>.*?</span>',badge,page,count=1,flags=re.S)
 page=re.sub(r'(Updated: [0-9-]+) · Added practical task choices\.',r'\1',page)
 page=re.sub(r'(更新：[0-9-]+) · 新增按實際任務揀指南。',r'\1',page)
 return page

def enrich(page,path,summary=None,modified_date='2026-12-19'):
 zh='/zh/'in path;guide=path in LINKS;modified=False
 page=re.sub(r'/member/account\.js\?v=[a-zA-Z0-9_-]+','/member/account.js?v=20261219-return',page)
 for correction in json.loads((HERE/'content-overrides.json').read_text()):page=page.replace(correction['old'],correction['new'])
 if path in ('education/index.html','education/zh/index.html'):
  page=page.replace('免費加入 Jaemi，<br>解鎖課程','英國生活實際指南，<br>一步一步學識做。').replace('Join Jaemi free.<br>Unlock courses.','Practical UK help.<br>Learn one step at a time.')
  page=page.replace('一個免費帳戶就可以解鎖課程，仲會記住你嘅進度。只要名字、email 同密碼。','知識庫指南唔使登入就睇得。先按你要做嘅事揀指南；想上故事課程，再免費加入 Jaemi，解鎖其餘課堂同保存進度。').replace('One free account unlocks courses and remembers your progress. Just a name, email and password.','Read the practical guides without signing in. Choose the task you need below; a free Jaemi account unlocks the remaining story lessons and saves course progress.')
  tasks=[('Access your eVisa','開通同查看 eVisa','settling-in-the-uk/evisa'),('Check school admissions by nation and intake','按地區同入學年查收生途徑','school-and-family/grammar-school-finder'),('Register with a GP in England','喺英格蘭登記 GP','settling-in-the-uk/register-with-a-gp-in-england'),('Check a work credential before paying','付款前核對工作資格','work-cards/check-if-a-job-requires-a-licence'),('Choose the right English test','按用途揀啱英文試','english-tests/choose-the-right-english-test')]
  chooser='<section class="task-chooser" id="practicalTasks">'
  for language in ('en','zh'):
   chooser+='<div data-l="'+language+'"><h2>'+('你而家想做邊件事？'if language=='zh'else'What do you need to do today?')+'</h2><p>'+('先揀適用嘅地區同路線。指南有官方操作入口、準備資料同完成檢查；唔需要先登記。'if language=='zh'else'Choose the right nation and route first. Guides link to official actions and explain preparation and completion checks; no membership is needed to read them.')+'</p><ul>'
   for en,tc,target in tasks:chooser+='<li><a href="/education/'+('zh/'if language=='zh'else'')+'topics/'+target+'/" target="_blank" rel="noopener noreferrer">'+(tc+'（另開分頁）'if language=='zh'else en+' (opens a new tab)')+'</a></li>'
   chooser+='</ul><p>'+('更新：'+modified_date+' · 新增按實際任務揀指南。'if language=='zh'else'Updated: '+modified_date+' · Added practical task choices.')+'</p></div>'
  chooser+='</section>'
  start=page.index('<main>');end=page.index('</section>',start)+len('</section>');page=page[:end]+chooser+page[end:]
  page=page.replace('<a class="ghost" href="#course">','<a class="ghost" href="#practicalTasks"><span data-l="zh">搵實用指南</span><span data-l="en">Find practical guides</span></a><a class="ghost" href="#course">',1)
  title='Jaemi Education｜英國生活實用指南與免費故事課程'if zh else'Practical UK guides and free story courses | Jaemi Education'
  page=re.sub(r'<title>.*?</title>','<title>'+title+'</title>',page,count=1,flags=re.S)
  old=re.search(r'<meta name="description" content="(.*?)"',page).group(1)
  description='Jaemi Education 免費英國生活知識庫：逐步處理 eVisa、分地區入學、英格蘭 GP、工作資格同英文試，附官方操作入口，另有 Life in the UK 故事課程。'if zh else'Free practical UK guides for eVisas, school admissions, GP registration, work credentials and English tests, plus Life in the UK story courses.'
  page=page.replace(old,description)
  page=re.sub(r'(<meta property="og:title" content=")[^"]*(")',lambda m:m.group(1)+html.escape(title,quote=True)+m.group(2),page,count=1)
  def home_schema(m):
   obj=json.loads(m.group(1));graph=obj.get('@graph',[])
   url='https://jaemispace.com/education/'+('zh/'if zh else'')
   graph.append({'@type':'WebPage','@id':url+'#webpage','url':url,'name':title,'description':description,'inLanguage':'zh-HK'if zh else'en-GB','dateModified':modified_date})
   return '<script type="application/ld+json">'+json.dumps(obj,ensure_ascii=False)+'</script>'
  page=re.sub(r'<script type="application/ld\+json">(.*?)</script>',home_schema,page,count=1,flags=re.S)
  page=page.replace('</style>','\n.task-chooser{max-width:1040px;margin:28px auto;padding:24px 20px;border:1px solid #cbd8df;border-radius:18px}.task-chooser ul{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:12px;padding:0;list-style:none}.task-chooser li a{display:flex;align-items:center;min-height:60px;padding:14px;border:1px solid #cbd8df;border-radius:12px;overflow-wrap:anywhere}.task-chooser a:focus-visible{outline:3px solid #058547;outline-offset:3px}\n</style>',1)
  modified=True
 if path.endswith('life-in-the-uk/index.html'):
  old='$("#lang").onclick=()=>{stopA();'
  warning='$("#lang").onclick=()=>{const answered=document.querySelector("#sc2");const count=answered&&answered.textContent.match(/\\d+/);if(count&&Number(count[0])>0&&!confirm(EN?"Switching language will reset your current quiz answers. Continue?":"轉語言會重設今次未完成小測嘅答案，繼續嗎？"))return;stopA();'
  assert old in page,path
  page=page.replace(old,warning,1);modified=True
 if guide:
  x=LINKS[path]
  # Full replacement guides already contain their own contextual teaching links.
  if 'data-editorial-refresh="20261219-v2"'not in page:
   section='<section class="related-step"><h2>'+('相關實際下一步'if zh else'A related practical next step')+'</h2><p>'+html.escape(x['intro'])+' <a href="'+html.escape(x['target'],quote=True)+'" target="_blank" rel="noopener noreferrer">'+html.escape(x['title'])+('（另開分頁）'if zh else' (opens a new tab)')+'</a>。</p></section>'
   if not zh:section=section.replace('</a>。','</a>.')
   marker='<h2 id="checklist">';assert marker in page,path
   page=page.replace(marker,section+marker,1);modified=True
  if path.split('/')[-2]in PAY:
   s='<section class="payment-card"><h2>'+('付款前先記錄證據'if zh else'Record the evidence before paying')+'</h2><p>'+('用 '+ '<a href="/education/downloads/before-you-pay-card.csv" target="_blank" rel="noopener noreferrer">付款前工作卡（另開分頁）</a>'+'，喺自己裝置記低用途、決定機構、準確資格／版本、地區、日期、必需定優先、豁免、認可中心、ID、全部費用同退款。未確認就寫「未準備好付款」，問返該機構；唔好填身份文件或者真實個人資料。'if zh else'Use the <a href="/education/downloads/before-you-pay-card.csv" target="_blank" rel="noopener noreferrer">before-you-pay worksheet (opens a new tab)</a> on your own device. Record the purpose, decision-maker, exact credential/version, nation, date, required versus preferred status, exemptions, centre, ID, all-in cost and refund rules. Mark unknowns “not ready to pay” and ask the responsible organisation. Do not enter identity documents or real personal data.')+'</p></section>'
   page=page.replace('<h2 id="checklist">',s+'<h2 id="checklist">',1);modified=True
  page=page.replace('Real-life example','Worked example').replace('真實例子','示範例子')
  def schema(m):
   o=json.loads(m.group(1))
   for item in o.get('@graph',[o]):
    if item.get('@type')=='Article':item['dateModified']=modified_date
   return '<script type="application/ld+json">'+json.dumps(o,ensure_ascii=False)+'</script>'
  page=re.sub(r'<script type="application/ld\+json">(.*?)</script>',schema,page,flags=re.S)
 if not re.search(r'<a[^>]+href="https://jaemispace.com/"',page):
  link='<p class="reader-return"><a href="https://jaemispace.com/">'+('Jaemi Space 主頁'if zh else'Jaemi Space home')+'</a></p>'
  page=page.replace('</footer>',link+'</footer>',1)if'</footer>'in page else page.replace('</body>',link+'</body>',1)
 page=page.replace('</style>','\n/* Shared editorial navigation and task references. */\n.reader-return{text-align:center;padding:12px}.reader-return a{display:inline-flex;align-items:center;min-height:44px;color:inherit}.related-step,.payment-card,.editorial-history{margin:24px 0;padding:18px;border:1px solid #cbd8df;border-radius:14px}.related-step a,.payment-card a{overflow-wrap:anywhere}.editorial-history p{font-size:14px}\n</style>',1)
 page=clean_public_presentation(page,modified_date,zh,show_date=guide)
 return page,modified
