"""Source-owned Education navigation; no account/auth behaviour changes."""
import re,html,json
from datetime import date
HELPER='topics/school-and-family/grammar-school-finder/'
STYLE='''
/* Education main navigation: expose the school helper at small widths too. */
.top .gnav{display:flex;align-items:center;flex-wrap:wrap;gap:4px;min-width:0;margin-left:12px}
.top .gnav a,.top .gnav .nav-current{display:inline-flex;align-items:center;min-height:44px;padding:8px 10px;max-width:100%;font:600 13px var(--body);line-height:1.35;text-decoration:none;overflow-wrap:anywhere}
.top .gnav .school-helper-link{color:#8DF1B8;border:1px solid #43556D;border-radius:999px}
.top .gnav .nav-current{color:#BDE9CF;border:1px solid #43556D;border-radius:999px}
.top .gnav a:focus-visible{outline:3px solid #FFD400;outline-offset:3px}
@media(max-width:1060px){.top .wrap{flex-wrap:wrap;padding-top:6px;padding-bottom:6px}.top .gnav{order:3;flex:1 0 100%;margin-left:0;display:flex;justify-content:flex-start;gap:4px}.top .tools{margin-left:auto}.top .gnav a,.top .gnav .nav-current{font-size:13px;padding:8px}.top main [id],main [id]{scroll-margin-top:140px}}
@media(max-width:430px){.top .wrap{gap:4px}.top .beta{display:none}.top .tools{gap:3px}.top .tools .tb{font-size:12px;padding:7px}.top .gnav{column-gap:3px}.top .gnav a,.top .gnav .nav-current{font-size:12.5px;padding:8px 7px}}
@media(max-width:359px){.top .gnav a,.top .gnav .nav-current{padding-left:4px;padding-right:4px}}
'''

def hub_positioning(page,path,modified_date):
 if path not in {'education/topics/index.html','education/zh/topics/index.html'}:return page
 zh='/zh/'in path
 title='實用知識庫：學技能、搵方向'if zh else'Knowledge hub: practical skills and guides'
 heading='實用知識庫'if zh else'Knowledge hub'
 description='想學 AI、進修、搵工或者揀升學方向？由實用指南開始，一步一步做。睇清楚文章適用地區、程序同來源；涉及當地規則，先核對該地官方要求。'if zh else'Build practical skills in AI, learning, work and education. Follow step-by-step guides and check each guide’s country, rules and sources before you act.'
 intro='想學多樣嘢，或者搵下一步點行？由 AI、進修、工作同升學指南開始。先揀你想做嘅事，再睇清楚文章適用邊度：英國程序就跟英國規則；通用技能可以用喺唔同地方。'if zh else'Learn something you can use. Explore practical guides on AI, learning, work and education. Start with your goal, then check the guide’s location and official requirements: UK service routes apply to the UK, while general skills can be used more widely.'
 m=re.search('<h1>(.*?)</h1>',page,re.S)
 if not m or html.unescape(m.group(1))not in {'知識庫','Knowledge hub',heading}:raise ValueError('Unknown Hub publisher heading: '+path)
 old_intro='<b style="color:#fff">英國考試、牌照同生活，講到你明。</b> 實用短指南，有例子、清單同你要識嘅英文字。資料對照官方來源，人人免費睇。'if zh else'<b style="color:#fff">UK tests, licences and everyday life, made simple.</b> Short, practical guides with examples, checklists and the English words you need. Checked against official sources, free for everyone.'
 incoming_intro=re.search(r'<p class="ul">(.*?)</p>',page,re.S)
 if not incoming_intro or incoming_intro.group(1)not in {old_intro,intro}:raise ValueError('Unknown Hub publisher introduction: '+path)
 page=re.sub(r'<title>.*?</title>','<title>'+html.escape(title)+('｜Jaemi Education'if zh else' | Jaemi Education')+'</title>',page,count=1,flags=re.S)
 page=re.sub(r'<h1>.*?</h1>','<h1>'+heading+'</h1>',page,count=1,flags=re.S)
 page,n=re.subn(r'<p class="ul">.*?</p>','<p class="ul">'+intro+'</p>',page,count=1,flags=re.S)
 if n!=1:raise ValueError('Unknown Hub publisher introduction: '+path)
 for key in ['description','og:title','og:description','twitter:title','twitter:description','og:image:alt']:
  value=title if key.endswith('title')or key.endswith('alt')else description
  page=re.sub(r'(<meta (?:name|property)="'+re.escape(key)+r'" content=")[^"]*(")',lambda m:m.group(1)+html.escape(value,quote=True)+m.group(2),page)
 day=date.fromisoformat(modified_date);badge=('更新日期：'+str(day.year)+'年'+str(day.month)+'月'+str(day.day)+'日')if zh else'Updated '+str(day.day)+' '+day.strftime('%B %Y')
 page=re.sub(r'<span class="ok"[^>]*>.*?</span>','<span class="ok" data-last-updated="'+modified_date+'">'+badge+'</span>',page,count=1,flags=re.S)
 def schema(m):
  obj=json.loads(m.group(1))
  for item in obj.get('@graph',[obj]):
   if item.get('@type')in ['CollectionPage','WebPage','Article']:item.update(name=heading,description=description,dateModified=modified_date)
   if item.get('@type')=='Article':item['headline']=heading
   if item.get('@type')=='BreadcrumbList':
    for crumb in item.get('itemListElement',[]):
     if crumb.get('item')=='https://jaemispace.com/'+path.removesuffix('index.html'):crumb['name']=heading
  return '<script type="application/ld+json">'+json.dumps(obj,ensure_ascii=False)+'</script>'
 return re.sub(r'<script type="application/ld\+json">(.*?)</script>',schema,page,flags=re.S)

def education_navigation(page,path,modified_date="2026-12-19"):
 if path not in {'education/index.html','education/zh/index.html','education/topics/index.html','education/zh/topics/index.html'}:return page
 page=hub_positioning(page,path,modified_date)
 m=re.search(r'<nav class="gnav"[^>]*>.*?</nav>',page,re.S)
 if not m:return page # The two existing course players own a separate header.
 if 'data-school-helper-nav'in m.group():return page
 zh='/zh/'in path;prefix='/education/'+('zh/'if zh else'');url=prefix+HELPER
 label='英國文法學校助手'if zh else'UK Grammar School Helper'
 if path==url.lstrip('/')+'index.html':
  item='<span class="nav-current" aria-current="page" data-school-helper-nav="current">'+label+'</span>'
 else:
  item='<a class="school-helper-link" data-school-helper-nav="link" href="'+url+'" target="_blank" rel="noopener noreferrer">'+label+'</a>'
 nav=m.group().replace('</nav>',item+'</nav>',1)
 # Do not make the hub's current top-menu item a redundant self-link.
 if path==prefix.lstrip('/')+'topics/index.html':
  nav=re.sub(r'<a href="'+re.escape(prefix+'topics/')+r'">(.*?)</a>',r'<span class="nav-current" aria-current="page">\1</span>',nav,count=1,flags=re.S)
 page=page[:m.start()]+nav+page[m.end():]
 if 'Education main navigation: expose the school helper'not in page:page=page.replace('</style>',STYLE+'</style>',1)
 return page
