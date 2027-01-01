#!/usr/bin/env python3
"""Learner-page rules from education/COURSE-STANDARD.md (sections 9-10).

1. No change logs on learner pages: course and lesson pages never show correction notes,
   "checked <date>" stamps, "outdated recording" labels or "follows the handbook" notes.
   Only one "Updated <Month Year>" line on a course home is allowed.
2. Every Education page that has an other-language version shows a language control in the top bar.
3. Every Education page loads the shared menu (member/account.js for guide-style pages,
   course-shell for course players).
Run from the repo root: python3 .github/scripts/check_learner_pages.py
"""
import pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
CHANGE_LOG = re.compile(
    r"更新及更正|Updates and corrections|checked \d{1,2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* 20\d\d"
    r"|[（(]20\d\d 年 \d{1,2} 月 \d{1,2} 日查核|outdated information|含過時資料|原版錄音|Original handbook recording"
    r"|This question follows the handbook|本題按手冊內容|Note on hook \d|口訣 \d 補充")
COURSE_DIRS = ("life-in-the-uk", "uk-b1-speaking")
SKIP = ("education/_editorial/", "education/downloads/")  # printable worksheets: no site chrome
DOCS = {"education/course-terms/index.html", "education/zh/course-terms/index.html"}  # legal text: language link only

def visible(html):
    html = re.sub(r"<script type=\"application/ld\+json\">.*?</script>", "", html, flags=re.S)
    return re.sub(r"/\*.*?\*/", "", html, flags=re.S)  # code comments are not on screen

errors = []
pages = 0
for p in sorted((ROOT / "education").rglob("index.html")):
    rel = p.relative_to(ROOT).as_posix()
    if rel.startswith(SKIP):
        continue
    h = p.read_text(encoding="utf-8", errors="ignore")
    if 'http-equiv="refresh"' in h[:3000]:
        continue
    pages += 1
    parts = rel.split("/")
    is_course = any(d in parts for d in COURSE_DIRS)
    if is_course:
        m = CHANGE_LOG.search(visible(h))
        if m:
            errors.append(f"{rel}: learner page shows a change/correction note ({m.group(0)!r}); keep these in our records, not on the page")
    has_alt = re.search(r'<link rel="alternate" hreflang="(en|en-GB|zh-HK)"', h) is not None
    course_player = '<header class="top jx-top" data-course=' in h
    if has_alt and not course_player:
        if not re.search(r'id="lg"[^>]*hreflang=|hreflang=[^>]*id="lg"', h):
            errors.append(f"{rel}: no language link (a#lg with hreflang) in the top bar")
    if course_player and "jx-lang" not in h:
        errors.append(f"{rel}: course header has no language control (.jx-lang)")
    if not course_player and rel not in DOCS and "/member/account.js" not in h:
        errors.append(f"{rel}: does not load /member/account.js, so it has no ☰ menu or account button")

for e in errors:
    print("::error::" + e)
print(f"Checked {pages} Education pages: {len(errors)} problem(s).")
sys.exit(1 if errors else 0)
