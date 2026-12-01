/* Jamcat's Christmas Jazz Card (jaemi.uk/xmas/).
   One page, every friend: the Worker in /workers/xmas-card fills in the
   friend's name, message, city and language. Without it, the page shows a
   general "Merry Christmas" card, which is also what "Share this music" sends.

   =========================================================================
   SETTINGS: the only part you should need to change.
   -------------------------------------------------------------------------
   from          Your name at the bottom of every card.
   songs         The Christmas songs a card can play when a friend taps "Tap
                 for music". You pick one per friend in the studio. Each is an
                 MP3 in /xmas/music/, served from jaemi.uk itself, so it also
                 plays in mainland China. start = second to begin from.
                 To add a song: put the MP3 in /xmas/music/ and add a line.
   song          The song a card plays if you didn't pick one.
   videoId       The YouTube film in the gift (the part after "watch?v=").
   videoFile     Optional MP4 of the film on jaemi.uk (e.g. "/xmas/music/film.mp4").
                 Friends marked "in mainland China" get this instead of YouTube,
                 because YouTube is blocked there. Empty = they get the song only.
   listen        The "Listen anytime" buttons. A button only shows when it has a
                 link. cn: true means it works in mainland China.
   newYearFrom   From this moment "Merry Christmas" becomes "Happy New Year".
   snow          How much snow: "light", "cosy" or "blizzard".
   ========================================================================= */
const XMAS_SETTINGS = {
  from: "Kenny",
  songs: {
    tree:   { title: "O Christmas Tree", file: "/xmas/music/o-christmas-tree.mp3", start: 0 },
    jazzy:  { title: "The Christmas Jazzy", file: "/xmas/music/christmas-jazzy.mp3", start: 0 },
    silent: { title: "Silent Night", file: "/xmas/music/silent-night.mp3", start: 0 }
  },
  song: "tree",
  videoId: "zZaZsq8hqIM",
  videoTitle: "Christmas Jazz Around the World",
  videoFile: "",
  listen: [
    // Search links for now; swap in the album's own links when DistroKid shows them.
    { key: "spotify", label: "Spotify", url: "https://open.spotify.com/search/Jamie%27s%20Jazz%20Rooms", cn: false },
    { key: "apple", label: "Apple Music", url: "https://music.apple.com/search?term=Jamie%27s%20Jazz%20Rooms", cn: true },
    { key: "youtube", label: "YouTube", url: "https://www.youtube.com/watch?v=zZaZsq8hqIM", cn: false },
    { key: "netease", label: "NetEase Music", url: "", cn: true },
    { key: "qq", label: "QQ Music", url: "", cn: true }
  ],
  newYearFrom: "2026-12-31T12:00:00Z",
  snow: "blizzard",
  eventUrl: "/xmas/api/event"
};

/* ---------- words in three languages ---------- */
const XMAS_WORDS = {
  "en": {
    music: "Tap for music", playing: "Jazz Christmas", gift: "Your gift",
    giftTitle: "A little gift", giftSub: "Christmas music to keep", listen: "Listen anytime",
    share: "Share this music", copied: "Link copied", play: "Play the Christmas film",
    dear: (n) => n ? "Dear " + n + "," : "Dear friend,",
    love: (f, ny) => (ny ? "Happy New Year, love " : "Merry Christmas, love ") + f,
    where: (c) => "Jamcat in " + c,
    msg: "Wishing you a warm, slow Christmas\nand a year full of good music."
  },
  "zh-Hant": {
    music: "點一下聽音樂", playing: "Jazz Christmas", gift: "打開小禮物",
    giftTitle: "一份小禮物", giftSub: "送你一些聖誕音樂", listen: "隨時收聽",
    share: "分享這段音樂", copied: "已複製連結", play: "播放聖誕影片",
    dear: (n) => n ? "親愛的" + n + "：" : "親愛的朋友：",
    love: (f, ny) => (ny ? "新年快樂！" : "聖誕快樂！") + f,
    where: (c) => "Jamcat 在" + c,
    msg: "祝你聖誕溫暖、悠閒，\n新的一年充滿好音樂。"
  },
  "zh-Hans": {
    music: "点一下听音乐", playing: "Jazz Christmas", gift: "打开小礼物",
    giftTitle: "一份小礼物", giftSub: "送你一些圣诞音乐", listen: "随时收听",
    share: "分享这段音乐", copied: "已复制链接", play: "播放圣诞影片",
    dear: (n) => n ? "亲爱的" + n + "：" : "亲爱的朋友：",
    love: (f, ny) => (ny ? "新年快乐！" : "圣诞快乐！") + f,
    where: (c) => "Jamcat 在" + c,
    msg: "祝你圣诞温暖、悠闲，\n新的一年充满好音乐。"
  }
};

const XMAS_CITIES = {
  london:  { "en": "London",   "zh-Hant": "倫敦",   "zh-Hans": "伦敦" },
  paris:   { "en": "Paris",    "zh-Hant": "巴黎",   "zh-Hans": "巴黎" },
  newyork: { "en": "New York", "zh-Hant": "紐約",   "zh-Hans": "纽约" },
  vienna:  { "en": "Vienna",   "zh-Hant": "維也納", "zh-Hans": "维也纳" },
  tokyo:   { "en": "Tokyo",    "zh-Hant": "東京",   "zh-Hans": "东京" },
  taipei:  { "en": "Taipei",   "zh-Hant": "台北",   "zh-Hans": "台北" }
};

/* =========================================================================
   SCENES: Jamcat roaming six snowy cities. Drawn here, so nothing loads
   from other websites.
   ========================================================================= */
const XMAS_SCENE = (function () {
  let n = 0, h = 0;
  const amber = "#FFD27A", warm = "#FFC86B";
  function halo(cx, cy, rx, ry, color, o) {
    const id = "xh" + n + "_" + (++h);
    return `<defs><radialGradient id="${id}"><stop offset="0" stop-color="${color}" stop-opacity="${o || 0.4}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient></defs><ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="url(#${id})"/>`;
  }

  function windows(xs, ys, w, h, color) {
    let s = "";
    xs.forEach((x) => ys.forEach((y, i) => {
      if ((x + y + i) % 3 !== 0) s += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1" fill="${color || amber}" opacity="${0.55 + ((x * y) % 4) / 10}"/>`;
    }));
    return s;
  }
  function bulbs(points) {
    const cols = ["#FF5C7A", "#FFD27A", "#6CF5D6", "#B9A4FF", "#7CC8FF"];
    return points.map((p, i) => `<circle class="xb" cx="${p[0]}" cy="${p[1]}" r="${p[2] || 2.4}" fill="${cols[i % cols.length]}" style="animation-delay:${(i % 5) * 0.4}s"/>`).join("");
  }
  function tree(x, base, h, id) {
    const w = h * 0.62;
    let s = `<path d="M${x} ${base - h} L${x + w / 2} ${base} L${x - w / 2} ${base}Z" fill="#1F5A3A"/>`;
    s += `<path d="M${x} ${base - h} L${x + w * 0.36} ${base - h * 0.42} L${x - w * 0.36} ${base - h * 0.42}Z" fill="#2A7048"/>`;
    s += `<path d="M${x - w / 2} ${base} Q${x} ${base - 8} ${x + w / 2} ${base}Z" fill="#EEF2FA"/>`;
    s += `<path d="M${x - w * 0.3} ${base - h * 0.45} Q${x} ${base - h * 0.5} ${x + w * 0.3} ${base - h * 0.45}" fill="none" stroke="#EEF2FA" stroke-width="3" stroke-linecap="round" opacity=".85"/>`;
    const pts = [];
    for (let i = 0; i < 9; i++) { const t = 0.2 + (i / 9) * 0.78; const half = (w / 2) * t; pts.push([x - half + ((i * 37) % 10) / 10 * 2 * half, base - h + h * t]); }
    s += bulbs(pts);
    s += `<path d="M${x} ${base - h - 9} l2.6 5.6 6.1.6-4.6 4 1.4 6-5.5-3.2-5.5 3.2 1.4-6-4.6-4 6.1-.6z" fill="#FFE7A8" class="xstar"/>`;
    return s;
  }

  /* each landmark sits roughly between x 10 and 205, ground at y 236 */
  const LANDMARKS = {
    london() {
      let s = `<path d="M8 238V176h12v-10h5v10h12v-16h5v16h12v-10h5v10h18v62Z" fill="#14223F"/>`;
      s += windows([14, 26, 38, 50, 62, 74], [186, 200, 214], 5, 7);
      s += halo(125, 78, 44, 44, amber, 0.5);
      s += `<rect x="108" y="98" width="34" height="140" fill="#1A2A4A"/><rect x="104" y="94" width="42" height="8" fill="#22345A"/><rect x="102" y="62" width="46" height="33" fill="#22345A"/>`;
      s += `<circle cx="125" cy="78" r="13" fill="#FFE9B0"/><path d="M125 78V69M125 78h6" stroke="#3A2A1A" stroke-width="2" stroke-linecap="round"/>`;
      s += `<path d="M102 62L125 20 148 62Z" fill="#1A2A4A"/><path d="M125 20V6" stroke="#1A2A4A" stroke-width="2.4"/>`;
      s += `<path d="M102 62L125 20 148 62" fill="none" stroke="#EEF2FA" stroke-width="2.5" opacity=".7"/>`;
      s += windows([114, 124, 134], [112, 132, 152, 172, 192], 4, 9);
      s += `<rect x="168" y="194" width="24" height="44" rx="3" fill="#D42A2E"/><rect x="166" y="189" width="28" height="7" rx="3.5" fill="#B3201F"/>`;
      s += `<rect x="172" y="202" width="16" height="20" fill="#FFE9B0" opacity=".85"/><path d="M180 202v20M172 209h16M172 216h16" stroke="#B3201F" stroke-width="1.4"/>`;
      s += `<path d="M165 190q15-7 30 0" fill="none" stroke="#EEF2FA" stroke-width="4" stroke-linecap="round"/>`;
      return s;
    },
    paris() {
      let s = halo(120, 140, 80, 130, warm, 0.45);
      s += `<path d="M80 238C96 202 108 170 114 120L117 58h6l3 62c6 50 18 82 34 118h-14c-10-22-18-30-26-30s-16 8-26 30Z" fill="#D99A48"/>`;
      s += `<path d="M117 58L120 26 123 58Z" fill="#D99A48"/><path d="M120 26V12" stroke="#D99A48" stroke-width="2"/><circle cx="120" cy="12" r="3" fill="#FFF6D8"/>`;
      s += `<rect x="100" y="150" width="40" height="6" rx="1" fill="#9A622A"/><rect x="109" y="104" width="22" height="5" rx="1" fill="#9A622A"/>`;
      s += `<path d="M106 156L124 196M134 156L116 196M112 109L126 150M128 109L114 150" stroke="#9A622A" stroke-width="1.2" opacity=".7"/>`;
      const sp = [[118, 70], [122, 92], [112, 128], [128, 136], [104, 170], [136, 176], [96, 206], [146, 214], [120, 118], [110, 190], [130, 196]];
      s += sp.map((p, i) => `<circle class="xs" cx="${p[0]}" cy="${p[1]}" r="1.8" fill="#FFFBEA" style="animation-delay:${(i * 0.37) % 2}s"/>`).join("");
      s += `<rect x="160" y="176" width="44" height="62" fill="#1A2A4A"/><path d="M156 192h52l-4 12h-44Z" fill="#E5484D"/><path d="M164 192v12M172 192v12M180 192v12M188 192v12M196 192v12" stroke="#F7F3EC" stroke-width="3"/>`;
      s += `<rect x="166" y="210" width="32" height="20" rx="2" fill="#FFD9A0" opacity=".9"/><path d="M158 176h48" stroke="#EEF2FA" stroke-width="5" stroke-linecap="round"/>`;
      return s;
    },
    newyork() {
      let s = `<rect x="14" y="110" width="40" height="128" fill="#14223F"/><rect x="60" y="140" width="30" height="98" fill="#1A2A4A"/><rect x="150" y="128" width="40" height="110" fill="#14223F"/>`;
      s += windows([20, 30, 40], [120, 134, 148, 162, 176, 190, 204], 4, 6) + windows([66, 76], [150, 164, 178, 192, 206], 4, 6) + windows([156, 166, 176], [138, 152, 166, 180, 194, 208], 4, 6);
      s += halo(115, 76, 36, 50, "#FF5C7A", 0.45);
      s += `<rect x="95" y="120" width="40" height="118" fill="#1E2E50"/><rect x="101" y="96" width="28" height="26" fill="#1E2E50"/><rect x="107" y="80" width="16" height="18" fill="#E5484D"/><rect x="110" y="64" width="10" height="18" fill="#3DDC84"/>`;
      s += `<path d="M113 64L115 30 117 64Z" fill="#FFE7A8"/>` + windows([100, 108, 116, 124], [128, 142, 156, 170, 184, 198, 212], 3, 6, "#FFE7A8");
      s += tree(178, 238, 78);
      return s;
    },
    tokyo() {
      let s = `<rect x="12" y="170" width="44" height="68" fill="#14223F"/><rect x="150" y="186" width="40" height="52" fill="#1A2A4A"/>` + windows([18, 30, 42], [180, 194, 208], 5, 7) + windows([156, 168, 180], [196, 210], 5, 7);
      s += halo(120, 130, 78, 130, "#FF7A3A", 0.45);
      s += `<path d="M84 238C100 198 110 166 115 120L118 54h4l3 66c5 46 15 78 31 118h-12c-10-20-17-26-24-26s-14 6-24 26Z" fill="#F0642E"/>`;
      s += `<rect x="106" y="172" width="28" height="6" fill="#F7F3EC"/><rect x="111" y="122" width="18" height="5" fill="#F7F3EC"/><rect x="114" y="78" width="12" height="4" fill="#F7F3EC"/>`;
      s += `<rect x="102" y="146" width="36" height="11" rx="2" fill="#2A1C14"/><rect x="105" y="149" width="30" height="4" fill="${amber}"/><rect x="110" y="100" width="20" height="8" rx="2" fill="#2A1C14"/><rect x="112" y="102.5" width="16" height="3" fill="${amber}"/>`;
      s += `<path d="M118 54L120 18 122 54Z" fill="#F7F3EC"/><circle cx="120" cy="18" r="2.5" fill="#FF5C7A" class="xb"/>`;
      s += `<path d="M150 150Q178 160 206 150" fill="none" stroke="#2A1C14" stroke-width="1"/>`;
      [[158, 154], [170, 157], [182, 158], [194, 156]].forEach((p) => { s += `<ellipse cx="${p[0]}" cy="${p[1] + 7}" rx="5" ry="6.5" fill="#E5484D"/><rect x="${p[0] - 3}" y="${p[1]}" width="6" height="2" fill="#2A1C14"/><ellipse cx="${p[0]}" cy="${p[1] + 7}" rx="2.6" ry="4" fill="#FFB36B" opacity=".8"/>`; });
      return s;
    },
    taipei() {
      let s = `<rect x="14" y="176" width="40" height="62" fill="#14223F"/><rect x="156" y="182" width="44" height="56" fill="#1A2A4A"/>` + windows([20, 32, 44], [186, 200, 214], 5, 7) + windows([162, 174, 186], [192, 206, 220], 5, 7);
      s += halo(120, 120, 70, 130, "#6CF5D6", 0.3);
      s += `<path d="M96 238V206h48v32Z" fill="#1E3B4A"/>`;
      for (let i = 0; i < 8; i++) {
        const b = 206 - i * 17;
        s += `<path d="M100 ${b}H140L146 ${b - 17}H94Z" fill="#24485A" stroke="#3E7286" stroke-width="1"/><rect x="101" y="${b - 9}" width="38" height="2.2" fill="${amber}" opacity=".85"/>`;
      }
      s += `<rect x="108" y="58" width="24" height="12" fill="#24485A"/><rect x="112" y="48" width="16" height="11" fill="#24485A"/><path d="M120 48V12" stroke="#BFD6DE" stroke-width="2.4"/><circle cx="120" cy="12" r="2.6" fill="#FF5C7A" class="xb"/>`;
      const fw = (cx, cy, c) => { let f = ""; for (let a = 0; a < 12; a++) { const r = (a * Math.PI) / 6; f += `<path d="M${cx + Math.cos(r) * 5} ${cy + Math.sin(r) * 5}L${cx + Math.cos(r) * 15} ${cy + Math.sin(r) * 15}" stroke="${c}" stroke-width="1.8" stroke-linecap="round"/>`; } return `<g class="xfw">${f}</g>`; };
      s += fw(62, 56, "#FFD27A") + fw(176, 40, "#FF5C7A") + fw(188, 96, "#6CF5D6");
      return s;
    },
    vienna() {
      let s = halo(112, 130, 110, 110, warm, 0.35);
      s += `<path d="M112 130L74 238M112 130L150 238M90 186h44" stroke="#8A6A44" stroke-width="5" stroke-linecap="round"/>`;
      let w = `<circle cx="112" cy="130" r="80" fill="none" stroke="#E2BE84" stroke-width="3"/><circle cx="112" cy="130" r="70" fill="none" stroke="#E2BE84" stroke-width="1.2" opacity=".6"/>`;
      for (let i = 0; i < 12; i++) { const a = (i * Math.PI) / 6; w += `<path d="M112 130L${112 + Math.cos(a) * 80} ${130 + Math.sin(a) * 80}" stroke="#E2BE84" stroke-width="1" opacity=".55"/>`; }
      for (let i = 0; i < 12; i++) { const a = (i * Math.PI) / 6 + 0.26; const x = 112 + Math.cos(a) * 80, y = 130 + Math.sin(a) * 80; w += `<g transform="translate(${x} ${y})"><rect class="xg" x="-6" y="-3" width="12" height="10" rx="2" fill="#C23B4E"/><rect x="-3.5" y="-0.5" width="7" height="4" fill="${amber}"/></g>`; }
      s += `<g class="xwheel">${w}</g><circle cx="112" cy="130" r="5" fill="#E2BE84"/>`;
      s += `<path d="M160 238v-38l22-16 22 16v38Z" fill="#6B4426"/><path d="M156 202l26-20 26 20" fill="none" stroke="#EEF2FA" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/><rect x="168" y="208" width="28" height="18" rx="2" fill="#FFD9A0"/>`;
      s += bulbs([[162, 204, 2], [170, 198, 2], [178, 192, 2], [186, 192, 2], [194, 198, 2], [202, 204, 2]]);
      return s;
    }
  };

  function jamcat() {
    return `<svg class="xcat" x="206" y="122" width="150" height="180" viewBox="84 0 292 355">
<path d="M262 320C320 326 344 290 334 250C328 226 346 210 358 220" fill="none" stroke="#B4C2DE" stroke-width="16" stroke-linecap="round"/><circle cx="358" cy="220" r="9" fill="#6CF5D6"/>
<path d="M150 336C140 268 168 222 210 222S280 268 270 336Z" fill="#DCE3F2"/>
<rect x="192" y="266" width="48" height="32" rx="14" fill="#071028"/><path d="M197 282h7l5-8 7 16 6-10h12" fill="none" stroke="#6CF5D6" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
<ellipse cx="174" cy="338" rx="24" ry="11" fill="#C9D3EC"/><ellipse cx="246" cy="338" rx="24" ry="11" fill="#C9D3EC"/>
<path d="M172 256q-6 40 0 72" stroke="#C9D3EC" stroke-width="22" stroke-linecap="round" fill="none"/>
<g class="xwave"><path d="M250 258q28-18 40-58" stroke="#C9D3EC" stroke-width="22" stroke-linecap="round" fill="none"/><ellipse cx="292" cy="194" rx="15" ry="13" fill="#DCE3F2"/></g>
<path d="M126 132L136 44Q140 34 149 41L208 94Z" fill="#DCE3F2"/><path d="M143 112L149 62 188 96Z" fill="#6CF5D6" opacity=".55"/>
<path d="M294 132L284 44Q280 34 271 41L212 94Z" fill="#DCE3F2"/><path d="M277 112L271 62 232 96Z" fill="#6CF5D6" opacity=".55"/>
<rect x="110" y="78" width="200" height="144" rx="68" fill="#E8EDF8"/>
<rect x="133" y="102" width="154" height="96" rx="44" fill="#071028"/>
<g class="xeyes"><ellipse cx="178" cy="146" rx="21" ry="26" fill="#6CF5D6"/><circle cx="186" cy="136" r="7" fill="#fff"/><circle cx="171" cy="155" r="3" fill="#fff" opacity=".75"/>
<ellipse cx="242" cy="146" rx="21" ry="26" fill="#6CF5D6"/><circle cx="250" cy="136" r="7" fill="#fff"/><circle cx="235" cy="155" r="3" fill="#fff" opacity=".75"/></g>
<path d="M205 175h10l-5 6z" fill="#FF8FB1" stroke="#FF8FB1" stroke-width="2" stroke-linejoin="round"/>
<path d="M199 186q5.5 5 11 0q5.5 5 11 0" fill="none" stroke="#6CF5D6" stroke-width="3.5" stroke-linecap="round"/>
<g stroke="#B4C2DE" stroke-width="3" stroke-linecap="round"><path d="M128 160L90 152M128 172L92 179M292 160L330 152M292 172L328 179"/></g>
<ellipse cx="150" cy="209" rx="11" ry="5.5" fill="#FF8FB1" opacity=".45"/><ellipse cx="270" cy="209" rx="11" ry="5.5" fill="#FF8FB1" opacity=".45"/>
<path d="M158 224Q210 250 262 224L264 240Q210 268 156 240Z" fill="#E5484D"/><path d="M178 232v14M196 236v14M214 237v14M232 235v14M250 230v14" stroke="#F7F3EC" stroke-width="5" opacity=".9"/>
<path d="M236 238l10 40h22l-8-42Z" fill="#E5484D"/><path d="M240 252h22M244 266h22" stroke="#F7F3EC" stroke-width="5"/>
<path d="M214 92C222 50 262 26 300 30C324 33 342 48 348 66C330 58 310 62 304 96Z" fill="#E5484D"/>
<rect x="204" y="82" width="114" height="24" rx="12" fill="#F7F3EC" transform="rotate(5 261 94)"/><circle cx="350" cy="68" r="13" fill="#F7F3EC"/>
</svg>`;
  }

  return function scene(city) {
    if (!LANDMARKS[city]) city = "london";
    const k = "x" + (++n);
    const stars = [[24, 22], [70, 40], [160, 18], [214, 44], [250, 16], [340, 30], [196, 70], [40, 76]].map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="1.1" fill="#fff" opacity=".7"/>`).join("");
    const prints = [[18, 268], [34, 276], [52, 266], [68, 275], [86, 265], [102, 274], [120, 264], [136, 273], [154, 263], [170, 272], [188, 263], [204, 271]]
      .map((p, i) => `<ellipse class="xp" cx="${p[0]}" cy="${p[1]}" rx="3.4" ry="2.4" fill="#BCC8DF" style="animation-delay:${(0.15 + i * 0.2).toFixed(2)}s"/>`).join("");
    const notes = [[250, 150, 0], [300, 136, 0.8], [276, 160, 1.6], [320, 158, 2.4]]
      .map((p) => `<g class="xnote" style="animation-delay:${p[2]}s"><path d="M${p[0]} ${p[1]}v-14l9-2v13" fill="none" stroke="#FFD27A" stroke-width="2" stroke-linecap="round"/><circle cx="${p[0] - 3}" cy="${p[1]}" r="3.4" fill="#FFD27A"/><circle cx="${p[0] + 6}" cy="${p[1] - 3}" r="3.4" fill="#FFD27A"/></g>`).join("");
    const name = (XMAS_CITIES[city] || XMAS_CITIES.london).en;
    return `<svg class="xscene" viewBox="0 0 360 300" role="img" aria-label="Jamcat the robot cat waving in the snow in ${name}">
<defs><linearGradient id="${k}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0A1530"/><stop offset=".62" stop-color="#1C2F57"/><stop offset="1" stop-color="#46507A"/></linearGradient>
<radialGradient id="${k}g" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#FFC86B" stop-opacity=".45"/><stop offset="1" stop-color="#FFC86B" stop-opacity="0"/></radialGradient></defs>
<rect width="360" height="300" fill="url(#${k}s)"/>${stars}
<circle cx="304" cy="54" r="26" fill="#FFF4DA" opacity=".14"/><circle cx="304" cy="54" r="17" fill="#FFF4DA" opacity=".92"/>
<path d="M0 238V200h22v-14h20v52h10v-30h26v30h220v-46h18v-18h24v24h20v46Z" fill="#101C38"/>
<ellipse cx="170" cy="250" rx="240" ry="70" fill="url(#${k}g)"/>
${LANDMARKS[city]()}
<path d="M0 240Q50 226 110 236T230 232T360 236V300H0Z" fill="#EEF2FA"/>
<path d="M0 262Q80 250 170 260T360 256V300H0Z" fill="#DCE4F3"/>
${prints}
<g class="xwalk"><g class="xbob">${jamcat()}</g></g>
${notes}
</svg>`;
  };
})();

window.XMAS_SCENE_FOR = XMAS_SCENE;

/* =========================================================================
   THE CARD PAGE
   ========================================================================= */
(function () {
  const page = document.getElementById("xmas-card");
  if (!page) return; // the studio also loads this file, for the scene pictures

  const S = XMAS_SETTINGS;
  let data = {};
  try { data = JSON.parse(document.getElementById("card-data").textContent || "{}") || {}; } catch (e) { data = {}; }
  const q = new URLSearchParams(location.search);
  const preview = q.get("preview") === "1";
  if (preview) { // the studio previews cards that are not saved yet
    ["name", "msg", "city", "lang", "song"].forEach((f) => { if (q.get(f) !== null) data[f] = q.get(f); });
    if (q.get("cn") !== null) data.cn = q.get("cn") === "1";
  }
  const lang = XMAS_WORDS[data.lang] ? data.lang : "en";
  const W = XMAS_WORDS[lang];
  const city = XMAS_CITIES[data.city] ? data.city : "london";
  const from = data.from || S.from;
  const cn = !!data.cn;
  const ny = Date.now() >= Date.parse(S.newYearFrom);
  const id = /^[a-z0-9-]{3,48}$/.test(data.id || "") ? data.id : "";
  const song = S.songs[data.song] || S.songs[S.song];

  document.documentElement.lang = lang === "en" ? "en-GB" : lang;
  document.documentElement.dataset.snow = S.snow;

  const $ = (s) => document.querySelector(s);
  const set = (s, t) => { const el = $(s); if (el) el.textContent = t; };

  $("#scene").innerHTML = XMAS_SCENE(city);
  set("#where-text", W.where(XMAS_CITIES[city][lang]));
  set("#dear", W.dear(data.name || ""));
  const msg = data.msg || W.msg;
  set("#msg", msg);
  const long = lang === "en" ? 260 : 110, longer = lang === "en" ? 560 : 240;
  if (msg.length > long) $(".note").classList.add("long");
  if (msg.length > longer) $(".note").classList.add("longer");
  set("#sign", from);
  set("#music-label", W.music);
  set("#playing-label", song ? song.title : W.playing);
  set("#gift-label", W.gift);
  set("#gift-title", W.giftTitle);
  set("#gift-sub", W.giftSub);
  set("#listen-label", W.listen);
  set("#love", W.love(from, ny));
  set("#share-label", W.share);
  $("#tv-play").setAttribute("aria-label", W.play);
  set("#tv-title", S.videoTitle);

  /* ---- quiet open tracking: only Kenny sees it, in the studio ---- */
  const sent = {};
  function track(type, once) {
    if (!id || preview) return;
    if (once && sent[type]) return;
    sent[type] = true;
    const body = JSON.stringify({ for: id, type: type });
    try { if (navigator.sendBeacon && navigator.sendBeacon(S.eventUrl, body)) return; } catch (e) { /* fall through */ }
    fetch(S.eventUrl, { method: "POST", body: body, keepalive: true }).catch(() => {});
  }
  // Counted only when a person is really looking: link-preview robots don't run this.
  function countOpen() { setTimeout(() => { if (document.visibilityState === "visible") track("open", true); }, 1500); }
  if (document.visibilityState === "visible") countOpen();
  else document.addEventListener("visibilitychange", function v() { if (document.visibilityState === "visible") { countOpen(); document.removeEventListener("visibilitychange", v); } });

  /* ---- the film ---- */
  const tv = $("#tv");
  const useFile = cn || !S.videoId;
  if (useFile && !S.videoFile) tv.hidden = true;
  function playFilm() {
    track("video", true);
    if (useFile) {
      if (!S.videoFile) return;
      tv.innerHTML = `<video src="${S.videoFile}" controls autoplay playsinline></video>`;
    } else {
      tv.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${S.videoId}?autoplay=1&rel=0&playsinline=1" title="${S.videoTitle}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`;
    }
    tv.classList.add("on");
  }
  $("#tv-play").addEventListener("click", playFilm);

  /* ---- the music ---- */
  const audio = $("#audio");
  const btn = $("#music");
  function showPlaying(on) { btn.classList.toggle("on", on); btn.setAttribute("aria-pressed", on ? "true" : "false"); $("#scene").classList.toggle("playing", on); }
  btn.addEventListener("click", () => {
    track("music", true);
    if (!song) { // no song file: play the film instead
      $("#gift").scrollIntoView({ behavior: "smooth", block: "start" });
      if (!tv.classList.contains("on") && !tv.hidden) playFilm();
      showPlaying(true);
      return;
    }
    if (audio.paused) {
      if (!audio.src) { audio.src = song.file; audio.addEventListener("loadedmetadata", () => { if (song.start) audio.currentTime = song.start; }, { once: true }); }
      audio.volume = 0; audio.play().then(() => { showPlaying(true); let v = 0; const t = setInterval(() => { v = Math.min(1, v + 0.05); audio.volume = v; if (v >= 1) clearInterval(t); }, 120); }).catch(() => showPlaying(false));
    } else { audio.pause(); showPlaying(false); }
  });

  /* ---- listen buttons ---- */
  const list = $("#listen");
  S.listen.filter((l) => l.url && (!cn || l.cn)).forEach((l) => {
    const a = document.createElement("a");
    a.href = l.url; a.target = "_blank"; a.rel = "noopener noreferrer"; a.className = "chip chip-" + l.key;
    a.innerHTML = '<span class="dot" aria-hidden="true"></span>';
    a.appendChild(document.createTextNode(l.label));
    a.addEventListener("click", () => track(l.key, true));
    list.appendChild(a);
  });
  if (!list.children.length) { list.hidden = true; $("#listen-label").hidden = true; }

  /* ---- gift seen ---- */
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { track("gift", true); io.disconnect(); } }), { threshold: 0.4 });
    io.observe($("#gift"));
  }

  /* ---- share: sends the general card, never the friend's own message ---- */
  $("#share").addEventListener("click", async () => {
    track("share", true);
    const url = "https://card.jaemi.uk/";
    try { if (navigator.share) { await navigator.share({ title: "A little Christmas jazz", url: url }); return; } } catch (e) { return; }
    try { await navigator.clipboard.writeText(url); } catch (e) { /* ignore */ }
    const t = $("#toast"); t.textContent = W.copied; t.classList.add("show"); setTimeout(() => t.classList.remove("show"), 2200);
  });
})();
