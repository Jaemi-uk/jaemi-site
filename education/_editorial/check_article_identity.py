"""Exact baseline86 + explicit224 Article identity and four membership-return links."""
import re,json,html
from urllib.parse import urlsplit,parse_qs
from expansion import ROOT,frozen_registry
baseline,plan=frozen_registry();urls=[a['url']for a in baseline['articles']]+[u for a in plan['articles']for u in a['urls']]
assert len(urls)==len(set(urls))==plan['expected_article_pages']
for url in urls:
 p=ROOT/(url.removeprefix('https://jaemispace.com/')+'index.html');s=p.read_text();zh='/zh/'in url;graph=[]
 for raw in re.findall(r'<script type="application/ld\+json">(.*?)</script>',s,re.S):
  o=json.loads(raw);graph.extend(o.get('@graph',[o]))
 a=next(x for x in graph if x.get('@type')=='Article');assert a['author']=={'@type':'Person','name':'Jaemi N.','location':{'@type':'Place','name':'UK'}},p
 assert a['publisher']['@type']=='Organization'and a['publisher']['@id']=='https://jaemispace.com/education/#org',p
 assert len(re.findall(r'<span[^>]*>\s*(?:By |作者：)Jaemi N\.</span>',s))==1,'Expected one visible article byline '+str(p)
 top=''.join(re.findall(r'<header\b[^>]*class="top".*?</header>|<footer\b.*?</footer>',s,re.S));found=[]
 for attrs,label in re.findall(r'<a(\s[^>]*?)>(.*?)</a>',top,re.S):
  label=html.unescape(re.sub('<[^>]+>','',label)).strip().casefold()
  if label not in {'sign in','join free','免費加入','登入','免費註冊','加入免費會員'}:continue
  href=html.unescape(re.search(r'href="([^"]+)"',attrs)[1]);u=urlsplit(href);assert u.path==('/member/zh/'if zh else'/member/')and parse_qs(u.query)=={'next':[url],'return':[url]},p
  assert u.fragment in {'','login'};found.append(u.fragment)
 assert len(found)==4 and found.count('login')==2,p
print('ARTICLE IDENTITY PASS: all %d Person/visible-author/publisher +%d generic current-article membership links'%(len(urls),4*len(urls)))
