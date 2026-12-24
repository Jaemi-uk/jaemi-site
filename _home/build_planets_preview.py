#!/usr/bin/env python3
"""Private test pages: today's public homepage and Education home, plus the promotions and the course list that
grows. /lab/home-planets/, /lab/home-planets/education/ and /education/zh/. noindex, not linked from any public
page, in no sitemap. Add ?view=UK, US, IT, FR or XX to see the homepage from another country.
Run from the repo root:  python3 _home/build_planets_preview.py
"""
import os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
sys.dont_write_bytecode = True
sys.path.insert(0, HERE)
import build_home as B, courses, launches

BASE = "/lab/home-planets/"
MOVED = {"/": BASE, "/education/": BASE + "education/", "/education/zh/": BASE + "education/zh/"}
VIEW = '<script>(function(){var v=new URLSearchParams(location.search).get("view")||"";if(/^(UK|US|IT|FR|DE|ES|XX)$/.test(v))window.JAEMI_VIEW=v})()</script>'


def private(h):
    h = re.sub(r'\s*<meta name="robots"[^>]*>|\s*<link rel="(?:canonical|alternate)"[^>]*>', "", h)
    h = re.sub(r'<script type="application/ld\+json">.*?</script>', "", h, flags=re.S)
    h = h.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="robots" content="noindex,nofollow">\n' + VIEW, 1)
    h = re.sub(r'(<a\b[^>]*\shref=")([^"#]+)(#[^"]*)?"', lambda m: m.group(1) + MOVED.get(m.group(2), m.group(2)) + (m.group(3) or "") + '"', h)
    if "noindex,nofollow" not in h:
        raise SystemExit("the test page must be noindex")
    return h


def education(lang, rows=None):
    h = open(os.path.join(ROOT, "education/zh" if lang == "zh" else "education", "index.html"), encoding="utf-8").read()
    h = courses.education_home(launches.education_page(h, lang, ["b1"]), lang, rows)
    # One language all the way. The B1 course still has one address for both languages, so this page tells it which one to use:
    # as soon as a first-time visitor opens the page, and again on every way of opening the link (tap, new tab, keyboard).
    b1 = launches.C["b1"]["url"][lang]
    js = """<script>(function(){var K="jb1_lang",L='"%s"',set=function(){try{localStorage.setItem(K,L)}catch(e){}};
try{if(!localStorage.getItem(K))set()}catch(e){}
["pointerdown","click","auxclick","contextmenu"].forEach(function(t){document.addEventListener(t,function(e){if(e.target.closest&&e.target.closest('a[href="%s"]'))set()},true)})})()</script>
</body>""" % (lang, b1)
    return h.replace("</body>", js, 1)


def main():
    B.PROMOS = B.PLANETS["promos"]
    for path, h in {"": B.home(), "education/": education("en"), "education/zh/": education("zh")}.items():
        B.write((BASE + path).strip("/") + "/index.html", private(h))
    print("test pages built:", BASE)


if __name__ == "__main__":
    main()
