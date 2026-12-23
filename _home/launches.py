"""Course launches: where and how a new course is promoted (words in _home/launches.json).

home_data(D, ids)          homepage data with the courses added (used by build_home.py)
new_section(ids, icon)     the "New at Jaemi Space" cards under the homepage banner
education_page(h, l, ids)  Education home (en / zh) with the courses added
guide_page(h, l, cid)      a Knowledge hub guide with a course card before its questions

Every edit checks that the words it replaces are there exactly as often as expected and stops if not,
so a changed page can never be half-updated.
"""
import copy, html, json, os

HERE = os.path.dirname(os.path.abspath(__file__))
L = json.load(open(os.path.join(HERE, "launches.json"), encoding="utf-8"))
C = L["courses"]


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


# ---------------------------------------------------------------- homepage
def home_data(D, ids):
    if not ids:
        return D
    D = copy.deepcopy(D)
    names = joined(["the Life in the UK test"] + [C[i]["en"]["inline"] for i in ids], "and")

    def slide(i):
        c, t = C[i], C[i]["en"]
        return {"type": "custom", "from": "2026-12-01T00:00:00Z", "until": "2099-01-01T00:00:00Z", "kicker": t["kicker"],
                "title": t["title"], "text": t["text"], "link": {"label": t["cta"], "href": c["url"]["en"]}, "accent": c["accent"],
                "photos": [{"src": c["img"], "w": 960, "h": 720, "alt": c["img_alt"], "wide": True}]}

    # New course, robots, new course, robots, TV: courses lead, but the banner never becomes education only.
    rest = [f for f in D["featured"] if f.get("title") != "Learn something new"]
    out = []
    new = [slide(i) for i in ids]
    while new or rest:
        if new: out.append(new.pop(0))
        if rest: out.append(rest.pop(0))
    D["featured"] = out

    edu = next(s for s in D["spaces"] if s["id"] == "education")
    edu["text"] = "Short, friendly courses with practice built in."
    edu["more"] = f"Courses for {names}. Start every course free."
    edu["photo"] = {"src": C[ids[0]]["img"], "w": 960, "h": 720, "alt": C[ids[0]]["img_alt"], "cover": True}
    edu["popular"] = [{"label": C[i]["en"]["name"], "market": "New", "href": C[i]["url"]["en"]} for i in ids] + [
        {"label": "Life in the UK test", "market": "Free", "href": "/education/life-in-the-uk/"}]

    for f in D["faq"]:
        if f["q"] == "What is Jaemi Education?":
            f["a"] = (f"Jaemi Education is our online learning space, live now in beta. It has courses for {names}. "
                      "They are independent study material, not official courses.")
        if f["q"] == "How does Jaemi Space make money?":
            f["a"] = ("In two ways. We sell some of our own online courses. We also use affiliate links: when you buy from a shop after "
                      "clicking one of our links, the shop may pay us a small commission at no extra cost to you. We work through "
                      "Amazon Associates, Awin and Impact, and every page discloses it.")
    at = next(n for n, f in enumerate(D["faq"]) if f["q"] == "What is Jaemi Education?") + 1
    free = "; ".join(f"{C[i]['en']['name']}: {C[i]['en']['free'][0].lower()}{C[i]['en']['free'][1:]}" for i in ids)
    D["faq"].insert(at, {"q": "Are the courses free?", "a":
        f"You can start every course free. The Life in the UK course is free all the way through with a free account. In our new courses, the first two parts are free ({free}). "
        "The rest is a one-off payment, not a subscription.",
        "link": {"label": "See all courses", "href": "/education/#course"}})

    J = D["jamcat"]
    J["chips"] = ["Which robot should I buy?", "Which courses do you have?", "What is Jaemi TV?", "How do I contact you?"]
    J["extra"] = [[r"\bb1\b|speaking|english|trinity|gese|英文|英語|口試", ["🗣️ " + C["b1"]["en"]["short"] + " " + C["b1"]["en"]["free"] + ".", [["Try lesson 1", C["b1"]["url"]["en"]]]]],
                  [r"driv|theory|hazard|highway|licen[cs]e|learner|學車|駕駛|車牌", ["🚗 " + C["driving"]["en"]["short"] + " " + C["driving"]["en"]["free"] + ".", [["Try episode 1", C["driving"]["url"]["en"]]]]]]
    J["extra"] = [x for x, i in zip(J["extra"], ("b1", "driving")) if i in ids] + [
        [r"which courses|courses?\b|課程", [f"🎓 Jaemi Education has courses for {names}. You can start each one free.",
         [[C[i]["en"]["name"], C[i]["url"]["en"]] for i in ids] + [["Life in the UK test", "/education/life-in-the-uk/"]]]]]
    D["footer_courses"] = [{"label": C[i]["en"]["name"], "href": C[i]["url"]["en"]} for i in ids]
    return D


def new_section(ids, icon):
    """Cards under the banner. Courses first, then a robots card, so the page still shows the whole of Jaemi Space."""
    if not ids:
        return ""

    def card(href, accent, img, alt, tag, name, points, cta, w=960, h=720, cls=""):
        li = "".join(f"<li>{icon('check', 'ic ic-sm')}{e(p)}</li>" for p in points)
        return (f'<li><a class="newcard" href="{e(href)}" style="--accent:var(--{e(accent)})"><span class="newcard-pic {cls}"><img src="{e(img)}" alt="{e(alt)}" width="{w}" height="{h}" loading="lazy" decoding="async"></span>'
                f'<span class="newcard-tag">{e(tag)}</span><h3>{e(name)}</h3><ul>{li}</ul><span class="newcard-go">{e(cta)}{icon("arrow", "ic ic-sm")}</span></a></li>')

    cards = ""
    for i in ids:
        t = C[i]["en"]
        cards += card(C[i]["url"]["en"], C[i]["accent"], C[i]["img"], C[i]["img_alt"], t["tag"], t["name"], t["points"][:2] + [t["free"]], t["cta"])
    if len(ids) == 1:
        cards += card("/education/life-in-the-uk/", "violet", "/education/og.png", "Jaemi Education", "Free course", "Life in the UK test",
                      ["10 story lessons", "Quizzes and review", "Free all the way through"], "Start lesson 1", 1200, 630)
    cards += card("/robots/guides/robot-deals/", "cyan", "/assets/home-img/vac-narwal.webp", "Robot vacuum and mop with its base station", "Robot Guide", "Robot deals this week",
                  ["Prices from named shops", "Vacuums, pets and more", "See your own market"], "See robot deals", 600, 600, "fit")
    note = "Our courses are independent study material, not affiliated with " + joined([C[i]["body"] for i in ids], "or") + "."
    return f"""
<section class="sec sec-new" id="new" aria-labelledby="new-h">
  <div class="wrap">
    <span class="kicker">Just in</span>
    <h2 id="new-h" class="sec-title">New at Jaemi Space</h2>
    <ul class="newgrid">{cards}</ul>
    <p class="newnote">{e(note)}</p>
  </div>
</section>
"""


# ---------------------------------------------------------------- Education home (en and zh share the same markup)
def two(zh, en):
    return f'<span data-l="zh">{zh}</span><span data-l="en">{en}</span>'


def education_page(h, lang, ids):
    if not ids:
        return h
    zh = lang == "zh"
    root = "/education/zh/" if zh else "/education/"
    # share title and description: no longer only free courses
    if zh:
        h = h.replace("實用知識、升學指南與免費課程", "實用知識、升學指南與網上課程").replace("實用知識庫與免費課程", "實用知識庫與網上課程")
        h = h.replace("現有 Life in the UK 課程可免費開始。", "每個課程都可以免費開始。")
    else:
        h = h.replace("Practical guides and free courses | Jaemi Education", "Practical guides and online courses | Jaemi Education")
        h = h.replace("Practical guides and free courses for AI, work skills, education and everyday life. Check each guide’s country and route, or start the free Life in the UK course.",
                      "Practical guides and online courses for AI, work skills, education and everyday life. Check each guide’s country and route, or start a course free.")
    # banner
    h = swap(h, "先睇知識庫，或者揀一個免費課程開始。", "先睇知識庫，或者揀一個課程，免費開始。")
    h = swap(h, "Practical guides and free courses for learning new skills, exploring education and handling everyday tasks. Browse the knowledge hub or start a course.",
             "Practical guides and online courses for learning new skills, exploring education and handling everyday tasks. Browse the knowledge hub or start a course free.")
    h = swap(h, two("知識庫 · 免費課程", "Guides · Free courses"), two("知識庫 · 網上課程", "Guides · Online courses"))
    a = h.index(' <div class="slide" role="group" aria-roledescription="slide" aria-label="2 / 3"')
    b = h.index(' <div class="slide" role="group" aria-roledescription="slide" aria-label="3 / 3"')
    end = h.index('</div>\n<div class="ctrl">')
    slides = ""
    total = len(ids) + 2
    for n, i in enumerate(ids, 2):
        c = C[i]
        slides += (f' <div class="slide" role="group" aria-roledescription="slide" aria-label="{n} / {total}" aria-hidden="true"><div class="wrap"><div>\n'
                   f'  <span class="kick">{two(e(c["zh"]["kicker"]), e(c["en"]["kicker"]))}</span>\n  <p class="h1">{two(e(c["zh"]["title"]), e(c["en"]["title"]))}</p>\n'
                   f'  <p>{two(e(c["zh"]["text"]), e(c["en"]["text"]))}</p>\n'
                   f'  <a class="cta" href="{e(c["url"][lang])}" tabindex="-1">{two(e(c["zh"]["cta"]), e(c["en"]["cta"]))}<span aria-hidden="true">→</span></a>\n'
                   f' </div><div class="art"><img class="lpic" src="{e(c["img"])}" alt="{e(c["img_alt"])}" width="960" height="720" loading="lazy" decoding="async"></div></div></div>\n\n')
    lituk = h[a:b].replace("2 / 3", f"{total} / {total}")
    # the "Six wives" slide promoted the same course a second time: its place goes to the new courses
    h = h[:a] + slides + lituk + h[end:]
    h = swap(h, 'aria-label="1 / 3"', f'aria-label="1 / {total}"')
    # course cards
    cards = ""
    for i in ids:
        c = C[i]
        cards += (f'<a class="course" href="{e(c["url"][lang])}"><div class="cthumb lthumb"><img src="{e(c["img"])}" alt="" width="960" height="720" loading="lazy" decoding="async"></div><div>\n'
                  f' <div class="t">{two(e(c["zh"]["name"]), e(c["en"]["name"]))}<span class="pill">{two(e(c["zh"]["tag"]), e(c["en"]["tag"]))}</span></div>\n'
                  f' <div class="d">{two(e(c["zh"]["short"]), e(c["en"]["short"]))}</div>\n'
                  f' <div class="chips"><span class="lfree" data-l="zh">{e(c["zh"]["free"])}</span><span class="lfree" data-l="en">{e(c["en"]["free"])}</span>{two("一次過付款，唔係月費", "One-off payment, no subscription")}</div>\n'
                  f' <small class="lnote">{two(e(c["zh"]["note"]), e(c["en"]["note"]))}</small>\n'
                  f'</div><div class="go">{two("免費試 →", "Try free →")}</div></a>\n')
    first = f'<a class="course" href="{root}life-in-the-uk/">'
    h = swap(h, first, cards + first)
    css = (".lpic{display:block;width:min(100%,400px);height:auto;border-radius:22px;box-shadow:0 20px 40px rgba(0,0,0,.35)}"
           ".course+.course{margin-top:14px}.lthumb{width:156px;height:117px}.lthumb img{width:100%;height:100%;object-fit:cover}.chips .lfree{background:var(--mintb);color:#0A6B5B}"
           ".lnote{display:block;margin-top:8px;color:var(--faint);font-size:12.5px}"
           "@media(max-width:820px){.lpic{width:min(100%,250px);margin-bottom:8px}.lthumb{width:100%;height:auto;aspect-ratio:4/3}}")
    h = h.replace("</style>", css + "</style>", 1)
    # course vote: built courses leave the list
    if "driving" in ids:
        i0 = h.index('  <button type="button" aria-pressed="false" data-v="driving">'); i1 = h.index("</button>\n", i0) + len("</button>\n")
        h = h[:i0] + h[i1:]
    if "b1" in ids:
        h = swap(h, 'data-v="english"', 'data-v="english-b2"')
        h = swap(h, two("英文 B1／B2 考試", "English B1/B2 test"), two("英文 B2 考試", "English B2 test"))
    # answers that stop being true once a paid course opens (page and its FAQ data)
    free_en = "You can start every course free. The Life in the UK course is free all the way through with a free Jaemi account. In our newer courses, the first two parts are free and the rest is a one-off payment, not a subscription."
    free_zh = "每個課程都可以免費開始。Life in the UK 課程全部免費，登記免費 Jaemi 帳戶就可以上晒。新課程頭兩課（集）免費，其餘係一次過付款，唔係月費。"
    en1 = "Our current courses are free. The first lessons of each course need no sign-up, and a free Jaemi membership unlocks courses."
    zh1 = "而家嘅課程全部免費。每個課程頭幾堂唔使登記就睇得，加入免費 Jaemi 會員就可以解鎖課程。"
    en2 = "The current Life in the UK course uses stories, memory hooks, quizzes and spaced review, on phone, tablet or computer."
    zh2 = "現有 Life in the UK 課程用故事、口訣、小測同分日溫習，手機、平板同電腦都用得。"
    en3 = "It unlocks courses and remembers where you are, on any device."
    zh3 = "解鎖課程，換機都記得你讀到邊。"
    for old, new in ((en1, free_en), (zh1, free_zh),
                     (en2, "Some are taught as stories with quizzes, others by speaking out loud. They work on phone, tablet and computer."),
                     (zh2, "有啲用故事同小測，有啲要你開口練。手機、平板同電腦都用得。"),
                     (en3, "It opens the rest of the free Life in the UK course and remembers where you are, on any device."),
                     (zh3, "可以上埋免費 Life in the UK 課程其餘課堂，換機都記得你讀到邊。")):
        if old not in h:
            raise SystemExit(f"launches: answer not found: {old[:60]}")
        h = h.replace(old, new)
    h = swap(h, two("解鎖課程", "Unlock courses"), two("解鎖 Life in the UK 免費課程其餘課堂", "Unlock the rest of the free Life in the UK course"))
    # footer list
    foot = f'  <li><a href="{root}life-in-the-uk/">Life in the UK'
    h = swap(h, foot, "".join(f'  <li><a href="{e(C[i]["url"][lang])}">{two(e(C[i]["zh"]["name"]), e(C[i]["en"]["name"]))}</a></li>\n' for i in ids) + foot)
    return h


# ---------------------------------------------------------------- Knowledge hub guides
def guide_page(h, lang, cid):
    c, t = C[cid], C[cid][lang]
    card = (f'<aside class="lcard" aria-label="{e(t["name"])}"><img src="{e(c["img"])}" alt="" width="960" height="720" loading="lazy" decoding="async"><div><small>{e(t["tag"])}</small><b>{e(t["name"])}</b>'
            f'<p>{e(t["guide"])}{"" if lang == "zh" else " "}{e(t["free"])}{"。" if lang == "zh" else "."}</p><a href="{e(c["url"][lang])}">{e(t["cta"])} <span aria-hidden="true">→</span></a><i>{e(t["note"])}</i></div></aside>')
    css = (".lcard{display:grid;grid-template-columns:210px 1fr;gap:20px;align-items:center;margin:34px 0;padding:16px;border:2px solid var(--mint);border-radius:22px;background:#F6FCF9}"
           ".lcard img{width:100%;height:auto;border-radius:14px;display:block;margin:0}.lcard small{font:800 12px var(--body);color:var(--mint)}.lcard b{display:block;font:800 21px/1.25 var(--disp);color:var(--navy);margin:2px 0 4px}"
           ".lcard p{margin:0 0 12px;color:var(--muted)}.lcard a{display:inline-flex;gap:8px;align-items:center;min-height:46px;padding:10px 18px;border-radius:14px;background:var(--mint);color:#fff;font-weight:800;text-decoration:none}"
           ".lcard i{display:block;margin-top:10px;font-style:normal;font-size:12.5px;color:var(--faint)}@media(max-width:620px){.lcard{grid-template-columns:1fr}.lcard a{width:100%;justify-content:center}}")
    h = h.replace("</style>", css + "</style>", 1)
    return swap(h, '<h2 id="faq">', card + '<h2 id="faq">')
