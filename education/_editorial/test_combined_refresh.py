"""Scoped globalisation and four-page navigation contracts, without browser claims."""
import copy,hashlib,html,json,re,unittest
from pathlib import Path
import ai_refresh as ai
from education_navigation import education_navigation,STYLE
HERE=Path(__file__).parent
TEMPLATES={p['path']:p['html']for p in json.loads((HERE/'remaining-page-templates.json').read_text())['pages']}
class CombinedRefreshTests(unittest.TestCase):
 def test_daily_source_is_complete_and_rejects_unknown_publisher_body(self):
  for a in ai.DAILY['articles']:
   path=a['target_path'];base=TEMPLATES[path];out=ai.refresh_ai(base,path,'2026-12-20')
   self.assertIn('<h1>'+html.escape(a['title'])+'</h1>',out)
   self.assertIn('data-ai-refresh=',out)
   self.assertEqual(len(re.findall(r'<button class="cp"',out)),10)
   self.assertIn('2027',out);self.assertIn('chatgpt.com/',out)
   self.assertNotIn('AI for everyday UK life',out);self.assertNotIn('用 AI 搞掂英國日常',out)
   schema=[json.loads(s)for s in re.findall(r'<script type="application/ld\+json">(.*?)</script>',out,re.S)]
   faq=next(x for g in schema for x in g.get('@graph',[g])if x.get('@type')=='FAQPage')
   self.assertEqual([q['acceptedAnswer']['text']for q in faq['mainEntity']],[q['answer']for q in a['faq']])
   with self.assertRaisesRegex(ValueError,'Unknown AI publisher body'):
    ai.refresh_ai(base.replace('<div class="abody">','<div class="abody"><p>Unknown later publisher addition</p>',1),path,'2026-12-20')
 def test_matching_related_cards_and_schema_include_deep_and_daily_titles(self):
  for path,a in ai.LABELS.items():
   href='/'+path.removesuffix('index.html')
   fixture='<a class="ac " href="'+href+'"><div class="ab"><em>Category</em><b>OLD</b><span>OLD</span><i>OLD</i></div></a>'
   fixture+='<script type="application/ld+json">'+json.dumps({'@type':'ListItem','url':'https://jaemispace.com'+href,'name':'OLD'})+'</script>'
   out=ai.related_labels(fixture);self.assertNotIn('OLD',out);self.assertIn(html.escape(a['title']),out)
 def test_all_ten_rendered_guides_have_consistent_metadata_without_stale_howto(self):
  for path,a in ai.LABELS.items():
   page=(HERE.parents[1]/path).read_text()
   graph=[x for raw in re.findall(r'<script type="application/ld\+json">(.*?)</script>',page,re.S)for x in json.loads(raw).get('@graph',[])]
   self.assertFalse(any(x.get('@type')=='HowTo'for x in graph),path)
   article=next(x for x in graph if x.get('@type')=='Article')
   self.assertEqual(article['headline'],a['title']);self.assertEqual(article['name'],a['title']);self.assertEqual(article['description'],a['description'])
   self.assertEqual(article['url'],'https://jaemispace.com/'+path.removesuffix('index.html'))
   self.assertEqual(article['speakable']['cssSelector'],['.uh h1','.uh .ul'])
   self.assertIn('<h1>'+html.escape(a['title'])+'</h1>',page);self.assertIn('<p class="ul">'+html.escape(a.get('lead') or a['description'])+'</p>',page)
   breadcrumb=next(x for x in graph if x.get('@type')=='BreadcrumbList')
   self.assertEqual(breadcrumb['itemListElement'][-1]['name'],a['title'])
 def test_home_cards_and_hub_search_use_reviewed_titles(self):
  for lang in ['en','zh']:
   prefix='education/'+('zh/'if lang=='zh'else'')
   home=(HERE.parents[1]/prefix/'index.html').read_text()
   self.assertNotIn('AI for everyday UK life',home);self.assertNotIn('用 AI 搞掂英國日常',home)
   hub=(HERE.parents[1]/prefix/'topics/index.html').read_text()
   index=json.loads(re.search(r',I=(\[.*?\]),cs=document\.querySelectorAll',hub,re.S).group(1))
   self.assertNotIn('UK tests, licences and life',hub);self.assertNotIn('知識庫：英國考試、牌照同生活',hub)
   self.assertIn('practical skills and guides'if lang=='en'else'學技能、搵方向',hub)
   for path,a in ai.LABELS.items():
    if a['lang']!=lang:continue
    matches=[x for x in index if x['t']==a['title']]
    self.assertEqual(len(matches),1,path);self.assertIn(a['description'].lower(),matches[0]['q'])
 def test_navigation_is_exactly_four_pages_and_wraps_at_small_widths(self):
  fixture='<h1>Knowledge hub</h1><p class="ul"><b style="color:#fff">UK tests, licences and everyday life, made simple.</b> Short, practical guides with examples, checklists and the English words you need. Checked against official sources, free for everyone.</p><style></style><nav class="gnav" aria-label="Main"><a href="/education/topics/">Knowledge Hub</a></nav>'
  paths=['education/index.html','education/zh/index.html','education/topics/index.html','education/zh/topics/index.html']
  for p in paths:
   local=fixture
   if '/zh/'in p:local=local.replace('<b style="color:#fff">UK tests, licences and everyday life, made simple.</b> Short, practical guides with examples, checklists and the English words you need. Checked against official sources, free for everyone.','<b style="color:#fff">英國考試、牌照同生活，講到你明。</b> 實用短指南，有例子、清單同你要識嘅英文字。資料對照官方來源，人人免費睇。')
   out=education_navigation(local,p);self.assertEqual(out.count('data-school-helper-nav="link"'),1)
   self.assertIn('min-height:44px',out);self.assertIn('flex-wrap:wrap',out)
   self.assertEqual(education_navigation(out,p),out)
  for p in ['education/topics/ai-and-tech/ai-for-everyday-life/index.html','education/topics/school-and-family/grammar-school-finder/index.html','member/index.html']:
   self.assertEqual(education_navigation(fixture,p),fixture)
  self.assertIn('@media(max-width:430px)',STYLE)
if __name__=='__main__':unittest.main()
