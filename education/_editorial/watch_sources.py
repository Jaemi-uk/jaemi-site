#!/usr/bin/env python3
"""Read-only primary-source change detector. Never changes claims, articles or dates."""
from pathlib import Path
from html.parser import HTMLParser
from urllib.request import Request,urlopen
from urllib.error import HTTPError,URLError
import argparse,datetime,hashlib,json,re
HERE=Path(__file__).resolve().parent
class MainText(HTMLParser):
 def __init__(self):super().__init__();self.depth=0;self.skip=0;self.parts=[]
 def handle_starttag(self,t,a):
  if t=='main':self.depth+=1
  if self.depth and t in ('script','style','nav','header','footer'):self.skip+=1
 def handle_endtag(self,t):
  if self.depth and t in ('script','style','nav','header','footer') and self.skip:self.skip-=1
  if t=='main' and self.depth:self.depth-=1
 def handle_data(self,s):
  if self.depth and not self.skip:self.parts.append(s)
def normalise(raw):
 p=MainText();p.feed(raw);s=re.sub(r'\s+',' ',' '.join(p.parts)).strip()
 if len(s)<200:raise ValueError('No substantial main content; possible challenge or changed page structure')
 return s
def fetch(url):
 req=Request(url,headers={'User-Agent':'Jaemi-Editorial-Source-Watch/1.0 (read-only public guidance check)'})
 with urlopen(req,timeout=30) as r:
  if r.status!=200:raise ValueError('Unexpected HTTP '+str(r.status))
  final=r.url
  if not final.startswith('https://'):raise ValueError('Unexpected non-HTTPS redirect')
  return normalise(r.read().decode('utf-8')),final

def run(registry,baselines,today,fetcher=fetch):
 articles=json.loads((HERE/'articles.json').read_text())['articles'];rows=[]
 for url,b in baselines['sources'].items():
  ids=[k for k,c in registry['claims'].items() if c['source']==url]
  affected=[a['path'] for a in articles if any(k in a['claim_ids'] for k in ids)]
  policies=[p for p in registry.get('policy_watch',[]) if p['source']==url]
  affected=list(dict.fromkeys(affected+[path for p in policies for path in p['affected_pages']]))
  row={'source':url,'claim_ids':ids,'policy_ids':[p['id'] for p in policies],'affected_pages':affected,'baseline_date':b['captured_on'],'status':None}
  try:
   content,final=fetcher(url);digest=hashlib.sha256(content.encode()).hexdigest()
   row.update(final_url=final,current_sha256=digest,status='unchanged'if digest==b['main_text_sha256']else'source_changed_review_required')
  except (HTTPError,URLError,ValueError,TimeoutError,OSError) as e:row.update(status='source_unavailable',error=str(e))
  row['overdue_claim_ids']=[k for k in ids if (today-datetime.date.fromisoformat(registry['claims'][k]['verified_on'])).days>registry['claims'][k]['review_after_days']]
  row['overdue_policy_ids']=[p['id'] for p in policies if (today-datetime.date.fromisoformat(p['verified_on'])).days>30]
  rows.append(row)
 return {'checked_at_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'mode':'read-only; no claim/article changes or publication','attention_required':any(r['status']!='unchanged'or r['overdue_claim_ids']or r['overdue_policy_ids']for r in rows),'results':rows}
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',type=Path,default=Path('education-source-watch-report.json'));args=p.parse_args()
 result=run(json.loads((HERE/'facts.json').read_text()),json.loads((HERE/'source-baselines.json').read_text()),datetime.datetime.now(datetime.timezone.utc).date())
 args.output.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
 for r in result['results']:print(r['status'],r['source'],'overdueClaims='+','.join(r['overdue_claim_ids']),'overduePolicies='+','.join(r['overdue_policy_ids']))
 # An attention result fails the workflow so an available owner can see the failed run.
 raise SystemExit(2 if result['attention_required'] else 0)
