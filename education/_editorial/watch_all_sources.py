#!/usr/bin/env python3
"""Daily read-only watch over the official sources linked from every Knowledge Hub guide.

It never edits a guide, a fact or a date. It only lists guides that need a human recheck:
  * facts_changed  - a linked official page now shows different money amounts, percentages or
                     time limits (e.g. "£5.50", "15 working days") from when the guide was last checked;
  * overdue        - the guide's own "Updated" date is older than REVIEW_DAYS;
  * unreachable    - a linked official page failed for UNREACHABLE_DAYS runs in a row.
Ordinary wording, layout or "last updated" date changes on a source page are ignored, so small
edits do not raise alarms. A facts_changed flag stays until the guide's own Updated date is on or
after the day the change was seen (i.e. someone rechecked the guide); then the new source state
becomes the baseline.
"""
from pathlib import Path
from html.parser import HTMLParser
from urllib.request import Request, urlopen
import argparse, datetime, glob, json, re, sys, time

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
REVIEW_DAYS = 180
UNREACHABLE_DAYS = 3
OFFICIAL_SUFFIXES = ('.gov.uk', '.gov.scot', '.gov.wales', '.nhs.uk', '.police.uk', '.gov', '.gov.tw')
OFFICIAL_HOSTS = {
    'gov.uk', 'gov.scot', 'gov.wales', 'nhs.uk', 'nidirect.gov.uk', 'ielts.org', 'takeielts.britishcouncil.org',
    'trinitycollege.com', 'languagecert.org', 'help.openai.com', 'support.google.com', 'nmc.org.uk', 'gmc-uk.org',
    'cscs.uk.com', 'enic.org.uk', 'citizensadvice.org.uk', 'npors.com', 'citb.co.uk', 'sra.org.uk', 'sqe.sra.org.uk',
    'icaew.com', 'accaglobal.com', 'aicpa-cima.com', 'ucas.com', 'patesgs.org', 'learn.microsoft.com', 'cqc.org.uk',
    'niscc.info', 'socialcare.wales', 'eani.org.uk', 'ico.org.uk', 'europa.eu', 'education-ni.gov.uk',
    'careerswales.gov.wales', 'ofcom.org.uk', 'learnenglish.britishcouncil.org', 'britishcouncil.org', 'weather.metoffice.gov.uk', 'nationalhighways.co.uk', 'paypoint.com',
}
FACT = re.compile(r'£\s?\d[\d,]*(?:\.\d+)?|\b\d+(?:\.\d+)?\s?%|\b\d+(?:\.\d+)?\s?(?:working days?|calendar days?|days?|weeks?|months?|years?|hours?|minutes?|mm)\b', re.I)


def official(url):
    host = url.split('/')[2].lower().removeprefix('www.')
    return host in OFFICIAL_HOSTS or host.endswith(OFFICIAL_SUFFIXES)


class MainText(HTMLParser):
    SKIP = ('script', 'style', 'nav', 'header', 'footer', 'noscript', 'svg')

    def __init__(self):
        super().__init__(); self.main = 0; self.skip = 0; self.all = []; self.inmain = []

    def handle_starttag(self, t, a):
        if t == 'main': self.main += 1
        if t in self.SKIP: self.skip += 1

    def handle_endtag(self, t):
        if t in self.SKIP and self.skip: self.skip -= 1
        if t == 'main' and self.main: self.main -= 1

    def handle_data(self, s):
        if self.skip: return
        self.all.append(s)
        if self.main: self.inmain.append(s)


def text_of(raw):
    p = MainText(); p.feed(raw)
    s = re.sub(r'\s+', ' ', ' '.join(p.inmain if len(' '.join(p.inmain)) >= 200 else p.all)).strip()
    if len(s) < 200: raise ValueError('no readable page text')
    return s


def facts(text):
    return sorted({re.sub(r'\s+', ' ', m.group(0).lower()).replace(', ', ',') for m in FACT.finditer(text)})


def fetch(url):
    req = Request(url, headers={'User-Agent': 'Mozilla/5.0 (compatible; Jaemi-Education-Source-Watch/2.0; read-only)'})
    with urlopen(req, timeout=30) as r:
        if r.status != 200: raise ValueError('HTTP %d' % r.status)
        return text_of(r.read().decode('utf-8', 'replace'))


def guides():
    """Every guide page (English path is the key; its Chinese twin shares the same sources)."""
    out = {}
    for f in sorted(glob.glob(str(ROOT / 'education/topics/*/*/index.html'))):
        s = Path(f).read_text()
        if '<div class="abody">' not in s: continue
        path = str(Path(f).relative_to(ROOT))
        date = re.search(r'data-last-updated="(\d{4}-\d{2}-\d{2})"', s)
        body = s.split('<div class="abody">', 1)[1].split('<p class="kk">', 1)[0]
        urls = sorted({u.replace('&amp;', '&') for u in re.findall(r'href="(https://[^"#]+)', body) if official(u)})
        out[path] = {'updated': date[1] if date else None, 'sources': urls}
    return out


def run(state, today, fetcher=fetch, pause=0.5):
    g = guides(); src = {}
    for path, v in g.items():
        for u in v['sources']: src.setdefault(u, []).append(path)
    old = state.get('sources', {}); new = {}; flags = []
    for u, paths in sorted(src.items()):
        prev = old.get(u, {})
        row = dict(prev)
        try:
            cur = facts(fetcher(u)); row['fail_runs'] = 0
        except Exception as e:  # noqa: BLE001 - any fetch problem is reported, never fatal
            row['fail_runs'] = prev.get('fail_runs', 0) + 1; row['last_error'] = str(e)[:120]; new[u] = row
            if row['fail_runs'] >= UNREACHABLE_DAYS:
                flags.append({'kind': 'unreachable', 'source': u, 'guides': paths, 'detail': row['last_error']})
            continue
        if 'facts' not in prev:
            row.update(facts=cur, seen_on=today.isoformat()); row.pop('changed_on', None)
        elif cur != prev['facts'] or prev.get('changed_on'):
            changed_on = prev.get('changed_on') or today.isoformat()
            rechecked = all((g[p]['updated'] or '') >= changed_on for p in paths) and prev.get('changed_on')
            if rechecked:
                row.update(facts=cur, seen_on=today.isoformat()); row.pop('changed_on', None); row.pop('pending', None)
            else:
                row['changed_on'] = changed_on; row['pending'] = cur
                added = sorted(set(cur) - set(prev['facts'])); removed = sorted(set(prev['facts']) - set(cur))
                if added or removed:
                    flags.append({'kind': 'facts_changed', 'source': u, 'guides': paths, 'since': changed_on,
                                  'added': added[:12], 'removed': removed[:12]})
                else:
                    row.pop('changed_on', None); row.pop('pending', None)
        new[u] = row
        if pause: time.sleep(pause)
    for path, v in g.items():
        if v['updated'] and (today - datetime.date.fromisoformat(v['updated'])).days > REVIEW_DAYS:
            flags.append({'kind': 'overdue', 'guides': [path], 'detail': 'Updated %s' % v['updated']})
    return {'checked_on': today.isoformat(), 'guides': len(g), 'sources': len(src), 'flags': flags}, {'sources': new}


def markdown(report):
    lines = ['Daily read-only check of the official pages linked from every Knowledge Hub guide (%s: %d guides, %d official sources).' %
             (report['checked_on'], report['guides'], report['sources']), '',
             'Nothing here changes a guide. Recheck each guide below; when it is correct, update it (or confirm it) so its own Updated date moves on, and the flag clears.', '']
    if not report['flags']:
        return '\n'.join(lines + ['No guides need a recheck today.'])
    for f in report['flags']:
        gs = ', '.join('/' + p.removesuffix('index.html') for p in f['guides'])
        if f['kind'] == 'facts_changed':
            lines.append('- **Source figures changed** since %s: %s\n  - Guides: %s\n  - New on page: %s\n  - Gone from page: %s' %
                         (f['since'], f['source'], gs, ', '.join(f['added']) or '-', ', '.join(f['removed']) or '-'))
        elif f['kind'] == 'overdue':
            lines.append('- **Not rechecked for over %d days** (%s): %s' % (REVIEW_DAYS, f['detail'], gs))
        else:
            lines.append('- **Source unreachable %d+ days**: %s (%s)\n  - Guides: %s' % (UNREACHABLE_DAYS, f['source'], f['detail'], gs))
    return '\n'.join(lines)


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--state', required=True); ap.add_argument('--report', required=True); ap.add_argument('--markdown', required=True)
    a = ap.parse_args()
    sp = Path(a.state); state = json.loads(sp.read_text()) if sp.exists() else {}
    report, state = run(state, datetime.date.today())
    sp.write_text(json.dumps(state, indent=1, sort_keys=True))
    Path(a.report).write_text(json.dumps(report, indent=1)); Path(a.markdown).write_text(markdown(report) + '\n')
    print('SOURCE WATCH: %d guides, %d sources, %d flags' % (report['guides'], report['sources'], len(report['flags'])))
