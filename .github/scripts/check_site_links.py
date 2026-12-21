#!/usr/bin/env python3
"""Whole-site check: every internal link, image, script, stylesheet and share image
(og:image / twitter:image) in every HTML file must point to a file in this repository,
and every sitemap <loc> must exist. Exits 1 and lists the problems if anything is missing.
External sites are not checked here (see site-live-checks.yml)."""
import html, os, re, sys
from urllib.parse import urlparse, unquote

ROOT = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else '.')
HOSTS = {'jaemispace.com', 'www.jaemispace.com'}
SKIP_DIRS = {'.git', '.github', 'node_modules', '_editorial', 'release_review_private', 'integration'}
LINK_ATTR = re.compile(r'<(a|link|img|script|source|iframe|audio|video)\b[^>]*?\s(href|src|srcset)\s*=\s*(["\'])(.*?)\3', re.I | re.S)
META_IMG = re.compile(r'<meta\b[^>]*?(?:property|name)\s*=\s*["\'](?:og:image|twitter:image)(?::url)?["\'][^>]*?content\s*=\s*["\']([^"\']+)["\']'
                      r'|<meta\b[^>]*?content\s*=\s*["\']([^"\']+)["\'][^>]*?(?:property|name)\s*=\s*["\'](?:og:image|twitter:image)(?::url)?["\']', re.I | re.S)
SCRIPT = re.compile(r'<script\b[^>]*>.*?</script>|<!--.*?-->', re.I | re.S)


def exists(path):
    path = unquote(path.split('#')[0].split('?')[0])
    if not path or path == '/':
        return os.path.isfile(os.path.join(ROOT, 'index.html'))
    f = os.path.join(ROOT, path.lstrip('/'))
    if path.endswith('/'):
        return os.path.isfile(os.path.join(f, 'index.html'))
    return os.path.isfile(f) or os.path.isfile(os.path.join(f, 'index.html')) or os.path.isfile(f + '.html')


def to_site_path(url, page_dir):
    url = html.unescape(url.strip())
    if not url or url.startswith(('#', 'mailto:', 'tel:', 'javascript:', 'data:', 'blob:', '{', '$')):
        return None
    p = urlparse(url)
    if p.scheme in ('http', 'https'):
        return (p.path or '/') if p.netloc.lower() in HOSTS else None
    if p.scheme or p.netloc:
        return None
    if url.startswith('/'):
        return p.path
    joined = os.path.normpath(os.path.join(page_dir, p.path)).replace(os.sep, '/')
    return joined + ('/' if p.path.endswith('/') and not joined.endswith('/') else '')


def main():
    problems, pages = {}, 0
    for d, dirs, files in os.walk(ROOT):
        dirs[:] = [x for x in dirs if x not in SKIP_DIRS]
        for fn in files:
            if not fn.endswith('.html'):
                continue
            fp = os.path.join(d, fn)
            rel = '/' + os.path.relpath(fp, ROOT).replace(os.sep, '/')
            page_dir = os.path.dirname(rel) or '/'
            pages += 1
            text = open(fp, encoding='utf-8', errors='ignore').read()
            body = SCRIPT.sub('', text)
            refs = []
            for m in LINK_ATTR.finditer(body):
                vals = m.group(4).split(',') if m.group(2).lower() == 'srcset' else [m.group(4)]
                refs += [(m.group(1).lower(), v.strip().split(' ')[0]) for v in vals]
            refs += [('og:image', a or b) for a, b in META_IMG.findall(text)]
            for kind, url in refs:
                path = to_site_path(url, page_dir)
                if path is not None and not exists(path):
                    problems.setdefault((kind if kind != 'a' else 'link', path), []).append(rel)
    for sm in ('sitemap.xml', 'education/sitemap.xml', 'robots/sitemap.xml'):
        f = os.path.join(ROOT, sm)
        if os.path.isfile(f):
            for loc in re.findall(r'<loc>\s*([^<\s]+)\s*</loc>', open(f, encoding='utf-8').read()):
                path = to_site_path(loc, '/')
                if path is not None and not exists(path):
                    problems.setdefault(('sitemap', path), []).append('/' + sm)
    print(f'Checked {pages} HTML pages.')
    if not problems:
        print('No missing internal links, images or sitemap pages.')
        return 0
    print(f'{len(problems)} missing target(s):')
    for (kind, path), srcs in sorted(problems.items()):
        print(f'  [{kind}] {path}  <- {len(srcs)} page(s), e.g. {", ".join(sorted(set(srcs))[:3])}')
    return 1


if __name__ == '__main__':
    sys.exit(main())
