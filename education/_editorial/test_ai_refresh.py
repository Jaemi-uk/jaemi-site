"""AI source updates propagate, no-op remains stable, unknown source edits stop."""
from pathlib import Path
import json,re,shutil,subprocess,tempfile,unittest,html
import ai_refresh
HERE=Path(__file__).resolve().parent;ROOT=HERE.parents[1]

class AITaskRefreshTests(unittest.TestCase):
 def test_related_cards_and_collection_schema_keep_the_same_reviewed_title(self):
  for path,a in ai_refresh.ARTICLES.items():
   href='/'+path.removesuffix('index.html');url='https://jaemispace.com'+href
   fixture='<a class="ac " href="'+href+'"><div class="ab"><em>AI</em><b>Stale title</b><span>Stale description</span><i>5 min read</i></div></a>'
   fixture+='<script type="application/ld+json">'+json.dumps({'@type':'ItemList','itemListElement':[{'@type':'ListItem','position':1,'url':url,'name':'Stale title'}]})+'</script>'
   output=ai_refresh.related_labels(fixture)
   self.assertIn('<b>'+html.escape(a['title'])+'</b>',output);self.assertNotIn('Stale title',output);self.assertNotIn('Stale description',output)
   obj=json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>',output,re.S).group(1));self.assertEqual(obj['itemListElement'][0]['name'],a['title'])
 def test_reviewed_source_faq_and_date_propagate_and_unknown_edits_are_blocked(self):
  with tempfile.TemporaryDirectory()as tmp:
   root=Path(tmp);h=root/'education/_editorial';shutil.copytree(HERE,h,ignore=shutil.ignore_patterns('__pycache__'))
   data=json.loads((h/'ai-refresh.json').read_text());paths={a['target_path']for a in data['articles']}
   corrections=json.loads((h/'corrections.json').read_text())
   corrections['pages']=[a for a in corrections['pages']if a['path']in paths]
   for a in corrections['pages']:
    a['modified']='2026-12-20';p=root/a['path'];p.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(ROOT/a['path'],p)
   (h/'corrections.json').write_text(json.dumps(corrections))
   shutil.copy2(ROOT/'education/sitemap.xml',root/'education/sitemap.xml')
   for a in data['articles']:a['faq'][0]['answer']='PRIVATE FIXTURE: reviewed FAQ source propagation.'
   (h/'ai-refresh.json').write_text(json.dumps(data))
   build=lambda:subprocess.run(['python3',str(h/'build_corrections.py')],capture_output=True,text=True)
   r=build();self.assertEqual(r.returncode,0,r.stderr+r.stdout)
   before={}
   for path in paths:
    page=(root/path).read_text();self.assertIn('data-last-updated="2026-12-20"',page)
    self.assertIn('<p>PRIVATE FIXTURE: reviewed FAQ source propagation.</p>',page)
    schema=json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>',page,re.S).group(1))
    faq=next(x for x in schema['@graph']if x['@type']=='FAQPage');self.assertEqual(faq['mainEntity'][0]['acceptedAnswer']['text'],'PRIVATE FIXTURE: reviewed FAQ source propagation.')
    article=next(x for x in schema['@graph']if x['@type']=='Article');self.assertEqual(article['dateModified'],'2026-12-20');self.assertNotIn('5-minute',article['headline'])
    before[path]=(root/path).read_bytes()
   r=build();self.assertEqual(r.returncode,0,r.stderr+r.stdout);self.assertTrue(all((root/p).read_bytes()==v for p,v in before.items()))
   # A later HTML publisher edit, even retaining our refresh marker, is not overwritten.
   path=next(iter(paths));p=root/path;p.write_text(p.read_text().replace('</h1>',' publisher addition</h1>',1))
   r=build();self.assertNotEqual(r.returncode,0);self.assertIn('Upstream changed',r.stderr+r.stdout)
   p.write_bytes(before[path])
   # A changed publisher base body is also rejected rather than silently discarded.
   corrections['pages'][0]['base_html']=corrections['pages'][0]['base_html'].replace('<div class="abody">','<div class="abody"><p>Unreviewed source addition.</p>',1)
   (h/'corrections.json').write_text(json.dumps(corrections));r=build();self.assertNotEqual(r.returncode,0);self.assertIn('Unknown AI publisher body',r.stderr+r.stdout)

if __name__=='__main__':unittest.main()
