#!/usr/bin/env python3
"""Fail when a course page drifts from education/COURSE-STANDARD.md.

Course pages = the paths in COURSE_PAGES plus any HTML file with <header class="top jx-top" data-course=...>.
Other pages may reuse the shell header without data-course (e.g. /member/courses/) and are not checked.
Run from the repo root:  python3 .github/scripts/check_course_shell.py
"""
import hashlib, pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
COURSE_PAGES = [
    "education/life-in-the-uk/index.html",
    "education/zh/life-in-the-uk/index.html",
    "lab/b1-speak/index.html",
    "lab/driving/index.html",
]
# Pages of a course that deliberately look like the real exam screen (no site chrome), or prototypes.
EXEMPT = {
    "lab/driving/mock.html": "full-screen exam simulation (looks like the real test centre screen)",
    "lab/driving/3d.html": "3D hazard prototype, not a learner page",
}

css = (ROOT / "assets/course-shell.css").read_bytes()
js = (ROOT / "assets/course-shell.js").read_bytes()
want_v = hashlib.md5(css + js).hexdigest()[:8]
ids = set(re.findall(r'\{\s*id:\s*"([a-z0-9-]+)"', js.decode()))

pages = set(COURSE_PAGES)
for p in ROOT.rglob("*.html"):
    rel = p.relative_to(ROOT).as_posix()
    if rel.startswith((".git/", "node_modules/")) or rel in EXEMPT:
        continue
    try:
        if '<header class="top jx-top" data-course=' in p.read_text(encoding="utf-8", errors="ignore"):
            pages.add(rel)
    except OSError:
        pass

RULES = [
    (r'<link rel="stylesheet" href="/assets/course-shell\.css\?v=' + want_v + '">', f"include /assets/course-shell.css?v={want_v} (current version)"),
    (r'<script src="/assets/course-shell\.js\?v=' + want_v + '" defer></script>', f"include /assets/course-shell.js?v={want_v} defer (current version)"),
    (r'<header class="top jx-top" data-course="([a-z0-9-]+)"', 'header must be <header class="top jx-top" data-course="<id>">'),
    (r'<div class="wrap jx-bar">', 'header must contain <div class="wrap jx-bar">'),
    (r'<a class="logo jx-logo" [^>]*href="/education/(zh/)?"', "logo must be a.logo.jx-logo linking to /education/ (or /education/zh/)"),
    (r'<use href="#jamcat"/>', "logo must use the Jamcat symbol"),
    (r'<span class="wm"><b>Jaemi</b><i>Education</i></span>', 'wordmark must be <span class="wm"><b>Jaemi</b><i>Education</i></span>'),
    (r'<span class="beta"[^>]*>BETA</span>', "BETA badge missing from the logo"),
    (r'class="[^"]*\bjx-course\b', "course pill (.jx-course) missing"),
    (r'<span class="jx-tools">', "header tools (.jx-tools) missing"),
    (r'class="[^"]*\bjx-lang\b', "language control (.jx-lang) missing"),
    (r'<span id="acct"></span>', 'login slot <span id="acct"></span> missing'),
    (r'/member/account\.js', "member/account.js (shared login) not loaded"),
]

errors = 0
for rel in sorted(pages):
    path = ROOT / rel
    if not path.exists():
        print(f"::error file={rel}::course page listed in check_course_shell.py does not exist")
        errors += 1
        continue
    s = path.read_text(encoding="utf-8")
    bad = []
    for pat, msg in RULES:
        m = re.search(pat, s)
        if not m:
            bad.append(msg)
        elif "data-course" in pat and m.group(1) not in ids:
            bad.append(f'data-course="{m.group(1)}" is not in COURSES in /assets/course-shell.js ({", ".join(sorted(ids))})')
    if re.search(r"<footer\b", s):
        bad.append("page has its own <footer>; the shared footer comes from course-shell.js")
    if len(re.findall(r'<header class="top jx-top"', s)) != 1:
        bad.append("exactly one shared header expected")
    for b in bad:
        print(f"::error file={rel}::{b} (see education/COURSE-STANDARD.md)")
    errors += len(bad)
    print(("FAIL " if bad else "ok   ") + rel)

print(f"\n{len(pages)} course pages, {errors} problems. Shell version {want_v}.")
sys.exit(1 if errors else 0)
