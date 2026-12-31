/* Jaemi Education shared course shell (header menu, footer, back-to-top).
   Standard + rules: education/COURSE-STANDARD.md
   Load on every course page:  <link rel="stylesheet" href="/assets/course-shell.css?v=…">
                               <script src="/assets/course-shell.js?v=…" defer></script>
   The page supplies the standard <header class="top jx-top" data-course="…"> markup; this file adds
   the cross-course menu (unless the page has its own #menu), the footer and the back-to-top button,
   and keeps them in the page's language (follows <html lang>). */
(function () {
  "use strict";
  if (window.JX && window.JX.v) return;
  var D = document, H = D.documentElement;
  H.classList.add("jx-shell");

  /* One list of courses. live:false = UAT/lab course: only listed on /lab/ pages, never on public pages. */
  var COURSES = [
    { id: "lituk", en: "Life in the UK test", zh: "Life in the UK 入籍試", short: { en: "Life in the UK", zh: "Life in the UK" }, url: { en: "/education/life-in-the-uk/", zh: "/education/zh/life-in-the-uk/" }, live: true },
    { id: "b1", en: "UK B1 English speaking test", zh: "英國 B1 英語口試", short: { en: "UK B1 Speaking", zh: "英國 B1 口試" }, url: { en: "/education/uk-b1-speaking/", zh: "/education/zh/uk-b1-speaking/" }, live: true },
    { id: "driving", en: "UK driving theory test", zh: "英國駕駛理論試", short: { en: "UK Driving theory", zh: "英國駕駛理論" }, url: { en: "/lab/driving/", zh: "/lab/driving/" }, live: false }
  ];
  var header = D.querySelector("header.jx-top");
  var cid = (header && header.getAttribute("data-course")) || "";
  var inLab = /^\/lab\//.test(location.pathname);
  var zh = function () { return /^zh/i.test(H.lang || ""); };
  var T = function (z, e) { return zh() ? z : e; };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  var shown = function () { return COURSES.filter(function (c) { return c.live || inLab; }); };
  var cur = COURSES.filter(function (c) { return c.id === cid; })[0];

  /* Jamcat symbol + fonts, if the page does not already have them */
  if (!D.getElementById("jamcat")) {
    var sv = D.createElement("div");
    sv.innerHTML = '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><linearGradient id="jc-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#00E5FF"/><stop offset="1" stop-color="#3D7BFF"/></linearGradient></defs><symbol id="jamcat" viewBox="0 0 64 64"><path d="M11 24 13 4 27 15Z" fill="url(#jc-g)"/><path d="M53 24 51 4 37 15Z" fill="url(#jc-g)"/><path d="M15.5 17 16.5 9 22.5 14Z" fill="#0B0F17" opacity=".35"/><path d="M48.5 17 47.5 9 41.5 14Z" fill="#0B0F17" opacity=".35"/><rect x="7" y="13" width="50" height="45" rx="17" fill="url(#jc-g)"/><rect x="14" y="26" width="36" height="17" rx="8.5" fill="#0B0F17"/><circle cx="24.5" cy="34.5" r="4.2" fill="#FFD400"/><circle cx="39.5" cy="34.5" r="4.2" fill="#FFD400"/><circle cx="25.8" cy="33.2" r="1.3" fill="#fff"/><circle cx="40.8" cy="33.2" r="1.3" fill="#fff"/><path d="M28.5 48.5q3.5 2.6 7 0" stroke="#0B0F17" stroke-width="2.4" fill="none" stroke-linecap="round"/><path d="M8 45h7M8 50h6M56 45h-7M56 50h-6" stroke="#0B0F17" stroke-width="2" stroke-linecap="round" opacity=".55"/></symbol></svg>';
    D.body.insertBefore(sv.firstChild, D.body.firstChild);
  }
  if (!D.querySelector('link[href*="family=Poppins"]')) {
    var fl = D.createElement("link"); fl.rel = "stylesheet";
    fl.href = "https://fonts.googleapis.com/css2?family=Poppins:wght@700;800&family=Inter:wght@400;600;700;800&display=swap";
    D.head.appendChild(fl);
  }

  /* ---------- One language control everywhere: a dropdown ----------
     Pages may keep a toggle button (#lang) or a button group (div.jx-lang > button[data-l]);
     the shell shows the standard <select class="jx-lang"> and drives the page's own control. */
  var LANGNAME = { en: "English", "en-GB": "English", "zh-Hant": "繁體·香港", "zh-HK": "繁體·香港", "zh-Hant-HK": "繁體·香港", zh: "繁體·香港", "zh-Hans": "简体中文" };
  (function () {
    var orig = header && header.querySelector(".jx-lang");
    if (!orig || orig.tagName === "SELECT") return;
    var sel = D.createElement("select"); sel.className = "jx-lang"; sel.setAttribute("aria-label", "Language / 語言");
    var group = orig.tagName !== "BUTTON";
    var build = function () {
      var opts = [];
      if (group) {
        [].forEach.call(orig.querySelectorAll("button[data-l]"), function (b) { opts.push({ v: b.getAttribute("data-l"), t: LANGNAME[b.getAttribute("data-l")] || b.textContent.trim(), on: b.getAttribute("aria-pressed") === "true" }); });
      } else {
        var curL = zh() ? "zh" : "en";
        opts.push({ v: curL, t: LANGNAME[curL], on: true });
        opts.push({ v: curL === "zh" ? "en" : "zh", t: orig.textContent.trim(), on: false });
      }
      sel.innerHTML = opts.map(function (o) { return '<option value="' + esc(o.v) + '"' + (o.on ? " selected" : "") + ">" + esc(o.t) + "</option>"; }).join("");
    };
    build();
    sel.onchange = function () {
      if (group) { var b = orig.querySelector('button[data-l="' + sel.value + '"]'); if (b) b.click(); }
      else { orig.click(); }
      setTimeout(build, 60);
    };
    orig.classList.remove("jx-lang", "jx-btn"); orig.classList.add("jx-lang-src"); orig.setAttribute("hidden", ""); orig.style.display = "none";
    orig.parentNode.insertBefore(sel, orig);
    new MutationObserver(build).observe(orig, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["aria-pressed"] });
  })();

  /* ---------- Menu links (shared) ---------- */
  function menuSections(withCourse) {
    var L = zh() ? "zh" : "en", h = "";
    if (withCourse && cur) {
      h += '<div class="jx-msec"><div class="jx-mh">' + esc(T("呢個課程", "This course")) + "</div>" +
        '<a class="jx-mi" href="' + esc(header.getAttribute("data-home") || cur.url[L]) + '">🏠 ' + esc(T("課程主頁", "Course home")) + "</a></div>";
    }
    h += '<div class="jx-msec jx-cross"><div class="jx-mh">' + esc(T("Jaemi Education 課程", "Jaemi Education courses")) + "</div>";
    shown().forEach(function (c) {
      h += '<a class="jx-mi' + (c.id === cid ? " cur" : "") + '" href="' + esc(c.url[L]) + '"' + (c.id === cid ? ' aria-current="page"' : "") + ">📘 " + esc(c[L]) + "</a>";
    });
    h += '<a class="jx-mi" href="' + (L === "zh" ? "/education/zh/topics/" : "/education/topics/") + '">🧭 ' + esc(T("知識庫", "Knowledge hub")) + "</a>" +
      '<a class="jx-mi" href="' + (L === "zh" ? "/education/zh/" : "/education/") + '">🎓 ' + esc(T("Jaemi Education 主頁", "Jaemi Education home")) + "</a>" +
      '<a class="jx-mi" href="/">🪐 ' + esc(T("Jaemi Space 主頁", "Jaemi Space home")) + "</a></div>";
    return h;
  }

  /* Pages with their own menu (e.g. Life in the UK lesson list) get the shared cross-course section appended. */
  var own = D.getElementById("menu");
  if (own) {
    var addCross = function () {
      if (own.querySelector(".jx-cross")) return;
      var w = D.createElement("div"); w.innerHTML = menuSections(false);
      own.appendChild(w.firstChild);
    };
    new MutationObserver(addCross).observe(own, { childList: true });
    addCross();
  } else if (header) {
    var tools = header.querySelector(".jx-tools");
    if (tools && !tools.querySelector(".jx-mbtn")) {
      var b = D.createElement("button");
      b.type = "button"; b.className = "jx-btn jx-mbtn"; b.setAttribute("aria-haspopup", "true"); b.setAttribute("aria-expanded", "false"); b.setAttribute("aria-controls", "jx-menu");
      var acct = tools.querySelector("#acct");
      tools.insertBefore(b, acct || null);
      var m = D.createElement("div"); m.id = "jx-menu"; m.className = "jx-menu"; m.hidden = true; m.setAttribute("role", "menu");
      var sc = D.createElement("div"); sc.className = "jx-scrim"; sc.hidden = true;
      D.body.appendChild(sc); D.body.appendChild(m);
      var close = function () { m.hidden = true; sc.hidden = true; b.setAttribute("aria-expanded", "false"); };
      var open = function () { m.innerHTML = menuSections(true); m.hidden = false; sc.hidden = false; b.setAttribute("aria-expanded", "true"); var f = m.querySelector(".jx-mi"); if (f) f.focus({ preventScroll: true }); };
      b.onclick = function (e) { e.stopPropagation(); m.hidden ? open() : close(); };
      sc.onclick = close;
      addEventListener("hashchange", close);
      m.addEventListener("click", function (e) { if (e.target.closest("a")) close(); });
      D.addEventListener("keydown", function (e) { if (e.key === "Escape" && !m.hidden) { close(); b.focus(); } });
      var label = function () { b.innerHTML = '<span aria-hidden="true">☰</span><span class="jx-t">' + esc(T("選單", "Menu")) + "</span>"; b.setAttribute("aria-label", T("選單", "Menu")); if (!m.hidden) m.innerHTML = menuSections(true); };
      label(); onLang(label);
    }
  }

  /* ---------- Footer ---------- */
  function footerHTML() {
    var L = zh() ? "zh" : "en";
    var ret = encodeURIComponent(location.href.split("#")[0]);
    var mem = L === "zh" ? "/member/zh/" : "/member/";
    var courses = shown().map(function (c) { return '<li><a href="' + esc(c.url[L]) + '">' + esc(c[L]) + "</a></li>"; }).join("");
    return '<div class="jx-fin">' +
      '<div class="jx-fabout"><a class="jx-logo" href="' + (L === "zh" ? "/education/zh/" : "/education/") + '" aria-label="Jaemi Education"><svg aria-hidden="true"><use href="#jamcat"/></svg><span class="wm"><b>Jaemi</b> <i>Education</i></span><span class="beta">BETA</span></a>' +
      "<p>" + esc(T("Jaemi Education 係 Jaemi Space 嘅學習區，導遊係機械貓 Jamcat。Beta 試用版：只係學習材料，唔係法律或移民意見，同考試機構或英國政府冇關係。", "Jaemi Education is the learning section of Jaemi Space. Your guide is Jamcat, our robot cat. Beta: study material only, not legal or immigration advice, and not affiliated with any exam board or the UK Government.")) +
      ' <a href="mailto:hello@jaemispace.com?subject=' + encodeURIComponent("Error report: Jaemi Education") + "&amp;body=" + encodeURIComponent("Page: " + location.href.split("#")[0] + "\n\nWhat is wrong:\n") + '" rel="nofollow">' + esc(T("報錯", "Report an error")) + "</a></p></div>" +
      "<div><h4>" + esc(T("課程", "Courses")) + "</h4><ul>" + courses +
      '<li><a href="' + (L === "zh" ? "/education/zh/topics/" : "/education/topics/") + '">' + esc(T("知識庫", "Knowledge hub")) + "</a></li></ul></div>" +
      "<div><h4>" + esc(T("帳戶", "Your account")) + "</h4><ul>" +
      '<li data-acct="guest"><a href="' + mem + "?next=" + ret + "&amp;return=" + ret + '">' + esc(T("免費加入", "Join free")) + "</a></li>" +
      '<li data-acct="guest"><a href="' + mem + "?next=" + ret + "&amp;return=" + ret + '#login">' + esc(T("登入", "Log in")) + "</a></li>" +
      '<li data-acct="member"><a href="' + mem + '">' + esc(T("我的帳戶", "My account")) + "</a></li>" +
      '<li><a href="' + mem + 'privacy/">' + esc(T("私隱政策", "Privacy")) + "</a></li>" +
      '<li><a href="/terms/">' + esc(T("條款", "Terms")) + "</a></li></ul></div>" +
      "<div><h4>Jaemi Space</h4><ul>" +
      '<li><a href="/">' + esc(T("Jaemi Space 主頁", "Jaemi Space home")) + "</a></li>" +
      '<li><a href="/robots/">Jaemi Robot Guide</a></li>' +
      '<li><a href="https://www.youtube.com/@MinoAINews" target="_blank" rel="noopener">YouTube @MinoAINews</a></li>' +
      '<li><a href="https://www.youtube.com/@ClockedOutCats" target="_blank" rel="noopener">YouTube @ClockedOutCats</a></li>' +
      '<li><a href="https://www.youtube.com/@JamiesJazzRooms" target="_blank" rel="noopener">Jamie\'s Jazz Rooms</a></li></ul></div>' +
      "</div>" +
      '<div class="jx-fend"><span>© ' + new Date().getFullYear() + " Jaemi Space Ltd. " + esc(T("版權所有。", "All rights reserved.")) + "</span><span>" + esc(T("Jamcat 係原創角色。", "Jamcat is an original character.")) + ' <a href="' + T("/company/zh/", "/company/") + '">' + esc(T("公司資料", "Company information")) + "</a></span></div>";
  }
  var foot = D.querySelector("footer.jx-foot");
  if (!foot) { foot = D.createElement("footer"); foot.className = "jx-foot"; D.body.appendChild(foot); }
  var paintFoot = function () { foot.innerHTML = footerHTML(); };
  paintFoot(); onLang(paintFoot);

  /* ---------- Back to top: only if the page / account.js has none ---------- */
  var top = null;
  function ensureTop() {
    if (top || D.getElementById("totop") || D.querySelector(".ac-top")) return;
    top = D.createElement("button"); top.type = "button"; top.className = "jx-totop"; top.textContent = "↑";
    top.onclick = function () { scrollTo({ top: 0, behavior: "smooth" }); };
    D.body.appendChild(top);
    var lab = function () { top.setAttribute("aria-label", T("返回頂部", "Back to top")); top.title = top.getAttribute("aria-label"); };
    lab(); onLang(lab); scrolled();
  }
  function scrolled() { if (top) top.classList.toggle("on", scrollY > 300); }
  addEventListener("scroll", scrolled, { passive: true });
  /* account.js adds its own .ac-top a moment later; give it time before adding ours */
  setTimeout(ensureTop, 1500);

  /* ---------- Fixed bottom action bar: lift footer + back-to-top above it ---------- */
  function dock() {
    var h = 0, els = D.querySelectorAll(".jx-dock,#dock");
    for (var i = 0; i < els.length; i++) {
      var cs = getComputedStyle(els[i]);
      if (cs.position === "fixed" && cs.display !== "none" && cs.visibility !== "hidden") {
        var r = els[i].getBoundingClientRect();
        if (r.height && r.bottom >= innerHeight - 2) h = Math.max(h, Math.round(r.height));
      }
    }
    H.style.setProperty("--jx-dock-h", h + "px");
  }
  dock(); addEventListener("resize", dock); setInterval(dock, 800);

  /* ---------- language follow ---------- */
  function onLang(fn) { (onLang.q = onLang.q || []).push(fn); }
  var lastLang = H.lang;
  new MutationObserver(function () {
    if (H.lang === lastLang) return; lastLang = H.lang;
    (onLang.q || []).forEach(function (f) { try { f(); } catch (e) {} });
  }).observe(H, { attributes: true, attributeFilter: ["lang"] });

  window.JX = { v: 1, courses: COURSES, course: cur, refresh: function () { (onLang.q || []).forEach(function (f) { try { f(); } catch (e) {} }); } };
})();
