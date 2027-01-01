"""Education home: the course list and the knowledge hub block, from _home/courses.json.

One row for each course, the same row for 2 courses or 20. From MANY courses on, subject buttons appear and the
list opens with the first MANY rows. Every course stays in the HTML, so search engines and AI tools read them all.
"""
import copy, datetime, hashlib, html, json, os, re, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import dated

DATA = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "courses.json"), encoding="utf-8"))
MANY = 6


def public_courses():
    """The courses on the public site, each with its public address."""
    return [dict(c, url=c.get("public_url", c["url"])) for c in DATA["courses"] if c["live"]]


def open_pages():
    """Course pages built outside the editorial builders that search engines may list: [(course, {lang: address})].
    The page itself decides: while it says noindex it stays out of the sitemap and llms.txt."""
    root, out = os.path.dirname(os.path.dirname(os.path.abspath(__file__))), []
    for c in DATA["courses"]:
        urls = c.get("public_url")
        files = [os.path.join(root, u.strip("/"), "index.html") for u in (urls or {}).values()]
        if files and all(os.path.exists(f) and not re.search(r'<meta name="robots" content="[^"]*noindex', open(f, encoding="utf-8").read()) for f in files):
            out.append((c, urls))
    return out


def paused(c):
    """A course being updated: still listed, but nothing sends people to it ("paused" in courses.json)."""
    return bool(c.get("paused")) and not PREVIEW


def public_promos(planets):
    """What the planets promote on the public homepage. A planet that promotes a course waits for that course."""
    if not planets["live"]:
        return {}
    out, live = {}, {c["id"]: c for c in public_courses()}
    for i, p in planets["promos"].items():
        if p and p.get("course"):
            c = live.get(p["course"])
            if c and paused(c):
                c = None
            p = dict(p, href=c["url"]["en"], selling=c.get("selling"), offer=offer_words(c, "en")) if c else None
        out[i] = p
    return out


def saved_page(lang):
    """Education home before the course list goes in: the publisher's page with the editorial changes only."""
    ed = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "education", "_editorial")
    if ed not in sys.path:
        sys.path.append(ed)
    from common import enrich
    path = "education/zh/index.html" if lang == "zh" else "education/index.html"
    a = next(x for x in json.load(open(os.path.join(ed, "remaining-page-templates.json"), encoding="utf-8"))["pages"] if x["path"] == path)
    return enrich(a["html"], path, modified_date=a["modified"])[0]


def public_page(h, lang):
    """The public Education home. Called by education/_editorial/build_remaining.py, never by hand."""
    import launches
    cs = public_courses()
    keep = copy.deepcopy(launches.C)
    for c in cs:
        if c["id"] in launches.C:
            launches.C[c["id"]]["url"] = c["url"]
    try:
        h = launches.education_page(h, lang, [c["id"] for c in cs if c["id"] in launches.C])
    finally:
        launches.C.clear(); launches.C.update(keep)
    return education_home(h, lang, cs)


def e(s):
    return html.escape(str(s), quote=True)


def two(pair):
    return f'<span data-l="zh">{e(pair[0])}</span><span data-l="en">{e(pair[1])}</span>'


def offer_words(c, lang):
    """The free-places offer of one course as ready HTML pieces, or None. Each piece holds both states: places open and places gone."""
    o = c.get("offer")
    if not o or paused(c):
        return None
    en, g, a = lang == "en", o["gone"], f'data-offer="{e(c["id"])}"'
    both = lambda opened, gone: f'<span {a} data-when="open">{e(opened)}</span><span {a} data-when="gone" hidden>{e(gone)}</span>'
    return dict(
        title=both(o["title"][en], g["title"][en]), get=both(o["get"][en], g["get"][en]), button=both(o["button"][en], g["button"][en]),
        pill=both(o["pill"][en], c["tag"][en]),
        link=f'href="{e(c["url"][lang] + o["to"])}" {a} data-gone-href="{e(c["url"][lang] + g["to"])}"')


PREVIEW = False   # build_planets_preview.py turns this on: the private pages show promotions that wait for a yes


def promoted(c):
    o = {} if paused(c) else c.get("offer") or {}
    return o if (o.get("promote") or PREVIEW) and o.get("slide") else None


def offer_slide(c, lang):
    """The offer as one slide of the moving banner: the same style and size as the other slides."""
    o, en, w = promoted(c), lang == "en", offer_words(c, lang)
    s, g, a = o["slide"], o["gone"], f'data-offer="{e(c["id"])}"'
    return (f''' <div class="slide" role="group" aria-roledescription="slide" aria-label="1"><div class="wrap"><div>
  <span class="kick">{e(s["kick"][en])}</span>
  <p class="h1"><span {a} data-when="open">{s["title"][en]}</span><span {a} data-when="gone" hidden>{s["gone_title"][en]}</span></p>
  <p><b class="oprice" {a} data-when="open">{e(o["price"][en])}</b><span {a} data-when="open">{e(s["text"][en])}</span><span {a} data-when="gone" hidden>{e(g["get"][en])}</span></p>
  <a class="cta" {w["link"]}>{w["button"]}<span aria-hidden="true">→</span></a>
 </div><div class="art photo"><img src="{e(s["img"])}" alt="{e(s["alt"][en])}" width="960" height="720" fetchpriority="high"></div></div></div>

''')


def strip():
    """One slim line above the homepage header, for one promotion at a time. It scrolls away with the page, can be closed,
    and shows only in the countries the promotion is for. No promotion = nothing there."""
    c = next((c for c in public_courses() if promoted(c) and promoted(c).get("strip")), None)
    if not c:
        return ""
    w, s, a = offer_words(c, "en"), c["offer"]["strip"], f'data-offer="{e(c["id"])}"'
    return (f'''<div class="strip" id="strip" hidden data-for="{e(" ".join(s["countries"]))}" data-id="{e(c["id"])}-free-places" role="region" aria-label="Offer"><div class="wrap" {a} data-when="open">
  <p><b><span class="lg">{e(s["name"])}</span><span class="sm">{e(s["name_short"])}</span></b> <span class="lg">{e(s["long"])}</span><span class="sm">{e(s["short"])}</span></p>
  <a {w["link"]}><span class="lg">{e(s["button"])}</span><span class="sm">{e(s["button_short"])}</span></a>
  <button type="button" id="strip-x" aria-label="Close this offer">×</button>
</div></div>
<script>(function(){{var s=document.getElementById("strip"),z="",m="",x="",v=window.JAEMI_VIEW;try{{z=Intl.DateTimeFormat().resolvedOptions().timeZone||"";m=localStorage.getItem("jrg-market")||"";x=localStorage.getItem("jaemi-strip")||""}}catch(e){{}}
var c=v||(m==="UK"||(!m||m==="all")&&/^Europe\\/(London|Belfast|Guernsey|Jersey|Isle_of_Man)$/.test(z)?"UK":"");if(x!==s.getAttribute("data-id")&&s.getAttribute("data-for").split(" ").indexOf(c)>-1){{s.hidden=false;document.documentElement.classList.add("has-strip")}}
document.getElementById("strip-x").onclick=function(){{s.hidden=true;document.documentElement.classList.remove("has-strip");try{{localStorage.setItem("jaemi-strip",s.getAttribute("data-id"))}}catch(e){{}}}}}})()</script>
''')


def offer_script():
    v = hashlib.md5(open(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "assets", "course-offer.js"), "rb").read()).hexdigest()[:8]
    return f'<script src="/assets/course-offer.js?v={v}" defer></script>'


CSS = """
[data-offer][hidden]{display:none!important}
.cl{display:grid;gap:16px;margin:0;padding:0;list-style:none}.cl li[hidden]{display:none}
.course.row{grid-template-columns:240px 1fr auto;gap:24px;padding:16px;border-color:var(--line);align-items:center;box-shadow:0 4px 16px rgba(11,26,74,.06)}
.course.row:hover{border-color:var(--mint)}.course.row.soon{grid-template-columns:240px 1fr}.course.row.soon:hover{border-color:var(--line);transform:none}
.kv{position:relative;display:block;aspect-ratio:4/3;border-radius:14px;overflow:hidden;background:#DDE7F7}
.kv img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.kv q{position:absolute;left:10px;right:10px;bottom:10px;width:fit-content;max-width:calc(100% - 20px);quotes:none;background:#fff;color:#0B1A4A;font:700 13px/1.3 var(--body);padding:7px 11px;border-radius:12px 12px 12px 3px;box-shadow:0 3px 12px rgba(11,26,74,.25)}
.kv q.up{bottom:auto;top:10px}
.row .t{display:flex;flex-wrap:wrap;gap:4px 10px;align-items:center}.row .pill{margin:0;font-size:13px;padding:3px 11px}.row .pill.new{background:#FFD400;color:#0B1A4A}
.row .can{display:block;margin:8px 0 4px;color:var(--navy);font-weight:700;line-height:1.45}.row .can small{display:block;font:700 12.5px var(--body);color:#0B7A68}
.row .d{display:block}.course.row>span,.gsec.sub a>.e+span{min-width:0;overflow-wrap:anywhere}.gsec.sub .e{flex:none}.row .go{min-width:128px}
.cf{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 16px}
.cf button{font:700 14px var(--body);min-height:44px;padding:8px 16px;border-radius:999px;border:2px solid var(--line);background:#fff;color:var(--navy);cursor:pointer}
.cf button[aria-pressed=true]{background:var(--navy);border-color:var(--navy);color:#fff}
.cmore{display:block;margin:16px auto 0;font:800 15px var(--body);min-height:48px;padding:10px 24px;border-radius:14px;border:2px solid var(--mint);background:#fff;color:#0B7A68;cursor:pointer}.cmore[hidden],.cf[hidden]{display:none}
.gsec.sub{grid-template-columns:repeat(4,minmax(0,1fr))}.gsec.sub i{display:block;font-style:normal;font-size:13.5px;line-height:1.4;color:var(--muted);margin-top:3px}.gsec.sub b{font-size:16px}
.top .back{display:inline-flex;align-items:center;min-height:44px;padding:8px 4px 8px 12px;font:600 13px var(--body);color:var(--tink);text-decoration:none;white-space:nowrap}.top .back:hover{text-decoration:underline}.top .back:focus-visible{outline:3px solid #FFD400;outline-offset:3px}
@media(max-width:430px){.top .back{font-size:12.5px;padding:8px 2px}}
.hero .slides{display:grid;min-height:0}.hero .slide{position:relative;inset:auto;grid-area:1/1;min-width:0;display:grid}.hero .slide>.wrap{width:100%}.hero .art.photo{display:block}.art.photo img{display:block;width:100%;height:auto;aspect-ratio:4/3;object-fit:cover;border-radius:22px;box-shadow:0 18px 50px rgba(0,0,0,.35)}
.hero p.h1{color:#fff}.oprice{display:block;margin:0 0 4px;color:#fff;font-size:18px}
.oline{display:flex;flex-wrap:wrap;gap:2px 14px;margin-top:8px;color:var(--navy);font-size:15px}
@media(max-width:1000px){.gsec.sub{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:820px){.course.row,.course.row.soon{grid-template-columns:200px 1fr;gap:12px 18px;align-items:start}.course.row .go{grid-column:2;justify-self:start}}
@media(max-width:560px){.course.row,.course.row.soon{grid-template-columns:minmax(0,1fr);gap:12px;padding:12px}.kv{aspect-ratio:16/10}.course.row .go{grid-column:1;justify-self:stretch}.gsec.sub{gap:10px}.gsec.sub a{flex-direction:column;gap:6px;padding:12px}.gsec.sub i{display:none}
.cl.many{gap:12px}.many .course.row{grid-template-columns:104px minmax(0,1fr);gap:4px 14px;align-items:start}.many .kv{aspect-ratio:1;grid-row:1/3}.many .kv q,.many .d{display:none}.many .t{font-size:18px}.many .can{font-size:14.5px;margin:4px 0 0}.many .course.row .go{grid-column:2;justify-self:start;padding:9px 16px;margin-top:6px}.course.row .go{min-width:0;max-width:100%;white-space:normal}}
@media(max-width:820px){.hero .art.photo img{aspect-ratio:16/10;max-height:300px}}
"""

JS = """<script>(function(){var l=document.getElementById("cl");if(!l)return;var r=[].slice.call(l.children),m=document.getElementById("cmore"),b=[].slice.call(document.querySelectorAll(".cf button")),all=false,s="";
function draw(){var n=0;r.forEach(function(x){var fit=!s||x.getAttribute("data-s")===s;if(fit)n++;x.hidden=!fit||(!s&&!all&&n>%d)});if(m)m.hidden=!!s||all||r.length<=%d;b.forEach(function(x){x.setAttribute("aria-pressed",String(x.value===s))})}
b.forEach(function(x){x.onclick=function(){s=x.value;draw()}});if(m)m.onclick=function(){all=true;var f=r[%d];draw();f.querySelector("a").focus()};draw()})()</script>""" % (MANY, MANY, MANY)


def row(c, lang):
    w, p = offer_words(c, lang), promoted(c)
    if p:
        o, a = c["offer"], f'data-offer="{e(c["id"])}"'
        w["pill"] = f'<span {a} data-when="open">{e(p["hurry"][lang == "en"])}</span><span {a} data-when="gone" hidden>{two(c["tag"])}</span>'
    line = f'<span class="oline" data-offer="{e(c["id"])}" data-when="open"><b>{e(p["price"][lang == "en"])}</b></span>' if p else ""
    link = w["link"] if w else f'href="{e(c["url"][lang])}"'
    if paused(c):   # the same card without a link or a button
        return (f'<li data-s="{e(c["subject"])}"><div class="course row soon"><span class="kv"><img src="{e(c["img"])}" alt="{e(c["alt"][lang == "en"])}" width="960" height="720" loading="lazy" decoding="async"></span><span>'
                f'<span class="t">{two(c["name"])}<span class="pill">{two(("更新緊，好快返嚟", "Updating, back soon"))}</span></span>'
                f'<span class="can"><small>{two(("你會練習", "You’ll practise"))}</small>{two(c["can"])}</span><span class="d">{two(c["how"])}</span></span></div></li>\n')
    return (f'<li data-s="{e(c["subject"])}"><a class="course row" {link}><span class="kv"><img src="{e(c["img"])}" alt="{e(c["alt"][lang == "en"])}" width="960" height="720" loading="lazy" decoding="async"><q lang="en"{" class=up" if c.get("bubble_at") == "top" else ""}>{e(c["bubble"])}</q></span><span>'
            f'<span class="t">{two(c["name"])}<span class="pill{" new" if c.get("new") else ""}">{w["pill"] if w else two(c["tag"])}</span></span>'
            f'<span class="can"><small>{two(("你會練習", "You’ll practise"))}</small>{two(c["can"])}</span><span class="d">{two(c["how"])}</span>{line}'
            f'</span><span class="go">{w["button"] + " →" if w else two(("免費試 →", "Try free →"))}</span></a></li>\n')


def course_list(lang, courses=None):
    cs = DATA["courses"] if courses is None else courses
    used = [s for s in DATA["subjects"] if any(c["subject"] == s for c in cs)]
    out = ""
    if len(cs) >= MANY and len(used) > 1:
        out += (f'<div class="cf" role="group" aria-label="{"按科目揀課程" if lang == "zh" else "Choose a subject"}"><button type="button" value="" aria-pressed="true">{two(("全部", "All"))}</button>'
                + "".join(f'<button type="button" value="{s}" aria-pressed="false">{two(DATA["subjects"][s])}</button>' for s in used) + "</div>\n")
    out += '<ul class="cl' + (" many" if len(cs) >= MANY else "") + '" id="cl">\n' + "".join(row(c, lang) for c in cs) + "</ul>\n"
    if len(cs) > MANY:
        out += f'<button class="cmore" id="cmore" type="button">{two(("睇晒所有課程", "Show all courses"))}</button>\n'
    return out + (JS + "\n" if len(cs) >= MANY else "")


def hub(lang):
    base = "/education/zh/topics/" if lang == "zh" else "/education/topics/"
    return '<div class="gsec sub">' + "".join(
        f'<a href="{base}{path}/"><span class="e" aria-hidden="true">{icon}</span><span><b>{two(name)}</b><i>{two(line)}</i></span></a>' for path, icon, name, line in DATA["hub"]) + "</div>"


# Runs before the card pictures start to turn: takes out films whose time is over or still to come, then, when the reader
# gets near the cards, puts the channel's newest films in front of them (our own API; seasonal titles are left out there). If the
# API does not answer, the films above stay.
FILMS_JS = """<script>(function(){var t=Date.now(),one=function(r){if(!r.querySelector(".on")&&r.firstElementChild)r.firstElementChild.classList.add("on")};
[].forEach.call(document.querySelectorAll(".rot [data-show-until]"),function(i){var r=i.parentNode;if(t<Date.parse(i.getAttribute("data-show-from"))||t>=Date.parse(i.getAttribute("data-show-until"))){r.removeChild(i);one(r)}});
var w=document.querySelector(".eco");if(!w||!window.IntersectionObserver||!window.fetch)return;
var o=new IntersectionObserver(function(s){if(!s.some(function(x){return x.isIntersecting}))return;o.disconnect();
fetch("https://api.jaemispace.com/v1/videos",{credentials:"omit"}).then(function(r){return r.ok?r.json():null}).then(function(d){[].forEach.call(w.querySelectorAll("a[href*='youtube.com/@']"),function(a){
var r=a.querySelector(".rot"),k=a.getAttribute("href").split("/@")[1],v=(d&&d.videos||[]).filter(function(x){return x.channel===k&&!x.short}).slice(0,3);if(!r||!v.length)return;
var n=v.map(function(x){var i=new Image(640,360);i.alt=a.querySelector("b").textContent+": "+x.title;i.src=x.thumb;return i});
Promise.all(n.map(function(i){return i.decode()})).then(function(){var old=[].slice.call(r.children,0,4-n.length);r.textContent="";n.concat(old).forEach(function(i,k){i.className=k?"":"on";r.appendChild(i)})}).catch(function(){})})}).catch(function(){})},{rootMargin:"600px"});o.observe(w)})()</script>"""


def film_cards(h):
    """The pictures in the YouTube cards, from "films" in courses.json. A dated one shows only between its dates."""
    for channel, films in DATA["films"].items():
        bad = dated.problems(films, f"Education home films, {channel}", 2)
        if bad:
            raise SystemExit("courses:\n  " + "\n  ".join(bad))
        first = next(f for f in films if dated.live(f))
        kept = [f for f in films if not dated.ends(f) or dated.when(f["until"]) > datetime.datetime.now(datetime.timezone.utc)]   # over = out of the page; to come = in the page, kept back by FILMS_JS
        imgs = "".join(f'<img src="{e(f["img"])}" alt="{e(f["alt"])}" width="640" height="360" loading="lazy" decoding="async"'
                       + (f' data-show-from="{e(f["from"])}" data-show-until="{e(f["until"])}"' if dated.ends(f) else "") + (" class=on" if f is first else "") + ">" for f in kept)
        h, n = re.subn(r'(<a href="https://www\.youtube\.com/' + re.escape(channel) + r'"[^>]*><span class="rot">).*?(</span>)', lambda m: m.group(1) + imgs + m.group(2), h, count=1, flags=re.S)
        if n != 1:
            raise SystemExit(f"courses: card for {channel} not found")
    if h.count("</main>") != 1:
        raise SystemExit("courses: </main> not found once")
    return h.replace("</main>", "</main>\n" + FILMS_JS)


def education_home(h, lang, courses=None):
    """h = the page after launches.education_page(): swap its course cards and hub cards for the ones above."""
    a = h.index('<a class="course"', h.index('<h2 id="course">')); b = h.index('<small class="lnote">')
    h = h[:a] + course_list(lang, courses) + h[b:]
    h = film_cards(h)
    a = h.index('<div class="gsec">'); b = h.index('<a class="gall"', a)
    h = h[:a] + hub(lang) + "\n" + h[b:]
    a = h.index('<div class="art stage">'); b = h.index("\n\n", a)
    alt = "一位戴耳筒嘅女士對住手提電腦學習，手上揭開一本書" if lang == "zh" else "A woman wearing headphones learns at her laptop with a book open in her hand"
    h = h[:a] + f'<div class="art photo"><img src="/assets/course-img/learn-at-home.webp" alt="{alt}" width="960" height="720" fetchpriority="high"></div></div></div>' + h[b:]
    # the way back to the main site, beside the logo so it also fits a small phone
    beta = '<span class="beta" title="Beta">BETA</span>\n'
    if h.count(beta) != 1:
        raise SystemExit("courses: header not found")
    h = h.replace(beta, beta + '<a class="back" href="/"><span aria-hidden="true">‹</span>&nbsp;Jaemi Space</a>\n')
    for c in reversed(DATA["courses"] if courses is None else courses):
        if promoted(c):
            h = h.replace(' <div class="slide on"', offer_slide(c, lang).replace('<div class="slide"', '<div class="slide on"', 1) + ' <div class="slide"', 1)
    if any(c.get("offer") for c in (DATA["courses"] if courses is None else courses)):
        h = h.replace("</body>", offer_script() + "\n</body>", 1)
    return h.replace("</style>", CSS + "</style>", 1)
