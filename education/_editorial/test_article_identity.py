import unittest,re,json
from article_identity import article_identity,membership_return
from expansion import frozen_registry,ROOT
class ArticleIdentityTests(unittest.TestCase):
 def test_real_legacy86_policy_dates_and_wording_preserved(self):
  rows=frozen_registry()[0]['articles'];self.assertEqual(len(rows),86)
  for row in rows:
   path=row['url'].removeprefix('https://jaemispace.com/')+'index.html';old=(ROOT/path).read_text();new=article_identity(old,path)
   with self.subTest(path=path):
    abody=lambda s:s.split('<div class="abody">',1)[1].split('</div></div><p class="kk">',1)[0]
    self.assertEqual(abody(old),abody(new));self.assertEqual(re.findall(r'data-last-updated="([^"]+)"',old),re.findall(r'data-last-updated="([^"]+)"',new))
    def dates(s):
     graph=[]
     for raw in re.findall(r'<script type="application/ld\+json">(.*?)</script>',s,re.S):
      o=json.loads(raw);graph+=o.get('@graph',[o])
     return[(a.get('dateModified'),a.get('datePublished'))for a in graph if a.get('@type')=='Article']
    self.assertEqual(dates(old),dates(new));self.assertEqual(article_identity(new,path),new,'Identity helper must be idempotent')
 def test_explicit_course_cta_stays_course(self):
  s='<header class="top"><a href="/member/?next=https%3A%2F%2Fjaemispace.com%2Feducation%2Flife-in-the-uk%2F">Join the Life in the UK course</a><a href="/member/?next=https://evil.example/#login">Sign in</a></header>'
  out=membership_return(s,'https://jaemispace.com/education/topics/career-change/test/',False)
  self.assertIn('Join the Life in the UK course',out);self.assertIn('/member/?next=https%3A%2F%2Fjaemispace.com%2Feducation%2Flife-in-the-uk%2F',out);self.assertNotIn('evil.example',out);self.assertIn('&amp;return=',out)
