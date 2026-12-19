"""Source-value and date propagation across actual generated guide surfaces."""
import copy,json,re,unittest
from pathlib import Path
from unittest.mock import patch
import deep_refresh as deep
from common import enrich
HERE=Path(__file__).parent
TEMPLATES={p['path']:p['base_html']for p in json.loads((HERE/'corrections.json').read_text())['pages']}
class DeepRefreshTests(unittest.TestCase):
 def test_b1_fee_reaches_facts_body_glance_and_faq_in_both_locales(self):
  claims=copy.deepcopy(deep.VALUES);claims['trinity_b1_fee']['value']='971'
  with patch.object(deep,'VALUES',claims):
   for a in deep.PAGES.values():
    if a['topic']!='english_settlement':continue
    p=deep.apply_deep_refresh(TEMPLATES[a['path']],a['path'])
    facts=p.split('<div class="deep-facts">',1)[1].split('<h2 id="who">',1)[0]
    body=p.split('<h2 id="booking">',1)[1].split('<h2 id="identity">',1)[0]
    glance=p.split('<h2 id="glance">',1)[1].split('<h2 id="faq">',1)[0]
    faq=p.split('<h2 id="faq">',1)[1].split('<div class="src"',1)[0]
    for surface in [facts,body,glance,faq]:self.assertIn('971',surface)
    graphs=[json.loads(s)for s in re.findall(r'<script type="application/ld\+json">(.*?)</script>',p,re.S)]
    answers=[z['acceptedAnswer']['text']for g in graphs for x in g.get('@graph',[g])if x.get('@type')=='FAQPage'for z in x['mainEntity']]
    self.assertTrue(any('971'in answer for answer in answers))
 def test_source_modified_date_reaches_article_metadata(self):
  pages=copy.deepcopy(deep.PAGES)
  for a in pages.values():a['modified']='2026-12-20'
  with patch.object(deep,'PAGES',pages):
   for path in pages:
    self.assertEqual(deep.deep_refresh_modified(path),'2026-12-20')
    p=deep.apply_deep_refresh(TEMPLATES[path],path)
    self.assertIn('"dateModified": "2026-12-20"',p)
    presented,_=enrich(p,path,modified_date=deep.deep_refresh_modified(path))
    self.assertIn('data-last-updated="2026-12-20"',presented)
 def test_unknown_page_is_unchanged(self):
  self.assertEqual(deep.apply_deep_refresh('owner content','education/owner-page/index.html'),'owner content')
if __name__=='__main__':unittest.main()
