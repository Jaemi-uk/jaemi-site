#!/usr/bin/env python3
"""Turn a reviewed bilingual guide in Markdown into an expansion topic (and register it in the plan).

  import_markdown.py check FILE...            validate only, print every problem
  import_markdown.py add --date YYYY-MM-DD FILE...   write articles/*.json, append to plan.json, refresh PLAN_SHA

File layout (see EXPANSION-SCHEMA.md, "Markdown intake"): header lines `key: value`, then `=== EN ===` and `=== ZH ===`.
The first paragraph of each language is the lead. `## FAQs` / `## 常見問題` holds `### question` + answer.
"""
import hashlib, html, json, re, sys
from pathlib import Path
HERE = Path(__file__).resolve().parent; ROOT = HERE.parents[1]; DATA = HERE / 'expansion'
SITE = 'https://jaemispace.com'
KEYS = ['slug', 'category', 'jurisdiction', 'title_en', 'h1_en', 'desc_en', 'title_zh', 'h1_zh', 'desc_zh', 'related']
TEAM = re.compile(r"(?-i:\[CHECK|ACCEPT|REVISE|Status:)|Source log|Editorial|編輯|資料核對|Proposed (EN|HK|slug)|Meta description|meta:|v3\.\d|\bJamie\b|\bKenny\b|\bClara\b|Sources? checked|Opened \d|資料查閱|search volume", re.I)
HK = re.compile(r'Hong ?Kong|\bHK\b|香港')
STIFF_ZH = re.compile(r'[您妳]')


def esc(s): return html.escape(html.unescape(s), quote=False)


def inline(s, errs=None):
    s = s.replace('\\|', '|')
    keep = []
    def hold(x): keep.append(x); return '\x00%d\x00' % (len(keep) - 1)
    s = re.sub(r'`([^`]+)`', lambda m: hold('<code>' + esc(m[1]) + '</code>'), s)
    def link(m):
        url = m[2].strip()
        if url.startswith(SITE + '/education/'): url = url[len(SITE):]
        if not url.startswith(('https://', '/education/', '#')) and errs is not None: errs.append('link must be https or /education/: ' + url)
        return hold('<a href="' + html.escape(html.unescape(url), quote=True) + '">') + m[1] + hold('</a>')
    s = re.sub(r'\[([^\[\]]+)\]\(((?:[^()\s]|\([^()\s]*\))+)\)', link, s)
    if errs is not None and re.search(r'\]\(', s): errs.append('unparsed link: ' + s[:120])
    s = esc(s)
    s = re.sub(r'\*\*(.+?)\*\*', r'<strong>\1</strong>', s)
    s = re.sub(r'(?<![\w*])\*(?!\s)([^*\n]+?)(?<!\s)\*(?![\w*])', r'<em>\1</em>', s)
    if errs is not None and '**' in s: errs.append('stray ** in: ' + re.sub(r'\x00\d+\x00', '', s)[:100])
    return re.sub(r'\x00(\d+)\x00', lambda m: keep[int(m[1])], s)


def text(md): return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', '', inline(md)))).strip()


ITEM = re.compile(r'(- \[[ xX]\] |[-*•] |\d+[.)] )')
def blocks(md):
    out = []; cur = []
    def flush():
        if cur: out.append(cur[:]); cur.clear()
    for raw in md.strip().split('\n'):
        l = raw.rstrip()
        if not l.strip(): flush(); continue
        kind = 'h' if re.match(r'#{2,4} ', l) else 'q' if l.startswith('>') else 't' if l.startswith('|') else 'i' if ITEM.match(l) else 'p'
        if kind == 'h': flush(); out.append([('h', l)]); continue
        if cur and cur[-1][0] != kind and not (cur[-1][0] == 'i' and kind == 'p' and raw.startswith(' ')): flush()
        if cur and cur[-1][0] == 'i' and kind == 'p': cur[-1] = ('i', cur[-1][1] + ' ' + l.strip()); continue
        cur.append((kind, l))
    flush(); return out


def body(md, errs):
    bl = blocks(md); out = []; i = 0
    def itemtype(l): return 'c' if re.match(r'- \[', l) else 'o' if re.match(r'\d', l) else 'u'
    while i < len(bl):
        b = bl[i]; k = b[0][0]
        if k == 'h':
            m = re.match(r'(#{2,4}) (.*)', b[0][1]); n = min(len(m[1]), 3); out.append(f'<h{n}>{inline(m[2], errs)}</h{n}>')
        elif k == 'p': out.append('<p>' + inline(' '.join(l.strip() for _, l in b), errs) + '</p>')
        elif k == 'q':
            ps = '\n'.join(re.sub(r'^> ?', '', l) for _, l in b).split('\n\n')
            out.append('<blockquote>' + ''.join('<p>' + '<br>'.join(inline(x, errs) for x in p.strip().split('\n')) + '</p>' for p in ps if p.strip()) + '</blockquote>')
        elif k == 't':
            rows = [[c.strip() for c in re.split(r'(?<!\\)\|', l.strip().strip('|'))] for _, l in b]
            if len(rows) < 3 or not all(re.fullmatch(r':?-+:?', c) for c in rows[1]): errs.append('bad table: ' + b[0][1][:80])
            head, rest = rows[0], rows[2:]
            for r in rest:
                if len(r) != len(head): errs.append('table row has %d cells, header %d: %s' % (len(r), len(head), ' | '.join(r)[:90]))
            out.append('<table><thead><tr>' + ''.join('<th>' + inline(c, errs) + '</th>' for c in head) + '</tr></thead><tbody>' + ''.join('<tr>' + ''.join('<td>' + inline(c, errs) + '</td>' for c in r) + '</tr>' for r in rest) + '</tbody></table>')
        else:
            items = list(b); t = itemtype(items[0][1])
            while i + 1 < len(bl) and bl[i + 1][0][0] == 'i' and itemtype(bl[i + 1][0][1]) == t: i += 1; items += bl[i]
            run = []; prev = t
            def close():
                if run:
                    tag = {'c': 'ol class="checklist"', 'o': 'ol', 'u': 'ul'}[prev]
                    out.append('<' + tag + '>' + ''.join('<li>' + inline(ITEM.sub('', x, count=1), errs) + '</li>' for x in run) + '</' + tag[:2] + '>')
            for _, l in items:
                if itemtype(l) != prev: close(); run = []; prev = itemtype(l)
                run.append(l)
            close()
        i += 1
    return ''.join(out)


def parse(path):
    errs = []; raw = Path(path).read_text().replace('\r', '')
    errs += ['check_release.py forbids this wording: ' + w for w in ('另開分頁', 'opens a new tab', 'opens in a new tab', 'Update history', '更新紀錄') if w in raw]
    parts = re.split(r'^=== (EN|ZH) ===\s*$', raw, flags=re.M)
    if len(parts) != 5: return None, ['needs exactly one === EN === and one === ZH === marker']
    head = dict(re.findall(r'^([a-z0-9_]+):\s*(.+)$', parts[0], re.M))
    for k in KEYS:
        if not head.get(k) and not k.startswith('h1_'): errs.append('missing header ' + k)
    if errs: return None, errs
    return dict(head=head, en=parts[2], zh=parts[4]), errs


def labels(path):
    f = ROOT / 'education' / path / 'index.html'
    if not f.exists(): return None
    m = re.search(r'<h1[^>]*>(.*?)</h1>', f.read_text(), re.S); return re.sub(r'\s+', ' ', html.unescape(re.sub('<[^>]+>', '', m[1]))).strip() if m else None


def topic(path, date, batch=None):
    """Return (topic, problems). batch = {slug: parsed} of guides published together, so they may link to each other."""
    p, errs = parse(path)
    if not p: return None, errs
    batch = batch or {}; h = p['head']; slug = h['slug']; cat = h['category']
    pub = {b['head']['category'] + '/' + s for s, b in batch.items()}
    def exists(rel, zh): return rel.removeprefix('topics/').strip('/') in pub or (ROOT / 'education' / ('zh/' if zh else '') / rel / 'index.html').exists()
    a = dict(id=slug, category=cat, slug=slug, intent=h.get('h1_en') or h['title_en'], jurisdiction=[x.strip() for x in h['jurisdiction'].split(';') if x.strip()],
             goal=h['desc_en'], modified=date, published=date, author='Jaemi N.', sources=[], claim_ids=[], locales={})
    known = json.loads((DATA / 'jurisdiction-labels.json').read_text())
    for j in a['jurisdiction']:
        if j not in known: errs.append('unknown jurisdiction: ' + j)
    rel = [x.strip().strip('/') for x in h['related'].split(';') if x.strip()]
    rel = [r if r.startswith('topics/') else 'topics/' + r for r in rel]
    srcs = {}; official = {}
    for lang in ('en', 'zh'):
        zh = lang == 'zh'; md = p[lang].strip(); w = lang.upper() + ': '
        if '{{' in md: errs.append(w + 'contains {{')
        for rx, why in ((TEAM, 'team note'), (HK, 'Hong Kong mention')) + (((STIFF_ZH, 'use 你'),) if zh else ()):
            for m in rx.finditer(re.sub(r'\]\([^)]*\)', ']', md)): errs.append(w + why + ': …' + md[max(0, m.start() - 30):m.end() + 40].replace('\n', ' ') + '…')
        md, _, _r = md.partition('\n## Related guides') if not zh else md.partition('\n## 相關指南')
        fq = re.split(r'^## (?:FAQs|常見問題)\s*$', md, flags=re.M)
        if len(fq) != 2: errs.append(w + 'needs one "## %s" section, placed last' % ('常見問題' if zh else 'FAQs')); continue
        main, faqmd = fq
        lead_md, _, rest = main.strip().partition('\n\n'); lead = text(lead_md)
        if re.search(r'^(#|\||-|>)', lead_md): errs.append(w + 'must start with a plain lead paragraph')
        if 'http' in lead_md: errs.append(w + 'no links in the lead (put them in the body)')
        n = len(lead) if zh else len(lead.split())
        if not (60 <= n <= 190 if zh else 35 <= n <= 85): errs.append(w + f'lead length {n}, want ' + ('about 80-150 characters' if zh else 'about 40-70 words'))
        faqs = []
        for m in re.finditer(r'^### (.+?)\n(.*?)(?=^### |\Z)', faqmd.strip() + '\n', re.S | re.M):
            ans = ' '.join(x.strip() for x in m[2].strip().split('\n') if x.strip())
            if re.match(r'(- |\d+\. |\|)', m[2].strip()): errs.append(w + 'FAQ answer must be a paragraph: ' + m[1][:50])
            ah = inline(ans, errs); plain = re.sub(r'\s+', ' ', html.unescape(re.sub('<[^>]+>', '', ah))).strip()
            f = dict(q=text(m[1]), a=plain)
            if '<a ' in ah: f['a_html'] = re.sub(r'</?(?:strong|em|code)>', '', ah)
            if not plain: errs.append(w + 'empty FAQ answer: ' + m[1][:50])
            faqs.append(f)
        if len(faqs) < 5: errs.append(w + f'{len(faqs)} FAQs, need 5')
        b = body(rest, errs)
        if b.count('<h2>') < 4: errs.append(w + 'needs at least 4 ## headings')
        if '<ol' not in b: errs.append(w + 'needs a numbered list or a checklist')
        allhtml = b + ''.join(f.get('a_html', '') for f in faqs); internal = set()
        for u, lab in re.findall(r'<a href="([^"]+)">(.*?)</a>', allhtml):
            u = html.unescape(u); lab = re.sub('<[^>]+>', '', lab)
            if lab.strip().lower() in ('link', 'here', '連結', '呢度', ''): errs.append(w + 'weak link text: ' + lab)
            if u.startswith('/education/'):
                r = u.removeprefix('/education/').split('#')[0]; isz = r.startswith('zh/')
                if isz != zh: errs.append(w + 'link goes to the other language: ' + u)
                r = r.removeprefix('zh/')
                if not exists(r, zh): errs.append(w + 'internal page does not exist: ' + u)
                if r.startswith('topics/') and r.count('/') >= 3: internal.add(r)
                if r.rstrip('/').endswith('/' + slug): errs.append(w + 'links to itself')
            elif u.startswith('https://'):
                official.setdefault(u, set()).add(lang)
                if u not in srcs:
                    host = re.sub(r'^www\.', '', u.split('/')[2]); srcs[u] = dict(id=f'{slug[:24]}-s{len(srcs)+1}', title=lab[:1].upper() + lab[1:], url=u, authority=host, checked_on=date, locator='Opened for this guide')
        if len(internal) < 3: errs.append(w + f'{len(internal)} different internal guide links in body/FAQs, need 3')
        title = h['title_' + lang]; h1 = h.get('h1_' + lang) or title
        full = title if 'Jaemi' in title else title + ' | Jaemi Education'
        if len(full) > 70: full = title + ' | Jaemi'
        if not 15 <= len(full) <= 70: errs.append(w + f'title length {len(full)} incl. " | Jaemi" (max 70)')
        d = h['desc_' + lang]
        if not 50 <= len(d) <= 160: errs.append(w + f'description length {len(d)}, want ' + ('60-110' if zh else '110-155'))
        rl = []
        for r in rel:
            s = r.split('/')[-1]
            lab = (batch[s]['head'].get('h1_' + lang) or batch[s]['head']['title_' + lang]) if s in batch else labels(('zh/' if zh else '') + r)
            if not lab: errs.append(w + 'related page does not exist: ' + r); continue
            rl.append(dict(path=r + '/', label=lab))
        if len(rl) < 3: errs.append(w + 'needs 3+ related guides')
        a['locales'][lang] = dict(title=full if 'Jaemi Education' not in full else title, description=d, h1=h1, lead=lead, body_html=b, faqs=faqs, related=rl)
        if zh:
            latin = re.sub(r'[^\u4e00-\u9fff]', '', re.sub('<[^>]+>', '', b))
            if len(latin) < 700: errs.append(w + f'only {len(latin)} Chinese characters in the body')
    for x in ('en', 'zh'):
        miss = [u for u, l in official.items() if x not in l]
        if miss: errs.append(f'{x.upper()} is missing official links the other language has: ' + ', '.join(miss))
    named = {}
    for line in re.findall(r'^source:\s*(.+)$', Path(path).read_text().split('=== EN ===')[0], re.M):
        f = [x.strip() for x in line.split('|')]
        if len(f) != 3: errs.append('source line needs "authority | page title | url": ' + line); continue
        named[f[2]] = f
    for u, f in named.items():
        s = srcs.setdefault(u, dict(id=f'{slug[:24]}-s{len(srcs)+1}', url=u, checked_on=date, locator='Opened for this guide')); s['authority'], s['title'] = f[0], f[1]
    for u in srcs:
        if u not in named: errs.append('add a source: line for ' + u)
    if not srcs: errs.append('no official sources')
    a['sources'] = [dict(id=s['id'], title=s['title'], url=s['url'], authority=s['authority'], checked_on=s['checked_on'], locator=s['locator']) for s in srcs.values()]
    return a, errs


def main(argv):
    mode = argv[0]; date = '2026-01-01'; files = argv[1:]
    if files and files[0] == '--date': date = files[1]; files = files[2:]
    batch = {}
    for f in files:
        p, _ = parse(f)
        if p: batch[p['head']['slug']] = p
    bad = 0; done = []
    for f in files:
        a, errs = topic(f, date, batch)
        print(('FAIL ' if errs else 'OK   ') + Path(f).name); bad += bool(errs)
        for e in errs: print('   - ' + e)
        done.append(a)
    if mode == 'check' or bad: return 1 if bad else 0
    plan = json.loads((DATA / 'plan.json').read_text()); have = {(x['category'], x['slug']) for x in plan['articles']}
    for a in done:
        (DATA / 'articles' / f"{a['category']}--{a['slug']}.json").write_text(json.dumps(a, ensure_ascii=False, indent=2) + '\n')
        if (a['category'], a['slug']) not in have:
            t = f"topics/{a['category']}/{a['slug']}/"; plan['articles'].append(dict(category=a['category'], slug=a['slug'], urls=[f'{SITE}/education/{t}', f'{SITE}/education/zh/{t}']))
    groups = json.loads((DATA / 'career-groups.json').read_text()); listed = {s for g in groups for s in g['slugs']}
    next(g for g in groups if g['id'] == 'industry')['slugs'] += [a['slug'] for a in done if a['category'] == 'career-change' and a['slug'] not in listed]
    (DATA / 'career-groups.json').write_text(json.dumps(groups, ensure_ascii=False, indent=2) + '\n')
    n = len(plan['articles']); plan.update(expected_topics=n, expected_new_urls=2 * n, expected_total_urls=108 + 2 * n, expected_article_pages=86 + 2 * n)
    raw = (json.dumps(plan, ensure_ascii=False, indent=2) + '\n').encode(); (DATA / 'plan.json').write_bytes(raw)
    e = HERE / 'expansion.py'; e.write_text(re.sub(r"PLAN_SHA='[0-9a-f]+'", "PLAN_SHA='" + hashlib.sha256(raw).hexdigest() + "'", e.read_text(), count=1))
    print('ADDED', len(done), 'guides; plan now', n, 'topics'); return 0


if __name__ == '__main__': sys.exit(main(sys.argv[1:]))
