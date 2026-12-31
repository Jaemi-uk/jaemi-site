#!/usr/bin/env python3
"""Readable lesson pages for the Life in the UK course, so search engines and AI assistants can read the lessons
(the course itself loads its lessons with JavaScript). Run AFTER the four editorial builders: it reuses the built
Knowledge Hub page shell (header, styles, footer) so the pages match the rest of Education.

Copy: education/_editorial/course-lessons/lituk.json. Lesson text and questions: the course page itself.
Writes: education/life-in-the-uk/lessons/, lesson-1/, lesson-2/ and the same under education/zh/.
Never edit the built pages: change the JSON or the course and run this again.
"""
import html, json, re
from urllib.parse import quote
from datetime import date
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
ORIGIN = "https://jaemispace.com"
C = json.loads((HERE / "course-lessons/lituk.json").read_text())
SHELL = {"en": "education/topics/settling-in-the-uk/life-in-the-uk-test/index.html",
         "zh": "education/zh/topics/settling-in-the-uk/life-in-the-uk-test/index.html"}
e = lambda s: html.escape(str(s), quote=True)


def course_lessons():
    s = (ROOT / "education/life-in-the-uk/index.html").read_text()
    i = s.index("const L=") + len("const L=")
    j = s.index("];const SITE", i) + 1
    return {l["id"]: l for l in json.loads(s[i:j])}


L = course_lessons()
assert len(L) == 10, "the course should have 10 lessons"


def apply_fixes():
    """Second-reader corrections to course text (fail loudly if the course text moved, so nothing is silently skipped)."""
    F = C.get("fixes", {})
    for n, pairs in F.get("story_zh", {}).items():
        for old, new in pairs:
            hits = [i for i, part in enumerate(L[int(n)]["s"]) if old in part[0]]
            assert len(hits) == 1, ("story fix not found once", n, old)
            L[int(n)]["s"][hits[0]][0] = L[int(n)]["s"][hits[0]][0].replace(old, new)
    for n, items in F.get("x", {}).items():
        for i, v in items.items():
            L[int(n)]["x"][int(i)] = v
    for n, items in F.get("qs", {}).items():
        for i, v in items.items():
            L[int(n)]["qs"][int(i)].update(v)
    for n, items in F.get("hooks", {}).items():
        for i, v in items.items():
            L[int(n)]["h"][int(i)] = v


apply_fixes()


def path(lang, slug):
    return ("/education/zh/life-in-the-uk/" if lang == "zh" else "/education/life-in-the-uk/") + slug


def nice_date(d, lang):
    y, m, dd = map(int, d.split("-"))
    if lang == "zh":
        return f"{y} 年 {m} 月 {dd} 日"
    return f"{dd} {date(y, m, dd).strftime('%B')} {y}"


T = {
    "en": {"home": "Jaemi Education", "course": "Life in the UK course", "lessons": "All lessons", "byline": "By Jaemi N.",
           "updated": "Updated", "story": "The lesson", "hooks": "Remember it like this", "extra": "Extra facts the test can ask",
           "words": "Key words", "qs": "Practice questions", "answer": "Show the answer", "ans": "Answer", "and": " and ",
           "start": "Start lesson {n} with audio", "start_p": "The full lesson has narrated audio and {q} practice questions with instant marking, free and with no sign-up.",
           "next": "Next: lesson {n}", "prev": "Back: lesson {n}", "overview": "What all 10 lessons cover",
           "guide": "New to the test? Read how the Life in the UK test works: cost, pass mark and booking.",
           "note": "Study material based on the official handbook, Life in the United Kingdom: A Guide for New Residents. It is not immigration advice. Check GOV.UK for current test rules.",
           "lesson": "Lesson {n}", "free": "Free to read", "locked": "Free with a Jaemi account",
           "open": "Read lesson {n}", "open_locked": "Open lesson {n} free",
           "keyp": "Key points", "sample": "Sample questions",
           "why": "The full lesson has the whole story with audio, all the key words and a practice quiz. Open it free with a Jaemi account.",
           "qn": "Question {i}", "of": "{q} questions in the full lesson"},
    "zh": {"home": "Jaemi Education", "course": "Life in the UK 課程", "lessons": "全部課堂", "byline": "作者：Jaemi N.",
           "updated": "更新日期：", "story": "課堂內容", "hooks": "記憶口訣", "extra": "考試可能問嘅補充資料",
           "words": "英文關鍵字", "qs": "練習題", "answer": "睇答案", "ans": "答案", "and": "、",
           "start": "開始第 {n} 堂（有錄音）", "start_p": "完整課堂有錄音同 {q} 條即時改卷嘅練習題，免費，唔使登記。",
           "next": "下一堂：第 {n} 堂", "prev": "上一堂：第 {n} 堂", "overview": "10 堂課每堂教咩",
           "guide": "第一次考？先睇 Life in the UK 考試點運作：費用、合格分數同點樣報名。",
           "note": "學習材料，內容根據官方手冊《Life in the United Kingdom: A Guide for New Residents》，唔係移民意見。最新考試規定請睇 GOV.UK。",
           "lesson": "第 {n} 堂", "free": "免費全文", "locked": "登記 Jaemi 帳戶免費上",
           "open": "睇第 {n} 堂", "open_locked": "免費打開第 {n} 堂",
           "keyp": "重點", "sample": "練習題例子",
           "why": "完整課堂有成個故仔同錄音、全部關鍵字同練習小測。登記 Jaemi 帳戶就可以免費上。",
           "qn": "第 {i} 題", "of": "完整課堂共 {q} 條練習題"},
}
LETTERS = "ABCD"


def pick(qs, n):
    if len(qs) <= n:
        return qs
    return [qs[round(i * (len(qs) - 1) / (n - 1))] for i in range(n)]


def question_html(q, i, lang):
    t = T[lang]
    en_q, zh_q = q["q"]
    colon = "：" if lang == "zh" else ":"
    head = f"<p class=\"lq-q\"><b>{e(t['qn'].format(i=i))}{colon}</b>{'' if lang == 'zh' else ' '}{e(en_q)}"
    if lang == "zh":
        head += f"<br><span class=\"lq-zh\">{e(zh_q)}</span>"
    head += "</p>"
    opts = "".join(
        f"<li><b>{LETTERS[k]}</b> {e(o[0])}" + (f" <span class=\"lq-zh\">{e(o[1])}</span>" if lang == "zh" else "") + "</li>"
        for k, o in enumerate(q["o"]))
    right = t["and"].join(f"{LETTERS[a]} ({q['o'][a][0]})" for a in q["a"])
    why = q["e"][1] if lang == "zh" else q["e"][0]
    if lang == "en" and len(q["a"]) == 1 and why.startswith(q["o"][q["a"][0]][0] + "."):
        right = LETTERS[q["a"][0]]  # the explanation already starts with the answer ("False. ...")
    return (f"<div class=\"lq\">{head}<ol class=\"lq-o\">{opts}</ol>"
            f"<details><summary>{e(t['answer'])}</summary><p><b>{e(t['ans'])}{colon}</b> {e(right)}{'。' if lang == 'zh' else '.'} {e(why)}</p></details></div>")


def shell_parts(lang):
    s = (ROOT / SHELL[lang]).read_text()
    head = s[:s.index("<style")]
    styles = s[s.index("<style"):s.index("</head>")]
    styles = re.sub(r'<script type="application/ld\+json">.*?</script>', "", styles, flags=re.S)
    body_top = s[s.index("<body"):s.index("<main")]
    foot = s[s.index("</main>") + len("</main>"):]
    return head, styles, body_top, foot


EXTRA_CSS = """<style>
/* Readable course lesson pages */
.lp p{line-height:1.75}.lp h2{margin-top:34px}.lp .hooks li{margin:6px 0;font-weight:600}
.lq{border:1px solid #cbd8df;border-radius:14px;padding:14px 16px;margin:14px 0}.lq-q{margin:0 0 8px}.lq-zh{display:block;font-size:.92em;opacity:.8}
.lq-o{list-style:none;padding:0;margin:0 0 8px}.lq-o li{margin:4px 0}.lq-o li b{display:inline-block;min-width:1.6em}
.lq details summary{cursor:pointer;font-weight:600;min-height:44px;display:flex;align-items:center}.lq details p{margin:6px 0 0}
.lcta{border:2px solid #5BE49B;border-radius:16px;padding:16px 18px;margin:26px 0}.lcta .btn-go{display:inline-flex;align-items:center;min-height:44px;padding:8px 18px;border-radius:999px;background:#0B8F79;color:#fff;font-weight:700;text-decoration:none}
.kwl{display:flex;flex-wrap:wrap;gap:8px;padding:0;list-style:none}.kwl li{border:1px solid #cbd8df;border-radius:999px;padding:3px 12px;font-size:.95em}
.lnav{display:flex;flex-wrap:wrap;gap:10px;justify-content:space-between;margin:26px 0}.lnav a{display:inline-flex;align-items:center;min-height:44px}
.lov{list-style:none;padding:0}.lov>li{border:1px solid #cbd8df;border-radius:16px;padding:16px 18px;margin:16px 0}.lov h2{margin:0 0 4px;font-size:1.25em}.lov .tagf{font-size:.85em;font-weight:700;color:#0B8F79}
.lnote{font-size:.92em;opacity:.85;margin-top:28px}
</style>"""


def page(lang, slug, title, desc, h1, lead, crumbs, main_html, graph_extra):
    head, styles, body_top, foot = shell_parts(lang)
    other = "en" if lang == "zh" else "zh"
    url, alt = ORIGIN + path(lang, slug), ORIGIN + path(other, slug)
    en_url, zh_url = (url, alt) if lang == "en" else (alt, url)
    full = f"{title} | Jaemi Education"
    assert 15 <= len(full) <= 70, (full, len(full))
    assert 50 <= len(desc) <= 170, (desc, len(desc))
    mod, pub = C["modified"], C["published"]
    crumb_ld = {"@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": k + 1, "name": n, "item": ORIGIN + h} for k, (n, h) in enumerate(crumbs)]}
    page_ld = {"@type": "LearningResource", "@id": url + "#page", "name": h1, "headline": h1, "description": desc, "url": url,
               "inLanguage": "zh-HK" if lang == "zh" else "en-GB", "datePublished": pub, "dateModified": mod,
               "author": {"@type": "Person", "name": "Jaemi N."},
               "publisher": {"@type": "Organization", "name": "Jaemi Space", "url": ORIGIN + "/"},
               "isPartOf": {"@type": "Course", "name": C.get("course_name", {}).get(lang, "Life in the UK test course"), "url": ORIGIN + (C["course_zh"] if lang == "zh" else C["course_en"])},
               "educationalLevel": C.get("level", "Beginner"), "learningResourceType": "Lesson", "isAccessibleForFree": True}
    page_ld.update(graph_extra)
    ld = json.dumps({"@context": "https://schema.org", "@graph": [page_ld, crumb_ld]}, ensure_ascii=False).replace("</", "<\\/")
    head = re.sub(r"<title>.*?</title>", f"<title>{e(full)}</title>", head, flags=re.S)
    head = re.sub(r'<meta name="description" content="[^"]*">', f'<meta name="description" content="{e(desc)}">', head)
    head = re.sub(r'<link rel="canonical" href="[^"]*">', f'<link rel="canonical" href="{url}">', head)
    head = re.sub(r'<link rel="alternate" hreflang="en" href="[^"]*">', f'<link rel="alternate" hreflang="en" href="{en_url}">', head)
    head = re.sub(r'<link rel="alternate" hreflang="zh-HK" href="[^"]*">', f'<link rel="alternate" hreflang="zh-HK" href="{zh_url}">', head)
    head = re.sub(r'<link rel="alternate" hreflang="x-default" href="[^"]*">', f'<link rel="alternate" hreflang="x-default" href="{en_url}">', head)
    head = re.sub(r'<meta property="og:title" content="[^"]*">', f'<meta property="og:title" content="{e(title)}">', head)
    head = re.sub(r'<meta property="og:description" content="[^"]*">', f'<meta property="og:description" content="{e(desc)}">', head)
    head = re.sub(r'<meta property="og:url" content="[^"]*">', f'<meta property="og:url" content="{url}">', head)
    head = re.sub(r'<meta property="og:image" content="[^"]*">', f'<meta property="og:image" content="{ORIGIN}/education/og.png">', head)
    head = re.sub(r'<meta property="og:image:alt" content="[^"]*">', f'<meta property="og:image:alt" content="{e(title)}">', head)
    head = re.sub(r'<meta property="article:published_time" content="[^"]*"><meta property="article:modified_time" content="[^"]*">',
                  f'<meta property="article:published_time" content="{pub}"><meta property="article:modified_time" content="{mod}">', head)
    head = re.sub(r'<script type="application/ld\+json">.*?</script>', "", head, flags=re.S)
    head += f'<script type="application/ld+json">{ld}</script>\n'
    shell_path = "/" + SHELL[lang].removesuffix("index.html")
    shell_other = "/" + SHELL[other].removesuffix("index.html")
    body_top = body_top.replace(f'href="{shell_other}"', f'href="{path(other, slug)}"')
    body_top = body_top.replace(quote(ORIGIN + shell_path, safe=""), quote(ORIGIN + path(lang, slug), safe=""))
    foot = foot.replace(quote(ORIGIN + shell_path, safe=""), quote(ORIGIN + path(lang, slug), safe=""))
    assert quote(shell_path, safe="") not in foot, "shell address left in the footer"
    assert shell_path not in body_top and quote(shell_path, safe="") not in body_top, "shell address left in the header"
    crumb_html = " <span aria-hidden=\"true\">›</span> ".join(
        [f'<a href="{h}">{e(n)}</a>' for n, h in crumbs[:-1]] + [f'<span aria-current="page">{e(crumbs[-1][0])}</span>'])
    t = T[lang]
    upd = f'<span class="ok" data-last-updated="{mod}">{e(t["updated"])}{" " if lang == "en" else ""}{e(nice_date(mod, lang))}</span>'
    main = (f'<main class="wrap kh lp">\n<nav class="crumb" aria-label="Breadcrumb">{crumb_html}</nav>\n'
            f'<header class="uh"><div class="ut"><h1>{e(h1)}</h1><p class="ul">{e(lead)}</p>'
            f'<div class="um"><span class="article-byline">{e(t["byline"])}</span>{upd}</div></div></header>\n'
            f'<div class="abody">{main_html}<p class="lnote">{e(t["note"])} ' + " · ".join(f'<a href="{u}">{e(lbl)}</a>' for lbl, u in C["gov_links"][lang]) + '</p></div>\n</main>')
    out = head + styles + EXTRA_CSS + "\n</head>\n" + body_top + main + foot
    dest = ROOT / path(lang, slug).lstrip("/") / "index.html"
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(out)
    return path(lang, slug)


def lesson_page(n, lang):
    l, cp, t = L[n], C["lessons"][str(n)][lang], T[lang]
    k = 1 if lang == "en" else 0
    story = (cp["story"] + [l["s"][4][1]]) if lang == "en" else [p[0] for p in l["s"]]
    assert len(story) == len(l["s"]) == 5
    course = C["course_zh"] if lang == "zh" else C["course_en"]
    body = f"<h2 id=\"lesson\">{e(t['story'])}</h2>" + "".join(f"<p>{e(p)}</p>" for p in story)
    body += f"<h2 id=\"hooks\">{e(t['hooks'])}</h2><ul class=\"hooks\">" + "".join(f"<li>{e(h[k])}</li>" for h in l["h"]) + "</ul>"
    if l.get("x"):
        body += f"<h2 id=\"extra\">{e(t['extra'])}</h2>" + "".join(f"<p>{e(x[k])}</p>" for x in l["x"])
    body += f"<h2 id=\"words\">{e(t['words'])}</h2><ul class=\"kwl\">" + "".join(f"<li>{e(w)}</li>" for w in l["k"]) + "</ul>"
    cta = (f'<div class="lcta"><p>{e(t["start_p"].format(q=len(l["qs"])))}</p>'
           f'<p><a class="btn-go" href="{course}#lesson-{n}">{e(t["start"].format(n=n))}</a></p></div>')
    body += cta
    shown = pick(l["qs"], C["questions_shown"])
    body += f"<h2 id=\"practice\">{e(t['qs'])}</h2>" + "".join(question_html(q, i + 1, lang) for i, q in enumerate(shown))
    body += f"<p>{e(t['of'].format(q=len(l['qs'])))}.</p>" if lang == "en" else f"<p>{e(t['of'].format(q=len(l['qs'])))}。</p>"
    body += cta
    nav = []
    if n > 1:
        nav.append(f'<a href="{path(lang, f"lesson-{n - 1}/")}">← {e(t["prev"].format(n=n - 1))}</a>')
    nav.append(f'<a href="{path(lang, f"lesson-{n + 1}/")}">{e(t["next"].format(n=n + 1))} →</a>' if n + 1 <= 2
               else f'<a href="{path(lang, "lessons/")}">{e(t["overview"])} →</a>')
    body += f'<nav class="lnav" aria-label="{e(t["lessons"])}">{"".join(nav)}</nav>'
    guide = C["guide_zh"] if lang == "zh" else C["guide_en"]
    body += f'<p><a href="{guide}">{e(t["guide"])}</a></p>'
    crumbs = [(t["home"], "/education/zh/" if lang == "zh" else "/education/"), (t["course"], course),
              (t["lessons"], path(lang, "lessons/")), (t["lesson"].format(n=n), path(lang, f"lesson-{n}/"))]
    return page(lang, f"lesson-{n}/", cp["title"], cp["description"], cp["h1"], cp["lead"], crumbs, body,
                {"teaches": [h[k] for h in l["h"]], "position": n})


def overview_page(lang):
    cp, t = C["overview"][lang], T[lang]
    k = 1 if lang == "en" else 0
    course = C["course_zh"] if lang == "zh" else C["course_en"]
    items = ""
    for n in range(1, 11):
        l = L[n]
        name = f"{t['lesson'].format(n=n)}: {l['t'][k]}" if lang == "en" else f"{t['lesson'].format(n=n)}：{l['t'][k]}"
        hook_ix = C["overview_hooks"].get(str(n), [0, 1, 2])
        if n <= 2:
            items += (f'<li><p class="tagf">{e(t["free"])}</p><h2 id="lesson-{n}"><a href="{path(lang, f"lesson-{n}/")}">{e(name)}</a></h2>'
                      f'<p>{e(C["lessons"][str(n)][lang]["lead"])}</p><ul>' + "".join(f"<li>{e(l['h'][i][k])}</li>" for i in hook_ix) +
                      f'</ul><p><a href="{path(lang, f"lesson-{n}/")}">{e(t["open"].format(n=n))} →</a></p></li>')
        else:
            qs = "".join(question_html(q, i + 1, lang) for i, q in enumerate(l["qs"][:2]))
            items += (f'<li><p class="tagf">{e(t["locked"])}</p><h2 id="lesson-{n}">{e(name)}</h2>'
                      f'<h3>{e(t["keyp"])}</h3><ul>' + "".join(f"<li>{e(l['h'][i][k])}</li>" for i in hook_ix) + "</ul>"
                      f'<h3>{e(t["sample"])}</h3>{qs}<p>{e(t["why"])}</p>'
                      f'<p><a class="btn-go" href="{course}#lesson-{n}">{e(t["open_locked"].format(n=n))}</a></p></li>')
    guide = C["guide_zh"] if lang == "zh" else C["guide_en"]
    body = f'<ol class="lov">{items}</ol><p><a href="{guide}">{e(t["guide"])}</a></p>'
    crumbs = [(t["home"], "/education/zh/" if lang == "zh" else "/education/"), (t["course"], course), (t["lessons"], path(lang, "lessons/"))]
    return page(lang, "lessons/", cp["title"], cp["description"], cp["h1"], cp["lead"], crumbs, body,
                {"learningResourceType": "Course overview"})


if __name__ == "__main__":
    built = []
    for lang in ("en", "zh"):
        built += [lesson_page(1, lang), lesson_page(2, lang), overview_page(lang)]
    print("BUILT COURSE LESSON PAGES:", len(built), ", ".join(built))
