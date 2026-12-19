#!/usr/bin/env python3
"""Build the existing bilingual Finder; no private directory/pupil data."""
from pathlib import Path
import hashlib,html,json,re
from common import clean_public_presentation
from finder_upgrade import upgrade, worksheet_section, build_worksheets
HERE=Path(__file__).resolve().parent;ROOT=HERE.parents[1]
MODIFIED=json.loads((HERE/'finder-release.json').read_text())['modified']
build_worksheets()
records=json.loads((HERE/'finder-records.json').read_text());profile_urns={str(r['school']['urn'])for r in records if r.get('school')};profile_urns.update(str(json.loads(f.read_text())['urn'])for f in(HERE/'school-profiles').glob('*.json'));profile_count=len(profile_urns)
js=(HERE/'finder.js.template').read_text().replace('__FINDER_RECORDS__',json.dumps(records,ensure_ascii=False))
old=json.loads((HERE/'finder-build-manifest.json').read_text())if(HERE/'finder-build-manifest.json').exists()else{'pages':[]};hashes={a['path']:a['sha256']for a in old['pages']};out=[]
for lang in ['en','zh']:
 t=json.loads((HERE/('finder-'+lang+'.template.json')).read_text());p=ROOT/t['path'];current=p.read_text()
 if hashlib.sha256(current.encode()).hexdigest()not in {t['base_sha256'],hashes.get(t['path'])}:raise SystemExit('Upstream changed: '+str(p))
 page=t['html'];zh=lang=='zh'
 start=page.index("<script>\n'use strict';");end=page.index('</script>',start)+len('</script>');page=page[:start]+'<script>\n'+js+'\n</script>'+page[end:]
 sources=[('England: school directory','英格蘭：學校名冊','https://get-information-schools.service.gov.uk/'),('England: official applications','英格蘭：正式申請','https://www.gov.uk/schools-admissions/how-to-apply'),('Northern Ireland: EA admissions','北愛爾蘭：EA 收生','https://www.eani.org.uk/parents/pupil-applications-and-grants/admissions'),('Scotland: choose a school','蘇格蘭：揀學校','https://www.mygov.scot/choose-school-for-child'),('Wales: admissions and appeals','威爾斯：收生同上訴','https://www.gov.wales/school-admissions-and-appeals-frequently-asked-questions-html')]
 links=' '.join('<a href="'+u+'" target="_blank" rel="noopener noreferrer">'+(tc if zh else en)+('（另開分頁）'if zh else' (opens a new tab)')+'</a>'for en,tc,u in sources)
 scope='<section class="panel" aria-labelledby="national-routes"><h2 id="national-routes">'+('先確認地區同工具涵蓋範圍'if zh else'Check the nation and sample coverage first')+'</h2><p>'+('呢個 Beta 有 14 個已核對路線例子，其中 '+str(profile_count)+' 間英格蘭學校有詳細資料；唔係全英國學校名冊、實時空缺或收生資格判定。北愛爾蘭、蘇格蘭同威爾斯各有自己制度；冇搜尋結果唔代表冇學校或冇位。'if zh else'This Beta has 14 checked route examples, including '+str(profile_count)+' detailed English school profiles. It is not a UK-wide school directory, live vacancies service or eligibility decision. Northern Ireland, Scotland and Wales have distinct systems. No match does not mean no school or no place.')+'</p><p>'+links+'</p><p>'+('先揀正式學校，再按該校、申請類別同入學年份核對；報考、分享成績同議會學位申請可能係分開步驟。'if zh else'Choose a real school, then check its exact admissions category and intake. Test registration, sharing results and the home-authority place application can be separate steps.')+'</p></section>'
 page=page.replace('<div class="resultsHead">',scope+'<div class="resultsHead">',1)
 page=page.replace('<div class="results" id="results"></div>','<div class="results" id="results"><p role="status">'+('例子資料未載入；請用上面官方途徑。唔代表冇學校或冇位。'if zh else'Example data has not loaded. Use the official routes above; this is not evidence of no schools or places.')+'</p></div>',1)
 downloads=worksheet_section(zh)
 page=page.replace('</main>',downloads+'</main>',1)
 page=page.replace('</footer>','<p><a href="https://jaemispace.com/" target="_blank" rel="noopener noreferrer">'+('Jaemi Space 主頁'if zh else'Jaemi Space home')+'</a></p></footer>',1)
 page=page.replace('id="q"','id="q" maxlength="121"',1)
 page=page.replace('</style>','\n.panel a{overflow-wrap:anywhere}.panel a:focus-visible{outline:3px solid #058547;outline-offset:3px}.results a{min-height:44px;display:inline-flex;align-items:center}\n</style>',1)
 def schema(m):
  o=json.loads(m.group(1))
  for x in o.get('@graph',[o]):
   if x.get('@type')in ('WebPage','Article','SoftwareApplication'):x['dateModified']=MODIFIED
  return '<script type="application/ld+json">'+json.dumps(o,ensure_ascii=False)+'</script>'
 page=re.sub(r'<script type="application/ld\+json">(.*?)</script>',schema,page,flags=re.S)
 page=re.sub(r'/member/account\.js\?v=[a-zA-Z0-9_-]+','/member/account.js?v=20261219-return',page)
 page=upgrade(page,zh)
 page=clean_public_presentation(page,MODIFIED,zh,show_date=True)
 page=page.rstrip('\n')+'\n'
 p.write_text(page);out.append({'path':t['path'],'sha256':hashlib.sha256(page.encode()).hexdigest(),'dateModified':MODIFIED})
sm=ROOT/'education/sitemap.xml';s=sm.read_text()
for row in out:
 u='https://jaemispace.com/'+row['path'].removesuffix('index.html');s,n=re.subn(r'(<url>\s*<loc>'+re.escape(u)+r'</loc>\s*<lastmod>)[^<]+(</lastmod>)',lambda m:m.group(1)+MODIFIED+m.group(2),s);assert n==1
sm.write_text(s);(HERE/'finder-build-manifest.json').write_text(json.dumps({'pages':out},indent=2)+'\n')
print('BUILT TWO FINDERS:229 directory records;'+str(profile_count)+' checked school profiles,14 separate route examples;4 noindex printable worksheets')
