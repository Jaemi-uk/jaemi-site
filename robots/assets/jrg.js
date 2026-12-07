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
    "uk.robotshop.com":   { wrap: "" },                        // RobotShop UK
    "www.robotshop.com":  { wrap: "" }                         // RobotShop US
  };
  // Add these tags to shop links with no affiliate deal yet, so shops can see the traffic came from you.
  var UTM = "utm_source=jaemispace&utm_medium=referral&utm_campaign=robot_guide";

  var GTM_ID = "GTM-N6MBKRFN";
  var KEY = "jrg-consent";

  function store(v) { try { if (v === undefined) return localStorage.getItem(KEY); localStorage.setItem(KEY, v); } catch (e) { return null; } }
  function dl(o) { (window.dataLayer = window.dataLayer || []).push(o); }
  function gtag() { dl(arguments); }

  /* ---------- cookie choice bar ---------- */
  function bar() {
    if (store()) return;
    var b = document.createElement("div");
    b.setAttribute("role", "region"); b.setAttribute("aria-label", "Cookie choice");
    b.style.cssText = "position:fixed;left:12px;right:12px;bottom:12px;z-index:9999;max-width:620px;margin:0 auto;background:#111827;color:#EEF3FA;border:1px solid #22304A;border-radius:14px;padding:14px 16px;font:14px/1.5 Inter,system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.45);display:flex;gap:12px;align-items:center;flex-wrap:wrap";
    b.innerHTML = '<span style="flex:1 1 260px">We use analytics cookies to see which guides and robots help people most. No ads, no selling your data.</span>' +
      '<span style="display:flex;gap:8px"><button type="button" data-c="no" style="background:transparent;color:#EEF3FA;border:1px solid #22304A;border-radius:999px;padding:8px 14px;font:inherit;cursor:pointer">Decline</button>' +
      '<button type="button" data-c="yes" style="background:#FFD400;color:#1A1200;border:0;border-radius:999px;padding:8px 16px;font:600 14px Inter,system-ui,sans-serif;cursor:pointer">Accept</button></span>';
    b.addEventListener("click", function (e) {
      var c = e.target.getAttribute && e.target.getAttribute("data-c"); if (!c) return;
      store(c);
      gtag("consent", "update", { analytics_storage: c === "yes" ? "granted" : "denied" });
      dl({ event: "consent_choice", answer: c });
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
    var a = AFFILIATES[u.host];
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

  /* ---------- load Google Tag Manager ---------- */
  (function (w, d, s, l, i) { w[l] = w[l] || []; w[l].push({ "gtm.start": new Date().getTime(), event: "gtm.js" });
    var f = d.getElementsByTagName(s)[0], j = d.createElement(s); j.async = true; j.src = "https://www.googletagmanager.com/gtm.js?id=" + i; f.parentNode.insertBefore(j, f);
  })(window, document, "script", "dataLayer", GTM_ID);

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bar); else bar();
})();
