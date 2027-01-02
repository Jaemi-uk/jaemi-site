"""Meaningful source, graph and propagation mutations. All writes confined to temporary fixtures."""
import copy,hashlib,json,re,shutil,subprocess,sys,tempfile,unittest
from pathlib import Path
import expansion as ex
from urllib.parse import quote

class ExpansionTests(unittest.TestCase):
 def test_source_mutations_fail_closed(self):
  _,plan=ex.frozen_registry();topics=ex.load_topics();claims=ex.read(ex.DATA/'claims.json')['claims'];ex.validate_corpus(topics,plan,claims)
  mutations={
   'missing_locale':lambda a:a[0]['locales'].pop('zh'),
   'duplicate_id':lambda a:a[1].update(id=a[0]['id']),
   'duplicate_intent':lambda a:a[1].update(intent=a[0]['intent']),
   'duplicate_body':lambda a:a[1]['locales']['en'].update(body_html=a[0]['locales']['en']['body_html']),
   'unknown_token':lambda a:a[0]['locales']['en'].update(lead='{{claim:not.registered}}'),
   'missing_body_links':lambda a:a[0]['locales']['en'].update(body_html=re.sub(r'<a\b[^>]*>(.*?)</a>',r'\1',a[0]['locales']['en']['body_html'],flags=re.S)),
   'raw_FAQ_markup':lambda a:a[0]['locales']['en']['faqs'][0].update(a='<a href="https://example.com">not plaintext</a>')}
  for name,change in mutations.items():
   with self.subTest(name=name):
    a=copy.deepcopy(topics);change(a)
    with self.assertRaises((AssertionError,ValueError,KeyError)):ex.validate_corpus(a,plan,claims)
 def test_plan_migration_cannot_recertify_original_or_new_paths(self):
  with tempfile.TemporaryDirectory()as tmp:
   data=Path(tmp);shutil.copy(ex.DATA/'baseline.json',data/'baseline.json');plan=ex.read(ex.DATA/'plan.json');old_data,old_sha=ex.DATA,ex.PLAN_SHA
   try:
    ex.DATA=data
    for index in [0,38]:
     with self.subTest(index=index):
      changed=copy.deepcopy(plan);changed['articles'][index]['slug']='unapproved-path';raw=(json.dumps(changed,ensure_ascii=False,indent=2)+'\n').encode();(data/'plan.json').write_bytes(raw);ex.PLAN_SHA=hashlib.sha256(raw).hexdigest()
      with self.assertRaises(AssertionError):ex.frozen_registry()
   finally:ex.DATA,ex.PLAN_SHA=old_data,old_sha
 def test_conflicting_claim_is_transactional(self):
  _,plan=ex.frozen_registry();topics=ex.load_topics();a=next(copy.deepcopy(t)for t in topics if t['claim_ids']);key=a['claim_ids'][0];claims=ex.read(ex.DATA/'claims.json')['claims'];c=copy.deepcopy(claims[key]);source=c.pop('source');source['id']='mutation-source';a['sources'].append(source);c['source_id']=source['id'];c['value']['en']='Deliberately conflicting fixture value';a['claims']={key:c}
  with tempfile.TemporaryDirectory()as tmp:
   data=Path(tmp)/'expansion';shutil.copytree(ex.DATA,data);packet=Path(tmp)/'packet.json';packet.write_text(json.dumps(a));before=(data/'claims.json').read_bytes();old=ex.DATA
   try:
    ex.DATA=data
    with self.assertRaisesRegex(ValueError,'Conflicting canonical claim'):ex.import_packets([packet])
    self.assertEqual(before,(data/'claims.json').read_bytes())
   finally:ex.DATA=old
 def test_central_fact_changes_both_locales_and_schema(self):
  topics=ex.load_topics();claims=copy.deepcopy(ex.read(ex.DATA/'claims.json')['claims']);a=next(copy.deepcopy(t)for t in topics if t['claim_ids']);key=a['claim_ids'][0];a['modified']='2026-12-19'  # older than the mutated claim, so the shown date must come from the claim
  for lang in ['en','zh']:
   a['locales'][lang]['lead']='{{claim:'+key+'}}';a['locales'][lang]['faqs'][0]['a']='{{claim:'+key+'}}';claims[key]['value'][lang]='MUTATED-FACT-'+lang;claims[key]['verified_on']='2026-12-20'
   shell=(ex.ROOT/('education/'+('zh/'if lang=='zh'else'')+'topics/driving/theory-test/index.html')).read_text();page,date=ex.article_html(a,lang,claims,shell)
   self.assertGreaterEqual(page.count('MUTATED-FACT-'+lang),3);self.assertEqual(date,'2026-12-20');self.assertIn('data-last-updated="2026-12-20"',page)
 def test_output_graph_mutations_fail(self):
  with tempfile.TemporaryDirectory()as tmp:
   root=Path(tmp);shutil.copytree(ex.ROOT/'education',root/'education',ignore=shutil.ignore_patterns('__pycache__'));(root/'_home').mkdir();[shutil.copy2(ex.ROOT/'_home'/f,root/'_home'/f)for f in ('courses.py','courses.json','dated.py','seasonal.json')];h=root/'education/_editorial';gate=h/'check_expansion.py';manifest=h/'expansion/build-manifest.json';original_manifest=manifest.read_text()
   def run():return subprocess.run([sys.executable,str(gate)],capture_output=True,text=True)
   self.assertEqual(run().returncode,0,'Unmutated temporary baseline must pass')
   a=ex.load_topics()[0];article=Path(ex.topic_path(a,'en'));hub=Path('education/topics/index.html');sitemap=Path('education/sitemap.xml');url=ex.url_for(str(article));rel=url.removeprefix('https://jaemispace.com');baseurl=ex.frozen_registry()[0]['indexable_urls'][0]
   def drop_schema(s):
    m=re.search(r'<script type="application/ld\+json">(.*?)</script>',s,re.S);obj=json.loads(m[1]);coll=next(x for x in obj['@graph']if x['@type']=='CollectionPage');coll['mainEntity']['itemListElement']=[x for x in coll['mainEntity']['itemListElement']if x['url']!=url];return s[:m.start(1)]+json.dumps(obj,ensure_ascii=False)+s[m.end(1):]
   changes=[('visible_hub_count',hub,lambda s:s.replace('<div class="srch"','<p>43 guides</p><div class="srch"',1)),('wrong_membership_return',article,lambda s:s.replace('return='+quote(url,safe=''),'return='+quote('https://jaemispace.com/education/life-in-the-uk/',safe=''),1)),('unbound_XML_namespace',sitemap,lambda s:s.replace(' xmlns:xhtml="http://www.w3.org/1999/xhtml"','')),('missing_baseline_url',sitemap,lambda s:re.sub(r'<url>\s*<loc>'+re.escape(baseurl)+r'</loc>.*?</url>','',s,flags=re.S)),('unexpected_url',sitemap,lambda s:s.replace('</urlset>','<url><loc>https://jaemispace.com/education/topics/unplanned/</loc></url></urlset>')),('orphan',hub,lambda s:re.sub(r'<a\b[^>]*href="'+re.escape(rel)+r'"[^>]*>.*?</a>','',s,flags=re.S)),('collection_schema_mismatch',hub,drop_schema),('rewritten_teaching_href',article,lambda s:re.sub(r'(<div class="abody">)(.*?)(<h2 id="related">)',lambda m:m[1]+re.sub(r'href="/education/([^"]+)"','href="'+rel+'"',m[2],count=1)+m[3],s,flags=re.S)),('rendered_body_missing_links',article,lambda s:re.sub(r'(<div class="abody">)(.*?)(<h2 id="related">)',lambda m:m[1]+re.sub(r'<a\b[^>]*>(.*?)</a>',r'\1',m[2],flags=re.S)+m[3],s,flags=re.S))]
   for locale in ['', 'zh/']:
    changes.append(('career_group_mismatch_'+locale,Path('education/'+locale+'topics/career-change/index.html'),lambda s:s.replace('data-career-group="application"','data-career-group="pay"',1)))
   # Both locales and both global/category routes must reject content-after-CTA.
   def move_marker_after_cta(s):
    s=s.replace(' data-expansion-list="true"','',1)
    return s.replace('<p class="note">','<span data-expansion-list="true"></span><p class="note">',1)
   for locale in ['', 'zh/']:
    for tail in ['', 'driving/']:
     changes.append(('late_content_'+locale+tail,Path('education/'+locale+'topics/'+tail+'index.html'),move_marker_after_cta))
   for name,path,change in changes:
    with self.subTest(name=name):
     p=root/path;original=p.read_text();p.write_text(change(original));m=json.loads(original_manifest)
     for row in m['pages']:
      if row['path']==str(path):row['sha256']=hashlib.sha256(p.read_bytes()).hexdigest()
     manifest.write_text(json.dumps(m));result=run();self.assertNotEqual(result.returncode,0,name+' silently passed');p.write_text(original);manifest.write_text(original_manifest)

if __name__=='__main__':unittest.main()
