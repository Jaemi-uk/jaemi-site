import json, re, unittest
from pathlib import Path
from hub_ux import hub_ux, career_navigation, CAREER

ROOT = Path(__file__).resolve().parents[2]

class HubUXTests(unittest.TestCase):
 def test_generated_hubs_scope_and_labels(self):
  plan=json.loads((Path(__file__).parent/'expansion/plan.json').read_text())
  for locale in ['', 'zh/']:
   for tail in ['']+[c+'/' for c in plan['categories']]:
    path='education/'+locale+'topics/'+tail+'index.html';page=(ROOT/path).read_text()
    with self.subTest(path=path):
     self.assertEqual(hub_ux(page,path),page,'Hub presentation must be idempotent')
     if tail:
      self.assertEqual(page.count('data-guide-source-dates="true"'),1)
      self.assertNotRegex(page,r'<span class="ok"[^>]*>[^<]*(?:Checked against|對照)')
     if tail=='career-change/':
      self.assertIn('<h1>'+CAREER['zh' if locale else 'en']+'</h1>',page)
      self.assertNotIn('getting your profession recognised.',page)
 def test_navigation_cannot_change_teaching_body_or_policy_dates(self):
  page='<a href="/education/topics/career-change/">Career change</a><div class="abody"><p>Career change</p></div></div><p class="kk">Next</p><span data-last-updated="2026-12-18"></span>'
  new=career_navigation(page,'education/topics/career-change/example/index.html')
  self.assertIn('>Careers and career change</a>',new)
  self.assertIn('<div class="abody"><p>Career change</p>',new)
  self.assertIn('data-last-updated="2026-12-18"',new)

if __name__=='__main__':unittest.main()
