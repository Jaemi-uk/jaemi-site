/* The visitor's country: their own choice wins and is remembered. Without one, only a clear UK, US or EU-country time zone is
   used as a first guess, shown in the box so it can be changed. Anything unclear (Canada too) shows no price. */
(function () {
  "use strict";
  var KEY = "jaemi-country", store = function (k, v) { try { if (v === undefined) return localStorage.getItem(k) || ""; localStorage.setItem(k, v); } catch (e) { return ""; } };
  var C = { Rome: "IT", Vatican: "IT", San_Marino: "XX", Paris: "FR", Berlin: "DE", Busingen: "DE", Madrid: "ES", Canary: "ES", Ceuta: "ES", Amsterdam: "NL", Brussels: "BE", Vienna: "AT", Dublin: "IE", Lisbon: "PT", Madeira: "PT", Azores: "PT", Copenhagen: "DK", Stockholm: "SE", Prague: "CZ", Bratislava: "SK", Sofia: "BG" };
  var guess = function () {
    var z = ""; try { z = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) {}
    if (/^Europe\/(London|Belfast)$/.test(z)) return "UK";
    if (/^(America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Detroit|Boise|Anchorage|Juneau|Sitka|Nome|Yakutat|Metlakatla|Adak|Menominee|Indianapolis|Louisville|(Indiana|Kentucky|North_Dakota)\/\w+)|Pacific\/Honolulu|US\/\w+)$/.test(z)) return "US";
    return /^(Europe|Atlantic|Africa)\//.test(z) && C[z.split("/").pop()] || "XX";
  };
  var asked = new URLSearchParams(location.search).get("view"), now = asked || store(KEY) || guess();
  window.JAEMI_VIEW = now;   // the shared homepage script uses the same answer
  document.addEventListener("DOMContentLoaded", function () {
    var sel = document.getElementById("country"), box = document.getElementById("pick"); if (!sel || !box) return;
    var R = JSON.parse(box.getAttribute("data-robots")), $ = function (s) { return box.querySelector(s); }, turn = 0;
    if (!sel.querySelector('option[value="' + now + '"]')) now = "XX";
    var show = function (c) {
      var mine = ++turn, pick = R.picks[c] || R.other, r = R.items[pick.robot], a = $(".pick-a"), img = $("img"), p = $(".pick-p");
      sel.value = c; p.hidden = true; p.textContent = "";
      if (img.getAttribute("src") !== r.img) { img.src = r.img; img.alt = r.img_alt; }
      $("h3").textContent = r.title; $(".pick-t").textContent = r.text;
      $(".pick-k").textContent = R.names[c] ? "Robot pick · " + R.names[c] : "Robot pick";
      a.href = pick.href || r.url; a.textContent = pick.href ? "See it at " + pick.shop : "See the robot";
      if (pick.href) { a.target = "_blank"; a.rel = "nofollow noopener"; } else { a.removeAttribute("target"); a.removeAttribute("rel"); }
      var price = function (text, shop, day, keep) {
        if (mine !== turn || !(Date.now() - Date.parse(day) < keep * 864e5)) return;   // an old check never shows as today's price
        var b = document.createElement("b"); b.textContent = text; p.textContent = ""; p.appendChild(b);
        p.appendChild(document.createTextNode(" at " + shop + " · checked " + new Date(day + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).replace(" ", "\u00a0")));
        p.hidden = false;
      };
      if (pick.price) price(pick.price, pick.shop, pick.checked, 7);
      if (pick.market) fetch("/robots/data/manifest.json").then(function (x) { return x.json().then(function (m) { return fetch(new URL(m.offers, x.url)); }); }).then(function (x) { return x.json(); }).then(function (d) {
        var o = d.offers.filter(function (o) { return o.model === pick.robot && o.market === pick.market && o.status === "ok" && o.price > 0 && o.lastVerifiedAt; })[0], sign = o && { GBP: "£", USD: "$" }[o.currency];
        if (sign) price(sign + (o.price % 1 ? o.price.toFixed(2) : o.price.toLocaleString("en-GB")), o.shop.replace(/ store$/, ""), o.lastVerifiedAt.slice(0, 10), 5);
      }).catch(function () {});
      document.querySelectorAll(".tile").forEach(function (t) {
        if (!t.dataset.any) t.dataset.any = t.getAttribute("href");
        t.href = t.getAttribute("data-" + c.toLowerCase()) || t.dataset.any;
      });
    };
    show(now);
    sel.addEventListener("change", function () {
      store(KEY, sel.value);
      var m = sel.value === "UK" ? "UK" : sel.value === "US" ? "NA" : sel.value === "XX" ? "" : "EU";
      if (m) store("jrg-market", m);   // the Robot Guide then opens on the same shops
      show(sel.value);
    });
  });
})();
