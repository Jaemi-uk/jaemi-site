#!/usr/bin/env python3
"""Build the public UK B1 course pages from the test page.

    python3 .github/scripts/build_b1_public.py          # write the two pages
    python3 .github/scripts/build_b1_public.py --check  # fail if they are out of date (CI)

Source (the only file to edit): lab/b1-speak/index.html
Output:  education/uk-b1-speaking/index.html     (English)
         education/zh/uk-b1-speaking/index.html  (Chinese, zh-HK)

The course scripts, recordings and pictures stay in /lab/b1-speak/ (the voice server reads
/lab/b1-speak/voice-ok.json), so the public pages load them from there. Each page carries
<meta name="b1-lang">: the address decides the language, and switching language moves to the
other address. Each page also holds a plain summary of the course inside <main id="app"> for
visitors and crawlers without JavaScript; the course replaces it as soon as it starts.

LIVE = False keeps both pages out of search engines (noindex) until launch day. At launch set
LIVE = True, rebuild, and add the two addresses to the sitemap.
"""
import hashlib, html, json, pathlib, re, subprocess, sys

LIVE = True
ROOT = pathlib.Path(__file__).resolve().parents[2]
SRC = ROOT / "lab/b1-speak/index.html"
LAB = "/lab/b1-speak/"
SITE = "https://jaemispace.com"
PAGES = {
    "en": {"path": "/education/uk-b1-speaking/", "html_lang": "en-GB", "hreflang": "en-GB"},
    "zh": {"path": "/education/zh/uk-b1-speaking/", "html_lang": "zh-HK", "hreflang": "zh-HK"},
}
TEXT = {
    "en": {
        "title": "UK B1 English speaking test course (GESE Grade 5) | Jaemi Education",
        "desc": "Practise for the B1 English speaking and listening test out loud: 12 short lessons with instant scores and a full mock speaking test. Lessons 1 and 2 are free.",
        "crumb": ("UK B1 speaking", "UK B1"),
        "exit": "✕ Exit",
    },
    "zh": {
        "title": "英國 B1 英語口試課程（Trinity GESE Grade 5）| Jaemi Education",
        "desc": "準備 Trinity GESE Grade 5（B1）英語口試：用咪開口練習，12 課短課逐題即刻評分，再加完整模擬口試，提供練習評估同改善建議。第 1、2 課免費。",
        "crumb": ("英國 B1 口試", "英國 B1"),
        "exit": "✕ 離開",
    },
}


def lessons():
    js = "global.window={};require(process.argv[1]);process.stdout.write(JSON.stringify((window.LESSONS||[]).map(l=>({id:l.id,t:l.t,zh:l.zh}))))"
    out = subprocess.run(["node", "-e", js, str(ROOT / "lab/b1-speak/lessons.js")], capture_output=True, text=True, check=True).stdout
    return json.loads(out)


FREE_EN = " For a limited time, the first 20 learners can get the full course free: no card and nothing to pay. You just sign in, or create a free Jaemi account, to keep your place and progress." if LIVE else ""
FREE_ZH = "限時：頭 20 位學員可以免費攞成個課程，唔使俾卡，唔使付款。只要登入或者免費開個 Jaemi 帳戶，用嚟保留你嘅名額同進度。" if LIVE else ""


def summary(lang, ls):
    e = html.escape
    basics = [l for l in ls if l["id"].startswith("l")]
    subjects = [l for l in ls if l["id"].startswith("c")]
    if lang == "en":
        li = "".join(f"<li>Lesson {i + 1}: {e(l['t'])}</li>" for i, l in enumerate(basics))
        sj = ", ".join(e(l["t"]) for l in subjects)
        return f"""<section class="card b1static">
<h1>UK B1 English speaking test: get ready step by step</h1>
<p>An online course for the Trinity GESE Grade 5 speaking and listening test, the B1 English test that many people take for settlement or British citizenship. You practise out loud with your microphone: the examiner asks a question, you answer, and you get a score and one thing to improve straight away.</p>
<h2>What the test is like</h2>
<p>The test is a conversation with one examiner and takes about 10 minutes. First you talk about a topic you have prepared and answer questions about it. Then the examiner chooses two subjects for a conversation. You also need to ask the examiner questions. The course teaches each part directly: what the examiner asks, how to answer, and the sentence patterns that score well.</p>
<h2>What you learn</h2>
<p>Six lessons on the basics the test checks:</p>
<ul>{li}</ul>
<p>Six lessons on the Conversation subjects: {sj}. Plus help preparing your own Topic, and a question bank of examiner questions for each subject.</p>
<h2>How each question works</h2>
<p>You see what the question means, answer choices from easy to top score with examples you can listen to, and a sentence pattern with useful words. Then you say your answer and get a score at once. If now is not a good time to speak, you can listen first and come back to say it later.</p>
<h2>Mock speaking test</h2>
<p>When you are ready, take a full mock test that feels like the real one: the same two parts, the same timing, one examiner voice. At the end you get practice feedback on each part and what to work on next. The mock examiner is played by AI; it is practice feedback, not an official result.</p>
<h2>Free to start</h2>
<p>Lessons 1 and 2 are free for everyone.{FREE_EN}</p>
<p>The course works on a phone, tablet or computer with a microphone, in a recent version of Chrome, Edge or Safari.</p>
<p class="mute">Jaemi Space is independent. This course is not affiliated with, endorsed by or sponsored by Trinity College London. GESE is an exam run by Trinity College London.</p>
<p><a class="btn" href="#l1">Start Lesson 1 free</a></p>
</section>"""
    li = "".join(f"<li>第 {i + 1} 課：{e(l['zh'])}（{e(l['t'])}）</li>" for i, l in enumerate(basics))
    sj = "、".join(f"{e(l['zh'])}（{e(l['t'])}）" for l in subjects)
    return f"""<section class="card b1static">
<h1>英國 B1 英語口試：一步一步準備好</h1>
<p>呢個網上課程幫你準備 Trinity GESE Grade 5 口語同聆聽考試，即係好多人申請永居或者入籍時考嘅 B1 英文試。你用咪開口練習：考官問一條問題，你答，即刻有分數，仲話你知一樣可以改善嘅地方。</p>
<h2>考試係點樣</h2>
<p>考試係同一位考官傾偈，大約 10 分鐘。首先講你預備咗嘅 Topic，再答考官就住佢問嘅問題。之後考官揀兩個題目同你傾。你亦要問考官問題。課程直接教你每一部分：考官會問咩、點樣答，同埋攞高分嘅句式。</p>
<h2>你會學到</h2>
<p>六課基本功，都係考試會考嘅：</p>
<ul>{li}</ul>
<p>六課 Conversation 題目：{sj}。另外教你準備自己嘅 Topic，每個題目仲有考官問題題庫。</p>
<h2>每條問題點練</h2>
<p>你會睇到問題嘅意思、由淺到深嘅答案選擇（有中文解釋，可以聽示範），同埋句式同有用詞語。然後你開口答，即刻有分。如果暫時唔方便講，可以先聽，遲啲返嚟講埋。</p>
<h2>模擬口試</h2>
<p>準備好就可以做一次完整模擬試，感覺同真考試一樣：一樣兩部分、一樣時間、由頭到尾同一把考官聲。做完會有每部分嘅練習評估，同埋下一步要練咩。模擬考官由 AI 扮演；結果係練習評估，唔係正式成績。</p>
<h2>免費開始</h2>
<p>第 1、2 課人人免費。{FREE_ZH}</p>
<p>手機、平板或者電腦都用得，要有咪，用新版 Chrome、Edge 或者 Safari。</p>
<p class="mute">Jaemi Space 係獨立網站。本課程同 Trinity College London 冇任何關係，亦冇獲佢哋認可或贊助。GESE 係 Trinity College London 嘅考試。</p>
<p><a class="btn" href="#l1">免費開始第 1 課</a></p>
</section>"""


def build(lang, src, ls):
    cfg, t = PAGES[lang], TEXT[lang]
    h = src

    def sub(old, new, count=1):
        nonlocal h
        n = h.count(old)
        if n != count:
            sys.exit(f"build_b1_public: expected {count} of {old[:60]!r} in the test page, found {n}")
        h = h.replace(old, new)

    sub('<html lang="zh-HK">', f'<html lang="{cfg["html_lang"]}">')
    sub('<meta name="robots" content="noindex,nofollow">',
        f'<meta name="robots" content="{"index,follow" if LIVE else "noindex,nofollow"}">\n<meta name="b1-lang" content="{lang}">')
    title = re.search(r"<title>.*?</title>", h).group(0)
    alts = "".join(f'\n<link rel="alternate" hreflang="{PAGES[k]["hreflang"]}" data-b1="{k}" href="{SITE}{PAGES[k]["path"]}">' for k in PAGES)
    sub(title, f'<title>{html.escape(t["title"])}</title>\n<meta name="description" content="{html.escape(t["desc"])}">'
        f'\n<link rel="canonical" href="{SITE}{cfg["path"]}">{alts}'
        f'\n<meta property="og:type" content="website">\n<meta property="og:title" content="{html.escape(t["title"])}">\n<meta property="og:description" content="{html.escape(t["desc"])}">'
        f'\n<meta property="og:image" content="{SITE}/education/og/a-english-for-settlement-{lang}.jpg">\n<meta property="og:url" content="{SITE}{cfg["path"]}">\n<meta name="twitter:card" content="summary_large_image">\n<link rel="alternate" hreflang="x-default" href="{SITE}{PAGES["en"]["path"]}">')
    # Course scripts load from the test page's folder, with a version so a change reaches visitors at once.
    for name in ["lessons.js", "judge.js", "pool.js", "examiner-art.js", "audio.js", "i18n.js"]:
        v = hashlib.md5((ROOT / "lab/b1-speak" / name).read_bytes()).hexdigest()[:8]
        h = re.sub(r'<script src="' + re.escape(name) + r'(\?v=[0-9a-f]+)?"></script>', f'<script src="{LAB}{name}?v={v}"></script>', h, count=1)
    # Recordings (free lines, paid lines by hash, paces) and examiner pictures are listed with paths relative to the test page: point them there.
    # (1 Jan 2027: AUDIO_H was missed, so every Lesson 3-12 recording was a 404 on the public pages.)
    fix = ("<script>{const B='" + LAB + "',f=u=>typeof u==='string'&&!/^(https?:|\\/|data:|blob:)/.test(u)?B+u:u;"
           "for(const A of [window.AUDIO,window.AUDIO_H,...Object.values(window.AUDIO_PACE||{})])if(A)for(const k in A)A[k]=f(A[k]);const M=window.EXAMINER_MEDIA||{};for(const k in M)if(M[k]&&M[k].still)M[k].still=f(M[k].still)}</script>")
    i = h.index(f'<script src="{LAB}audio.js')
    j = h.index("</script>", i) + len("</script>")
    h = h[:j] + "\n" + fix + h[j:]
    sub("'audio/intro/intro-", f"'{LAB}audio/intro/intro-")
    h = h.replace("'/lab/b1-speak/#", f"'{cfg['path']}#")
    # Header: the right language before the course script starts.
    sub('<span class="cl">英國 B1 口試</span><span class="cs">英國 B1</span>', f'<span class="cl">{t["crumb"][0]}</span><span class="cs">{t["crumb"][1]}</span>')
    sub('href="#home" hidden>✕ 離開</a>', f'href="#home" hidden>{t["exit"]}</a>')
    sub('<main id="app"></main>', f'<main id="app">\n{summary(lang, ls)}\n</main>')
    return f"<!-- Built from lab/b1-speak/index.html by .github/scripts/build_b1_public.py. Do not edit this file: edit the test page and rebuild. -->\n" + h


SCRIPTS = ["lessons.js", "judge.js", "pool.js", "examiner-art.js", "audio.js", "i18n.js"]


def stamp_lab(src):
    """The test page loads its scripts with the same ?v= versions as the public pages, so a phone never mixes old and new files (1 Jan 2027)."""
    for name in SCRIPTS:
        v = hashlib.md5((ROOT / "lab/b1-speak" / name).read_bytes()).hexdigest()[:8]
        src = re.sub(r'<script src="' + re.escape(name) + r'(\?v=[0-9a-f]+)?"></script>', f'<script src="{name}?v={v}"></script>', src, count=1)
    return src


def audio_problems(pages):
    """Every recording address must load from every page (1 Jan 2027: Lesson 3-12 recordings were 404 on the public pages).
    Checks that each file listed in audio.js exists, and that each public page rebases every recording table to the test folder."""
    txt = (ROOT / "lab/b1-speak/audio.js").read_text(encoding="utf-8")
    bad = []
    urls = set(re.findall(r'"(audio/[^"]+\.mp3)"', txt))
    for u in sorted(urls):
        if not (ROOT / "lab/b1-speak" / u).exists():
            bad.append(f"missing file lab/b1-speak/{u}")
    tables = set(re.findall(r"window\.(AUDIO\w*)\s*=", txt))
    for name, page in pages.items():
        for t in sorted(tables):
            if f"window.{t}" not in page.split("audio.js", 1)[-1][:2000]:
                bad.append(f"{name}: recording table {t} is not pointed at {LAB}")
    return bad, len(urls)


def main():
    src = SRC.read_text(encoding="utf-8")
    lab = stamp_lab(src)
    if lab != src:
        if "--check" in sys.argv:
            sys.exit("The test page's script versions are out of date. Run: python3 .github/scripts/build_b1_public.py")
        SRC.write_text(lab, encoding="utf-8")
        print("stamped script versions in lab/b1-speak/index.html")
        src = lab
    ls = lessons()
    stale = []
    for lang, cfg in PAGES.items():
        out = ROOT / cfg["path"].strip("/") / "index.html"
        page = build(lang, src, ls)
        if "--check" in sys.argv:
            if not out.exists() or out.read_text(encoding="utf-8") != page:
                stale.append(str(out.relative_to(ROOT)))
        else:
            out.parent.mkdir(parents=True, exist_ok=True)
            out.write_text(page, encoding="utf-8")
            print(f"wrote {out.relative_to(ROOT)} ({len(page)} bytes)")
    built = {cfg["path"]: build(lang, src, ls) for lang, cfg in PAGES.items()}
    bad, n = audio_problems(built)
    if bad:
        sys.exit("B1 recordings would not load:\n  " + "\n  ".join(bad[:30]))
    if stale:
        sys.exit("Public B1 pages are out of date. Run: python3 .github/scripts/build_b1_public.py\n  " + "\n  ".join(stale))
    if "--check" in sys.argv:
        print(f"public B1 pages match the test page; {n} recording files all present and reachable from both pages")


if __name__ == "__main__":
    main()
