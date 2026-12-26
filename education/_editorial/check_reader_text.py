#!/usr/bin/env python3
"""Fail if any published Education page shows notes written for the team instead of the reader.

Checklist lines 1 and 2 (article-checklist.md). Catches writer/editor labels (meta description, slug, source logs, [CHECK] notes,
"opened and read <date>", tool-error notes) in the visible text of every
education/**/index.html page, English and Chinese, plus broken pieces:
raw table marks, links whose whole text is "link", empty headings. Added 26 Dec 2026.
"""
import glob, html, re, sys

BAD = re.compile(
    r'(Meta description|SEO description|SEO描述|搜尋描述|\bSlug:|Proposed slug|Status: New'
    r'|Source log|Source register|Editorial (log|record|source|verification|note)|editorial practice'
    r'|Fact-check|before publication|tool access error|research browser|did not return readable text'
    r'|開啟失敗|編輯覆核|編輯練習|編輯註|研究瀏覽|未聲稱已實測'
    r'|[Oo]pened and (read|checked)|[Oo]pened/read|開啟及核對|已開啟及查閱|官方資料查閱：'
    r'|checker routes checked|公開官方查詢路線於|Fictional person; real|ChatGPT Jaemi|writer brief)',
    re.I)
CHECK_TAG = re.compile(r'\[CHECK')  # case-sensitive: reader templates use "[checked]"

BROKEN = re.compile(r'(\|\s*[—-]{1,3}\s*\|)|(\| ?\| ?\|)')  # raw markdown table marks

def broken_html(raw):
    out = []
    for m in re.finditer(r'<a\b[^>]*>\s*(link|Link|連結)\s*</a>', raw):
        out.append('link text is only "' + m.group(1) + '"')
    for m in re.finditer(r'<h([1-4])\b[^>]*>\s*</h\1>', raw):
        out.append('empty heading h' + m.group(1))
    return out

def visible(path):
    s = open(path, encoding='utf-8').read()
    s = re.sub(r'<script.*?</script>|<style.*?</style>|<head.*?</head>', ' ', s, flags=re.S)
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', s)))

def main(root='education'):
    bad = []
    for f in sorted(glob.glob(root + '/**/index.html', recursive=True)):
        t = visible(f)
        raw = open(f, encoding='utf-8').read()
        raw = re.sub(r'<script.*?</script>|<style.*?</style>|<head.*?</head>', ' ', raw, flags=re.S)
        for msg in broken_html(raw):
            bad.append(f'{f}: {msg}')
        for rx in (BAD, CHECK_TAG, BROKEN):
            for m in rx.finditer(t):
                bad.append(f'{f}: …{t[max(0, m.start()-60):m.end()+60]}…')
    if bad:
        print('READER TEXT FAILED: notes for the team are visible on these pages:')
        print('\n'.join(bad))
        return 1
    print('READER TEXT OK: no editor/writer notes in visible text')
    return 0

if __name__ == '__main__':
    sys.exit(main(*sys.argv[1:]))
