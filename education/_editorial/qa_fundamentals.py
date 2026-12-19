#!/usr/bin/env python3
"""Web fundamentals gate (Kenny, 17 Dec 2026: "follow the best practice to build the site – all agents must follow –
don't let me remind you THE FUNDAMENTALS"). Every built page must pass every rule below before anything goes live.
Usage: python3 tools/qa_fundamentals.py /tmp/out/education   -> prints "FUNDAMENTALS OK" or the problems (exit 1).
Rules (each a standard SEO / accessibility / web best practice):
 F1  <html lang="…">, <meta charset>, <meta name="viewport">
 F2  one non-empty <title>, 15–70 characters, unique across indexable pages
 F3  one meta description, 50–170 characters, unique across indexable pages
 F4  one canonical link, absolute https://jaemispace.com/education/… , pointing to a page that exists
 F5  exactly one <h1>
 F6  every <img> has meaningful alt text (decorative ones: alt="" with aria-hidden or role=presentation)
 F7  every link opened in a new tab has rel="noopener" (security); no http:// links (https only)
 F8  every JSON-LD block is valid JSON with @context and @type
 F9  Open Graph: og:title, og:description, og:image, og:url
 F10 no duplicate id="…" on a page; every <iframe> has a title
 F11 every form field has a label (wrapping <label>, <label for>, aria-label or aria-labelledby); every button has a name
 F12 sitemap lists only indexable pages that exist; every indexable page is in the sitemap
 (Zero 404s and alt text in scripts are checked by qa_404.py; prices by qa_prices / qa_markets / qa_reader_view.)"""
import os,re,sys,json,html
from html.parser import HTMLParser
root=os.path.abspath(sys.argv[1] if len(sys.argv)>1 else "/tmp/out/education")
BASE="https://jaemispace.com/education/"
errs=[];titles={};descs={};indexable=set()
def E(page,rule,msg): errs.append(f"{rule} {page}: {msg}")
class P(HTMLParser):
    def __init__(s):
        super().__init__(convert_charrefs=True);s.t=[];s.ids={};s.h1=0;s.labels_for=set();s.fields=[];s.buttons=[];s.in_label=0;s.in_btn=None;s.btn_text='';s.in_title=False;s.title='';s.titles=0;s.in_script=False;s.jsonld=[];s.cur_ld=None;s.in_h1=False
    def handle_starttag(s,tag,a):
        a=dict(a)
        if 'id' in a and a['id']: s.ids[a['id']]=s.ids.get(a['id'],0)+1
        if tag=='h1': s.h1+=1
        if tag=='title': s.in_title=True;s.titles+=1
        if tag=='label':
            s.in_label+=1
            if a.get('for'): s.labels_for.add(a['for'])
        if tag in('input','select','textarea'):
            if a.get('type') in('hidden','submit','button','image'): pass
            else: s.fields.append((a, s.in_label>0))
        if tag=='button': s.in_btn=a;s.btn_text=''
        if tag=='script' and a.get('type')=='application/ld+json': s.cur_ld=''
        s.t.append((tag,a))
    def handle_startendtag(s,tag,a): s.handle_starttag(tag,a)
    def handle_endtag(s,tag):
        if tag=='title': s.in_title=False
        if tag=='label': s.in_label=max(0,s.in_label-1)
        if tag=='button' and s.in_btn is not None:
            s.buttons.append((s.in_btn,s.btn_text.strip()));s.in_btn=None
        if tag=='script' and s.cur_ld is not None: s.jsonld.append(s.cur_ld);s.cur_ld=None
    def handle_data(s,d):
        if s.in_title: s.title+=d
        if s.in_btn is not None: s.btn_text+=d
        if s.cur_ld is not None: s.cur_ld+=d
def exists(url):
    rel=url[len(BASE):].split('#')[0].split('?')[0]
    f=os.path.join(root,rel)
    return os.path.isfile(os.path.join(f,'index.html')) if (rel=='' or rel.endswith('/')) else os.path.isfile(f)
pages=[]
for dp,_,fs in os.walk(root):
    for fn in fs:
        if fn.endswith('.html') and not fn.startswith('__'): pages.append(os.path.join(dp,fn))
for fp in sorted(pages):
    pg='/education/'+os.path.relpath(fp,root).replace('index.html','')
    s=open(fp,encoding='utf-8',errors='replace').read()
    noindex=bool(re.search(r'<meta[^>]+name="robots"[^>]+noindex',s,re.I))
    redirect=bool(re.search(r'http-equiv="refresh"',s,re.I))
    if redirect: continue   # redirect stubs (tools/redirects.json) are checked by qa_404
    p=P()
    try: p.feed(s)
    except Exception as ex: E(pg,'F0',f'HTML parse error {ex}');continue
    # F1
    if not re.search(r'<html[^>]*\slang="[a-z]{2}',s,re.I): E(pg,'F1','missing <html lang>')
    if not re.search(r'<meta[^>]+charset',s,re.I): E(pg,'F1','missing <meta charset>')
    if not re.search(r'<meta[^>]+name="viewport"',s,re.I): E(pg,'F1','missing viewport meta')
    # F2
    t=html.unescape(p.title).strip()
    if p.titles!=1 or not t: E(pg,'F2',f'{p.titles} <title> tags / empty title')
    elif not 15<=len(t)<=70: E(pg,'F2',f'title is {len(t)} characters (15–70): "{t[:80]}"')
    # F3
    d=re.findall(r'<meta[^>]+name="description"[^>]+content="([^"]*)"',s,re.I)
    if len(d)!=1: E(pg,'F3',f'{len(d)} meta descriptions')
    else:
        dd=html.unescape(d[0]).strip()
        if not 50<=len(dd)<=170: E(pg,'F3',f'meta description is {len(dd)} characters (50–170)')
    if not noindex:
        indexable.add(pg)
        if t: titles.setdefault(t,[]).append(pg)
        if len(d)==1: descs.setdefault(d[0],[]).append(pg)
    # F4
    c=re.findall(r'<link[^>]+rel="canonical"[^>]+href="([^"]*)"',s,re.I)
    if len(c)!=1: E(pg,'F4',f'{len(c)} canonical links')
    elif not c[0].startswith(BASE) and c[0]!='https://jaemispace.com/education/': E(pg,'F4',f'canonical not absolute /education/ URL: {c[0]}')
    elif not exists(c[0]): E(pg,'F4',f'canonical points to a missing page: {c[0]}')
    # F5
    if p.h1!=1: E(pg,'F5',f'{p.h1} <h1> headings (must be 1)')
    # F6
    for tag,a in p.t:
        if tag!='img': continue
        alt=a.get('alt')
        if alt is None: E(pg,'F6',f'image without alt: {a.get("src","")[:80]}')
        elif not alt.strip() and a.get('aria-hidden')!='true' and a.get('role')!='presentation': E(pg,'F6',f'empty alt on a meaningful image: {a.get("src","")[:80]}')
    # F7
    for tag,a in p.t:
        if tag!='a': continue
        h=a.get('href','')
        if a.get('target')=='_blank' and 'noopener' not in (a.get('rel') or '') and 'noreferrer' not in (a.get('rel') or ''): E(pg,'F7',f'target=_blank without rel=noopener: {h[:80]}')
        if h.startswith('http://'): E(pg,'F7',f'insecure http:// link: {h[:80]}')
    # F8
    for j in p.jsonld:
        try:
            o=json.loads(j);items=o if isinstance(o,list) else [o]
            for it in items:
                if '@context' not in it and '@graph' not in it: E(pg,'F8','JSON-LD without @context')
                if '@type' not in it and '@graph' not in it: E(pg,'F8','JSON-LD without @type')
        except Exception as ex: E(pg,'F8',f'invalid JSON-LD: {str(ex)[:80]}')
    # F9
    for og in('og:title','og:description','og:image','og:url'):
        if not re.search(r'<meta[^>]+property="'+og+'"[^>]+content="[^"]+',s,re.I): E(pg,'F9',f'missing {og}')
    # F10
    for i,n in p.ids.items():
        if n>1: E(pg,'F10',f'duplicate id="{i}" ×{n}')
    for tag,a in p.t:
        if tag=='iframe' and not (a.get('title') or '').strip(): E(pg,'F10',f'iframe without title: {a.get("src","")[:80]}')
    # F11
    for a,in_label in p.fields:
        if in_label or a.get('aria-label') or a.get('aria-labelledby') or (a.get('id') and a['id'] in p.labels_for): continue
        E(pg,'F11',f'form field without a label: name="{a.get("name","")}"')
    for a,txt in p.buttons:
        if not (txt or a.get('aria-label') or a.get('title')): E(pg,'F11','button without a name')
# F2/F3 uniqueness
for t,ps in titles.items():
    if len(ps)>1: E(', '.join(ps[:3]),'F2',f'same title on {len(ps)} pages: "{t[:70]}"')
for d,ps in descs.items():
    if len(ps)>1: E(', '.join(ps[:3]),'F3',f'same meta description on {len(ps)} pages')
# F12 sitemap
sm=os.path.join(root,'sitemap.xml')
if os.path.exists(sm):
    locs=[u for u in re.findall(r'<loc>([^<]+)</loc>',open(sm).read()) if u.startswith(BASE) or u==BASE]
    inmap=set('/education/'+u[len(BASE):] for u in locs)
    for u in locs:
        if not exists(u): E('sitemap.xml','F12',f'lists a missing page {u}')
    for pg in inmap-indexable:
        if os.path.exists(os.path.join(root,pg[len('/education/'):],'index.html')): E('sitemap.xml','F12',f'lists a noindex or redirect page {pg}')
    for pg in sorted(indexable-inmap): E(pg,'F12','indexable page missing from sitemap.xml')
else: E('sitemap.xml','F12','missing')
if errs:
    from collections import Counter
    print('\n'.join(errs[:200]))
    if len(errs)>200: print(f'... and {len(errs)-200} more')
    print('BY RULE:',dict(Counter(e.split()[0] for e in errs)))
    print(f'{len(errs)} fundamentals problem(s) in {len(pages)} pages. Fix the source (build_live2.js / guides / data), never the built HTML.')
    sys.exit(1)
print(f'FUNDAMENTALS OK ({len(pages)} pages: lang, title, description, canonical, one h1, alt text, safe links, JSON-LD, Open Graph, ids, labels, sitemap)')
