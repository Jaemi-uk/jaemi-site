"""Our own robots, drawn in Jamcat's style. No real product is copied. Each stands with its feet at y=0, centred on x=0."""
import re, os
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def jamcat():
    """The one Jamcat used on every page here: the drawing from Education home, without moving parts."""
    s = open(os.path.join(ROOT, "education/index.html"), encoding="utf-8").read()
    i = s.index('<svg class="bigcat"'); cat = s[i:s.index("</svg>", i)]
    b = cat[cat.index('<g class="tail">'):cat.index('<g class="sparks"')].rsplit("</g>", 1)[0]
    b = re.sub(r'<rect class="scan"[^>]*>|<path class="eye-happy"[^>]*>|<!--.*?-->', "", b, flags=re.S)
    for cls, at in {"eye eye-open": 'fill="#5BE49B"', "ear-in": 'fill="#5BE49B" opacity=".6"', "tail-tip": 'fill="#5BE49B"', "pulse": 'stroke="#5BE49B"', "mouth": 'stroke="#5BE49B"',
                    "collar": 'stroke="#5BE49B"', "whiskers": 'stroke="#8E9BC4"', "bell": 'fill="#FFD27A"', "pad": 'fill="#FF8FB1"', "eye-shine": 'fill="#fff"'}.items():
        b = b.replace(f'class="{cls}"', at)
    b = re.sub(r' class="[^"]*"', "", b).replace("url(#jm-metal)", "url(#m-w)")
    sit = re.sub(r"<g>\s*<path d=\"M248 254Q300.*", "", b, flags=re.S)
    sit = sit[sit.index("</g>") + 4:]                       # no tail
    head = sit[sit.index('<path d="M126 132'):sit.index('<path stroke="#5BE49B" d="M166 228')] if '<path stroke="#5BE49B" d="M166 228' in sit else sit[sit.index('<path d="M126 132'):]
    return b, sit, head


def grad(i, a, m, z):
    return f'<linearGradient id="m-{i}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{a}"/><stop offset=".55" stop-color="{m}"/><stop offset="1" stop-color="{z}"/></linearGradient>'


GRADS = (grad("w", "#F6F8FF", "#C3CEE6", "#7787AC") + grad("y", "#FFF0B0", "#FFCB45", "#E08A12") + grad("p", "#FFD0E6", "#FF7DB8", "#C93C86")
         + grad("b", "#C9ECFF", "#58B4FF", "#2C63D6") + grad("v", "#E4DAFF", "#A88BFF", "#6340D9") + grad("o", "#FFE0C2", "#FF9B57", "#DB5A1F") + grad("t", "#CFFBEF", "#4FDCBC", "#138E7C"))
V = "#071028"


def eyes(x, y, gap, rx, ry, c="#8CF3FF"):
    o = ""
    for k in (-1, 1):
        o += f'<ellipse cx="{x+k*gap}" cy="{y}" rx="{rx}" ry="{ry}" fill="{c}"/><circle cx="{x+k*gap+rx*.35}" cy="{y-ry*.38}" r="{rx*.33}" fill="#fff"/>'
    return o


def smile(x, y, w=9, c="#8CF3FF"):
    return f'<path d="M{x-w} {y}q{w} {w*.95} {2*w} 0" fill="none" stroke="{c}" stroke-width="4" stroke-linecap="round"/>'


# robot dog: long body, four springy legs, wagging aerial
DOG = f'''<g><path d="M78 -112q34 -14 30 -50" fill="none" stroke="#E08A12" stroke-width="10" stroke-linecap="round"/><circle cx="108" cy="-166" r="10" fill="#8CF3FF"/>
<g stroke="#C77A10" stroke-width="20" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M-20 -72l-14 32 10 30"/><path d="M52 -72l16 32 -8 30"/></g>
<rect x="-58" y="-132" width="148" height="72" rx="36" fill="url(#m-y)"/><rect x="0" y="-114" width="54" height="30" rx="15" fill="{V}"/><path d="M12 -99h30" stroke="#8CF3FF" stroke-width="5" stroke-linecap="round" stroke-dasharray="1 10"/>
<g stroke="#FFCB45" stroke-width="22" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M-40 -78l-14 34 8 32"/><path d="M72 -78l18 34 -8 32"/></g>
<g fill="{V}"><ellipse cx="-44" cy="-8" rx="17" ry="9"/><ellipse cx="82" cy="-8" rx="17" ry="9"/></g>
<path d="M-62 -140l30 34" stroke="#E08A12" stroke-width="34" stroke-linecap="round"/><path d="M-126 -206q-22 6 -20 52q14 6 26 -10z" fill="url(#m-o)"/><path d="M-40 -206q22 6 20 52q-14 6 -26 -10z" fill="url(#m-o)"/>
<rect x="-136" y="-214" width="106" height="92" rx="40" fill="url(#m-y)"/><rect x="-124" y="-198" width="82" height="54" rx="26" fill="{V}"/>{eyes(-83,-173,17,10,13)}{smile(-83,-156,7)}
<ellipse cx="-83" cy="-134" rx="10" ry="6" fill="{V}"/></g>'''
# student robot: mortar board, open book, one wheel
STUDENT = f'''<g><rect x="-52" y="-26" width="104" height="26" rx="13" fill="{V}"/><g fill="#8E9BC4"><circle cx="-34" cy="-13" r="7"/><circle cx="0" cy="-13" r="7"/><circle cx="34" cy="-13" r="7"/></g>
<path d="M-50 -24q-8 -92 50 -92t50 92z" fill="url(#m-p)"/>
<rect x="-66" y="-214" width="132" height="104" rx="42" fill="url(#m-p)"/><rect x="-50" y="-194" width="100" height="64" rx="29" fill="{V}"/>{eyes(0,-164,21,12,15,'#FFE27A')}{smile(0,-144,8,'#FFE27A')}
<path d="M-40 -216q40 -18 80 0v-14h-80z" fill="#2A2F6B"/><path d="M-84 -238l84 -30 84 30 -84 30z" fill="#3B418F"/><path d="M0 -238q56 4 66 14v26" fill="none" stroke="#FFD23F" stroke-width="5" stroke-linecap="round"/><circle cx="66" cy="-192" r="8" fill="#FFD23F"/>
<g stroke="#FF7DB8" stroke-width="17" stroke-linecap="round" fill="none"><path d="M-46 -92q-28 14 -22 36"/><path d="M46 -92q28 14 22 36"/></g>
<path d="M-70 -78q38 -16 70 4q32 -20 70 -4v46q-38 -14 -70 5q-32 -19 -70 -5z" fill="#fff"/><path d="M0 -74v47" stroke="#C5CDE6" stroke-width="4"/><path d="M-56 -62q20 -6 42 3M-56 -48q20 -6 42 3M14 -59q22 -9 42 -3M14 -45q22 -9 42 -3" stroke="#58B4FF" stroke-width="4" stroke-linecap="round" fill="none"/>
<circle cx="-72" cy="-52" r="11" fill="url(#m-p)"/><circle cx="72" cy="-52" r="11" fill="url(#m-p)"/></g>'''
# shopping robot: tall, friendly, gift bag
SHOPPER = f'''<g><g stroke="#2C63D6" stroke-width="20" stroke-linecap="round" fill="none"><path d="M-20 -80v64"/><path d="M20 -80v64"/></g><g fill="{V}"><ellipse cx="-24" cy="-9" rx="22" ry="10"/><ellipse cx="24" cy="-9" rx="22" ry="10"/></g>
<rect x="-44" y="-172" width="88" height="104" rx="34" fill="url(#m-b)"/><path d="M-12 -122l12 12 12 -12a8 8 0 0 0 -12 -10a8 8 0 0 0 -12 10z" fill="#FF7DB8"/>
<path d="M-40 -154q-44 -16 -52 -66" fill="none" stroke="#58B4FF" stroke-width="18" stroke-linecap="round"/><circle cx="-93" cy="-226" r="14" fill="url(#m-b)"/>
<path d="M40 -150q34 14 38 48" fill="none" stroke="#58B4FF" stroke-width="18" stroke-linecap="round"/>
<rect x="-14" y="-190" width="28" height="26" fill="#2C63D6"/><path d="M0 -272v-22" stroke="#C9ECFF" stroke-width="6"/><circle cx="0" cy="-300" r="10" fill="#FFD23F"/>
<rect x="-58" y="-274" width="116" height="94" rx="40" fill="url(#m-b)"/><rect x="-44" y="-256" width="88" height="58" rx="27" fill="{V}"/>{eyes(0,-229,18,11,14)}{smile(0,-210,8)}
<path d="M62 -92q0 -26 17 -26t17 26" fill="none" stroke="#fff" stroke-width="5"/><path d="M46 -94h66l6 72h-78z" fill="#FF4F8B"/><path d="M46 -94h66l1.500 18h-69z" fill="#fff" opacity=".25"/><path d="M79 -34l-14 -13a9 9 0 0 1 14 -11a9 9 0 0 1 14 11z" fill="#fff"/><circle cx="79" cy="-104" r="11" fill="url(#m-b)"/></g>'''
# jazz robot: headphones and a saxophone
JAZZ = f'''<g><g fill="{V}"><ellipse cx="-24" cy="-8" rx="24" ry="10"/><ellipse cx="24" cy="-8" rx="24" ry="10"/></g><path d="M-22 -44v30M22 -44v30" stroke="#6340D9" stroke-width="20" stroke-linecap="round"/>
<rect x="-50" y="-122" width="100" height="90" rx="38" fill="url(#m-v)"/>
<rect x="-66" y="-222" width="132" height="106" rx="46" fill="url(#m-v)"/><rect x="-50" y="-202" width="100" height="66" rx="30" fill="{V}"/><g fill="none" stroke="#FFB3F1" stroke-width="7" stroke-linecap="round"><path d="M-33 -168q12 -16 24 0"/><path d="M9 -168q12 -16 24 0"/></g>
<path d="M-70 -170q0 -76 70 -76t70 76" fill="none" stroke="#FFCB45" stroke-width="11"/><rect x="-86" y="-192" width="27" height="52" rx="13" fill="#FF4F8B"/><rect x="59" y="-192" width="27" height="52" rx="13" fill="#FF4F8B"/>
<path d="M4 -140q22 0 22 24v54q0 26 26 26t27 -28v-14" fill="none" stroke="#C77A10" stroke-width="19" stroke-linecap="round"/><path d="M4 -140q22 0 22 24v54q0 26 26 26t27 -28v-14" fill="none" stroke="#FFCB45" stroke-width="13" stroke-linecap="round"/><path d="M58 -98q21 -9 42 0l-9 32h-25z" fill="url(#m-y)"/><ellipse cx="79" cy="-99" rx="22" ry="8" fill="#8A4F08"/>
<g fill="#fff"><circle cx="26" cy="-106" r="4"/><circle cx="26" cy="-88" r="4"/><circle cx="26" cy="-70" r="4"/></g>
<path d="M-46 -98q-14 40 58 22" fill="none" stroke="#A88BFF" stroke-width="16" stroke-linecap="round"/><circle cx="14" cy="-77" r="11" fill="url(#m-v)"/>
<g fill="#FFD23F"><path d="M112 -168v-44l26 -7v44" fill="none" stroke="#FFD23F" stroke-width="6" stroke-linejoin="round"/><ellipse cx="105" cy="-167" rx="9" ry="7"/><ellipse cx="131" cy="-174" rx="9" ry="7"/></g></g>'''
# floor-cleaning robot
VAC = f'''<g><ellipse cx="0" cy="-22" rx="78" ry="21" fill="#0D6A5E"/><path d="M-78 -40q0 -30 78 -30t78 30v14q0 26 -78 26t-78 -26z" fill="url(#m-t)"/><ellipse cx="0" cy="-46" rx="78" ry="26" fill="#CFFBEF"/><ellipse cx="0" cy="-48" rx="66" ry="20" fill="#4FDCBC"/><ellipse cx="0" cy="-60" rx="25" ry="12" fill="#138E7C"/><ellipse cx="0" cy="-65" rx="25" ry="11" fill="#E9FFF9"/>
<rect x="-46" y="-32" width="92" height="25" rx="12" fill="{V}"/><g fill="#8CF3FF"><ellipse cx="-19" cy="-20" rx="8" ry="8"/><ellipse cx="19" cy="-20" rx="8" ry="8"/></g><path d="M-7 -15q7 6 14 0" fill="none" stroke="#8CF3FF" stroke-width="3.500" stroke-linecap="round"/></g>'''
# duckling robot
DUCK = f'''<g><g stroke="#DB5A1F" stroke-width="11" stroke-linecap="round" fill="none"><path d="M-14 -50v40M16 -50v40"/></g><g fill="#FF9B57"><path d="M-32 0q-4 -12 16 -12h12v12zM-2 0q-4 -12 16 -12h12v12z"/></g>
<path d="M-46 -72q0 -40 46 -40q24 0 54 -18q6 82 -54 82q-46 0 -46 -24z" fill="url(#m-w)"/><path d="M-6 -86q22 -4 34 -12q-2 34 -34 34z" fill="#8E9BC4" opacity=".55"/>
<rect x="-58" y="-184" width="86" height="82" rx="40" fill="url(#m-w)"/><rect x="-50" y="-168" width="66" height="42" rx="20" fill="{V}"/>{eyes(-17,-147,14,8,11,'#FFE27A')}
<path d="M-74 -126q18 -12 44 0q-8 18 -28 16q-16 -2 -16 -16z" fill="url(#m-o)"/><path d="M-12 -184q4 -20 18 -22" fill="none" stroke="#FF9B57" stroke-width="7" stroke-linecap="round"/></g>'''


def place(g, x, y, s, flip=False):
    return f'<ellipse cx="{x}" cy="{y}" rx="{78*s:.0f}" ry="{11*s:.0f}" fill="#060417" opacity=".45"/><g transform="translate({x} {y}) scale({-s if flip else s} {s})">{g}</g>'


def ground(x, cx, cy, r):
    return cy - (r * r - (x - cx) ** 2) ** .5


def lineup(kind):
    """The welcome picture. wide = computer and tablet, tall = phone."""
    cat, _, _ = jamcat()
    if kind == "edu":
        return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 430" width="640" height="430"><defs>{GRADS}</defs><circle cx="320" cy="250" r="176" fill="#5BE49B" opacity=".16"/><circle cx="320" cy="250" r="128" fill="#5BE49B" opacity=".14"/>'
                f'{place(STUDENT, 492, 392, 1.0)}{place(DUCK, 92, 398, .82)}<ellipse cx="270" cy="396" rx="116" ry="14" fill="#060417" opacity=".45"/><g transform="translate(24 -10) scale(1.170)">{cat}</g></svg>')
    if kind == "wide":
        w, h, cx, cy, r = 1440, 420, 720, 4326, 4000
        who = [(DUCK, 176, .72, 0, 6), (DOG, 360, 1.0, 0, 0), (STUDENT, 556, .9, 0, 8), (JAZZ, 962, .98, 0, 8), (SHOPPER, 1156, .92, 1, 2), (VAC, 1318, .84, 0, 10)]
        kx, ks, kd = 738, .98, 16
    else:
        w, h, cx, cy, r = 720, 540, 360, 1960, 1580
        who = [(SHOPPER, 590, .98, 1, -10), (STUDENT, 122, .92, 0, 0), (DOG, 226, .56, 0, 104), (JAZZ, 546, .66, 0, 118)]
        kx, ks, kd = 352, 1.02, 22
    o = "".join(place(g, x, round(ground(x, cx, cy, r) + d), s, f) for g, x, s, f, d in who)
    y = ground(kx, cx, cy, r) + kd
    o += f'<ellipse cx="{kx}" cy="{y:.0f}" rx="{104*ks:.0f}" ry="13" fill="#060417" opacity=".5"/><g transform="translate({kx-210*ks:.1f} {y-346*ks:.1f}) scale({ks})">{cat}</g>'
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}"><defs>{GRADS}</defs>'
            f'{o}</svg>')


if __name__ == "__main__":
    import sys
    for k in ("wide", "tall"):
        open(os.path.join(sys.argv[1], f"lineup-{k}.svg"), "w", encoding="utf-8").write(lineup(k))
