/* Jamcat's Birthday Jazz Card (jaemi.uk/bday/, sent as card.jaemispace.com/b-xxxxxxxx).
   One page, every friend: the Worker in /workers/xmas-card fills in the
   friend's name, message, city, language, song and birthday. Without it, the
   page shows a general "Happy Birthday" card.

   =========================================================================
   SETTINGS: the only part you should need to change.
   -------------------------------------------------------------------------
   from        Your name at the bottom of every card.
   songs       The songs a card can play. You pick one per friend in the panel.
               Each is an MP3 in /bday/music/, served from your own site, so it
               also plays in mainland China. To add one of your own tracks: put
               the MP3 in /bday/music/ and add a line here (the panel picks it up).
   song        The song a card plays if you didn't pick one.
   albums      The "birthday playlist" gift: your Jamie's Jazz Rooms albums.
               Each has a Spotify and an Apple Music link (search links for now;
               paste the album's own links when you have them). cn = Apple Music
               link, used for friends in mainland China.
   film        Your Japan travel jazz film, shown as a little TV in the gift.
               videoId = the part after "watch?v=" in its YouTube link. While it is
               empty, the TV opens your channel instead. file = optional MP4 on
               your own site, for friends in mainland China (YouTube is blocked
               there); with no file, they don't see the TV.
   channel     Your Jamie's Jazz Rooms YouTube link (not shown in mainland China).
   site        The "Jamcat lives at…" link at the bottom of the card.
   belatedDays If a friend opens the card this many days or more after their
               birthday, it says "Happy belated birthday" instead.
   ========================================================================= */
const BDAY_SETTINGS = {
  from: "Kenny",
  songs: {
    jazz:  { title: "Happy Birthday · jazz waltz", file: "/bday/music/happy-birthday-jazz-waltz.mp3", mood: "warm, piano and vibraphone" },
    bossa: { title: "Happy Birthday · bossa nova", file: "/bday/music/happy-birthday-bossa.mp3", mood: "sunny, guitar and flute" },
    box:   { title: "Happy Birthday · music box", file: "/bday/music/happy-birthday-music-box.mp3", mood: "soft and sweet" }
  },
  song: "jazz",
  albums: [
    { key: "bossa", title: "Morning Bossa", colours: ["#FFB36B", "#FF6F91"],
      spotify: "https://open.spotify.com/search/Morning%20Bossa%20Jamie%27s%20Jazz%20Rooms",
      apple: "https://music.apple.com/search?term=Morning%20Bossa%20Jamie%27s%20Jazz%20Rooms" },
    { key: "tokyo", title: "Tokyo Jazz Bar", colours: ["#B9A4FF", "#3A2A6A"],
      spotify: "https://open.spotify.com/album/6dTZBHdUPofhLxE3CwWYR1",
      apple: "https://music.apple.com/search?term=Tokyo%20Jazz%20Bar%20Jamie%27s%20Jazz%20Rooms" }
  ],
  film: { videoId: "vuNu74EPEi0", title: "Come to Japan With Me · Mt. Fuji, cherry blossoms & café jazz", file: "" },
  channel: "https://www.youtube.com/@JamiesJazzRooms",
  site: "https://jaemispace.com/?from=birthday-card",
  belatedDays: 2,
  eventUrl: "/bday/api/event"
};

/* ---------- words in three languages ---------- */
const BDAY_WORDS = {
  "en": {
    hb: "Happy Birthday", late: "Happy belated birthday", nth: (n) => "Happy " + n + ordinal(n) + " Birthday",
    hi: (n) => n ? n + "!" : "to you!",
    blow: "Make a wish, then blow", blown: "Your wish is safe with Jamcat", again: "Light the candles again",
    play: "Play music",
    dear: (n) => n ? "Dear " + n + "," : "Dear friend,",
    msg: "Wishing you a year of good music,\ngood food and good people.",
    gift: "Your gift", giftTitle: "A little gift", giftSub: "Travel jazz from Japan, and a birthday playlist", film: "Play the Japan film",
    listen: "Tap a record to listen", channel: "More on YouTube",
    love: (f) => "Happy birthday, love " + f,
    where: (c) => "Jamcat in " + c,
    home: "Jamcat lives at"
  },
  "zh-Hant": {
    hb: "生日快樂", late: "遲來的生日快樂", nth: (n) => n + " 歲生日快樂",
    hi: (n) => n ? n + "！" : "！",
    blow: "許個願，吹蠟燭", blown: "你的願望 Jamcat 幫你保密", again: "再點一次蠟燭",
    play: "播放音樂",
    dear: (n) => n ? "親愛的" + n + "：" : "親愛的朋友：",
    msg: "祝你新的一歲\n有好音樂、好食物、好朋友。",
    gift: "打開小禮物", giftTitle: "一份小禮物", giftSub: "一段日本旅行爵士，和一份生日歌單", film: "播放日本影片",
    listen: "點唱片就可以聽", channel: "YouTube 上還有更多",
    love: (f) => "生日快樂！" + f,
    where: (c) => "Jamcat 在" + c,
    home: "Jamcat 住在"
  },
  "zh-Hans": {
    hb: "生日快乐", late: "迟来的生日快乐", nth: (n) => n + " 岁生日快乐",
    hi: (n) => n ? n + "！" : "！",
    blow: "许个愿，吹蜡烛", blown: "你的愿望 Jamcat 帮你保密", again: "再点一次蜡烛",
    play: "播放音乐",
    dear: (n) => n ? "亲爱的" + n + "：" : "亲爱的朋友：",
    msg: "祝你新的一岁\n有好音乐、好食物、好朋友。",
    gift: "打开小礼物", giftTitle: "一份小礼物", giftSub: "一段日本旅行爵士，和一份生日歌单", film: "播放日本影片",
    listen: "点唱片就可以听", channel: "YouTube 上还有更多",
    love: (f) => "生日快乐！" + f,
    where: (c) => "Jamcat 在" + c,
    home: "Jamcat 住在"
  }
};
function ordinal(n) { const s = ["th", "st", "nd", "rd"], v = n % 100; return s[(v - 20) % 10] || s[v] || s[0]; }

const BDAY_CITIES = {
  hongkong:  { "en": "Hong Kong",  "zh-Hant": "香港",   "zh-Hans": "香港" },
  taipei:    { "en": "Taipei",     "zh-Hant": "台北",   "zh-Hans": "台北" },
  shanghai:  { "en": "Shanghai",   "zh-Hant": "上海",   "zh-Hans": "上海" },
  tokyo:     { "en": "Tokyo",      "zh-Hant": "東京",   "zh-Hans": "东京" },
  singapore: { "en": "Singapore",  "zh-Hant": "新加坡", "zh-Hans": "新加坡" },
  sydney:    { "en": "Sydney",     "zh-Hant": "悉尼",   "zh-Hans": "悉尼" },
  london:    { "en": "London",     "zh-Hant": "倫敦",   "zh-Hans": "伦敦" },
  paris:     { "en": "Paris",      "zh-Hant": "巴黎",   "zh-Hans": "巴黎" },
  newyork:   { "en": "New York",   "zh-Hant": "紐約",   "zh-Hans": "纽约" },
  anywhere:  { "en": "your town",  "zh-Hant": "你的小鎮", "zh-Hans": "你的小镇" }
};

/* =========================================================================
   SCENES: Jamcat brings a birthday cake to the friend's city.
   Drawn here, so nothing loads from other websites.
   ========================================================================= */
const BDAY_SCENE = (function () {
  let n = 0, h = 0;
  const SKIES = {
    sunset: { top: "#2A1A4E", mid: "#8C3B6E", low: "#F08A5D", horizon: "#FFC98F",
      b1: "#3A2450", b2: "#4A2F60", b3: "#56376A", mount: "#6A3A6E", win: "#FFD27A",
      water1: "#5A3168", water2: "#C26A72", ground: "#2B1D3E", edge: "#4B3360" },
    night: { top: "#140C30", mid: "#2A1A5C", low: "#4B2C7E", horizon: "#6A3A8A",
      b1: "#1E1440", b2: "#281A52", b3: "#33225E", mount: "#24184C", win: "#FFD27A",
      water1: "#1E1448", water2: "#4A3080", ground: "#1A1236", edge: "#33245C" }
  };
  let P = SKIES.sunset;

  function halo(cx, cy, rx, ry, color, o) {
    const id = "bh" + n + "_" + (++h);
    return `<defs><radialGradient id="${id}"><stop offset="0" stop-color="${color}" stop-opacity="${o || 0.4}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient></defs><ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="url(#${id})"/>`;
  }
  function windows(xs, ys, w, ht, color) {
    let s = "";
    xs.forEach((x) => ys.forEach((y, i) => {
      if ((x + y + i) % 3 !== 0) s += `<rect x="${x}" y="${y}" width="${w}" height="${ht}" rx=".8" fill="${color || P.win}" opacity="${0.5 + ((x * y) % 4) / 10}"/>`;
    }));
    return s;
  }
  function range(a, b, step) { const r = []; for (let v = a; v <= b; v += step) r.push(v); return r; }
  function water(y1, y2) {
    let s = `<rect x="0" y="${y1}" width="360" height="${y2 - y1}" fill="${P.water1}"/>`;
    s += `<rect x="0" y="${y1}" width="360" height="3" fill="${P.water2}" opacity=".6"/>`;
    for (let i = 0; i < 26; i++) {
      const x = (i * 53) % 340 + 8, y = y1 + 6 + ((i * 17) % (y2 - y1 - 10));
      s += `<rect class="bwater" x="${x}" y="${y}" width="${6 + (i % 4) * 4}" height="1.4" rx=".7" fill="${i % 3 ? P.win : "#FFFFFF"}" opacity=".55" style="animation-delay:${(i % 6) * .35}s"/>`;
    }
    return s;
  }
  function firework(cx, cy, c, r) {
    let f = "";
    r = r || 15;
    for (let a = 0; a < 12; a++) { const t = (a * Math.PI) / 6; f += `<path d="M${cx + Math.cos(t) * r * .35} ${cy + Math.sin(t) * r * .35}L${cx + Math.cos(t) * r} ${cy + Math.sin(t) * r}" stroke="${c}" stroke-width="1.8" stroke-linecap="round"/>`; }
    return `<g class="bfw">${f}</g>`;
  }

  /* each landmark sits roughly between x 6 and 205; land at y 238, water cities 206-240 */
  const LANDMARKS = {
    hongkong() {
      let s = `<path d="M0 178Q40 150 78 120Q96 108 112 124Q150 156 200 150Q240 146 260 170L260 206H0Z" fill="${P.mount}"/>`;
      s += `<rect x="6" y="150" width="20" height="56" fill="${P.b2}"/><rect x="54" y="132" width="18" height="74" fill="${P.b1}"/><rect x="96" y="146" width="20" height="60" fill="${P.b2}"/><rect x="186" y="156" width="22" height="50" fill="${P.b1}"/>`;
      s += windows([9, 15, 21], range(156, 198, 8), 3, 4) + windows([57, 64], range(138, 198, 8), 3, 4) + windows([99, 106], range(152, 198, 8), 3, 4) + windows([189, 196], range(162, 198, 8), 3, 4);
      // IFC
      s += `<path d="M30 206V82h16v124Z" fill="${P.b3}"/><path d="M31 82l2-8h10l2 8Z M33 74l2-6h6l2 6Z M35 68l3-7 3 7Z" fill="${P.b3}"/>`;
      s += `<path d="M34 92v110M38 92v110M42 92v110" stroke="${P.win}" stroke-width="1" opacity=".5"/>`;
      // Bank of China
      s += `<path d="M126 206V112l12-22 12 22v94Z" fill="${P.b1}"/><path d="M138 90v-18M144 100v-14" stroke="${P.b3}" stroke-width="1.6"/>`;
      s += `<path d="M126 112L150 140M150 112L126 140M126 140L150 168M150 140L126 168M126 168L150 196M150 168L126 196" stroke="#BFD6E8" stroke-width="1" opacity=".7"/>`;
      // Central Plaza
      s += `<path d="M160 206V104h18v102Z" fill="${P.b3}"/><path d="M160 104l9-10 9 10Z" fill="${P.b3}"/><path d="M169 94V76" stroke="${P.b3}" stroke-width="1.4"/><circle cx="169" cy="76" r="1.8" fill="#FF6F91" class="bb"/>`;
      s += windows([163, 168, 173], range(110, 198, 7), 2.5, 3.5, "#9CF0FF");
      s += water(206, 240);
      // Star Ferry
      s += `<g class="bferry"><path d="M62 228h52l-5 8H68Z" fill="#2E7D4F"/><rect x="70" y="220" width="36" height="8" rx="1.5" fill="#F4F1EA"/><rect x="73" y="222" width="30" height="3" fill="${P.win}" opacity=".85"/><path d="M88 220v-7" stroke="#F4F1EA" stroke-width="1.6"/></g>`;
      return s;
    },
    taipei() {
      let s = `<path d="M0 196Q50 156 100 182Q150 150 210 176Q250 160 270 190V238H0Z" fill="${P.mount}"/>`;
      s += `<rect x="14" y="176" width="40" height="62" fill="${P.b1}"/><rect x="156" y="182" width="44" height="56" fill="${P.b2}"/>` + windows([20, 32, 44], [186, 200, 214], 5, 7) + windows([162, 174, 186], [192, 206, 220], 5, 7);
      s += halo(120, 120, 70, 130, "#6CF5D6", 0.25);
      s += `<path d="M96 238V206h48v32Z" fill="#1E3B4A"/>`;
      for (let i = 0; i < 8; i++) {
        const b = 206 - i * 17;
        s += `<path d="M100 ${b}H140L146 ${b - 17}H94Z" fill="#24485A" stroke="#3E7286" stroke-width="1"/><rect x="101" y="${b - 9}" width="38" height="2.2" fill="${P.win}" opacity=".85"/>`;
      }
      s += `<rect x="108" y="58" width="24" height="12" fill="#24485A"/><rect x="112" y="48" width="16" height="11" fill="#24485A"/><path d="M120 48V12" stroke="#BFD6DE" stroke-width="2.4"/><circle cx="120" cy="12" r="2.6" fill="#FF6F91" class="bb"/>`;
      s += `<text x="120" y="190" text-anchor="middle" font-size="8" font-weight="700" fill="#FFD27A" font-family="system-ui,sans-serif" opacity=".95">HBD</text>`;
      return s;
    },
    shanghai() {
      let s = `<rect x="8" y="160" width="24" height="46" fill="${P.b2}"/><rect x="196" y="150" width="14" height="56" fill="${P.b2}"/>` + windows([11, 18, 25], range(166, 198, 8), 3, 4) + windows([199, 204], range(156, 198, 8), 3, 4);
      // Shanghai Tower
      s += `<path d="M150 206C150 140 156 90 166 40C176 90 182 140 182 206Z" fill="${P.b3}"/><path d="M160 200C160 140 163 92 166 46" stroke="#BFD6E8" stroke-width="1" fill="none" opacity=".6"/>`;
      // Jin Mao
      s += `<path d="M184 206V110h12v96Z" fill="${P.b1}"/>`;
      for (let i = 0; i < 6; i++) s += `<path d="M${184 + i} ${110 - i * 8}h${12 - i * 2}v8h-${12 - i * 2}Z" fill="${P.b1}"/>`;
      s += `<path d="M190 62V48" stroke="${P.b1}" stroke-width="1.4"/>`;
      // Oriental Pearl Tower
      s += `<path d="M84 206L96 150M108 206L96 150M96 206V60" stroke="#C9B7D8" stroke-width="4" stroke-linecap="round"/>`;
      s += `<path d="M88 206L96 150 104 206" stroke="#C9B7D8" stroke-width="2" fill="none"/>`;
      s += `<circle cx="96" cy="150" r="17" fill="#E25C8C"/><circle cx="91" cy="145" r="6" fill="#FF9BBE" opacity=".7"/>`;
      s += `<circle cx="96" cy="96" r="10" fill="#E25C8C"/><circle cx="93" cy="93" r="3.5" fill="#FF9BBE" opacity=".7"/>`;
      s += `<circle cx="96" cy="66" r="4.5" fill="#E25C8C"/><path d="M96 62V30" stroke="#C9B7D8" stroke-width="2"/><circle cx="96" cy="30" r="2.2" fill="#FFD27A" class="bb"/>`;
      s += `<rect x="40" y="176" width="26" height="30" fill="${P.b1}"/><rect x="118" y="168" width="24" height="38" fill="${P.b2}"/>` + windows([44, 52, 60], range(182, 198, 8), 3, 4) + windows([122, 130, 136], range(174, 198, 8), 3, 4);
      s += water(206, 240);
      return s;
    },
    tokyo() {
      let s = `<path d="M150 206L196 150Q204 142 212 150L262 206Z" fill="${P.mount}"/><path d="M188 160L196 150Q204 142 212 150L220 160L212 156L204 162L196 156Z" fill="#F4F1EA" opacity=".9"/>`;
      s += `<rect x="12" y="170" width="44" height="68" fill="${P.b1}"/><rect x="150" y="186" width="40" height="52" fill="${P.b2}"/>` + windows([18, 30, 42], [180, 194, 208], 5, 7) + windows([156, 168, 180], [196, 210], 5, 7);
      s += halo(120, 130, 78, 130, "#FF7A3A", 0.35);
      s += `<path d="M84 238C100 198 110 166 115 120L118 54h4l3 66c5 46 15 78 31 118h-12c-10-20-17-26-24-26s-14 6-24 26Z" fill="#F0642E"/>`;
      s += `<rect x="106" y="172" width="28" height="6" fill="#F7F3EC"/><rect x="111" y="122" width="18" height="5" fill="#F7F3EC"/><rect x="114" y="78" width="12" height="4" fill="#F7F3EC"/>`;
      s += `<rect x="102" y="146" width="36" height="11" rx="2" fill="#2A1C14"/><rect x="105" y="149" width="30" height="4" fill="${P.win}"/><rect x="110" y="100" width="20" height="8" rx="2" fill="#2A1C14"/><rect x="112" y="102.5" width="16" height="3" fill="${P.win}"/>`;
      s += `<path d="M118 54L120 18 122 54Z" fill="#F7F3EC"/><circle cx="120" cy="18" r="2.5" fill="#FF5C7A" class="bb"/>`;
      s += `<path d="M10 150Q40 162 70 150" fill="none" stroke="#2A1C14" stroke-width="1"/>`;
      [[18, 154], [30, 157], [42, 158], [54, 156]].forEach((p) => { s += `<ellipse cx="${p[0]}" cy="${p[1] + 7}" rx="5" ry="6.5" fill="#E5484D"/><rect x="${p[0] - 3}" y="${p[1]}" width="6" height="2" fill="#2A1C14"/><ellipse cx="${p[0]}" cy="${p[1] + 7}" rx="2.6" ry="4" fill="#FFB36B" opacity=".8"/>`; });
      return s;
    },
    singapore() {
      let s = `<rect x="6" y="150" width="18" height="56" fill="${P.b2}"/><rect x="28" y="132" width="16" height="74" fill="${P.b1}"/>` + windows([9, 16], range(156, 198, 8), 3, 4) + windows([31, 38], range(138, 198, 8), 3, 4);
      [60, 94, 128].forEach((x, i) => {
        s += `<path d="M${x} 206L${x + 2} 118H${x + 20}L${x + 22} 206Z" fill="${P.b3}"/>`;
        s += windows([x + 5, x + 11, x + 16], range(124, 198, 7), 2.5, 3.5);
      });
      s += `<path d="M52 110H158Q166 110 170 114H52Z" fill="#D9D2E6"/><path d="M56 110q6-5 14-1q8-5 16-1q8-5 16-1q8-5 16-1q8-5 16-1q8-5 16-1" stroke="#7FD9A8" stroke-width="2" fill="none"/>`;
      [[176, 168, "#B9A4FF"], [192, 176, "#FF6F91"], [204, 160, "#6CF5D6"]].forEach((t) => {
        s += `<path d="M${t[0]} 206L${t[0] - 2} ${t[1]}M${t[0]} 206L${t[0] + 2} ${t[1]}" stroke="#6B4E7A" stroke-width="2.4"/><path d="M${t[0] - 10} ${t[1]}Q${t[0]} ${t[1] - 10} ${t[0] + 10} ${t[1]}Z" fill="${t[2]}" opacity=".85" class="bb"/>`;
      });
      s += water(206, 240);
      return s;
    },
    sydney() {
      let s = `<path d="M-4 206Q40 120 86 206" fill="none" stroke="#8A97B8" stroke-width="5"/><path d="M-4 206Q40 136 86 206" fill="none" stroke="#8A97B8" stroke-width="2"/>`;
      for (let i = 0; i < 9; i++) { const x = 2 + i * 9; const y = 206 - Math.sin(((x + 4) / 90) * Math.PI) * 70; s += `<path d="M${x} ${y + 4}V${Math.min(206, y + 22)}" stroke="#8A97B8" stroke-width="1"/>`; }
      s += `<rect x="-4" y="184" width="100" height="5" fill="#6E7A9A"/><rect x="80" y="170" width="10" height="36" fill="#7A6A8A"/>`;
      s += `<rect x="100" y="196" width="104" height="10" fill="#C9B79A"/>`;
      const sail = (x, w, ht, c) => `<path d="M${x} 196Q${x + w * .2} ${196 - ht} ${x + w} ${196 - ht * .9}Q${x + w * .7} ${196 - ht * .4} ${x + w * .95} 196Z" fill="${c}"/>`;
      s += sail(108, 40, 50, "#F4F1EA") + sail(132, 40, 62, "#FFFFFF") + sail(158, 34, 48, "#F4F1EA") + sail(176, 26, 34, "#E8E2D8");
      s += `<path d="M112 196Q120 170 146 152M136 196Q146 160 170 136" stroke="#C9C2B6" stroke-width="1" fill="none"/>`;
      s += water(206, 240);
      return s;
    },
    london() {
      let s = `<path d="M8 238V176h12v-10h5v10h12v-16h5v16h12v-10h5v10h18v62Z" fill="${P.b1}"/>`;
      s += windows([14, 26, 38, 50, 62, 74], [186, 200, 214], 5, 7);
      s += halo(125, 78, 44, 44, P.win, 0.45);
      s += `<rect x="108" y="98" width="34" height="140" fill="${P.b2}"/><rect x="104" y="94" width="42" height="8" fill="${P.b3}"/><rect x="102" y="62" width="46" height="33" fill="${P.b3}"/>`;
      s += `<circle cx="125" cy="78" r="13" fill="#FFE9B0"/><path d="M125 78V69M125 78h6" stroke="#3A2A1A" stroke-width="2" stroke-linecap="round"/>`;
      s += `<path d="M102 62L125 20 148 62Z" fill="${P.b2}"/><path d="M125 20V6" stroke="${P.b2}" stroke-width="2.4"/>`;
      s += windows([114, 124, 134], [112, 132, 152, 172, 192], 4, 9);
      s += `<rect x="168" y="194" width="24" height="44" rx="3" fill="#D42A2E"/><rect x="166" y="189" width="28" height="7" rx="3.5" fill="#B3201F"/>`;
      s += `<rect x="172" y="202" width="16" height="20" fill="#FFE9B0" opacity=".85"/><path d="M180 202v20M172 209h16M172 216h16" stroke="#B3201F" stroke-width="1.4"/>`;
      return s;
    },
    paris() {
      let s = halo(120, 140, 80, 130, "#FFC86B", 0.35);
      s += `<path d="M80 238C96 202 108 170 114 120L117 58h6l3 62c6 50 18 82 34 118h-14c-10-22-18-30-26-30s-16 8-26 30Z" fill="#D99A48"/>`;
      s += `<path d="M117 58L120 26 123 58Z" fill="#D99A48"/><path d="M120 26V12" stroke="#D99A48" stroke-width="2"/><circle cx="120" cy="12" r="3" fill="#FFF6D8"/>`;
      s += `<rect x="100" y="150" width="40" height="6" rx="1" fill="#9A622A"/><rect x="109" y="104" width="22" height="5" rx="1" fill="#9A622A"/>`;
      s += `<path d="M106 156L124 196M134 156L116 196M112 109L126 150M128 109L114 150" stroke="#9A622A" stroke-width="1.2" opacity=".7"/>`;
      s += `<rect x="10" y="178" width="44" height="60" fill="${P.b1}"/>` + windows([16, 28, 40], [186, 200, 214], 5, 7);
      s += `<rect x="160" y="176" width="44" height="62" fill="${P.b2}"/><path d="M156 192h52l-4 12h-44Z" fill="#E5484D"/><path d="M164 192v12M172 192v12M180 192v12M188 192v12M196 192v12" stroke="#F7F3EC" stroke-width="3"/>`;
      s += `<rect x="166" y="210" width="32" height="20" rx="2" fill="#FFD9A0" opacity=".9"/>`;
      return s;
    },
    newyork() {
      let s = `<rect x="14" y="110" width="40" height="128" fill="${P.b1}"/><rect x="60" y="140" width="30" height="98" fill="${P.b2}"/><rect x="150" y="128" width="40" height="110" fill="${P.b1}"/>`;
      s += windows([20, 30, 40], [120, 134, 148, 162, 176, 190, 204], 4, 6) + windows([66, 76], [150, 164, 178, 192, 206], 4, 6) + windows([156, 166, 176], [138, 152, 166, 180, 194, 208], 4, 6);
      s += halo(115, 76, 36, 50, "#FF6F91", 0.4);
      s += `<rect x="95" y="120" width="40" height="118" fill="${P.b3}"/><rect x="101" y="96" width="28" height="26" fill="${P.b3}"/><rect x="107" y="80" width="16" height="18" fill="#FF6F91"/><rect x="110" y="64" width="10" height="18" fill="#B9A4FF"/>`;
      s += `<path d="M113 64L115 30 117 64Z" fill="#FFE7A8"/>` + windows([100, 108, 116, 124], [128, 142, 156, 170, 184, 198, 212], 3, 6, "#FFE7A8");
      s += `<rect x="186" y="224" width="26" height="10" rx="3" fill="#FFC93C"/><rect x="190" y="218" width="16" height="7" rx="2" fill="#FFC93C"/><circle cx="192" cy="235" r="3" fill="#1A1207"/><circle cx="206" cy="235" r="3" fill="#1A1207"/>`;
      return s;
    },
    anywhere() {
      let s = `<path d="M0 200Q70 160 140 196Q200 170 270 200V238H0Z" fill="${P.mount}"/>`;
      const house = (x, w, ht, c) => `<rect x="${x}" y="${238 - ht}" width="${w}" height="${ht}" fill="${c}"/><path d="M${x - 4} ${238 - ht}L${x + w / 2} ${238 - ht - w * .5}L${x + w + 4} ${238 - ht}Z" fill="#C85A5A"/><rect x="${x + w * .3}" y="${238 - ht * .7}" width="${w * .4}" height="${ht * .3}" rx="1" fill="${P.win}"/>`;
      s += house(14, 34, 34, P.b2) + house(58, 28, 44, P.b3) + house(96, 40, 30, P.b2) + house(146, 30, 40, P.b3) + house(182, 24, 28, P.b2);
      s += `<g class="bair"><path d="M60 92Q60 58 82 58Q104 58 104 92Q104 104 88 114H76Q60 104 60 92Z" fill="#FF6F91"/><path d="M82 58Q72 80 76 114M82 58Q92 80 88 114" stroke="#FFD27A" stroke-width="3" fill="none"/><path d="M76 114l2 8M88 114l-2 8" stroke="#8A6A44"/><rect x="76" y="122" width="12" height="8" rx="1.5" fill="#8A6A44"/></g>`;
      return s;
    }
  };
  const WATER = ["hongkong", "shanghai", "singapore", "sydney"];

  function jamcat() {
    return `<svg class="bcat" x="206" y="122" width="150" height="180" viewBox="84 0 292 355" overflow="visible">
<path d="M262 320C320 326 344 290 334 250C328 226 346 210 358 220" fill="none" stroke="#B4C2DE" stroke-width="16" stroke-linecap="round"/><circle cx="358" cy="220" r="9" fill="#6CF5D6"/>
<path d="M150 336C140 268 168 222 210 222S280 268 270 336Z" fill="#DCE3F2"/>
<rect x="192" y="266" width="48" height="32" rx="14" fill="#071028"/><path d="M197 282h7l5-8 7 16 6-10h12" fill="none" stroke="#FF8FB1" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
<ellipse cx="174" cy="338" rx="24" ry="11" fill="#C9D3EC"/><ellipse cx="246" cy="338" rx="24" ry="11" fill="#C9D3EC"/>
<path d="M172 256q-6 40 0 72" stroke="#C9D3EC" stroke-width="22" stroke-linecap="round" fill="none"/>
<g class="bwave"><path d="M250 258q28-18 40-58" stroke="#C9D3EC" stroke-width="22" stroke-linecap="round" fill="none"/><ellipse cx="292" cy="194" rx="15" ry="13" fill="#DCE3F2"/></g>
<path d="M126 132L136 44Q140 34 149 41L208 94Z" fill="#DCE3F2"/><path d="M143 112L149 62 188 96Z" fill="#6CF5D6" opacity=".55"/>
<path d="M294 132L284 44Q280 34 271 41L212 94Z" fill="#DCE3F2"/><path d="M277 112L271 62 232 96Z" fill="#6CF5D6" opacity=".55"/>
<rect x="110" y="78" width="200" height="144" rx="68" fill="#E8EDF8"/>
<rect x="133" y="102" width="154" height="96" rx="44" fill="#071028"/>
<g class="beyes"><ellipse cx="178" cy="146" rx="21" ry="26" fill="#6CF5D6"/><circle cx="186" cy="136" r="7" fill="#fff"/><circle cx="171" cy="155" r="3" fill="#fff" opacity=".75"/>
<ellipse cx="242" cy="146" rx="21" ry="26" fill="#6CF5D6"/><circle cx="250" cy="136" r="7" fill="#fff"/><circle cx="235" cy="155" r="3" fill="#fff" opacity=".75"/></g>
<g class="bhappy"><path d="M160 150q18-22 36 0M224 150q18-22 36 0" fill="none" stroke="#6CF5D6" stroke-width="7" stroke-linecap="round"/></g>
<path d="M205 175h10l-5 6z" fill="#FF8FB1" stroke="#FF8FB1" stroke-width="2" stroke-linejoin="round"/>
<path d="M199 186q5.5 5 11 0q5.5 5 11 0" fill="none" stroke="#6CF5D6" stroke-width="3.5" stroke-linecap="round"/>
<g stroke="#B4C2DE" stroke-width="3" stroke-linecap="round"><path d="M128 160L90 152M128 172L92 179M292 160L330 152M292 172L328 179"/></g>
<ellipse cx="150" cy="209" rx="11" ry="5.5" fill="#FF8FB1" opacity=".55"/><ellipse cx="270" cy="209" rx="11" ry="5.5" fill="#FF8FB1" opacity=".55"/>
<path d="M188 226l22 10 22-10v24l-22-10-22 10Z" fill="#FF6F91"/><circle cx="210" cy="236" r="6" fill="#FF8FB1"/>
<g class="bhat"><path d="M176 88L226 -6L262 82Q220 100 176 88Z" fill="#B9A4FF"/>
<path d="M186 70L240 50M198 46L246 28M212 22L238 12" stroke="#FFD27A" stroke-width="7" stroke-linecap="round"/>
<circle cx="200" cy="60" r="4" fill="#FF6F91"/><circle cx="232" cy="72" r="4" fill="#6CF5D6"/><circle cx="222" cy="36" r="3.5" fill="#FF6F91"/>
<circle cx="226" cy="-8" r="12" fill="#FF6F91"/><circle cx="222" cy="-12" r="4" fill="#FFB3C6"/></g>
</svg>`;
  }

  function cake(age) {
    const cx = 150;
    let s = `<g class="bcake">`;
    s += `<g class="bglow">${halo(cx, 178, 70, 46, "#FFC86B", .55)}</g>`;
    // table
    s += `<path d="M${cx - 4} 262h8l4 28h-16Z" fill="#5A3E52"/><ellipse cx="${cx}" cy="292" rx="18" ry="3.5" fill="#4A3245"/>`;
    s += `<ellipse cx="${cx}" cy="262" rx="50" ry="8" fill="#7A5468"/><ellipse cx="${cx}" cy="260" rx="50" ry="8" fill="#F4E9F2"/>`;
    // bottom tier
    s += `<rect x="${cx - 36}" y="222" width="72" height="38" rx="7" fill="#FFB3C6"/>`;
    s += `<path d="M${cx - 36} 230q0-8 7-8h58q7 0 7 8v4q-6 6-10 0q-5 8-10 0q-5 9-11 0q-5 8-10 0q-5 9-11 0q-5 8-10 0q-4 7-10 0Z" fill="#FFF6FA"/>`;
    s += [-24, -12, 0, 12, 24].map((d, i) => `<circle cx="${cx + d}" cy="248" r="2.2" fill="${["#FFD27A", "#6CF5D6", "#B9A4FF", "#FFD27A", "#6CF5D6"][i]}"/>`).join("");
    // top tier
    s += `<rect x="${cx - 24}" y="200" width="48" height="24" rx="6" fill="#FFE7A8"/>`;
    s += `<path d="M${cx - 24} 207q0-7 6-7h36q6 0 6 7v3q-5 6-9 0q-4 7-8 0q-4 8-9 0q-4 7-8 0q-4 6-8 0Z" fill="#FF8FB1"/>`;
    s += `<circle cx="${cx - 14}" cy="201" r="3.4" fill="#E5484D"/><circle cx="${cx + 14}" cy="201" r="3.4" fill="#E5484D"/>`;
    // candles
    const digits = age ? String(age).slice(0, 3).split("") : null;
    const xs = digits ? digits.map((d, i) => cx + (i - (digits.length - 1) / 2) * 15) : [cx - 16, cx - 8, cx, cx + 8, cx + 16];
    if (digits) {
      digits.forEach((d, i) => {
        s += `<text x="${xs[i]}" y="201" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-weight="500" font-size="26" fill="#FF6F91" stroke="#FFF6FA" stroke-width="1.6" paint-order="stroke">${d}</text>`;
        s += `<path d="M${xs[i]} 182v-3" stroke="#3A2A1A" stroke-width="1.2"/>`;
      });
    } else {
      xs.forEach((x, i) => {
        const c = ["#6CF5D6", "#FF8FB1", "#FFD27A", "#B9A4FF", "#7CC8FF"][i];
        s += `<rect x="${x - 2}" y="${186 + (i % 2) * 2}" width="4" height="${15 - (i % 2) * 2}" rx="1" fill="${c}"/><path d="M${x - 2} ${190 + (i % 2) * 2}l4-2M${x - 2} ${195 + (i % 2) * 2}l4-2" stroke="#fff" stroke-width="1" opacity=".8"/><path d="M${x} ${186 + (i % 2) * 2}v-3" stroke="#3A2A1A" stroke-width="1"/>`;
      });
    }
    const top = digits ? 179 : null;
    xs.forEach((x, i) => {
      const y = top || (183 + (i % 2) * 2);
      s += `<g class="bflame" style="animation-delay:${(i * .13).toFixed(2)}s"><ellipse cx="${x}" cy="${y - 5}" rx="3.2" ry="5.6" fill="#FFB347"/><ellipse cx="${x}" cy="${y - 4}" rx="1.6" ry="3.2" fill="#FFF3C4"/></g>`;
      s += `<g class="bsmoke" style="animation-delay:${(i * .08).toFixed(2)}s"><circle cx="${x}" cy="${y - 6}" r="2.2" fill="#E8E2EE"/><circle cx="${x + 2}" cy="${y - 12}" r="3" fill="#E8E2EE"/><circle cx="${x - 1}" cy="${y - 19}" r="3.8" fill="#E8E2EE"/></g>`;
    });
    return s + `</g>`;
  }

  function bunting() {
    let s = `<path d="M-4 10Q180 46 364 18" fill="none" stroke="#F4F1EA" stroke-width="1" opacity=".7"/>`;
    const cols = ["#FF6F91", "#FFD27A", "#6CF5D6", "#B9A4FF", "#7CC8FF"];
    for (let i = 0; i < 15; i++) {
      const t = (i + .5) / 15, x = (1 - t) * (1 - t) * -4 + 2 * (1 - t) * t * 180 + t * t * 364, y = (1 - t) * (1 - t) * 10 + 2 * (1 - t) * t * 46 + t * t * 18;
      s += `<path d="M${x - 6} ${y - 1}L${x + 6} ${y}L${x} ${y + 12}Z" fill="${cols[i % 5]}" class="bflag" style="animation-delay:${(i % 5) * .3}s"/>`;
    }
    return s;
  }

  function balloons() {
    // tied to the tip of Jamcat's tail
    const ax = 345, ay = 232;
    const b = [[316, 98, 13, "#FF6F91"], [340, 74, 14, "#FFD27A"], [352, 112, 12, "#6CF5D6"]];
    let s = `<g class="bballoons">`;
    b.forEach((p) => {
      s += `<path d="M${ax} ${ay}Q${(ax + p[0]) / 2 + 8} ${(ay + p[1]) / 2} ${p[0]} ${p[1] + p[2] + 4}" stroke="#F4F1EA" stroke-width=".8" fill="none" opacity=".8"/>`;
      s += `<ellipse cx="${p[0]}" cy="${p[1]}" rx="${p[2] * .88}" ry="${p[2]}" fill="${p[3]}"/><path d="M${p[0] - 2.4} ${p[1] + p[2] + 4}l2.4-4 2.4 4Z" fill="${p[3]}"/><ellipse cx="${p[0] - p[2] * .35}" cy="${p[1] - p[2] * .4}" rx="${p[2] * .2}" ry="${p[2] * .32}" fill="#fff" opacity=".55"/>`;
    });
    return s + `</g>`;
  }

  return function scene(city, opts) {
    opts = opts || {};
    if (!LANDMARKS[city]) city = "hongkong";
    P = SKIES[opts.sky] || SKIES.sunset;
    const night = P === SKIES.night;
    const k = "b" + (++n);
    const stars = [[24, 52], [70, 60], [160, 40], [214, 54], [250, 36], [196, 70], [40, 86], [290, 60]].map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="1.1" fill="#fff" opacity="${night ? .8 : .45}"/>`).join("");
    const sky = night
      ? `<circle cx="44" cy="66" r="20" fill="#FFF4DA" opacity=".12"/><circle cx="44" cy="66" r="12" fill="#FFF4DA" opacity=".92"/>` + firework(70, 100, "#FF6F91", 14) + firework(200, 70, "#FFD27A", 17) + firework(250, 120, "#6CF5D6", 12)
      : `<circle cx="210" cy="196" r="44" fill="#FFD9A0" opacity=".25"/><circle cx="210" cy="196" r="28" fill="#FFE2B0" opacity=".9"/>`;
    const name = (BDAY_CITIES[city] || BDAY_CITIES.hongkong).en;
    const ground = WATER.includes(city)
      ? `<path d="M0 240H360V300H0Z" fill="${P.ground}"/><path d="M0 240H360" stroke="${P.edge}" stroke-width="3"/>`
      : `<path d="M0 238Q90 232 180 236T360 236V300H0Z" fill="${P.ground}"/><path d="M0 238Q90 232 180 236T360 236" fill="none" stroke="${P.edge}" stroke-width="3"/>`;
    // party confetti scattered on the ground (not fairy lights)
    const lights = [[18, 270, 20], [44, 282, -30], [70, 266, 50], [96, 286, 10], [206, 284, -40], [228, 268, 30], [262, 288, 70], [300, 274, -20], [330, 286, 40], [348, 268, -60]]
      .map((p, i) => i % 3 === 2
        ? `<path d="M${p[0] - 5} ${p[1]}q2.5-4 5 0t5 0" fill="none" stroke="${["#FF6F91", "#FFD27A", "#6CF5D6", "#B9A4FF"][i % 4]}" stroke-width="1.6" stroke-linecap="round" opacity=".85"/>`
        : `<rect x="${p[0] - 2.5}" y="${p[1] - 1.2}" width="5" height="2.4" rx=".6" fill="${["#FF6F91", "#FFD27A", "#6CF5D6", "#B9A4FF", "#7CC8FF"][i % 5]}" opacity=".9" transform="rotate(${p[2]} ${p[0]} ${p[1]})"/>`).join("");
    return `<svg class="bscene${opts.blown ? " blown" : ""}" viewBox="0 0 360 300" role="img" aria-label="Jamcat the robot cat with a birthday cake in ${name}">
<defs><linearGradient id="${k}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${P.top}"/><stop offset=".45" stop-color="${P.mid}"/><stop offset=".78" stop-color="${P.low}"/><stop offset="1" stop-color="${P.horizon}"/></linearGradient></defs>
<rect width="360" height="300" fill="url(#${k}s)"/>${stars}${sky}
${LANDMARKS[city]()}
${ground}
<path d="M0 262Q90 254 180 262T360 258" fill="none" stroke="#F4F1EA" stroke-width=".6" opacity=".35"/>${lights}
${bunting()}
${cake(opts.age)}
${balloons()}
<g class="bwalk"><g class="bbob">${jamcat()}</g></g>
</svg>`;
  };
})();

window.BDAY_SCENE_FOR = BDAY_SCENE;

/* =========================================================================
   THE CARD PAGE
   ========================================================================= */
(function () {
  const page = document.getElementById("bday-card");
  if (!page) return; // the panel also loads this file, for the scene pictures

  const S = BDAY_SETTINGS;
  let data = {};
  try { data = JSON.parse(document.getElementById("card-data").textContent || "{}") || {}; } catch (e) { data = {}; }
  const q = new URLSearchParams(location.search);
  const preview = q.get("preview") === "1";
  if (preview) { // the panel previews cards that are not saved yet
    ["name", "msg", "city", "lang", "song", "sky", "age", "bday"].forEach((f) => { if (q.get(f) !== null) data[f] = q.get(f); });
    if (q.get("cn") !== null) data.cn = q.get("cn") === "1";
    if (q.get("gift") !== null) data.gift = q.get("gift") !== "0";
  }
  const lang = BDAY_WORDS[data.lang] ? data.lang : "en";
  const W = BDAY_WORDS[lang];
  const city = BDAY_CITIES[data.city] ? data.city : "hongkong";
  const sky = data.sky === "night" ? "night" : "sunset";
  const age = /^\d{1,3}$/.test(String(data.age || "")) && Number(data.age) > 0 ? Number(data.age) : 0;
  const from = data.from || S.from;
  const cn = !!data.cn;
  const gift = data.gift !== false;
  const id = /^[a-z0-9-]{3,48}$/.test(data.id || "") ? data.id : "";
  const song = S.songs[data.song] || S.songs[S.song];

  document.documentElement.lang = lang === "en" ? "en-GB" : lang;
  document.documentElement.dataset.sky = sky;

  const $ = (s) => document.querySelector(s);
  const set = (s, t) => { const el = $(s); if (el) el.textContent = t; };

  /* "Happy belated birthday" if opened a couple of days after the date */
  function belated() {
    const m = /^(\d{1,2})-(\d{1,2})$/.exec(String(data.bday || ""));
    if (!m) return false;
    const now = new Date();
    let d = new Date(now.getFullYear(), Number(m[1]) - 1, Number(m[2]));
    if (d - now > 180 * 864e5) d = new Date(now.getFullYear() - 1, Number(m[1]) - 1, Number(m[2]));
    const days = Math.floor((now - d) / 864e5);
    return days >= S.belatedDays && days <= 60;
  }
  const late = belated();
  set("#hb", late ? W.late : age ? W.nth(age) : W.hb);
  set("#hb-name", W.hi(data.name || ""));

  const sceneBox = $("#scene");
  sceneBox.innerHTML = BDAY_SCENE(city, { sky: sky, age: age });
  set("#where-text", W.where(BDAY_CITIES[city][lang]));
  set("#dear", W.dear(data.name || ""));
  const msg = data.msg || W.msg;
  set("#msg", msg);
  const long = lang === "en" ? 260 : 110, longer = lang === "en" ? 560 : 240;
  if (msg.length > long) $(".note").classList.add("long");
  if (msg.length > longer) $(".note").classList.add("longer");
  set("#sign", from);
  set("#blow-label", W.blow);
  set("#music-label", W.play);
  set("#gift-label", W.gift);
  set("#gift-title", W.giftTitle);
  set("#gift-sub", W.giftSub);
  set("#listen-label", W.listen);
  set("#love", W.love(from));
  set("#home-label", W.home);

  /* ---- quiet open tracking: only Kenny sees it, in the panel ---- */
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

  /* ---- the music ---- */
  const audio = $("#audio");
  const music = $("#music");
  function showPlaying(on) {
    music.classList.toggle("on", on);
    music.setAttribute("aria-pressed", on ? "true" : "false");
    set("#music-label", on ? song.title : W.play);
    sceneBox.classList.toggle("playing", on);
  }
  function play() {
    if (!song) return;
    if (!audio.src) audio.src = song.file;
    audio.volume = 0;
    audio.play().then(() => {
      showPlaying(true);
      let v = 0; const t = setInterval(() => { v = Math.min(1, v + 0.06); audio.volume = v; if (v >= 1) clearInterval(t); }, 110);
    }).catch(() => showPlaying(false));
  }
  music.addEventListener("click", () => {
    if (audio.paused) { track("music", true); play(); } else { audio.pause(); showPlaying(false); }
  });

  /* ---- make a wish and blow ---- */
  const blowBtn = $("#blow");
  let blown = false;
  function confetti() {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const layer = $("#confetti");
    const cols = ["#FF6F91", "#FFD27A", "#6CF5D6", "#B9A4FF", "#7CC8FF", "#FFFFFF"];
    const r = sceneBox.getBoundingClientRect();
    const ox = r.left + r.width * .42, oy = r.top + r.height * .6;
    for (let i = 0; i < 140; i++) {
      const p = document.createElement("i");
      const w = 6 + Math.random() * 6;
      p.style.cssText = `left:${ox}px;top:${oy}px;width:${w}px;height:${w * (Math.random() < .5 ? .45 : 1)}px;background:${cols[i % cols.length]};border-radius:${Math.random() < .3 ? "50%" : "2px"}`;
      layer.appendChild(p);
      const a = Math.random() * Math.PI * 2, sp = 120 + Math.random() * 260;
      const dx = Math.cos(a) * sp, dy = Math.sin(a) * sp - 260;
      p.animate([
        { transform: "translate(0,0) rotate(0deg)", opacity: 1 },
        { transform: `translate(${dx * .7}px,${dy * .7}px) rotate(${Math.random() * 360}deg)`, opacity: 1, offset: .35 },
        { transform: `translate(${dx}px,${dy + 700}px) rotate(${Math.random() * 900}deg)`, opacity: 0 }
      ], { duration: 2600 + Math.random() * 1600, easing: "cubic-bezier(.2,.6,.4,1)", fill: "forwards" }).onfinish = () => p.remove();
    }
  }
  blowBtn.addEventListener("click", () => {
    const svg = sceneBox.querySelector("svg");
    if (blown) { // light them again, for another go
      svg.classList.remove("blown"); void svg.getBoundingClientRect();
      blown = false; blowBtn.classList.remove("done"); set("#blow-label", W.blow);
      return;
    }
    blown = true;
    svg.classList.add("blown");
    track("wish", true);
    setTimeout(confetti, 260);
    $(".headline").classList.add("pop");
    blowBtn.classList.add("done");
    set("#blow-label", W.again);
    $("#wish").hidden = false;
    if (audio.paused) { track("music", true); play(); }
  });
  set("#wish", W.blown + " 🤫");
  $("#wish").hidden = true;

  /* ---- the gift: the Japan film ---- */
  const tv = $("#tv"), F = S.film || {};
  const useFile = cn || !F.videoId;
  if (cn && !F.file) tv.hidden = true;
  set("#tv-title", F.title || "");
  if (F.videoId && !cn) { // your real YouTube thumbnail over the drawn picture
    const img = new Image();
    img.alt = ""; img.className = "thumb"; img.referrerPolicy = "no-referrer";
    img.onload = () => $("#tv-play").insertBefore(img, $("#tv-play .play"));
    img.src = "https://i.ytimg.com/vi/" + encodeURIComponent(F.videoId) + "/hqdefault.jpg";
  }
  $("#tv-play").setAttribute("aria-label", W.film);
  $("#tv-play").addEventListener("click", () => {
    track("video", true);
    if (useFile && F.file) {
      tv.innerHTML = `<video src="${F.file}" controls autoplay playsinline></video>`;
    } else if (F.videoId) {
      tv.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(F.videoId)}?autoplay=1&rel=0&playsinline=1" title="${F.title || ""}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`;
    } else { window.open(S.channel, "_blank", "noopener"); return; }
    if (!audio.paused) { audio.pause(); showPlaying(false); }
    tv.classList.add("on");
  });

  /* ---- the gift: your albums ---- */
  if (!gift) { $("#gift").hidden = true; $("#gift-btn").hidden = true; }
  const shelf = $("#records");
  S.albums.forEach((al) => {
    const url = cn ? al.apple : (al.spotify || al.apple);
    if (!url) return;
    const a = document.createElement("a");
    a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer"; a.className = "record";
    a.style.setProperty("--c1", al.colours[0]); a.style.setProperty("--c2", al.colours[1]);
    a.innerHTML = '<span class="sleeve" aria-hidden="true"><span class="disc"></span><span class="jj">JJR</span></span><span class="t"></span><span class="via"></span>';
    a.querySelector(".t").textContent = al.title;
    a.querySelector(".via").textContent = cn ? "Apple Music" : "Spotify";
    a.addEventListener("click", () => track("album", true));
    shelf.appendChild(a);
  });
  shelf.style.setProperty("--n", Math.max(1, shelf.children.length));
  const ch = $("#channel");
  if (cn || !S.channel) ch.hidden = true;
  else { ch.href = S.channel; set("#channel-label", W.channel); ch.addEventListener("click", () => track("youtube", true)); }
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { track("gift", true); io.disconnect(); } }), { threshold: 0.4 });
    io.observe($("#gift"));
  }

  /* ---- Jamcat's home: the gentle plug for Jaemi Space ---- */
  const home = $("#home");
  home.href = S.site;
  home.addEventListener("click", () => track("space", true));
})();
