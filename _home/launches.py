"""Course launches: where and how a new course is promoted (words in _home/launches.json).

home_data(D, ids)          homepage data with the courses added (used by build_home.py)
education_page(h, l, ids)  Education home (en / zh) with the courses added
guide_page(h, l, cid)      a Knowledge hub guide with a course card before its questions

Every edit checks that the words it replaces are there exactly as often as expected and stops if not,
so a changed page can never be half-updated.
"""
import copy, html, json, os

HERE = os.path.dirname(os.path.abspath(__file__))
L = json.load(open(os.path.join(HERE, "launches.json"), encoding="utf-8"))
C = L["courses"]
ROBOTS = L["robots"]
MISSION = L["mission"]


def e(s):
    return html.escape(str(s), quote=True)


def live_ids():
    return [i for i in L["order"] if C[i]["live"]]


def swap(text, old, new, n=1):
    got = text.count(old)
    if got != n:
        raise SystemExit(f"launches: expected {n}, found {got}: {old[:90]!r}")
    return text.replace(old, new)


def joined(items, word):
    return items[0] if len(items) == 1 else ", ".join(items[:-1]) + f" {word} " + items[-1]


def everywhere(node, old, new):
    """Replace words in every text of the homepage data. Returns (data, how many were changed)."""
    if isinstance(node, str):
        return node.replace(old, new), node.count(old)
    if isinstance(node, list):
        got = [everywhere(x, old, new) for x in node]
        return [g[0] for g in got], sum(g[1] for g in got)
    if isinstance(node, dict):
        got = {k: everywhere(v, old, new) for k, v in node.items()}
        return {k: g[0] for k, g in got.items()}, sum(g[1] for g in got.values())
    return node, 0


# ---------------------------------------------------------------- homepage
def home_data(D, ids):
    if not ids:
        return D
    D, n = everywhere(copy.deepcopy(D), MISSION["old"], MISSION["new"])
    if n != 2:
        raise SystemExit(f"launches: the mission line should be on the homepage and the About page, found {n}")
    names = joined(["the Life in the UK test"] + [C[i]["en"]["inline"] for i in ids], "and")

    forever = {"type": "custom", "from": "2026-12-01T00:00:00Z", "until": "2099-01-01T00:00:00Z"}

    def slide(i):
        c, t = C[i], C[i]["en"]
        return {**forever, "kicker": t["kicker"], "title": t["title"], "text": t["text"], "link": {"label": t["cta"], "href": c["url"]["en"]},
                "accent": c["accent"], "tab": t["tab"], "after": f'<p class="slide-note">{e(t["note"])}</p>',
                "photos": [{"src": c["img"], "w": 960, "h": 720, "alt": c["img_alt"], "wide": True}]}

    # Without a known country the panel shows the "other" robot and no price; home.js swaps in the visitor's own.
    r = ROBOTS["items"][ROBOTS["other"]["robot"]]
    data = json.dumps({k: ROBOTS[k] for k in ("names", "items", "picks", "other")}, ensure_ascii=False, separators=(",", ":"))
    robot = {**forever, "kicker": "Robot pick", "title": r["title"], "text": r["text"], "link": {"label": "See the robot", "href": r["url"]},
             "accent": "cyan", "tab": ROBOTS["tab"], "after": '<p class="slide-price" hidden></p>', "attrs": f' id="robot-pick" data-robots="{e(data)}"',
             "photos": [{"src": r["img"], "w": r["w"], "h": r["h"], "alt": r["img_alt"]}]}
    # The panel is the only promotion spot on the homepage: course, robot, course. Nothing in it is promoted again further down.
    D["featured"] = [slide(ids[0]), robot] + [slide(i) for i in ids[1:]]

    # Every idea is said once on the page (Jaemi, 24 Dec 2026)
    D["home"]["lead"] = swap(D["home"]["lead"], "All you need is curiosity: we make the complex simple, and help you find the best way in.", "Find a robot, learn a skill or press play.")
    M = D["mission"]
    M["text"] = "AI and new technology are changing everyday life. We want everyone to enjoy that, not just the experts."
    M["values"] = [v for v in M["values"] if v["title"] != "Open to everyone"]
    said = {"Curiosity first": "Learning about the future should feel like play, not homework.", "Complex made simple": "We turn jargon into plain words anyone can follow.",
            "Honest and independent": "Sources you can check, and we always say when a link earns us money."}
    for v in M["values"]:
        v["text"] = said[v["title"]]
    F = D["founder"]
    F["text"] = F["text"][:F["text"].index(" I started Jaemi Space")] + " If you're curious, you're in."
    D["tv_note"] = "Newest films first."
    spaces = {s["id"]: s for s in D["spaces"]}
    spaces["robots"]["more"] = "Robot vacuums, lawn and pool robots, robot pets, coding robots and humanoids, side by side."
    spaces["robots"]["photo"] = {"src": "/assets/home-img/gift-eilik.webp", "w": 600, "h": 600, "alt": "Eilik desk robot"}
    spaces["education"].update(text="Short, friendly courses with practice built in.", more="Learn by story, by speaking out loud or with a mock test. The guides in the knowledge hub are free to read.",
                               popular=[{"label": "Life in the UK test", "market": "Free", "href": "/education/life-in-the-uk/"}, {"label": "Knowledge hub", "market": "Free", "href": "/education/topics/"}])
    spaces["shop"]["more"] = "Built on what people ask us about most."
    spaces["tv"]["more"] = "Two channels, free to watch right here."
    # Questions the page has already answered higher up, or in its footer
    gone = ("What is Jaemi Space?", "Who runs Jaemi Space?", "What is Jaemi TV?", "What is Jaemi Education?", "How can a brand or shop work with Jaemi Space?", "What does Jaemi mean?")
    if [q for q in gone if q not in [f["q"] for f in D["faq"]]]:
        raise SystemExit("launches: a homepage question to remove is missing")
    D["faq"] = [f for f in D["faq"] if f["q"] not in gone]

    for f in D["faq"]:
        if f["q"] == "How does Jaemi Space make money?":
            f["a"] = ("In two ways. We sell some of our own online courses. We also use affiliate links: when you buy from a shop after "
                      "clicking one of our links, the shop may pay us a small commission at no extra cost to you. We work through "
                      "Amazon Associates, Awin and Impact, and every page discloses it.")
    D["faq"].insert(0, {"q": "Are the courses free?", "a":
        "You can start every course free and see if it suits you. Some courses are free all the way through. "
        "If a course has a price, its page shows it before you decide.",
        "link": {"label": "See all courses", "href": "/education/#course"}})

    J = D["jamcat"]
    J["chips"] = ["Which robot should I buy?", "Which courses do you have?", "What is Jaemi TV?", "How do I contact you?"]
    J["extra"] = [[r"\bb1\b|speaking|english|trinity|gese|英文|英語|口試", ["🗣️ " + C["b1"]["en"]["short"], [["Try free", C["b1"]["url"]["en"]]]]],
                  [r"driv|theory|hazard|highway|licen[cs]e|learner|學車|駕駛|車牌", ["🚗 " + C["driving"]["en"]["short"], [["Try free", C["driving"]["url"]["en"]]]]]]
    J["extra"] = [x for x, i in zip(J["extra"], ("b1", "driving")) if i in ids] + [
        [r"which courses|courses?\b|課程", [f"🎓 Jaemi Education has courses for {names}. You can start each one free.",
         [[C[i]["en"]["name"], C[i]["url"]["en"]] for i in ids] + [["Life in the UK test", "/education/life-in-the-uk/"]]]]]
    D["footer_courses"] = [{"label": C[i]["en"]["name"], "href": C[i]["url"]["en"]} for i in ids]
    return D


# ---------------------------------------------------------------- Education home (en and zh share the same markup)
def two(zh, en):
    return f'<span data-l="zh">{zh}</span><span data-l="en">{en}</span>'


def drop_question(h, q):
    """Take a question out of the page and out of its FAQ data for search engines, so the two always match."""
    a = h.index("<details><summary>", h.index('<h2 id="faq">'))
    while f">{q}</span>" not in h[a:h.index("</summary>", a)]:
        a = h.index("<details><summary>", a + 1)
    b = h.index("</details>\n", a) + len("</details>\n")
    h = h[:a] + h[b:]
    start = h.index('<script type="application/ld+json">') + len('<script type="application/ld+json">')
    end = h.index("</script>", start)
    data = json.loads(h[start:end])
    faq = next(n for n in data["@graph"] if n["@type"] == "FAQPage")
    left = [x for x in faq["mainEntity"] if x["name"] != q]
    if len(left) != len(faq["mainEntity"]) - 1:
        raise SystemExit(f"launches: question not in the FAQ data: {q}")
    faq["mainEntity"] = left
    return h[:start] + json.dumps(data, ensure_ascii=False) + h[end:]


def education_page(h, lang, ids):
    # ids = the new courses beside Life in the UK. With none, the page keeps saying "free courses", because they all are.
    zh = lang == "zh"
    root = "/education/zh/" if zh else "/education/"
    # share title and description: no longer only free courses
    if not ids:
        pass
    elif zh:
        h = h.replace("實用知識、升學指南與免費課程", "實用知識、升學指南與網上課程").replace("實用知識庫與免費課程", "實用知識庫與網上課程")
        h = h.replace("現有 Life in the UK 課程可免費開始。", "每個課程都可以免費開始。")
    else:
        h = h.replace("Practical guides and free courses | Jaemi Education", "Practical guides and online courses | Jaemi Education")
        h = h.replace("Practical guides and free courses for AI, work skills, education and everyday life. Check each guide’s country and route, or start the free Life in the UK course.",
                      "Practical guides and online courses for AI, work skills, education and everyday life. Check each guide’s country and route, or start a course free.")
    # banner: one welcome. The courses are listed right below it, so it does not show them a second time.
    h = swap(h, "幫你將學到嘅嘢用得出。先睇知識庫，或者揀一個免費課程開始。", "幫你將學到嘅嘢用得出。")
    h = swap(h, "Practical guides and free courses for learning new skills, exploring education and handling everyday tasks. Browse the knowledge hub or start a course.",
             f"Practical guides and {'online' if ids else 'free'} courses for learning new skills, exploring education and handling everyday tasks.")
    # leads under the headings: only what the banner has not said already
    h = swap(h, "揀一個啱你目標嘅課程，按自己節奏開始。每個課程會列明內容、堂數同適用對象。", "揀一個啱你目標嘅課程，按自己節奏開始。")
    h = swap(h, "Choose a course for your goal and learn at your own pace. Each course lists its content, length and who it is for.", "Choose a course for your goal and learn at your own pace.")
    h = swap(h, "AI、工作技能、升學同生活，逐步講解。涉及收生、考試或資格要求嘅指南，請按適用地區同路線閱讀。全部免費，唔使登記。", "全部免費，唔使登記。涉及收生、考試或資格要求嘅指南，請按適用地區同路線閱讀。")
    h = swap(h, "Step-by-step guides to AI, work skills, education and everyday tasks. Check the stated country and route for admissions, tests and qualifications. Free to read, no sign-up.",
             "Free to read, no sign-up. Check the stated country and route for admissions, tests and qualifications.")
    a = h.index(' <div class="slide" role="group" aria-roledescription="slide" aria-label="2 / 3"')
    end = h.index('</div>\n<div class="ctrl">')
    cat = h[h.index('<svg class="bigcat"', a):]
    cat = cat[:cat.index("</svg>") + 6]
    h = h[:a] + h[end:]
    a = h.index('<div class="art"><div class="mcard"'); b = h.index("</div></div></div></div>", a) + len("</div></div></div></div>")
    b = h.index("\n", a)
    h = h[:a] + '<div class="art stage">' + cat + '<div class="bubble">' + two("你好，我係 Jamcat！", "Hi, I'm Jamcat!") + "</div></div></div></div>" + h[b:]
    h = swap(h, '<section class="hero" aria-roledescription="carousel" aria-label="Highlights">', '<section class="hero one">')
    h = swap(h, '<div class="slide on" role="group" aria-roledescription="slide" aria-label="1 / 3">', '<div class="slide on">')
    h = swap(h, '<div class="ctrl">', '<div class="ctrl" hidden>')
    # course cards
    cards = ""
    for i in ids:
        c = C[i]
        cards += (f'<a class="course" href="{e(c["url"][lang])}"><div class="cthumb lthumb"><img src="{e(c["img"])}" alt="" width="960" height="720" loading="lazy" decoding="async"></div><div>\n'
                  f' <div class="t">{two(e(c["zh"]["name"]), e(c["en"]["name"]))}<span class="pill new">{two(e(c["zh"]["tag"]), e(c["en"]["tag"]))}</span></div>\n'
                  f' <div class="d">{two(e(c["zh"]["short"]), e(c["en"]["short"]))}</div>\n'
                  f' <div class="chips">{"".join(two(e(z), e(x)) for z, x in zip(c["zh"]["points"], c["en"]["points"]))}</div>\n'
                  f'</div><div class="go">{two("免費試 →", "Try free →")}</div></a>\n')
    first = f'<a class="course" href="{root}life-in-the-uk/">'
    h = swap(h, first, cards + first)
    # Life in the UK: same picture, card and button size as the new courses, and the same words on the button
    h = swap(h, first + '<div class="cthumb">', first + '<div class="cthumb lthumb">')
    h = swap(h, '<span class="pill">' + two("全部免費", "All free"), '<span class="pill">' + two("免費課程", "Free course"))
    h = swap(h, "每堂有小測同溫習。先試頭兩堂，免費登記後可以上埋其餘課堂。", "每堂有小測同溫習。")
    h = swap(h, "with quizzes and review. Try the first two lessons, then register free for the rest.", "with quizzes and review.")
    h = swap(h, '</div>\n</div><div class="go">' + two("開始 →", "Start →"), '</div>\n</div><div class="go">' + two("免費試 →", "Try free →"))
    css = (".hero.one .slides{min-height:0}.hero.one .slide .wrap{padding-bottom:40px}.hero.one [hidden]{display:none}"
           ".course+.course{margin-top:14px}.course .lthumb{width:176px;height:132px}.lthumb img{width:100%;height:100%;object-fit:cover}.course .lthumb svg{width:104px;height:104px}"
           ".course .go{min-width:136px}.course .t{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px}.course .pill{margin-left:0}.member .cta{justify-content:center}.pill.new{background:#FFD400;color:#0B1A4A;font-size:13px;padding:4px 12px}"
           ".lnote{display:block;margin-top:12px;color:var(--faint);font-size:12.5px}"
           ".gsec{grid-template-columns:repeat(3,1fr)}"
           "details.vote{border:0;padding:0;margin:14px 0 0;background:none}.vote>summary{display:inline-flex;align-items:center;min-height:44px;padding:0;color:#0B8F79;font-weight:700;list-style:none}"
           ".vote>summary::-webkit-details-marker{display:none}.vote .next{margin-top:6px}"
           "@media(min-width:821px){.course{min-height:228px}}@media(min-width:1100px){.course{min-height:182px}}"
           "@media(max-width:900px){.gsec{grid-template-columns:repeat(2,1fr)}}"
           "@media(max-width:820px){.course .lthumb{width:100%;height:auto;aspect-ratio:4/3}.course .lthumb svg{width:46%;height:auto}}"
           "@media(max-width:560px){.gsec{grid-template-columns:1fr}}")
    h = h.replace("</style>", css + "</style>", 1)
    # Knowledge hub: subjects the courses above do not cover, mostly useful in any country
    hub = "/education/zh/topics/" if zh else "/education/topics/"
    def hub_card(path, emoji, small, title):
        return f'<a href="{hub}{path}/"><span class="e" aria-hidden="true">{emoji}</span><span><small>{two(*small)}</small><b>{two(*title)}</b></span></a>'
    def cut(text, path):
        a = text.index(f'<a href="{hub}{path}/">', text.index('<div class="gsec">')); b = text.index("</a>", a) + 4
        return text[:a] + text[b:], text[a:b]
    h, ai = cut(h, "ai-and-tech/ai-for-everyday-life")
    # the three exam guides are about the same tests as the courses right above
    for path in ("settling-in-the-uk/life-in-the-uk-test", "driving/theory-test", "english-tests/english-for-settlement"):
        h, _ = cut(h, path)
    h = swap(h, '<div class="gsec">', '<div class="gsec">' + ai
             + hub_card("ai-and-tech/use-chatgpt-as-a-tutor", "📚", ("學習方法", "Study skills"), ("用 ChatGPT 做導師", "Use ChatGPT as a tutor"))
             + hub_card("ai-and-tech/practise-job-interview-with-chatgpt", "💼", ("搵工", "Job search"), ("用 ChatGPT 練習面試", "Practise a job interview with ChatGPT"))
             + hub_card("ai-and-tech/password-manager-passkey-first-setup", "🔐", ("網上安全", "Online safety"), ("Password 定 Passkey？", "Passwords or passkeys?")))
    # mission: one idea that is true for every course, no steps for a single course
    a = h.index("<h2>" + two("Life in the UK 課程點樣學", "How the Life in the UK course works")); b = h.index('<div class="next" id="next-course">')
    h = h[:a] + h[b:]
    for old, new in ((two("將複雜嘅嘢，<br>講得清楚，用得着。", "Make knowledge clear<br>and useful."), two("學得明，學得開心，<br>用得着。", "Make learning clear,<br>fun and useful.")),
                     (two("將資料拆成清楚步驟，配埋例子、工具同可信來源，幫你由睇得明去到做得到。學習可以為升學、工作，亦可以純粹想識多啲。",
                          "We turn information into clear steps, examples and useful tools, backed by reliable sources. Learn for education, work or the pleasure of understanding more."),
                      two("每個課程都係咁：將大題目拆成短步驟，用日常說話講清楚，邊學邊練，學完用得出。內容都有對照可信來源。",
                          "Every course works the same way. We break a big subject into short steps, explain it in plain words and let you practise as you go. The facts are checked against reliable sources.")),
                     (two("搵資料", "Find information"), two("學", "Learn")), (two("先查可信來源", "Check reliable sources"), two("短步驟，講得清楚", "Short, clear steps")),
                     (two("逐步學", "Learn step by step"), two("練", "Practise")), (two("例子、工具、練習", "Examples, tools and practice"), two("邊學邊練", "Try it as you go")),
                     (two("用得出", "Put it into practice"), two("用", "Use it")), (two("知道下一步點行", "Know your next step"), two("考試、工作、生活", "In tests, work and life"))):
        h = swap(h, old, new)
    # the first picture was a tangle ("find information"); it now shows an open book
    a = h.index("<svg", h.index('<div class="nd">')); b = h.index("</svg>", a) + 6
    h = h[:a] + ('<svg viewBox="0 0 64 64"><path d="M32 18C26 13 17 12 8 14v36c9-2 18-1 24 4 6-5 15-6 24-4V14c-9-2-18-1-24 4z" fill="#fff" stroke="#1C3A78" stroke-width="3" stroke-linejoin="round"/>'
                 '<path d="M32 18v36" stroke="#1C3A78" stroke-width="3"/><path d="M15 23c4-.5 7 0 10 1.5M15 31c4-.5 7 0 10 1.5M39 24.5c3-1.5 6-2 10-1.5M39 32.5c3-1.5 6-2 10-1.5" stroke="#0FA88D" stroke-width="3" fill="none" stroke-linecap="round"/></svg>') + h[b:]
    # course vote: opens from the text link under the courses, no separate box further down
    a = h.index('<div class="next" id="next-course">'); b = h.index('<section class="member"')
    box = swap(h[a:b].rstrip(), '<div class="next" id="next-course">', '<div class="next">')
    box = swap(box, ' <b>' + two("下一個課程，你話事", "You choose our next course") + '</b>\n', "")
    h = h[:a] + h[b:]
    h = swap(h, '<a class="gall" href="#next-course">' + two("投票揀下一個課程 →", "Vote for the next course →") + '</a>',
             '<details class="vote" id="next-course"><summary>' + two("投票揀下一個課程 →", "Vote for the next course →") + "</summary>\n" + box + "\n</details>")
    # one independence line for all courses, instead of one on every card
    bodies = [C[i]["body"] for i in ids]
    h = swap(h, '<details class="vote" id="next-course">', '<small class="lnote">' + two(f"全部係獨立編寫嘅學習材料，同{" " + "、".join(bodies) + " 以及" if bodies else ""}英國政府冇關係。",
             "All courses are independent study material, not affiliated with " + joined(bodies + ["the UK Government"], "or") + ".") + '</small>\n<details class="vote" id="next-course">')
    h = swap(h, "</body>", '<script>(function(){var d=document.getElementById("next-course");function o(){if(location.hash==="#next-course"){d.open=true;d.scrollIntoView({block:"center"})}}'
             'addEventListener("hashchange",o);document.addEventListener("click",function(e){var a=e.target.closest&&e.target.closest(\'a[href="#next-course"]\');if(a){d.open=true}});o()})()</script>\n</body>')
    # course vote: built courses leave the list, and so does driving while it is being built (nothing says "coming soon")
    i0 = h.index('  <button type="button" aria-pressed="false" data-v="driving">'); i1 = h.index("</button>\n", i0) + len("</button>\n")
    h = h[:i0] + h[i1:]
    if "b1" in ids:
        h = swap(h, 'data-v="english"', 'data-v="english-b2"')
        h = swap(h, two("英文 B1／B2 考試", "English B1/B2 test"), two("英國 B2 英文考試", "UK B2 English test"))
    # answers that stop being true once a paid course opens (page and its FAQ data)
    answers = (
        ("Our current courses are free. The first lessons of each course need no sign-up, and a free Jaemi membership unlocks courses.",
         "You can start every course free. Some are free all the way through. If a course has a price, its page shows it before you decide."),
        ("而家嘅課程全部免費。每個課程頭幾堂唔使登記就睇得，加入免費 Jaemi 會員就可以解鎖課程。",
         "每個課程都可以免費開始，有啲由頭到尾都免費。如果課程要收費，課程頁會先列明價錢，你睇清楚先決定。"),
        ("We help you remember what the exam covers through stories and memory hooks, then lock it in with quizzes and reviews.",
         "We explain what the test covers, give you plenty of practice and show you what to work on next."),
        ("我哋用故事同記憶法幫你記住要考嘅內容，再用小測同溫習鞏固。", "我哋講清楚考試考乜，俾你多啲練習，再話你知下一步要加強邊度。"))
    for old, new in answers if ids else answers[2:]:
        if old not in h:
            raise SystemExit(f"launches: answer not found: {old[:60]}")
        h = h.replace(old, new)
    # questions already answered on the page: how courses work (mission), official or not (line under the courses, footer),
    # membership (its own block), next course (vote), beta (the strip at the top)
    for q in (("課程點樣上？", "係咪官方課程？", "Jaemi 會員有咩用？", "下一個課程係咩？", "點解叫 Beta？") if zh else
              ("How do the courses work?", "Is this official?", "What does a Jaemi membership give me?", "What course is next?", "Why “beta”?")):
        h = drop_question(h, q)
    # membership: about the account, not about one course
    h = swap(h, two("解鎖課程", "Unlock courses"), two("所有課程集中喺一個地方", "All your courses in one place"))
    join = "%2Feducation%2Fzh%2F" if zh else "%2Feducation%2F"
    h = swap(h, join + "life-in-the-uk%2F", join, h.count(join + "life-in-the-uk%2F"))
    h = swap(h, f'<a data-acct="member" class="cta" href="{root}life-in-the-uk/">', f'<a data-acct="member" class="cta" href="/member/{"zh/" if zh else ""}courses/">')
    # footer list
    foot = f'  <li><a href="{root}life-in-the-uk/">Life in the UK'
    h = swap(h, foot, "".join(f'  <li><a href="{e(C[i]["url"][lang])}">{two(e(C[i]["zh"]["name"]), e(C[i]["en"]["name"]))}</a></li>\n' for i in ids) + foot)
    return h


# ---------------------------------------------------------------- Knowledge hub guides
def guide_page(h, lang, cid):
    c, t = C[cid], C[cid][lang]
    card = (f'<aside class="lcard" aria-label="{e(t["name"])}"><img src="{e(c["img"])}" alt="" width="960" height="720" loading="lazy" decoding="async"><div><small>{e(t["tag"])}</small><b>{e(t["name"])}</b>'
            f'<p>{e(t["guide"])}</p><a href="{e(c["url"][lang])}">{e(t["cta"])} <span aria-hidden="true">→</span></a><i>{e(t["note"])}</i></div></aside>')
    css = (".lcard{display:grid;grid-template-columns:210px 1fr;gap:20px;align-items:center;margin:34px 0;padding:16px;border:2px solid var(--mint);border-radius:22px;background:#F6FCF9}"
           ".lcard img{width:100%;height:auto;border-radius:14px;display:block;margin:0}.lcard small{font:800 12px var(--body);color:var(--mint)}.lcard b{display:block;font:800 21px/1.25 var(--disp);color:var(--navy);margin:2px 0 4px}"
           ".lcard p{margin:0 0 12px;color:var(--muted)}.lcard a{display:inline-flex;gap:8px;align-items:center;min-height:46px;padding:10px 18px;border-radius:14px;background:var(--mint);color:#fff;font-weight:800;text-decoration:none}"
           ".lcard i{display:block;margin-top:10px;font-style:normal;font-size:12.5px;color:var(--faint)}@media(max-width:620px){.lcard{grid-template-columns:1fr}.lcard a{width:100%;justify-content:center}}")
    h = h.replace("</style>", css + "</style>", 1)
    return swap(h, '<h2 id="faq">', card + '<h2 id="faq">')
