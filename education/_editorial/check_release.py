#!/usr/bin/env python3
"""Release gates for scope, FAQ parity, same-language links and executable syntax."""
from pathlib import Path
from html.parser import HTMLParser
import html,json,re,subprocess,sys,urllib.parse
HERE=Path(__file__).resolve().parent;ROOT=HERE.parents[1];EDU=ROOT/'education'
subprocess.run([sys.executable,str(HERE/'qa_fundamentals.py'),str(EDU)],check=True)
urls=re.findall(r'<loc>(.*?)</loc>',(EDU/'sitemap.xml').read_text());urls=[u for u in urls if u.startswith('https://jaemispace.com/education/')];assert len(urls)==108 and len(set(urls))==108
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
  visible=[(plain(q),plain(a))for q,a in re.findall(r'<details><summary>(.*?)</summary><p>(.*?)</p></details>',localised,re.S)]
  structured=[(plain(x['name']),plain(x['acceptedAnswer']['text']))for x in faq['mainEntity']]
  assert visible==structured,'Visible/schema FAQ mismatch '+path;faq_count+=len(visible)
 if '/topics/'in path and '<div class="abody">'in page:
  articles+=1;assert page.count('data-last-updated=')==1,'Expected one compact update date '+path
  assert 'class="editorial-history"'not in page,'Public change history is not allowed '+path
  body=page.split('<div class="abody">',1)[1].split('</div></div><p class="kk">',1)[0]
  internal=re.findall(r'<a[^>]+href="((?:https://jaemispace.com)?/education/[^"]+)"[^>]+target="_blank"',body)
  assert internal,'No contextual internal teaching link '+path
  assert any('/zh/'in u for u in internal)if'/zh/'in path else any('/zh/'not in u for u in internal),'No same-language teaching link '+path
assert articles==86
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
print(f'RELEASE GATES OK: {len(urls)} indexable URLs, {articles} compact guide update dates, {faq_count} visible/schema FAQ answers, {script_count} inline scripts, 3 API claims and member navigation syntax')
