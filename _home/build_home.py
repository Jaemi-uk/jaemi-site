#!/usr/bin/env python3
"""Build the Jaemi Space front door (jaemispace.com) from _home/home.json.

Makes: index.html, about/, contact/, privacy/, terms/, sitemap.xml (root pages),
robots.txt and llms.txt. Never touches /robots/ (the Robot Guide builds itself).

Run from the repo root:  python3 _home/build_home.py
Then always:             python3 _home/qa_home.py
New courses are promoted from _home/launches.json (only courses marked live appear here;
the unlisted preview of the rest is made by _home/build_launch_preview.py).
"""
import hashlib, html, json, os, re, sys
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HERE = os.path.join(ROOT, "_home")
sys.dont_write_bytecode = True
sys.path.insert(0, HERE)
import courses, dated, launches
LAUNCHED = launches.live_ids()
dated.check()
D = launches.home_data(json.load(open(os.path.join(HERE, "home.json"), encoding="utf-8")), LAUNCHED)
PLANETS = json.load(open(os.path.join(HERE, "planets.json"), encoding="utf-8"))   # what each planet promotes
PROMOS = courses.public_promos(PLANETS)
OFFER_JS = "\n" + courses.offer_script() if any(p and p.get("offer") for p in PROMOS.values()) else ""
S = D["site"]
ORIGIN = S["origin"]
NOW = datetime.now(timezone.utc)
VER = NOW.strftime("%Y%m%d%H%M")


def e(s):
    return html.escape(str(s), quote=True)


def absu(path):
    return path if path.startswith("http") else ORIGIN + path


def iso(s):
    return datetime.fromisoformat(s.replace("Z", "+00:00"))


def live_now(item):
    # no date = always on, the same as home.js reads it
    return iso(item.get("from") or "2000-01-01T00:00:00Z") <= NOW < iso(item.get("until") or "2099-01-01T00:00:00Z")


def ext_attrs(href):
    return ' target="_blank" rel="noopener"' if href.startswith("http") else ""


# ---------------------------------------------------------------- icons
ICONS = {
    "tag": '<path d="M3 12V4h8l10 10-8 8L3 12Z"/><circle cx="7.5" cy="8.5" r="1.6"/>',
    "globe": '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 3 2.6 15 0 18M12 3c-2.6 3-2.6 15 0 18"/>',
    "news": '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9h10M7 13h10M7 17h6"/>',
    "shield": '<path d="M12 3 4 6v6c0 4.5 3.4 8 8 9 4.6-1 8-4.5 8-9V6l-8-3Z"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
    "robot": '<rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 4v4M9 13h.01M15 13h.01M9 16.5h6M3 12v3M21 12v3"/>',
    "cap": '<path d="M2 9l10-5 10 5-10 5-10-5Z"/><path d="M6 11v5c3 2 9 2 12 0v-5M22 9v6"/>',
    "play": '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10 9v6l5-3-5-3Z"/>',
    "arrow": '<path d="M5 12h14M13 6l6 6-6 6"/>',
    "ext": '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
    "mail": '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
    "check": '<path d="m5 12 4.5 4.5L19 7"/>',
    "gift": '<rect x="3" y="9" width="18" height="12" rx="2"/><path d="M3 13h18M12 9v12M12 9c-2-5-7-4-6-1 1 2 6 1 6 1Zm0 0c2-5 7-4 6-1-1 2-6 1-6 1Z"/>',
    "spark": '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18"/>',
    "bag": '<path d="M5 8h14l-1 12H6L5 8Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
}


def icon(name, cls="ic"):
    return f'<svg class="{cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">{ICONS[name]}</svg>'


JAMCAT = """<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">
<defs><linearGradient id="jc-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#00E5FF"/><stop offset="1" stop-color="#3D7BFF"/></linearGradient></defs>
<symbol id="jamcat" viewBox="0 0 64 64"><path d="M11 24 13 4 27 15Z" fill="url(#jc-g)"/><path d="M53 24 51 4 37 15Z" fill="url(#jc-g)"/><path d="M15.5 17 16.5 9 22.5 14Z" fill="#0B0F17" opacity=".35"/><path d="M48.5 17 47.5 9 41.5 14Z" fill="#0B0F17" opacity=".35"/><rect x="7" y="13" width="50" height="45" rx="17" fill="url(#jc-g)"/><rect x="14" y="26" width="36" height="17" rx="8.5" fill="#0B0F17"/><circle cx="24.5" cy="34.5" r="4.2" fill="#FFD400"/><circle cx="39.5" cy="34.5" r="4.2" fill="#FFD400"/><circle cx="25.8" cy="33.2" r="1.3" fill="#fff"/><circle cx="40.8" cy="33.2" r="1.3" fill="#fff"/><path d="M28.5 48.5q3.5 2.6 7 0" stroke="#0B0F17" stroke-width="2.4" fill="none" stroke-linecap="round"/><path d="M8 45h7M8 50h6M56 45h-7M56 50h-6" stroke="#0B0F17" stroke-width="2" stroke-linecap="round" opacity=".55"/></symbol>
</svg>"""


# ---------------------------------------------------------------- shared schema
def org():
    return {
        "@type": "Organization",
        "@id": ORIGIN + "/#org",
        "name": S["name"],
        "legalName": D["company"].get("legal_name") or S["name"],
        "alternateName": ["JaemiSpace", "Jaemispace", "jaemispace.com"],
        "url": ORIGIN + "/",
        "logo": ORIGIN + "/robots/assets/icon-512.png",
        "email": S["email"],
        "description": D["home"]["lead"],
        "founder": {"@type": "Person", "@id": ORIGIN + "/#jaemi", "name": S["author"], "alternateName": "Jaemi", "url": absu(S["author_url"])},
        "address": {"@type": "PostalAddress", "addressCountry": "GB"},
        "contactPoint": {"@type": "ContactPoint", "contactType": "customer support", "email": S["email"], "url": ORIGIN + "/contact/", "availableLanguage": ["English"]},
        "sameAs": S["same_as"],
    }


def website():
    return {"@type": "WebSite", "@id": ORIGIN + "/#website", "name": S["name"], "alternateName": "JaemiSpace", "url": ORIGIN + "/", "publisher": {"@id": ORIGIN + "/#org"}, "inLanguage": "en-GB"}


def crumbs(name, path):
    return {"@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": 1, "name": S["name"], "item": ORIGIN + "/"},
        {"@type": "ListItem", "position": 2, "name": name, "item": ORIGIN + path}]}


# ---------------------------------------------------------------- page shell
def shell(path, title, desc, body, graph, page_class=""):
    canon = ORIGIN + path
    ld = json.dumps({"@context": "https://schema.org", "@graph": graph}, ensure_ascii=False).replace("</", "<\\/")
    nav = "".join(
        f'<a href="{e(n["href"])}"{" aria-current=\"page\"" if n["href"] == path else ""}>{e(n["label"])}</a>' for n in D["nav"])
    return f"""<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{e(title)}</title>
<meta name="description" content="{e(desc)}">
<link rel="canonical" href="{e(canon)}">
<meta name="robots" content="index,follow,max-image-preview:large">
<meta name="author" content="{e(S['author'])}">
<meta name="theme-color" content="#0B0F17">
<meta name="referrer" content="strict-origin-when-cross-origin">
<meta property="og:type" content="website">
<meta property="og:site_name" content="{e(S['name'])}">
<meta property="og:locale" content="en_GB">
<meta property="og:url" content="{e(canon)}">
<meta property="og:title" content="{e(title)}">
<meta property="og:description" content="{e(desc)}">
<meta property="og:image" content="{e(absu(S['og_image']))}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="{e(S['og_image_alt'])}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{e(title)}">
<meta name="twitter:description" content="{e(desc)}">
<meta name="twitter:image" content="{e(absu(S['og_image']))}">
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/robots/assets/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Poppins:wght@600;700;800&amp;family=Inter:wght@400;600;700&amp;display=swap" media="print" onload="this.media='all'">
<noscript><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Poppins:wght@600;700;800&amp;family=Inter:wght@400;600;700&amp;display=swap"></noscript>
<link rel="stylesheet" href="/assets/home.css?v={VER}">
<script>document.documentElement.classList.add("js")</script>
<script type="application/ld+json">{ld}</script>
</head>
<body class="{page_class}">
{JAMCAT}
<a class="skip" href="#main">Skip to content</a>
{courses.strip() if path == "/" else ""}<header class="top">
  <div class="wrap top-in">
    <a class="logo" href="/" aria-label="Jaemi Space home"><svg class="logo-mark" aria-hidden="true" focusable="false"><use href="#jamcat"/></svg><span class="wm"><b>Jaemi</b> Space</span></a>
    <nav class="nav" id="nav" aria-label="Main">{nav}<a class="nav-cta-m" href="{e(D['header_cta']['href'])}">{e(D['header_cta']['label'])}</a></nav>
    <div class="top-right"><button class="jc-btn" id="jc-btn" type="button" aria-label="Chat with Jamcat, our robot cat" aria-expanded="false" aria-controls="jc-chat"><svg aria-hidden="true" focusable="false"><use href="#jamcat"/></svg></button>{member_slot()}<button class="menu-btn" type="button" aria-controls="nav" aria-expanded="false" aria-label="Open menu"><span></span><span></span><span></span></button></div>
  </div>
</header>
<main id="main">
{body}
</main>
{footer()}
{jamcat_widget()}
<script src="/assets/home.js?v={VER}" defer></script>{OFFER_JS}
</body>
</html>
"""


def member_slot():
    """Top-right slot for Jaemi Member. Reserved now; shown only when site.member.show is true and it has an address."""
    m = S.get("member", {})
    if m.get("show") and m.get("href"):
        return f'<a class="btn btn-sm btn-member top-cta" href="{e(m["href"])}">{e(m["label"])}</a>'
    return f'<a class="btn btn-primary btn-sm top-cta" href="{e(D["header_cta"]["href"])}">{e(D["header_cta"]["label"])}</a><!-- member-slot: Jaemi Member (log in / register) goes here when site.member.show is true -->'


def jamcat_widget():
    J = D["jamcat"]
    chips = "".join(f'<button type="button" class="jc-chip" data-ask="{e(c)}">{e(c)}</button>' for c in J["chips"])
    extra = f' data-extra="{e(json.dumps(J["extra"], ensure_ascii=False))}"' if J.get("extra") else ""
    return f"""<div class="jc" id="jc"{extra}>
  <p class="jc-bubble" id="jc-bubble" hidden>{e(J['hello'])}</p>
  <section class="jc-chat" id="jc-chat" aria-labelledby="jc-title" hidden data-intro="{e(J['intro'])}">
    <div class="jc-head"><svg class="jc-face" aria-hidden="true" focusable="false"><use href="#jamcat"/></svg><div><h2 id="jc-title">Jamcat</h2><p>Robot guide · basic mode</p></div><button class="jc-x" id="jc-x" type="button" aria-label="Close chat">×</button></div>
    <div class="jc-log" id="jc-log" aria-live="polite"></div>
    <div class="jc-chips">{chips}</div>
    <form class="jc-form" id="jc-form"><label class="sr" for="jc-input">Ask Jamcat a question</label><input id="jc-input" name="q" type="text" maxlength="300" autocomplete="off" placeholder="Ask me anything…"><button type="submit" class="btn btn-sm btn-primary">Send</button></form>
    <p class="jc-note">Jamcat answers from a short list on your device and sends nothing anywhere. Please don't share personal details.</p>
  </section>
</div>"""


def footer():
    co = D["company"]
    courses = "".join(f'<li><a href="{e(c["href"])}">{e(c["label"])}</a></li>' for c in D.get("footer_courses", []))
    ch = "".join(f'<li><a href="{e(c["href"])}" target="_blank" rel="noopener">{e(c["name"])}</a></li>' for c in D["channels"])
    # The company number is shown only in small print on /company/ (Jaemi, 31 Dec 2026), never in the footer.
    return f"""<footer class="foot">
  <div class="wrap foot-grid">
    <div class="foot-about">
      <a class="logo" href="/" aria-label="Jaemi Space home"><svg class="logo-mark" aria-hidden="true" focusable="false"><use href="#jamcat"/></svg><span class="wm"><b>Jaemi</b> Space</span></a>
      <p class="foot-tag">Making the future fun.</p>
      <p><a href="mailto:{e(S['email'])}">{e(S['email'])}</a></p>
    </div>
    <div><h2 class="foot-h">Company</h2><ul>
      <li><a href="/about/">About us</a></li><li><a href="/about/#our-mission">Our mission</a></li>
      <li><a href="/contact/?topic=Brand%20or%20shop#message">Work with us</a></li><li><a href="/contact/">Contact</a></li></ul></div>
    <div><h2 class="foot-h">Explore</h2><ul>
      <li><a href="/robots/">Jaemi Robot Guide</a></li><li><a href="/robots/academy/">Robot Academy</a></li>
      <li><a href="/education/">Jaemi Education</a></li>{courses}<li><a href="/#tv">Jaemi TV</a></li></ul></div>
    <div><h2 class="foot-h">Legal</h2><ul>
      <li><a href="/privacy/">Privacy</a></li><li><a href="/terms/">Terms of use</a></li>
      <li><a href="/about/#how-we-make-money">Affiliate disclosure</a></li><li><a href="/company/">Company information</a></li></ul></div>
    <div><h2 class="foot-h">Follow</h2><ul>{ch}
      <li><a href="https://www.tiktok.com/@minoainews" target="_blank" rel="noopener">TikTok</a></li>
      <li><a href="https://www.pinterest.com/jaemirobotguide/" target="_blank" rel="noopener">Pinterest</a></li></ul></div>
  </div>
  <div class="wrap foot-base">
    <div>
      <p>© {NOW.year} {e(co.get("legal_name") or S["name"])}. {e(D.get('footer_copy', 'All rights reserved.'))}</p>
      <p>Some shop links are affiliate links: if you buy, we may earn a small commission at no extra cost to you. As an Amazon Associate we earn from qualifying purchases. {'' if LAUNCHED else e(S['meaning']) + ' '}Jamcat is an original character. All other trademarks belong to their owners.</p>
    </div>
    <button class="totop" type="button" data-top>↑ Top</button>
  </div>
</footer>"""


# ---------------------------------------------------------------- home page blocks
def region(market):
    """Marks a link made for one market, so home.js can leave it out for visitors elsewhere (from the first course launch on)."""
    return f' data-region="{market}"' if LAUNCHED and market in ("UK", "US", "EU") else ""


def label_market(label):
    return label[-3:-1] if label.endswith(("(UK)", "(US)", "(EU)")) else ""


def slides():
    """Hero promotions, top of the page. Each slide shows and hides by its own dates (UK time).
    The season slide comes from the seasons list. Change the order in home.json 'featured'."""
    out = []
    first_live = [True]
    for f in D["featured"]:
        if f.get("title") in [t for i, ts in PLANETS["not_twice"].items() if PROMOS.get(i) for t in ts]:
            continue
        items = []
        if f["type"] == "season":
            for s_ in D["seasons"]:
                items.append(dict(from_=s_["from"], until=s_["until"], kicker=s_["kicker"], title=s_["title"], text=s_["text"],
                                  links=s_["links"], art=f.get("art"), photos=f.get("photos"), accent=f["accent"]))
        else:
            items.append(dict(from_=f["from"], until=f["until"], kicker=f["kicker"], title=f["title"], text=f["text"],
                              links=[f["link"]], art=f.get("art"), photos=f.get("photos"), attrs=f.get("attrs", ""), after=f.get("after", ""),
                              video=f.get("video"), thumb=f.get("thumb"), accent=f["accent"]))
        for it in items:
            hidden = "" if live_now({"from": it["from_"], "until": it["until"]}) else " hidden"
            lazy = "" if (not hidden and first_live[0]) else ' loading="lazy"'
            if not hidden: first_live[0] = False
            if it.get("photos"):
                art = '<div class="stack n' + str(len(it["photos"])) + '">' + "".join(
                    f'<figure class="snap{" wide" if ph.get("wide") else ""}"><img src="{e(ph["src"])}" alt="{e(ph["alt"])}" width="{ph["w"]}" height="{ph["h"]}"{lazy} decoding="async"></figure>' for ph in it["photos"]) + '</div>'
            elif it.get("video"):
                art = (f'<button class="slide-film" type="button" data-play-yt="{e(it["video"])}" data-title="{e(it["title"])}" aria-label="Play {e(it["title"])} here"><img src="{e(it.get("thumb") or ("https://i.ytimg.com/vi/" + it["video"] + "/hqdefault.jpg"))}" alt="{e(it["title"])}, a film on Jaemi TV" width="960" height="539"{lazy} decoding="async">'
                       '<span class="feat-play" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7L8 5Z"/></svg></span></button>')
            else:
                art = f'<div class="slide-orb">{icon(it["art"] or "spark", "ic slide-ic")}</div>'
            links = "".join(
                (f'<a class="btn {"btn-primary" if i == 0 else "btn-ghost"}" href="{e(l["href"])}" data-play-yt="{e(it["video"])}" data-title="{e(it["title"])}">{e(l["label"])}</a>'
                 if it.get("video") and "youtube.com" in l["href"] else
                 f'<a class="btn {"btn-primary" if i == 0 else "btn-ghost"}" href="{e(l["href"])}"{region(label_market(l["label"]))}>{e(l["label"])}</a>')
                for i, l in enumerate(it["links"]))
            out.append(f"""<article class="slide" role="group" aria-roledescription="slide" style="--accent:var(--{e(it['accent'])})" data-show-from="{e(it['from_'])}" data-show-until="{e(it['until'])}"{hidden}{it.get('attrs', '')}>
          <div class="slide-body"><span class="slide-kicker">{e(it['kicker'])}</span><h2 class="slide-title">{e(it['title'])}</h2><p>{e(it['text'])}</p>{it.get('after', '')}<p class="slide-links">{links}</p></div>
          <div class="slide-art">{art}</div>
        </article>""")
    return "\n".join(out)


def tabs():
    """One named button for each promotion, so none of them has to be waited for (from the first course launch on)."""
    names = [f["tab"] for f in D["featured"] if f.get("tab")]
    return "" if not names else '<div class="feat-tabs" role="group" aria-label="Choose what to see">' + "".join(
        f'<button type="button" data-go="{n}" aria-pressed="{"true" if n == 0 else "false"}">{e(t)}</button>' for n, t in enumerate(names)) + "</div>"


def promo_panel():
    """The promotions and their buttons. With named buttons (from the first course launch on) the buttons come first, so a
    phone visitor sees every choice before the tall slide; without them the dots and arrows stay underneath."""
    track = f'''      <div class="feat-track" tabindex="0" aria-label="What's on now, scroll sideways">{slides()}</div>'''
    names = tabs()
    ctl = {k: f'<button class="fbtn" type="button" data-feat="{k}" aria-label="{label}"{extra}>{sign}</button>' for k, label, extra, sign in (
        ("prev", "Previous", "", "‹"), ("pause", "Pause rotation", ' aria-pressed="false"', "❚❚"), ("next", "Next", "", "›"))}
    if names:
        return f'''      <div class="feat-bar">{names}<div class="feat-dots" aria-hidden="true"></div>
        <div class="feat-ctl">{ctl["pause"]}</div></div>
''' + track
    return track + f'''
      <div class="feat-bar"><div class="feat-dots" aria-hidden="true"></div>
        <div class="feat-ctl">{ctl["prev"]}{ctl["pause"]}{ctl["next"]}</div></div>'''


def stars(n, w, h, seed):
    import random
    r = random.Random(seed)
    return "".join(f'<circle cx="{r.randint(2, w - 2)}" cy="{r.randint(2, h - 2)}" r="{r.choice([0.6, 0.8, 1.1, 1.5])}" opacity="{r.choice([0.3, 0.5, 0.7, 0.95])}"/>' for _ in range(n))


def planet_promo(sp):
    """The one promotion on a planet's card (_home/planets.json): picture, name, one line, one button. Same layout for every planet."""
    p = PROMOS.get(sp["id"])
    if not p:
        return None
    attrs, price, kicker = "", "", e(p["badge"])
    if p.get("by_country"):
        # Without a known country the card shows the 'other' robot and no price; home.js swaps in the visitor's own.
        R = launches.ROBOTS
        r = R["items"][R["other"]["robot"]]
        p = dict(p, title=r["title"], text=r["text"], href=r["url"], img=r["img"], w=r["w"], h=r["h"], img_alt=r["img_alt"])
        data = json.dumps({k: R[k] for k in ("names", "items", "picks", "other")}, ensure_ascii=False, separators=(",", ":"))
        attrs, price = f' id="robot-pick" data-robots="{e(data)}"', '<p class="slide-price" data-r="price" hidden></p>'
    w = p.get("offer")
    lead, link, button, badge = e(p["text"]), f'href="{e(p["href"])}"', e(p["button"]), e(p["badge"])
    if w:
        kicker, badge, link, button, lead = w["pill"], w["pill"], w["link"], w["button"], lead
        c = next(c for c in courses.DATA["courses"] if c["id"] == p["course"])
        if courses.promoted(c):
            price = f'<p class="offer-price" data-offer="{e(c["id"])}" data-when="open"><b>{e(c["offer"]["price"][1])}</b>{courses.left_badge(c, "en", "oleft")}</p>'
    bubble = f'<q>{e(p["bubble"])}</q>' if p.get("bubble") else ""
    where = ""
    if p.get("by_country"):
        names = sorted(((k, v) for k, v in R["names"].items() if k not in ("UK", "US")), key=lambda x: x[1])
        opts = "".join(f'<option value="{k}">{e(v)}</option>' for k, v in [("UK", "United Kingdom"), ("US", "United States")] + names)
        where = f'<label class="where" for="country">Shops in <select id="country" autocomplete="off">{opts}<option value="EU">Elsewhere in Europe</option><option value="XX" selected>Somewhere else</option></select></label>'
    also = "".join(f'<li><a href="{e(a["href"])}">{e(a["label"])}{" <span class=mk>" + e(a["tag"]) + "</span>" if a.get("tag") else ""}</a></li>' for a in p.get("also", []))
    cls = "pcard-photo promo" + (" cover" if p["w"] > p["h"] else "")
    return dict(attrs=attrs, badge=badge, also=also, body=f'''<div class="{cls}"><img data-r="img" src="{e(p["img"])}" alt="{e(p["img_alt"])}" width="{p["w"]}" height="{p["h"]}" loading="lazy" decoding="async">{bubble}</div>
            <div class="promo-row"><span class="promo-tag" data-r="kicker">{kicker}</span>{where}</div><h3 data-r="title">{e(p["title"])}</h3><p class="pcard-lead" data-r="text">{lead}</p>{price}''',
                cta=f'''<p class="pcard-go"><a class="btn btn-primary" data-r="link" {link}>{button}</a><a class="btn btn-ghost" href="{e(sp["href"])}">{e(p["home_button"])}</a></p>''')


def universe():
    """'What we do': the Jaemi Space universe. Planets are buttons; hovering, focusing or tapping one
    shows its card. Every card is in the HTML, so Google and AI tools read all four."""
    planets, cards = "", ""
    for i, sp in enumerate(D["spaces"]):
        promo = planet_promo(sp)
        on = sp["id"] == PLANETS["open"] if PROMOS.get(PLANETS["open"]) else i == 0
        badge = f'<span class="planet-new">{promo["badge"]}</span>' if promo else f'<small>{e(sp["status"])}</small>'
        planets += (f'<button class="planet planet-{e(sp["id"])}" type="button" data-planet="{e(sp["id"])}" aria-controls="card-{e(sp["id"])}" aria-pressed="{"true" if on else "false"}" style="--accent:var(--{e(sp["accent"])})">'
                    f'<span class="planet-ball">{icon(sp["icon"], "ic planet-ic")}</span>'
                    f'<span class="planet-label">{e(sp["name"].replace("Jaemi ", ""))}{badge}</span></button>')
        live = sp["tone"] == "live"
        if sp["href"]:
            cta = f'<a class="btn btn-primary" href="{e(sp["href"])}">{e(sp["cta"])}{icon("arrow", "ic ic-sm")}</a>'
        else:
            cta = f'<span class="soon-note">{e(sp["cta"])}</span>'
        ph = sp.get("photo") or {}
        if ph.get("yt"):
            photo = f'<div class="pcard-photo pcard-film"><img src="https://i.ytimg.com/vi/{e(ph["yt"])}/hqdefault.jpg" alt="{e(ph["alt"])}" width="480" height="360" loading="lazy" decoding="async"></div>'
        elif ph:
            photo = f'<div class="pcard-photo{" cover" if ph.get("cover") else ""}"><img src="{e(ph["src"])}" alt="{e(ph["alt"])}" width="{ph["w"]}" height="{ph["h"]}" loading="lazy" decoding="async"></div>'
        else:
            photo = ""
        pop = ""
        if sp.get("popular"):
            pop = '<ul class="pcard-pop">' + "".join(
                f'<li{region(g["market"])}><a href="{e(g["href"])}">{e(g["label"])}{(" <span class=mk>" + e(g["market"]) + "</span>") if g["market"] else ""}</a></li>' for g in sp["popular"]) + "</ul>"
        if promo:
            links = pop.replace('<ul class="pcard-pop">', "").replace("</ul>", "") if promo["attrs"] else ""
            cards += f"""<article class="pcard has-promo{' is-on' if on else ''}" id="card-{e(sp['id'])}" style="--accent:var(--{e(sp['accent'])})"><div{promo["attrs"]}>
            <div class="pcard-top">{icon(sp['icon'], 'ic pcard-ic')}<b>{e(sp['name'])}</b><span class="pill {'pill-live' if live else 'pill-soon'}">{e(sp['status'])}</span></div>
            {promo["body"]}{promo["cta"]}<ul class="pcard-pop">{promo["also"]}{links}</ul>
          </div></article>"""
            continue
        cards += f"""<article class="pcard{' is-on' if on else ''}" id="card-{e(sp['id'])}" style="--accent:var(--{e(sp['accent'])})">
            <div class="pcard-top">{icon(sp['icon'], 'ic pcard-ic')}<span class="pill {'pill-live' if live else 'pill-soon'}">{e(sp['status'])}</span></div>
            {photo}<h3>{e(sp['name'])}</h3><p class="pcard-lead">{e(sp['text'])}</p><p>{e(sp['more'])}</p>{pop}{cta}
          </article>"""
    return f"""<div class="uni">
      <div class="orbit" role="group" aria-label="Choose a space">
        <svg class="orbit-bg" viewBox="0 0 600 560" aria-hidden="true" focusable="false">
          <defs>
            <radialGradient id="neb1" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#7B5CFF" stop-opacity=".55"/><stop offset=".6" stop-color="#3D7BFF" stop-opacity=".12"/><stop offset="1" stop-color="#3D7BFF" stop-opacity="0"/></radialGradient>
            <radialGradient id="neb2" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#00E5FF" stop-opacity=".5"/><stop offset="1" stop-color="#00E5FF" stop-opacity="0"/></radialGradient>
            <radialGradient id="neb3" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#FF4FD8" stop-opacity=".32"/><stop offset="1" stop-color="#FF4FD8" stop-opacity="0"/></radialGradient>
          </defs>
          <circle cx="300" cy="280" r="275" fill="url(#neb1)"/><circle cx="460" cy="420" r="170" fill="url(#neb3)"/><circle cx="300" cy="280" r="125" fill="url(#neb2)"/>
          <g fill="#fff">{stars(80, 600, 560, 7)}</g>
          <g fill="none" stroke="#9DB8FF" stroke-opacity=".3" stroke-width="1.4"><ellipse cx="300" cy="280" rx="255" ry="122" transform="rotate(-18 300 280)"/><ellipse cx="300" cy="280" rx="192" ry="208" stroke-dasharray="3 8"/></g>
        </svg>
        <span class="orbit-sun" aria-hidden="true"><svg class="orbit-cat"><use href="#jamcat"/></svg></span>
        {planets}
      </div>
      <div class="pcards" aria-live="polite">{cards}</div>
    </div>"""


def tv_set():
    """Jaemi TV: a TV with antennas, a screen and real buttons. Channel buttons switch channels;
    a channel with films plays them here, one with none yet shows its YouTube page."""
    chans = D["channels"]
    btns, info = "", ""
    for i, c in enumerate(chans):
        on = i == D.get("tv_default", 0)
        data_v = e(json.dumps([{"id": v["id"], "title": v["title"], "from": v.get("from", ""), "until": v.get("until", ""), "thumb": v.get("thumb", "")} for v in c.get("videos", [])]))
        btns += (f'<button class="ch" type="button" data-ch="{i}" data-videos="{data_v}" data-cover="{e(c.get("cover", ""))}" data-key="{e(c["href"].split("/@")[-1])}" data-name="{e(c["name"])}" data-href="{e(c["href"])}" data-sub="{e(c["sub"])}" aria-pressed="{"true" if on else "false"}" style="--accent:var(--{e(c["accent"])})">'
                 f'<b>CH{i + 1}</b><span>{e(c["short"])}</span></button>')
        info += f'<li class="chan" style="--accent:var(--{e(c["accent"])})"><span class="chan-dot" aria-hidden="true">{icon("play", "ic")}</span><div><h3>{e(c["name"])}</h3><p>{e(c["text"])}</p></div><p class="chan-btns"><a class="btn btn-sm btn-ghost" href="{e(c["href"])}" data-tune="{i}" aria-label="Watch {e(c["name"])} on Jaemi TV">▶ Watch here</a><a class="btn btn-sm btn-sub" href="{e(c["sub"])}" target="_blank" rel="noopener" aria-label="Subscribe to {e(c["name"])} on YouTube">Subscribe</a></p></li>'
    first = chans[D.get("tv_default", 0)]
    fv = next((v for v in first.get("videos", []) if live_now(v)), None)
    cov = (fv or {}).get("thumb") or first.get("cover", "")
    shot = f'<img src="{e(cov)}" alt="{e(fv["title"] if fv else first["name"])}, now on Jaemi TV" width="960" height="539" loading="lazy" decoding="async">' if cov else ""
    now = fv["title"] if fv else first["name"] + ": newest films"
    return f"""<div class="tvset">
        <div class="tv-antennas" aria-hidden="true"><i></i><i></i></div>
        <div class="tv-body">
          <div class="tv-screen" id="tv-screen">
            <button class="tv-start" type="button" id="tv-start" aria-label="Play {e(now)}">{shot}<span class="tv-scan" aria-hidden="true"></span><span class="tv-btn" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7L8 5Z"/></svg></span></button>
          </div>
          <div class="tv-panel">
            <div class="tv-now"><span class="onair"><i aria-hidden="true"></i>On air</span><span id="tv-now">{e(now)}</span></div>
            <div class="tv-remote" role="group" aria-label="TV buttons">
              <button type="button" data-tv="back" aria-label="Back 10 seconds" disabled>«10</button>
              <button type="button" data-tv="play" class="tv-big" aria-label="Play">▶</button>
              <button type="button" data-tv="fwd" aria-label="Forward 10 seconds" disabled>10»</button>
              <button type="button" data-tv="mute" aria-label="Mute" disabled>🔊</button>
              <button type="button" data-tv="full" aria-label="Full screen" disabled>⛶</button>
            </div>
            <div class="tv-chs" role="group" aria-label="Channels">{btns}</div>
          </div>
        </div>
        <div class="tv-stand" aria-hidden="true"></div>
      </div>
      <ul class="chans">{info}</ul>"""


def cue():
    """A small link in the first screen to a planet with news: it only opens that planet, it is not a second promotion."""
    for i, p in PROMOS.items():
        if p and p.get("cue"):
            return f'<a class="cue" href="#card-{e(i)}">{e(p["cue"])}<span aria-hidden="true"> ↓</span></a>'
    return ""


def answers():
    """The questions, with the answers that change while the planets promote a course."""
    p, new = PROMOS.get("education"), {}
    if p:
        new.update(PLANETS["answers"])
        if p.get("selling"):
            new.update(PLANETS["answers_when_selling"])
    return [dict(f, a=new.get(f["q"], f["a"])) for f in D["faq"]]


def home():
    H = D["home"]
    guides = ""
    for g in D["guides"]:
        mk = f' <span class="mk">{e(g["market"])}</span>' if g["market"] else ""
        guides += f'<li{region(g["market"])}><a class="chip" href="{e(g["href"])}">{e(g["label"])}{mk}</a></li>'
    faq = "".join(
        f'<details class="qa"><summary><h3>{e(f["q"])}</h3></summary><p>{e(f["a"])}'
        + (f' <a href="{e(f["link"]["href"])}">{e(f["link"]["label"])}</a>' if f.get("link") else "") + "</p></details>"
        for f in answers())
    M = D["mission"]
    values = "".join(f'<li class="val">{icon(v["icon"], "ic val-ic")}<h3>{e(v["title"])}</h3><p>{e(v["text"])}</p></li>' for v in M["values"])
    ticker = "".join(f"<span>{e(t)}</span>" for t in H["ticker"])
    F = D["founder"]
    C = D["cta"]

    body = f"""
<section class="hero" aria-labelledby="h1">
  <div class="aurora" aria-hidden="true"></div>
  <svg class="starfield" viewBox="0 0 1440 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false"><g fill="#fff">{stars(150, 1440, 800, 3)}</g></svg>
  <div class="wrap hero-grid">
    <div class="hero-title">
      <span class="kicker">{e(H['kicker'])}</span>
      <h1 id="h1"><span class="h1-brand">{e(H['h1_brand'])}</span> <span class="grad">{e(H['h1_rest'])}</span></h1>
      <p class="lead">{e(H['lead'])}</p>{cue()}
    </div>
    <div class="hero-promo" aria-roledescription="carousel" aria-label="What's on now">
{promo_panel()}
    </div>
    <div class="hero-copy">
      <p class="hero-btns"><a class="btn btn-primary" href="{e(H['cta_primary']['href'])}">{e(H['cta_primary']['label'])}{icon('arrow', 'ic ic-sm')}</a> <a class="btn btn-ghost" href="{e(H['cta_secondary']['href'])}">{icon('play', 'ic ic-sm')}{e(H['cta_secondary']['label'])}</a></p>
    </div>
  </div>
  <div class="ticker" aria-hidden="true"><div class="ticker-in">{ticker}{ticker}</div></div>
</section>

<section class="sec space-sec" id="spaces" aria-labelledby="spaces-h">
  <div class="wrap">
    <span class="kicker">The Jaemi universe</span>
    <h2 id="spaces-h" class="sec-title">{e(D['spaces_title'])}</h2>
    <p class="lead">{e(D['spaces_lead'])}</p>
    {universe()}
  </div>
</section>

<section class="mission" id="mission" aria-labelledby="mission-h">
  <div class="wrap">
    <span class="kicker kicker-dark">{e(M['kicker'])}</span>
    <h2 id="mission-h" class="mission-h">{e(M['statement'])}</h2>
    <p class="mission-p">{e(M['text'])}</p>
    <ul class="vals{" v3" if len(M["values"]) == 3 else ""}">{values}</ul>
  </div>
</section>

<section class="sec tvband" id="tv" aria-labelledby="tv-h">
  <div class="wrap">
    <div class="tv-head"><h2 id="tv-h">{e(D['watch_title'])}</h2><p>{e(D['tv_note'])}</p></div>
    <div class="tv-grid">{tv_set()}</div>
  </div>
</section>

<section class="sec" aria-labelledby="founder-h">
  <div class="wrap">
    <div class="founder">
      <svg class="founder-cat" aria-hidden="true" focusable="false"><use href="#jamcat"/></svg>
      <div><span class="kicker">{e(F['kicker'])}</span><h2 id="founder-h">{e(F['title'])}</h2><p>{e(F['text'])}</p><a class="btn btn-sm btn-ghost" href="{e(F['link']['href'])}">{e(F['link']['label'])}</a></div>
    </div>
  </div>
</section>

<section class="sec" id="faq" aria-labelledby="faq-h">
  <div class="wrap narrow">
    <h2 id="faq-h" class="sec-title">{e(D['faq_title'])}</h2>
    {faq}
  </div>
</section>

<section class="ctaband" aria-labelledby="cta-h">
  <div class="wrap center">
    <h2 id="cta-h">{e(C['title'])}</h2>
    <p>{e(C['text'])}</p>
    <p class="hero-btns center"><a class="btn btn-dark" href="{e(C['primary']['href'])}">{e(C['primary']['label'])}{icon('arrow', 'ic ic-sm')}</a> <a class="btn btn-onlight" href="{e(C['secondary']['href'])}">{e(C['secondary']['label'])}</a></p>
  </div>
</section>"""

    faq_ld = {"@type": "FAQPage", "@id": ORIGIN + "/#faq", "mainEntity": [
        {"@type": "Question", "name": f["q"], "acceptedAnswer": {"@type": "Answer", "text": f["a"]}} for f in answers()]}
    page = {"@type": "WebPage", "@id": ORIGIN + "/#webpage", "url": ORIGIN + "/", "name": H["title"], "description": H["description"],
            "isPartOf": {"@id": ORIGIN + "/#website"}, "about": {"@id": ORIGIN + "/#org"}, "inLanguage": "en-GB",
            "primaryImageOfPage": {"@type": "ImageObject", "url": absu(S["og_image"])}}
    return shell("/", H["title"], H["description"], body, [org(), website(), page, faq_ld], "is-home")


# ---------------------------------------------------------------- inner pages
def article_page(key, path, kind):
    P = D[key]
    secs = ""
    for s in P["sections"]:
        ps = "".join(f"<p>{e(p)}</p>" for p in s["p"])
        link = f'<p><a href="{e(s["link"]["href"])}">{e(s["link"]["label"])}</a></p>' if s.get("link") else ""
        sid = re.sub(r"[^a-z0-9]+", "-", s["h"].lower()).strip("-")
        secs += f"<section class=\"prose-sec\" id=\"{sid}\"><h2>{e(s['h'])}</h2>{ps}{link}</section>"
    upd = f'<p class="updated">Last updated {e(P["updated"])}.</p>' if P.get("updated") else ""
    lead = f'<p class="lead">{e(P["lead"])}</p>' if P.get("lead") else ""
    body = f"""
<section class="page-head">
  <div class="wrap narrow">
    <nav class="crumbs" aria-label="Breadcrumb"><a href="/">Jaemi Space</a> <span aria-hidden="true">›</span> <span aria-current="page">{e(P['h1'])}</span></nav>
    <h1>{e(P['h1'])}</h1>
    {lead}{upd}
  </div>
</section>
<section class="sec sec-tight">
  <div class="wrap narrow prose">{secs}
    <p class="byline">By <a href="{e(S['author_url'])}">{e(S['author'])}</a> · <a href="mailto:{e(S['email'])}">{e(S['email'])}</a></p>
  </div>
</section>"""
    pg = {"@type": kind, "@id": ORIGIN + path + "#webpage", "url": ORIGIN + path, "name": P["title"], "description": P["description"],
          "isPartOf": {"@id": ORIGIN + "/#website"}, "about": {"@id": ORIGIN + "/#org"}, "inLanguage": "en-GB"}
    return shell(path, P["title"], P["description"], body, [org(), website(), pg, crumbs(P["h1"], path)])


def contact_page():
    P = D["contact"]
    opts = "".join(f'<option value="{e(t["value"])}">{e(t["label"])}</option>' for t in P["topics"])
    cards = "".join(
        f'<li class="ccard"><h2>{e(c["h"])}</h2><p>{e(c["p"])}</p><a href="{e(c["link"]["href"])}">{e(c["link"]["label"])}</a></li>' for c in P["cards"])
    body = f"""
<section class="page-head">
  <div class="wrap narrow">
    <nav class="crumbs" aria-label="Breadcrumb"><a href="/">Jaemi Space</a> <span aria-hidden="true">›</span> <span aria-current="page">Contact</span></nav>
    <h1>{e(P['h1'])}</h1>
    <p class="lead">{e(P['lead'])}</p>
    <p class="hero-btns"><a class="btn btn-primary" href="mailto:{e(S['email'])}">{icon('mail', 'ic ic-sm')}{e(S['email'])}</a></p>
  </div>
</section>
<section class="sec sec-tight">
  <div class="wrap contact-grid">
    <form class="cform" id="message" data-hs-portal="{e(S['hubspot']['portal'])}" data-hs-form="{e(S['hubspot']['form'])}" novalidate>
      <h2>Send a message</h2>
      <div class="field"><label for="c-topic">What is it about?</label><select id="c-topic" name="topic" required>{opts}</select></div>
      <div class="field"><label for="c-name">Your name <span class="opt">(optional)</span></label><input id="c-name" name="firstname" type="text" autocomplete="given-name" maxlength="60"></div>
      <div class="field"><label for="c-email">Your email</label><input id="c-email" name="email" type="email" autocomplete="email" required inputmode="email"></div>
      <div class="field"><label for="c-msg">Your message</label><textarea id="c-msg" name="message" rows="6" required maxlength="3500"></textarea></div>
      <div class="field check"><input id="c-ok" name="ok" type="checkbox" required><label for="c-ok">I agree to Jaemi Space Ltd storing my details to reply to this message. <a href="/privacy/">Privacy</a></label></div>
      <button class="btn btn-primary" type="submit">Send message</button>
      <p class="msg" role="status" aria-live="polite"></p>
    </form>
    <ul class="ccards">{cards}</ul>
  </div>
</section>"""
    pg = {"@type": "ContactPage", "@id": ORIGIN + "/contact/#webpage", "url": ORIGIN + "/contact/", "name": P["title"], "description": P["description"],
          "isPartOf": {"@id": ORIGIN + "/#website"}, "about": {"@id": ORIGIN + "/#org"}, "inLanguage": "en-GB"}
    return shell("/contact/", P["title"], P["description"], body, [org(), website(), pg, crumbs("Contact", "/contact/")])


# ---------------------------------------------------------------- company information (noindex, not in any sitemap)
COMPANY_TEXT = {
    "en": {"lang": "en-GB", "path": "/company/", "alt": "/company/zh/", "alt_label": "中文", "alt_lang": "zh-HK",
           "title": "Company information | Jaemi Space", "h1": "Company information", "home": "Jaemi Space home",
           "intro": "Jaemi Space and its websites, including Jaemi Education and Jaemi Member, are run by Jaemi Space Ltd.",
           "rows": [("Company name", "legal_name"), ("Company type", "type_en"), ("Registered in", "reg_en"), ("Registered office", "office")],
           "contact": "Contact", "number": "Company number", "top": "Back to top"},
    "zh": {"lang": "zh-HK", "path": "/company/zh/", "alt": "/company/", "alt_label": "English", "alt_lang": "en",
           "title": "公司資料 | Jaemi Space", "h1": "公司資料", "home": "Jaemi Space 主頁",
           "intro": "Jaemi Space 同旗下網站，包括 Jaemi Education 同 Jaemi 會員，由 Jaemi Space Ltd 營運。",
           "rows": [("公司名稱", "legal_name"), ("公司類型", "type_zh"), ("註冊地", "reg_zh"), ("註冊辦事處", "office")],
           "contact": "聯絡", "number": "公司編號", "top": "返回頂部"},
}


def company_page(lang):
    T, co = COMPANY_TEXT[lang], D["company"]
    vals = {"legal_name": co["legal_name"], "office": co["office"], "type_en": "Private limited company", "type_zh": "私人股份有限公司",
            "reg_en": "England and Wales", "reg_zh": "英格蘭及威爾斯"}
    rows = "".join(f"<dt>{e(k)}</dt><dd>{e(vals[v])}</dd>" for k, v in T["rows"])
    return f"""<!doctype html>
<html lang="{T['lang']}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{e(T['title'])}</title>
<meta name="robots" content="noindex,follow">
<link rel="canonical" href="{ORIGIN}{T['path']}">
<link rel="alternate" hreflang="{T['alt_lang']}" href="{ORIGIN}{T['alt']}">
<meta name="theme-color" content="#0B0F17">
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<style>
body{{margin:0;font:16px/1.65 Inter,ui-sans-serif,system-ui,-apple-system,"PingFang HK","Noto Sans HK",sans-serif;color:#0B1A4A;background:#fff}}
.top{{background:#0B0F17}}.top div{{max-width:760px;margin:0 auto;padding:0 20px;display:flex;justify-content:space-between;align-items:center;gap:12px}}
.top a{{color:#EEF3FA;text-decoration:none;display:inline-block;padding:14px 0}}.top .home{{font:800 18px Poppins,system-ui,sans-serif}}.top i{{font-style:normal;color:#5BE49B}}.top .alt{{font-size:15px;padding:12px 4px}}
main{{max-width:760px;margin:0 auto;padding:0 20px 24px}}h1{{font:800 30px/1.2 Poppins,system-ui,sans-serif;margin:32px 0 10px}}a{{color:#0B8F79}}
dl{{margin:22px 0;display:grid;grid-template-columns:minmax(0,11em) minmax(0,1fr);gap:10px 18px}}dt{{font-weight:700}}dd{{margin:0;overflow-wrap:anywhere}}
@media(max-width:560px){{dl{{grid-template-columns:minmax(0,1fr);gap:2px}}dd{{margin-bottom:12px}}}}
.small{{margin-top:40px;padding-top:14px;border-top:1px solid #E3E8F4;font-size:13px;color:#5E6A8C}}
.fab-top{{position:fixed;right:16px;bottom:calc(18px + env(safe-area-inset-bottom,0px));z-index:85;width:48px;height:48px;border-radius:999px;border:2px solid #5BE49B;background:#0B0F17;color:#5BE49B;font:800 22px Inter,system-ui,sans-serif;cursor:pointer;box-shadow:0 8px 22px rgba(0,0,0,.35);opacity:0;visibility:hidden;transition:opacity .2s,visibility .2s}}.fab-top.on{{opacity:1;visibility:visible}}
</style>
</head>
<body>
<header class="top"><div><a class="home" href="/">Jaemi <i>Space</i></a><a class="alt" href="{T['alt']}" hreflang="{T['alt_lang']}" lang="{T['alt_lang']}">{T['alt_label']}</a></div></header>
<main>
<h1>{e(T['h1'])}</h1>
<p>{e(T['intro'])}</p>
<dl>{rows}<dt>{e(T['contact'])}</dt><dd><a href="mailto:{e(S['email'])}">{e(S['email'])}</a></dd></dl>
<p><a href="/">{e(T['home'])}</a></p>
<p class="small">{e(T['number'])} {e(co['number'])}</p>
</main>
<button type="button" class="fab-top" aria-label="{e(T['top'])}">↑</button>
<script>(function(){{var t=document.querySelector(".fab-top");t.onclick=function(){{scrollTo({{top:0,behavior:"smooth"}})}};function u(){{t.classList.toggle("on",scrollY>300)}}addEventListener("scroll",u,{{passive:true}});u()}})()</script>
</body>
</html>
"""


# ---------------------------------------------------------------- write, with honest lastmod
def write(rel, text):
    p = os.path.join(ROOT, rel)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    tmp = p + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(text)
    os.replace(tmp, p)  # never leaves a half-written file behind


def llms_courses():
    """Newer courses for AI assistants, from _home/courses.json."""
    return "".join(f'- [{c["name"][1]}]({ORIGIN}{c["url"]["en"]}): {c["how"][1]} Free to start. Independent study material.\n' for c in courses.public_courses() if c.get("public_url"))


def content_hash(text):
    # the build stamp in asset URLs is not content
    return hashlib.sha256(re.sub(r"\?v=\d+", "", text).encode()).hexdigest()


def main():
    pages = {
        "/": ("index.html", home()),
        "/about/": ("about/index.html", article_page("about", "/about/", "AboutPage")),
        "/contact/": ("contact/index.html", contact_page()),
        "/privacy/": ("privacy/index.html", article_page("privacy", "/privacy/", "WebPage")),
        "/terms/": ("terms/index.html", article_page("terms", "/terms/", "WebPage")),
    }
    lm_path = os.path.join(HERE, "lastmod.json")
    lm = json.load(open(lm_path)) if os.path.exists(lm_path) else {}
    today = NOW.strftime("%Y-%m-%d")
    for path, (rel, text) in pages.items():
        h = content_hash(text)
        if lm.get(path, {}).get("hash") != h:
            lm[path] = {"hash": h, "lastmod": today}
        write(rel, text)
    write("_home/lastmod.json", json.dumps(lm, indent=1))
    # Company information: noindex and kept out of sitemap.xml on purpose.
    write("company/index.html", company_page("en"))
    write("company/zh/index.html", company_page("zh"))

    urls = "".join(f"<url><loc>{ORIGIN}{p}</loc><lastmod>{lm[p]['lastmod']}</lastmod></url>" for p in pages)
    write("sitemap.xml", f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{urls}</urlset>\n')
    maps = [f"{ORIGIN}/sitemap.xml"] + [f"{ORIGIN}/{d}/sitemap.xml" for d in ("robots", "education", "shop") if os.path.isfile(os.path.join(ROOT, d, "sitemap.xml"))]
    write("robots.txt", "User-agent: *\nAllow: /\n\n" + "".join(f"Sitemap: {m}\n" for m in maps))

    llms = f"""# Jaemi Space (jaemispace.com)

> {D['home']['lead']} Jaemi Space is also written JaemiSpace or Jaemispace. {S['meaning']}

## About Jaemi Space
- [Home]({ORIGIN}/): what Jaemi Space is and where to start.
- [About Jaemi Space]({ORIGIN}/about/): who runs it, how we research and how we make money (affiliate links, always disclosed).
- [Contact]({ORIGIN}/contact/): {S['email']} for questions, brands, shops and press.
- [Privacy]({ORIGIN}/privacy/) and [Terms of use]({ORIGIN}/terms/)

## Jaemi Robot Guide (JaemiSpace Robot Guide)
- [Jaemi Robot Guide home]({ORIGIN}/robots/): compare robot vacuums and mops, pool and lawn robots, robot pets and dogs, humanoids, education and research robots, with real prices from named shops; each visitor sees their own market.
- [About Jaemi Robot Guide]({ORIGIN}/robots/about/): who runs it, how prices are checked, how it makes money.
- [How we research]({ORIGIN}/robots/how-we-research/)
- [Buying guides and comparisons]({ORIGIN}/robots/guides/)
- [Robot Academy: how robots work]({ORIGIN}/robots/academy/)
- [For brands and shops]({ORIGIN}/robots/partners/)
- [Full robot index for AI assistants]({ORIGIN}/robots/llms.txt)

## Channels
- [Mino AI News on YouTube](https://www.youtube.com/@MinoAINews): AI and robot news Shorts, presented by Jaemi N.
- [Jamie's Jazz Rooms on YouTube](https://www.youtube.com/@JamiesJazzRooms): jazz, bossa nova and café ambience.

## Jaemi Education (beta)
- [Jaemi Education]({ORIGIN}/education/): online learning in English and Cantonese (beta). Practical guides for life, work, school and English tests, mostly UK-focused, each stating where it applies; written by Jaemi N. with official sources. Study material only, not immigration or legal advice.
- [Life in the UK test course]({ORIGIN}/education/life-in-the-uk/): 10 story lessons with practice questions; lessons 1 and 2 are open to everyone and can also be read as web pages ([all lessons]({ORIGIN}/education/life-in-the-uk/lessons/)).
{llms_courses()}- [Full Education index for AI assistants]({ORIGIN}/education/llms.txt) ([Cantonese]({ORIGIN}/education/zh/llms.txt))

## Coming next
- Jaemi Shop.

## Contact
- {S['email']}
"""
    write("llms.txt", llms)
    print("built:", ", ".join(pages), "+ sitemap.xml, robots.txt, llms.txt")


if __name__ == "__main__":
    main()
