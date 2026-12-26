"""Reviewed practical guide refreshes. Called within the existing correction builder.
Source/output guards remain owned by build_corrections.py. No runtime API call.
"""
from pathlib import Path
import html,json,re,hashlib,math
HERE=Path(__file__).parent
DATA=json.loads((HERE/'deep-refreshes.json').read_text())
VALUES=json.loads((HERE/'deep-refresh-facts.json').read_text())['claims']
PAGES={a['path']:a for a in DATA['articles']}
assert sum(int(VALUES[k]['value'].replace(',',''))for k in ['nmc_evaluation_fee','nmc_cbt_fee','nmc_osce_fee','nmc_registration_fee'])==int(VALUES['nmc_total']['value'].replace(',','')),'NMCcomponents/total disagree'
def plain(s):return html.unescape(re.sub('<[^>]+>','',s)).strip()
def render(s):
 for k,v in VALUES.items():s=s.replace('{{'+k+'}}',v['value'])
 if '{{'in s:raise ValueError('Unresolved deep-refresh token')
 return s

def deep_refresh_modified(path):
 return PAGES[path]['modified']if path in PAGES else None

def deep_inner(a,oldbody=''):
 zh=a['lang']=='zh'
 facts=[[render(t)for t in row]for row in a['key_facts']]
 inner='<h2 id="facts">'+('重點'if zh else'Key facts')+'</h2><div class="deep-facts">'+''.join('<div><b>'+html.escape(k)+'</b><span>'+html.escape(v)+'</span></div>'for k,v in facts)+'</div>'
 for s in a['sections']:
  body=render(s['html'])
  if s['id']=='checklist':
   body=body.replace('<ul>','<div class="clb" data-k="jse_deep_'+a['topic']+'_'+a['lang']+'"><p class="s">'+('剔選只存喺呢個瀏覽器，唔會提交個人資料。'if zh else'Ticks stay in this browser; do not enter personal data.')+'</p><div class="pg"><i></i></div><ul>',1)
   body=re.sub(r'<li>(.*?)</li>',lambda m:'<li><label><input type="checkbox"><span>'+m.group(1)+'</span></label></li>',body,flags=re.S)
   body=body.replace('</ul>','</ul></div>',1)
  body=body.replace('<table>','<table class="gt">')
  inner+='<h2 id="'+s['id']+'">'+html.escape(s['title'])+'</h2>'+body
 inner+='<h2 id="glance">'+('付款前再對一次'if zh else'Before paying: at a glance')+'</h2><table class="gt"><tbody>'+''.join('<tr><th scope="row">'+html.escape(v)+'</th><td>'+html.escape(k)+'</td></tr>'for k,v in facts)+'</tbody></table>'
 inner+='<h2 id="faq">'+('常見問題'if zh else'Common questions')+'</h2><div class="faq">'+''.join('<details><summary>'+html.escape(render(q))+'</summary><p>'+html.escape(render(v))+'</p></details>'for q,v in a['faqs'])+'</div>'
 urls=list(dict.fromkeys(re.findall(r'href="(https://[^"]+)"',inner)));official=[u for u in urls if not u.startswith('https://jaemispace.com/')]
 inner+='<div class="src" id="sources"><b>'+('官方資料同操作入口'if zh else'Official guidance and action services')+'</b><ul>'+''.join('<li><a href="'+html.escape(u,quote=True)+'" target="_blank" rel="noopener noreferrer">'+html.escape(u.replace('https://',''))+'</a></li>'for u in official)+'</ul></div>'
 # Retain existing deep-link targets even where their former section was superseded.
 ids=set(re.findall(r'\bid="([^"]+)"',inner))
 for oldid in re.findall(r'\bid="([^"]+)"',oldbody):
  if oldid not in ids:inner+='<span class="legacy-anchor" id="'+html.escape(oldid,quote=True)+'" aria-hidden="true"></span>';ids.add(oldid)
 return inner,official

def deep_reading_time(path):
 a=PAGES[path];body,_=deep_inner(a)
 return max(3,math.ceil(len(plain(body))/400 if a['lang']=='zh'else len(plain(body).split())/200))

def apply_deep_refresh(page,path):
 if path not in PAGES:return page
 a=PAGES[path];zh=a['lang']=='zh';date=a['modified']
 start=page.index('<div class="abody">')+len('<div class="abody">');end=page.index('</div></div><p class="kk">',start)
 oldbody=page[start:end]
 if plain(re.search(r'<h1>(.*?)</h1>',page,re.S).group(1))not in {a['expected_original_h1'],a['title']}:raise ValueError('Unknown deep publisher heading: '+path)
 if hashlib.sha256(oldbody.encode()).hexdigest()not in a['expected_upstream_body_sha256']:raise ValueError('Unknown deep publisher body: '+path)
 inner,official=deep_inner(a,oldbody)
 page=page[:start]+inner+page[end:]
 toc='<ol>'+''.join('<li><a href="#'+s['id']+'">'+html.escape(s['title'])+'</a></li>'for s in [{'id':'facts','title':'重點'if zh else'Key facts'},*a['sections'],{'id':'glance','title':'付款前檢查'if zh else'Before paying'},{'id':'faq','title':'常見問題'if zh else'Common questions'},{'id':'sources','title':'官方來源'if zh else'Official sources'}])+'</ol>'
 page=re.sub(r'(<details class="tocm"><summary>.*?</summary>)<ol>.*?</ol>',lambda m:m.group(1)+toc,page,count=1,flags=re.S)
 page=re.sub(r'(<nav aria-label="(?:In this guide|本篇內容)"><b>.*?</b>)<ol>.*?</ol>',lambda m:m.group(1)+toc,page,count=1,flags=re.S)
 page=re.sub(r'<h1>.*?</h1>','<h1>'+html.escape(a['title'])+'</h1>',page,count=1,flags=re.S)
 page=re.sub(r'<p class="ul">.*?</p>','<p class="ul">'+html.escape(a.get('lead') or a['description'])+'</p>',page,count=1,flags=re.S)
 page=re.sub(r'<span aria-current="page">.*?</span>','<span aria-current="page">'+html.escape(a['title'])+'</span>',page,count=1,flags=re.S)
 page=re.sub(r'<span class="ok"[^>]*>.*?</span>','<span class="ok" data-editorial-refresh="20261219-v2" data-deep-refresh="20261219-v1">'+date+'</span>',page,count=1,flags=re.S)
 title=a.get('seo_title',a['title'])+' | Jaemi Education'
 page=re.sub(r'<title>.*?</title>','<title>'+html.escape(title)+'</title>',page,count=1,flags=re.S)
 page=re.sub(r'<meta name="description" content="[^"]*">','<meta name="description" content="'+html.escape(a['description'],quote=True)+'">',page,count=1)
 page=re.sub(r'<meta property="og:title" content="[^"]*">','<meta property="og:title" content="'+html.escape(a['title'],quote=True)+'">',page,count=1)
 page=re.sub(r'<meta property="og:description" content="[^"]*">','<meta property="og:description" content="'+html.escape(a['description'],quote=True)+'">',page,count=1)
 for key in ['og:image:alt','twitter:title','twitter:description','article:modified_time']:
  value=date if key=='article:modified_time'else a['description']if key.endswith('description')else a['title']
  page=re.sub(r'(<meta (?:name|property)="'+re.escape(key)+r'" content=")[^"]*(")',lambda m:m.group(1)+html.escape(value,quote=True)+m.group(2),page)
 def schema(m):
  o=json.loads(m.group(1))
  if '@graph'in o:o['@graph']=[g for g in o['@graph']if g.get('@type')!='HowTo']
  for x in o.get('@graph',[o]):
   if x.get('@type')=='Article':x.update(headline=a['title'],name=a['title'],description=a['description'],dateModified=date,citation=official)
   if x.get('@type')=='BreadcrumbList':
    for crumb in x.get('itemListElement',[]):
     if crumb.get('item')=='https://jaemispace.com/'+path.removesuffix('index.html'):crumb['name']=a['title']
   if x.get('@type')=='FAQPage':x['mainEntity']=[{'@type':'Question','name':render(q),'acceptedAnswer':{'@type':'Answer','text':render(v)}}for q,v in a['faqs']]
  return '<script type="application/ld+json">'+json.dumps(o,ensure_ascii=False)+'</script>'
 page=re.sub(r'<script type="application/ld\+json">(.*?)</script>',schema,page,flags=re.S)
 style='\n/* Deep practical guide layout; use the existing site palette and type. */\n.deep-facts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:16px 0 28px}.deep-facts>div{padding:16px;border:1px solid #D3DBF0;border-radius:14px;background:#F6F8FD}.deep-facts b,.deep-facts span{display:block}.deep-facts b{font-size:21px;line-height:1.3;margin-bottom:8px}.deep-facts span{font-size:15px;line-height:1.55}.abody a{overflow-wrap:anywhere}.abody table{width:100%;table-layout:fixed}.abody th,.abody td{overflow-wrap:anywhere}.legacy-anchor{display:block;scroll-margin-top:80px}@media(max-width:430px){.deep-facts{grid-template-columns:1fr}.abody .gt th,.abody .gt td{padding:10px 8px;font-size:15px}}\n'
 style+='\n.abody{overflow-wrap:anywhere}\n'
 page=page.replace('</style>',style+'</style>',1)
 if not re.search(r'<a[^>]+href="https://jaemispace.com/"',page):page=page.replace('</footer>','<p class="reader-return"><a href="https://jaemispace.com/" target="_blank" rel="noopener noreferrer">'+('Jaemi Space 主頁'if zh else'Jaemi Space home')+'</a></p></footer>',1)
 else:page=re.sub(r'<a([^>]*href="https://jaemispace.com/"[^>]*)>',lambda m:'<a'+re.sub(r'\s(?:target|rel)="[^"]*"','',m.group(1))+' target="_blank" rel="noopener noreferrer">',page)
 return page
