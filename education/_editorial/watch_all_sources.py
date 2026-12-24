#!/usr/bin/env python3
"""Daily read-only watch over the official sources linked from every Knowledge Hub guide.

It never edits a guide, a fact or a date. It only lists guides that need a human recheck:
  * facts_changed  - a linked source page now shows different money amounts, percentages, time
                     limits, dates, ages or eligibility/law sentences from when it was last verified;
  * overdue        - the guide's own "Updated" date is older than REVIEW_DAYS;
  * unreachable    - a linked official page failed for UNREACHABLE_DAYS runs in a row.
Ordinary wording, layout or "last updated" date changes on a source page are ignored, so small
edits do not raise alarms. A facts_changed flag stays until someone records a verification in
source-verifications.json that names the exact extracted-fact fingerprint now shown for that page
(a hash of the money, %, time-limit, date, age and eligibility/law sentences extracted from it,
not of every word) AND lists every guide and language (en/zh) that links to it. If those extracted
facts change again, the fingerprint no longer matches and a new alert is raised. Wording changes
outside the extracted facts are not caught. A newer guide date never clears a flag.
A first reading (or re-baseline) only records what the page says; it is not proof the guide is right.
Sources whose text is mostly Chinese are listed as "manual check" because the figure/date/age
extraction is English-oriented; they keep the run marked incomplete.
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
    'myjobscotland.gov.uk', 'teaching-vacancies.service.gov.uk',  # live job listings: salaries change with every advert
}
# Sites that answer automated readers with 403/404/405 although the page opens in a browser (checked by hand 23 Dec 2026).
# They are still tried every day; when refused they are listed as "check by hand", not as broken links.
ROBOT_BLOCKED = {
    'consumer.ftc.gov': 'FTC answers robots with 404; the page is live in a browser',
    'digital.nhs.uk': 'NHS England Digital refuses automated readers', 'gp-registration.nhs.uk': 'NHS GP registration refuses automated readers',
    'ico.org.uk': 'ICO refuses automated readers for its PDFs', 'npors.com': 'NPORS refuses automated readers',
    'privaterenters.camden.gov.uk': 'Camden refuses automated readers', 'tfl.gov.uk': 'TfL refuses automated readers',
}
# Slow hosts get longer to answer; every other host keeps the 30 s limit.
SLOW_HOSTS = {'learnenglish.britishcouncil.org': 75, 'takeielts.britishcouncil.org': 75, 'britishcouncil.org': 75}
# After this many timeouts on one host in a run, its remaining pages are skipped, so one stalled site cannot use up the run.
HOST_TIMEOUT_LIMIT = 3
FACT = re.compile(r'£\s?\d[\d,]*(?:\.\d+)?|\b\d+(?:\.\d+)?\s?%|\b\d+(?:\.\d+)?\s?(?:working days?|calendar days?|days?|weeks?|months?|years?|hours?|minutes?|mm)\b', re.I)
MONTHS = r'(?:January|February|March|April|May|June|July|August|September|October|November|December)'
DATE = re.compile(r'\b(?:\d{1,2} )?' + MONTHS + r' \d{4}\b|\b\d{1,2} ' + MONTHS + r'\b', re.I)
AGE = re.compile(r'\baged? (?:\d+|under \d+|over \d+)\b|\b\d+ (?:or|and) (?:over|older|under|above)\b|\b(?:over|under) the age of \d+\b|\b\d+-year-olds?\b', re.I)
RULE_WORDS = re.compile(r'eligib|no longer|will change|changes? to the|new rules?|comes? into (?:force|effect)|from \d{1,2} ' + MONTHS + r'|must be (?:aged )?\d+|you (?:must|cannot|can no longer)', re.I)
# "Last updated 3 May 2026" / "Published 1 June 2026" is page furniture, not a rule change.
STAMP = re.compile(r'\b(?:last updated|updated on|updated|published|last reviewed|page last reviewed|next review due|reviewed|(?:results|data) (?:are |is )?(?:accurate|correct) (?:to|as of|as at))\s*:?\s*(?:\d{1,2} )?' + MONTHS + r'(?: \d{4})?', re.I)
# "Updated: 11 hours ago" (help centres) is also furniture: it changes every hour.
# Only the stamp itself: "started less than 12 months ago" or "over 40 years ago" are real facts and stay.
AGO = re.compile(r'\b(?:last )?(?:updated|edited|posted)\s*:?\s*(?:about |over )?(?:\d+|an?|one)\s+(?:seconds?|minutes?|hours?|days?|weeks?|months?|years?)\s+ago\b', re.I)


def host_of(url):
    return url.split('/')[2].lower().split(':')[0].removeprefix('www.')


def _in(host, hosts):
    return any(host == h or host.endswith('.' + h) for h in hosts)


def excluded(url):
    h = host_of(url)
    return h in EXCLUDED_HOSTS or (not official(url) and _in(h, EXCLUDED_HOSTS))


def timeout_for(url):
    h = host_of(url)
    return next((t for k, t in SLOW_HOSTS.items() if _in(h, {k})), 30)


def robot_blocked(url, err):
    h = host_of(url); code = getattr(err, 'code', 0) or 0
    note = next((n for k, n in ROBOT_BLOCKED.items() if _in(h, {k})), None)
    return note if note and code in (401, 403, 404, 405, 429) else None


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
    text = AGO.sub(' ', STAMP.sub(' ', text))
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


class PdfText(str):
    """Text read from a PDF (lets run() re-baseline sources first read before PDFs were parsed)."""


def pdf_text(raw):
    """Text of a PDF (needs pypdf, installed by the workflow); without it the PDF is listed for a check by hand."""
    try:
        from pypdf import PdfReader
    except ImportError:
        raise ValueError('PDF, not read (recheck by hand)')
    import io
    try:
        pages = PdfReader(io.BytesIO(raw)).pages
        s = re.sub(r'\s+', ' ', ' '.join((pg.extract_text() or '') for pg in list(pages)[:400])).strip()
    except Exception as e:  # noqa: BLE001
        raise ValueError('PDF could not be read (%s)' % type(e).__name__)
    if len(s) < 80: raise ValueError('PDF has no text layer (recheck by hand)')
    return PdfText(s)


def fetch(url, tries=2):
    """Read a page with cookies kept across redirects; one retry for timeouts and 5xx; PDFs are read as text."""
    from http.cookiejar import CookieJar
    from urllib.request import build_opener, HTTPCookieProcessor
    opener = build_opener(HTTPCookieProcessor(CookieJar()))
    req = Request(url, headers={'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml,*/*;q=0.8',
                                'Accept-Language': 'en-GB,en;q=0.9,zh-HK;q=0.8'})
    for n in range(tries):
        try:
            with opener.open(req, timeout=timeout_for(url)) as r:
                if r.status != 200: raise ValueError('HTTP %d' % r.status)
                raw = r.read()
                if raw[:5] == b'%PDF-': return pdf_text(raw)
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
        _, en_links = _links(f)
        loc = {u: (['en'] if u in en_links else []) + (['zh'] if zh.exists() and u in (zlinks or set()) else []) for u in links}
        out[path] = {'updated': date, 'sources': sorted(u for u in links if not excluded(u)),
                     'excluded': sorted(u for u in links if excluded(u)),
                     'locales': {u: l for u, l in loc.items() if not excluded(u)}}
    return out


def fingerprint(fs):
    import hashlib
    return hashlib.sha256('\n'.join(sorted(fs)).encode()).hexdigest()[:16]


def verifications():
    """source -> list of {fingerprint, covers: {(guide, locale)}, verified_on}."""
    p = HERE / 'source-verifications.json'
    v = {}
    for r in (json.loads(p.read_text()).get('verifications', []) if p.exists() else []):
        covers = {(c['guide'], l) for c in r.get('covers', []) for l in c.get('locales', [])}
        v.setdefault(r['source'], []).append({'fingerprint': r.get('fingerprint', ''), 'covers': covers,
                                              'verified_on': r.get('verified_on', '')})
    return v


def is_verified(records, fp, needed):
    return any(r['fingerprint'] == fp and needed <= r['covers'] for r in records or [])


def mostly_chinese(text):
    cjk = len(re.findall(r'[\u3400-\u9fff\uf900-\ufaff]', text))
    return cjk > 0.3 * max(1, len(re.sub(r'\s', '', text)))


STATE_VERSION = 2


def run(state, today, fetcher=fetch, pause=0.5, verified=None, save=None):
    g = guides(); src = {}; verified = verifications() if verified is None else verified
    for path, v in g.items():
        for u in v['sources']: src.setdefault(u, []).append(path)
    excl = sorted({u for v in g.values() for u in v.get('excluded', [])})
    # A state from the money/%/duration-only version is re-baselined once (no false alarms on upgrade).
    old = state.get('sources', {}) if state.get('version') == STATE_VERSION else {}
    new = {u: r for u, r in old.items() if u in src}; flags = []; failed = []; ok = 0; manual = []; baselined = 0; blocked = []; host_timeouts = {}
    for i, (u, paths) in enumerate(sorted(src.items())):
        prev = old.get(u, {})
        row = dict(prev)
        needed = {(p, l) for p in paths for l in (g[p].get('locales', {}).get(u) or ['en'])}
        if host_timeouts.get(host_of(u), 0) >= HOST_TIMEOUT_LIMIT:
            failed.append({'source': u, 'detail': 'skipped: %s timed out %d times in this run' % (host_of(u), HOST_TIMEOUT_LIMIT)}); continue
        try:
            text = fetcher(u); cur = facts(text); row['fail_runs'] = 0; row.pop('last_error', None); ok += 1
            if mostly_chinese(text):
                manual.append({'source': u, 'guides': paths, 'detail': 'Chinese-language page: figures, dates and ages need a manual check'})
        except Exception as e:  # noqa: BLE001 - any fetch problem is reported, never fatal
            note = robot_blocked(u, e)
            if note:
                blocked.append({'source': u, 'guides': paths, 'detail': note}); continue
            if 'timed out' in str(e): host_timeouts[host_of(u)] = host_timeouts.get(host_of(u), 0) + 1
            row['fail_runs'] = prev.get('fail_runs', 0) + 1; row['last_error'] = str(e)[:120]; new[u] = row
            failed.append({'source': u, 'detail': row['last_error']})
            if row['fail_runs'] >= UNREACHABLE_DAYS:
                flags.append({'kind': 'unreachable', 'source': u, 'guides': paths, 'detail': row['last_error']})
            continue
        fp = fingerprint(cur)
        is_pdf = isinstance(text, PdfText)
        if is_pdf: row['reader'] = 'pdf'
        # A PDF first read before PDFs were parsed has a meaningless baseline (binary noise): record it afresh, once.
        if 'facts' not in prev or (is_pdf and prev.get('reader') != 'pdf'):
            row.update(facts=cur, fingerprint=fp, seen_on=today.isoformat()); row.pop('changed_on', None); baselined += 1
        elif cur != prev['facts']:
            if is_verified(verified.get(u), fp, needed):
                row.update(facts=cur, fingerprint=fp, seen_on=today.isoformat()); row.pop('changed_on', None); row.pop('pending', None)
            else:
                # a new content version restarts the clock; an unchanged pending version keeps its first-seen day
                changed_on = prev.get('changed_on') if prev.get('pending_fingerprint') == fp else today.isoformat()
                row.update(changed_on=changed_on, pending=cur, pending_fingerprint=fp)
                added = sorted(set(cur) - set(prev['facts'])); removed = sorted(set(prev['facts']) - set(cur))
                flags.append({'kind': 'facts_changed', 'source': u, 'guides': paths, 'since': changed_on,
                              'fingerprint': fp, 'needs': sorted('%s [%s]' % (p, l) for p, l in needed),
                              'added': added[:12], 'removed': removed[:12]})
        else:
            row.pop('changed_on', None); row.pop('pending', None); row.pop('pending_fingerprint', None); row['fingerprint'] = fp
        new[u] = row
        if save and i % 50 == 49: save({'version': STATE_VERSION, 'sources': new})
        if pause: time.sleep(pause)
    for path, v in g.items():
        if v['updated'] and (today - datetime.date.fromisoformat(v['updated'])).days > REVIEW_DAYS:
            flags.append({'kind': 'overdue', 'guides': [path], 'detail': 'Updated %s' % v['updated']})
    report = {'checked_on': today.isoformat(), 'guides': len(g), 'sources': len(src), 'checked_ok': ok, 'failed': failed,
              'excluded': excl, 'manual': manual, 'blocked': blocked, 'baselined': baselined,
              'complete': not failed and not manual and not blocked, 'flags': flags}
    return report, {'version': STATE_VERSION, 'sources': new}


def reason_of(detail):
    d = detail.lower()
    for key, label in (('skipped', 'skipped after repeated timeouts'), ('timed out', 'timed out'), ('page built by script', 'page built by script'),
                       ('pdf', 'PDF'), ('http error 403', 'HTTP 403 refused'), ('http error 404', 'HTTP 404 not found'),
                       ('http error 405', 'HTTP 405 refused'), ('http error 429', 'HTTP 429 rate limit'), ('ssl', 'SSL/certificate'),
                       ('name or service', 'DNS'), ('http error 5', 'server error 5xx')):
        if key in d: return label
    return detail[:60]


def markdown(report):
    lines = ['Daily read-only check of the source pages linked from every Knowledge Hub guide, English and Chinese (%s: %d guides, %d sources watched, %d read OK, %d could not be read, %d refuse robots and need a check by hand, %d links not watched by design).' %
             (report['checked_on'], report['guides'], report['sources'], report.get('checked_ok', 0), len(report.get('failed', [])), len(report.get('blocked', [])), len(report.get('excluded', []))), '',
             'Nothing here changes a guide. Recheck each guide below in every language listed, fix it if needed, then add a record to education/_editorial/source-verifications.json with the source, the exact extracted-fact fingerprint shown, every guide and language you checked (covers), verified_on, by and note. The flag clears only when that fingerprint matches the facts now extracted from the page (other wording changes are not tracked) and every listed guide/language is covered.', '']
    if report.get('baselined'):
        lines += ['%d sources were read for the first time (or re-baselined) today: that records what each page says now; it is not a check that the guides agree with it.' % report['baselined'], '']
    if report.get('manual'):
        lines += ['**Manual check needed:** %d Chinese-language sources cannot be judged by the automatic extraction, so coverage is incomplete until someone checks them by hand:' % len(report['manual'])]
        lines += ['- %s' % m['source'] for m in report['manual']] + ['']
    if report.get('blocked'):
        lines += ['**Check by hand (site refuses robots):** %d sources answer automated readers with an error but open in a browser:' % len(report['blocked'])]
        lines += ['- %s (%s)' % (b['source'], b['detail']) for b in report['blocked']] + ['']
    if report.get('failed'):
        lines += ['**Incomplete run:** %d sources could not be read today, so changes on them are unknown (not "no change").' % len(report['failed']), '',
                  'By site and reason:']
        groups = {}
        for f in report['failed']:
            groups.setdefault((host_of(f['source']), reason_of(f['detail'])), []).append(f['source'])
        for (h, why), us in sorted(groups.items(), key=lambda kv: (-len(kv[1]), kv[0])):
            lines.append('- %s: %d (%s)' % (h, len(us), why))
        lines += ['', '<details><summary>Every unread source</summary>', '']
        lines += ['- %s (%s)' % (f['source'], f['detail']) for f in report['failed']] + ['', '</details>', '']
    if not report['flags']:
        return '\n'.join(lines + ['No guides need a recheck today.' if report.get('complete', not report.get('failed')) else 'No changes found on the sources that were read; coverage is still incomplete (see above).'])
    for f in report['flags']:
        gs = ', '.join('/' + p.removesuffix('index.html') for p in f['guides'])
        if f['kind'] == 'facts_changed':
            lines.append('- **Source figures changed** since %s: %s\n  - Guides: %s\n  - Extracted-fact fingerprint to verify: `%s`; check: %s\n  - New on page: %s\n  - Gone from page: %s' %
                         (f['since'], f['source'], gs, f.get('fingerprint', ''), '; '.join(f.get('needs', [])), ', '.join(f['added']) or '-', ', '.join(f['removed']) or '-'))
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
    print('SOURCE WATCH: %d guides, %d sources (%d read, %d failed, %d refuse robots, %d excluded), %d flags' % (
        report['guides'], report['sources'], report['checked_ok'], len(report['failed']), len(report['blocked']), len(report['excluded']), len(report['flags'])))
