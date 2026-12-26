#!/usr/bin/env python3
"""Unlisted draft of a new homepage and Education home: /lab/home-next/. noindex, linked from no public page.
Built from the public pages with the courses in "launch_now" (_home/launches.json) added: that list is the only switch.
["b1"] = B1 beside Life in the UK; ["b1", "driving"] = three equal cards. Nothing else needs editing to add a course back.
Run from the repo root:  python3 _home/next/build.py     Never touches a public page or /lab/launch/."""
import html, json, os, re, sys
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
sys.path.insert(1, os.path.dirname(HERE))
import cast, scenes, build_home as B, build_launch_preview as P, courses, launches

OUT = os.path.join(ROOT, "lab/home-next"); BASE = "/lab/home-next/"
rd = lambda p: open(os.path.join(ROOT, p), encoding="utf-8").read()
e = html.escape
L = json.loads(rd("_home/launches.json")); R = L["robots"]; C = L["courses"]; IDS = L["launch_now"]
TWO = " two" if len(IDS) == 1 else ""
BODIES = [C[i]["body"] for i in IDS]
B.LAUNCHED = IDS; B.D = launches.home_data(json.loads(rd("_home/home.json")), IDS)
B1PIC = scenes.B1W + scenes.B1.replace("<svg ", '<svg class="narrow" ', 1) if TWO else scenes.B1
WAVE, SIT, HEAD = cast.jamcat()
CAT_DEFS = (f'<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs>{cast.GRADS}<g id="cat-wave">{WAVE}</g><g id="cat-sit">{SIT}</g>'
            f'<symbol id="cat-head" viewBox="84 24 252 206">{HEAD}</symbol></defs></svg>')
FACE = '<svg class="face" aria-hidden="true" focusable="false"><use href="#cat-head"/></svg>'


def need(s, old, new, n=1):
    if old not in s: raise SystemExit("not found: " + old[:80])
    return s.replace(old, new, n)


def lab(s):
    """Every link to a page in this draft stays in this draft."""
    s = s.replace("/lab/launch/", BASE).replace('href="/#', f'href="{BASE}#').replace('href="https://jaemispace.com/"', f'href="{BASE}"')
    return re.sub(r'<div role="region" aria-label="Review bar".*?</script>', "", s, count=1, flags=re.S)


# ---------------------------------------------------------------- homepage
def section(src, tag):
    i = src.index(tag); return src[i:src.index("</section>", i) + 10]


ICON = {"robot": '<rect x="4" y="8" width="16" height="11" rx="4"/><path d="M12 8V4M9 13h.01M15 13h.01M2 12v3M22 12v3"/>', "cap": '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c3 2.500 9 2.500 12 0v-5M22 9v6"/>',
        "bag": '<path d="M5 8h14l1 12H4z"/><path d="M9 8V7a3 3 0 0 1 6 0v1"/>', "tv": '<rect x="3" y="5" width="18" height="13" rx="3"/><path d="M10.500 9v5l4-2.500zM8 21h8"/>',
        "spark": '<path d="M12 3l2.200 6.800L21 12l-6.800 2.200L12 21l-2.200-6.800L3 12l6.800-2.200z"/>', "steps": '<path d="M4 19h5v-5h5V9h6V4"/>', "tick": '<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/><path d="M9 12l2 2 4-4"/>', "smile": '<circle cx="12" cy="12" r="9"/><path d="M8 14q4 4 8 0M9 9.500h.01M15 9.500h.01"/>'}
ico = lambda k: f'<svg class="i" viewBox="0 0 24 24" aria-hidden="true" focusable="false">{ICON[k]}</svg>'


# every brand of one kind of robot: the A to Z page has no anchors, so the link names the heading to scroll to
CATEGORY = "/robots/all/#:~:text="


def home():
    src = lab(P.preview(B.home(), "/lab/launch/"))
    head, tail = src[:src.index('<main id="main">') + 16], src[src.index("</main>"):]
    tv, faq = section(src, '<section class="sec tvband" id="tv"'), section(src, '<section class="sec" id="faq"')
    stars = re.search(r'<svg class="starfield".*?</svg>', src, re.S).group(0)
    deals = "/robots/guides/robot-deals/"
    head = re.sub(r'href="[^"]*#card-shop"', f'href="{deals}"', head)
    head = re.sub(r'(<button class="jc-btn".*?>)<svg.*?</svg>', lambda m: m.group(1) + FACE, head, flags=re.S)
    tail = re.sub(r'(<div class="jc-head">)<svg.*?</svg>', lambda m: m.group(1) + FACE, tail, flags=re.S)
    head = need(head, f'href="{deals}">Shop</a>', f'href="{deals}">Robot deals</a>', 9)
    head = head.replace("</head>", f'<link rel="stylesheet" href="{BASE}next.css?v={{V}}">\n<script src="{BASE}country.js?v={{V}}"></script>\n</head>')
    dest = lambda cls, href, i, t, s: f'<a class="dest {cls}" href="{href}">{ico(i)}<span><b>{t}</b><span>{s}</span></span></a>'
    need_tile = lambda cls, href, img, alt, t, s, by="": f'<a class="tile {cls}" href="{href}"{by}><span class="tile-h"><b>{t}</b><span>{s}</span></span><img src="{BASE}img/{img}.webp" alt="{alt}" width="560" height="560" loading="lazy"></a>'
    learn = lambda cls, href, pic, tag, name, line: f'<a class="learn {cls}" href="{href}">{pic}<span class="learn-b"><span class="tag">{tag}</span><b>{name}</b><span>{line}</span><span class="go">Try free <i aria-hidden="true">→</i></span></span></a>'
    value = lambda i, t, s: f"<li>{ico(i)}<div><h3>{t}</h3><p>{s}</p></div></li>"
    cards = {"b1": learn("l-b1", C["b1"]["url"]["en"], B1PIC, "New", C["b1"]["en"]["name"], "Practise speaking with instant feedback."),
             "driving": learn("l-car", C["driving"]["url"]["en"], scenes.CAR, "New", C["driving"]["en"]["name"], "Practise road rules and hazard spotting.")}
    r = R["items"][R["other"]["robot"]]
    names = sorted(((k, v) for k, v in R["names"].items() if k not in ("UK", "US")), key=lambda x: x[1])
    opts = "".join(f'<option value="{k}">{v}</option>' for k, v in [("UK", "United Kingdom"), ("US", "United States")] + names) + '<option value="XX" selected>Somewhere else</option>'
    pick = json.dumps({k: R[k] for k in ("names", "items", "picks", "other")}, ensure_ascii=False, separators=(",", ":"))
    main = f'''
{CAT_DEFS}
<section class="n-hero" aria-labelledby="h1"><div class="aurora" aria-hidden="true"></div>{stars}
  <div class="n-hero-t"><p class="n-kick">재미 (jaemi) means fun</p>
    <h1 id="h1"><span class="grad">Making the future fun.</span></h1>
    <p class="n-sub">Jaemi Space brings robots, learning, good deals and videos together.</p>
    <p class="n-btns"><a class="btn btn-primary n-btn" href="#spaces">Explore Jaemi Space</a><a class="n-link" href="#tv">Watch Jaemi TV</a></p></div>
  <div class="stage"><svg class="n-planet" viewBox="0 0 1440 420" preserveAspectRatio="none" aria-hidden="true" focusable="false"><defs><linearGradient id="pl"><stop offset="0" stop-color="#1590D6"/><stop offset=".5" stop-color="#7B5CFF"/><stop offset="1" stop-color="#E04AD2"/></linearGradient></defs><g class="p-w"><path d="M0 391Q720 261 1440 391V420H0z" fill="url(#pl)"/><path d="M0 391Q720 261 1440 391" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="2.500"/></g><g class="p-t"><path d="M0 328Q720 263 1440 328V420H0z" fill="url(#pl)"/><path d="M0 328Q720 263 1440 328" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="2.500"/></g></svg>
  <picture><source media="(max-width:700px)" srcset="{BASE}img/lineup-tall.svg?v={{V}}" width="720" height="540"><img src="{BASE}img/lineup-wide.svg?v={{V}}" width="1440" height="420" alt="Jamcat the robot cat waving with robot friends: one reads a book, one plays the saxophone and one carries a shopping bag" fetchpriority="high"></picture></div>
  <nav class="dests" id="spaces" aria-label="Explore Jaemi Space"><div class="wrap">
    {dest("d-rob", "/robots/", "robot", "Robot Guide", "Compare robots")}
    {dest("d-edu", BASE + "education/", "cap", "Education", "Courses and free guides")}
    {dest("d-shop", deals, "bag", "Robot deals", "This week’s offers")}
    {dest("d-tv", "#tv", "tv", "Jaemi TV", "AI news and jazz")}
  </div></nav>
</section>

<section class="n-sec" id="learn" aria-labelledby="l-h"><div class="wrap">
  <div class="n-head"><h2 id="l-h">Learn something new.</h2><p class="n-note">Independent UK test preparation</p></div>
  <div class="learns{TWO}">
    {cards[IDS[0]]}
    {learn("l-uk", "/education/life-in-the-uk/", scenes.UK, "Free course", "Life in the UK test", "Learn the facts through ten short stories.")}
    {"".join(cards[i] for i in IDS[1:])}
  </div></div></section>

<section class="n-sec" id="robots" aria-labelledby="r-h"><div class="wrap">
  <div class="n-head"><h2 id="r-h">Find your robot.</h2><p class="where"><label for="country">Show shops in</label><span class="sel"><select id="country" autocomplete="off">{opts}</select></span></p></div>
  <div class="bento">
    <article class="pick" id="pick" data-robots="{e(pick)}" aria-live="polite"><div class="pick-b"><span class="pick-k">Robot pick</span><h3>{e(r["title"])}</h3><p class="pick-t">{e(r["text"])}</p><p class="pick-p" hidden></p><p><a class="pick-a" href="{r["url"]}">See the robot</a></p></div><img src="{r["img"]}" alt="{e(r["img_alt"])}" width="600" height="600"></article>
    {need_tile("t-vac", CATEGORY + "Floor%20%26%20window%20cleaning", "vacuum", "White robot vacuum with its base station", "Clean my floors", "Robot vacuums", ' data-uk="/robots/guides/best-robot-vacuum-uk/" data-us="/robots/guides/best-robot-vacuum-us/"')}
    {need_tile("t-pet", "/robots/guides/best-robot-pets/", "pet", "Eilik, a small desk robot", "Keep me company", "Robot pets")}
    {need_tile("t-code", "/robots/guides/best-coding-robots-kids/", "coding", "Dash, a blue robot for learning to code", "Teach me to code", "Coding robots")}
    {need_tile("t-mow", CATEGORY + "Lawn%2C%20garden%20%26%20pool", "mower", "Robot lawn mower", "Mow my lawn", "Robot mowers", ' data-uk="/robots/guides/best-robot-lawn-mower-uk/"')}
  </div></div></section>
'''
    tv = need(tv, '<h2 id="tv-h">Jaemi TV</h2><p>Newest films first.</p>', '<h2 id="tv-h">Press play.</h2>')
    tv = re.sub(r'<div class="tv-antennas".*?</div>|<div class="tv-stand"[^>]*></div>|<a class="btn btn-sm btn-ghost"[^>]*data-tune.*?</a>', "", tv, flags=re.S)
    tv = re.sub(r'<ul class="chans">.*?</ul>', '<p class="subs">Subscribe on YouTube: <a href="https://www.youtube.com/@MinoAINews?sub_confirmation=1" target="_blank" rel="noopener">Mino AI News</a> <a href="https://www.youtube.com/@JamiesJazzRooms?sub_confirmation=1" target="_blank" rel="noopener">Jamie’s Jazz Rooms</a></p>', tv, flags=re.S)
    main += tv + f'''
<section class="n-sec" id="mission" aria-labelledby="m-h"><div class="wrap n-who">
  <div class="n-me"><svg class="n-me-cat" viewBox="70 20 290 330" aria-hidden="true" focusable="false"><use href="#cat-wave"/></svg>
    <h2 id="m-h">If you’re curious, you’re in.</h2>
    <p>I’m Jaemi. I love new technology and use AI tools every day. I started Jaemi Space so everyone can enjoy it, not just the experts.</p>
    <p><a class="n-btn dark" href="/robots/author/jaemi-n/">Meet Jaemi N.</a></p></div>
  <ul class="n-vals">
    {value("spark", "Start anywhere", "No expert knowledge needed. We explain things in plain words.")}
    {value("steps", "Learn by doing", "Short steps, with practice you can use the same day.")}
    {value("tick", "Honest advice", "We name the shop, date the price and say when a link earns us money.")}
    {value("smile", "Fun for everyone", "Learning about the future should feel like play, not homework.")}
  </ul></div></section>
''' + faq
    page = head + main + tail
    page = need(page, "All other trademarks belong to their owners.", "All other trademarks belong to their owners. Our courses are independent study material, not affiliated with " + launches.joined(BODIES + ["the UK Government"], "or") + ".")
    return page


# ---------------------------------------------------------------- Education home, English and Chinese
t = lambda zh, en: f'<span data-l="zh">{zh}</span><span data-l="en">{en}</span>'
TOPICS = [("ai-and-tech", "🤖", "AI 同科技", "AI and tech"), ("career-change", "🧭", "轉行同職涯", "Careers"), ("english-tests", "🗣️", "英文考試", "English tests"), ("school-and-family", "🎒", "升學同家庭", "School and family"),
          ("work-cards", "👷", "工作證同牌照", "Work cards"), ("driving", "🚗", "英國駕駛", "Driving in the UK"), ("settling-in-the-uk", "🏡", "英國安居同身份", "Settling in the UK")]
READ = [("ai-and-tech/ai-for-everyday-life", "#D9F3FF", "日常 AI", "Everyday AI", "用 AI 處理日常：10 個即用提示", "AI for everyday tasks: 10 prompts to try"),
        ("career-change/test-career-change-six-job-adverts", "#FFE9C7", "轉行", "Career change", "用六份真實招聘廣告，驗證轉行方向", "Test a career change against six real job adverts"),
        ("english-tests/free-english-learning-plan", "#E7DEFF", "語言", "Languages", "免費練英文：由一件你真係想做到嘅事開始", "Build a free English practice plan around something you need to do"),
        ("ai-and-tech/spot-scams", "#FFDCE6", "網上安全", "Online safety", "點樣認出詐騙短訊、電郵同電話", "Spot scam texts, emails and calls"),
        ("school-and-family/university-college-apprenticeship-choose-route", "#D8F7E6", "升學", "Next step", "大學、College 定學徒？按國家揀升學路線", "University, college or apprenticeship? Choose a route"),
        ("driving/driving-abroad-idp-checklist", "#FFF3B8", "旅行", "Travel", "英國車牌去外國揸車：要唔要國際車牌？", "Driving abroad on a UK licence: do you need a permit?")]


def education(lang):
    zh = lang == "zh"; hub = "/education/zh/topics/" if zh else "/education/topics/"
    path = "education/" + ("zh/" if zh else "")
    s = lab(P.preview(launches.education_page(courses.saved_page(lang), lang, IDS), "/lab/launch/" + path))
    # search and share description names the courses on the page
    names = [C[i][lang]["name"] for i in IDS] + (["Life in the UK 考試"] if zh else ["the Life in the UK test"])
    old, new = (("Jaemi Education 實用知識庫與網上課程：學 AI、提升工作技能、了解升學同生活資訊。指南註明適用地區，每個課程都可以免費開始。", f"網上課程：{'、'.join(names)}。每個課程都可以免費開始。仲有 AI、工作、升學同生活嘅免費指南。") if zh else
                ("Practical guides and online courses for AI, work skills, education and everyday life. Check each guide’s country and route, or start a course free.", f"Online courses for the {launches.joined(names, 'and')}. Start free, or read practical guides to AI, work, education and everyday life."))
    s = need(s, old, new, 9)
    s = s.replace("</head>", f'<link rel="stylesheet" href="{BASE}education.css?v={{V}}">\n</head>', 1)
    s = need(s, '<header class="top"', CAT_DEFS + '\n<header class="top"')
    # way back to Jaemi Space at the top of the page, on every width
    s = re.sub(r'(<div class="betabar"><div class="wrap">)<span>.*?</span></span>(?=<a class="rep")', lambda m: m.group(1) + f'<a class="back" href="{BASE}">← {t("返去 Jaemi Space", "Back to Jaemi Space")}</a><span class="b-say"><b>Beta</b> · {t("內容同功能仲會不斷改善。", "We are still improving this site.")}</span>', s, count=1, flags=re.S)
    if 'class="back"' not in s: raise SystemExit("beta bar changed")
    i, j = s.index('const S=$$(".slide")'), s.index("show(0);restart();") + 18; s = s[:i] + s[j:]   # there are no slides any more
    # welcome
    i, j = s.index('<section class="hero one">'), s.index("</section>", s.index('<section class="hero one">')) + 10
    s = s[:i] + f'''<section class="e-hero" aria-labelledby="e-h"><div class="wrap"><div>
  <h1 id="e-h">{t("學識新技能，<br>搵到你嘅下一步。", "Learn new skills.<br>Find your next step.")}</h1>
  <p>{t("網上課程同實用指南，陪你一步一步學，學完即刻用得着。", "Online courses and practical guides that take you one clear step at a time.")}</p>
  <p class="e-btns"><a class="cta" href="#course">{t("睇課程", "Explore courses")}</a><a class="e-link" href="#guides">{t("睇免費指南", "Read free guides")}</a></p>
 </div><img src="{BASE}img/education.svg?v={{V}}" width="640" height="430" alt="{"機械貓 Jamcat 同機械人同學一齊溫書" if zh else "Jamcat the robot cat with a robot classmate reading a book"}" fetchpriority="high"></div></section>''' + s[j:]
    # course cards, same pictures as the homepage
    i, j = s.index('<h2 id="course">'), s.index('<details class="vote"')
    def course(cls, href, pic, tag, new, name, line, chips):
        return (f'<a class="ec {cls}" href="{href}">{pic}<span class="ec-b"><span class="ec-t{" new" if new else ""}">{tag}</span><b>{name}</b><span class="ec-l">{line}</span>'
                f'<span class="ec-c">{"".join(f"<span>{c}</span>" for c in chips)}</span><span class="ec-go">{t("免費試", "Try free")}</span></span></a>')
    u = lambda k: C[k]["url"][lang]
    cards = {"b1": course("l-b1", u("b1"), B1PIC, t("新課程", "New"), 1, t(C["b1"]["zh"]["name"], C["b1"]["en"]["name"]), t("練習開口答，即時有評語。", "Practise speaking with instant feedback."), [t("12 課", "12 short lessons"), t("即時評語", "Exam-style questions")] + ([t("AI 考官模擬試", "AI mock tests")] if TWO else [])),
             "driving": course("l-car", u("driving"), scenes.CAR, t("新課程", "New"), 1, t(C["driving"]["zh"]["name"], C["driving"]["en"]["name"]), t("跟 Jamcat 學，避開常見駕駛錯誤。", "Practise road rules and hazard spotting."), [t("漫畫故事", "Picture stories"), t("危險感知練習", "Hazard practice")])}
    s = s[:i] + f'''<h2 id="course">{t("課程", "Courses")}</h2>
<p class="lead">{t("現有課程：英國考試備試。獨立編寫，唔係官方課程。", "Current courses: independent UK test preparation.")}</p>
<div class="ecs{TWO}">
{cards[IDS[0]]}
{course("l-uk", "/education/zh/life-in-the-uk/" if zh else "/education/life-in-the-uk/", scenes.UK, t("免費課程", "Free course"), 0, t("Life in the UK 考試", "Life in the UK test"), t("用十個短故事，學識考試內容。", "Learn the facts through ten short stories."), [t("每日一堂", "One lesson a day"), t("小測", "Quizzes")])}
{"".join(cards[i] for i in IDS[1:])}
</div>
''' + s[j:]
    # knowledge hub: every subject, six different everyday guides, and the school finder
    i, j = s.index('<h2 id="guides">'), s.index('<section class="mission"')
    s = s[:i] + f'''<h2 id="guides">{t("知識庫", "Knowledge hub")}</h2>
<p class="lead">{t("全部免費，唔使登記。睇之前，留意每篇適用邊個國家。", "Free to read, no sign-up. Check which country each guide covers.")}</p>
<nav class="subs" aria-label="{"知識庫科目" if zh else "Knowledge hub subjects"}">{"".join(f'<a href="{hub}{k}/"><span aria-hidden="true">{em}</span> {t(a, b)}</a>' for k, em, a, b in TOPICS)}</nav>
<div class="reads">{"".join(f'<a href="{hub}{k}/" style="--c:{c}"><small>{t(a, b)}</small><b>{t(x, y)}</b></a>' for k, c, a, b, x, y in READ)}</div>
<a class="finder" href="{hub}school-and-family/grammar-school-finder/"><span class="f-t"><small>{t("家長工具", "Tool for parents")}</small><b>{t("英國文法學校助手", "UK Grammar School Helper")}</b><span>{t("搵學校、比較，再計劃好報名同考試日期。", "Find grammar schools, compare them and plan for the deadlines.")}</span></span><span class="f-go">{t("開始搵學校", "Find a school")}</span></a>
<p><a class="gall" href="{hub}">{t("睇晒知識庫 →", "See the whole knowledge hub →")}</a></p>

''' + s[j:]
    # one language all the way: the B1 course has one address for both, so it opens in the language of this page
    s = need(s, "</body>", '<script>document.addEventListener("click",function(e){if(e.target.closest&&e.target.closest(\'a[href="' + u("b1") + '"]\'))try{localStorage.setItem("jb1_lang",\'"' + lang + '"\')}catch(x){}})</script>\n</body>')
    k = s.index('<section class="mission"'); s = s[:k] + re.sub(r'<svg[^>]*>(?:(?!</svg>).)*#jamcat(?:(?!</svg>).)*</svg>', FACE, s[k:], count=1, flags=re.S)
    # no second set of channel cards at the bottom
    i = s.index(f'<h2>{t("Jaemi Space 仲有…", "More from Jaemi Space")}</h2>'); j = s.index("</main>", i)
    s = s[:i] + "</div>\n" + s[j:]
    s = re.sub(r'\s*<a class="yt".*?</a>', "", s, count=1, flags=re.S)
    s = re.sub(r'\s*<li><a href="https://www\.(?:tiktok|instagram)\.com[^\n]*', "", s)
    s = need(s, "同英國政府冇關係。見到錯？", "同 " + "、".join(BODIES) + " 同英國政府冇關係。見到錯？")
    s = need(s, "not affiliated with the UK Government. Spotted", "not affiliated with " + launches.joined(BODIES + ["the UK Government"], "or") + ". Spotted")
    s = need(s, "</footer>", '</footer>\n<button class="up" type="button" aria-label="' + ("返去頂部" if zh else "Back to top") + '" onclick="scrollTo({top:0,behavior:matchMedia(\'(prefers-reduced-motion:reduce)\').matches?\'auto\':\'smooth\'})" hidden>↑</button><script>(function(){var b=document.querySelector(".up");addEventListener("scroll",function(){b.hidden=scrollY<700},{passive:true})})()</script>')
    return s


def main():
    import hashlib
    os.makedirs(os.path.join(OUT, "img"), exist_ok=True)
    wr = lambda p, s: (os.makedirs(os.path.dirname(os.path.join(OUT, p)), exist_ok=True), open(os.path.join(OUT, p), "w", encoding="utf-8").write(s))
    v = hashlib.md5()
    for n, k in (("lineup-wide", "wide"), ("lineup-tall", "tall"), ("education", "edu")):
        x = cast.lineup(k); wr(f"img/{n}.svg", x); v.update(x.encode())
    for n in ("next.css", "education.css", "country.js"):
        x = open(os.path.join(HERE, n), encoding="utf-8").read(); wr(n, x); v.update(x.encode())
    v = v.hexdigest()[:8]
    for p, s in (("index.html", home()), ("education/index.html", education("en")), ("education/zh/index.html", education("zh"))):
        if "noindex,nofollow" not in s: raise SystemExit("draft must be noindex")
        if "/lab/launch/" in s: raise SystemExit("link leaves the draft: " + p)
        wr(p, s.replace("{V}", v))
    print("draft built", v)


if __name__ == "__main__":
    main()
