#!/usr/bin/env python3
"""Nothing out of date or out of season on the homepage and the Education homes.

check_seasonal.py            the files in this repository (every pull request)
check_seasonal.py --live     the live site, as a visitor sees it now (every day, and after every release)

Finds: seasonal words a reader can see (text, picture descriptions, film titles) outside an item that is within its own
dates; items shown outside their dates; promoted items without dates; and fallbacks whose review date has passed.
Pictures can have words inside them that no script reads, so --live --pictures DIR also saves every promoted picture
for a person or Claude to look at. How dates work: _home/dated.py."""
import json, os, re, sys, urllib.request
from datetime import datetime, timedelta, timezone
from html.parser import HTMLParser

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "_home"))
import dated

SITE, API = "https://jaemispace.com", "https://api.jaemispace.com"
PAGES = ["/", "/education/", "/education/zh/", "/education/topics/", "/education/zh/topics/", "/education/uk-b1-speaking/lessons/", "/education/zh/uk-b1-speaking/lessons/",
         "/education/life-in-the-uk/lessons/", "/education/zh/life-in-the-uk/lessons/", "/member/", "/about/"]
PROMO = {"/", "/education/", "/education/zh/"}
# On other pages the names of the seasons are often plain facts ("summer-born child"), so only winter is held to its months there.
IN_SEASON = {w: range(1, 13) for w in ("spring", "summer", "autumn", "春日", "春季", "夏日", "夏季", "秋日", "秋季")}
IN_SEASON.update({w: (11, 12, 1, 2, 3) for w in ("winter", "冬日", "冬季")})
VOID = {"img", "br", "meta", "link", "input", "hr", "source", "path", "use", "circle", "rect"}


class Page(HTMLParser):
    """Collects what a visitor can see at one moment: [(words, inside an item that is within its dates)]."""
    def __init__(self, now):
        super().__init__(convert_charrefs=True)
        self.now, self.stack, self.seen, self.late, self.pics = now, [], [], [], []

    def handle_starttag(self, tag, a):
        a = dict(a)
        hidden, inside = self.stack[-1][1:] if self.stack else (False, False)
        if "data-show-until" in a or "data-show-from" in a:      # the page itself hides these by date
            on = dated.live({"from": a.get("data-show-from"), "until": a.get("data-show-until")}, self.now)
            hidden, inside = hidden or not on, inside or (on and dated.ends({"until": a.get("data-show-until")}))
        elif "hidden" in a or tag in ("script", "style", "template", "noscript"):
            hidden = True
        if not hidden:
            for k in ("alt", "aria-label", "title", "src"):
                if a.get(k): self.seen.append((a[k], inside))
            if tag == "img" and a.get("src"): self.pics.append(a["src"])
            for v in json.loads(a.get("data-videos") or "[]"):
                if dated.live(v, self.now):
                    self.seen.append((v["title"], dated.ends(v)))
                    if v.get("thumb"): self.pics.append(v["thumb"])
        if tag not in VOID: self.stack.append((tag, hidden, inside))

    def handle_endtag(self, tag):
        for i in range(len(self.stack) - 1, -1, -1):
            if self.stack[i][0] == tag: del self.stack[i:]; break

    def handle_data(self, d):
        hidden, inside = self.stack[-1][1:] if self.stack else (False, False)
        if d.strip() and not hidden: self.seen.append((d.strip(), inside))


def check_page(path, source, now):
    p = Page(now); p.feed(source); out = []
    for words, inside in p.seen:
        for m in dated.SEASONAL.finditer(words):
            w = m.group(0).lower()
            if inside or (path not in PROMO and now.month in IN_SEASON.get(w, ())): continue
            out.append(f'{path}: "{words[:90]}" ({m.group(0)})')
    return list(dict.fromkeys(out)), p.pics


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; JaemiSiteCheck/1.0; +https://jaemispace.com/)", "Origin": SITE}), timeout=30) as r:
        return r.read()


def main(argv):
    live = "--live" in argv
    now = datetime.now(timezone.utc)
    if "--at" in argv: now = dated.when(argv[argv.index("--at") + 1])
    folder = argv[argv.index("--pictures") + 1] if "--pictures" in argv else None
    bad, soon, pics = [], [], []
    for where, items, n in dated.everything():
        bad += dated.problems(items, where, n)
        if n and not any(dated.live(i, now) for i in items): bad.append(f"{where}: nothing to show today")
        for i in items:
            name = f'{where}: "{i.get("title") or i.get("alt")}"'
            if live and i.get("review") and dated.when(i["review"]) <= now: bad.append(f'{name} was due a fresh look on {i["review"]}')
            if dated.ends(i) and now <= dated.when(i["until"]) < now + timedelta(days=7): soon.append(f'{name} ends {i["until"][:10]}')
    for path in PAGES:
        try:
            source = get(f"{SITE}{path}?check={int(now.timestamp())}").decode() if live else open(os.path.join(ROOT, path.strip("/"), "index.html"), encoding="utf-8").read()
        except Exception as x:
            bad.append(f"{path}: could not be read ({x})"); continue
        b, p = check_page(path, source, now); bad += b
        if path in PROMO: pics += p
    if live:
        try:
            films = json.loads(get(API + "/v1/videos"))["videos"]
            print(f"Newest films from our channels: {len(films)}")
            for v in films:
                if dated.SEASONAL.search(v["title"]): bad.append(f'newest films: "{v["title"]}" is seasonal')
                pics.append(v["thumb"])
        except Exception as x:
            print(f"note: the list of newest films did not answer ({x}); the pages show their own films")
    if folder:
        os.makedirs(folder, exist_ok=True)
        for u in dict.fromkeys(pics):
            u = u if u.startswith("http") else SITE + u
            if not u.startswith((SITE, API)): continue
            try: open(os.path.join(folder, re.sub(r"[^\w.-]", "_", u.split("//")[1])), "wb").write(get(u))
            except Exception as x: bad.append(f"picture {u}: {x}")
        print(f"Pictures saved in {folder}: look at each one for seasonal words or scenes")
    for s in soon: print("ends soon (goes by itself):", s)
    for b in dict.fromkeys(bad): print("OUT OF DATE", b)
    print(f"{len(PAGES)} pages checked for {now:%d %B %Y}: {len(set(bad))} problem(s)")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
