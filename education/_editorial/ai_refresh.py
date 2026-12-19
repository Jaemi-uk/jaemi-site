"""Scoped, source-owned AI guide refresh. Called by the existing guarded builders.

The owning template and output guards remain in build_corrections.py. Unknown
source titles/markup fail here rather than silently replacing publisher changes.
No browser request, external service or authentication happens during a build.
"""
from pathlib import Path
import html,json,math,re,hashlib
from html.parser import HTMLParser

HERE=Path(__file__).resolve().parent
DATA=json.loads((HERE/'ai-refresh.json').read_text())
ARTICLES={a['target_path']:a for a in DATA['articles']}
VERSION='20261219-ai-v1'

def plain(s):
 return html.unescape(re.sub('<[^>]+>','',s)).strip()

def inline(s):
 links=[]
 def protect(m):
  links.append(m.group());return '\x00LINK'+str(len(links)-1)+'\x00'
 s=re.sub(r'<a\b[^>]*>.*?</a>',protect,s,flags=re.S)
 s=html.escape(s,quote=False)
 s=re.sub(r'\*\*(.+?)\*\*',r'<strong>\1</strong>',s)
 for i,v in enumerate(links):s=s.replace('\x00LINK'+str(i)+'\x00',v)
 return s

def render(md,prompt_id=False,zh=False):
 lines=md.strip().splitlines();out=[];i=0;prompt_added=False
 while i<len(lines):
  line=lines[i]
  if not line.strip():i+=1;continue
  if line.startswith('|'):
   rows=[]
   while i<len(lines)and lines[i].startswith('|'):rows.append(lines[i]);i+=1
   if len(rows)<2:raise ValueError('Incomplete Markdown table')
   columns=[v.strip()for v in rows[0].strip('|').split('|')]
   cells=[]
   for row in rows[2:]:
    values=[v.strip()for v in row.strip('|').split('|')]
    if len(values)!=len(columns):raise ValueError('Table column mismatch')
    cells.append('<tr>'+''.join('<td>'+inline(v)+'</td>'for v in values)+'</tr>')
   out.append('<div class="ai-table" tabindex="0" aria-label="'+('資料表'if zh else'Data table')+'"><table class="gt"><thead><tr>'+''.join('<th scope="col">'+inline(v)+'</th>'for v in columns)+'</tr></thead><tbody>'+''.join(cells)+'</tbody></table></div>');continue
  if line.startswith('> '):
   block=[]
   while i<len(lines)and lines[i].startswith('> '):block.append(lines[i][2:]);i+=1
   anchor=' id="prompts"'if prompt_id and not prompt_added else'';prompt_added=True
   out.append('<blockquote class="ai-prompt"'+anchor+'>'+inline('\n'.join(block))+'</blockquote>');continue
  ordered=bool(re.match(r'\d+\. ',line))
  if line.startswith('- ')or ordered:
   tag='ol'if ordered else'ul';items=[]
   while i<len(lines)and(bool(re.match(r'\d+\. ',lines[i]))if ordered else lines[i].startswith('- ')):
    value=re.sub(r'^\d+\. ','',lines[i])if ordered else lines[i][2:]
    items.append('<li>'+inline(value)+'</li>');i+=1
   out.append('<'+tag+'>'+''.join(items)+'</'+tag+'>');continue
  if line.startswith('#'):raise ValueError('Unexpected nested Markdown heading')
  paragraph=[line];i+=1
  while i<len(lines)and lines[i].strip()and not re.match(r'^(#|\||>|- |\d+\. )',lines[i]):paragraph.append(lines[i]);i+=1
  out.append('<p>'+inline(' '.join(paragraph))+'</p>')
 return '\n'.join(out)

def sections(a):
 chunks=re.split(r'^## ',a['body_markdown'],flags=re.M)
 intro=re.sub(r'^# .*?\n','',chunks[0],count=1).strip()
 sections=[]
 for block in chunks[1:]:
  heading,body=block.split('\n',1)
  sections.append((heading,body.strip()))
 return intro,sections

def inner(a):
 zh=a['locale']=='zh-HK';is_verify=a['id']=='chatgpt-search-verify-live-information'
 intro,parts=sections(a)
 out=['<h2 id="facts">'+('重點'if zh else'Key facts')+'</h2><span id="glance" aria-hidden="true"></span><div class="facts ai-facts">']
 out+=['<div><b>'+html.escape(f['value'])+'</b><span>'+html.escape(f['label'])+'</span></div>'for f in a['key_facts']];out.append('</div>')
 out.append('<h2 id="who">'+('今次會做到乜'if zh else'What you will do')+'</h2>'+render(intro,zh=zh))
 numeric_ids=['steps','claims','start','example','verify','finish']if is_verify else['steps','practice','prompts','example','scenario','real']
 toc=[('facts','重點'if zh else'Key facts'),('who','今次會做到乜'if zh else'What you will do')]
 checklist=[]
 number=0
 for heading,body in parts:
  # The compact update badge is generated once by common.py; source dates stay private.
  body=re.sub(r'\n+(?:Updated 19 December 2026|更新日期：2026年12月19日)\s*$','',body)
  if heading in ['Official sources','官方來源','Quick questions','常見問題']:continue
  if heading in ['Completion check','完成前剔一次']:
   checklist=[line[6:]for line in body.splitlines()if line.startswith('- [ ] ')];continue
  if re.match(r'^\d+\.',heading):
   id_=numeric_ids[number];number+=1
   if id_ in ['steps','prompts','example']:toc.append((id_,heading))
  elif heading in ['If you get stuck','卡住咗可以點？']:id_='mistakes';toc.append((id_,heading))
  else:raise ValueError('Unexpected AI content section: '+heading)
  out.append('<h2 id="'+id_+'">'+html.escape(heading)+'</h2>'+render(body,prompt_id=is_verify and id_=='start',zh=zh))
 if number!=6 or not checklist:raise ValueError('Incomplete AI task sections/checklist')
 if is_verify:toc.insert(3,('prompts','提示範本'if zh else'Prompt to use'))
 if len(a['faq'])!=4:raise ValueError('Expected4reviewed FAQpairs per guide')
 out.append('<h2 id="faq">'+('常見問題'if zh else'Common questions')+'</h2><div class="faq">'+''.join('<details><summary>'+html.escape(f['question'])+'</summary><p>'+html.escape(f['answer'])+'</p></details>'for f in a['faq'])+'</div>')
 out.append('<h2 id="checklist">'+('完成前剔一次'if zh else'Completion check')+'</h2><div class="clb" data-k="jse_cl_'+VERSION+'_'+a['id']+'_'+a['lang']+'"><p class="s">'+('剔選只留喺呢個瀏覽器，唔會提交資料。'if zh else'Ticks stay in this browser; this checklist does not submit data.')+'</p><div class="pg"><i></i></div><ul>'+''.join('<li><label><input type="checkbox"><span>'+html.escape(v)+'</span></label></li>'for v in checklist)+'</ul></div>')
 source_rows=[s for s in DATA['sources']if s['id']in a['source_ids']]
 out.append('<div class="src" id="sources"><b>'+('官方說明同操作入口'if zh else'Official help and action links')+'</b><ul>'+''.join('<li><a href="'+html.escape(s['url'],quote=True)+'" target="_blank" rel="noopener noreferrer">'+html.escape(s['url'].replace('https://',''))+'</a></li>'for s in source_rows)+'</ul></div>')
 toc.extend([('faq','常見問題'if zh else'Common questions'),('checklist','完成檢查'if zh else'Completion check'),('sources','官方來源'if zh else'Official sources')])
 result='\n'.join(out)
 # Match owning correction builder's read-time calculation exactly.
 minutes=max(3,math.ceil(len(plain(result))/400 if zh else len(plain(result).split())/200))
 return result,toc,minutes

RENDERED={path:inner(a)for path,a in ARTICLES.items()}
# Daily tasks retain their own ten prompts, with canonical FAQ content in one source.
DAILY=json.loads((HERE/'daily-ai-refresh.json').read_text())
for a in DAILY['articles']:
 body=a['body_html'].replace('{{FAQ}}','<h2 id="faq">'+('常見問題'if a['lang']=='zh'else'Common questions')+'</h2><div class="faq">'+''.join('<details><summary>'+html.escape(f['question'])+'</summary><p>'+html.escape(f['answer'])+'</p></details>'for f in a['faq'])+'</div>')
 if '{{'in body:raise ValueError('Unresolved daily AI source token')
 minutes=max(3,math.ceil(len(plain(body))/400 if a['lang']=='zh'else len(plain(body).split())/200))
 ARTICLES[a['target_path']]=a;RENDERED[a['target_path']]=(body,a['toc'],minutes)
# Related labels are shared across the two guarded owning builders.
from deep_refresh import PAGES as DEEP_PAGES,deep_reading_time
LABELS={**ARTICLES,**{p:{**a,'target_path':p}for p,a in DEEP_PAGES.items()}}
LABEL_MINUTES={**{p:v[2]for p,v in RENDERED.items()},**{p:deep_reading_time(p)for p in DEEP_PAGES}}
LINK_PATTERN=r'<a\b[^>]*href="(?P<href>(?:https://jaemispace\.com)?/(?:'+('|'.join(re.escape(p.removesuffix('index.html'))for p in LABELS))+r'))"[^>]*>.*?</a>'


def related_labels(page):
 def card(m):
  anchor=m.group();path=m.group('href').removeprefix('https://jaemispace.com/').lstrip('/')+'index.html'
  a=LABELS.get(path)
  if not a:return anchor
  title=html.escape(a['title']);description=html.escape(a['description']);minutes=LABEL_MINUTES[path]
  # Existing publishers use class ac+ab cards. Other anchor types keep their context.
  if re.search(r'class="ac(?:\s|\")',anchor)and'<div class="ab">'in anchor:
   anchor,n=re.subn(r'(<div class="ab"><em>.*?</em>)<b>.*?</b><span>.*?</span><i>.*?</i>',lambda x:x.group(1)+'<b>'+title+'</b><span>'+description+'</span><i>'+str(minutes)+(' 分鐘讀完 →'if a['lang']=='zh'else' min read →')+'</i>',anchor,count=1,flags=re.S)
   if n!=1:raise ValueError('Unknown related-card markup: '+path)
  elif 'data-l="'in anchor and '<b>'in anchor:
   def local_title(m):
    lang=m.group(1);localpath=path.replace('education/zh/','education/')
    if lang=='zh':localpath=localpath.replace('education/','education/zh/',1)
    entry=LABELS.get(localpath)
    return '<span data-l="'+lang+'">'+html.escape(entry['title'])+'</span>'if entry else m.group()
   anchor=re.sub(r'(<b>)(.*?)(</b>)',lambda m:m.group(1)+re.sub(r'<span data-l="(zh|en)">.*?</span>',local_title,m.group(2),flags=re.S)+m.group(3),anchor,count=1,flags=re.S)
  elif plain(anchor)in set(a.get('related_title_aliases',[a['expected_original_h1']])):
   anchor=re.sub(r'(?<=>).*?(?=</a>)',title,anchor,count=1,flags=re.S)
  return anchor
 page=re.sub(LINK_PATTERN,card,page,flags=re.S)
 # Collection JSON-LD must use the same reviewed title as its visible cards.
 by_url={'https://jaemispace.com/'+p.removesuffix('index.html'):a for p,a in LABELS.items()}
 def list_schema(m):
  obj=json.loads(m.group(1));changed=[False]
  def walk(node):
   if isinstance(node,dict):
    if node.get('@type')=='ListItem'and node.get('url')in by_url:
     title=by_url[node['url']]['title']
     if node.get('name')!=title:node['name']=title;changed[0]=True
    for value in node.values():walk(value)
   elif isinstance(node,list):
    for value in node:walk(value)
  walk(obj)
  return '<script type="application/ld+json">'+json.dumps(obj,ensure_ascii=False)+'</script>'if changed[0]else m.group()
 page=re.sub(r'<script type="application/ld\+json">(.*?)</script>',list_schema,page,flags=re.S)
 # Hub search is positional: retain every original card position and change only
 # records whose corresponding destination is one of the ten reviewed guides.
 if 'id="sra"'in page:
  class SearchCards(HTMLParser):
   def __init__(self):super().__init__();self.level=0;self.links=[]
   def handle_starttag(self,tag,attrs):
    a=dict(attrs)
    if tag=='div':
     if self.level:self.level+=1
     elif a.get('id')=='sra':self.level=1
    if self.level and tag=='a'and'ac'in a.get('class','').split():self.links.append(a['href'])
   def handle_endtag(self,tag):
    if tag=='div'and self.level:self.level-=1
  parser=SearchCards();parser.feed(page)
  pattern=r',I=(\[.*?\]),cs=document\.querySelectorAll\("#sra \.ac"\)'
  m=re.search(pattern,page,re.S)
  if not m:raise ValueError('Unknown hub search-index wrapper')
  entries=json.loads(m.group(1))
  if len(entries)!=len(parser.links):raise ValueError('Hub search/card position mismatch')
  for entry,href in zip(entries,parser.links):
   a=LABELS.get(href.lstrip('/')+'index.html')
   if a:entry.update(t=a['title'],q=(a['title']+' '+a['description']).lower())
  page=page[:m.start(1)]+json.dumps(entries,ensure_ascii=False)+page[m.end(1):]
 return page


def refresh_ai(page,path,modified_date):
 a=ARTICLES.get(path)
 if not a:return related_labels(page)
 zh=a['lang']=='zh';text,title,description=page,a['title'],a['description'];inner_html,toc,minutes=RENDERED[path]
 m=re.search(r'<h1>(.*?)</h1>',page,re.S)
 if not m or plain(m.group(1))not in {a['expected_original_h1'],title}:raise ValueError('Unknown AI publisher heading: '+path)
 if page.count('<div class="abody">')!=1:raise ValueError('Unknown AI article wrapper: '+path)
 start=page.index('<div class="abody">')+len('<div class="abody">');end=page.index('</div></div><p class="kk">',start)
 incoming=page[start:end]
 if hashlib.sha256(incoming.encode()).hexdigest()!=a['expected_upstream_body_sha256']and incoming!=inner_html:raise ValueError('Unknown AI publisher body: '+path)
 page=page[:start]+inner_html+page[end:]
 page=re.sub(r'<h1>.*?</h1>','<h1>'+html.escape(title)+'</h1>',page,count=1,flags=re.S)
 page,n=re.subn(r'<span aria-current="page">.*?</span>','<span aria-current="page">'+html.escape(title)+'</span>',page,count=1,flags=re.S);assert n==1
 page,n=re.subn(r'<p class="ul">.*?</p>','<p class="ul">'+html.escape(description)+'</p>',page,count=1,flags=re.S);assert n==1
 page=re.sub(r'<title>.*?</title>','<title>'+html.escape(title)+' | Jaemi Education</title>',page,count=1,flags=re.S)
 for attr in ['description','og:title','og:description','og:image:alt','twitter:title','twitter:description']:
  value=title if attr.endswith('title')or attr.endswith('alt')else description
  page=re.sub(r'(<meta (?:name|property)="'+re.escape(attr)+r'" content=")[^"]*(")',lambda m:m.group(1)+html.escape(value,quote=True)+m.group(2),page)
 page=re.sub(r'(<meta property="article:modified_time" content=")[^"]*(")',lambda m:m.group(1)+modified_date+m.group(2),page)
 page=re.sub(r'<span>⏱.*?</span>','<span>⏱ '+str(minutes)+(' 分鐘讀完'if zh else' min read')+'</span>',page,count=1,flags=re.S)
 page,n=re.subn(r'<span class="ok"[^>]*>.*?</span>','<span class="ok" data-editorial-refresh="20261219-v2" data-ai-refresh="'+VERSION+'">'+html.escape(modified_date)+'</span>',page,count=1,flags=re.S);assert n==1
 toc_html='<ol>'+''.join('<li><a href="#'+i+'">'+html.escape(label)+'</a></li>'for i,label in toc)+'</ol>'
 page,n=re.subn(r'(<details class="tocm"><summary>.*?</summary>)<ol>.*?</ol>',lambda m:m.group(1)+toc_html,page,count=1,flags=re.S);assert n==1
 page,n=re.subn(r'(<nav aria-label="(?:In this guide|本篇內容)"><b>.*?</b>)<ol>.*?</ol>',lambda m:m.group(1)+toc_html,page,count=1,flags=re.S);assert n==1
 external=list(dict.fromkeys(re.findall(r'href="(https://[^"]+)"',inner_html)))
 def schema(m):
  o=json.loads(m.group(1))
  if '@graph'in o:o['@graph']=[g for g in o['@graph']if g.get('@type')!='HowTo']
  for item in o.get('@graph',[o]):
   if item.get('@type')=='Article':item.update(headline=title,name=title,description=description,dateModified=modified_date,timeRequired='PT'+str(minutes)+'M',citation=external,keywords=a['keywords'])
   if item.get('@type')=='FAQPage':item['mainEntity']=[{'@type':'Question','name':q['question'],'acceptedAnswer':{'@type':'Answer','text':q['answer']}}for q in a['faq']]
   if item.get('@type')=='BreadcrumbList':
    for crumb in item.get('itemListElement',[]):
     if crumb.get('item')=='https://jaemispace.com/'+path.removesuffix('index.html'):crumb['name']=title
  return '<script type="application/ld+json">'+json.dumps(o,ensure_ascii=False)+'</script>'
 page=re.sub(r'<script type="application/ld\+json">(.*?)</script>',schema,page,flags=re.S)
 styles='\n/* Source-owned global AI task guides; original responsive template retained. */\n.ai-table{overflow-x:auto;max-width:100%;margin:18px 0}.ai-table table{min-width:560px}.ph .cp{white-space:normal;max-width:100%;overflow-wrap:anywhere}.ph{flex-wrap:wrap}.ai-prompt{margin:20px 0;padding:18px;border-left:4px solid #12745a;background:#edf8f3;color:#12203a;white-space:pre-wrap;overflow-wrap:anywhere}.abody h2{scroll-margin-top:90px}.ai-facts{grid-template-columns:repeat(3,minmax(0,1fr))}.ai-facts b,.ai-facts span{overflow-wrap:anywhere}.ai-table:focus-visible{outline:3px solid #3D7BFF;outline-offset:3px}@media(max-width:560px){.ai-facts{grid-template-columns:1fr}.ai-prompt{padding:14px}}@media print{.ai-table{overflow:visible}.ai-table table{min-width:0}tr,.ai-prompt{break-inside:avoid}}\n'
 styles+='\n.abody a{overflow-wrap:anywhere}\n'
 if 'Source-owned global AI task guides'not in page:page=page.replace('</style>',styles+'</style>',1)
 if not re.search(r'<a[^>]+href="https://jaemispace.com/"',page):
  page=page.replace('</footer>','<p class="reader-return"><a href="https://jaemispace.com/" target="_blank" rel="noopener noreferrer">'+('Jaemi Space 主頁'if zh else'Jaemi Space home')+'</a></p></footer>',1)
 else:
  page=re.sub(r'<a([^>]*href="https://jaemispace.com/"[^>]*)>',lambda m:'<a'+re.sub(r'\s(?:target|rel)="[^"]*"','',m.group(1))+' target="_blank" rel="noopener noreferrer">',page)
 # Replace the legacy unconditional clipboard-success handler, preserving other scripts.
 copy_js=(HERE/'prompt-copy.js.template').read_text().strip()
 for token,value in [('__OK__','已複製 ✓'if zh else'Copied ✓'),('__COPY__','複製'if zh else'Copy'),('__FAIL__','請選取提示文字，再手動複製'if zh else'Select the prompt and copy it manually')]:copy_js=copy_js.replace(token,json.dumps(value,ensure_ascii=False))
 page,n=re.subn(r'document\.querySelectorAll\("\.cp"\)\.forEach\(function\(b\)\{.*?(?=var s=document\.querySelector\("\.share"\))',lambda m:copy_js,page,count=1,flags=re.S)
 if n!=1:raise ValueError('Unknown prompt-copy handler: '+path)
 return related_labels(page)
