"""Explicit 112-topic/224-page expansion (originally 39/78), sourced facts and discoverability. No live operations."""
from pathlib import Path
from html.parser import HTMLParser
import re,json,html,hashlib,datetime
from urllib.parse import urlencode,urlsplit
HERE=Path(__file__).resolve().parent;ROOT=HERE.parents[1];DATA=HERE/'expansion'
def open_courses():
 """Course pages built elsewhere (_home/courses.json) that are open to search engines: they join the sitemap and llms.txt."""
 import sys
 if str(ROOT/'_home')not in sys.path:sys.path.append(str(ROOT/'_home'))
 import courses
 return courses.open_pages()
def lesson_pages():
 """Readable lesson pages built by build_course_lessons.py (after this builder): [{lang: address}], only those that exist and are open to search engines."""
 out=[]
 for en in sorted((ROOT/'education').glob('*/lesson*/index.html')):
  rel=en.parent.relative_to(ROOT).as_posix();zh=ROOT/rel.replace('education/','education/zh/',1)/'index.html'
  if rel.split('/')[-1]!='lessons' and not re.fullmatch(r'lesson-\d+',rel.split('/')[-1]):continue
  if all(f.exists()and not re.search(r'<meta name="robots" content="[^"]*noindex',f.read_text())for f in [en,zh]):
   out.append({'en':'/'+rel+'/','zh':'/'+zh.parent.relative_to(ROOT).as_posix()+'/'})
 return out
def course_urls():return {'https://jaemispace.com'+u for _,urls in open_courses()for u in urls.values()}|{'https://jaemispace.com'+u for urls in lesson_pages()for u in urls.values()}
BASELINE_SHA='c4b956e29c1c2dfee7c59f9e68da1d466ed38213b3233ce1e4e97cd7dc7086ec'
PLAN_SHA='7027fd83398bc24eb3794a4dbe85be49445bba4036b4644f915c904298325fe8'
ORIGIN='https://jaemispace.com/'
def read(p):return json.loads(p.read_text())
def sha(b):return hashlib.sha256(b).hexdigest()
def plain(s):return html.unescape(re.sub('<[^>]*>','',s)).strip()
def frozen_registry():
 for name,expected in [('baseline.json',BASELINE_SHA),('plan.json',PLAN_SHA)]:
  if sha((DATA/name).read_bytes())!=expected:raise ValueError('Explicit expansion coverage registry changed: '+name)
 baseline,plan=read(DATA/'baseline.json'),read(DATA/'plan.json')
 # Deliberate append-only migration: preserve the reviewed original32 plan exactly.
 original=dict(plan,expected_topics=32,expected_new_urls=64,expected_total_urls=172,expected_article_pages=150,articles=plan['articles'][:32])
 assert sha((json.dumps(original,ensure_ascii=False,indent=2)+'\n').encode())=='b60a235cea0bed719c9119c67b1f73876d8fd75b04f97984cde26844b21b296f','Original32-topic plan changed'
 additions=[('english-tests','b1-vs-b2-english')]+[('career-change',x)for x in ['warehouse-job-entry-uk','start-marketing-career','uk-salary-cities-living-costs','overseas-doctor-register-uk','overseas-solicitor-england-wales','overseas-accountant-work-uk']]
 # 23 Dec: Jamie's evening pack v1.2, four bilingual topics (Claude-checked; Jaemi review before merge).
 additions+=[('driving','private-driving-practice-with-family'),('work-cards','npors-construction-plant-operator-card'),('career-change','become-bus-driver-training'),('ai-and-tech','compare-mobile-plans-ai-switch')]
 # 23 Dec: Jamie's v2.0 + v2.1 packs, ten bilingual topics (Claude-checked; Jaemi review before merge).
 additions+=[('settling-in-the-uk','check-tenancy-deposit-return'),('settling-in-the-uk','energy-bill-moving-home'),('settling-in-the-uk','find-nhs-dentist-england'),('driving','check-driving-licence-share-code'),('english-tests','trinity-b1-topic-form-five-points'),('settling-in-the-uk','check-payslip-tax-code'),('work-cards','dbs-check-job-basic-standard-enhanced'),('driving','clean-air-zone-check-before-driving'),('school-and-family','school-attendance-term-time-leave'),('school-and-family','understand-school-performance-ofsted-data')]
 additions+=[('driving','winter-car-safety-checklist'),('work-cards','hgv-driver-cpc-start'),('english-tests','ielts-academic-writing-task-one-overview'),('ai-and-tech','write-better-ai-prompts-before-after'),('school-and-family','childcare-funded-hours-nursery-invoice'),('work-cards','taxi-private-hire-driver-licence'),('english-tests','ielts-general-writing-task-one-letters'),('ai-and-tech','redact-personal-data-before-uploading-ai'),('school-and-family','school-send-support-first-meeting'),('career-change','care-worker-first-job-checklist'),('driving','driving-abroad-idp-checklist'),('work-cards','asbestos-awareness-training-limits'),('english-tests','ielts-listening-word-limit-spelling'),('ai-and-tech','ai-spreadsheet-formula-test-three-rows'),('career-change','skills-bootcamp-free-course-check'),('driving','mot-renewal-failed-expired'),('english-tests','ielts-speaking-part-three-reason-example'),('ai-and-tech','password-manager-passkey-first-setup'),('school-and-family','free-school-meals-eligibility-england'),('career-change','return-to-work-after-career-break'),('work-cards','personal-alcohol-licence-hospitality'),('ai-and-tech','compare-ai-assistants-same-task'),('career-change','teaching-assistant-first-job'),('career-change','entry-level-it-support-portfolio')]
 # 26 Dec: Jamie's v3.0 pack, 35 bilingual guides (fact-checked 26 Dec; publishing approved by Jaemi).
 additions+=[('settling-in-the-uk','check-workplace-pension-payslip'),('settling-in-the-uk','return-faulty-online-shopping-uk'),('settling-in-the-uk','train-delay-repay-refund'),('settling-in-the-uk','tv-licence-streaming-household'),('settling-in-the-uk','water-bill-meter-moving-home'),('driving','compare-driving-lesson-quotes'),('driving','first-motorway-drive-checklist'),('driving','motorway-breakdown-what-to-do'),('driving','parking-penalty-or-private-charge'),('driving','used-ev-battery-and-charging-check'),('work-cards','electrician-qualification-ecs-card'),('work-cards','food-allergen-training-hospitality'),('work-cards','gas-safe-engineer-training-registration'),('work-cards','pasma-or-ipaf-access-training'),('work-cards','street-works-swqr-card'),('english-tests','ielts-listening-map-directions'),('english-tests','ielts-reading-true-false-not-given'),('english-tests','ielts-writing-task-two-essay-plan'),('english-tests','pte-home-b1-test-practice'),('english-tests','trinity-b1-ask-examiner-questions'),('ai-and-tech','ai-meal-plan-grocery-budget'),('ai-and-tech','audit-app-subscriptions-before-renewal'),('ai-and-tech','back-up-photos-before-phone-upgrade'),('ai-and-tech','phone-live-captions-setup'),('ai-and-tech','shared-family-calendar-conflict-check'),('school-and-family','appeal-school-admission-refusal'),('school-and-family','choose-gcse-options-year-nine'),('school-and-family','reception-primary-school-application'),('school-and-family','school-allergy-healthcare-plan'),('school-and-family','secondary-school-transition-year-seven'),('career-change','adult-functional-skills-english-maths'),('career-change','beginner-aat-bookkeeping-qualification'),('career-change','first-project-support-role'),('career-change','nhs-healthcare-support-worker-first-job'),('career-change','trainee-train-driver-career-route')]
 # From 31 Dec 2026 later packs are only appended to plan.json (import_markdown.py), which PLAN_SHA freezes; totals follow from it.
 assert [(a['category'],a['slug'])for a in plan['articles'][32:112]]==additions,'Authorised new paths changed'
 pairs=[(a['category'],a['slug'])for a in plan['articles']];n=len(pairs)
 assert len(set(pairs))==n and len({s for _,s in pairs})==n and all(a['urls']==[ORIGIN+'education/'+z+'topics/'+a['category']+'/'+a['slug']+'/'for z in('','zh/')]for a in plan['articles']),'Plan has a repeated or malformed route'
 assert (plan['expected_topics'],plan['expected_new_urls'],plan['expected_total_urls'],plan['expected_article_pages'])==(n,2*n,108+2*n,86+2*n)
 return baseline,plan
def topic_path(a,lang):return 'education/'+('zh/'if lang=='zh'else'')+'topics/'+a['category']+'/'+a['slug']+'/index.html'
def url_for(path):return ORIGIN+path.removesuffix('index.html')
def locale_link(path,lang):
 assert path.startswith('topics/')and path.endswith('/')and'..'not in path
 return '/education/'+('zh/'if lang=='zh'else'')+path
TOKEN=re.compile(r'\{\{claim:([a-zA-Z0-9_.-]+)\}\}')
def render(s,lang,claims,escape_values=False):
 def value(m):
  if m[1]not in claims:raise ValueError('Unknown mutable fact: '+m[1])
  v=claims[m[1]]['value'][lang];return html.escape(v)if escape_values else v
 s=TOKEN.sub(value,s)
 if '{{'in s:raise ValueError('Unresolved token')
 return s
class SafeContent(HTMLParser):
 def __init__(self):super().__init__();self.errors=[];self.h2=0;self.ol=0
 def handle_starttag(self,tag,attrs):
  a=dict(attrs)
  if tag not in {'p','a','ul','ol','li','strong','b','em','i','code','pre','section','div','span','h2','h3','table','thead','tbody','tr','th','td','caption','blockquote','dl','dt','dd','br','details','summary','figure','figcaption','img'}:self.errors.append('Content tag not permitted: '+tag)
  # Guide pictures: local SVG files only, with real alt text and intrinsic size, lazy-loaded inside a guide figure.
  if tag=='img'and not(re.fullmatch(r'/education/img/guides/[a-z0-9-]+\.(?:en|zh)\.svg',a.get('src',''))and a.get('alt','').strip()and(a.get('width')or'').isdigit()and(a.get('height')or'').isdigit()and a.get('loading')=='lazy'):self.errors.append('Unsafe guide image')
  if tag=='figure'and a.get('class')!='guide-fig':self.errors.append('Figure must be a guide-fig')
  if any(k.lower().startswith('on')for k in a):self.errors.append('Content event handler')
  if tag=='a'and not(a.get('href','').startswith(('https://','/education/','#'))):self.errors.append('Unsafe content link')
  if tag=='h2':self.h2+=1
  if tag=='ol':self.ol+=1
 def check(self,s):
  self.feed(s)
  if self.h2<4 or not self.ol:self.errors.append('Need prerequisites/actions/branches/example-recovery structure with >=4 H2s and numbered steps')
  if self.errors:raise ValueError('; '.join(self.errors))
def validate_topic(a,plan,claims):
 required=['id','category','slug','intent','jurisdiction','goal','modified','sources','locales']
 assert all(k in a for k in required),'Missing topic fields'
 assert re.fullmatch('[a-z0-9]+(?:-[a-z0-9]+)*',a['slug']),'Unsafe slug'
 assert (a['category'],a['slug'])in{(p['category'],p['slug'])for p in plan['articles']},'Topic outside explicit plan'
 datetime.date.fromisoformat(a['modified']);assert all(k in {'en','zh'} and datetime.date.fromisoformat(v)for k,v in a.get('modified_by_locale',{}).items());assert a['jurisdiction']and isinstance(a['jurisdiction'],list)
 assert a['sources'],'No sources'
 for s in a['sources']:
  assert all(s.get(k)for k in ['id','title','url','authority','checked_on','locator']),'Incomplete source record'
  assert s['url'].startswith('https://');datetime.date.fromisoformat(s['checked_on'])
 usage=set(TOKEN.findall(json.dumps(a['locales'],ensure_ascii=False)))
 assert set(a.get('claim_ids',[]))==usage,'Claim usage registry mismatch'
 for key in usage:
  c=claims[key];assert c.get('jurisdiction')and c.get('applicability')and c.get('verified_on')and c.get('source',{}).get('url','').startswith('https://'),'Incomplete scoped claim '+key
  assert all(isinstance(c['value'][l],str)and not re.search(r'<[a-zA-Z][^>]*>',html.unescape(c['value'][l]))for l in ['en','zh']),'Claim values must be plain text: '+key
 for lang in ['en','zh']:
  v=a['locales'][lang]
  for field in ['title','description','h1','lead']:
   assert not re.search(r'<[a-zA-Z][^>]*>',html.unescape(v[field])),'Plaintext field contains HTML: '+a['slug']+' '+lang+' '+field
  for q in v['faqs']:
   assert not re.search(r'<[a-zA-Z][^>]*>',html.unescape(q.get('q','')+q.get('a',''))),'FAQ must be plaintext; action links belong in body: '+a['slug']+' '+lang
   # Optional a_html: the same answer with its in-text links kept for the visible page. Only <a> tags, and its text must equal the plain answer used in FAQ schema.
   if 'a_html'in q:
    assert set(re.findall(r'</?([a-zA-Z0-9]+)',q['a_html']))<={'a'},'FAQ a_html may only contain links: '+a['slug']+' '+lang
    assert all(h.startswith(('https://','/education/'))for h in re.findall(r'href="([^"]*)"',q['a_html'])),'Unsafe FAQ link: '+a['slug']+' '+lang
    assert re.sub(r'\s+',' ',plain(q['a_html'])).strip()==re.sub(r'\s+',' ',q['a']).strip(),'FAQ a_html text differs from schema answer: '+a['slug']+' '+lang
  assert all(v.get(k)for k in ['title','description','h1','lead','body_html','faqs','related']),a['slug']+' '+lang
  title=render(v['title'],lang,claims);title=title if 'Jaemi'in title else title+' | Jaemi Education'
  assert 15<=len(title)<=70,'Full SEO title must be15–70 including brand: '+a['slug']+' '+lang
  assert 50<=len(render(v['description'],lang,claims))<=170,'Description length: '+a['slug']+' '+lang
  SafeContent().check(v['body_html']);assert len(v['faqs'])>=5
  internal={u.split('#')[0]for u in re.findall(r'href="((?:https://jaemispace.com)?/education/[^"]+)"',v['body_html']+''.join(f.get('a_html','')for f in v['faqs']))if'/topics/'in u and not u.endswith('/topics/')}
  assert len(internal)>=3,'Need3distinct contextual internal teaching links in the body or visible FAQ answers: '+a['slug']+' '+lang
  expected_prefix='/education/zh/'if lang=='zh'else'/education/'
  assert all((u.removeprefix('https://jaemispace.com').startswith(expected_prefix)and('/zh/'in u if lang=='zh'else'/zh/'not in u))for u in internal),'Body teaching link has wrong locale'
  assert len({r['path']for r in v['related']})>=3,'Need3distinct related teaching pages'
  for r in v['related']:locale_link(r['path'],lang)
  for q in v['faqs']:assert q.get('q')and q.get('a');render(q['q'],lang,claims);render(q['a'],lang,claims)
  for field in ['h1','lead','body_html']:render(v[field],lang,claims)
def load_topics():
 result=[]
 for p in sorted((DATA/'articles').glob('*.json')):
  x=read(p);result.extend(x if isinstance(x,list)else x.get('articles',[x]))
 return result

def import_packets(paths):
 """Move contributed values into the ONE canonical registry, leaving tokens in topic files."""
 _,plan=frozen_registry();registry=read(DATA/'claims.json');claims=registry['claims'];topics=[]
 for p in paths:
  x=read(Path(p));topics.extend(x if isinstance(x,list)else x.get('articles',[x]))
 for a in topics:
  src={s['id']:s for s in a['sources']}
  contributed=a.pop('claims',{})
  for key,c in contributed.items():
   assert isinstance(c['value'],dict)and all(isinstance(c['value'][l],str)for l in ['en','zh'])
   assert c.get('jurisdiction')and c.get('applicability')and c.get('verified_on');datetime.date.fromisoformat(c['verified_on'])
   assert c['source_id']in src,'Missing claim source: '+key
   entry={k:v for k,v in c.items()if k!='source_id'};entry['source']=src[c['source_id']]
   if key in claims and claims[key]!=entry:raise ValueError('Conflicting canonical claim '+key)
   claims[key]=entry
  a['claim_ids']=sorted(set(TOKEN.findall(json.dumps(a['locales'],ensure_ascii=False))))
  validate_topic(a,plan,claims)
 # Preflight all before writes. Existing source edits require an explicit author replacement, not generated HTML edits.
 for a in topics:(DATA/'articles'/ (a['category']+'--'+a['slug']+'.json')).write_text(json.dumps(a,ensure_ascii=False,indent=2)+'\n')
 (DATA/'claims.json').write_text(json.dumps(registry,ensure_ascii=False,indent=2)+'\n')
 return len(topics)

def normalize_links(s):
 def fix(m):
  attrs=m[1];href=re.search(r'href="([^"]+)"',attrs)
  if not href:return m[0]
  if href[1].startswith('#'):return m[0]
  attrs=re.sub(r'\s(?:target|rel)="[^"]*"','',attrs)
  return '<a'+attrs+' target="_blank" rel="noopener noreferrer">'
 return re.sub(r'<a(\s[^>]*?)>',fix,s)
def headings(s):
 out=[];used=set()
 def replace(m):
  attrs,title=m[1],m[2];id_=re.search(r'\bid="([^"]+)"',attrs);key=id_[1]if id_ else'section-'+str(len(out)+1)
  if key in used or key in {'faq','sources','related','guide-title'}:raise ValueError('Conflicting article section ID: '+key)
  used.add(key);out.append((key,plain(title)));attrs=re.sub(r'\sid="[^"]*"','',attrs)
  return '<h2 id="'+html.escape(key,quote=True)+'"'+attrs+'>'+title+'</h2>'
 return re.sub(r'<h2([^>]*)>(.*?)</h2>',replace,s,flags=re.S),out

def article_html(a,lang,claims,shell):
 zh=lang=='zh';v=a['locales'][lang];path=topic_path(a,lang);url=url_for(path);base='/education/'+('zh/'if zh else'');esc=html.escape
 values={k:render(v[k],lang,claims)for k in ['title','description','h1','lead']};title=values['title']if'Jaemi'in values['title']else values['title']+' | Jaemi Education'
 body,sections=headings(normalize_links(render(v['body_html'],lang,claims,True)))
 related='<h2 id="related">'+('繼續學落去'if zh else'Related next steps')+'</h2><ul>'+''.join('<li><a href="'+locale_link(r['path'],lang)+'" target="_blank" rel="noopener noreferrer">'+esc(render(r['label'],lang,claims))+'</a></li>'for r in v['related'])+'</ul>'
 faq=[(render(q['q'],lang,claims),render(q['a'],lang,claims))for q in v['faqs']]
 visible_answers=[normalize_links(render(q['a_html'],lang,claims,True))if'a_html'in q else esc(ans)for q,(_,ans)in zip(v['faqs'],faq)]
 faqhtml='<h2 id="faq">'+('常見問題'if zh else'Common questions')+'</h2><div class="faq">'+''.join('<details><summary>'+esc(q)+'</summary><p>'+shown+'</p></details>'for (q,ans),shown in zip(faq,visible_answers))+'</div>'
 sources=list(a['sources']);source_urls={s['url']for s in sources}
 for k in a.get('claim_ids',[]):
  if claims[k]['source']['url']not in source_urls:sources.append(claims[k]['source']);source_urls.add(claims[k]['source']['url'])
 sourcehtml='<h2 id="sources">'+('我哋點核對同官方來源'if zh else'How we research and official sources')+'</h2><p>'+('我哋按地區同用途核對官方指引，將正式要求、建議同未確認事項分開。操作前再對一次官方頁面；有更正資料可以聯絡hello@jaemispace.com，附上文章網址同來源。'if zh else'We check official instructions for the stated jurisdiction and purpose, separating requirements, suggestions and unknowns. Check the live official service before acting. For corrections, contact hello@jaemispace.com with this page and its source.')+'</p><ul>'+''.join('<li><a href="'+esc(s['url'],quote=True)+'" target="_blank" rel="noopener noreferrer">'+esc(s['authority']+': '+s['title'])+'</a></li>'for s in sources)+'</ul>'
 modified=max([a.get('modified_by_locale',{}).get(lang,a['modified'])]+[claims[k]['verified_on']for k in a.get('claim_ids',[])])
 date=datetime.date.fromisoformat(modified);label=('更新日期：'+str(date.year)+'年'+str(date.month)+'月'+str(date.day)+'日')if zh else('Updated '+str(date.day)+' '+date.strftime('%B %Y'))
 from hub_ux import CAREER
 catname=CAREER[lang] if a['category']=='career-change' else read(DATA/'plan.json')['categories'][a['category']][1 if zh else 0]
 scope_labels=read(DATA/'jurisdiction-labels.json');assert all(k in scope_labels for k in a['jurisdiction']),'Missing localized jurisdiction label'
 scope_text=' / '.join(scope_labels[k][lang]for k in a['jurisdiction'])
 og_url=ORIGIN+'education/og/knowledge-guides-'+lang+'.png';og_alt=('Jaemi Education實用指南：知識、技能同你嘅下一步'if zh else'Jaemi Education practical guides: knowledge, skills and your next step')
 toc='<ol>'+''.join('<li><a href="#'+key+'">'+esc(text)+'</a></li>'for key,text in sections+[('related','繼續學落去'if zh else'Related next steps'),('faq','常見問題'if zh else'Common questions'),('sources','官方來源'if zh else'Official sources')])+'</ol>'
 revision=sha(json.dumps(claims,ensure_ascii=False,sort_keys=True).encode())[:16]
 main='<main class="wrap kh" data-expansion-topic="'+esc(a['id'],quote=True)+'" data-expansion-claims-revision="'+revision+'"><nav class="crumb" aria-label="Breadcrumb"><a href="'+base+'">Jaemi Education</a> › <a href="'+base+'topics/">'+('知識庫'if zh else'Knowledge hub')+'</a> › <a href="'+base+'topics/'+a['category']+'/">'+esc(catname)+'</a></nav><header class="uh"><div class="ut"><h1 id="guide-title">'+esc(values['h1'])+'</h1><p class="ul">'+esc(values['lead'])+'</p><div class="um"><span>'+('作者：'if zh else'By ')+'Jaemi N.</span><span class="ok" data-last-updated="'+modified+'">'+label+'</span></div><p class="scope">'+('適用範圍：'if zh else'Jurisdiction: ')+esc(scope_text)+'</p></div></header><details class="tocm"><summary>'+('本篇內容'if zh else'In this guide')+'</summary>'+toc+'</details><div class="alay"><div class="toc"><nav aria-label="'+('本篇內容'if zh else'In this guide')+'">'+toc+'</nav></div><div class="abody">'+body+related+faqhtml+sourcehtml+'</div></div><p class="kk">'+('返知識庫繼續睇'if zh else'Continue in the knowledge hub')+'</p><p><a href="'+base+'topics/'+a['category']+'/" target="_blank" rel="noopener noreferrer">'+esc(catname)+'</a> · <a href="'+base+'topics/" target="_blank" rel="noopener noreferrer">'+('全部主題'if zh else'All topics')+'</a></p></main>'
 shell=shell.replace('topics/driving/theory-test/','topics/'+a['category']+'/'+a['slug']+'/')
 page=re.sub(r'<main\b.*?</main>',lambda m:main,shell,count=1,flags=re.S)
 from article_identity import membership_return
 page=membership_return(page,url,zh)

 page=re.sub(r'<title>.*?</title>','<title>'+esc(title)+'</title>',page,count=1,flags=re.S)
 for pattern,value in [(r'(<meta name="description" content=")[^"]*(")',values['description']),(r'(<meta property="og:title" content=")[^"]*(")',title),(r'(<meta property="og:description" content=")[^"]*(")',values['description']),(r'(<meta property="og:image:alt" content=")[^"]*(")',values['h1'])]:page=re.sub(pattern,lambda m:m[1]+esc(value,quote=True)+m[2],page,count=1)
 page=re.sub(r'(<link rel="canonical" href=")[^"]*(")',lambda m:m[1]+url+m[2],page,count=1)
 page=re.sub(r'(<meta property="og:url" content=")[^"]*(")',lambda m:m[1]+url+m[2],page,count=1)
 for language,target in [('en',url_for(topic_path(a,'en'))),('zh-HK',url_for(topic_path(a,'zh'))),('x-default',url_for(topic_path(a,'en')))]:page=re.sub(r'(<link rel="alternate" hreflang="'+language+r'" href=")[^"]*(")',lambda m:m[1]+target+m[2],page,count=1)
 graph={'@context':'https://schema.org','@graph':[{'@type':'Article','headline':values['h1'],'description':values['description'],'url':url,'mainEntityOfPage':url,'inLanguage':'zh-HK'if zh else'en-GB','datePublished':a.get('published',a['modified']),'dateModified':modified,'author':{'@type':'Person','name':'Jaemi N.','location':{'@type':'Place','name':'UK'}},'publisher':{'@type':'Organization','@id':'https://jaemispace.com/education/#org','name':'Jaemi Education','url':'https://jaemispace.com/education/'},'image':og_url,'spatialCoverage':a['jurisdiction'],'isAccessibleForFree':True,'articleSection':catname,'citation':[s['url']for s in sources]},{'@type':'FAQPage','mainEntity':[{'@type':'Question','name':q,'acceptedAnswer':{'@type':'Answer','text':ans}}for q,ans in faq]},{'@type':'BreadcrumbList','itemListElement':[{'@type':'ListItem','position':i+1,'name':name,'item':u}for i,(name,u)in enumerate([('Jaemi Education',ORIGIN+base.lstrip('/')),('知識庫'if zh else'Knowledge hub',ORIGIN+base.lstrip('/')+'topics/'),(catname,ORIGIN+base.lstrip('/')+'topics/'+a['category']+'/'),(values['h1'],url)])]}]}
 page=re.sub(r'<script type="application/ld\+json">.*?</script>',lambda m:'<script type="application/ld+json">'+json.dumps(graph,ensure_ascii=False).replace('</','<\\/')+'</script>',page,count=1,flags=re.S)
 social={'og:image':og_url,'og:image:alt':og_alt,'article:published_time':a.get('published',a['modified']),'article:modified_time':modified,'article:section':catname,'twitter:image':og_url,'twitter:image:alt':og_alt,'twitter:title':title,'twitter:description':values['description']}
 for key,value in social.items():
  pattern=r'(<meta (?:property|name)="'+re.escape(key)+r'" content=")[^"]*(")'
  if re.search(pattern,page):page=re.sub(pattern,lambda m:m[1]+esc(value,quote=True)+m[2],page)
  elif key in {'twitter:image','twitter:image:alt'}:page=page.replace('</head>','<meta name="'+key+'" content="'+esc(value,quote=True)+'">\n</head>',1)
 page=re.sub(r'(<meta name="author" content=")[^"]*(")',lambda m:m[1]+'Jaemi N.'+m[2],page)

 page=re.sub(r'<a href="mailto:[^"]+"[^>]*>.*?</a>','<span>hello@jaemispace.com</span>',page,flags=re.S)
 def root_return(m):
  attrs=re.sub(r'\s(?:target|rel)="[^"]*"','',m[1]);return '<a'+attrs+' target="_blank" rel="noopener noreferrer">'
 page=re.sub(r'<a(\s[^>]*href="https://jaemispace.com/"[^>]*)>',root_return,page)
 page=page.replace('</style>','\n.abody a{overflow-wrap:anywhere}.abody{min-width:0}.abody code{overflow-wrap:anywhere}.abody pre{white-space:pre-wrap;overflow-wrap:anywhere;max-width:100%;padding:14px;background:#f4f7ff;border-radius:12px}.abody table{display:block;max-width:100%;overflow-x:auto;border-collapse:collapse}.abody th,.abody td{padding:10px;border:1px solid #d3dbf0}.scope{font-size:14px;overflow-wrap:anywhere}.uh .scope{color:#DCE6F3;opacity:1;max-width:72ch;overflow-wrap:anywhere}\n</style>',1)
 if 'class="guide-fig"'in body or'class="checklist"'in body:
  css='\n/* Guide pictures scale to the text column; checklists show tick boxes instead of raw [ ] marks. */\n.abody .guide-fig{margin:20px 0;max-width:100%}.abody .guide-fig img{display:block;width:100%;max-width:100%;height:auto;border:1px solid #d3dbf0;border-radius:12px;background:#fff}.abody .guide-fig figcaption{margin-top:8px;font-size:14px;line-height:1.5;color:#4a5878}.abody ol.checklist{list-style:none;padding-left:0}.abody ol.checklist li{position:relative;padding-left:32px;margin:8px 0}.abody ol.checklist li::before{content:"";position:absolute;left:0;top:.2em;width:18px;height:18px;border:2px solid #0b2a4a;border-radius:4px;background:#fff}\n'
  page=page.replace('</style>',css+'</style>',1)
 if a.get('published','')>='2026-12-26':
  page=page.replace('</style>','\n/* Long words in a title must fit the narrowest phones. */\n@media(max-width:800px){.uh{grid-template-columns:minmax(0,1fr)}.uh h1{overflow-wrap:anywhere}}@media(max-width:400px){.uh h1{font-size:27px}}\n</style>',1)
 if a.get('published','')>='2026-12-26' and '<table' in body:
  page=page.replace('</style>','\n/* Link words in table cells stay whole on phones; the table scrolls instead. */\n.abody td a,.abody th a{overflow-wrap:normal;word-break:normal}\n</style>',1)
 if a['slug']=='find-jobs-official-portals':
  css='\n/* Named job-platform cards keep every route readable on phones. */\n.abody .job-platform-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;margin:20px 0}.abody .job-platform{min-width:0;padding:16px;border:1px solid #cbd8df;border-radius:14px}.abody .job-platform h3{margin:0 0 10px;font-size:1.1em;line-height:1.4}.abody .job-platform p{margin:10px 0}.abody .job-platform a{overflow-wrap:anywhere}@media(max-width:700px){.abody .job-platform-grid{grid-template-columns:minmax(0,1fr)}}\n'
  page=page.replace('</style>',css+'</style>',1)
 return page.rstrip('\n')+'\n',modified

class DivBounds(HTMLParser):
 def __init__(self,page,needle):
  super().__init__();self.page=page;self.needle=needle;self.offsets=[0]+[m.end()for m in re.finditer('\n',page)];self.start=None;self.inner=None;self.end=None;self.depth=0
 def at(self):line,col=self.getpos();return self.offsets[line-1]+col
 def handle_starttag(self,t,attrs):
  if t!='div':return
  if self.start is None and self.needle(dict(attrs)):
   self.start=self.at();self.inner=self.start+len(self.get_starttag_text());self.depth=1
  elif self.start is not None and self.end is None:self.depth+=1
 def handle_endtag(self,t):
  if t=='div'and self.start is not None and self.end is None:
   self.depth-=1
   if not self.depth:self.end=self.at()
def append_div(page,needle,content):
 d=DivBounds(page,needle);d.feed(page);assert d.end is not None,'Expected hub container missing'
 return page[:d.end]+content+page[d.end:]
def card(a,lang,claims):
 v=a['locales'][lang];base='/education/'+('zh/'if lang=='zh'else'')
 return '<a class="ac expansion-card" href="'+base+'topics/'+a['category']+'/'+a['slug']+'/" target="_blank" rel="noopener noreferrer"><div class="ab"><em>'+html.escape(read(DATA/'plan.json')['categories'][a['category']][1 if lang=='zh'else 0])+'</em><b>'+html.escape(render(v['h1'],lang,claims))+'</b><span>'+html.escape(render(v['description'],lang,claims))+'</span><i>'+('逐步睇 →'if lang=='zh'else'Read the walkthrough →')+'</i></div></a>'
def group_career_cards(page,lang):
 groups=read(DATA/'career-groups.json');d=DivBounds(page,lambda a:a.get('data-expansion-list')=='true');d.feed(page);assert d.start is not None
 inner=page[d.inner:d.end];cards={}
 for m in re.finditer(r'<a\b[^>]*class="ac [^"]*".*?</a>',inner,re.S):
  href=re.search(r'href="([^"]+)"',m[0])[1];slug=href.rstrip('/').split('/')[-1];assert slug not in cards;cards[slug]=m[0]
 ordered=[x for g in groups for x in g['slugs']];assert len(ordered)==len(set(ordered)) and set(ordered)==set(cards),'Career grouping must cover exactly the real career articles: '+str(sorted(set(cards)^set(ordered)))
 content='<section data-expansion-list="true" data-career-groups="true"><nav aria-label="'+('揀你想做嘅事'if lang=='zh'else'Choose your task')+'">'+ ' · '.join('<a href="#career-'+g['id']+'">'+html.escape(g['title'][lang])+'</a>'for g in groups)+'</nav>'
 for g in groups:content+='<section data-career-group="'+g['id']+'"><h2 id="career-'+g['id']+'">'+html.escape(g['title'][lang])+'</h2><div class="grid3">'+''.join(cards[x]for x in g['slugs'])+'</div></section>'
 content+='</section>';page=page[:d.start]+content+page[d.end+len('</div>'):]
 css='\n/* Career task groups retain all16 articles before promotion. */\n[data-career-group] h2{scroll-margin-top:90px}[data-career-groups]>nav{display:flex;flex-wrap:wrap;gap:6px}[data-career-groups]>nav a{display:inline-flex;align-items:center;min-height:44px;padding:6px 10px}\n'
 page=page.replace('</style>',css+'</style>',1);return page,ordered

def update_hub(page,path,topics,claims,baseline,plan):
 zh='/zh/'in path;lang='zh'if zh else'en';m=re.match(r'education/(?:zh/)?topics/([^/]+)/index.html$',path);cat=m[1]if m else None
 additions=[a for a in topics if cat is None or a['category']==cat];counts={c:baseline['category_counts'][c]+sum(a['category']==c for a in topics)for c in plan['categories']}
 newcards=''.join(card(a,lang,claims)for a in additions);career_order=None
 if cat is None:
  page=append_div(page,lambda a:a.get('id')=='sra',newcards)
  marker='<p class="kk">'+('我哋點樣寫指南'if zh else'How we write our guides')+'</p>'
  assert page.count(marker)==1,'Expected hub editorial marker missing'
  # Hub = topic sections with the few newest guides each; the topic page lists all of them (31 Dec 2026).
  from hub_ux import CAREER
  base='/education/'+('zh/'if zh else'');content='<section data-expansion-list="true"><h2>'+('跟主題搵指南'if zh else'Browse guides by topic')+'</h2>';order={(p['category'],p['slug']):i for i,p in enumerate(plan['articles'])}
  for c in plan['categories']:
   name=CAREER[lang]if c=='career-change'else plan['categories'][c][1 if zh else 0]
   newest=sorted([a for a in topics if a['category']==c],key=lambda a:(a.get('published',''),order[a['category'],a['slug']]),reverse=True)[:3]
   content+='<h3 class="hub-topic"><a href="'+base+'topics/'+c+'/">'+html.escape(name)+'</a></h3><div class="grid3">'+''.join(card(a,lang,claims)for a in newest)+'</div><p class="hub-all"><a href="'+base+'topics/'+c+'/">'+html.escape(('睇晒「'+name+'」指南 →')if zh else('View all: '+name+' →'))+'</a></p>'
  content+='</section>'
  page=page.replace('</style>','\n.hub-topic{margin:28px 0 12px;font-size:1.2em}.hub-topic a{color:inherit;text-decoration:none}.hub-all{margin:12px 0 0}.hub-all a{display:inline-flex;align-items:center;min-height:44px;font-weight:700}\n</style>',1)
  page=page.replace(marker,content+marker,1)
  match=re.search(r'\bI=(\[.*?\])(?=,cs=)',page,re.S);assert match,'Expected global search index missing'
  index=json.loads(match[1]);index +=[{'t':render(a['locales'][lang]['h1'],lang,claims),'q':plain(render(' '.join([a['locales'][lang]['h1'],a['locales'][lang]['lead'],a['category'].replace('-',' '),a['slug'].replace('-',' '),a['goal']]),lang,claims)).lower()}for a in additions]
  page=page[:match.start(1)]+json.dumps(index,ensure_ascii=False).replace('</','<\\/')+page[match.end(1):]
  # Grammar School Finder is a tool, not an article: give the hub search its own card + record (23 Dec, Jamie: search could not find it).
  if not any(r.get('tool')=='grammar-school-finder' for r in index):
   base='/education/'+('zh/'if zh else'')
   t='文法學校搜尋器及入學助手'if zh else'Grammar School Finder & Helper'
   d=('查英格蘭同北愛爾蘭 Grammar 學校名冊，比較大約距離，睇收生例子同時間表。'if zh else'Search grammar schools in England and Northern Ireland, compare approximate distance, and check admissions examples and timelines.')
   tool_card='<a class="ac expansion-card" href="'+base+'topics/school-and-family/grammar-school-finder/" target="_blank" rel="noopener noreferrer"><div class="ab"><em>'+html.escape(read(DATA/'plan.json')['categories']['school-and-family'][1 if zh else 0])+'</em><b>'+html.escape(t)+'</b><span>'+html.escape(d)+'</span><i>'+('打開工具 →'if zh else'Open the tool →')+'</i></div></a>'
   page=append_div(page,lambda a:a.get('id')=='sra',tool_card)
   match=re.search(r'\bI=(\[.*?\])(?=,cs=)',page,re.S);index=json.loads(match[1])
   index.append({'t':t,'q':(t+' '+d+' grammar school finder helper grammar school helper grammar school finder 英國文法學校助手 文法學校助手 文法學校搜尋 文法學校搜尋器 11 plus 11+ eleven plus 文法學校 文法中學 選拔中學 升中 school-and-family').lower(),'tool':'grammar-school-finder'})
   page=page[:match.start(1)]+json.dumps(index,ensure_ascii=False).replace('</','<\\/')+page[match.end(1):]
  from hub_search import upgrade_search
  page=upgrade_search(page,lang)
 else:
  if newcards:page=append_div(page,lambda a:a.get('class')=='grid3',newcards)
  assert '<div class="grid3">'in page,'Expected category guide grid missing'
  page=page.replace('<div class="grid3">','<div class="grid3" data-expansion-list="true">',1)
  if cat=='career-change':page,career_order=group_career_cards(page,lang)
  old=baseline['category_counts'][cat];new=counts[cat]
  # Only explicit guide-count wording; never blanket numeric substitutions.
  for oldtext,newtext in [(f'{old} free guides',f'{new} free guides'),(f'{old} guides',f'{new} guides'),(f'{old}篇',f'{new}篇'),(f'{old} 篇',f'{new} 篇')]:page=page.replace(oldtext,newtext)
 from expansion_counts import update_counts
 page=update_counts(page,path)
 items=[{'@type':'ListItem','position':i+1,'url':a['url'],'name':a['title']}for i,a in enumerate([b for b in baseline['articles']if b['lang']==lang and(cat is None or b['category']==cat)])]
 for a in additions:items.append({'@type':'ListItem','position':len(items)+1,'url':url_for(topic_path(a,lang)),'name':render(a['locales'][lang]['h1'],lang,claims)})
 if career_order:
  rank={slug:i for i,slug in enumerate(career_order)};items.sort(key=lambda item:rank[item['url'].rstrip('/').split('/')[-1]])
  for i,item in enumerate(items):item['position']=i+1
 def schema(m):
  obj=json.loads(m[1])
  for item in obj.get('@graph',[obj]):
   if item.get('@type')=='CollectionPage':
    item['mainEntity']={'@type':'ItemList','numberOfItems':len(items),'itemListElement':items};item['dateModified']=max([a['modified']for a in topics]+[claims[k]['verified_on']for a in topics for k in a.get('claim_ids',[])])
  return '<script type="application/ld+json">'+json.dumps(obj,ensure_ascii=False).replace('</','<\\/')+'</script>'
 page=re.sub(r'<script type="application/ld\+json">(.*?)</script>',schema,page,flags=re.S)
 # Mirror descriptions after targeted count updates.
 desc=re.search(r'<meta name="description" content="([^"]+)"',page)
 if desc:page=re.sub(r'(<meta property="og:description" content=")[^"]*(")',lambda m:m[1]+desc[1]+m[2],page)
 from hub_ux import hub_ux
 return hub_ux(page,path).rstrip('\n')+'\n'

def validate_corpus(topics,plan,claims):
 expected={(a['category'],a['slug'])for a in plan['articles']};actual={(a['category'],a['slug'])for a in topics}
 n=len(plan['articles']);assert len(topics)==n and actual==expected,'Expansion requires exactly the planned topics; no placeholders'
 assert len({a['id']for a in topics})==n,'Duplicate article ID'
 assert len({a['intent'].strip().casefold()for a in topics})==n,'Duplicate intent label (human semantic review is separate)'
 for lang in ['en','zh']:
  assert len({plain(a['locales'][lang]['body_html']).strip()for a in topics})==n,'Duplicated article body'
 for a in topics:validate_topic(a,plan,claims)

def build_expansion():
 baseline,plan=frozen_registry();topics=load_topics();claims=read(DATA/'claims.json')['claims'];previous=read(DATA/'build-manifest.json')if(DATA/'build-manifest.json').exists()else{'pages':[]};prior={p['path']:p['sha256']for p in previous['pages']}
 validate_corpus(topics,plan,claims)
 staged={};metadata={};modified=max([a['modified']for a in topics]+[claims[k]['verified_on']for a in topics for k in a.get('claim_ids',[])])
 for lang in ['en','zh']:
  shell=(ROOT/('education/'+('zh/'if lang=='zh'else'')+'topics/driving/theory-test/index.html')).read_text()
  for a in topics:
   path=topic_path(a,lang);p=ROOT/path
   if p.exists()and sha(p.read_bytes())!=prior.get(path):raise ValueError('Upstream changed: '+path)
   page,date=article_html(a,lang,claims,shell);staged[path]=page;metadata[path]={'dateModified':date,'kind':'article','topic_id':a['id']}
 for lang in ['en','zh']:
  prefix='education/'+('zh/'if lang=='zh'else'')+'topics/'
  for tail in ['']+[c+'/'for c in plan['categories']]:
   path=prefix+tail+'index.html';page=update_hub((ROOT/path).read_text(),path,topics,claims,baseline,plan);staged[path]=page;metadata[path]={'dateModified':modified,'kind':'hub'}
 # Exact baseline set plus explicit new URL set. No deleting or recertifying old108.
 sm=ROOT/'education/sitemap.xml';current=sm.read_text();entries=re.findall(r'<url>(.*?)</url>',current,re.S);old={re.search('<loc>(.*?)</loc>',e)[1]:e for e in entries};assert set(baseline['indexable_urls'])|set(baseline['non_education_sitemap_urls'])<=set(old),'Existing sitemap URL removed'
 new_urls={u for p in plan['articles']for u in p['urls']};assert len(new_urls)==plan['expected_new_urls'] and not new_urls&set(baseline['indexable_urls'])
 for path,info in metadata.items():
  u=url_for(path)
  if info['kind']=='article':
   topic=next(a for a in topics if a['id']==info['topic_id'])
   alternates=''.join('<xhtml:link rel="alternate" hreflang="'+language+'" href="'+url_for(topic_path(topic,locale))+'" />'for language,locale in [('en','en'),('zh-HK','zh'),('x-default','en')])
   old[u]='<loc>'+u+'</loc><lastmod>'+info['dateModified']+'</lastmod>'+alternates
  elif u in old:old[u]=re.sub(r'<lastmod>.*?</lastmod>','<lastmod>'+modified+'</lastmod>',old[u])
 # Open course pages: added, or taken out again, by what the page itself tells search engines.
 for u in set(old)-set(baseline['indexable_urls'])-set(baseline['non_education_sitemap_urls'])-new_urls:del old[u]
 for c,urls in open_courses():
  alternates=''.join('<xhtml:link rel="alternate" hreflang="'+language+'" href="https://jaemispace.com'+urls[locale]+'"/>'for language,locale in [('en','en'),('zh-HK','zh')])
  for u in urls.values():old['https://jaemispace.com'+u]='<loc>https://jaemispace.com'+u+'</loc><lastmod>'+c['opened']+'</lastmod>'+alternates
 for urls in lesson_pages():
  alternates=''.join('<xhtml:link rel="alternate" hreflang="'+language+'" href="https://jaemispace.com'+urls[locale]+'"/>'for language,locale in [('en','en'),('zh-HK','zh'),('x-default','en')])
  for u in urls.values():old['https://jaemispace.com'+u]='<loc>https://jaemispace.com'+u+'</loc><lastmod>2000-01-01</lastmod>'+alternates
 assert set(old)==set(baseline['indexable_urls'])|set(baseline['non_education_sitemap_urls'])|new_urls|course_urls(),'Unexpected sitemap additions'
 # One date source: every sitemap lastmod is the page's own declared JSON-LD dateModified
 # (which the generators also print as the visible Updated date). Pages without one keep their row.
 for u in list(old):
  path=u.removeprefix('https://jaemispace.com/')+'index.html';page=staged.get(path)
  if page is None and (ROOT/path).exists():page=(ROOT/path).read_text()
  dates=set(re.findall(r'"dateModified":\s*"(\d{4}-\d{2}-\d{2})',page or''))
  if len(dates)>1:raise ValueError('Conflicting dateModified values in '+path+': '+', '.join(sorted(dates)))
  if dates:old[u]=re.sub(r'<lastmod>.*?</lastmod>','<lastmod>'+dates.pop()+'</lastmod>',old[u])
 staged['education/sitemap.xml']='<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n'+''.join('<url>'+old[u]+'</url>\n'for u in sorted(old))+'</urlset>\n';metadata['education/sitemap.xml']={'kind':'sitemap'}
 for lang in ['en','zh']:
  docs=['# Jaemi Education','',('Practical learning, work and education guides for readers worldwide. Language, country and learning goal are separate; each guide states its jurisdiction. Many current procedure guides cover the UK; global methods and regional branches remain explicitly scoped. Written by Jaemi N.; official guidance supports procedural claims.'if lang=='en'else'畀想學新技能、搵下一步嘅讀者。語言、國家／地區同學習目標分開；每篇會講適用範圍。現時好多程序專頁以英國為主，通用方法同其他地區分支會清楚標示。作者Jaemi N.，程序資料以官方指引為來源。'),'']
  if open_courses():
   docs+=['## '+('Courses'if lang=='en'else'課程')]
   docs+=['- ['+('Life in the UK test'if lang=='en'else'Life in the UK 考試')+'](https://jaemispace.com/education/'+('zh/'if lang=='zh'else'')+'life-in-the-uk/): '+('Ten stories, one a day, each with a quiz and review. Free.'if lang=='en'else'10 個故事，每日一堂，每堂有小測同溫習。免費。')]
   docs+=['- ['+c['name'][lang=='en']+'](https://jaemispace.com'+urls[lang]+'): '+c['how'][lang=='en']+' '+c['can'][lang=='en']for c,urls in open_courses()]+['']
  if lesson_pages():
   docs+=['## '+('Free course lessons to read'if lang=='en'else'免費課堂（網頁版）')]
   for urls in lesson_pages():
    f=ROOT/urls[lang].strip('/')/'index.html';page=f.read_text()
    t=html.unescape(re.search(r'<title>(.*?)</title>',page,re.S).group(1)).split(' | ')[0].strip()
    d=html.unescape((re.search(r'<meta name="description" content="([^"]*)"',page)or[None,''])[1])
    docs.append('- ['+t+'](https://jaemispace.com'+urls[lang]+')'+(': '+d if d else''))
   docs.append('')
  tools=[('education/'+('zh/'if lang=='zh'else'')+'topics/school-and-family/grammar-school-finder/index.html')]
  tools=[t for t in tools if (ROOT/t).exists()]
  if tools:
   docs+=['## '+('Tools'if lang=='en'else'工具')]
   for t in tools:
    page=(ROOT/t).read_text();ti=html.unescape(re.search(r'<title>(.*?)</title>',page,re.S).group(1)).split(' | ')[0].strip()
    d=html.unescape((re.search(r'<meta name="description" content="([^"]*)"',page)or[None,''])[1])
    docs.append('- ['+ti+'](https://jaemispace.com/'+t.removesuffix('index.html')+')'+(': '+d if d else''))
   docs.append('')
  for category in plan['categories']:
   from hub_ux import CAREER
   docs+=['## '+(CAREER[lang] if category=='career-change' else plan['categories'][category][1 if lang=='zh'else 0])]
   for a in baseline['articles']:
    if a['lang']==lang and a['category']==category:docs.append('- ['+a['title']+']('+a['url']+')')
   for a in topics:
    if a['category']==category:docs.append('- ['+render(a['locales'][lang]['h1'],lang,claims)+']('+url_for(topic_path(a,lang))+'): '+render(a['locales'][lang]['lead'],lang,claims))
   docs.append('')
  path='education/'+('zh/'if lang=='zh'else'')+'llms.txt';staged[path]='\n'.join(docs).rstrip()+'\n';metadata[path]={'kind':'llms'}
 # Validate all internal target paths before a single article/hub write.
 for path,page in staged.items():
  if not path.endswith('.html'):continue
  for href in re.findall(r'href="((?:https://jaemispace.com)?/education/[^"#?]*)',page):
   rel=href.removeprefix('https://jaemispace.com').lstrip('/');target=rel+'index.html'if rel.endswith('/')else rel
   assert target in staged or(ROOT/target).exists(),'Missing internal target '+href+' in '+path
 for path,page in staged.items():p=ROOT/path;p.parent.mkdir(parents=True,exist_ok=True);p.write_text(page)
 rows=[{'path':p,'sha256':sha(text.encode()),**metadata[p]}for p,text in sorted(staged.items())]
 (DATA/'build-manifest.json').write_text(json.dumps({'base_commit':baseline['base_commit'],'status':'local generated output; no deployment/indexing proof','pages':rows},indent=2)+'\n')
 indexing=DATA/'INDEXING-REQUESTS.json'
 if not indexing.exists():indexing.write_text(json.dumps({'status':'pending; no Search Console, Bing or IndexNow action performed by builder','urls':[{'url':u,'google':'pending','bing':'pending','indexnow':'pending'}for u in sorted(new_urls)]},indent=2)+'\n')
 return rows

if __name__=='__main__':
 import sys
 if len(sys.argv)>1 and sys.argv[1]=='import':print('IMPORTED',import_packets(sys.argv[2:]),'topic sources')
 else:raise SystemExit('Run the existing full pipeline; build_remaining invokes this module last.')
