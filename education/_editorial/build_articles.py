#!/usr/bin/env python3
"""Build the four refreshed guides from versioned content and original templates.
Do not regenerate from an old cloud copy. Rebase templates when upstream pages change.
"""
from pathlib import Path
import re,json,html,math,hashlib,datetime
from common import enrich
ROOT=Path(__file__).resolve().parents[2];HERE=Path(__file__).parent
DATA=json.loads((HERE/'articles.json').read_text());REGISTRY=json.loads((HERE/'facts.json').read_text())
CLAIMS=REGISTRY['claims']
REVISION=hashlib.sha256(json.dumps(REGISTRY,ensure_ascii=False,sort_keys=True).encode()).hexdigest()[:16]
PREVIOUS=json.loads((HERE/'build-manifest.json').read_text()) if (HERE/'build-manifest.json').exists() else {'pages':[]}
PREVIOUS_HASHES={a['path']:a['sha256'] for a in PREVIOUS['pages']}
def text(s):return html.unescape(re.sub('<[^>]+>','',s)).strip()
def render(s):
 for key,c in CLAIMS.items():s=s.replace('{{'+key+'}}',c['value'])
 if '{{'in s:raise ValueError('Unresolved content token')
 return s
def facts(s):return re.search(r'<h2 id="facts".*?(?=<h2 id="who")',s,re.S).group()
def extract(pattern,s):
 m=re.search(pattern,s,re.S)
 if not m:raise ValueError(pattern)
 return m.group()
def h(s,id_,label):return '<h2 id="'+id_+'">'+html.escape(label)+'</h2>'+s
outputs=[]
for a in DATA['articles']:
 t=json.loads((HERE/a['template']).read_text());base=t['html'];p=ROOT/a['path'];current=p.read_text();TODAY=a['modified']
 # Fail rather than silently overwrite a later publisher edit.
 if hashlib.sha256(current.encode()).hexdigest() not in {t['base_sha256'],PREVIOUS_HASHES.get(a['path'])}:raise SystemExit('Upstream changed: '+str(p))
 zh=a['lang']=='zh';topic=a['topic'];body=render(a['body_html']);faq=[(render(q),render(v))for q,v in a['faqs']]
 body=re.sub(r'<h2>.*?</h2>','<h2 id="who">'+('由呢度開始'if zh else'Start here')+'</h2>',body,count=1,flags=re.S)
 ids=['steps','identity','proof','recovery','finish']if topic=='ukvi'else['steps','route','person','result','recovery']
 n=[0]
 def header(m):
  i=n[0];n[0]+=1;return '<h3 id="'+ids[i]+'">'+m.group(1)+'</h3>'
 body=re.sub(r'<h3>(.*?)</h3>',header,body,flags=re.S)
 # Retain useful existing course CTA and numeric fact summaries, with their stable anchors.
 cta=extract(r'<div class="cta">.*?</a></div>',base)
 glance=render(extract(r'<h2 id="glance">.*?</table>',base))
 if topic=='ukvi':
  checks=['已揀啱現有／新帳戶／舊式永居途徑','身份核對同連結已完成','可以再登入核對正確 eVisa','出門用嘅護照同聯絡資料正確']if zh else['Correct existing/new/old-paper-settlement route chosen','Identity confirmation and linking complete','Able to sign in again and check the correct eVisa','Travel passport and contact details are current']
  example='例子：虛構讀者已收到開戶確認，但未連結 eVisa。佢返登入任務完成連結，再查看正確紀錄，先剔「完成」，唔係收到一封電郵就停。'if zh else'Example: a fictional reader has an account-confirmation email but has not linked the eVisa. They return to the linking task and then view the correct record before marking access complete.'
  mistakes=['重複開已有嘅帳戶','將晶片讀取或開戶確認當成整個流程完成','用未連結嘅新護照出門']if zh else['Creating a duplicate account','Treating a chip read or account email as the end of the process','Travelling with a new passport not linked to the account']
 else:
  checks=['已揀啱診所同登記類型','每人獨立表格；小朋友情況已核實','已保存收件日期同確認','已收到診所確認完成登記；知道下一步預約方法']if zh else['Correct surgery and registration type selected','Separate form for each person; child/guardian branch checked','Submission date and receipt saved privately','Surgery confirmed registration; appointment route understood']
  example=render('例子：虛構讀者交表後收到收件確認。佢仍然等診所通知完成；大約 {{gpdays}} 日冇消息，就用官方診所電話核實收到資料，同問下一步。'if zh else'Example: a fictional reader receives a submission receipt. They wait for the surgery to confirm registration and, if no answer after about {{gpdays}} days, use the official surgery number to check receipt and the next step.')
  mistakes=['以為要等 NHS App、NHS number 或成人住址證明先登記','一份表包晒一家人','將收件確認當成已加入病人名冊']if zh else['Waiting for an app account, NHS number or adult address evidence','Using one form for the whole family','Treating a submission receipt as confirmed registration']
 checklist='<div class="clb" data-k="jse_cl_v2_'+topic+'_'+a['lang']+'"><p class="s">'+('新版清單：只喺呢個瀏覽器保存剔選，唔會提交個人資料。'if zh else'Updated checklist: ticks stay in this browser. Do not enter personal details.')+'</p><div class="pg"><i></i></div><ul>'+''.join('<li><label><input type="checkbox"><span>'+html.escape(x)+'</span></label></li>'for x in checks)+'</ul></div>'
 questionhtml='<div class="faq">'+''.join('<details><summary>'+html.escape(q)+'</summary><p>'+html.escape(v)+'</p></details>'for q,v in faq)+'</div>'
 urls=[]
 for u in re.findall(r'href="(https://[^"]+)"',body):
  if not u.startswith('https://jaemispace.com/')and u not in urls:urls.append(u)
 source='<div class="src" id="sources"><b>'+('官方資料同操作入口'if zh else'Official guidance and action services')+'</b><ul>'+''.join('<li><a href="'+html.escape(u,quote=True)+'" target="_blank" rel="noopener noreferrer">'+html.escape(u.replace('https://',''))+('（另開分頁）'if zh else' (opens a new tab)')+'</a></li>'for u in urls)+'</ul></div>'
 pub=re.search(r'"datePublished":\s*"([^"]+)"',base).group(1)
 update='<section class="editorial-history" id="updates" data-editorial-refresh="20261219-v2"><h2>'+('更新紀錄'if zh else'Update history')+'</h2><p>'+('首次發布：'if zh else'Published: ')+pub+' · '+('最後實質更新：'if zh else'Substantive update: ')+TODAY+' · '+('官方資料核對：'if zh else'Official guidance checked: ')+a['source_checked']+'</p><p>'+html.escape(a['update_zh'if zh else'update_en'])+'</p></section>'
 inner=render(facts(base))+body+h('<p>'+example+'</p>','example','示範例子'if zh else'Worked example')+h('<ul class="mis">'+''.join('<li><span>'+html.escape(x)+'</span></li>'for x in mistakes)+'</ul>','mistakes','常見錯誤'if zh else'Common mistakes')+h(checklist,'checklist','完成檢查清單'if zh else'Completion checklist')+cta+glance+h(questionhtml,'faq','常見問題'if zh else'Common questions')+source+update
 start=base.index('<div class="abody">')+len('<div class="abody">');end=base.index('</div></div><p class="kk">',start)
 page=base[:start]+inner+base[end:]
 labels=[('facts','重點數字'if zh else'Key facts'),('who','由呢度開始'if zh else'Start here'),('steps','準備同操作'if zh else'Prepare and act'),('example','示範例子'if zh else'Worked example'),('mistakes','常見錯誤'if zh else'Common mistakes'),('checklist','完成檢查'if zh else'Completion check'),('glance','一覽表'if zh else'At a glance'),('faq','常見問題'if zh else'Common questions'),('sources','官方來源'if zh else'Official sources'),('updates','更新紀錄'if zh else'Update history')]
 toc='<ol>'+''.join('<li><a href="#'+i+'">'+l+'</a></li>'for i,l in labels)+'</ol>'
 page=re.sub(r'(<details class="tocm"><summary>.*?</summary>)<ol>.*?</ol>',lambda m:m.group(1)+toc,page,count=1,flags=re.S)
 page=re.sub(r'(<nav aria-label="(?:In this guide|本篇內容)"><b>.*?</b>)<ol>.*?</ol>',lambda m:m.group(1)+toc,page,count=1,flags=re.S)
 authority='NHS'if topic=='gp'else'GOV.UK'
 page=re.sub(r'<span class="ok">.*?</span>','<span class="ok">✓ '+('官方資料已核對：'if zh else'Guidance checked: ')+authority+' · '+a['source_checked']+'</span>',page,count=1,flags=re.S)
 minutes=max(4,math.ceil((len(text(inner))/400 if zh else len(text(inner).split())/200)))
 page=re.sub(r'<span>⏱.*?</span>','<span>⏱ '+str(minutes)+(' 分鐘讀完'if zh else' min read')+'</span>',page,count=1)
 def schema(m):
  o=json.loads(m.group(1))
  for item in o.get('@graph',[o]):
   if item.get('@type')=='Article':item.update(dateModified=TODAY,citation=urls,timeRequired='PT'+str(minutes)+'M')
   if item.get('@type')=='FAQPage':item['mainEntity']=[{'@type':'Question','name':q,'acceptedAnswer':{'@type':'Answer','text':v}}for q,v in faq]
  return '<script type="application/ld+json">'+json.dumps(o,ensure_ascii=False)+'</script>'
 page=re.sub(r'<script type="application/ld\+json">(.*?)</script>',schema,page,count=1,flags=re.S)
 style='\n/* Editorial content uses the existing responsive guide template. */\n.abody a{overflow-wrap:anywhere}.abody h3{font-size:clamp(19px,2.5vw,23px);line-height:1.4;margin:30px 0 12px}.abody .new{font-size:.84em;font-weight:600}.editorial-history{margin-top:28px;padding:18px;border:1px solid #cbd8df;border-radius:14px}.editorial-history p{font-size:14px}.reader-return{text-align:center;padding:10px}.reader-return a{display:inline-flex;align-items:center;min-height:44px;color:inherit}\n'
 page=page.replace('</style>',style+'</style>',1)
 page=page.replace('</footer>','<p class="reader-return"><a href="https://jaemispace.com/">'+('Jaemi Space 主頁'if zh else'Jaemi Space home')+'</a></p></footer>',1)
 if '{{'in page:raise ValueError('Unresolved token in page')
 page=page.replace('data-editorial-refresh="20261219-v2"','data-editorial-refresh="20261219-v2" data-facts-revision="'+REVISION+'"',1)
 page,_=enrich(page,a['path'],modified_date=TODAY)
 p.write_text(page);outputs.append({'path':a['path'],'url':'https://jaemispace.com/'+a['path'].removesuffix('index.html'),'sha256':hashlib.sha256(page.encode()).hexdigest(),'dateModified':TODAY,'template_sha256':t['base_sha256']})
sm=ROOT/'education/sitemap.xml';s=sm.read_text()
for row in outputs:
 pattern=r'(<url>\s*<loc>'+re.escape(row['url'])+r'</loc>\s*<lastmod>)[^<]+(</lastmod>)'
 s,n=re.subn(pattern,lambda m:m.group(1)+row['dateModified']+m.group(2),s)
 if n!=1:raise ValueError('Expected one existing sitemap entry: '+row['url'])
sm.write_text(s)
(ROOT/'education/data').mkdir(exist_ok=True)
public={'schemaVersion':'1.0','revision':REVISION,'editorialReviewDate':REGISTRY['editorial_review_date'],'description':'Read-only editorial fact snapshot. Not a real-time government API or an individual eligibility decision. Review the source and applicability before acting.','claims':[],'watchedPolicies':REGISTRY.get('policy_watch',[])}
for key,c in CLAIMS.items():
 public['claims'].append(dict(id=key,**c,usedBy=['https://jaemispace.com/'+a['path'].removesuffix('index.html') for a in DATA['articles'] if key in a['claim_ids']]))
(ROOT/'education/data/facts.v1.json').write_text(json.dumps(public,ensure_ascii=False,indent=2)+'\n')
(HERE/'build-manifest.json').write_text(json.dumps({'built_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'status':'local build; not proof of deployment','pages':outputs},indent=2))
print('BUILT FOUR GUIDES: existing styles, permanent URLs/anchors, current FAQs/schema, honest dates, source links')
