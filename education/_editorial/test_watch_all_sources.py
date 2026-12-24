import datetime, unittest
import watch_all_sources as w

PAGE = '<html><body><nav>menu £1</nav><main><p>' + 'Words about the rules. ' * 20 + '{}</p></main></body></html>'


class WatchAllSources(unittest.TestCase):
    def setUp(self):
        self.g = {'education/topics/a/b/index.html': {'updated': '2026-12-23', 'sources': ['https://www.gov.uk/x'], 'excluded': ['https://www.indeed.com/j'],
                                                     'locales': {'https://www.gov.uk/x': ['en', 'zh']}}}
        self.v = {}
        w.guides = lambda: self.g
        self.page = PAGE.format('The fee is £5.50 and you have 15 working days. Last updated 3 May 2026.')

    def verify(self, fp, covers=(('education/topics/a/b/index.html', 'en'), ('education/topics/a/b/index.html', 'zh'))):
        self.v.setdefault('https://www.gov.uk/x', []).append({'fingerprint': fp, 'covers': set(covers), 'verified_on': '2026-12-31'})

    def go(self, state, day):
        return w.run(state, datetime.date.fromisoformat(day), fetcher=lambda u: w.text_of(self.page), pause=0, verified=self.v)

    def test_figures_only_and_recheck_clears(self):
        r, st = self.go({}, '2026-12-24'); self.assertEqual(r['flags'], [])
        self.assertEqual(st['sources']['https://www.gov.uk/x']['facts'], ['15 working days', '£5.50'])
        self.assertEqual((r['checked_ok'], r['failed'], r['complete'], r['excluded']), (1, [], True, ['https://www.indeed.com/j']))
        self.page = PAGE.format('The fee is £5.50 and you have 15 working days. New layout. Last updated 9 June 2026.')
        r, st = self.go(st, '2026-12-25'); self.assertEqual(r['flags'], [], 'wording/date-only edits must not alarm')
        self.page = PAGE.format('The fee is £6 and you have 15 working days.')
        r, st = self.go(st, '2026-12-26'); f = r['flags'][0]
        self.assertEqual((f['kind'], f['added'], f['removed']), ('facts_changed', ['£6'], ['£5.50']))
        r, st = self.go(st, '2026-12-27'); self.assertEqual(r['flags'][0]['since'], '2026-12-26', 'flag stays until guide rechecked')
        self.g['education/topics/a/b/index.html']['updated'] = '2026-12-27'
        r, st = self.go(st, '2026-12-28'); self.assertEqual(len(r['flags']), 1, 'a newer guide date alone must not clear a source warning')
        self.verify(r['flags'][0]['fingerprint'])
        r, st = self.go(st, '2026-12-29'); self.assertEqual(r['flags'], [])
        self.assertEqual(st['sources']['https://www.gov.uk/x']['facts'], ['15 working days', '£6'])

    def test_dates_ages_and_rules_flag(self):
        self.page = PAGE.format('You must be aged 18 or over. The change applies from 1 April 2027.')
        r, st = self.go({}, '2026-12-24')
        self.page = PAGE.format('You must be aged 21 or over. The change applies from 1 April 2027.')
        r, st = self.go(st, '2026-12-25'); f = r['flags'][0]
        self.assertIn('age: aged 21', f['added']); self.assertIn('rule: you must be aged 21 or over.', f['added'])
        self.verify(f['fingerprint']); r, st = self.go(st, '2026-12-26'); self.assertEqual(r['flags'], [])
        self.page = PAGE.format('You must be aged 21 or over. The change applies from 26 March 2027.')
        r, st = self.go(st, '2026-12-27'); self.assertIn('date: 26 march 2027', r['flags'][0]['added'])

    def test_verified_version_does_not_accept_a_later_change(self):
        # Jamie 23 Dec: baseline £10 -> pending £20 -> £20 verified -> page now £30 must alert again
        self.page = PAGE.format('The fee is £10.'); r, st = self.go({}, '2026-12-24')
        self.page = PAGE.format('The fee is £20.'); r, st = self.go(st, '2026-12-25'); self.verify(r['flags'][0]['fingerprint'])
        self.page = PAGE.format('The fee is £30.'); r, st = self.go(st, '2026-12-26')
        self.assertEqual(len(r['flags']), 1, 'a check of £20 must not accept £30')
        self.assertEqual((r['flags'][0]['added'], r['flags'][0]['removed']), (['£30'], ['£10']))
        self.assertEqual(st['sources']['https://www.gov.uk/x']['facts'], ['£10'], 'baseline must stay at the last verified content')
        # and while £20 is pending, a jump to £30 before anyone checks is not cleared by a £20 check either
        self.v.clear()
        self.page = PAGE.format('The fee is £10.'); r, st = self.go({}, '2026-12-24')
        self.page = PAGE.format('The fee is £20.'); r, st = self.go(st, '2026-12-25'); fp20 = r['flags'][0]['fingerprint']
        self.page = PAGE.format('The fee is £30.'); r, st = self.go(st, '2026-12-26'); self.assertEqual(r['flags'][0]['since'], '2026-12-26')
        self.verify(fp20); r, st = self.go(st, '2026-12-27'); self.assertEqual(len(r['flags']), 1)

    def test_one_check_cannot_clear_guides_or_languages_it_did_not_cover(self):
        # Jamie 23 Dec: a shared source must be checked for every guide and locale that uses it
        h = 'education/topics/c/d/index.html'
        self.g[h] = {'updated': '2026-12-23', 'sources': ['https://www.gov.uk/x'], 'excluded': [], 'locales': {'https://www.gov.uk/x': ['en']}}
        r, st = self.go({}, '2026-12-24')
        self.page = PAGE.format('The fee is £6.'); r, st = self.go(st, '2026-12-25'); fp = r['flags'][0]['fingerprint']
        self.assertEqual(r['flags'][0]['needs'], ['education/topics/a/b/index.html [en]', 'education/topics/a/b/index.html [zh]', h + ' [en]'])
        self.verify(fp, [('education/topics/a/b/index.html', 'en'), ('education/topics/a/b/index.html', 'zh')])
        r, st = self.go(st, '2026-12-26'); self.assertEqual(len(r['flags']), 1, 'the second guide was not checked')
        self.v.clear(); self.verify(fp, [('education/topics/a/b/index.html', 'en'), (h, 'en')])
        r, st = self.go(st, '2026-12-27'); self.assertEqual(len(r['flags']), 1, 'the Chinese page was not checked')
        self.verify(fp, [('education/topics/a/b/index.html', 'en'), ('education/topics/a/b/index.html', 'zh'), (h, 'en')])
        r, st = self.go(st, '2026-12-28'); self.assertEqual(r['flags'], [])

    def test_chinese_source_is_manual_and_keeps_run_incomplete(self):
        self.page = PAGE.format('申請費用為新臺幣一千元，須年滿十八歲。' * 30)
        r, st = self.go({}, '2026-12-24')
        self.assertEqual(r['manual'][0]['source'], 'https://www.gov.uk/x'); self.assertFalse(r['complete'])
        self.assertIn('Manual check needed', w.markdown(r)); self.assertNotIn('No guides need a recheck today', w.markdown(r))
        self.assertEqual(r['baselined'], 1)

    def test_incomplete_run_is_reported_and_old_state_rebaselined(self):
        r, st = self.go({'sources': {'https://www.gov.uk/x': {'facts': ['£1']}}}, '2026-12-24')
        self.assertEqual(r['flags'], [], 'state from the old version is re-baselined, not compared')
        bad = lambda u: (_ for _ in ()).throw(ValueError('HTTP 503'))
        r, st = w.run(st, datetime.date.fromisoformat('2026-12-25'), fetcher=bad, pause=0, verified={})
        self.assertFalse(r['complete']); self.assertEqual(r['failed'][0]['source'], 'https://www.gov.uk/x')
        self.assertIn('Incomplete run', w.markdown(r)); self.assertNotIn('No guides need a recheck today', w.markdown(r))

    def test_relative_updated_stamps_are_furniture(self):
        self.page = PAGE.format('The fee is £5.50. Updated: 11 hours ago. Overview text.')
        r, st = self.go({}, '2026-12-24')
        self.page = PAGE.format('The fee is £5.50. Updated: 12 hours ago. Overview text.')
        r, st = self.go(st, '2026-12-25'); self.assertEqual(r['flags'], [], '"N hours ago" must not alarm')
        self.assertEqual(st['sources']['https://www.gov.uk/x']['facts'], ['£5.50'])

    def test_real_ago_facts_are_kept(self):
        f = w.facts('If you started your business less than 12 months ago you can earn less. Vehicles first registered over 40 years ago. Updated 3 days ago.')
        self.assertIn('12 months', f); self.assertIn('40 years', f); self.assertNotIn('3 days', f)

    def test_pdf_first_parsed_is_rebaselined_once_then_watched(self):
        st = {'version': w.STATE_VERSION, 'sources': {'https://www.gov.uk/x': {'facts': ['116 %'], 'fingerprint': 'x'}}}
        pdf = lambda u: w.PdfText(w.text_of(self.page))
        r, st = w.run(st, datetime.date.fromisoformat('2026-12-24'), fetcher=pdf, pause=0, verified={})
        self.assertEqual((r['flags'], r['baselined']), ([], 1))
        self.page = PAGE.format('The fee is £6 and you have 15 working days.')
        r, st = w.run(st, datetime.date.fromisoformat('2026-12-25'), fetcher=pdf, pause=0, verified={})
        self.assertEqual(r['flags'][0]['kind'], 'facts_changed')

    def test_robot_blocked_site_is_listed_for_a_hand_check_not_as_broken(self):
        import urllib.error
        self.g['education/topics/a/b/index.html']['sources'] = ['https://consumer.ftc.gov/articles/job-scams']
        self.g['education/topics/a/b/index.html']['locales'] = {'https://consumer.ftc.gov/articles/job-scams': ['en']}
        bad = lambda u: (_ for _ in ()).throw(urllib.error.HTTPError(u, 404, 'Not Found', {}, None))
        for d in ['2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27']:
            r, st = w.run({}, datetime.date.fromisoformat(d), fetcher=bad, pause=0, verified={})
        self.assertEqual((r['failed'], r['flags'], r['complete']), ([], [], False))
        self.assertEqual(r['blocked'][0]['source'], 'https://consumer.ftc.gov/articles/job-scams')
        self.assertIn('Check by hand', w.markdown(r))

    def test_stalled_host_is_skipped_after_repeated_timeouts_and_grouped(self):
        us = ['https://takeielts.britishcouncil.org/p%d' % i for i in range(6)]
        self.g['education/topics/a/b/index.html']['sources'] = us
        self.g['education/topics/a/b/index.html']['locales'] = {u: ['en'] for u in us}
        calls = []
        def slow(u):
            calls.append(u); raise TimeoutError('The read operation timed out')
        r, st = w.run({}, datetime.date.fromisoformat('2026-12-24'), fetcher=slow, pause=0, verified={})
        self.assertEqual(len(calls), w.HOST_TIMEOUT_LIMIT); self.assertEqual(len(r['failed']), 6)
        md = w.markdown(r)
        self.assertIn('takeielts.britishcouncil.org: 3 (skipped after repeated timeouts)', md)
        self.assertIn('takeielts.britishcouncil.org: 3 (timed out)', md)
        self.assertEqual(w.timeout_for(us[0]), 75); self.assertEqual(w.timeout_for('https://www.gov.uk/x'), 30)

    def test_pdf_is_read_as_text(self):
        import io
        try:
            from pypdf import PdfWriter
        except ImportError:
            self.skipTest('pypdf not installed')
        from pypdf.generic import NameObject, DecodedStreamObject, DictionaryObject, ArrayObject
        wr = PdfWriter(); pg = wr.add_blank_page(612, 792)
        font = DictionaryObject({NameObject('/Type'): NameObject('/Font'), NameObject('/Subtype'): NameObject('/Type1'), NameObject('/BaseFont'): NameObject('/Helvetica')})
        pg[NameObject('/Resources')] = DictionaryObject({NameObject('/Font'): DictionaryObject({NameObject('/F1'): wr._add_object(font)})})
        cs = DecodedStreamObject(); cs.set_data(b'BT /F1 12 Tf 50 700 Td (The licence fee is GBP 5.50 and you must apply within 15 working days of the date on your letter.) Tj ET')
        pg[NameObject('/Contents')] = wr._add_object(cs)
        b = io.BytesIO(); wr.write(b)
        self.assertIn('15 working days', w.facts(w.pdf_text(b.getvalue())))

    def test_job_board_host_is_excluded(self):
        self.assertTrue(w.excluded('https://myjobscotland.gov.uk/'))

    def test_revert_clears_and_overdue_and_unreachable(self):
        r, st = self.go({}, '2026-12-24')
        self.page = PAGE.format('The fee is £6 and you have 15 working days.'); r, st = self.go(st, '2026-12-25'); self.assertTrue(r['flags'])
        self.page = PAGE.format('The fee is £5.50 and you have 15 working days.'); r, st = self.go(st, '2026-12-26'); self.assertEqual(r['flags'], [])
        r, st = self.go(st, '2027-07-01'); self.assertEqual([f['kind'] for f in r['flags']], ['overdue'])
        bad = lambda u: (_ for _ in ()).throw(ValueError('HTTP 503'))
        for d in ['2026-12-27', '2026-12-28']:
            r, st = w.run(st, datetime.date.fromisoformat(d), fetcher=bad, pause=0, verified={}); self.assertEqual(r['flags'], [])
        r, st = w.run(st, datetime.date.fromisoformat('2026-12-29'), fetcher=bad, pause=0, verified={}); self.assertEqual(r['flags'][0]['kind'], 'unreachable')

    def test_official_filter(self):
        self.assertTrue(w.official('https://www.gov.uk/a')); self.assertTrue(w.official('https://tfl.gov.uk/a'))
        self.assertFalse(w.official('https://www.indeed.com/a')); self.assertFalse(w.official('https://www.linkedin.com/a'))
        self.assertTrue(w.official('https://seltsupport.trinitycollege.com/a')); self.assertTrue(w.official('https://www.mygov.scot/a'))
        self.assertTrue(w.excluded('https://uk.indeed.com/a')); self.assertFalse(w.excluded('https://support.apple.com/a'))

    def test_real_guides_union_of_both_languages(self):
        import importlib; g = importlib.reload(w).guides()
        self.assertGreaterEqual(len(g), 120)
        hosts = {w.host_of(u) for v in g.values() for u in v['sources']}
        for h in ('support.apple.com', 'support.microsoft.com', 'privacy.claude.com', 'anthropic.com', 'mygov.scot', 'sssc.uk.com', 'skillsforcare.org.uk'):
            self.assertIn(h, hosts)


if __name__ == '__main__':
    unittest.main()
