#!/usr/bin/env python3
"""Release gates for scope, FAQ parity, same-language links and executable syntax."""
from pathlib import Path
from html.parser import HTMLParser
import html,json,re,subprocess,sys,urllib.parse
HERE=Path(__file__).resolve().parent;ROOT=HERE.parents[1];EDU=ROOT/'education'
subprocess.run([sys.executable,str(HERE/'qa_fundamentals.py'),str(EDU)],check=True)
urls=re.findall(r'<loc>(.*?)</loc>',(EDU/'sitemap.xml').read_text());urls=[u for u in urls if u.startswith('https://jaemispace.com/education/')];from expansion import frozen_registry,course_urls
urls=[u for u in urls if u not in course_urls()] # course pages have their own checks (check_course_shell.py, check_course_text.py)
baseline,plan=frozen_registry();expected_urls=set(baseline['indexable_urls'])|{u for a in plan['articles']for u in a['urls']}
N=plan['expected_total_urls'];assert len(expected_urls)==N and len(urls)==N and len(set(urls))==N and set(urls)==expected_urls,'Exact baseline plus planned coverage required'
plain=lambda s:re.sub(r'\s+',' ',html.unescape(re.sub('<[^>]+>','',s))).strip();articles=0;faq_count=0;script_count=0
for url in urls:
 path=url.replace('https://jaemispace.com/','')+'index.html';p=ROOT/path;page=p.read_text()
 assert re.search(r'<a[^>]+href="https://jaemispace.com/"',page),'Missing main-site return '+path
 assert not any(x in page for x in ['另開分頁','opens a new tab','opens in a new tab','Update history','更新紀錄']),'Unwanted public presentation text '+path
 assert '{{'not in page,'Unresolved content token '+path
 for source in re.findall(r'<script([^>]*)>(.*?)</script>',page,re.S):
  attributes,code=source
  if not code.strip()or'application/ld+json'in attributes:continue
  result=subprocess.run(['node','--input-type=module','--check'],input=code,capture_output=True,text=True)
  assert result.returncode==0,path+' JS syntax: '+result.stderr;script_count+=1
 graph=[]
 for raw in re.findall(r'<script type="application/ld\+json">(.*?)</script>',page,re.S):
  obj=json.loads(raw);graph+=obj.get('@graph',[obj])
 faq=next((x for x in graph if x.get('@type')=='FAQPage'),None)
 if faq:
  other='en'if'/zh/'in path else'zh'
  localised=re.sub(r'<span data-l="'+other+r'">.*?</span>','',page,flags=re.S)
  faq_region=localised
  if 'data-expansion-topic='in page:
   faq_match=re.search(r'<div class="faq">(.*?)</div>',localised,re.S);assert faq_match,'Missing generated FAQ region';faq_region=faq_match[1]
  visible=[(plain(q),plain(a))for q,a in re.findall(r'<details><summary>(.*?)</summary><p>(.*?)</p></details>',faq_region,re.S)]
  structured=[(plain(x['name']),plain(x['acceptedAnswer']['text']))for x in faq['mainEntity']]
  assert visible==structured,'Visible/schema FAQ mismatch '+path;faq_count+=len(visible)
 if '/topics/'in path and '<div class="abody">'in page:
  articles+=1;assert page.count('data-last-updated=')==1,'Expected one compact update date '+path
  assert 'class="editorial-history"'not in page,'Public change history is not allowed '+path
  body=page.split('<div class="abody">',1)[1].split('</div></div><p class="kk">',1)[0]
  internal=re.findall(r'<a[^>]+href="((?:https://jaemispace.com)?/education/[^"]+)"[^>]+target="_blank"',body)
  assert internal,'No contextual internal teaching link '+path
  assert any('/zh/'in u for u in internal)if'/zh/'in path else any('/zh/'not in u for u in internal),'No same-language teaching link '+path
assert articles==plan['expected_article_pages'],'86originalarticlepages+78newlocalearticlepages mustremain'
subprocess.run([sys.executable,str(HERE/'check_expansion.py')],check=True)
subprocess.run([sys.executable,str(HERE/'check_article_identity.py')],check=True)
for path in ['education/index.html','education/zh/index.html']:
 page=(ROOT/path).read_text()
 assert 'practicalTasks'not in page and 'task-chooser'not in page,'Removed question block must not return'
 assert 'aria-label="Course facts"'not in page,'Course facts must not be a platform-wide banner'
 assert page.index('id="course"')<page.index('id="guides"')<page.index('<section class="mission"'),'Show courses and knowledge before mission'
 assert '一世記得'not in page and 'Needed for settlement and citizenship.'not in page,'Avoid unsupported universal claims'
 desc=re.search(r'<meta name="description" content="([^"]+)"',page).group(1)
 og=re.search(r'<meta property="og:description" content="([^"]+)"',page).group(1)
 assert desc==og,'Homepage and share-preview descriptions disagree'
 assert 'id="next-course"'in page,'Course vote needs its own direct target'
 for href,label in re.findall(r'<a[^>]+href="([^"]+)"[^>]*>(.*?)</a>',page,re.S):
  if 'Vote for the next course'in label or '下一個課程投票'in label or '投票揀下一個課程'in label:assert href=='#next-course','Course vote link lands at wrong section'
 assert 'come up again and again'not in page and '考試成日問'not in page,'Unsupported question-frequency claim'

for f in ['member/account.js','member/return.js']:
 r=subprocess.run(['node','--input-type=module','--check'],input=(ROOT/f).read_text(),capture_output=True,text=True);assert r.returncode==0,r.stderr
for lang in ['','zh/']:
 page=(ROOT/('member/'+lang+'index.html')).read_text();assert page.count('data-member-cancel')==1
 assert 'auth-cancel-top'not in page,'Cancel must not appear in the page header'
 assert page.index('id="cancel"')>max(page.rindex('</form>'),page.index('id="done"')),'Cancel belongs below the authentication content'
 for attributes,code in re.findall(r'<script([^>]*)>(.*?)</script>',page,re.S):
  if code.strip()and'application/ld+json'not in attributes:
   r=subprocess.run(['node','--input-type=module','--check'],input=code,capture_output=True,text=True);assert r.returncode==0,r.stderr
snapshot=json.loads((EDU/'data/facts.v1.json').read_text());assert snapshot['schemaVersion']=='1.0'and len(snapshot['claims'])==3
assert len(snapshot['watchedPolicies'])==3
for a in json.loads((HERE/'articles.json').read_text())['articles']:
 assert ('data-facts-revision="'+snapshot['revision']+'"')in(ROOT/a['path']).read_text(),'API/article revision mismatch'
assert all(c['source'].startswith('https://')and c['verified_on']and c['jurisdiction']and c['applicability']for c in snapshot['claims'])
# Dates: sitemap lastmod must equal the page's own JSON-LD dateModified (articles' visible date is checked against it in check_expansion).
date_rows=0
for u,lm in re.findall(r'<loc>(https://jaemispace\.com/[^<]*)</loc><lastmod>([^<]+)</lastmod>',(EDU/'sitemap.xml').read_text()):
 f=ROOT/(u.removeprefix('https://jaemispace.com/')+'index.html')
 if not f.exists():continue
 page=f.read_text();declared=set(re.findall(r'"dateModified":\s*"(\d{4}-\d{2}-\d{2})',page))
 assert len(declared)<=1,'Page declares more than one modified date: '+u+' '+str(sorted(declared))
 assert not declared or declared=={lm},'Sitemap lastmod '+lm+' differs from page date '+str(sorted(declared))+': '+u
 date_rows+=bool(declared)
print(f'RELEASE GATES OK: {len(urls)} indexable URLs, {articles} compact guide update dates, {faq_count} visible/schema FAQ answers, {script_count} inline scripts, 3 API claims, member navigation syntax and {date_rows} sitemap/page dates in agreement')
# Dated examples must expire: once a listed date passes, the release gate fails until the text is removed or updated.
import datetime
today=datetime.date.today();expiring=json.loads((HERE/'expiring-examples.json').read_text())
for e in expiring:
 page=(ROOT/e['path']).read_text()
 if today>=datetime.date.fromisoformat(e['expires_on']):assert e['contains']not in page,'Expired dated example still live: '+e['path']+' ('+e['why']+')'
 else:assert e['contains']in page,'Expiry register entry no longer matches the page: '+e['path']
print('DATED EXAMPLES OK:',len(expiring),'registered; next expiry',min(e['expires_on']for e in expiring))
