#!/usr/bin/env python3
"""Readable lesson pages for the UK B1 speaking course, so search engines and AI assistants can read lessons 1-2
(the course itself is a JavaScript app). Run AFTER build_course_lessons.py: it reuses that builder's page shell.

Copy: education/_editorial/course-lessons/b1.json. Lesson text: lab/b1-speak/lessons.js (the course source).
Writes: education/uk-b1-speaking/lessons/, lesson-1/, lesson-2/ and the same under education/zh/.
Lessons 3-12 are paid: only their topic and what they teach appear (Jaemi: "cannot disclose much").
Never edit the built pages: change the JSON or the course and run this again.
"""
import html, json, re, subprocess
import build_course_lessons as cl

HERE, ROOT, e = cl.HERE, cl.ROOT, cl.e
B = json.loads((HERE / "course-lessons/b1.json").read_text())
SRC = ROOT / "lab/b1-speak/lessons.js"
js = 'global.window={};require(process.argv[1]);process.stdout.write(JSON.stringify(window.LESSONS))'
LESSONS = json.loads(subprocess.run(["node", "-e", js, str(SRC)], capture_output=True, text=True, check=True).stdout)
assert len(LESSONS) == 12, "the B1 course should have 12 lessons"
for l in LESSONS:
    assert B["learn"][l["id"]]["t"] == l["t"], ("lesson title changed in the course: update b1.json", l["id"], l["t"])
assert all(not l.get("locked") for l in LESSONS[:2]) and all(l.get("locked") for l in LESSONS[2:]), "free/paid lessons changed"


def lessons_for(lang):
    """Lessons 1-2 with the second-reader corrections (b1.json "fixes") applied for this language's page."""
    raw = json.dumps(LESSONS[:2], ensure_ascii=False)
    for old, new in B.get("fixes", {}).get("both", []) + B.get("fixes", {}).get(lang, []):
        assert old in raw, ("fix not found in the course text", old)
        raw = raw.replace(old, new)
    return json.loads(raw)


def path(lang, slug):
    return ("/education/zh/uk-b1-speaking/" if lang == "zh" else "/education/uk-b1-speaking/") + slug


def rich(s):
    """Course text may use <b>…</b> only; everything else is escaped."""
    out = e(s).replace("&lt;b&gt;", "<b>").replace("&lt;/b&gt;", "</b>")
    assert "&lt;" not in out, ("unexpected markup in course text", s)
    return out


def plain_pat(s):
    return re.sub(r"\{([^}]*)\}", r"\1", s)


T = {
    "en": {"home": "Jaemi Education", "course": "UK B1 speaking course", "lessons": "All lessons", "byline": "By Jaemi N.",
           "updated": "Updated", "teach": "What this lesson teaches", "examples": "Examples", "rules": "The rule",
           "qa": "Examiner questions and sample answers", "tip": "How to answer", "pat": "Pattern", "samples": "Sample answers",
           "ask": "Ask the examiner a question", "ask_p": "In the test you also ask the examiner questions. Practise these:",
           "ask_reply": "The examiner might say", "more": "Other ways to ask",
           "own": "Talk about yourself", "own_p": "Longer questions where you use your own words. Two or three sentences are enough.",
           "model": "Example answer", "levels": "More answers, from simple to fuller",
           "start": "Practise lesson {n} out loud", "start_p": "The full lesson listens to you through your microphone, scores each answer straight away and gives you one thing to improve. Lessons 1 and 2 are free.",
           "next": "Next: lesson {n}", "prev": "Back: lesson {n}", "overview": "What all 12 lessons cover",
           "note": "Original practice material for Trinity GESE Grade 5 (B1). It is not affiliated with Trinity College London and does not guarantee a pass. Check the official test details:",
           "lesson": "Lesson {n}", "free": "Free to read", "locked": "In the full course",
           "open": "Read lesson {n}", "open_locked": "See lesson {n} in the course",
           "learn": "What you learn", "why": "The full course has spoken practice with instant scores for every lesson, plus a complete mock speaking test.",
           "bank": "Question bank", "guide": "Booking the test? Read our step-by-step guide to proving your English for settlement."},
    "zh": {"home": "Jaemi Education", "course": "英國 B1 口試課程", "lessons": "全部課堂", "byline": "作者：Jaemi N.",
           "updated": "更新日期：", "teach": "呢課教咩", "examples": "例句", "rules": "規則",
           "qa": "考官問題同答案例子", "tip": "點樣答", "pat": "句式", "samples": "答案例子",
           "ask": "問考官問題", "ask_p": "考試入面你都要問考官問題。試下練呢幾條：", "ask_reply": "考官可能會答", "more": "其他問法",
           "own": "講你自己", "own_p": "長啲嘅問題，用自己嘅說話答。講兩三句就夠。",
           "model": "答案示範", "levels": "更多答案，由簡單到完整",
           "start": "開口練第 {n} 課", "start_p": "完整課堂會用咪聽你講，每答一題即刻評分，再俾你一個改善重點。第 1、2 課免費。",
           "next": "下一課：第 {n} 課", "prev": "上一課：第 {n} 課", "overview": "12 課每課教咩",
           "note": "原創練習材料，為 Trinity GESE Grade 5（B1）而設，同 Trinity College London 冇關係，亦唔保證合格。官方考試資料：",
           "lesson": "第 {n} 課", "free": "免費全文", "locked": "完整課程內容",
           "open": "睇第 {n} 課", "open_locked": "喺課程睇第 {n} 課",
           "learn": "學咩", "why": "完整課程每課都有開口練習同即時評分，仲有一個完整模擬口試。",
           "bank": "題庫", "guide": "準備報考？睇我哋一步步教你點樣證明英文程度申請永居。"},
}
GUIDE = {"en": "/education/topics/english-tests/english-for-settlement/", "zh": "/education/zh/topics/english-tests/english-for-settlement/"}


def cta(n, lang):
    t = T[lang]
    course = B["course_zh" if lang == "zh" else "course_en"]
    return (f'<div class="lcta"><p><b>{e(t["start"].format(n=n))}</b></p><p>{e(t["start_p"])}</p>'
            f'<p><a class="btn-go" href="{course}#l{n}">{e(t["start"].format(n=n))} →</a></p></div>')


def lesson_page(n, lang):
    t, zh = T[lang], lang == "zh"
    L = lessons_for(lang)[n - 1]
    cp = B["lessons"][str(n)][lang]
    te = L["teach"]
    k = (lambda en, z: z) if zh else (lambda en, z: en)
    body = f'<h2>{e(k(te["h_en"], te["h"]))}</h2><p>{rich(k(te["b_en"], te["b"]))}</p>'
    body += f'<h3>{e(t["rules"])}</h3><ul>' + "".join(f'<li><b>{e(r["k"])}</b>: {rich(k(r["v_en"], r["v"]))}</li>' for r in te["rules"]) + "</ul>"
    body += f'<h3>{e(t["examples"])}</h3><ul>' + "".join(
        f'<li>{e(x["en"])}' + (f' <span class="lq-zh">{e(x["zh"])}</span>' if zh and x["zh"] else "") + "</li>" for x in te["ex"]) + "</ul>"
    body += cta(n, lang)
    body += f'<h2>{e(t["qa"])}</h2>'
    for i, q in enumerate(L["qa"], 1):
        body += (f'<div class="lq"><p class="lq-q"><b>{i}. {e(q["q"])}</b>' + (f'<br><span class="lq-zh">{e(q["qzh"])}</span>' if zh else "") + "</p>"
                 f'<p><b>{e(t["tip"])}{"：</b>" if zh else ":</b> "}{rich(k(q["tip_en"], q["tip"]))}</p>'
                 f'<p><b>{e(t["pat"])}{"：</b>" if zh else ":</b> "}{e(q["pat"])}</p>'
                 f'<p><b>{e(t["samples"])}{"：" if zh else ":"}</b></p><ul>' + "".join(
                     f'<li>{e(c["en"])}' + (f' <span class="lq-zh">{e(c["zh"])}</span>' if zh else "") + "</li>" for c in q["choices"]) + "</ul></div>")
    body += f'<h2>{e(t["ask"])}</h2><p>{e(t["ask_p"])}</p>'
    for a in L["ask"]:
        body += (f'<div class="lq"><p class="lq-q"><b>{e(a["ans"])}</b>' + (f'<br><span class="lq-zh">{e(a["zh"])}</span>' if zh else "") + "</p>"
                 f'<p><b>{e(t["pat"])}{"：</b>" if zh else ":</b> "}{e(a["pat"])}</p>'
                 f'<p><b>{e(t["ask_reply"])}{"：</b>" if zh else ":</b> "}“{e(a["reply"])}”' + (f' <span class="lq-zh">{e(a["replyzh"])}</span>' if zh else "") + "</p>")
        alts = [x for x in a.get("alts", []) if x["en"] != a["ans"]]
        if alts:
            body += f'<p><b>{e(t["more"])}{"：" if zh else ":"}</b></p><ul>' + "".join(
                f'<li>{e(x["en"])}' + (f' <span class="lq-zh">{e(x["zh"])}</span>' if zh else "") + "</li>" for x in alts) + "</ul>"
        body += "</div>"
    body += f'<h2>{e(t["own"])}</h2><p>{e(t["own_p"])}</p>'
    for i, o in enumerate(L["own"], 1):
        body += (f'<div class="lq"><p class="lq-q"><b>{i}. {e(o["q"])}</b>' + (f'<br><span class="lq-zh">{e(o["zh"])}</span>' if zh else "") + "</p>"
                 f'<p><b>{e(t["tip"])}{"：</b>" if zh else ":</b> "}{rich(k(o["patzh_en"], o["patzh"]))}</p>'
                 f'<p><b>{e(t["pat"])}{"：</b>" if zh else ":</b> "}{e(o["pat"])}</p>'
                 f'<p><b>{e(t["model"])}{"：</b>" if zh else ":</b> "}{e(o["model"])}' + (f' <span class="lq-zh">{e(o["modelzh"])}</span>' if zh else "") + "</p>")
        rest = [s for s in o.get("samples", []) if s["en"] != o["model"]]
        if rest:
            body += f'<details><summary>{e(t["levels"])}</summary><ul>' + "".join(
                f'<li>{e(s["en"])}' + (f' <span class="lq-zh">{e(s["zh"])}</span>' if zh else "") + "</li>" for s in rest) + "</ul></details>"
        body += "</div>"
    body += cta(n, lang)
    body += f'<p><a href="{GUIDE[lang]}">{e(t["guide"])}</a></p>'
    nav = []
    if n > 1:
        nav.append(f'<a href="{path(lang, f"lesson-{n - 1}/")}">← {e(t["prev"].format(n=n - 1))}</a>')
    nav.append(f'<a href="{path(lang, f"lesson-{n + 1}/")}">{e(t["next"].format(n=n + 1))} →</a>' if n < 2
               else f'<a href="{path(lang, "lessons/")}">{e(t["overview"])} →</a>')
    body += f'<nav class="lnav" aria-label="{e(t["lessons"])}">{"".join(nav)}</nav>'
    course = B["course_zh" if zh else "course_en"]
    crumbs = [(t["home"], "/education/zh/" if zh else "/education/"), (t["course"], course),
              (t["lessons"], path(lang, "lessons/")), (t["lesson"].format(n=n), path(lang, f"lesson-{n}/"))]
    teaches = [plain_pat(q["pat"]) for q in L["qa"][:3]]
    return cl.page(lang, f"lesson-{n}/", cp["title"], cp["description"], cp["h1"], cp["lead"], crumbs, body,
                   {"teaches": [L["g"]] + teaches, "position": n})


def overview_page(lang):
    t, zh = T[lang], lang == "zh"
    cp = B["overview"][lang]
    course = B["course_zh" if zh else "course_en"]
    body, grp = "", None
    for n, L in enumerate(LESSONS, 1):
        g = B["groups"][L["grp"]][lang]
        if g != grp:
            body += ("</ol>" if grp else "") + f'<h2>{e(g)}</h2><ol class="lov" start="{n}">'
            grp = g
        name = f'{t["lesson"].format(n=n)}{"：" if zh else ": "}{L["t"]}' + (f'（{B.get("zh_names", {}).get(L["id"], L["zh"])}）' if zh else "")
        learn = B["learn"][L["id"]]["zh" if zh else "en"]
        if n <= 2:
            body += (f'<li><p class="tagf">{e(t["free"])}</p><h3 id="lesson-{n}"><a href="{path(lang, f"lesson-{n}/")}">{e(name)}</a></h3>'
                     f'<p><b>{e(t["learn"])}{"：</b>" if zh else ":</b> "}{e(learn)}</p><p><a href="{path(lang, f"lesson-{n}/")}">{e(t["open"].format(n=n))} →</a></p></li>')
        else:
            body += (f'<li><p class="tagf">{e(t["locked"])}</p><h3 id="lesson-{n}">{e(name)}</h3>'
                     f'<p><b>{e(t["learn"])}{"：</b>" if zh else ":</b> "}{e(learn)}</p>'
                     f'<p><a href="{course}#{L["id"]}">{e(t["open_locked"].format(n=n))} →</a></p></li>')
    body += "</ol>" + f'<div class="lcta"><p>{e(t["why"])}</p><p><a class="btn-go" href="{course}">{e(t["course"])} →</a></p></div>'
    body += f'<p><a href="{GUIDE[lang]}">{e(t["guide"])}</a></p>'
    crumbs = [(t["home"], "/education/zh/" if zh else "/education/"), (t["course"], course), (t["lessons"], path(lang, "lessons/"))]
    return cl.page(lang, "lessons/", cp["title"], cp["description"], cp["h1"], cp["lead"], crumbs, body,
                   {"learningResourceType": "Course overview"})


cl.C, cl.T, cl.path = B, T, path
cl.SHELL = {"en": "education/topics/english-tests/english-for-settlement/index.html",
            "zh": "education/zh/topics/english-tests/english-for-settlement/index.html"}

if __name__ == "__main__":
    built = []
    for lang in ("en", "zh"):
        built += [lesson_page(1, lang), lesson_page(2, lang), overview_page(lang)]
    print("BUILT B1 LESSON PAGES:", len(built), ", ".join(built))
