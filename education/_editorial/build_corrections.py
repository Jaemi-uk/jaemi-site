#!/usr/bin/env python3
"""Apply reviewed, exact before/after corrections to publisher templates."""
from pathlib import Path
import hashlib,html,json,re,math
from common import enrich
from deep_refresh import apply_deep_refresh,deep_refresh_modified
HERE=Path(__file__).resolve().parent;ROOT=HERE.parents[1];data=json.loads((HERE/'corrections.json').read_text())
prior=json.loads((HERE/'correction-build-manifest.json').read_text())if(HERE/'correction-build-manifest.json').exists()else{'pages':[]};hashes={a['path']:a['sha256']for a in prior['pages']};out=[]
for a in data['pages']:
 p=ROOT/a['path'];current=p.read_text();modified_date=deep_refresh_modified(a['path'])or a['modified']
 if hashlib.sha256(current.encode()).hexdigest()not in {a['base_sha256'],hashes.get(a['path'])}:raise SystemExit('Upstream changed: '+str(p))
 page=a['base_html']
 for c in a['replacements']:
  assert page.count(c['old'])==c['expected_occurrences'],(a['path'],c['old']);page=page.replace(c['old'],c['new'])
 panel='<section class="practical-route">'+a['practical_panel']+'</section>'
 marker='<h2 id="steps">';assert marker in page;page=page.replace(marker,panel+marker,1)
 page=apply_deep_refresh(page,a['path'])
 # Rebuild the actual FAQ schema from visible FAQ text; avoid stale duplicate eligibility snippets.
 questions=re.findall(r'<details><summary>(.*?)</summary><p>(.*?)</p></details>',page,re.S)
 plain=lambda s:html.unescape(re.sub('<[^>]+>','',s)).strip()
 sources=re.findall(r'href="(https://[^"]+)"',panel)
 def schema(m):
  o=json.loads(m.group(1))
  for x in o.get('@graph',[o]):
   if x.get('@type')=='FAQPage':x['mainEntity']=[{'@type':'Question','name':plain(q),'acceptedAnswer':{'@type':'Answer','text':plain(v)}}for q,v in questions]
   if x.get('@type')=='Article':
    x['dateModified']=modified_date;x['citation']=list(dict.fromkeys(x.get('citation',[])+sources))
  return '<script type="application/ld+json">'+json.dumps(o,ensure_ascii=False)+'</script>'
 page=re.sub(r'<script type="application/ld\+json">(.*?)</script>',schema,page,flags=re.S)
 page,_=enrich(page,a['path'],a['change_summary'],modified_date)
 body=page.split('<div class="abody">',1)[1].split('</div></div><p class="kk">',1)[0]
 minutes=max(3,math.ceil(len(plain(body))/400 if a['lang']=='zh' else len(plain(body).split())/200))
 page=re.sub(r'<span>⏱.*?</span>','<span>⏱ '+str(minutes)+(' 分鐘讀完'if a['lang']=='zh'else' min read')+'</span>',page,count=1)
 page=re.sub(r'"timeRequired":\s*"PT[0-9]+M"','"timeRequired": "PT'+str(minutes)+'M"',page,count=1)
 p.write_text(page)
 out.append({'path':a['path'],'sha256':hashlib.sha256(page.encode()).hexdigest(),'dateModified':modified_date,'finding_ids':a['finding_ids']})
sm=ROOT/'education/sitemap.xml';s=sm.read_text()
for a in out:
 u='https://jaemispace.com/'+a['path'].removesuffix('index.html');s,n=re.subn(r'(<url>\s*<loc>'+re.escape(u)+r'</loc>\s*<lastmod>)[^<]+(</lastmod>)',lambda m:m.group(1)+a['dateModified']+m.group(2),s);assert n==1
sm.write_text(s);(HERE/'correction-build-manifest.json').write_text(json.dumps({'pages':out},indent=2)+'\n');print('BUILT',len(out),'corrected guide URLs')
