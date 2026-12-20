"""Scoped hub labels and generic membership returns; retain article bodies and dates."""
import html, json, re
from article_identity import membership_return

CAREER = {'en': 'Careers and career change', 'zh': '轉行同職涯'}
HUB_PATH = re.compile(r'education/(?:zh/)?topics/(?:[^/]+/)?index\.html$')

def career_navigation(page, path):
    """Rename category navigation outside the protected teaching body only."""
    lang = 'zh' if '/zh/' in path else 'en'
    old, new = ('專業轉行', CAREER['zh']) if lang == 'zh' else ('Career change', CAREER['en'])
    def labels(part):
        return part.replace('>' + old + '<', '>' + new + '<')
    if '<div class="abody">' in page:
        start = page.index('<div class="abody">')
        end = page.index('</div></div><p class="kk">', start)
        page = labels(page[:start]) + page[start:end] + labels(page[end:])
    else:
        page = labels(page)
    def schema(match):
        obj = json.loads(match[1])
        for item in obj.get('@graph', [obj]):
            if item.get('@type') == 'BreadcrumbList':
                for crumb in item.get('itemListElement', []):
                    if re.fullmatch(r'https://jaemispace\.com/education/(?:zh/)?topics/career-change/', crumb.get('item', '')):
                        crumb['name'] = new
            if item.get('@type') == 'Article' and item.get('articleSection') == old:
                item['articleSection'] = new
        return '<script type="application/ld+json">' + json.dumps(obj, ensure_ascii=False).replace('</', '<\\/') + '</script>'
    return re.sub(r'<script type="application/ld\+json">(.*?)</script>', schema, page, flags=re.S)

def hub_ux(page, path):
    if not HUB_PATH.fullmatch(path):
        return page
    zh = '/zh/' in path
    url = 'https://jaemispace.com/' + path.removesuffix('index.html')
    page = membership_return(page, url, zh)
    if not path.endswith('/topics/index.html'):
        label = '來源同更新日期見各篇指南' if zh else 'Sources and update dates are shown in each guide'
        page, n = re.subn(r'<span class="ok"[^>]*>.*?</span>', '<span class="ok" data-guide-source-dates="true">' + label + '</span>', page, count=1, flags=re.S)
        assert n == 1, 'Expected category source badge: ' + path
    if path.endswith('/topics/career-change/index.html'):
        name = CAREER['zh' if zh else 'en']
        desc = ('由搵工、申請同轉行開始，睇清行業入門、專業資格同收入。先揀你想做嘅事，再按每篇指南列明嘅國家或地區、程序同官方來源核對下一步。' if zh else
                'Explore job searches, applications, industry routes, qualifications and pay. Check each guide for its country or jurisdiction.')
        title = name + ('｜Jaemi Education' if zh else ' | Jaemi Education')
        page = re.sub(r'<title>.*?</title>', '<title>' + title + '</title>', page, count=1, flags=re.S)
        page = re.sub(r'<h1>.*?</h1>', '<h1>' + name + '</h1>', page, count=1, flags=re.S)
        page = re.sub(r'<p class="ul">.*?</p>', '<p class="ul">' + desc + '</p>', page, count=1, flags=re.S)
        for key in ['description', 'og:description', 'twitter:description', 'og:title', 'twitter:title']:
            value = title if key.endswith('title') else desc
            page = re.sub(r'(<meta (?:name|property)="' + key + r'" content=")[^"]*(")', lambda m: m[1] + html.escape(value, quote=True) + m[2], page)
        def schema(match):
            obj = json.loads(match[1])
            for item in obj.get('@graph', [obj]):
                if item.get('@type') in {'CollectionPage', 'WebPage'}:
                    item.update(name=name, description=desc)
            return '<script type="application/ld+json">' + json.dumps(obj, ensure_ascii=False).replace('</', '<\\/') + '</script>'
        page = re.sub(r'<script type="application/ld\+json">(.*?)</script>', schema, page, flags=re.S)
    return career_navigation(page, path)
