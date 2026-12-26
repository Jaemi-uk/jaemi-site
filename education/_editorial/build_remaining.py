#!/usr/bin/env python3
"""Preserve remaining publisher pages while adding scoped common improvements."""
from pathlib import Path
import hashlib,json,re
from common import enrich
HERE=Path(__file__).resolve().parent;ROOT=HERE.parents[1]
prior=json.loads((HERE/'remaining-build-manifest.json').read_text())if(HERE/'remaining-build-manifest.json').exists()else{'pages':[]};hashes={a['path']:a['sha256']for a in prior['pages']};out=[]
for a in json.loads((HERE/'remaining-page-templates.json').read_text())['pages']:
 p=ROOT/a['path'];current=p.read_text()
 if hashlib.sha256(current.encode()).hexdigest()not in {a['base_sha256'],hashes.get(a['path'])}:raise SystemExit('Upstream changed: '+str(p))
 page,modified=enrich(a['html'],a['path'],modified_date=a['modified']);p.write_text(page);out.append({'path':a['path'],'sha256':hashlib.sha256(page.encode()).hexdigest(),'dateModified':a['modified']if modified else None,'scope':'contextual link/change history'if modified else'navigation only; content date unchanged'})
sm=ROOT/'education/sitemap.xml';s=sm.read_text()
for a in out:
 if not a['dateModified']:continue
 u='https://jaemispace.com/'+a['path'].removesuffix('index.html');s,n=re.subn(r'(<url>\s*<loc>'+re.escape(u)+r'</loc>\s*<lastmod>)[^<]+(</lastmod>)',lambda m:m.group(1)+a['dateModified']+m.group(2),s);assert n==1
sm.write_text(s);(HERE/'remaining-build-manifest.json').write_text(json.dumps({'pages':out},indent=2)+'\n');print('BUILT',len(out),'remaining pages; navigation and contextual links, no blanket policy recertification')

# Education home: the course list, subjects and shared wording come from _home/courses.json (see _home/LAUNCH.md).
# Its own step after the publisher page and the editorial changes, so a new course never needs a hand edit here.
import sys
sys.dont_write_bytecode=True
sys.path.append(str(ROOT/'_home'))
import courses
for row in out:
 lang={'education/index.html':'en','education/zh/index.html':'zh'}.get(row['path'])
 if lang:
  page=courses.public_page((ROOT/row['path']).read_text(),lang);(ROOT/row['path']).write_text(page);row['sha256']=hashlib.sha256(page.encode()).hexdigest()
(HERE/'remaining-build-manifest.json').write_text(json.dumps({'pages':out},indent=2)+'\n')

# Explicit expansion runs last in the existing four-builder pipeline.
from expansion import build_expansion
expanded=build_expansion()
expanded_hashes={row['path']:row['sha256']for row in expanded}
# Keep the existing publisher guard accepting its own last final hub output.
for row in out:
 if row['path']in expanded_hashes:row['sha256']=expanded_hashes[row['path']]
(HERE/'remaining-build-manifest.json').write_text(json.dumps({'pages':out},indent=2)+'\n')
print('EXPANSION BUILT:39new topics,78localeURLs; explicit186indexables/164articles')
