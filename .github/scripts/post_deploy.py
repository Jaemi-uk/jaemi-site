#!/usr/bin/env python3
"""After a GitHub Pages deploy: (1) fetch every sitemap URL on the live site and fail if any
is not HTTP 200; (2) tell IndexNow (Bing, Yandex, Seznam, Naver...) about pages changed in
the deployed commit. IndexNow acceptance is not proof of indexing."""
import json, os, subprocess, sys, time, urllib.request, re
from concurrent.futures import ThreadPoolExecutor

SITE = 'https://jaemispace.com'
KEY = 'c88928f1799c379782b869a147b53e47'
UA = {'User-Agent': 'Mozilla/5.0 (compatible; JaemiSiteCheck/1.0; +https://jaemispace.com/)'}
SITEMAPS = ['/sitemap.xml', '/education/sitemap.xml', '/robots/sitemap.xml']


def get(url, method='GET', data=None, headers=None):
    req = urllib.request.Request(url, data=data, method=method, headers={**UA, **(headers or {})})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, r.read() if method == 'GET' else b''
    except urllib.error.HTTPError as e:
        return e.code, b''
    except Exception as e:  # network error
        return str(e), b''


def sitemap_urls():
    urls = []
    for sm in SITEMAPS:
        status, body = get(SITE + sm)
        if status != 200:
            print(f'Sitemap {sm}: {status}')
            continue
        urls += re.findall(r'<loc>\s*([^<\s]+)\s*</loc>', body.decode('utf-8', 'ignore'))
    return urls


def changed_urls(sha, all_urls):
    out = subprocess.run(['git', 'diff', '--name-only', f'{sha}~1', sha], capture_output=True, text=True).stdout.split()
    paths = set()
    for f in out:
        if f.endswith('index.html'):
            paths.add('/' + f[: -len('index.html')])
        elif f.endswith('.html'):
            paths.add('/' + f)
    return [u for u in all_urls if u[len(SITE):] in paths]


def main():
    sha = sys.argv[1] if len(sys.argv) > 1 else 'HEAD'
    urls = sitemap_urls()
    if not urls:
        print('No sitemap URLs fetched.')
        return 1
    with ThreadPoolExecutor(8) as ex:
        results = list(ex.map(lambda u: (get(u, 'HEAD')[0], u), urls))
    bad = [(s, u) for s, u in results if s != 200]
    print(f'Live check: {len(urls)} sitemap URLs, {len(bad)} not HTTP 200.')
    for s, u in bad:
        print(f'  {s} {u}')
    changed = changed_urls(sha, urls)
    if changed:
        payload = json.dumps({'host': 'jaemispace.com', 'key': KEY,
                              'keyLocation': f'{SITE}/{KEY}.txt', 'urlList': changed[:10000]}).encode()
        status, _ = get('https://api.indexnow.org/indexnow', 'POST', payload,
                        {'Content-Type': 'application/json; charset=utf-8'})
        print(f'IndexNow: submitted {len(changed)} changed URL(s), response {status} (202/200 = accepted, not indexed).')
    else:
        print('IndexNow: no changed sitemap pages in this deploy.')
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
