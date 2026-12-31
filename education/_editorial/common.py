"""Shared presentation/content additions applied by every source builder."""
from pathlib import Path
import html,json,re
from datetime import date
from ai_refresh import refresh_ai,related_labels
from education_navigation import education_navigation
from expansion_counts import update_counts
from prompt_copy import install_prompt_copy
from article_identity import article_identity
from hub_ux import career_navigation
HERE=Path(__file__).resolve().parent;LINKS=json.loads((HERE/'common-links.json').read_text())
_COURSES=HERE.parents[1]/'_home/courses.json'
LIVE_COURSES={c['id']:dict(c,url=c.get('public_url',c['url']))for c in (json.loads(_COURSES.read_text(encoding='utf-8'))['courses']if _COURSES.exists()else[])if c['live']}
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
 page=refresh_ai(page,path,modified_date)
 if 'data-ai-refresh='in page:modified=True
 page=education_navigation(page,path,modified_date)
 if path in {'education/topics/index.html','education/zh/topics/index.html'}:modified=True
 account_version='20261220-current-return'if'/topics/'in path else'20261219-return'
 page=re.sub(r'/member/account\.js\?v=[a-zA-Z0-9_-]+','/member/account.js?v='+account_version,page)
 for correction in json.loads((HERE/'content-overrides.json').read_text()):page=page.replace(correction['old'],correction['new'])
 # Driving guides promote driving practice, not the Life in the UK course (Jamie 23 Dec). The driving course is not public yet.
 dm=re.match(r'education/(zh/)?topics/driving/([^/]+)/index\.html$',path)
 if dm:
  to='theory-test'if dm[2]=='hazard-perception'else'hazard-perception'
  base='/education/'+('zh/'if zh else'')+'topics/driving/'+to+'/'
  label={('theory-test',False):('Free guide','The UK driving theory test, explained →'),('hazard-perception',False):('Free practice','Hazard perception: understand and practise →'),('theory-test',True):('免費指南','英國駕駛理論試全攻略 →'),('hazard-perception',True):('免費練習','危險感知：睇明發展，再練判斷 →')}[(to,zh)]
  page=re.sub(r'<a class="crs" href="/education/(?:zh/)?life-in-the-uk/">.*?</a>','<a class="crs" href="'+base+'"><span aria-hidden="true">🚗</span><b>'+label[0]+'</b>'+label[1]+'</a>',page,count=1,flags=re.S)
 # The two B1 test guides point to the B1 course once it is public (_home/courses.json).
 em=re.match(r'education/(zh/)?topics/english-tests/(english-for-settlement|choose-the-right-english-test)/index\.html$',path)
 if em and 'b1'in LIVE_COURSES:
  c=LIVE_COURSES['b1'];label=('免費試課程','英國 B1 英語口試 →')if zh else('Try the course free','UK B1 English speaking test →')
  page,n=re.subn(r'<a class="crs" href="/education/(?:zh/)?life-in-the-uk/">.*?</a>','<a class="crs" href="'+c['url']['zh'if zh else'en']+'"><span aria-hidden="true">🗣️</span><b>'+label[0]+'</b>'+label[1]+'</a>',page,count=1,flags=re.S)
  if n!=1 and c['url']['zh'if zh else'en']not in page:raise ValueError('Course card not found: '+path)
 if path in ('education/index.html','education/zh/index.html'):
  # Platform first; course-specific facts stay with their named course.
  page=re.sub(r'<h1>.*?</h1>','<h1><span data-l="zh">學識新技能，<br>搵到你嘅下一步。</span><span data-l="en">Learn new skills.<br>Find your next step.</span></h1>',page,count=1,flags=re.S)
  page=page.replace('<span class="kick"><span data-l="zh">免費 Jaemi 會員</span><span data-l="en">Free Jaemi membership</span></span>','<span class="kick"><span data-l="zh">知識 · 技能 · 新方向</span><span data-l="en">Knowledge · Skills · Your next step</span></span>',1)
  page=page.replace('一個免費帳戶就可以解鎖課程，仲會記住你嘅進度。只要名字、email 同密碼。','由 AI、工作技能到升學同生活指南，幫你將學到嘅嘢用得出。先睇知識庫，或者揀一個免費課程開始。').replace('One free account unlocks courses and remembers your progress. Just a name, email and password.','Practical guides and free courses for learning new skills, exploring education and handling everyday tasks. Browse the knowledge hub or start a course.')
  start=page.index('<div class="slide on"');end=page.index('<div class="slide"',start)
  first=page[start:end]
  first,n=re.subn(r'<a data-acct="guest" class="cta".*?(?=\n </div><div class="art">)','<a class="cta" href="#course"><span data-l="zh">睇有咩課程</span><span data-l="en">Explore courses</span><span aria-hidden="true">→</span></a><a class="ghost" href="#guides"><span data-l="zh">睇知識庫</span><span data-l="en">Browse the knowledge hub</span></a>',first,count=1,flags=re.S);assert n==1
  first=first.replace('Jaemi Member','Jaemi Education').replace('🔓 Courses unlocked','<span data-l="zh">知識庫 · 免費課程</span><span data-l="en">Guides · Free courses</span>')
  page=page[:start]+first+page[end:]
  page,n=re.subn(r'<section class="strip" aria-label="Course facts">.*?</section>','',page,count=1,flags=re.S);assert n==1
  mission=re.search(r'<section class="mission".*?</section>',page,re.S).group(0);page=page.replace(mission,'',1)
  next_start=page.index('<div class="next">');next_end=page.index('<h2 id="guides">',next_start);vote=page[next_start:next_end].replace('<div class="next">','<div class="next" id="next-course">',1);page=page[:next_start]+page[next_end:]
  marker='<h2><span data-l="zh">點樣學</span><span data-l="en">How it works</span></h2>'
  assert marker in page;page=page.replace(marker,mission+'\n\n'+marker,1)
  page=page.replace('<section class="member"',vote+'<section class="member"',1)
  page=page.replace('href="#course"><span data-l="zh">下一個課程投票</span>','href="#next-course"><span data-l="zh">下一個課程投票</span>')
  page=page.replace('href="#course"><span data-l="en">Vote for the next course</span>','href="#next-course"><span data-l="en">Vote for the next course</span>')
  course_vote='<a class="gall" href="#next-course"><span data-l="zh">投票揀下一個課程 →</span><span data-l="en">Vote for the next course →</span></a>\n\n'
  page=page.replace('<h2 id="guides">',course_vote+'<h2 id="guides">',1)
  page=page.replace('Henry the Eighth 嘅六個老婆，考試成日問。記住一句口訣就得。','用 Henry the Eighth 嘅六個老婆做例子，試下點樣用口訣幫手溫習。')
  page=page.replace('Henry VIII’s six wives come up again and again. One rhyme is all you need.','Try a memory hook with the example of Henry VIII’s six wives.')

  page=page.replace("Henry VIII's six wives come up again and again. One rhyme covers them all.","Try a memory hook with the example of Henry VIII’s six wives.")
  copies={
   '由最多人要考嘅試開始，做到最好先做下一個。':'揀一個啱你目標嘅課程，按自己節奏開始。每個課程會列明內容、堂數同適用對象。',
   'We start with the test most people need and make it the best it can be.':'Choose a course for your goal and learn at your own pace. Each course lists its content, length and who it is for.',
   '英國永居同入籍要考。10 堂故事課跟足官方手冊，每堂有小測同溫習。':'準備 Life in the UK 考試用嘅 10 堂故事課，每堂有小測同溫習。先試頭兩堂，免費登記後可以上埋其餘課堂。',
   'Needed for settlement and citizenship. Ten story lessons that follow the official handbook, each with a quiz and review.':'Ten story lessons to help you prepare for the Life in the UK test, with quizzes and review. Try the first two lessons, then register free for the rest.',
   '每日約 35 分鐘':'建議每日約 35 分鐘','About 35 min a day':'Suggested pace: about 35 min a day',
   '知識庫：考試、牌照同生活':'知識庫','Knowledge hub: tests, licences and life':'Knowledge hub',
   '英國考試、牌照、工作、科技同生活，用簡單清楚嘅指南講晒。全部免費，唔使登記。':'AI、工作技能、升學同生活，逐步講解。涉及收生、考試或資格要求嘅指南，請按適用地區同路線閱讀。全部免費，唔使登記。',
   'Short, clear guides to UK tests, licences, work, tech and everyday life. Free for everyone, no sign-up.':'Step-by-step guides to AI, work skills, education and everyday tasks. Check the stated country and route for admissions, tests and qualifications. Free to read, no sign-up.',
   '將複雜嘅嘢，<br>變得好玩、好易記':'將複雜嘅嘢，<br>講得清楚，用得着。','Make hard things<br>fun and easy to remember':'Make knowledge clear<br>and useful.',
   '考試唔應該靠死背。Jamcat 將一大本手冊講成一個個故仔，配上口訣，你記住故仔，答案自然跟住嚟。':'將資料拆成清楚步驟，配埋例子、工具同可信來源，幫你由睇得明去到做得到。學習可以為升學、工作，亦可以純粹想識多啲。',
   "Exams shouldn't be about cramming. Jamcat turns a thick handbook into short stories with memory hooks. Remember the story and the answers follow.":'We turn information into clear steps, examples and useful tools, backed by reliable sources. Learn for education, work or the pleasure of understanding more.',
   '好複雜':'搵資料','Complicated':'Find information','一大本手冊':'先查可信來源','A thick handbook':'Check reliable sources','講成故仔':'逐步學','Told as a story':'Learn step by step','好玩、有畫面':'例子、工具、練習','Fun and vivid':'Examples, tools and practice','一世記得':'用得出','Remembered':'Put it into practice','考試識答':'知道下一步點行','Ready for the test':'Know your next step',
   '每個課程都係一連串短嘅故事課：聽故事、記口訣、做小測，再喺第 1、3、7 日溫習。手機、平板、電腦都用得。':'各課程安排會喺課程頁列明。現有 Life in the UK 課程用故事、口訣、小測同分日溫習，手機、平板同電腦都用得。',
   'Each course is a set of short story lessons: listen to the story, learn the memory hooks, take a quiz, then review on day 1, 3 and 7. Works on phone, tablet and computer.':'Each course explains its format on its own page. The current Life in the UK course uses stories, memory hooks, quizzes and spaced review, on phone, tablet or computer.'}
  for old,new in copies.items():page=page.replace(old,new)
  page=page.replace(marker,'<h2><span data-l="zh">Life in the UK 課程點樣學</span><span data-l="en">How the Life in the UK course works</span></h2>',1)
  title='Jaemi Education｜實用知識、升學指南與免費課程'if zh else'Practical guides and free courses | Jaemi Education'
  description='Jaemi Education 實用知識庫與免費課程：學 AI、提升工作技能、了解升學同生活資訊。指南註明適用地區，現有 Life in the UK 課程可免費開始。'if zh else'Practical guides and free courses for AI, work skills, education and everyday life. Check each guide’s country and route, or start the free Life in the UK course.'
  page=re.sub(r'<title>.*?</title>','<title>'+title+'</title>',page,count=1,flags=re.S)
  for key in ['description','og:title','og:description','twitter:title','twitter:description']:
   kind='name'if key=='description'or key.startswith('twitter:')else'property';value=title if key.endswith('title')else description
   page=re.sub(r'(<meta '+kind+'="'+re.escape(key)+'" content=")[^"]*(")',lambda m:m.group(1)+html.escape(value,quote=True)+m.group(2),page)
  def home_schema(m):
   obj=json.loads(m.group(1));graph=obj.get('@graph',[])
   for item in graph:
    if item.get('@type')=='FAQPage':
     for q in item['mainEntity']:
      text=q['acceptedAnswer']['text']
      for old,new in copies.items():text=text.replace(old,new)
      q['acceptedAnswer']['text']=text
    if item.get('@type')=='Course':
     item['description']='Life in the UK 考試故事課程，配有小測同溫習；可免費開始，登記後免費解鎖其餘課堂。'if zh else'A story-based Life in the UK test course with quizzes and review. Start free, then register free to unlock the remaining lessons.'
     item.get('hasCourseInstance',{}).pop('courseWorkload',None)
   url='https://jaemispace.com/education/'+('zh/'if zh else'')
   graph.append({'@type':'WebPage','@id':url+'#webpage','url':url,'name':title,'description':description,'inLanguage':'zh-HK'if zh else'en-GB','dateModified':modified_date})
   return '<script type="application/ld+json">'+json.dumps(obj,ensure_ascii=False)+'</script>'
  page=re.sub(r'<script type="application/ld\+json">(.*?)</script>',home_schema,page,count=1,flags=re.S)
  modified=True
 if path.endswith('life-in-the-uk/index.html'):
  old='$("#lang").onclick=()=>{stopA();'
  # An in-page sheet, not window.confirm: some browsers and in-app webviews suppress native dialogs,
  # which left the language menu showing the new language while the page stayed put.
  warning=('function langAsk(){const m=document.createElement("div");m.className="modal lgask";m.setAttribute("role","dialog");m.setAttribute("aria-modal","true");'
   'm.innerHTML=`<div class="card"><p style="margin:0 0 8px"><b>${EN?"Switch to Chinese (Hong Kong)?":"轉做 English？ Switch to English?"}</b></p>'
   '<p style="margin:0 0 14px">${EN?"Your unfinished quiz answers on this page will be cleared. You will stay on the same lesson.":"今次未完成小測嘅答案會清除，你會留喺同一堂。"}</p>'
   '<div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn" id="lgy">${EN?"Switch language":"轉語言 · Switch"}</button><button class="btn s" id="lgn">${EN?"Stay here":"留喺度 · Stay"}</button></div></div>`;'
   'document.body.appendChild(m);const keep=()=>{const b=$("#lang");b.textContent=b.textContent};'
   'm.querySelector("#lgn").onclick=()=>{m.remove();keep()};m.onclick=e=>{if(e.target===m){m.remove();keep()}};'
   'm.querySelector("#lgy").onclick=()=>{m.remove();window.LGOK=1;$("#lang").click()};m.querySelector("#lgy").focus()}'
   '$("#lang").onclick=()=>{const answered=document.querySelector("#sc2");const count=answered&&answered.textContent.match(/\\d+/);if(count&&Number(count[0])>0&&!window.LGOK){langAsk();return}window.LGOK=0;stopA();')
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
  if path.split('/')[-2]in PAY and 'data-deep-refresh='not in page:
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
 if path in ('education/index.html','education/zh/index.html'):
  page=page.replace('<a href="https://jaemispace.com/">','<a href="https://jaemispace.com/" target="_blank" rel="noopener noreferrer">')
 page=clean_public_presentation(page,modified_date,zh,show_date=guide)
 page=related_labels(page)
 page=install_prompt_copy(page,path)
 # Count-only navigation facts do not recertify policy dates.
 page=update_counts(page,path)
 from expansion import frozen_registry
 legacy={a["url"].removeprefix("https://jaemispace.com/")+"index.html"for a in frozen_registry()[0]["articles"]}
 if path in legacy:page=article_identity(page,path)
 page=career_navigation(page,path)
 return page,modified
