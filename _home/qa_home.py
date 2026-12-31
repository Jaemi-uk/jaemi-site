#!/usr/bin/env python3
"""Gates for the Jaemi Space front door (Website Bible: fundamentals, zero 404s, seasons, markets).
Run from the repo root after every build:  python3 _home/qa_home.py
Prints HOME OK, or every failure and exits 1. A failing gate means the site is wrong: fix the
data or the build, never weaken this file."""
import json, os, re, sys
from datetime import datetime, timedelta, timezone
from html.parser import HTMLParser

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = json.load(open(os.path.join(ROOT, "_home", "home.json"), encoding="utf-8"))
ORIGIN = D["site"]["origin"]
PAGES = {"/": "index.html", "/about/": "about/index.html", "/contact/": "contact/index.html",
         "/privacy/": "privacy/index.html", "/terms/": "terms/index.html"}
fails = []


def fail(page, msg):
    fails.append(f"{page}: {msg}")


class P(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.tags, self.stack, self.text, self.h = [], [], [], []
        self.in_script = self.in_style = False
        self.ld = []
        self._ld = None
        self.cur_h = None

    def handle_starttag(self, t, a):
        a = dict(a)
        self.tags.append((t, a))
        if t == "script":
            self.in_script = True
            if a.get("type") == "application/ld+json":
                self._ld = ""
        if t == "style":
            self.in_style = True
        if re.fullmatch(r"h[1-6]", t):
            self.cur_h = [int(t[1]), ""]

    def handle_endtag(self, t):
        if t == "script":
            self.in_script = False
            if self._ld is not None:
                self.ld.append(self._ld)
                self._ld = None
        if t == "style":
            self.in_style = False
        if self.cur_h and re.fullmatch(r"h[1-6]", t):
            self.h.append(tuple(self.cur_h))
            self.cur_h = None

    def handle_data(self, d):
        if self._ld is not None:
            self._ld += d
        elif not self.in_script and not self.in_style:
            self.text.append(d)
            if self.cur_h:
                self.cur_h[1] += d


def exists(path):
    """True if an internal path is a real file in the repo (a page, a folder with index.html, or a file)."""
    path = path.split("#")[0].split("?")[0]
    if not path.startswith("/"):
        return False
    local = os.path.join(ROOT, path.lstrip("/"))
    if path.endswith("/"):
        return os.path.isfile(os.path.join(local, "index.html"))
    return os.path.isfile(local)


def ids_of(rel):
    return set(re.findall(r'\sid="([^"]+)"', open(os.path.join(ROOT, rel), encoding="utf-8").read()))


titles, descs = {}, {}
for path, rel in PAGES.items():
    fp = os.path.join(ROOT, rel)
    if not os.path.isfile(fp):
        fail(path, "page missing"); continue
    src = open(fp, encoding="utf-8").read()
    p = P(); p.feed(src)
    tags = p.tags
    get = lambda tagname, **kw: [a for t, a in tags if t == tagname and all(a.get(k) == v for k, v in kw.items())]

    # html basics
    html = get("html")
    if not html or html[0].get("lang") != "en-GB": fail(path, 'html lang is not "en-GB"')
    if not get("meta", charset="utf-8"): fail(path, "no UTF-8 charset")
    if not any("width=device-width" in (a.get("content") or "") for a in get("meta", name="viewport")): fail(path, "no viewport")
    # title / description
    t = re.findall(r"<title>(.*?)</title>", src, re.S)
    if len(t) != 1: fail(path, f"{len(t)} titles")
    elif not 15 <= len(t[0]) <= 70: fail(path, f"title {len(t[0])} chars (15-70)")
    else: titles.setdefault(t[0], []).append(path)
    ds = get("meta", name="description")
    if len(ds) != 1: fail(path, f"{len(ds)} meta descriptions")
    else:
        dl = len(ds[0].get("content", ""))
        if not 50 <= dl <= 170: fail(path, f"description {dl} chars (50-170)")
        descs.setdefault(ds[0]["content"], []).append(path)
    # canonical: exactly one, absolute, on jaemispace.com, the page itself
    cs = get("link", rel="canonical")
    if len(cs) != 1 or cs[0].get("href") != ORIGIN + path: fail(path, f"canonical must be exactly {ORIGIN + path}")
    # one H1, heading order
    hs = [lvl for lvl, _ in p.h]
    if hs.count(1) != 1: fail(path, f"{hs.count(1)} H1s")
    elif hs[0] != 1: fail(path, "first heading is not the H1")
    for a, b in zip(hs, hs[1:]):
        if b > a + 1: fail(path, f"heading jumps from h{a} to h{b}"); break
    # images
    for t_, a in tags:
        if t_ == "img":
            if "alt" not in a: fail(path, f"image without alt: {a.get('src')}")
            if not (a.get("width") and a.get("height")): fail(path, f"image without width/height: {a.get('src')}")
    # Open Graph
    for prop in ("og:title", "og:description", "og:image", "og:url"):
        if not get("meta", property=prop): fail(path, f"missing {prop}")
    og = get("meta", property="og:url")
    if og and og[0].get("content") != ORIGIN + path: fail(path, "og:url is not the canonical")
    ogi = get("meta", property="og:image")
    if ogi and not exists(ogi[0]["content"].replace(ORIGIN, "")): fail(path, "og:image file missing")
    # JSON-LD
    if not p.ld: fail(path, "no structured data")
    for block in p.ld:
        try:
            j = json.loads(block)
            if j.get("@context") != "https://schema.org": fail(path, "JSON-LD without @context")
        except Exception as ex:
            fail(path, f"JSON-LD does not parse: {ex}")
    # ids, iframes, forms, buttons
    ids = [a["id"] for _, a in tags if "id" in a]
    dup = {i for i in ids if ids.count(i) > 1}
    if dup: fail(path, f"duplicate ids {dup}")
    for t_, a in tags:
        if t_ == "iframe" and not a.get("title"): fail(path, "iframe without title")
        if t_ in ("input", "select", "textarea") and a.get("type") != "hidden":
            if not a.get("id") or not re.search(rf'<label[^>]+for="{re.escape(a["id"])}"', src): fail(path, f"field without label: {a.get('name')}")
    for m in re.finditer(r"<button\b([^>]*)>(.*?)</button>", src, re.S):
        if not re.sub(r"<[^>]+>", "", m.group(2)).strip() and "aria-label" not in m.group(1): fail(path, "button without a name")
    # links: zero 404s, safe external links
    page_ids = set(ids)
    for t_, a in tags:
        if t_ != "a" or "href" not in a: continue
        h = a["href"]
        if h.startswith("mailto:"): continue
        if h.startswith("#"):
            if h[1:] not in page_ids: fail(path, f"anchor {h} has no target")
            continue
        if h.startswith("http://"): fail(path, f"insecure link {h}")
        if h.startswith("https://"):
            if h.startswith(ORIGIN): h = h[len(ORIGIN):] or "/"
            else:
                if a.get("target") == "_blank" and "noopener" not in (a.get("rel") or ""): fail(path, f"new-tab link without noopener {h}")
                continue
        if "${" in h or "{{" in h: fail(path, f"half-built link {h}")
        if not exists(h): fail(path, f"404: {h}")
        if "#" in h:
            tgt, frag = h.split("#", 1)
            rel2 = PAGES.get(tgt or path)
            if rel2 and frag not in ids_of(rel2): fail(path, f"anchor {h} has no target")
    # words that must never appear
    text = " ".join(p.text)
    low = src.lower()
    if "jaemi.uk" in low: fail(path, "mentions the old .uk address (promote jaemispace.com only)")
    course_prices = [c["offer"]["price"][1] for c in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "courses.json"), encoding="utf-8"))["courses"] if c.get("live") and c.get("offer", {}).get("promote")]
    typed = text
    for line in course_prices: typed = typed.replace(line, "")   # our own course's price line is the one price allowed here
    if re.search(r"[£$€]\s?\d", typed): fail(path, "a price typed into text (prices belong in the Robot Guide's database)")
    for w in ("lorem", "todo", "tbd", "giveaway", "kenny", "clocked out cats", "readers in the uk"):
        if re.search(rf"\b{w}\b", text, re.I): fail(path, f'outdated or placeholder word "{w}"')
    for t_, a in tags:  # referenced local assets exist
        for k in ("src", "href"):
            v = a.get(k, "")
            if t_ in ("link", "script", "img") and v.startswith("/") and not exists(v): fail(path, f"missing file {v}")

# unique titles and descriptions
for k, v in list(titles.items()) + list(descs.items()):
    if len(v) > 1: fail(",".join(v), f'shared title/description "{k[:40]}…"')

# home: the answer in the first 100 words, and seasons that never lapse or overlap
home = open(os.path.join(ROOT, "index.html"), encoding="utf-8").read()
body = re.sub(r"(?s)<script.*?</script>|<style.*?</style>|<svg.*?</svg>|<header.*?</header>", " ", home.split("<main", 1)[1])
first = " ".join(re.sub(r"<[^>]+>", " ", body).split()[:100])
if not re.search(r"Jaemi Space (is|brings)", first): fail("/", "the first 100 words do not say what Jaemi Space is")


def chain(items, name):
    items = sorted(items, key=lambda s: s["from"])
    now = datetime.now(timezone.utc)
    if datetime.fromisoformat(items[-1]["until"].replace("Z", "+00:00")) < now + timedelta(days=60):
        fail("/", f"{name}: the last one ends within 60 days; add the next one")
    for a, b in zip(items, items[1:]):
        if a["until"] != b["from"]: fail("/", f"{name}: gap or overlap between {a.get('id', a.get('title'))} and {b.get('id', b.get('title'))}")
    live = [s for s in items if datetime.fromisoformat(s["from"].replace("Z", "+00:00")) <= now < datetime.fromisoformat(s["until"].replace("Z", "+00:00"))]
    if len(live) != 1: fail("/", f"{name}: {len(live)} live right now (must be exactly 1)")
    # the HTML shows exactly the live one before any script runs
    return live


chain(D["seasons"], "seasons")
# every Jaemi TV channel has a film to play today and for the next 60 days
for c in D["channels"]:
    for d in range(0, 61, 3):
        t = datetime.now(timezone.utc) + timedelta(days=d)
        live_v = [v for v in c.get("videos", []) if (not v.get("from") or datetime.fromisoformat(v["from"].replace("Z", "+00:00")) <= t) and (not v.get("until") or t < datetime.fromisoformat(v["until"].replace("Z", "+00:00")))]
        if not live_v: fail("/", f"Jaemi TV {c['name']} has no film on day +{d}"); break
    for v in c.get("videos", []):
        if not re.fullmatch(r"[\w-]{11}", v["id"]): fail("/", f"bad film id {v['id']}")
        if v.get("thumb") and not exists(v["thumb"]): fail("/", f"film cover missing {v['thumb']}")
    if c.get("cover") and not exists(c["cover"]): fail("/", f"channel cover missing {c['cover']}")
# the hero must show at least one promotion now and for the next 60 days
now = datetime.now(timezone.utc)
def slides_live_at(t):
    n = 0
    for f in D["featured"]:
        spans = D["seasons"] if f["type"] == "season" else [f]
        n += sum(1 for s_ in spans if datetime.fromisoformat(s_["from"].replace("Z", "+00:00")) <= t < datetime.fromisoformat(s_["until"].replace("Z", "+00:00")))
    return n
for d in range(0, 61, 3):
    if slides_live_at(now + timedelta(days=d)) < 2: fail("/", f"hero has fewer than 2 promotions on day +{d}"); break
for f in D["featured"]:
    if f.get("link") and f["link"]["href"].startswith("/") and not exists(f["link"]["href"]): fail("/", f"promotion links to a missing page {f['link']['href']}")
    for ph in f.get("photos", []):
        if not exists(ph["src"]): fail("/", f"promotion photo missing {ph['src']}")
for s in D["seasons"]:
    for l in s["links"]:
        if not exists(l["href"]): fail("/", f"season {s['id']} links to a missing page {l['href']}")

# addresses written inside scripts (the Bible's qa_404 rule) must lead somewhere
js = open(os.path.join(ROOT, "assets", "home.js"), encoding="utf-8").read()
for mm in re.finditer(r'"(/[a-z0-9][a-z0-9/_.#-]*)"', js):
    if js[max(0, mm.start() - 4):mm.start()].strip().endswith("+"): continue  # tail of an outside address being joined
    m = mm.group(1)
    if not exists(m.split("#")[0] or "/"): fail("assets/home.js", f"404 inside script: {m}")

# sitemap and robots.txt
sm = open(os.path.join(ROOT, "sitemap.xml"), encoding="utf-8").read()
locs = re.findall(r"<loc>(.*?)</loc>", sm)
if sorted(locs) != sorted(ORIGIN + p for p in PAGES): fail("sitemap.xml", f"must list exactly the root pages, has {locs}")
rb = open(os.path.join(ROOT, "robots.txt"), encoding="utf-8").read()
for need in (f"Sitemap: {ORIGIN}/sitemap.xml", f"Sitemap: {ORIGIN}/robots/sitemap.xml"):
    if need not in rb: fail("robots.txt", f"missing '{need}'")
if "tylos" in rb.lower(): fail("robots.txt", "names a company page")
ll = open(os.path.join(ROOT, "llms.txt"), encoding="utf-8").read()
if "jaemi.uk" in ll: fail("llms.txt", "mentions the old .uk address")

if fails:
    print("\n".join("FAIL " + f for f in fails))
    print(f"\n{len(fails)} failure(s)")
    sys.exit(1)
print(f"HOME OK ({len(PAGES)} pages, {len(D['seasons'])} seasons, {sum(len(c.get('videos', [])) for c in D['channels'])} films, {len(D['featured'])} promotions)")
