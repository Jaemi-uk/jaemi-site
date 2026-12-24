#!/usr/bin/env python3
"""Unlisted preview of the site with every course in _home/launches.json promoted: /lab/launch/.
Built from the real pages, so it always shows what a launch would look like. noindex, not linked
from any public page, in no sitemap. Never touches a public page.
Run from the repo root:  python3 _home/build_launch_preview.py
"""
import json, os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
sys.dont_write_bytecode = True
sys.path.insert(0, HERE)
import build_home as B, launches as L

IDS = L.L["order"]
TABS = [("/lab/launch/", "Homepage"), ("/lab/launch/education/", "Education"), ("/lab/launch/education/zh/", "Education 中文"),
        ("/lab/launch/guide-driving/", "Sample guide: driving"), ("/lab/launch/guide-b1/", "Sample guide: B1 中文")]
SWAPS = {"/": "/lab/launch/", "/education/": "/lab/launch/education/", "/education/zh/": "/lab/launch/education/zh/",
         "/education/#course": "/lab/launch/education/#course", "/education/topics/driving/theory-test/": "/lab/launch/guide-driving/",
         "/education/zh/topics/english-tests/b1-vs-b2-english/": "/lab/launch/guide-b1/"}


def preview(h, path):
    h = re.sub(r'\s*<meta name="robots"[^>]*>', "", h)
    h = re.sub(r'\s*<link rel="(?:canonical|alternate)"[^>]*>', "", h)
    h = re.sub(r'<script type="application/ld\+json">.*?</script>', "", h, flags=re.S)
    h = h.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="robots" content="noindex,nofollow">', 1)
    h = re.sub(r'<a\b[^>]*\shref="([^"]+)"', lambda m: m.group(0).replace(f'href="{m.group(1)}"', f'href="{SWAPS.get(m.group(1), m.group(1))}"'), h)
    tabs = "".join(f'<a href="{p}"{" aria-current=page" if p == path else ""}>{t}</a>' for p, t in TABS)
    bar = ('<style>.uatb{background:#FFD400;color:#111;font:700 14px/1.3 Inter,system-ui,sans-serif;padding:8px 16px;display:flex;flex-wrap:wrap;gap:4px 6px;align-items:center;justify-content:center}'
           '.uatb a{color:#111;padding:9px 11px;border-radius:999px;text-decoration:none}.uatb a:hover{background:#ffe768}.uatb a[aria-current]{background:#111;color:#FFD400}.uatb b{margin-right:6px}</style>'
           f'<nav class="uatb" aria-label="Test preview"><b>For review only. Visitors never see this yellow bar.</b>{tabs}</nav>')
    return re.sub(r"(<body[^>]*>)", lambda m: m.group(1) + "\n" + bar, h, count=1)


def main():
    B.LAUNCHED = IDS
    B.D = L.home_data(json.load(open(os.path.join(HERE, "home.json"), encoding="utf-8")), IDS)
    rd = lambda p: open(os.path.join(ROOT, p, "index.html"), encoding="utf-8").read()
    live = set(L.live_ids())
    if live:
        raise SystemExit("A course is live, so the public Education pages may already carry it. Rebuild this preview only for the courses that are not live yet.")
    pages = {"/lab/launch/": B.home(),
             "/lab/launch/education/": L.education_page(rd("education"), "en", IDS),
             "/lab/launch/education/zh/": L.education_page(rd("education/zh"), "zh", IDS),
             "/lab/launch/guide-driving/": L.guide_page(rd("education/topics/driving/theory-test"), "en", "driving"),
             "/lab/launch/guide-b1/": L.guide_page(rd("education/zh/topics/english-tests/b1-vs-b2-english"), "zh", "b1")}
    for path, h in pages.items():
        B.write(path.strip("/") + "/index.html", preview(h, path))
    print("preview built:", ", ".join(pages))


if __name__ == "__main__":
    main()
