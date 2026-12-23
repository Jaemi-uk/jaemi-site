#!/usr/bin/env python3
"""Daily read-only watch over the official sources linked from every Knowledge Hub guide.

It never edits a guide, a fact or a date. It only lists guides that need a human recheck:
  * facts_changed  - a linked source page now shows different money amounts, percentages, time
                     limits, dates, ages or eligibility/law sentences from when it was last verified;
  * overdue        - the guide's own "Updated" date is older than REVIEW_DAYS;
  * unreachable    - a linked official page failed for UNREACHABLE_DAYS runs in a row.
Ordinary wording, layout or "last updated" date changes on a source page are ignored, so small
edits do not raise alarms. A facts_changed flag stays until someone records a verification for
that source in source-verifications.json dated on or after the day the change was seen (a newer
guide date alone does not clear it); then the new source state becomes the baseline.
Sources = every external link in the English AND Chinese article bodies, minus the excluded
kinds below (job adverts, app/tool links, our own site); the report lists checked, failed and
excluded counts, and a run with failures says it is incomplete.
"""
from pathlib import Path
from html.parser import HTMLParser
from urllib.request import Request, urlopen
import argparse, datetime, glob, json, re, sys, time

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
REVIEW_DAYS = 180
UNREACHABLE_DAYS = 3
OFFICIAL_SUFFIXES = ('.gov.uk', '.gov.scot', '.gov.wales', '.nhs.uk', '.police.uk', '.gov', '.gov.tw', '.ac.uk', '.edu.tw',
                     '.scot', '.wales')
OFFICIAL_HOSTS = {
    'gov.uk', 'gov.scot', 'gov.wales', 'nhs.uk', 'nidirect.gov.uk', 'ielts.org', 'takeielts.britishcouncil.org',
    'trinitycollege.com', 'languagecert.org', 'help.openai.com', 'support.google.com', 'nmc.org.uk', 'gmc-uk.org',
    'cscs.uk.com', 'enic.org.uk', 'citizensadvice.org.uk', 'npors.com', 'citb.co.uk', 'sra.org.uk', 'sqe.sra.org.uk',
    'icaew.com', 'accaglobal.com', 'aicpa-cima.com', 'ucas.com', 'patesgs.org', 'learn.microsoft.com', 'cqc.org.uk',
    'niscc.info', 'socialcare.wales', 'eani.org.uk', 'ico.org.uk', 'europa.eu', 'education-ni.gov.uk',
    'careerswales.gov.wales', 'ofcom.org.uk', 'learnenglish.britishcouncil.org', 'britishcouncil.org', 'weather.metoffice.gov.uk', 'nationalhighways.co.uk', 'paypoint.com',
    # primary sources added 23 Dec 2026 from the actual EN + zh article links (Jamie's review)
    'support.apple.com', 'support.microsoft.com', 'privacy.claude.com', 'anthropic.com', 'cloud.google.com', 'aws.amazon.com',
    'skillsforcare.org.uk', 'sssc.uk.com', 'nmc-uk.org', 'cscsonline.uk.com', 'ecctis.com', 'lawscot.org.uk', 'lawsoc-ni.org',
    'pearsonvue.com', 'pearsonpte.com', 'gl-assessment.co.uk', 'officiallifeintheuk.co.uk', 'britishcouncil.hk', 'coe.int',
    'moneyhelper.org.uk', 'nibusinessinfo.co.uk', 'nomisweb.co.uk', 'energynetworks.org', 'powercut105.com', 'findmysupplier.energy',
    'nationalrail.co.uk', 'breathe-cleanair.com', 'myworldofwork.co.uk', 'jobapplyni.com', 'prospects.ac.uk', 'studyintaiwan.org',
    'challoners.com', 'tiffinschool.co.uk', 'cim.co.uk', 'academy.hubspot.com', 'hays.co.uk', 'haysplc.com',
}
# Linked for convenience, not as a source of facts: job adverts/boards, employer vacancy pages, sign-in or app links, our own site.
EXCLUDED_HOSTS = {
    'jaemispace.com', 'reed.co.uk', 'indeed.com', 'uk.indeed.com', 'linkedin.com', 'snagajob.com', 'staffline.co.uk', 'totaljobs.com',
    'caterer.com', 'careers.walmart.com', 'support.joinhandshake.com', 'app.joinhandshake.com', 'sainsburys.jobs', 'ziprecruiter.com',
    'culinaryagents.com', 'jobs.ac.uk', 'career-advice.jobs.ac.uk', 'careers.lidl.co.uk', 'roberthalf.com', 'help.glassdoor.com',
    'glassdoor.com', 'careers.dhl.com', 'dice.com', 'gemini.google.com', 'chatgpt.com', 'myaccount.google.com', 'sheets.google.com',
    'docs.google.com', 'youtube.com', 'seltbooking.trinitycollege.co.uk', 'ieltsregistration.britishcouncil.org', 'mynmc.nmc-uk.org',
}
FACT = re.compile(r'£\s?\d[\d,]*(?:\.\d+)?|\b\d+(?:\.\d+)?\s?%|\b\d+(?:\.\d+)?\s?(?:working days?|calendar days?|days?|weeks?|months?|years?|hours?|minutes?|mm)\b', re.I)
MONTHS = r'(?:January|February|March|April|May|June|July|August|September|October|November|December)'
DATE = re.compile(r'\b(?:\d{1,2} )?' + MONTHS + r' \d{4}\b|\b\d{1,2} ' + MONTHS + r'\b', re.I)
AGE = re.compile(r'\baged? (?:\d+|under \d+|over \d+)\b|\b\d+ (?:or|and) (?:over|older|under|above)\b|\b(?:over|under) the age of \d+\b|\b\d+-year-olds?\b', re.I)
RULE_WORDS = re.compile(r'eligib|no longer|will change|changes? to the|new rules?|comes? into (?:force|effect)|from \d{1,2} ' + MONTHS + r'|must be (?:aged )?\d+|you (?:must|cannot|can no longer)', re.I)
# "Last updated 3 May 2026" / "Published 1 June 2026" is page furniture, not a rule change.
STAMP = re.compile(r'\b(?:last updated|updated on|updated|published|last reviewed|page last reviewed|next review due|reviewed)\s*:?\s*(?:\d{1,2} )?' + MONTHS + r'(?: \d{4})?', re.I)


def host_of(url):
    return url.split('/')[2].lower().split(':')[0].removeprefix('www.')


def _in(host, hosts):
    return any(host == h or host.endswith('.' + h) for h in hosts)


def excluded(url):
    h = host_of(url)
    return h in EXCLUDED_HOSTS or (not official(url) and _in(h, EXCLUDED_HOSTS))


def official(url):
    host = host_of(url)
    return _in(host, OFFICIAL_HOSTS) or host.endswith(OFFICIAL_SUFFIXES)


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
    if len(s) < 200:
        # Script-built pages often still carry their summary in meta tags or JSON-LD.
        meta = ' '.join(re.findall(r'<meta[^>]+(?:name|property)="(?:description|og:description)"[^>]+content="([^"]*)"', raw))
        ld = ' '.join(re.findall(r'"(?:description|articleBody|text)"\s*:\s*"([^"]{20,})"', raw))
        s = re.sub(r'\s+', ' ', ' '.join([s, meta, ld])).strip()
    if len(s) < 80: raise ValueError('no readable page text (page built by script)')
    return s


def facts(text):
    text = STAMP.sub(' ', text)
    norm = lambda x: re.sub(r'\s+', ' ', x.lower()).replace(', ', ',').strip()
    out = {norm(m.group(0)) for m in FACT.finditer(text)}
    out |= {'date: ' + norm(m.group(0)) for m in DATE.finditer(text)}
    out |= {'age: ' + norm(m.group(0)) for m in AGE.finditer(text)}
    for sent in re.split(r'(?<=[.!?])\s+', text):
        if 20 <= len(sent) <= 300 and RULE_WORDS.search(sent):
            out.add('rule: ' + norm(sent))
    return sorted(out)


# A browser-looking user agent made more sites refuse or stall (run 2: 137 unread vs 112), so stay an honest robot.
UA = 'Mozilla/5.0 (compatible; Jaemi-Education-Source-Watch/2.1; read-only)'


def fetch(url, tries=2):
    """Read a page like a browser would (cookies kept across redirects); one retry for timeouts and 5xx."""
    from http.cookiejar import CookieJar
    from urllib.request import build_opener, HTTPCookieProcessor
    opener = build_opener(HTTPCookieProcessor(CookieJar()))
    req = Request(url, headers={'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml,*/*;q=0.8',
                                'Accept-Language': 'en-GB,en;q=0.9,zh-HK;q=0.8'})
    for n in range(tries):
        try:
            with opener.open(req, timeout=30) as r:
                if r.status != 200: raise ValueError('HTTP %d' % r.status)
                raw = r.read()
                if raw[:5] == b'%PDF-': raise ValueError('PDF, not read (recheck by hand)')
                return text_of(raw.decode('utf-8', 'replace'))
        except Exception as e:  # noqa: BLE001
            code = getattr(e, 'code', 0) or 0
            if n + 1 < tries and (code >= 500 or 'timed out' in str(e)):
                time.sleep(5); continue
            raise


def _links(f):
    s = Path(f).read_text()
    if '<div class="abody">' not in s: return None, None
    date = re.search(r'data-last-updated="(\d{4}-\d{2}-\d{2})"', s)
    body = s.split('<div class="abody">', 1)[1].split('<p class="kk">', 1)[0]
    return (date[1] if date else None), {u.replace('&amp;', '&') for u in re.findall(r'href="(https://[^"#]+)', body)}


def guides():
    """Every guide (English path is the key). Its sources are the union of the English and Chinese pages' external
    links, so a link present in only one language is still watched. 'excluded' lists links not watched, by design."""
    out = {}
    for f in sorted(glob.glob(str(ROOT / 'education/topics/*/*/index.html'))):
        date, links = _links(f)
        if links is None: continue
        zh = Path(str(f).replace('/education/topics/', '/education/zh/topics/'))
        if zh.exists():
            zdate, zlinks = _links(zh)
            links |= zlinks or set()
            if zdate and date: date = min(date, zdate)
        path = str(Path(f).relative_to(ROOT))
        out[path] = {'updated': date, 'sources': sorted(u for u in links if not excluded(u)),
                     'excluded': sorted(u for u in links if excluded(u))}
    return out


def verifications():
    p = HERE / 'source-verifications.json'
    v = {}
    for r in (json.loads(p.read_text()).get('verifications', []) if p.exists() else []):
        v[r['source']] = max(v.get(r['source'], ''), r['verified_on'])
    return v


STATE_VERSION = 2


def run(state, today, fetcher=fetch, pause=0.5, verified=None, save=None):
    g = guides(); src = {}; verified = verifications() if verified is None else verified
    for path, v in g.items():
        for u in v['sources']: src.setdefault(u, []).append(path)
    excl = sorted({u for v in g.values() for u in v.get('excluded', [])})
    # A state from the money/%/duration-only version is re-baselined once (no false alarms on upgrade).
    old = state.get('sources', {}) if state.get('version') == STATE_VERSION else {}
    new = {u: r for u, r in old.items() if u in src}; flags = []; failed = []; ok = 0
    for i, (u, paths) in enumerate(sorted(src.items())):
        prev = old.get(u, {})
        row = dict(prev)
        try:
            cur = facts(fetcher(u)); row['fail_runs'] = 0; row.pop('last_error', None); ok += 1
        except Exception as e:  # noqa: BLE001 - any fetch problem is reported, never fatal
            row['fail_runs'] = prev.get('fail_runs', 0) + 1; row['last_error'] = str(e)[:120]; new[u] = row
            failed.append({'source': u, 'detail': row['last_error']})
            if row['fail_runs'] >= UNREACHABLE_DAYS:
                flags.append({'kind': 'unreachable', 'source': u, 'guides': paths, 'detail': row['last_error']})
            continue
        if 'facts' not in prev:
            row.update(facts=cur, seen_on=today.isoformat()); row.pop('changed_on', None)
        elif cur != prev['facts'] or prev.get('changed_on'):
            changed_on = prev.get('changed_on') or today.isoformat()
            rechecked = prev.get('changed_on') and verified.get(u, '') >= changed_on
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
        if save and i % 50 == 49: save({'version': STATE_VERSION, 'sources': new})
        if pause: time.sleep(pause)
    for path, v in g.items():
        if v['updated'] and (today - datetime.date.fromisoformat(v['updated'])).days > REVIEW_DAYS:
            flags.append({'kind': 'overdue', 'guides': [path], 'detail': 'Updated %s' % v['updated']})
    report = {'checked_on': today.isoformat(), 'guides': len(g), 'sources': len(src), 'checked_ok': ok, 'failed': failed,
              'excluded': excl, 'complete': not failed, 'flags': flags}
    return report, {'version': STATE_VERSION, 'sources': new}


def markdown(report):
    lines = ['Daily read-only check of the source pages linked from every Knowledge Hub guide, English and Chinese (%s: %d guides, %d sources watched, %d read OK, %d could not be read, %d links not watched by design).' %
             (report['checked_on'], report['guides'], report['sources'], report.get('checked_ok', 0), len(report.get('failed', [])), len(report.get('excluded', []))), '',
             'Nothing here changes a guide. Recheck each guide below, fix it if needed, then add a line to education/_editorial/source-verifications.json (source, verified_on, by, note); the flag clears only then.', '']
    if report.get('failed'):
        lines += ['**Incomplete run:** %d sources could not be read today, so changes on them are unknown (not "no change"):' % len(report['failed'])]
        lines += ['- %s (%s)' % (f['source'], f['detail']) for f in report['failed']] + ['']
    if not report['flags']:
        return '\n'.join(lines + ['No guides need a recheck today.' if not report.get('failed') else 'No changes found on the sources that were read.'])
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
    report, state = run(state, datetime.date.today(), save=lambda st: sp.write_text(json.dumps(st, indent=1, sort_keys=True)))
    sp.write_text(json.dumps(state, indent=1, sort_keys=True))
    Path(a.report).write_text(json.dumps(report, indent=1)); Path(a.markdown).write_text(markdown(report) + '\n')
    print('SOURCE WATCH: %d guides, %d sources (%d read, %d failed, %d excluded), %d flags' % (
        report['guides'], report['sources'], report['checked_ok'], len(report['failed']), len(report['excluded']), len(report['flags'])))
