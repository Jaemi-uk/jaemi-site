/* Send anyone who arrives on plain http:// to the secure https:// address (Google indexes the https pages). */
if(location.protocol==="http:"&&/(^|\.)jaemispace\.com$/.test(location.hostname)){location.replace("https://jaemispace.com"+location.pathname+location.search+location.hash);}
/* Jaemi Robot Guide: shared script for every page on the live site.
   1) Cookie choice bar (UK/EU rules): Google Analytics only stores cookies after "Accept".
   2) Shop-click tracking: every click to a shop is sent to Google Analytics as "shop_click".
   3) Affiliate link switch: paste your affiliate details below and every matching shop link
      becomes your affiliate link automatically, on every page. Nothing else to edit.
*/
(function () {
  /* ================= AFFILIATE LINK SWITCH (edit here) =================
     How it works, in plain English:
     - Find the shop's web address on the left (just the domain, e.g. "uk.roborock.com").
     - Choose ONE way your affiliate network gives you links:
         param: adds ?name=value to the shop link   (Amazon: {param:"tag", value:"yourtag-21"})
         wrap:  sends the visitor through your network's tracking link first.
                Put {url} where the shop link should go.
                Awin example: "https://www.awin1.com/cread.php?awinmid=MERCHANTID&awinaffid=YOURID&ued={url}"
     - Leave value/wrap empty ("") until you are approved. Empty = normal shop link.
  */
  var AFFILIATES = {
    "www.amazon.co.uk":   { param: "tag", value: "jaemirobot-21" },        // Amazon Associates UK: your tag, e.g. jaemi-21
    "www.amazon.com":     { param: "tag", value: "jaemirobot-20" },
    "amazon.co.uk":       { param: "tag", value: "jaemirobot-21" },
    "amazon.com":         { param: "tag", value: "jaemirobot-20" },        // Amazon Associates US: your tag, e.g. jaemi-20
    "uk.roborock.com":    { wrap: "" },                        // Roborock (Webgains/Awin): tracking link with {url}
    "dreamestore.co.uk":  { wrap: "" },                        // Dreame UK
    "www.anker.com":      { wrap: "" },                        // eufy / Anker UK
    "uk.mammotion.com":   { wrap: "" },                        // Mammotion UK
    "uk.navimow.com":     { wrap: "" },                        // Segway Navimow UK (Awin)
    "uk.enabot.com":      { wrap: "" },                        // Enabot UK (Awin)
    "www.irobot.co.uk":   { wrap: "" },                        // iRobot UK
    "www.ecovacs.com/uk": { wrap: "https://www.awin1.com/cread.php?awinmid=30761&awinaffid=3179278&ued={url}" }, // Ecovacs UK (Awin, joined 9 Dec 2026); path-specific so other countries are untouched
    "eu.narwal.com":      { wrap: "https://www.awin1.com/cread.php?awinmid=131578&awinaffid=3179278&ued={url}" }, // Narwal EU (Awin, approved 9 Dec 2026)
    "uk.robotshop.com":   { wrap: "" },                        // RobotShop UK
    "www.robotshop.com":  { wrap: "" }                         // RobotShop US
  };
  // Add these tags to shop links with no affiliate deal yet, so shops can see the traffic came from you.
  var UTM = "utm_source=jaemispace&utm_medium=referral&utm_campaign=robot_guide";

  var GTM_ID = "GTM-N6MBKRFN";
  var KEY = "jrg-consent";
  var HUBSPOT_PORTAL = "248125260"; // HubSpot tracking: loads only after the visitor accepts analytics cookies
  function hubspot() {
    if (!HUBSPOT_PORTAL || document.getElementById("hs-script-loader")) return;
    var j = document.createElement("script"); j.id = "hs-script-loader"; j.async = true; j.defer = true;
    j.src = "https://js.hs-scripts.com/" + HUBSPOT_PORTAL + ".js"; document.head.appendChild(j);
  }

  function store(v) { try { if (v === undefined) return localStorage.getItem(KEY); localStorage.setItem(KEY, v); } catch (e) { return null; } }
  function dl(o) { (window.dataLayer = window.dataLayer || []).push(o); }
  function gtag() { dl(arguments); }

  /* ---------- cookie choice bar ---------- */
  function bar() {
    if (store()) return;
    var b = document.createElement("div");
    b.setAttribute("role", "region"); b.setAttribute("aria-label", "Cookie choice");
    b.style.cssText = "position:fixed;left:12px;right:12px;bottom:12px;z-index:9999;max-width:620px;margin:0 auto;background:#111827;color:#EEF3FA;border:1px solid #22304A;border-radius:14px;padding:14px 16px;font:14px/1.5 Inter,system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.45);display:flex;gap:12px;align-items:center;flex-wrap:wrap";
    b.innerHTML = '<span style="flex:1 1 260px">We use analytics cookies to see which guides and robots help people most. We never sell your data.</span>' +
      '<span style="display:flex;gap:8px"><button type="button" data-c="no" style="background:transparent;color:#EEF3FA;border:1px solid #22304A;border-radius:999px;padding:8px 14px;font:inherit;cursor:pointer">Decline</button>' +
      '<button type="button" data-c="yes" style="background:#FFD400;color:#1A1200;border:0;border-radius:999px;padding:8px 16px;font:600 14px Inter,system-ui,sans-serif;cursor:pointer">Accept</button></span>';
    b.addEventListener("click", function (e) {
      var c = e.target.getAttribute && e.target.getAttribute("data-c"); if (!c) return;
      store(c);
      gtag("consent", "update", { analytics_storage: c === "yes" ? "granted" : "denied" });
      dl({ event: "consent_choice", answer: c });
      if (c === "yes") hubspot();
      b.remove();
    });
    // Mobile apps' bottom tab bar: sit above it
    if (document.querySelector(".tabbar") && innerWidth < 860) b.style.bottom = "84px";
    document.body.appendChild(b);
  }

  /* ---------- affiliate + UTM rewrite (at click time, so pages stay clean) ---------- */
  /* Page + robot attribution passed to networks, so sales reports show which page and robot sold.
     Awin: clickref (page) and clickref2 (robot). Other networks: {page} and {robot} placeholders in the wrap link. */
  function pageRef() { return (location.pathname.replace(/^\/robots\/?/, "").replace(/\/$/, "").replace(/[^a-z0-9-]+/gi, "-") || "home").slice(0, 50) + (location.hash ? "-" + location.hash.replace(/[^a-z0-9-]+/gi, "").slice(0, 30) : ""); }
  function rewrite(href, robot) {
    var u; try { u = new URL(href); } catch (e) { return href; }
    if (u.host === location.host || /jaemi(space)?\./.test(u.host)) return href;
    var a = AFFILIATES[u.host + "/" + (u.pathname.split("/")[1] || "")] || AFFILIATES[u.host];
    if (a && a.value) { u.searchParams.set(a.param, a.value); return u.toString(); }
    if (a && a.wrap) {
      var w = a.wrap.replace("{url}", encodeURIComponent(href)).replace("{page}", encodeURIComponent(pageRef())).replace("{robot}", encodeURIComponent(robot || ""));
      if (/awin1\.com/.test(w) && !/clickref=/.test(w)) w += "&clickref=" + encodeURIComponent(pageRef()) + "&clickref2=" + encodeURIComponent(robot || "");
      return w;
    }
    if (/youtube\.com|youtu\.be|wikipedia\.org|huggingface\.co|github\.com/.test(u.host)) return href;
    UTM.split("&").forEach(function (kv) { var p = kv.split("="); if (!u.searchParams.has(p[0])) u.searchParams.set(p[0], p[1]); });
    return u.toString();
  }
  function onClick(e) {
    var a = e.target.closest && e.target.closest("a[href^='http']"); if (!a) return;
    var href = a.getAttribute("href");
    var info = (window.JRG_OFFMAP && window.JRG_OFFMAP[href]) || (a.dataset.shop ? {
      robot_id: a.dataset.robot || "", robot_name: a.dataset.robotName || "", shop: a.dataset.shop, shop_region: a.dataset.region || "", price: a.dataset.price || "" } : null);
    if (info) dl(Object.assign({ event: "shop_click", link_url: href.slice(0, 200) }, info));
    if (a.dataset.guide) dl({ event: "guide_click", guide_id: a.dataset.guide });
    var nu = rewrite(href, info && info.robot_id);
    if (nu !== href) { a.setAttribute("href", nu); setTimeout(function () { a.setAttribute("href", href); }, 1500); }
  }
  document.addEventListener("click", onClick, true);
  document.addEventListener("auxclick", onClick, true);
  // Internal guide links (same site)
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("a[data-guide]"); if (a && !/^http/.test(a.getAttribute("href"))) dl({ event: "guide_click", guide_id: a.dataset.guide });
  }, true);

  /* ---------- reading depth: where readers stop (25/50/75/100% of the page) ---------- */
  (function () {
    var sent = {}; var marks = [25, 50, 75, 100];
    function chk() {
      var h = document.documentElement, m = h.scrollHeight - h.clientHeight; if (m < 400) return;
      var pct = Math.round((h.scrollTop || document.body.scrollTop) / m * 100);
      marks.forEach(function (x) { if (pct >= x - 2 && !sent[x]) { sent[x] = 1; dl({ event: "read_depth", percent: x, page_path: location.pathname + location.hash }); } });
    }
    addEventListener("scroll", function () { clearTimeout(chk.t); chk.t = setTimeout(chk, 250); }, { passive: true });
    addEventListener("hashchange", function () { sent = {}; });
  })();

  /* 17 Dec 2026 (speed): tracking scripts wait until the page has finished loading (or the reader first taps or scrolls),
     so they never slow down what the reader sees. Forms post straight to HubSpot, so leads are not affected. */
  function later(fn) {
    var done = false; function go() { if (done) return; done = true; fn(); }
    function arm() { setTimeout(go, 2500); ["pointerdown", "keydown", "scroll", "touchstart"].forEach(function (e) { addEventListener(e, go, { once: true, passive: true }); }); }
    if (document.readyState === "complete") arm(); else addEventListener("load", arm, { once: true });
  }
  if (store() === "yes") later(hubspot);

  /* ---------- load Google Tag Manager ---------- */
  later(function () { (function (w, d, s, l, i) { w[l] = w[l] || []; w[l].push({ "gtm.start": new Date().getTime(), event: "gtm.js" });
    var f = d.getElementsByTagName(s)[0], j = d.createElement(s); j.async = true; j.src = "https://www.googletagmanager.com/gtm.js?id=" + i; f.parentNode.insertBefore(j, f);
  })(window, document, "script", "dataLayer", GTM_ID); });

  /* ---------- deals sign-up and price alerts (HubSpot) ----------
     Sends sign-ups straight to HubSpot (free plan). The form posts straight to HubSpot. The HubSpot tracking script loads only after the visitor
     accepts analytics cookies (see hubspot() above).
     Three places:
       1) Robot pages: "Email me if the price drops" under "Where to buy".
       2) Guides and the home page: the weekly deals box near the end (heading follows the date, see dealsHead).
       3) Leaving without visiting a shop: one gentle reminder, at most once every 14 days.
     Settings you can change:
       EXIT_DAYS   days before the leaving reminder can show again after someone closes it
       EXIT_DELAY  seconds on a page before the leaving reminder is allowed
  */
  var HS = { portal: "248125260", form: "81174137-15da-4a4e-abe8-87c35264d67d", sub: 4267655190 };
  var EXIT_DAYS = 14, EXIT_DELAY = 12;
  var BP = "/robots";
  var LKEY = "jrg-lead";
  function dealsHead(){ /* 22 Dec 2026: the deals box heading follows the UK date (no "before Christmas" once delivery can't make it) */
    var t; try { t = new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/London",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date()); } catch(e){ t = new Date().toISOString().slice(0,10); }
    var md = t.slice(5);
    if (md >= "11-01" && md <= "12-17") return "Robot deals before Christmas";
    if (md >= "12-18" && md <= "12-24") return "This week's best robot deals";
    if (md >= "12-25" && md <= "12-27") return "Boxing Day robot deals";
    if (md >= "12-28" && md <= "12-31") return "New Year robot deals";
    if (md >= "01-01" && md <= "01-31") return "January robot deals";
    return "The week's best robot deals"; }
  function lead(v) { try { if (v === undefined) return JSON.parse(localStorage.getItem(LKEY) || "{}"); localStorage.setItem(LKEY, JSON.stringify(v)); } catch (e) { return {}; } }
  function ptype() { var d = window.dataLayer || [], t = ""; for (var i = 0; i < d.length; i++) if (d[i] && d[i].page_type) t = d[i].page_type; return t; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function robot() {
    var t = ptype();
    if (t === "robot") {
      var a = document.querySelector("a[data-robot-name]"), h = document.querySelector("h1");
      return { id: (location.pathname.split("/")[2] || ""), name: a ? a.dataset.robotName : (h ? h.textContent.split(":")[0] : "") };
    }
    var m = /^#robot-([a-z0-9-]+)/.exec(location.hash);
    var list = (typeof R !== "undefined" && R) || window.R;
    if (m && list) { for (var i = 0; i < list.length; i++) if (list[i].id === m[1]) return { id: list[i].id, name: list[i].name }; }
    return null;
  }
  var CSS = ".jl{background:#111827;border:1px solid #22304A;border-radius:16px;padding:18px;margin:26px 0;color:#EEF3FA;font:15px/1.5 Inter,system-ui,sans-serif}" +
    ".jl h3{margin:0 0 4px;font-size:18px;color:#EEF3FA}.jl p{margin:0 0 12px;color:#9AA8BD}" +
    ".jl form{display:flex;flex-wrap:wrap;gap:8px}.jl input[type=email],.jl input[type=text]{flex:1 1 180px;min-width:0;background:#0B0F17;color:#EEF3FA;border:1px solid #22304A;border-radius:999px;padding:11px 14px;font:inherit}" +
    ".jl input:focus{outline:2px solid #00E5FF;outline-offset:1px}.jl button[type=submit]{background:#FFD400;color:#1A1200;border:0;border-radius:999px;padding:11px 18px;font:700 15px Inter,system-ui,sans-serif;cursor:pointer}" +
    ".jl label.ok{flex:1 1 100%;display:flex;gap:8px;align-items:flex-start;font-size:13px;color:#9AA8BD;cursor:pointer}.jl label.ok input{margin-top:3px;accent-color:#FFD400}" +
    ".jl .sm{font-size:12px;color:#9AA8BD;margin:8px 0 0}.jl .sm a{color:#9AA8BD}.jl .msg{flex:1 1 100%;font-size:14px;margin:4px 0 0}.jl .msg.err{color:#FF8A8A}" +
    ".jl-bg{position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:10000;display:flex;align-items:flex-end;justify-content:center;padding:12px}" +
    ".jl-bg .jl{max-width:520px;width:100%;margin:0 0 8px;position:relative;box-shadow:0 18px 50px rgba(0,0,0,.6)}" +
    ".jl .x{position:absolute;top:10px;right:12px;background:none;border:0;color:#9AA8BD;font-size:22px;cursor:pointer;line-height:1}" +
    "@media(min-width:700px){.jl-bg{align-items:center}}";
  function addCss() { if (document.getElementById("jl-css")) return; var s = document.createElement("style"); s.id = "jl-css"; s.textContent = CSS; document.head.appendChild(s); }

  function box(kind, rb) {
    var head, text, btn;
    if (kind === "alert") { head = "Price alert: " + rb.name; text = "Not buying today? We will email you when " + rb.name + " drops in price, plus the week's best robot deals."; btn = "Alert me"; }
    else if (kind === "exit" && rb) { head = "Not ready to buy " + rb.name + " yet?"; text = "Leave your email and we will tell you when the price drops. One short deals email a week at most."; btn = "Alert me"; }
    else if (kind === "exit") { head = "Before you go: this week's best robot deals"; text = "Robot prices change daily. Get the best deals and price drops by email, at most once a week."; btn = "Send me deals"; }
    else { head = dealsHead(); text = "Prices change daily. Get the week's best robot deals and price drops by email, at most once a week. Unsubscribe in one click."; btn = "Send me deals"; }
    var d = document.createElement("section");
    d.className = "jl"; d.setAttribute("aria-label", head); if (kind === "alert") d.id = "price-alert";
    d.innerHTML = (kind === "exit" ? '<button class="x" type="button" aria-label="Close">×</button>' : "") +
      "<h3>" + esc(head) + "</h3><p>" + esc(text) + "</p>" +
      '<form novalidate><input type="email" name="email" autocomplete="email" placeholder="Your email" aria-label="Your email" required>' +
      '<input type="text" name="firstname" autocomplete="given-name" placeholder="First name (optional)" aria-label="First name (optional)">' +
      '<button type="submit">' + esc(btn) + "</button>" +
      '<label class="ok"><input type="checkbox" name="ok"> <span>Yes, email me robot deals and price drops from Jaemi Robot Guide. I can unsubscribe at any time.</span></label>' +
      '<div class="msg" role="status" aria-live="polite"></div></form>' +
      '<p class="sm">We keep your email with HubSpot, our email provider, and never sell it. <a href="' + BP + '/privacy/">Privacy</a></p>';
    var f = d.querySelector("form");
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var em = f.email.value.trim(), msg = f.querySelector(".msg");
      msg.className = "msg";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { msg.className = "msg err"; msg.textContent = "Please check your email address."; f.email.focus(); return; }
      if (!f.ok.checked) { msg.className = "msg err"; msg.textContent = "Please tick the box so we are allowed to email you."; return; }
      var b = f.querySelector("button[type=submit]"); b.disabled = true; b.textContent = "Sending…";
      var src = kind, page = location.href.split("#")[0] + (location.hash || "");
      var body = { fields: [
          { objectTypeId: "0-1", name: "email", value: em },
          { objectTypeId: "0-1", name: "firstname", value: f.firstname.value.trim().slice(0, 60) },
          { objectTypeId: "0-1", name: "robot_interest", value: rb ? rb.id : "" },
          { objectTypeId: "0-1", name: "signup_source", value: src + " · " + (ptype() || "page") }
        ],
        context: { pageUri: page.slice(0, 500), pageName: document.title.slice(0, 200) },
        legalConsentOptions: { consent: { consentToProcess: true, text: "I agree to Jaemi Space storing my details to send me these emails.",
          communications: [{ value: true, subscriptionTypeId: HS.sub, text: "Yes, email me robot deals and price drops from Jaemi Robot Guide. I can unsubscribe at any time." }] } } };
      fetch("https://api.hsforms.com/submissions/v3/integration/submit/" + HS.portal + "/" + HS.form, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
        .then(function (r) { if (!r.ok) throw 0; return r; })
        .then(function () {
          var l = lead(); l.done = Date.now(); if (rb) { l.alerts = (l.alerts || []).concat(rb.id).slice(-20); } lead(l);
          f.innerHTML = '<p class="msg" role="status">Thanks, you are on the list' + (rb ? " for " + esc(rb.name) + " price drops" : "") + '. Check your inbox for our next deals email.</p>';
          dl({ event: "generate_lead", lead_type: kind, robot_id: rb ? rb.id : "" });
          if (kind === "exit") setTimeout(closeExit, 2500);
        })
        .catch(function () { b.disabled = false; b.textContent = btn; msg.className = "msg err"; msg.textContent = "Sorry, that did not send. Please try again in a minute."; });
    });
    return d;
  }

  function inline() {
    var t = ptype(), rb = robot(), l = lead(), at, kind = "deals";
    if (t === "robot" && rb) {
      if ((l.alerts || []).indexOf(rb.id) > -1) return;
      kind = "alert";
      var hs = document.querySelectorAll("main h2");
      for (var i = 0; i < hs.length; i++) if (/^Where to buy/.test(hs[i].textContent)) { at = hs[i].nextElementSibling; break; }
      if (at) { addCss(); var b = box(kind, rb); at.parentNode.insertBefore(b, at.nextSibling); dl({ event: "lead_box_view", lead_type: kind }); }
      return;
    }
    if (l.done) return;
    if (/^(guide|compare|hub|learn|academy)$/.test(t)) at = document.querySelector("main nav.pager") || document.querySelector("main h2:last-of-type");
    else if (t === "app") at = document.querySelector("footer");
    if (!at) return;
    addCss(); var bx = box(kind, null);
    if (t === "app") { var w = document.createElement("div"); w.className = "wrap"; w.appendChild(bx); bx = w; }
    at.parentNode.insertBefore(bx, at);
  }

  /* leaving reminder */
  var shopped = false, exitShown = false, t0 = Date.now(), exitEl = null;
  document.addEventListener("click", function (e) { var a = e.target.closest && e.target.closest("a[data-shop],a[rel~=sponsored]"); if (a) shopped = true; }, true);
  function exitOk() {
    var l = lead();
    if (exitShown || shopped || l.done) return false;
    if (l.closed && Date.now() - l.closed < EXIT_DAYS * 864e5) return false;
    if (Date.now() - t0 < EXIT_DELAY * 1000) return false;
    if (!store()) return false;                          // cookie choice bar still showing
    if (document.querySelector("dialog[open]")) return false;
    return true;
  }
  function closeExit() { if (!exitEl) return; exitEl.remove(); exitEl = null; var l = lead(); if (!l.done) { l.closed = Date.now(); lead(l); } }
  function showExit() {
    if (!exitOk()) return;
    exitShown = true; addCss();
    var rb = robot(), bg = document.createElement("div"); bg.className = "jl-bg"; bg.setAttribute("role", "dialog"); bg.setAttribute("aria-modal", "true");
    var b = box("exit", rb); bg.appendChild(b); document.body.appendChild(bg); exitEl = bg;
    bg.addEventListener("click", function (e) { if (e.target === bg || (e.target.classList && e.target.classList.contains("x"))) closeExit(); });
    document.addEventListener("keydown", function k(e) { if (e.key === "Escape") { closeExit(); document.removeEventListener("keydown", k); } });
    setTimeout(function () { var i = b.querySelector("input[type=email]"); if (i) i.focus({ preventScroll: true }); }, 50);
    dl({ event: "lead_box_view", lead_type: "exit" });
  }
  /* Markets: each reader sees only their own market (UK, US or EU) so prices, shops and currencies never mix.
     Guessed from time zone and browser language; the reader can switch in the header. Crawlers see everything. */
  (function () {
    var MK_KEY = "jrg-market", NAMES = { UK: "🇬🇧 UK · £", NA: "🇺🇸 US · $", EU: "🇪🇺 EU · €" };
    var LONG = { UK: "the UK", NA: "the US", EU: "Europe" };
    function guess() {
      var tz = ""; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) {}
      var lang = (navigator.language || "").toLowerCase();
      if (/^Europe\/(London|Belfast|Guernsey|Jersey|Isle_of_Man)/.test(tz) || /-gb$/.test(lang)) return "UK";
      if (/^America\//.test(tz) || /-us$|-ca$/.test(lang)) return "NA";
      if (/^Europe\//.test(tz)) return "EU";
      return "";
    }
    var saved = ""; try { saved = localStorage.getItem(MK_KEY) || ""; } catch (e) {}
    /* the home page's own region picker (mrg-region) and this switch stay in step */
    if (!saved) { try { var hr = JSON.parse(localStorage.getItem("mrg-region") || "null"); if (NAMES[hr]) saved = hr; } catch (e) {} }
    var bot = /bot|crawl|spider|slurp|preview|lighthouse/i.test(navigator.userAgent || "");
    var mk = NAMES[saved] ? saved : guess();
    var css = document.createElement("style");
    css.textContent = ".mk-off{display:none!important}.mk-note{font-size:.88rem;color:inherit;background:rgba(255,200,60,.12);border:1px solid rgba(255,200,60,.55);border-radius:8px;padding:.5rem .7rem;margin:.4rem 0}" +
      ".mk-pick{font:inherit;font-size:.8rem;border:1px solid #ccd;border-radius:6px;padding:.15rem .3rem;background:#fff;margin-right:.4rem;max-width:7.5rem}" +
      /* phones: the country switch drops to its own row so "Find my robot" stays on screen */
      "@media(max-width:600px){header nav.top{flex-wrap:wrap;justify-content:flex-end;row-gap:6px}header nav.top .mk-pick{order:3;margin-right:0}}" +
      /* grid columns may shrink below their content's width, so long words or images never push the page sideways */
      ".hero>*{min-width:0}" +
      ".mk-guide{color:inherit;background:rgba(57,208,255,.12);border:1px solid rgba(57,208,255,.6);border-radius:10px;padding:.6rem .8rem;margin:.6rem 0;font-size:.95rem}.mk-guide a{color:#39d0ff;font-weight:600}";
    document.head.appendChild(css);
    function apply() {
      document.documentElement.setAttribute("data-market", mk || "all");
      var groups = new Set();
      document.querySelectorAll("[data-mk],[data-reg]").forEach(function (el) { if (el.parentElement) groups.add(el.parentElement); });
      document.querySelectorAll(".mk-note").forEach(function (n) { n.remove(); });
      groups.forEach(function (g) {
        var items = Array.prototype.filter.call(g.children, function (c) { return c.hasAttribute("data-mk") || c.hasAttribute("data-reg"); });
        var has = mk && !bot && items.some(function (c) { return (c.getAttribute("data-mk") || c.getAttribute("data-reg")) === mk; });
        items.forEach(function (c) { var m = c.getAttribute("data-mk") || c.getAttribute("data-reg"); c.classList.toggle("mk-off", !!has && m !== mk && m !== "ALL"); });
        /* separators: show only between visible segments */
        var seps = g.querySelectorAll(":scope > .mksep"), prevVisible = false;
        Array.prototype.forEach.call(g.childNodes, function (n) {
          if (n.nodeType !== 1) return;
          if (n.classList.contains("mksep")) { n.classList.toggle("mk-off", !prevVisible || !!has); return; }
          if (n.classList.contains("mks")) prevVisible = !n.classList.contains("mk-off");
        });
        /* no offer in the reader's market: say so plainly above the shop list, never pass another market's price off as theirs */
        var hasBox = !!document.querySelector("[data-buybox] ul [data-reg]");
        if (mk && !bot && !has && items.length && (g.matches("[data-buybox] ul") || (!hasBox && (g.tagName === "TBODY" || g.tagName === "TABLE")))) {
          var note = document.createElement("p"); note.className = "mk-note";
          note.textContent = "We have not found a shop selling this robot in " + LONG[mk] + " yet. The prices below are for other countries.";
          var host = g.tagName === "TBODY" ? g.parentElement : g;
          if (host.parentNode) host.parentNode.insertBefore(note, host);
        }
      });
      /* a maker's list price in another market's currency: hidden when the reader has local shops on this page */
      document.querySelectorAll("[data-mkonly]").forEach(function (el) {
        var only = (el.getAttribute("data-mkonly") || "").split(" ");
        var local = mk && document.querySelector('[data-reg="' + mk + '"],[data-mk="' + mk + '"]');
        el.classList.toggle("mk-off", !!(mk && !bot && only.indexOf(mk) < 0 && local));
      });
      /* a guide written for one market, read from another */
      var gm = document.querySelector("[data-guide-market]");
      var old = document.querySelector(".mk-guide"); if (old) old.remove();
      if (gm && mk && !bot && gm.getAttribute("data-guide-market") !== mk) {
        var alt = gm.getAttribute("data-alt-" + mk.toLowerCase());
        var box = document.createElement("p"); box.className = "mk-guide";
        box.innerHTML = "This guide is for shoppers in " + LONG[gm.getAttribute("data-guide-market")] + ", with local prices and shops. " +
          (alt ? '<a href="' + alt + '">See the version for ' + LONG[mk] + " →</a>" : "Prices for " + LONG[mk] + " are on each robot's page.");
        var h1 = document.querySelector("main h1"); if (h1) h1.parentNode.insertBefore(box, h1.nextSibling);
      }
    }
    /* header switch */
    var nav = document.querySelector("header nav.top");
    if (nav) {
      var sel = document.createElement("select"); sel.className = "mk-pick"; sel.setAttribute("aria-label", "Your country for prices and shops");
      [["", "🌍 All"], ["UK", NAMES.UK], ["NA", NAMES.NA], ["EU", NAMES.EU]].forEach(function (o) { var op = document.createElement("option"); op.value = o[0]; op.textContent = o[1]; sel.appendChild(op); });
      sel.value = mk; sel.addEventListener("change", function () { mk = sel.value; try { localStorage.setItem(MK_KEY, mk || "all"); if (mk) localStorage.setItem("mrg-region", JSON.stringify(mk)); } catch (e) {} apply(); dl({ event: "market_switch", market: mk || "all" }); });
      nav.insertBefore(sel, nav.querySelector(".dl") || nav.firstChild);
    }
    if (saved === "all") mk = "";
    if (sel) sel.value = mk;
    apply();
  })();

  /* Header "Deals" button (any element with data-deals): opens the deals sign-up on demand */
  var dealsEl = null;
  function closeDeals() { if (dealsEl) { dealsEl.remove(); dealsEl = null; } }
  function openDeals() {
    if (dealsEl) return; addCss();
    var bg = document.createElement("div"); bg.className = "jl-bg"; bg.setAttribute("role", "dialog"); bg.setAttribute("aria-modal", "true");
    var b = box("deals", robot());
    var x = document.createElement("button"); x.className = "x"; x.type = "button"; x.setAttribute("aria-label", "Close"); x.textContent = "×"; b.insertBefore(x, b.firstChild);
    bg.appendChild(b); document.body.appendChild(bg); dealsEl = bg;
    bg.addEventListener("click", function (e) { if (e.target === bg || e.target === x) closeDeals(); });
    document.addEventListener("keydown", function k(e) { if (e.key === "Escape") { closeDeals(); document.removeEventListener("keydown", k); } });
    setTimeout(function () { var i = b.querySelector("input[type=email]"); if (i) i.focus({ preventScroll: true }); }, 50);
    dl({ event: "lead_box_view", lead_type: "header" });
  }
  document.addEventListener("click", function (e) {
    var t = e.target && e.target.closest && e.target.closest("[data-deals]"); if (!t) return;
    e.preventDefault(); openDeals();
  });

  // Computer: the mouse leaves the top of the window (heading for the tab bar or back button).
  document.addEventListener("mouseout", function (e) { if (!e.relatedTarget && e.clientY <= 0) showExit(); });
  // Phone: after reading over half the page, a quick scroll back up (usually heading back).
  (function () {
    if (!("ontouchstart" in window)) return;
    var maxY = 0, lastY = 0, lastT = 0;
    addEventListener("scroll", function () {
      var y = scrollY, h = document.documentElement.scrollHeight - innerHeight, now = Date.now();
      if (y > maxY) maxY = y;
      if (h > 600 && maxY > h * 0.5 && lastY - y > 250 && now - lastT < 400) showExit();
      if (now - lastT > 400) { lastY = y; lastT = now; }
    }, { passive: true });
  })();

  function start() { bar(); try { inline(); } catch (e) {} }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();

/* 17 Dec 2026 (Kenny): after Christmas, gift and Christmas guides keep their address but show a friendly note pointing to the current
   deals (Boxing Day week 25–31 Dec, January sales in January, an all-year note after that), so no page looks out of date. */
(function(){try{
  var now=new Date(),m=now.getMonth(),d=now.getDate();
  if(m===11&&d<25)return;
  if(!/\/guides\/[^\/]*(gift|christmas|stocking|present|last-minute)/i.test(location.pathname))return;
  var t=m===11?'🛍️ <b>Christmas is done, the deals are on.</b> These robots make great gifts all year round, for birthdays, thank-yous or a treat for yourself. <a href="/robots/guides/robot-deals/">See this week\'s robot deals</a>.'
    :m===0?'✨ <b>January sales are on.</b> These robots make great gifts all year round, for birthdays, thank-yous or a treat for yourself. <a href="/robots/guides/robot-deals/">See this month\'s robot deals</a>.'
    :'🎁 <b>Great gifts all year round.</b> These robots suit birthdays, thank-yous or a treat for yourself. <a href="/robots/guides/robot-deals/">See today\'s robot deals</a>.';
  function run(){var h=document.querySelector('main h1, h1');if(!h)return;var after=h.nextElementSibling&&/disc/.test(h.nextElementSibling.className)?h.nextElementSibling:h;
    var p=document.createElement('p');p.className='seasonnote';p.setAttribute('role','note');p.innerHTML=t;p.style.cssText='margin:10px 0;padding:10px 12px;border-radius:10px;background:#eef6ff;border:1px solid #9cc3ef;color:#123a63;font-size:.92rem;line-height:1.45';
    after.parentNode.insertBefore(p,after.nextSibling);}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',run);else run();
}catch(e){}})();

/* Christmas 2026 delivery note (shows until 25 Dec): some robots now arrive after Christmas, so buyers should check the date at checkout. */
(function(){try{
  if(Date.now()>=Date.UTC(2026,11,25))return;
  var msg='🎄 <b>Buying for Christmas?</b> Delivery dates now vary by shop and item, and some robots arrive after 25 December. Check the delivery date at checkout before you pay. Need it in time? Look for next-day delivery or click &amp; collect near you.';
  function note(){var d=document.createElement('p');d.className='xmasnote';d.setAttribute('role','note');d.innerHTML=msg;d.style.cssText='margin:10px 0;padding:10px 12px;border-radius:10px;background:#fff7e6;border:1px solid #f3d08a;color:#5a4300;font-size:.92rem;line-height:1.45';return d;}
  function run(){
    var bb=document.querySelectorAll('[data-buybox]');for(var i=0;i<bb.length;i++)bb[i].parentNode.insertBefore(note(),bb[i]);
    if(/\/guides\/[^\/]*(gift|christmas|stocking|present|last-minute)/i.test(location.pathname)){var h=document.querySelector('main h1, h1');var after=h&&h.nextElementSibling&&/disc/.test(h.nextElementSibling.className)?h.nextElementSibling:h;if(after)after.parentNode.insertBefore(note(),after.nextSibling);}
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',run);else run();
}catch(e){}})();

/* Owner feedback (added 10 Dec 2026): real owners tell other buyers how the robot works at home.
   Answers go to HubSpot (same form as business enquiries, tagged "owner feedback"). We publish only
   moderated summaries and never the email. Our policy is on /robots/how-we-research/#owner-feedback. */
(function(){try{
  var PORTAL="248125260",FORM="a4c49911-fccb-4d39-8be0-556641fd36f9";
  function opt(a){return a.map(function(x){return '<option>'+x+'</option>';}).join('');}
  function run(){
    var boxes=document.querySelectorAll('[data-ownerform]');
    for(var i=0;i<boxes.length;i++)build(boxes[i]);
  }
  function build(box){
    var id=box.getAttribute('data-robot')||'',name=box.getAttribute('data-robot-name')||'this robot';
    box.innerHTML='<details class="ofb-d"><summary><b>Own '+name.replace(/</g,'&lt;')+'? Tell other buyers in 1 minute</b></summary>'+
    '<form class="ofb-f" novalidate>'+
    '<label>How long have you had it?<select name="len">'+opt(['Less than 1 month','1 to 6 months','6 to 12 months','Over a year','I returned it'])+'</select></label>'+
    '<label>Overall, out of 5<select name="stars"><option value="">Choose</option>'+opt(['5','4','3','2','1'])+'</select></label>'+
    '<label>Your home<select name="home">'+opt(['Flat','House, one floor','House, several floors','Garden / outdoors','Office or classroom','Other'])+'</select></label>'+
    '<label>Pets at home?<select name="pets">'+opt(['No','Cat','Dog','Cat and dog','Other pet'])+'</select></label>'+
    '<label>Best thing about it<textarea name="good" rows="2" maxlength="600"></textarea></label>'+
    '<label>Biggest problem or annoyance<textarea name="bad" rows="2" maxlength="600"></textarea></label>'+
    '<label>Would you buy it again?<select name="again">'+opt(['Yes','Not sure','No'])+'</select></label>'+
    '<label>Name to show (first name or initials, optional)<input name="nick" maxlength="40" autocomplete="given-name"></label>'+
    '<label>Country<input name="country" maxlength="40" autocomplete="country-name"></label>'+
    '<label>Email (never shown; we may check you own it)<input name="email" type="email" autocomplete="email" required></label>'+
    '<label class="ofb-c"><input type="checkbox" name="ok" required> <span>I own or have used this robot and this is my honest experience. Jaemi Robot Guide may publish my answers (not my email) and shorten them.</span></label>'+
    '<button type="submit" class="btn btn-primary">Send my feedback</button><p class="ofb-s" role="status"></p>'+
    '<p class="muted">We publish good and bad feedback alike and never pay for reviews. <a href="/robots/how-we-research/#owner-feedback">Our feedback policy</a></p></form></details>';
    var f=box.querySelector('form'),st=box.querySelector('.ofb-s');
    f.addEventListener('submit',function(e){e.preventDefault();
      if(!/^\S+@\S+\.\S+$/.test(f.email.value)){st.textContent='Please add a valid email.';return;}
      if(!f.stars.value){st.textContent='Please choose a score out of 5.';return;}
      if(!f.ok.checked){st.textContent='Please tick the box to confirm this is your own experience.';return;}
      if(!f.good.value.trim()&&!f.bad.value.trim()){st.textContent='Please tell us the best thing or the biggest problem.';return;}
      var msg=('OWNER FEEDBACK: '+name+' ('+id+')\nHad it: '+f.len.value+'\nOverall: '+f.stars.value+'/5\nHome: '+f.home.value+'\nPets: '+f.pets.value+'\nBest: '+f.good.value+'\nProblem: '+f.bad.value+'\nBuy again: '+f.again.value+'\nShow as: '+f.nick.value+'\nPage: '+location.pathname).slice(0,4000);
      var hs={fields:[['email',f.email.value.trim()],['firstname',f.nick.value.trim()],['country',f.country.value],['message',msg],['robot_interest',id.slice(0,250)],['signup_source','owner feedback']].map(function(p){return {objectTypeId:'0-1',name:p[0],value:p[1]};}),
        context:{pageUri:location.href.slice(0,500),pageName:'Owner feedback: '+name},
        legalConsentOptions:{consent:{consentToProcess:true,text:'I agree to Jaemi Space storing my details to handle my feedback.'}}};
      var b=f.querySelector('button');b.disabled=true;st.textContent='Sending…';
      fetch('https://api.hsforms.com/submissions/v3/integration/submit/'+PORTAL+'/'+FORM,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(hs)})
        .then(function(r){if(!r.ok)throw 0;f.innerHTML='<p><b>Thank you!</b> Your feedback helps other buyers. We read every answer and add a summary to this page.</p>';try{window.dataLayer&&dataLayer.push({event:'owner_feedback',robot:id});}catch(x){}})
        .catch(function(){b.disabled=false;st.innerHTML='Sorry, that didn\'t send. Please email it to <a href="mailto:hello@jaemispace.com?subject='+encodeURIComponent('Owner feedback: '+name)+'">hello@jaemispace.com</a>.';});
    });
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',run);else run();
}catch(e){}})();

/* 16 Dec 2026: sticky "best price" bar on robot pages. It appears once the "Best prices right now" box has scrolled out of view,
   and reuses that box's first shop link (same URL, same tracking attributes), so it never shows a link that the box doesn't. */
(function(){try{
  function run(){
    /* 20 Dec 2026: use the first shop link the reader can SEE (their market), and rebuild the bar when the market changes,
       so the sticky price, shop and link always match the box above (was: first link in the page, any market). */
    var old=document.getElementById('jdeal');if(old)old.remove();
    var first=Array.prototype.find.call(document.querySelectorAll('a.bbb[data-shop][data-price]'),function(x){return !x.closest('.mk-off');});if(!first)return;
    /* a reader whose country has no shop for this robot gets no sticky price: never show another market's price as theirs */
    var mkNow=document.documentElement.getAttribute('data-market');var host=first.closest('[data-reg],[data-mk]');var fm=host?(host.getAttribute('data-reg')||host.getAttribute('data-mk')):'';if(mkNow&&mkNow!=='all'&&fm&&fm!=='ALL'&&fm!==mkNow)return;
    var box=first.closest('section,div')||first;while(box.parentElement&&!/Best prices right now/.test(box.textContent||''))box=box.parentElement;
    var dp=first.getAttribute('data-price')||'';var price=dp.split(' (')[0].trim();var name=first.getAttribute('data-robot-name')||'';var pm2=/^(.*?)\s*((?:US\$|AU\$|A\$|HK\$|C\$|\u00a3|\u20ac|\u00a5|\$)\s?[\d,.]+)/.exec(price);if(pm2&&pm2[1]){name+=' '+pm2[1];price=pm2[2];}var vm=/\(([^)]*)\)/.exec(dp);if(vm){var v=vm[1].split(/,\s|;|\u00b7/).map(function(x){return x.trim();}).filter(function(x){return x&&!/\b(was|sale|deal|off|coupon|code|checkout|voucher|save|vat|tax|festive|christmas)\b/i.test(x)&&!/^(UK|US|EU)$/i.test(x);});if(v.length){var w=name.split(' '),k=0;for(var n=1;n<w.length;n++){var suf=w.slice(n).join(' ');if(v[0].toLowerCase().indexOf(suf.toLowerCase())===0&&suf.length>k)k=suf.length;}if(k){name+=v[0].slice(k);v.shift();}if(v.length)name+=' ('+v.join(', ')+')';}}
    if(!price||!/\d/.test(price))return;
    var bar=document.createElement('div');bar.id='jdeal';bar.setAttribute('role','region');bar.setAttribute('aria-label','Best price');
    var a=first.cloneNode(false);a.className='jdeal-go';a.textContent='View deal \u2192';a.setAttribute('data-pos','sticky');
    var t=document.createElement('span');t.className='jdeal-t';t.innerHTML='<span><b></b><i></i></span><small></small>';t.firstChild.firstChild.textContent=price;t.firstChild.lastChild.textContent=' at '+first.getAttribute('data-shop');t.lastChild.textContent=name;
    bar.appendChild(t);bar.appendChild(a);document.body.appendChild(bar);
    if(!document.getElementById('jdeal-css')){var st=document.createElement('style');st.id='jdeal-css';st.textContent='#jdeal{position:fixed;left:0;right:0;bottom:0;z-index:59;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 16px calc(10px + env(safe-area-inset-bottom));background:var(--panel,#111827);border-top:1px solid var(--line,#334155);box-shadow:0 -6px 18px rgba(0,0,0,.35);transform:translateY(110%);transition:transform .25s}#jdeal.on{transform:none}#jdeal .jdeal-t{display:flex;flex-direction:column;line-height:1.2;min-width:0}#jdeal .jdeal-t b{font-size:1.1rem}#jdeal .jdeal-t i{font-style:normal;opacity:.85;font-size:.9rem}#jdeal .jdeal-t small{opacity:.75;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#jdeal .jdeal-go{flex:none;min-height:44px;display:inline-flex;align-items:center;padding:8px 16px;border-radius:99px;background:var(--yellow,#FFD23F);color:#111;font-weight:800;text-decoration:none}body.jdeal-pad #totop{bottom:86px}body.jdeal-pad{padding-bottom:72px}@media(min-width:900px){#jdeal{left:auto;right:16px;bottom:16px;border:1px solid var(--line,#334155);border-radius:16px;max-width:460px}body.jdeal-pad{padding-bottom:0}}';document.head.appendChild(st);}
    document.body.classList.add('jdeal-pad');
    var where=document.getElementById('where');
    function upd(){var r=box.getBoundingClientRect();var w=where?where.getBoundingClientRect():null;var inWhere=w&&w.top<innerHeight&&w.bottom>0;bar.classList.toggle('on',r.bottom<0&&!inWhere);}
    addEventListener('scroll',upd,{passive:true});addEventListener('resize',upd);upd();
  }
  function start(){run();try{var last=document.documentElement.getAttribute('data-market');new MutationObserver(function(){var m=document.documentElement.getAttribute('data-market');if(m!==last){last=m;run();}}).observe(document.documentElement,{attributes:true,attributeFilter:['data-market']});}catch(e){}}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
}catch(e){}})();

/* 17 Dec 2026: "Report an error" / "Wrong price? Tell us" open a small form on the page and send the report straight to HubSpot
   (signup_source "error report"), instead of a mailto: link, which does nothing on phones or PCs with no mail app set up.
   If sending fails, the reader gets the email address to copy. */
(function(){try{
  var PORTAL="248125260",FORM="a4c49911-fccb-4d39-8be0-556641fd36f9",box=null;
  function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
  function open(about){
    if(box)box.remove();
    box=document.createElement('div');box.className='rep-m';box.setAttribute('role','dialog');box.setAttribute('aria-modal','true');box.setAttribute('aria-label','Report an error');
    box.innerHTML='<form class="rep-f" novalidate><button type="button" class="rep-x" aria-label="Close">×</button>'+
      '<b class="rep-h">Report an error</b><p class="rep-a">'+esc(about)+'</p>'+
      '<label>What is wrong?<select name="kind"><option>Price</option><option>Broken or wrong link</option><option>Spec or fact</option><option>Photo</option><option>Other</option></select></label>'+
      '<label>Tell us what you saw and what it should be<textarea name="what" rows="4" maxlength="2000" required></textarea></label>'+
      '<label>Your email (optional, only if you would like a reply)<input name="email" type="email" autocomplete="email"></label>'+
      '<button type="submit" class="btn btn-primary">Send report</button><p class="rep-s" role="status"></p></form>';
    document.body.appendChild(box);
    var f=box.querySelector('form'),st=box.querySelector('.rep-s');
    function close(){if(box){box.remove();box=null;}}
    box.querySelector('.rep-x').onclick=close;
    box.addEventListener('click',function(e){if(e.target===box)close();});
    document.addEventListener('keydown',function k(e){if(e.key==='Escape'){close();document.removeEventListener('keydown',k);}});
    f.what.focus();
    f.addEventListener('submit',function(e){e.preventDefault();
      var what=f.what.value.trim(),em=f.email.value.trim();
      if(what.length<3){st.textContent='Please tell us what is wrong.';return;}
      if(em&&!/^\S+@\S+\.\S+$/.test(em)){st.textContent='Please check your email, or leave it empty.';return;}
      var msg=('ERROR REPORT ('+f.kind.value+')\nPage: '+location.href.split('#')[0]+'\nAbout: '+about+'\n\n'+what).slice(0,4000);
      /* HubSpot requires an email: anonymous reports are filed under our own address error-reports@jaemispace.com (tested 17 Dec 2026, HTTP 200) */
      var fields=[['email',em||'error-reports@jaemispace.com'],['message',msg+(em?'':'\n\n(Reader left no email)')],['signup_source','error report']];
      var hs={fields:fields.map(function(p){return{objectTypeId:'0-1',name:p[0],value:p[1]};}),context:{pageUri:location.href.slice(0,500),pageName:('Error report: '+about).slice(0,200)}};
      if(em)hs.legalConsentOptions={consent:{consentToProcess:true,text:'I agree to Jaemi Space storing my details to reply to my report.'}};
      var b=f.querySelector('[type=submit]');b.disabled=true;st.textContent='Sending…';
      fetch('https://api.hsforms.com/submissions/v3/integration/submit/'+PORTAL+'/'+FORM,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(hs)})
        .then(function(r){if(!r.ok)throw 0;f.innerHTML='<button type="button" class="rep-x" aria-label="Close">×</button><p><b>Thank you!</b> We check every report and correct the page as soon as we can.</p>';f.querySelector('.rep-x').onclick=close;try{window.dataLayer&&dataLayer.push({event:'error_report',kind:'site'});}catch(x){}})
        .catch(function(){b.disabled=false;st.innerHTML='Sorry, that didn\'t send. Please email it to <b>hello@jaemispace.com</b>.';});
    });
  }
  document.addEventListener('click',function(e){
    var a=e.target.closest&&e.target.closest('a[href^="mailto:hello@jaemispace.com?subject=Error"]');if(!a)return;
    e.preventDefault();
    var m=/subject=([^&]*)/.exec(a.getAttribute('href'));var about='';try{about=decodeURIComponent(m[1]).replace(/^Error report:\s*/,'');}catch(x){}
    open(about||document.title);
  });
  var css=document.createElement('style');css.textContent='.rep-m{position:fixed;inset:0;z-index:2147483000;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:16px}.rep-f{position:relative;background:#fff;color:#111;border-radius:14px;padding:18px 18px 14px;max-width:440px;width:100%;box-shadow:0 10px 40px rgba(0,0,0,.35);font-size:.95rem;line-height:1.45}.rep-f label{display:block;margin:10px 0 0;font-weight:600}.rep-f select,.rep-f textarea,.rep-f input{display:block;width:100%;box-sizing:border-box;margin-top:4px;padding:8px;border:1px solid #bbb;border-radius:8px;font:inherit;color:#111;background:#fff}.rep-f [type=submit]{margin-top:14px;width:100%;padding:11px;border:0;border-radius:10px;background:#ffd23f;color:#111;font:700 1rem Inter,system-ui,sans-serif;cursor:pointer}.rep-f [type=submit]:disabled{opacity:.6}.rep-h{font-size:1.1rem}.rep-a{margin:4px 0 0;color:#555;font-size:.85rem}.rep-x{position:absolute;top:6px;right:10px;border:0;background:none;font-size:1.6rem;line-height:1;cursor:pointer;color:#333}.rep-s{min-height:1em;margin:8px 0 0;color:#a00}';document.head.appendChild(css);
}catch(e){}})();

/* 17 Dec 2026: if a photo can't load (shop image moved, slow network), the reader never sees a broken-image icon:
   the photo is swapped for a tidy grey card with the robot's name (from the image's alt text), same size. */
(function(){try{
  function swap(img){
    if(img.dataset.fb)return;img.dataset.fb='1';
    var r=img.getBoundingClientRect(),d=document.createElement('span');
    d.className='img-fb';d.setAttribute('role','img');d.setAttribute('aria-label',img.alt||'Robot photo');
    d.textContent=img.alt||'Photo coming soon';
    var w=img.getAttribute('width'),h=img.getAttribute('height');
    d.style.cssText='max-width:100%;display:flex;align-items:center;justify-content:center;text-align:center;box-sizing:border-box;padding:12px;background:#eef1f5;color:#445;border-radius:10px;font:600 .9rem/1.3 Inter,system-ui,sans-serif;width:'+(r.width?r.width+'px':(w?w+'px':'100%'))+';min-height:'+(r.height>40?r.height+'px':(h?h+'px':'140px'))+';aspect-ratio:'+(r.height>40?'auto':'4/3');
    img.replaceWith(d);
  }
  document.addEventListener('error',function(e){var t=e.target;if(t&&t.tagName==='IMG'&&!/cloudflareinsights|hs-|googletag/.test(t.src))swap(t);},true);
  function sweep(){var im=document.images;for(var i=0;i<im.length;i++){if(im[i].complete&&im[i].naturalWidth===0&&im[i].getAttribute('src'))swap(im[i]);}}
  if(document.readyState==='complete')sweep();else addEventListener('load',sweep);
}catch(e){}})();

/* 17 Dec 2026: "↑ Top" fix. The #top anchor sits on the sticky header, and a browser cannot scroll to a sticky element's
   original place, so the link only jumped part of the way (or did nothing when #top was already in the address).
   Every link to #top now scrolls smoothly to the very top and moves keyboard focus to the page start. */
(function(){try{
  document.addEventListener('click',function(e){
    var a=e.target.closest&&e.target.closest('a[href="#top"],#totop');if(!a)return;
    e.preventDefault();
    var reduce=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({top:0,behavior:reduce?'auto':'smooth'});
    if(location.hash==='#top')history.replaceState(null,'',location.pathname+location.search);
    var f=document.querySelector('.brand')||document.body;try{f.focus({preventScroll:true});}catch(x){}
  });
}catch(e){}})();

/* 17 Dec 2026: promo codes and sale notes disappear the moment they end (UK time), even before the next daily rebuild. */
(function(){try{
  function run(){var t=new Date(),uk=new Date(t.toLocaleString('en-US',{timeZone:'Europe/London'})),d=uk.getFullYear()+'-'+String(uk.getMonth()+1).padStart(2,'0')+'-'+String(uk.getDate()).padStart(2,'0');
    var e=document.querySelectorAll('[data-until]');for(var i=0;i<e.length;i++){if(d>e[i].getAttribute('data-until'))e[i].remove();}}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',run);else run();
}catch(e){}})();
