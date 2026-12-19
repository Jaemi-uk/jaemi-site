#!/usr/bin/env python3
"""Build the existing bilingual six-profile Finder; no private directory/pupil data."""
from pathlib import Path
import hashlib,html,json,re
HERE=Path(__file__).resolve().parent;ROOT=HERE.parents[1]
MODIFIED=json.loads((HERE/'finder-release.json').read_text())['modified']
records=json.loads((HERE/'finder-records.json').read_text());js=(HERE/'finder.js.template').read_text().replace('__FINDER_RECORDS__',json.dumps(records,ensure_ascii=False))
old=json.loads((HERE/'finder-build-manifest.json').read_text())if(HERE/'finder-build-manifest.json').exists()else{'pages':[]};hashes={a['path']:a['sha256']for a in old['pages']};out=[]
for lang in ['en','zh']:
 t=json.loads((HERE/('finder-'+lang+'.template.json')).read_text());p=ROOT/t['path'];current=p.read_text()
 if hashlib.sha256(current.encode()).hexdigest()not in {t['base_sha256'],hashes.get(t['path'])}:raise SystemExit('Upstream changed: '+str(p))
 page=t['html'];zh=lang=='zh'
 start=page.index("<script>\n'use strict';");end=page.index('</script>',start)+len('</script>');page=page[:start]+'<script>\n'+js+'\n</script>'+page[end:]
 sources=[('England: school directory','英格蘭：學校名冊','https://get-information-schools.service.gov.uk/'),('England: official applications','英格蘭：正式申請','https://www.gov.uk/schools-admissions/how-to-apply'),('Northern Ireland: EA admissions','北愛爾蘭：EA 收生','https://www.eani.org.uk/parents/pupil-applications-and-grants/admissions'),('Scotland: choose a school','蘇格蘭：揀學校','https://www.mygov.scot/choose-school-for-child'),('Wales: admissions and appeals','威爾斯：收生同上訴','https://www.gov.wales/school-admissions-and-appeals-frequently-asked-questions-html')]
 links=' '.join('<a href="'+u+'" target="_blank" rel="noopener noreferrer">'+(tc if zh else en)+('（另開分頁）'if zh else' (opens a new tab)')+'</a>'for en,tc,u in sources)
 scope='<section class="panel" aria-labelledby="national-routes"><h2 id="national-routes">'+('先確認地區同工具涵蓋範圍'if zh else'Check the nation and sample coverage first')+'</h2><p>'+('呢個 Beta 有 14 個已核對路線例子，其中 6 間英格蘭學校有詳細資料；唔係全英國學校名冊、實時空缺或收生資格判定。北愛爾蘭、蘇格蘭同威爾斯各有自己制度；冇搜尋結果唔代表冇學校或冇位。'if zh else'This Beta has 14 checked route examples, including six detailed English school profiles. It is not a UK-wide school directory, live vacancies service or eligibility decision. Northern Ireland, Scotland and Wales have distinct systems. No match does not mean no school or no place.')+'</p><p>'+links+'</p><p>'+('先揀正式學校，再按該校、申請類別同入學年份核對；報考、分享成績同議會學位申請可能係分開步驟。'if zh else'Choose a real school, then check its exact admissions category and intake. Test registration, sharing results and the home-authority place application can be separate steps.')+'</p></section>'
 page=page.replace('<div class="resultsHead">',scope+'<div class="resultsHead">',1)
 page=page.replace('<div class="results" id="results"></div>','<div class="results" id="results"><p role="status">'+('例子資料未載入；請用上面官方途徑。唔代表冇學校或冇位。'if zh else'Example data has not loaded. Use the official routes above; this is not evidence of no schools or places.')+'</p></div>',1)
 downloads='<section class="panel"><h2>'+('私人準備工作紙'if zh else'Private planning worksheet')+'</h2><p>'+('下載後喺自己裝置填寫：地區、學校、入學年、正式／諮詢政策、報考、分享成績、住址證明、議會申請、收件確認同跟進。唔好填身份證件或小朋友敏感資料，唔會傳送返 Jaemi。'if zh else'Download and keep it on your own device: nation, school, intake, determined/consultation policy, test registration, result sharing, address evidence, authority application, receipt and follow-up. Do not put identity documents or sensitive child information in it. Nothing is sent to Jaemi.')+'</p><p><a href="/education/downloads/parent-admissions-worksheet.csv" target="_blank" rel="noopener noreferrer">'+('空白 CSV 工作紙（另開分頁）'if zh else'Blank CSV worksheet (opens a new tab)')+'</a> · <a href="/education/downloads/parent-worked-example.csv" target="_blank" rel="noopener noreferrer">'+('虛構家庭示範（另開分頁）'if zh else'Fictional family example (opens a new tab)')+'</a></p><ol><li>'+('開啟空白表，每個學校／入學年一行。先抄官方政策網址同核對日期。'if zh else'Open the blank sheet. Use one row per school and intake; record the official policy URL and checked date first.')+'</li><li>'+('未知就寫「待書面確認」，唔好估截止日、空缺或者取錄機會。'if zh else'Mark unknowns “awaiting written confirmation”; do not invent a deadline, vacancy or chance of admission.')+'</li><li>'+('用上面查詢範本向正式招生機構問清楚，保存回覆同參考編號，再更新清單。唔好寄私人資料去未核實地址。'if zh else'Use the enquiry template above with the official admissions authority. Save its response and reference before updating the checklist. Verify the contact before sharing personal information.')+'</li></ol></section>'
 page=page.replace('</main>',downloads+'<section class="panel"><h2>'+('更新紀錄'if zh else'Update history')+'</h2><p>2026-12-19 · '+('修復英文官網／Ofsted／路線連結、年份標籤同冇結果復原；同步示範時間表，新增四地官方途徑及工作紙。人數原核對日保留 2026-12-18。'if zh else'Repaired English profile links, intake badges and no-match recovery; connected supported worked timelines, added four-nation official routes and a private worksheet. Original count check remains 2026-12-18.')+'</p></section></main>',1)
 page=page.replace('</footer>','<p><a href="https://jaemispace.com/">'+('Jaemi Space 主頁'if zh else'Jaemi Space home')+'</a></p></footer>',1)
 page=page.replace('id="q"','id="q" maxlength="121"',1)
 page=page.replace('</style>','\n.panel a{overflow-wrap:anywhere}.panel a:focus-visible{outline:3px solid #058547;outline-offset:3px}.results a{min-height:44px;display:inline-flex;align-items:center}\n</style>',1)
 def schema(m):
  o=json.loads(m.group(1))
  for x in o.get('@graph',[o]):
   if x.get('@type')in ('WebPage','Article','SoftwareApplication'):x['dateModified']=MODIFIED
  return '<script type="application/ld+json">'+json.dumps(o,ensure_ascii=False)+'</script>'
 page=re.sub(r'<script type="application/ld\+json">(.*?)</script>',schema,page,flags=re.S)
 page=re.sub(r'/member/account\.js\?v=[a-zA-Z0-9_-]+','/member/account.js?v=20261219-return',page)
 p.write_text(page);out.append({'path':t['path'],'sha256':hashlib.sha256(page.encode()).hexdigest(),'dateModified':MODIFIED})
sm=ROOT/'education/sitemap.xml';s=sm.read_text()
for row in out:
 u='https://jaemispace.com/'+row['path'].removesuffix('index.html');s,n=re.subn(r'(<url>\s*<loc>'+re.escape(u)+r'</loc>\s*<lastmod>)[^<]+(</lastmod>)',lambda m:m.group(1)+MODIFIED+m.group(2),s);assert n==1
sm.write_text(s);(HERE/'finder-build-manifest.json').write_text(json.dumps({'pages':out},indent=2)+'\n')
print('BUILT TWO FINDERS: 14 route examples, six profiles, no national/pilot release')
