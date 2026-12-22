#!/usr/bin/env python3
"""Fail when a public course page has almost no readable text without JavaScript.

AI crawlers such as ChatGPT's do not run JavaScript, so a course page that only
fills itself in with scripts looks empty to them. A course page is any page with
the shared course header (data-course=). Text inside <script>, <style>, <template>
and <noscript> is not counted. Pages marked noindex (test pages under /lab/) only
warn, so B1 and driving start failing the day they are made public.
"""
import pathlib, re, sys

ROOT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else ".")
MIN_SCORE = 300      # roughly 300 English words
CJK_WEIGHT = 0.6     # one Chinese character counts as about 0.6 of a word
SKIP = {"node_modules", ".git"}

def readable(html):
    t = re.sub(r"<(script|style|template|noscript)\b.*?</\1>", " ", html, flags=re.S | re.I)
    t = re.sub(r"<!--.*?-->", " ", t, flags=re.S)
    t = re.sub(r"<[^>]+>", " ", t)
    cjk = len(re.findall(r"[\u3400-\u9fff\uf900-\ufaff]", t))
    words = len(re.findall(r"[A-Za-z0-9][A-Za-z0-9'’-]*", re.sub(r"[\u3400-\u9fff\uf900-\ufaff]", " ", t)))
    return words, cjk

fails = warns = checked = 0
for p in sorted(ROOT.rglob("*.html")):
    if SKIP & set(p.parts):
        continue
    h = p.read_text(encoding="utf-8", errors="replace")
    if not re.search(r'<header[^>]*\bdata-course=', h):
        continue
    checked += 1
    words, cjk = readable(h)
    ok = words + cjk * CJK_WEIGHT >= MIN_SCORE
    noindex = re.search(r'<meta[^>]+name=["\']robots["\'][^>]+noindex', h, re.I)
    rel = p.relative_to(ROOT)
    if ok:
        print(f"ok    {rel}: {words} words, {cjk} Chinese characters")
    elif noindex:
        warns += 1
        print(f"WARN  {rel}: only {words} words / {cjk} Chinese characters without JavaScript "
              f"(noindex test page; this fails once it goes public)")
    else:
        fails += 1
        print(f"FAIL  {rel}: only {words} words / {cjk} Chinese characters without JavaScript. "
              f"Add plain HTML text (for example a summary of each lesson) so search engines and AI can read it.")
print(f"Checked {checked} course pages: {fails} failing, {warns} warnings.")
sys.exit(1 if fails else 0)
