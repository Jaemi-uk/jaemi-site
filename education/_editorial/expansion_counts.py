"""Count-only navigation corrections from the frozen intent registry. No policy recertification."""
import re,json,html
from pathlib import Path
from expansion import frozen_registry

def expected_counts():
 baseline,plan=frozen_registry()
 return {c:baseline['category_counts'][c]+sum(a['category']==c for a in plan['articles'])for c in plan['categories']}
def replace_number(text,old,new):
 # Specific guide-count labels only, not sample figures or arbitrary digits.
 for a,b in [(f'{old} free guides',f'{new} free guides'),(f'{old} guides',f'{new} guides'),(f'{old}篇免費指南',f'{new}篇免費指南'),(f'{old} 篇免費指南',f'{new} 篇免費指南'),(f'{old}篇指南',f'{new}篇指南'),(f'{old} 篇指南',f'{new} 篇指南')]:text=text.replace(a,b)
 return text

def update_counts(page,path):
 return strip_counts(_update_counts(page,path))

def _update_counts(page,path):
 baseline,plan=frozen_registry();counts=expected_counts()
 def anchor(m):
  attrs,body=m[1],m[2];href=re.search(r'\bhref="([^"]+)"',attrs);classes=re.search(r'\bclass="([^"]+)"',attrs)
  if not href or not classes or'tt'not in classes[1].split():return m[0]
  match=re.fullmatch(r'(?:https://jaemispace.com)?/education/(?:zh/)?topics/([^/]+)/',href[1])
  if not match or match[1]not in counts:return m[0]
  body=re.sub(r'(<small>)\d+\s*(?=(?:guides|篇))',lambda x:x[1]+str(counts[match[1]])+' ',body)
  return '<a'+attrs+'>'+body+'</a>'
 page=re.sub(r'<a(\s[^>]*?)>(.*?)</a>',anchor,page,flags=re.S)
 if path in {'education/topics/index.html','education/zh/topics/index.html'}:
  old_total=sum(baseline['category_counts'].values());total=sum(counts.values());n=len(counts)
  for old,new in [(f'<span>{old_total} guides · {n} topics · free to read</span>',f'<span>{total} guides · {n} topics · free to read</span>'),(f'<span>{old_total} 篇指南 · {n} 個專題 · 免費閱讀</span>',f'<span>{total} 篇指南 · {n} 個專題 · 免費閱讀</span>')]:page=page.replace(old,new)

 match=re.fullmatch(r'education/(?:zh/)?topics/([^/]+)/index.html',path)
 if match and match[1]in counts:
  c=match[1];old=baseline['category_counts'][c];new=counts[c]
  page=re.sub(r'<header\b.*?</header>',lambda m:replace_number(m[0],old,new),page,flags=re.S)
  page=re.sub(r'<meta (?:name="description"|property="og:description") content="[^"]+"[^>]*>',lambda m:replace_number(m[0],old,new),page)
  def schema(m):
   obj=json.loads(m[1])
   for x in obj.get('@graph',[obj]):
    if x.get('@type')=='CollectionPage':
     for k in ['name','description']:
      if k in x:x[k]=replace_number(x[k],old,new)
   return '<script type="application/ld+json">'+json.dumps(obj,ensure_ascii=False)+'</script>'
  page=re.sub(r'<script type="application/ld\+json">(.*?)</script>',schema,page,flags=re.S)
 return page

def strip_counts(page):
 """Jaemi 23 Dec: never tell visitors how many guides we have, and no hub-wide update date by the search bar."""
 page=re.sub(r'<small>\d+\s*guides →</small>','<small>Read the guides →</small>',page)
 page=re.sub(r'<small>\d+\s*篇\s*→</small>','<small>睇指南 →</small>',page)
 page=re.sub(r'<div class="um"><span>\d+ (?:guides · \d+ topics · free to read|篇指南 · \d+ 個專題 · 免費閱讀)</span><span class="ok"[^>]*>[^<]*</span></div>','',page)
 page=re.sub(r'(<div class="um">)<span>\d+\s*(?:guides|篇)</span>',r'\1',page)
 page=re.sub(r'\b\d+ free guides\b','Free guides',page)
 page=re.sub(r'\d+\s*篇免費指南','免費指南',page)
 return page
