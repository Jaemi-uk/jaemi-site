import datetime, unittest
import watch_all_sources as w

PAGE = '<html><body><nav>menu £1</nav><main><p>' + 'Words about the rules. ' * 20 + '{}</p></main></body></html>'


class WatchAllSources(unittest.TestCase):
    def setUp(self):
        self.g = {'education/topics/a/b/index.html': {'updated': '2026-12-23', 'sources': ['https://www.gov.uk/x']}}
        w.guides = lambda: self.g
        self.page = PAGE.format('The fee is £5.50 and you have 15 working days. Last updated 3 May 2026.')

    def go(self, state, day):
        return w.run(state, datetime.date.fromisoformat(day), fetcher=lambda u: w.text_of(self.page), pause=0)

    def test_figures_only_and_recheck_clears(self):
        r, st = self.go({}, '2026-12-24'); self.assertEqual(r['flags'], [])
        self.assertEqual(st['sources']['https://www.gov.uk/x']['facts'], ['15 working days', '£5.50'])
        self.page = PAGE.format('The fee is £5.50 and you have 15 working days. New layout. Last updated 9 June 2026.')
        r, st = self.go(st, '2026-12-25'); self.assertEqual(r['flags'], [], 'wording/date-only edits must not alarm')
        self.page = PAGE.format('The fee is £6 and you have 15 working days.')
        r, st = self.go(st, '2026-12-26'); f = r['flags'][0]
        self.assertEqual((f['kind'], f['added'], f['removed']), ('facts_changed', ['£6'], ['£5.50']))
        r, st = self.go(st, '2026-12-27'); self.assertEqual(r['flags'][0]['since'], '2026-12-26', 'flag stays until guide rechecked')
        self.g['education/topics/a/b/index.html']['updated'] = '2026-12-27'
        r, st = self.go(st, '2026-12-28'); self.assertEqual(r['flags'], [])
        self.assertEqual(st['sources']['https://www.gov.uk/x']['facts'], ['15 working days', '£6'])

    def test_revert_clears_and_overdue_and_unreachable(self):
        r, st = self.go({}, '2026-12-24')
        self.page = PAGE.format('The fee is £6 and you have 15 working days.'); r, st = self.go(st, '2026-12-25'); self.assertTrue(r['flags'])
        self.page = PAGE.format('The fee is £5.50 and you have 15 working days.'); r, st = self.go(st, '2026-12-26'); self.assertEqual(r['flags'], [])
        r, st = self.go(st, '2027-07-01'); self.assertEqual([f['kind'] for f in r['flags']], ['overdue'])
        bad = lambda u: (_ for _ in ()).throw(ValueError('HTTP 503'))
        for d in ['2026-12-27', '2026-12-28']:
            r, st = w.run(st, datetime.date.fromisoformat(d), fetcher=bad, pause=0); self.assertEqual(r['flags'], [])
        r, st = w.run(st, datetime.date.fromisoformat('2026-12-29'), fetcher=bad, pause=0); self.assertEqual(r['flags'][0]['kind'], 'unreachable')

    def test_official_filter(self):
        self.assertTrue(w.official('https://www.gov.uk/a')); self.assertTrue(w.official('https://tfl.gov.uk/a'))
        self.assertFalse(w.official('https://www.indeed.com/a')); self.assertFalse(w.official('https://www.linkedin.com/a'))


if __name__ == '__main__':
    unittest.main()
