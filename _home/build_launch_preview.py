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
import build_home as B, courses, launches as L

IDS = L.L["order"]
TABS = [("/lab/launch/", "Homepage"), ("/lab/launch/education/", "Education"), ("/lab/launch/education/zh/", "Education 中文")]
VIEWS = [("", "View from my country"), ("UK", "View from the UK"), ("US", "View from the US"), ("IT", "View from Italy"), ("FR", "View from France"), ("XX", "View from elsewhere")]
SWAPS = {"/": "/lab/launch/", "/education/": "/lab/launch/education/", "/education/zh/": "/lab/launch/education/zh/",
         "/education/#course": "/lab/launch/education/#course", "/education/topics/driving/theory-test/": "/lab/launch/guide-driving/",
         "/education/zh/topics/english-tests/b1-vs-b2-english/": "/lab/launch/guide-b1/"}


def preview(h, path):
    h = re.sub(r'\s*<meta name="robots"[^>]*>', "", h)
    h = re.sub(r'\s*<link rel="(?:canonical|alternate)"[^>]*>', "", h)
    h = re.sub(r'<script type="application/ld\+json">.*?</script>', "", h, flags=re.S)
    h = h.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="robots" content="noindex,nofollow">', 1)
    h = re.sub(r'<a\b[^>]*\shref="([^"]+)"', lambda m: m.group(0).replace(f'href="{m.group(1)}"', f'href="{SWAPS.get(m.group(1), m.group(1))}"'), h)
    pick = 'style="font:inherit;color:#111;background:#fff;border:0;border-radius:8px;min-height:32px;padding:2px 6px;max-width:44vw"'
    opts = "".join(f'<option value="{p}"{" selected" if p == path else ""}>{t}</option>' for p, t in TABS + ([] if path in dict(TABS) else [(path, "Sample guide")]))
    bar = ('<div role="region" aria-label="Review bar" style="background:#FFD400;color:#111;font:700 13px/1.2 Inter,system-ui,sans-serif;padding:4px 10px;display:flex;gap:10px;align-items:center;justify-content:center">'
           f'<select id="uat-page" aria-label="Page" {pick}>{opts}</select>')
    if path == "/lab/launch/":   # only the homepage changes by country
        bar += f'<select id="uat-view" aria-label="See it from" {pick}>' + "".join(f'<option value="{v}">{t}</option>' for v, t in VIEWS) + "</select>"
    bar += ('</div><script>(function(){var v=new URLSearchParams(location.search).get("view")||"",s=document.getElementById("uat-view"),p=document.getElementById("uat-page");'
            'if(/^(UK|US|IT|FR|XX)$/.test(v))window.JAEMI_VIEW=v;if(s){s.value=window.JAEMI_VIEW||"";s.onchange=function(){location.search=s.value?"view="+s.value:""}}p.onchange=function(){location.href=p.value}})()</script>')
    return re.sub(r"(<body[^>]*>)", lambda m: m.group(1) + "\n" + bar, h, count=1)


def main():
    B.LAUNCHED, B.PROMOS = IDS, {}
    B.D = L.home_data(json.load(open(os.path.join(HERE, "home.json"), encoding="utf-8")), IDS)
    rd = lambda p: open(os.path.join(ROOT, p, "index.html"), encoding="utf-8").read()
    live = set(L.live_ids())
    if live:
        raise SystemExit("A course is live, so the public Education pages may already carry it. Rebuild this preview only for the courses that are not live yet.")
    pages = {"/lab/launch/": B.home(),
             "/lab/launch/education/": L.education_page(courses.saved_page("en"), "en", IDS),
             "/lab/launch/education/zh/": L.education_page(courses.saved_page("zh"), "zh", IDS),
             "/lab/launch/guide-driving/": L.guide_page(rd("education/topics/driving/theory-test"), "en", "driving"),
             "/lab/launch/guide-b1/": L.guide_page(rd("education/zh/topics/english-tests/b1-vs-b2-english"), "zh", "b1")}
    for path, h in pages.items():
        B.write(path.strip("/") + "/index.html", preview(h, path))
    print("preview built:", ", ".join(pages))


if __name__ == "__main__":
    main()
