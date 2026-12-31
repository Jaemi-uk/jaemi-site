"""Dates for everything we promote: adverts, banner slides and featured films.

Jaemi, 31 Dec 2026: nothing out of date may stay on the site, and nobody should have to remember to take it down.
So every item has one of these, or the build stops:
  "from" + "until"   it shows only between the two, and leaves by itself (in the page too, without a rebuild)
  "review"           a fallback that suits any time of year. It never uses seasonal words. After its review date the
                     daily check asks for a fresh look; it does not leave the page, so a place is never empty.
"""
import json, os, re
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
SEASONAL = re.compile(r"\b(" + "|".join(w for w in json.load(open(os.path.join(HERE, "seasonal.json"), encoding="utf-8"))["words"].split("|") if w.isascii()) + r")\b|"
                      + "|".join(w for w in json.load(open(os.path.join(HERE, "seasonal.json"), encoding="utf-8"))["words"].split("|") if not w.isascii()), re.I)
FAR = "2090"


def when(s):
    return datetime.fromisoformat(s.replace("Z", "+00:00")) if "T" in s else datetime.fromisoformat(s).replace(tzinfo=timezone.utc)


def live(item, now=None):
    now = now or datetime.now(timezone.utc)
    return when(item.get("from") or "2000-01-01") <= now < when(item.get("until") or "2099-01-01")


def ends(item):
    return bool(item.get("until")) and item["until"] < FAR


def words(item):
    """The words of an item that a reader can see (not addresses or file names)."""
    out = []
    for k, v in item.items():
        if k in ("href", "src", "img", "id", "from", "until", "review", "video", "thumb"):
            continue
        for x in v if isinstance(v, list) else [v]:
            out += [words(x)] if isinstance(x, dict) else [x] if isinstance(x, str) else []
    return " ".join(out)


def problems(items, where, fallbacks=1):
    """Everything wrong with a list of promoted items; an empty list means it is safe at any time of year."""
    out, always = [], 0
    for i in items:
        name = f'{where}: "{i.get("title") or i.get("alt") or i.get("id")}"'
        if ends(i):
            if not i.get("from"): out.append(f"{name} has an end date but no start date")
            elif when(i["from"]) >= when(i["until"]): out.append(f"{name} ends before it starts")
            continue
        always += 1
        if not i.get("review"): out.append(f'{name} needs "from" and "until", or a "review" date if it suits any time of year')
        m = SEASONAL.search(words(i))
        if m: out.append(f'{name} is seasonal ("{m.group(0)}"), so it needs "from" and "until"')
    if always < fallbacks: out.append(f"{where}: needs {fallbacks} item(s) for any time of year to fall back on, has {always}")
    return out


def everything():
    """Every list of promoted things on the homepage and the Education homes: [(where, items, fallbacks needed)]."""
    D = json.load(open(os.path.join(HERE, "home.json"), encoding="utf-8"))
    C = json.load(open(os.path.join(HERE, "courses.json"), encoding="utf-8"))
    out = [("homepage season slide", D["seasons"], 1), ("homepage banner", [f for f in D["featured"] if f["type"] != "season"], 1)]
    out += [(f'Jaemi TV, {c["name"]}', c["videos"], 2) for c in D["channels"]]
    out += [(f"Education home films, {k}", v, 2) for k, v in C["films"].items()]
    out += [("course offers", [dict(c["offer"], title=c["offer"]["slide"]["title"][1]) for c in C["courses"] if c.get("live") and (c.get("offer") or {}).get("promote")], 0)]
    return out


def check():
    bad = [p for where, items, n in everything() for p in problems(items, where, n)]
    if bad:
        raise SystemExit("dated content:\n  " + "\n  ".join(bad))
