#!/usr/bin/env python3
"""Independent output graph and exact registry gates, in addition to unchanged fundamentals."""
from pathlib import Path
import json,re,html,hashlib
import xml.etree.ElementTree as ET
from urllib.parse import urlsplit,parse_qs
from expansion import course_urls,ROOT,HERE,DATA,frozen_registry,load_topics,read,topic_path,url_for,validate_topic,validate_corpus,render,TOKEN,plain
baseline,plan=frozen_registry();topics=load_topics();claims=read(DATA/'claims.json')['claims'];validate_corpus(topics,plan,claims)
planned={(a['category'],a['slug'])for a in plan['articles']};assert {(a['category'],a['slug'])for a in topics}==planned
assert len({a['intent'].casefold().strip()for a in topics})==plan['expected_topics']
counts={c:baseline['category_counts'][c]+sum(a['category']==c for a in topics)for c in plan['categories']};assert sum(counts.values())==43+plan['expected_topics']and min(counts.values())>=10
urls={u for a in plan['articles']for u in a['urls']};assert len(urls)==plan['expected_new_urls']
actual_sitemap=set(re.findall('<loc>(.*?)</loc>',(ROOT/'education/sitemap.xml').read_text()));assert actual_sitemap==set(baseline['indexable_urls'])|set(baseline['non_education_sitemap_urls'])|urls|course_urls()and len([u for u in actual_sitemap-course_urls()if u.startswith('https://jaemispace.com/education/')])==plan['expected_total_urls']
sitemap_tree=ET.parse(ROOT/'education/sitemap.xml');ns={'s':'http://www.sitemaps.org/schemas/sitemap/0.9','x':'http://www.w3.org/1999/xhtml'}
xml_rows={row.find('s:loc',ns).text:row for row in sitemap_tree.getroot().findall('s:url',ns)}
assert len(sitemap_tree.getroot().findall('s:url',ns))==4+plan['expected_total_urls']+len(course_urls())and set(xml_rows)==actual_sitemap and len(xml_rows)==4+plan['expected_total_urls']+len(course_urls()),'XML sitemap scope/namespace mismatch'
for topic in topics:
 expected_alternates={'en':url_for(topic_path(topic,'en')),'zh-HK':url_for(topic_path(topic,'zh')),'x-default':url_for(topic_path(topic,'en'))}
 for lang in ['en','zh']:
  row=xml_rows[url_for(topic_path(topic,lang))];actual_alternates={e.attrib['hreflang']:e.attrib['href']for e in row.findall('x:link',ns)if e.attrib.get('rel')=='alternate'}
  assert actual_alternates==expected_alternates,'New sitemap locale pair incomplete'
index={a['url']:a for a in baseline['articles']};manifest=read(DATA/'build-manifest.json');hashes={r['path']:r['sha256']for r in manifest['pages']}
for row in manifest['pages']:assert hashlib.sha256((ROOT/row['path']).read_bytes()).hexdigest()==row['sha256'],'Output hash differs '+row['path']
for a in topics:
 validate_topic(a,plan,claims)
 for lang in ['en','zh']:
  path=topic_path(a,lang);url=url_for(path);p=ROOT/path;s=p.read_text();assert s.endswith('\n')
  graph=json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>',s,re.S)[1])['@graph'];article=next(x for x in graph if x['@type']=='Article');faq=next(x for x in graph if x['@type']=='FAQPage')
  revision=hashlib.sha256(json.dumps(claims,ensure_ascii=False,sort_keys=True).encode()).hexdigest()[:16]
  assert 'data-expansion-claims-revision="'+revision+'"'in s,'Stale fact-registry output'
  expected_faq=[(render(q['q'],lang,claims),render(q['a'],lang,claims))for q in a['locales'][lang]['faqs']]
  assert [(q['name'],q['acceptedAnswer']['text'])for q in faq['mainEntity']]==expected_faq,'Source/FAQ/schema disagreement'
  assert article['headline']==render(a['locales'][lang]['h1'],lang,claims)==plain(re.search(r'<h1[^>]*>(.*?)</h1>',s,re.S)[1])
  assert article['description']==render(a['locales'][lang]['description'],lang,claims)
  og=re.search(r'<meta property="og:image" content="([^"]+)"',s)[1];assert og==article['image']=='https://jaemispace.com/education/og/knowledge-guides-'+lang+'.png'
  assert (ROOT/og.removeprefix('https://jaemispace.com/')).exists()
  for name,key in [('article:published_time','datePublished'),('article:modified_time','dateModified')]:assert re.search(r'<meta property="'+name+r'" content="([^"]+)"',s)[1]==article[key]
  labels=read(DATA/'jurisdiction-labels.json');scope=re.search(r'<p class="scope">(.*?)</p>',s,re.S)[1]
  assert all(html.escape(labels[k][lang])in scope for k in a['jurisdiction']);assert article['spatialCoverage']==a['jurisdiction']
  top=''.join(re.findall(r'<header\b[^>]*class="top".*?</header>|<footer\b.*?</footer>',s,re.S))
  guest=[]
  for attrs,label in re.findall(r'<a(\s[^>]*?)>(.*?)</a>',top,re.S):
   if 'data-acct="guest"'in attrs or plain(label).strip().casefold()in {'sign in','join free','免費加入','登入','免費註冊','加入免費會員'}:
    href=html.unescape(re.search(r'href="([^"]+)"',attrs)[1]);target=urlsplit(href);params=parse_qs(target.query)
    assert target.path==('/member/zh/'if lang=='zh'else'/member/')and params=={'next':[url],'return':[url]},'Ordinary membership nav must retain current article'
    assert target.fragment in {'','login'};guest.append(href)
  assert len(guest)==4,'Expected four generic header/footer membership links'
  assert article['author']['@type']=='Person'and article['author']['name']=='Jaemi N.'and article['publisher']['@type']=='Organization'
  assert ('作者：Jaemi N.'if lang=='zh'else'By Jaemi N.')in s
  assert article['dateModified']==re.search(r'data-last-updated="([^"]+)"',s)[1]
  teaching=s.split('<div class="abody">',1)[1].split('<h2 id="related">',1)[0]
  expected_teaching=render(a['locales'][lang]['body_html'],lang,claims,True)
  hrefs=lambda text:[html.unescape(u)for u in re.findall(r'<a\b[^>]*href="([^"]+)"',text)]
  assert hrefs(teaching)==hrefs(expected_teaching),'Source/rendered body href identity mismatch'
  visible=lambda text:re.sub(r'\s+',' ',plain(text)).strip()
  assert visible(teaching)==visible(expected_teaching),'Source/rendered practical wording mismatch'
  actual_related=s.split('<h2 id="related">',1)[1].split('<h2 id="faq">',1)[0]
  expected_related=['/education/'+('zh/'if lang=='zh'else'')+r['path']for r in a['locales'][lang]['related']]
  assert hrefs(actual_related)==expected_related,'Source/rendered related href mismatch'
  outlinks={html.unescape(u).split('#')[0].split('?')[0]for u in re.findall(r'href="((?:https://jaemispace.com)?/education/[^"]+)"',teaching+s.split('<h2 id="faq">',1)[1].split('</section>',1)[0])if re.search(r'/topics/[^/]+/[^/]+/',u)}
  outlinks={u for u in outlinks if u.removeprefix('https://jaemispace.com')!=url.removeprefix('https://jaemispace.com')}
  assert len(outlinks)>=3,'Rendered body lost teaching links'
  assert all(('/zh/'in u if lang=='zh'else'/zh/'not in u)for u in outlinks),'Rendered body teaching link has wrong locale'
  for u in outlinks:
   target=u.removeprefix('https://jaemispace.com').lstrip('/');assert (ROOT/(target+'index.html'if target.endswith('/')else target)).exists(),'Missing rendered teaching target'
  assert s.count('data-last-updated=')==1 and not re.search(r'<[^>]+class="[^"]*\beditorial-history\b',s)
  for language,target in [('en',url_for(topic_path(a,'en'))),('zh-HK',url_for(topic_path(a,'zh'))),('x-default',url_for(topic_path(a,'en')))]:assert '<link rel="alternate" hreflang="'+language+'" href="'+target+'"'in s
  prefix='education/'+('zh/'if lang=='zh'else'')+'topics/'
  hubs=[ROOT/(prefix+'index.html'),ROOT/(prefix+a['category']+'/index.html')]
  for hub in hubs:
   hs=hub.read_text();assert ('href="'+url.removeprefix('https://jaemispace.com')+'"')in hs,'Orphan at '+str(hub)
   hg=json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>',hs,re.S)[1]);coll=next(x for x in hg.get('@graph',[hg])if x['@type']=='CollectionPage');assert any(i['url']==url for i in coll['mainEntity']['itemListElement'])
  assert len(hubs)==2 and len({str(h)for h in hubs})==2
  assert url in(ROOT/('education/'+('zh/'if lang=='zh'else'')+'llms.txt')).read_text()
  for source in a['sources']:assert html.escape(source['url'],quote=True)in s
# Practical content must precede promotion/disclaimers in every locale/category hub.
for lang in ['en','zh']:
 prefix='education/'+('zh/'if lang=='zh'else'')+'topics/'
 for tail in ['']+[c+'/'for c in plan['categories']]:
  path=prefix+tail+'index.html';s=(ROOT/path).read_text();main=re.search(r'<main\b.*?</main>',s,re.S)[0]
  assert main.count('data-expansion-list="true"')==1,'Expected one content-first hub marker: '+path
  start=main.index('data-expansion-list="true"');cta=main.index('<div class="cta">');disclaimer=main.index('<p class="note">')
  assert start<cta<disclaimer,'Hub content must precede course CTA and disclaimer: '+path
  cards=list(re.finditer(r'<a\b[^>]*class="[^"]*\bac\b[^>]*>',main))
  assert cards and all(m.start()<cta for m in cards),'Guide cards appear after promotion: '+path
  if tail=='career-change/':
   groups=read(DATA/'career-groups.json');assert [g['id']for g in groups]==['application','industry','pay']
   assert len({slug for g in groups for slug in g['slugs']})==counts['career-change']
   visible=[]
   for g in groups:
    block=re.search(r'<section data-career-group="'+g['id']+r'">(.*?)</section>',main,re.S);assert block,'Missing career task group'
    assert '<h2 id="career-'+g['id']+'">'+html.escape(g['title'][lang])+'</h2>'in block[1]
    actual=re.findall(r'<a\b[^>]*class="ac [^"]*"[^>]*href="([^"]+)"',block[1]);expected=['/education/'+('zh/'if lang=='zh'else'')+'topics/career-change/'+slug+'/'for slug in g['slugs']]
    assert actual==expected,'Career task group cards differ';visible+=actual
   graph=json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>',s,re.S)[1]);coll=next(x for x in graph['@graph']if x['@type']=='CollectionPage')
   assert [x['url']for x in coll['mainEntity']['itemListElement']]==['https://jaemispace.com'+u for u in visible],'Career visible/schema order mismatch'
  if not tail:
   editorial='<p class="kk">'+('我哋點樣寫指南'if lang=='zh'else'How we write our guides')+'</p>'
   more='<p class="kk">'+('更多指南'if lang=='zh'else'More guides')+'</p>'
   assert main.index(more)<start<main.index(editorial)<cta,'Global content must precede editorial explanation and course CTA'

# Global search result cards and its literal data index must remain aligned and complete.
for lang in ['en','zh']:
 p=ROOT/('education/'+('zh/'if lang=='zh'else'')+'topics/index.html');s=p.read_text();m=re.search(r'\bI=(\[.*?\])(?=,cs=)',s,re.S);assert m;records=json.loads(m[1]);assert len(records)==44+plan['expected_topics'] and sum(r.get('tool')=='grammar-school-finder' for r in records)==1,'Search index must contain every article intent plus the Grammar School Finder tool'
 assert all(any(a['slug'].replace('-',' ')in r['q']for r in records)for a in topics)
 assert not re.search(r'\d+\s*(?:free )?guides|\d+\s*篇',plain(re.sub(r'<(script|style)\b.*?</\1>','',s,flags=re.S))) and 'data-last-updated=' not in s,'Hub must not show a guide count or a hub-wide update date'
print('EXPANSION GATES OK: exact108+%d=%dURLs;%darticlepages;7categories>=10;'%(plan['expected_new_urls'],plan['expected_total_urls'],plan['expected_article_pages'])+'author/claim/locale/schema/2hubinlinks+3bodyoutlinks/search/llms')
