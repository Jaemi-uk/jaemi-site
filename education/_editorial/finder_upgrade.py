"""Progressive school directory/helper and noindex printable worksheet representations."""
from pathlib import Path
from html.parser import HTMLParser
import json,re,html,hashlib
HERE=Path(__file__).resolve().parent;ROOT=HERE.parents[1]

def wrap_gsf(page,zh):
 class Block(HTMLParser):
  def __init__(self):super().__init__();self.depth=0;self.start=None;self.end=None;self.offsets=[0];self.offsets+=[m.end()for m in re.finditer('\n',page)]
  def pos(self):a,b=self.getpos();return self.offsets[a-1]+b
  def handle_starttag(self,tag,attrs):
   if tag!='div':return
   if self.start is None and dict(attrs).get('class')=='gsf':self.start=self.pos();self.depth=1
   elif self.start is not None and self.end is None:self.depth+=1
  def handle_endtag(self,tag):
   if tag=='div'and self.start is not None and self.end is None:
    self.depth-=1
    if self.depth==0:self.end=self.pos()+len('</div>')
 b=Block();b.feed(page);assert b.start is not None and b.end is not None
 intro='下方保留14個已核對路線例子。先揀學校／路線同年份再睇，唔好將另一間學校嘅時間表套過嚟。'if zh else'The 14 checked route examples remain below. Choose the school/route and intake before using a date; do not substitute another school’s timetable.'
 block='<section class="fh" id="finderHelper" aria-labelledby="fh-title"><p role="status">'+('搜尋功能未能載入，請用下方官方途徑同已核對例子。'if zh else'The finder has not loaded. Use the official routes and checked examples below.')+'</p></section><details class="fh-original" id="checkedExamples"><summary>'+('已核對收生例子（14個路線）'if zh else'Checked admissions examples (14 routes)')+'</summary><p class="fh-hint">'+intro+'</p>'+page[b.start:b.end]+'</details>'
 return page[:b.start]+block+page[b.end:]

def upgrade(page,zh):
 page=wrap_gsf(page,zh)
 title='文法學校搜尋器及入學助手｜Jaemi Education'if zh else'Grammar School Finder & Helper | Jaemi Education'
 description='查英格蘭公帑資助選拔中學同北愛Grammar名冊229筆記錄，比較大約郵區距離，逐間睇收生例子、時間表同可列印準備工作紙。名冊同已核對政策分開標示。'if zh else'Find 229 grammar-school directory records in England and Northern Ireland, compare approximate GB-area distance, and use checked admissions examples and worksheets.'
 page=re.sub(r'<title>.*?</title>','<title>'+html.escape(title)+'</title>',page,count=1,flags=re.S)
 page=re.sub(r'(<meta (?:name="description"|property="og:description") content=")[^"]*(")',lambda m:m.group(1)+html.escape(description,quote=True)+m.group(2),page)
 page=re.sub(r'(<meta property="og:title" content=")[^"]*(")',lambda m:m.group(1)+html.escape(title,quote=True)+m.group(2),page)
 def application_schema(m):
  graph=json.loads(m.group(1))
  for item in graph.get('@graph',[graph]):
   if item.get('@type')in ['WebApplication','SoftwareApplication','WebPage']:
    item['name']='文法學校搜尋器及入學助手'if zh else'Grammar School Finder & Helper';item['description']=description;item['dateModified']=json.loads((HERE/'finder-release.json').read_text())['modified']
  return '<script type="application/ld+json">'+json.dumps(graph,ensure_ascii=False)+'</script>'
 page=re.sub(r'<script type="application/ld\+json">(.*?)</script>',application_schema,page,flags=re.S)
 page=page.replace('</style>','\n'+(HERE/'finder-helper.css').read_text()+'\n</style>',1)
 # Revision is semantic-format invariant: canonical pretty JSON matches the original frozen source snapshots.
 canonical=lambda name:(json.dumps(json.loads((HERE/name).read_text()),ensure_ascii=False,indent=2)+'\n').encode()
 revision=hashlib.sha256(canonical('finder-directory.json')+canonical('finder-areas.json')).hexdigest()[:16]
 page=page.replace('id="finderHelper"','id="finderHelper" data-directory-revision="'+revision+'"',1)
 data_dir=ROOT/'education/data';data_dir.mkdir(parents=True,exist_ok=True)
 for source,target in [('finder-directory.json','grammar-directory.v1.json'),('finder-areas.json','grammar-area-references.v1.json')]:
  snapshot=json.loads((HERE/source).read_text());snapshot['revision']=revision;(data_dir/target).write_text(json.dumps(snapshot,ensure_ascii=False,separators=(',',':'))+'\n')
 directory=json.loads((HERE/'finder-directory.json').read_text());areas=json.loads((HERE/'finder-areas.json').read_text())
 keys=['id','national_id','name','nation','authority','official_url','official_record_url','status','classification','latitude','longitude','source_date','postcode','address','town','gender','entry_route_note']
 embedded_directory={'coverage':directory['coverage'],'schools':[{k:v for k,v in x.items()if k in keys}for x in directory['schools']]}
 embedded_areas={k:v for k,v in areas.items()if k!='districts'};embedded_areas['districts']=[{k:v for k,v in x.items()if k in ['district','latitude','longitude','included_centroids']}for x in areas['districts']]
 profiles=[json.loads(f.read_text())for f in sorted((HERE/'school-profiles').glob('*.json'))]
 js=(HERE/'finder-helper.js.template').read_text().replace('__SCHOOL_PROFILES_JSON__',json.dumps(profiles,ensure_ascii=False,separators=(',',':')).replace('</','<\\/')).replace('__PROFILE_HELPER__',(HERE/'finder-royal-latin.js.template').read_text()).replace('__ORIGIN_HELPER__',(HERE/'finder-origin.js.template').read_text()).replace('__ORIGIN_CONTRACT_JSON__',json.dumps(json.loads((HERE/'finder-origin-contract.json').read_text()),ensure_ascii=False,separators=(',',':'))).replace('__PURPOSE_CARDS_JSON__',json.dumps(json.loads((HERE/'finder-purpose-cards.json').read_text())['cards'],ensure_ascii=False,separators=(',',':')).replace('</','<\\/')).replace('__DIRECTORY_JSON__',json.dumps(embedded_directory,ensure_ascii=False,separators=(',',':')).replace('</','<\\/')).replace('__AREA_JSON__',json.dumps(embedded_areas,ensure_ascii=False,separators=(',',':')).replace('</','<\\/'))
 # Speed: the ~470 KB directory helper (identical for EN and HK) is one shared, versioned,
 # long-cacheable file instead of being inlined twice. Same code and data; it runs at the
 # same point (end of body). The page's static HTML explanation and official links stay inline.
 asset_dir=ROOT/'education/assets';asset_dir.mkdir(parents=True,exist_ok=True)
 name='grammar-finder-helper.'+hashlib.sha256(js.encode()).hexdigest()[:12]+'.js'
 for stale in asset_dir.glob('grammar-finder-helper.*.js'):
  if stale.name!=name:stale.unlink()
 (asset_dir/name).write_text(js+'\n')
 page=page.replace('</body>','<script src="/education/assets/'+name+'"></script>\n</body>')
 page=page.replace('</head>','<link rel="preload" href="/education/assets/'+name+'" as="script">\n</head>',1)
 nav='<nav class="gjump" aria-label="'+('本頁內容'if zh else'On this page')+'"><a href="#finderHelper">'+('搵學校'if zh else'Find schools')+'</a><a href="#checkedExamples">'+('已核對收生例子'if zh else'Checked admissions examples')+'</a><a href="#planningSheets">'+('準備工作紙'if zh else'Planning worksheets')+'</a></nav>'
 page,n=re.subn(r'<nav class="gjump".*?</nav>',nav,page,count=1,flags=re.S);assert n==1
 # Keep the existing one-H1 and date marker, with useful new purpose.
 page=page.replace('Grammar School Finder <span','Grammar School Finder &amp; Helper <span',1).replace('文法學校搜尋器 <span','文法學校搜尋器同準備助手 <span',1)
 return page

def worksheet_section(zh):
 base='/education/downloads/grammar-planning/'+('zh/'if zh else'')
 return '<section class="fh fh-worksheets" id="planningSheets"><h2>'+('開嚟睇得明嘅準備工作紙'if zh else'A planning worksheet you can read and use')+'</h2><p>'+('先開工作紙睇清楚欄目，或者睇虛構家庭點填。可以直接列印／儲存PDF，試算表版本另外下載。只記錄學校同申請步驟，唔好填身份文件或者小朋友敏感資料。'if zh else'Open the readable worksheet first, or see how a fictional family fills it in. Print or save as PDF; the spreadsheet export is optional. Record schools and application tasks, not identity documents or sensitive child details.')+'</p><p class="fh-actions"><a class="fh-button" href="'+base+'" target="_blank" rel="noopener noreferrer">'+('開啟準備工作紙'if zh else'Open the planning worksheet')+'</a><a class="fh-button" href="'+base+'example/" target="_blank" rel="noopener noreferrer">'+('睇填寫示範（虛構）'if zh else'See a fictional worked example')+'</a></p><details><summary>'+('用試算表嘅人：下載CSV'if zh else'For spreadsheet users: CSV downloads')+'</summary><p><a href="/education/downloads/parent-admissions-worksheet.csv" download="parent-admissions-worksheet.csv">'+('空白CSV'if zh else'Blank CSV')+'</a> · <a href="/education/downloads/parent-worked-example.csv" download="parent-worked-example.csv">'+('虛構示範CSV'if zh else'Fictional example CSV')+'</a></p></details></section>'

def build_worksheets():
 fields=[('Nation / local authority','英國構成國／地方政府'),('School and official record','學校同官方記錄'),('Intake and year group','入學年份同年級'),('Determined admissions policy / checked date','正式收生政策／核對日期'),('Assessment registration / confirmation','報考／登記確認'),('School-place application / confirmation','學位申請／提交確認'),('Supplementary form / result sharing','補充表／分享成績'),('Address / priority / evidence rules','住址／優先類別／證明要求'),('Actual deadlines / source','正式限期／來源'),('Journey and workable alternative','返學路程同可行後備'),('Unknowns / official written reply','待確認事項／官方書面回覆'),('Next action / follow-up date','下一步／跟進日期')]
 examples=[('England — Buckinghamshire Council. This is a fictional planning record using a real school’s dated policy.', '英格蘭——Buckinghamshire Council。呢份係虛構準備記錄，引用真實學校有日期嘅政策。'), ('Dr Challoner’s Grammar School, Amersham. Get Information about Schools (GIAS) unique reference number (URN): 136419. Official record: https://get-information-schools.service.gov.uk/Establishments/Establishment/Details/136419', 'Dr Challoner’s Grammar School（Amersham），Get Information about Schools（GIAS）名冊編號（URN）136419。官方記錄：https://get-information-schools.service.gov.uk/Establishments/Establishment/Details/136419'), ('September 2027 — Year 7. Check that the school’s entry category applies before proceeding.', '2027年9月——Year 7。先確認符合該校目標收生類別，再決定下一步。'), ('Determined 2027 policy: https://www.challoners.com/docs/Key_Information/Admissions/Admissions_Policy_2027.pdf\nPolicy facts checked 18 December 2026. This is not a new check of every school.', '2027正式政策：https://www.challoners.com/docs/Key_Information/Admissions/Admissions_Policy_2027.pdf\n政策內容於2026年12月18日核對，唔代表重新核對咗所有學校。'), ('Fictional status: no test-registration acknowledgement held. Do not tick complete. Ask the official Bucks/school route whether any late assessment route applies; no late test is guaranteed.', '虛構狀態：未持有報考確認，唔可以剔已完成。要向Bucks／校方正式途徑問清楚有冇適用遲考安排，唔保證會安排。'), ('Fictional status: no place-application receipt held. The normal 2027 common application form (CAF) deadline was 31 October 2026 and has passed at this example’s 19 December 2026 planning date. Check the home authority’s late-application route: https://www.gov.uk/schools-admissions/how-to-apply', '虛構狀態：未持有學位申請收件確認。2027正常議會學位志願表（CAF）限期係2026年10月31日，喺示範規劃日2026年12月19日已過。要查住址所屬議會嘅逾期申請程序：https://www.gov.uk/schools-admissions/how-to-apply'), ('School catchment supplementary form: published first-round deadline 30 November 2026 at 16:00, already passed. Fictional status: not submitted, no acknowledgement. Source: the school’s 2027 policy above; ask which later round or other route may apply.', '校網補充表：公布首輪限期係2026年11月30日16:00，已過。虛構狀態：未提交、未收到確認。來源係上方2027校方政策；要問仲有邊輪或者其他途徑適用。'), ('For the stated 2027 Year 7 catchment-priority category the policy requires continuing formal residence from 1 April 2026. Fictional family has not established that evidence. Eligibility remains unconfirmed; a new tenancy alone is not proof.', '就政策列明嘅2027Year 7校網優先類別，要求由2026年4月1日起持續正式居住。虛構家庭未有建立呢項證明；資格未確認，單靠新租約唔等於證明。'), ('Recorded official dates:31 Oct 2026 normal CAF;30 Nov 2026 at 16:00 school catchment form;1 Apr 2026 continuous-residence start for the stated category. Keep the official school policy and council instructions together; do not reuse these for another school or intake.', '已記低正式日期：正常CAF2026年10月31日；校網表2026年11月30日16:00；所列類別持續實住由2026年4月1日起。要一併保存校方政策同議會指引，唔好套用去其他學校或者年份。'), ('Journey: not yet tested at school-run time. No 30-minute claim entered. Alternative: still to choose a workable non-selective school through the relevant authority.', '返學路程：未按返學時段試過，冇填「半個鐘」呢類未核實數字。後備：仲要經相關議會揀一間實際讀得到嘅非選拔學校。'), ('Awaiting written confirmation: late assessment/application route, which allocation round might use the address, and required old/new-home evidence. Fictional status: no official reply received.', '待書面確認：遲考／逾期申請途徑、住址會喺邊輪計，同新舊地址要交乜證明。虛構狀態：未收到正式回覆。'), ('Next action: use the official school/council contact to ask the unresolved questions before committing to a move. Save the real reply/reference if one is issued. Set your own follow-up reminder after the enquiry; this is not a school deadline. Nothing has been sent by Jaemi.', '下一步：經校方／議會官方聯絡途徑問清楚未解問題，再決定搬唔搬。真係收到回覆／編號先記低。查詢後自己設跟進提醒，唔係校方限期。Jaemi冇代你發出任何查詢。')]
 for zh in [False,True]:
  for example in [False,True]:
   rel='education/downloads/grammar-planning/'+('zh/'if zh else'')+('example/'if example else'');u='https://jaemispace.com/'+rel
   title=('文法學校入學準備工作紙｜'+('虛構填寫示範'if example else'逐項準備同列印')if zh else'Grammar school planning worksheet | '+('Fictional worked example'if example else'Blank planning sheet'))
   desc=('一份可以直接閱讀、填寫同列印嘅文法學校準備工作紙。分開記錄報考、學位申請、住址規則同待確認事項，亦有虛構填寫示範；唔收集小朋友資料。'if zh else'A readable school admissions planning worksheet with separate test, application, address and follow-up tasks. Print or save privately; no child details needed.')
   h1=('虛構填寫示範'if example else'文法學校準備工作紙')if zh else('Fictional worked example'if example else'Grammar school planning worksheet')
   intro=('呢份虛構準備記錄，引用2026年12月18日核對嘅Dr Challoner’s 2027政策。任務狀態同未回覆查詢只係示範，冇提交申請或者發出查詢，亦唔可以將日期抄去其他學校／年份。'if example else'每間學校、每個入學年份用一份。先查官方資料，未知就寫「待書面確認」。Jaemi唔會儲存或者傳送你填嘅內容；瀏覽器可能會保留或者還原表格。請列印／儲存PDF自己留底。')if zh else('This is a fictional planning record using Dr Challoner’s 2027policy facts checked 18 December 2026. Task statuses and unanswered enquiries are illustrative; no application or enquiry has been submitted. Do not copy these dates to another school or intake.'if example else'Use one sheet per school and intake. Check official sources first; mark unknowns awaiting written confirmation. Jaemi does not save or send these entries. Your browser may retain or restore form values. Print or save as PDF to keep your own copy.')
   rows=''
   for i,(en,tc)in enumerate(fields):
    label=tc if zh else en
    value=examples[i][1 if zh else 0]if example else''
    cell='<p>'+html.escape(value)+'</p>'if example else'<label for="f'+str(i)+'" class="sr">'+html.escape(label)+'</label><textarea id="f'+str(i)+'" rows="3" placeholder="'+('待書面確認'if zh else'Awaiting written confirmation')+'"></textarea><div class="print-value" id="pv'+str(i)+'"></div>'
    rows+='<section class="field"><h2>'+str(i+1)+'. '+html.escape(label)+'</h2>'+cell+'</section>'
   base='/education/downloads/grammar-planning/'+('zh/'if zh else'')
   page='<!doctype html><html lang="'+('zh-HK'if zh else'en-GB')+'"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,follow"><title>'+html.escape(title)+'</title><meta name="description" content="'+html.escape(desc,quote=True)+'"><link rel="canonical" href="'+u+'"><meta property="og:title" content="'+html.escape(title,quote=True)+'"><meta property="og:description" content="'+html.escape(desc,quote=True)+'"><meta property="og:image" content="https://jaemispace.com/education/og.png"><meta property="og:url" content="'+u+'"><script type="application/ld+json">'+json.dumps({'@context':'https://schema.org','@type':'WebPage','name':title,'url':u,'inLanguage':'zh-HK'if zh else'en-GB'},ensure_ascii=False)+'</script><link rel="stylesheet" href="/education/downloads/grammar-planning/worksheet.css"></head><body><main><nav><a href="/education/'+('zh/'if zh else'')+'topics/school-and-family/grammar-school-finder/#planningSheets">'+('返去搜尋器'if zh else'Back to the Finder')+'</a><a href="'+base+(''if example else'example/')+'">'+(('開空白工作紙'if example else'睇虛構填寫示範')if zh else('Open the blank worksheet'if example else'See the fictional example'))+'</a></nav><h1>'+h1+'</h1><p>'+intro+'</p><p class="note">'+('唔好填姓名、完整住址、身份文件、考生編號或者小朋友敏感資料。呢份係私人準備表，唔係正式申請。'if zh else'Do not enter names, home addresses, identity documents, candidate numbers or sensitive child details. This is a private planning sheet, not an official application.')+'</p><button type="button" id="print">'+('列印／儲存PDF'if zh else'Print / save as PDF')+'</button>'+rows+'<p><a href="https://jaemispace.com/" target="_blank" rel="noopener noreferrer">Jaemi Space '+('主頁'if zh else'home')+'</a></p></main><script>function syncPrintValues(){document.querySelectorAll("textarea").forEach(e=>{const p=document.getElementById("pv"+e.id.slice(1));if(p)p.textContent=e.value;});}document.addEventListener("input",syncPrintValues);window.addEventListener("beforeprint",syncPrintValues);document.getElementById("print").addEventListener("click",()=>{syncPrintValues();window.print();});syncPrintValues();</script></body></html>'
   p=ROOT/rel/'index.html';p.parent.mkdir(parents=True,exist_ok=True);p.write_text(page.rstrip('\n')+'\n')
 css=ROOT/'education/downloads/grammar-planning/worksheet.css';css.write_text('body{font:17px/1.6 system-ui,sans-serif;color:#0b1a4a;margin:0;background:#f4f7ff}main{max-width:900px;margin:30px auto;padding:24px;background:white}h1{line-height:1.2}h2{font-size:18px;margin-bottom:8px}.field{margin:20px 0;break-inside:avoid}.field p{white-space:pre-wrap;overflow-wrap:anywhere}textarea{box-sizing:border-box;width:100%;font:inherit;padding:12px;border:1px solid #7281a4;border-radius:8px;resize:vertical}button,a{min-height:44px;display:inline-flex;align-items:center;color:#075f52}button{font:inherit;padding:10px 16px;cursor:pointer}nav{display:flex;gap:16px;flex-wrap:wrap}.note{background:#fff6d6;padding:14px}.print-value{display:none}.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}:focus-visible{outline:3px solid #3d7bff;outline-offset:3px}@media(max-width:600px){main{margin:0;padding:18px}}@media print{body{background:white;font-size:11pt}main{margin:0;padding:0;max-width:none}nav,button{display:none!important}textarea{display:none!important}.print-value{display:block;white-space:pre-wrap;overflow-wrap:anywhere;min-height:90px;border:1px solid #999;padding:10px}h1{font-size:23pt}.field{margin:12px 0}a{color:black}}\n')
