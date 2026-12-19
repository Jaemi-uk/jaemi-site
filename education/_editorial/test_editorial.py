"""Behavioural regression checks for propagation and source-watch failure states."""
import copy,datetime,hashlib,importlib.util,json,re,shutil,subprocess,tempfile,unittest
from pathlib import Path
from urllib.error import URLError
HERE=Path(__file__).resolve().parent;ROOT=HERE.parents[1]
spec=importlib.util.spec_from_file_location('watch',HERE/'watch_sources.py');watch=importlib.util.module_from_spec(spec);spec.loader.exec_module(watch)
class EditorialTests(unittest.TestCase):
 def test_change_detector_distinguishes_changed_unavailable_and_overdue(self):
  registry=json.loads((HERE/'facts.json').read_text());content='Verified public primary guidance body.'
  sources={u:{'captured_on':'2026-12-19','main_text_sha256':hashlib.sha256(content.encode()).hexdigest()}for u in set(c['source']for c in registry['claims'].values())}
  sources.update({p['source']:{'captured_on':'2026-12-19','main_text_sha256':hashlib.sha256(content.encode()).hexdigest()}for p in registry.get('policy_watch',[])})
  baseline={'sources':sources};today=datetime.date(2026,12,19)
  a=watch.run(registry,baseline,today,lambda u:(content,u));self.assertFalse(a['attention_required']);self.assertEqual({r['status']for r in a['results']},{'unchanged'})
  b=watch.run(registry,baseline,today,lambda u:(content+' material change',u));self.assertTrue(b['attention_required']);self.assertEqual({r['status']for r in b['results']},{'source_changed_review_required'});self.assertTrue(all(r['affected_pages']for r in b['results']))
  def unavailable(u):raise URLError('fixture outage')
  c=watch.run(registry,baseline,today,unavailable);self.assertEqual({r['status']for r in c['results']},{'source_unavailable'})
  d=watch.run(registry,baseline,today+datetime.timedelta(days=31),lambda u:(content,u));self.assertTrue(d['attention_required']);self.assertTrue(all(r['overdue_claim_ids']or r['overdue_policy_ids']for r in d['results']));self.assertTrue(any(r['overdue_policy_ids']for r in d['results']))
 def test_one_fact_edit_propagates_to_both_locales_and_all_rendered_positions(self):
  with tempfile.TemporaryDirectory()as tmp:
   root=Path(tmp);h=root/'education/_editorial';shutil.copytree(HERE,h,ignore=shutil.ignore_patterns('__pycache__'))
   data=json.loads((h/'articles.json').read_text())
   for a in data['articles']:
    p=root/a['path'];p.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(ROOT/a['path'],p)
   shutil.copy2(ROOT/'education/sitemap.xml',root/'education/sitemap.xml')
   registry=json.loads((h/'facts.json').read_text())
   for article in data['articles']:article['modified']='2026-12-20'
   (h/'articles.json').write_text(json.dumps(data))
   for k,c in registry['claims'].items():c['value']={'wait':'97','gpdays':'98','refusal':'99'}[k]
   (h/'facts.json').write_text(json.dumps(registry))
   subprocess.run(['python3',str(h/'build_articles.py')],check=True,capture_output=True)
   for a in data['articles']:
    page=(root/a['path']).read_text();self.assertIn('data-last-updated="2026-12-20"',page);facts=re.search(r'<div class="facts">.*?(?=<h2 id="who")',page,re.S).group();table=re.search(r'<h2 id="glance">.*?</table>',page,re.S).group();body=re.search(r'<h2 id="who">.*?(?=<h2 id="example")',page,re.S).group();faq=re.search(r'<h2 id="faq">.*?(?=<div class="src")',page,re.S).group()
    schema=json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>',page,re.S).group(1));faq_schema=next(x for x in schema['@graph']if x['@type']=='FAQPage');self.assertEqual(next(x for x in schema['@graph']if x['@type']=='Article')['dateModified'],'2026-12-20')
    for k in a['claim_ids']:
     value=registry['claims'][k]['value']
     for label,location in [('facts',facts),('table',table),('body',body),('FAQ',faq),('schema',json.dumps(faq_schema))]:self.assertIn(value,location,a['path']+' '+label)
   public=json.loads((root/'education/data/facts.v1.json').read_text());self.assertEqual({c['value']for c in public['claims']},{'97','98','99'})
   self.assertTrue(all(('data-facts-revision="'+public['revision']+'"')in(root/a['path']).read_text()for a in data['articles']))
   before={a['path']:(root/a['path']).read_bytes()for a in data['articles']}
   manifest_before=(h/'build-manifest.json').read_bytes()
   self.assertNotEqual(json.loads(manifest_before)['built_utc'],json.loads((HERE/'build-manifest.json').read_text())['built_utc'],'Changed content must refresh build metadata')
   subprocess.run(['python3',str(h/'build_articles.py')],check=True,capture_output=True)
   self.assertTrue(all((root/p).read_bytes()==b for p,b in before.items()),'No-op rebuild changed article or dates')
   self.assertEqual((h/'build-manifest.json').read_bytes(),manifest_before,'No-op rebuild changed manifest metadata')
   first=root/data['articles'][0]['path'];first.write_text(first.read_text().replace('</h1>',' publisher edit</h1>',1))
   blocked=subprocess.run(['python3',str(h/'build_articles.py')],capture_output=True,text=True)
   self.assertNotEqual(blocked.returncode,0);self.assertIn('Upstream changed',blocked.stderr+blocked.stdout)
 def test_corrected_guide_update_date_is_taken_from_source(self):
  with tempfile.TemporaryDirectory()as tmp:
   root=Path(tmp);h=root/'education/_editorial';shutil.copytree(HERE,h,ignore=shutil.ignore_patterns('__pycache__'))
   a=json.loads((h/'corrections.json').read_text())['pages'][0];a['modified']='2026-12-20'
   (h/'corrections.json').write_text(json.dumps({'pages':[a]}))
   page=root/a['path'];page.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(ROOT/a['path'],page)
   shutil.copy2(ROOT/'education/sitemap.xml',root/'education/sitemap.xml')
   subprocess.run(['python3',str(h/'build_corrections.py')],check=True,capture_output=True)
   output=page.read_text();self.assertIn('data-last-updated="2026-12-20"',output)
   schema=json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>',output,re.S).group(1))
   self.assertEqual(next(x for x in schema['@graph']if x['@type']=='Article')['dateModified'],'2026-12-20')

if __name__=='__main__':unittest.main()
