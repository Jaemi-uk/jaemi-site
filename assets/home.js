/* Jaemi Space front door: small, optional helpers. The pages read and work without them.
   1. Seasons and timed items switch by date the moment a date passes (UK time), before any rebuild.
   2. Videos load from YouTube only when the reader presses play (privacy-enhanced mode).
   3. "Top" scrolls to the very top.
   4. The contact form posts to HubSpot (same portal and form as the Robot Guide). */
(function () {
  "use strict";
  var now = Date.now();

  // 1. timed content
  document.querySelectorAll("[data-show-from],[data-show-until]").forEach(function (el) {
    var from = el.getAttribute("data-show-from") ? Date.parse(el.getAttribute("data-show-from")) : -Infinity;
    var until = el.getAttribute("data-show-until") ? Date.parse(el.getAttribute("data-show-until")) : Infinity;
    el.hidden = !(now >= from && now < until);
  });

  // 1a. the visitor's own country, from the device's time zone (nothing is sent anywhere). The market chosen in the Robot
  // Guide wins. Links made for another market step aside, and the robot in the panel is one sold where the visitor lives.
  var COUNTRY = (function () {
    if (window.JAEMI_VIEW) return window.JAEMI_VIEW;
    var tz = "", saved = "", C = { Rome: "IT", Vatican: "IT", San_Marino: "IT", Paris: "FR", Berlin: "DE", Busingen: "DE", Madrid: "ES", Canary: "ES", Ceuta: "ES", Amsterdam: "NL", Brussels: "BE",
      Vienna: "AT", Dublin: "IE", Lisbon: "PT", Madeira: "PT", Azores: "PT", Copenhagen: "DK", Stockholm: "SE", Prague: "CZ", Bratislava: "SK", Sofia: "BG" };
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; saved = localStorage.getItem("jrg-market") || ""; } catch (e) {}
    var c = "";
    if (/^Europe\/(London|Belfast|Guernsey|Jersey|Isle_of_Man)$/.test(tz)) c = "UK";
    else if (/^(America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Detroit|Boise|Anchorage|Juneau|Sitka|Nome|Yakutat|Metlakatla|Adak|Menominee|Indianapolis|Louisville|(Indiana|Kentucky|North_Dakota)\/\w+)|Pacific\/Honolulu|US\/\w+)$/.test(tz)) c = "US";
    else if (/^(Europe|Atlantic|Africa)\//.test(tz) && C[tz.split("/").pop()]) c = C[tz.split("/").pop()];
    else if (/^Europe\/(Warsaw|Athens|Helsinki|Mariehamn|Budapest|Bucharest|Zagreb|Ljubljana|Vilnius|Riga|Tallinn|Luxembourg|Malta)$|Nicosia$/.test(tz)) c = "EU";
    else if (tz && tz !== "UTC") c = "XX";
    if (saved === "UK") return "UK";
    if (saved === "NA") return "US";
    if (saved === "EU" && (c === "UK" || c === "US" || c === "XX" || !c)) return "EU";
    return c;
  })();
  if (COUNTRY) {
    var region = { UK: "UK", US: "US", XX: "XX" }[COUNTRY] || "EU", boxes = [];
    document.querySelectorAll("[data-region]").forEach(function (el) { if (boxes.indexOf(el.parentElement) < 0) boxes.push(el.parentElement); });
    boxes.forEach(function (box) {
      var kids = Array.prototype.slice.call(box.children), fits = function (k) { var r = k.getAttribute("data-region"); return !r || r === region; };
      if (!kids.some(fits)) return;
      kids.forEach(function (k) { k.hidden = !fits(k); });
      var first = kids.filter(function (k) { return !k.hidden; })[0];
      if (first && first.classList.contains("btn-ghost")) { first.classList.remove("btn-ghost"); first.classList.add("btn-primary"); }
    });
  }
  // the robot pick. A visitor can also choose the country in the box beside it (#country): that choice wins, is remembered and goes with them to the Robot Guide.
  var spot = document.getElementById("robot-pick");
  if (spot) (function () {
    var R = JSON.parse(spot.getAttribute("data-robots")), $ = function (s, r) { return (r && spot.querySelector('[data-r="' + r + '"]')) || spot.querySelector(s); };
    var a = $(".slide-links a", "link"), img = $("img", "img"), kick = $(".slide-kicker", "kicker"), p = $(".slide-price", "price"), DAY = 864e5, turn = 0, plain = [kick.textContent, a.textContent];
    var show = function (c) {
      var mine = ++turn, pick = R.picks[c] || R.other, r = R.items[pick.robot];
      if (img.getAttribute("src") !== r.img) { img.src = r.img; img.alt = r.img_alt; }
      $(".slide-title", "title").textContent = r.title; $(".slide-body > p", "text").textContent = r.text;
      kick.textContent = R.names[c] ? "Robot pick · " + R.names[c] : plain[0];
      a.href = pick.href || r.url; a.textContent = pick.href ? "See it at " + pick.shop : plain[1];
      if (pick.href) { a.target = "_blank"; a.rel = "nofollow noopener"; } else { a.removeAttribute("target"); a.removeAttribute("rel"); }
      p.hidden = true; p.textContent = "";
      var price = function (text, shop, day, keep) {
        if (mine !== turn || !(now - Date.parse(day) < keep * DAY)) return;   // an old check never shows as today's price
        p.textContent = "";
        var b = document.createElement("b"); b.textContent = text; p.appendChild(b);
        p.appendChild(document.createTextNode(" at " + shop + " · checked " + new Date(day + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })));
        p.hidden = false;
      };
      if (pick.price) price(pick.price, pick.shop, pick.checked, 7);
      if (pick.market) fetch("/robots/data/manifest.json").then(function (x) { return x.json().then(function (m) { return fetch(new URL(m.offers, x.url)); }); }).then(function (x) { return x.json(); }).then(function (d) {
        var o = d.offers.filter(function (o) { return o.model === pick.robot && o.market === pick.market && o.status === "ok" && o.price > 0 && o.lastVerifiedAt; })[0], sign = o && { GBP: "£", USD: "$" }[o.currency];
        if (sign) price(sign + (o.price % 1 ? o.price.toFixed(2) : o.price.toLocaleString("en-GB")), o.shop.replace(/ store$/, ""), o.lastVerifiedAt.slice(0, 10), 5);
      }).catch(function () {});
    };
    var box = document.getElementById("country");
    if (!box) { show(COUNTRY); return; }
    // One market for the whole site. A choice here is also written where the Robot Guide keeps its own (jrg-market, mrg-region), so its
    // pages open on the same market. "jaemi-market" is what was written last: if the Guide's has changed since, the visitor chose again
    // there, and that newer choice wins here. Only a choice is ever written, never a guess.
    var store = function (k, v) { try { if (v === undefined) return localStorage.getItem(k) || ""; if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} return ""; };
    var has = function (c) { return !!c && !!box.querySelector('option[value="' + c + '"]'); };
    var marketOf = function (c) { return { UK: "UK", US: "NA", XX: "all" }[c] || "EU"; };
    var choose = function (c) {
      var m = marketOf(c);
      store("jaemi-country", c); store("jaemi-market", m); store("jrg-market", m); store("mrg-region", m === "all" ? null : JSON.stringify(m));
    };
    var current = function () {
      if (window.JAEMI_VIEW) return has(COUNTRY) ? COUNTRY : "XX";
      var mine = store("jaemi-country"), last = store("jaemi-market"), guide = store("jrg-market");
      if (has(mine) && !last) choose(mine);                       // chosen here before the two were linked
      if (has(mine) && (!last || !guide || guide === last)) return mine;
      if (guide === "UK") return "UK";
      if (guide === "NA") return "US";
      if (guide === "all") return "XX";
      if (guide === "EU") return has(COUNTRY) && marketOf(COUNTRY) === "EU" ? COUNTRY : "EU";
      return has(COUNTRY) ? COUNTRY : "XX";
    };
    var sync = function () { box.value = current(); show(box.value); };
    box.addEventListener("change", function () { choose(box.value); show(box.value); });
    window.addEventListener("pageshow", function (ev) { if (ev.persisted) sync(); });   // back from the Guide with the Back button
    sync();
  })();

  // 1b. phone menu
  var mb = document.querySelector(".menu-btn"), nav = document.getElementById("nav");
  if (mb && nav) {
    var setMenu = function (open) { mb.setAttribute("aria-expanded", String(open)); mb.setAttribute("aria-label", open ? "Close menu" : "Open menu"); document.documentElement.classList.toggle("menu-open", open); };
    mb.addEventListener("click", function () { setMenu(mb.getAttribute("aria-expanded") !== "true"); });
    nav.addEventListener("click", function (ev) { if (ev.target.closest("a")) setMenu(false); });
    document.addEventListener("keydown", function (ev) { if (ev.key === "Escape") setMenu(false); });
  }

  // 2. click-to-play video
  document.addEventListener("click", function (ev) {
    var b = ev.target.closest && ev.target.closest(".tv-play");
    if (!b) return;
    var id = b.getAttribute("data-yt");
    if (!/^[\w-]{11}$/.test(id)) return;
    var f = document.createElement("iframe");
    f.src = "https://www.youtube-nocookie.com/embed/" + id + "?autoplay=1&rel=0&modestbranding=1";
    f.title = b.getAttribute("data-title") || "Video";
    f.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
    f.setAttribute("allowfullscreen", "");
    f.referrerPolicy = "strict-origin-when-cross-origin";
    b.replaceWith(f);
    f.focus();
  });

  // 3. back to top
  document.addEventListener("click", function (ev) {
    if (!(ev.target.closest && ev.target.closest("[data-top]"))) return;
    var still = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: still ? "auto" : "smooth" });
    var main = document.getElementById("main");
    if (main) { main.setAttribute("tabindex", "-1"); main.focus({ preventScroll: true }); }
  });

  // 3b. "Featured now" carousel: swipe, arrows, keys, dots; turns every 7 s, stops on hover, focus,
  // touch or the pause button, and never moves for readers who ask for reduced motion.
  var track = document.querySelector(".feat-track");
  if (track) {
    var slides = function () { return Array.prototype.filter.call(track.children, function (s) { return !s.hidden; }); };
    var dotsBox = document.querySelector(".feat-dots");
    var pauseBtn = document.querySelector('[data-feat="pause"]');
    var calm = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
    var userPaused = calm, hold = false, timer = null;
    var current = function () { var l = track.scrollLeft, w = track.clientWidth || 1; return Math.round(l / w); };
    var go = function (i, how) {
      var s = slides(); if (!s.length) return;
      i = (i + s.length) % s.length;
      track.scrollTo({ left: s[i].offsetLeft - track.offsetLeft, behavior: how || (calm ? "auto" : "smooth") });
    };
    var paint = function () {
      var s = slides(), c = current();
      dotsBox.innerHTML = s.map(function (_, i) { return '<i class="' + (i === c ? "on" : "") + '"></i>'; }).join("");
      document.querySelectorAll("[data-go]").forEach(function (b, i) { b.setAttribute("aria-pressed", String(i === c)); });
    };
    var tick = function () { if (!userPaused && !hold && !document.hidden) go(current() + 1); };
    var syncPause = function () {
      if (!pauseBtn) return;
      pauseBtn.setAttribute("aria-pressed", String(userPaused));
      pauseBtn.setAttribute("aria-label", userPaused ? "Play rotation" : "Pause rotation");
      pauseBtn.textContent = userPaused ? "▶" : "❚❚";
    };
    document.addEventListener("click", function (ev) {
      var b = ev.target.closest && ev.target.closest("[data-feat]"); if (!b) return;
      var k = b.getAttribute("data-feat");
      if (k === "prev") go(current() - 1);
      if (k === "next") go(current() + 1);
      if (k === "pause") { userPaused = !userPaused; syncPause(); }
    });
    // named buttons: go straight to that promotion and stop turning, so it stays while it is read
    document.querySelectorAll("[data-go]").forEach(function (b, i) { b.addEventListener("click", function () { userPaused = true; syncPause(); go(i, "instant"); }); });
    track.addEventListener("keydown", function (ev) {
      if (ev.key === "ArrowRight") { ev.preventDefault(); go(current() + 1); }
      if (ev.key === "ArrowLeft") { ev.preventDefault(); go(current() - 1); }
    });
    ["mouseenter", "focusin", "pointerdown"].forEach(function (t) { track.addEventListener(t, function () { hold = true; }); });
    ["mouseleave", "focusout"].forEach(function (t) { track.addEventListener(t, function () { hold = false; }); });
    var raf; track.addEventListener("scroll", function () { cancelAnimationFrame(raf); raf = requestAnimationFrame(paint); });
    window.addEventListener("resize", paint);
    document.addEventListener("jaemi:hold-promos", function () { userPaused = true; syncPause(); });
    syncPause(); paint();
    if (slides().length > 1) timer = setInterval(tick, 7000);
    else document.querySelector(".feat-ctl").hidden = true;
  }

  // 5. "What we do": planets show their card on hover, focus or tap; a #card-... link opens that card
  var planets = document.querySelectorAll(".planet"), still = false;   // still: the page moved under the mouse, the mouse itself did not
  var pick = function (id) {
    planets.forEach(function (p) { p.setAttribute("aria-pressed", String(p.getAttribute("data-planet") === id)); });
    document.querySelectorAll(".pcard").forEach(function (c) { c.classList.toggle("is-on", c.id === "card-" + id); });
  };
  planets.forEach(function (p) {
    var id = p.getAttribute("data-planet");
    p.addEventListener("click", function () { pick(id); });
    p.addEventListener("focus", function () { pick(id); });
    if (window.matchMedia && matchMedia("(hover: hover)").matches) p.addEventListener("mouseenter", function () { if (!still) pick(id); });
  });
  document.addEventListener("mousemove", function (ev) { if (ev.movementX || ev.movementY) still = false; });
  var fromHash = function () { var m = /^#card-([\w-]+)$/.exec(location.hash); if (m && document.getElementById("card-" + m[1])) { pick(m[1]); var o = document.getElementById("spaces"); if (o) o.scrollIntoView(); } };
  window.addEventListener("hashchange", fromHash); fromHash();
  // a link on this page to a planet opens it every time, also when the visitor has chosen another planet since
  document.querySelectorAll('a[href^="#card-"]').forEach(function (l) {
    l.addEventListener("click", function (ev) {
      var id = l.getAttribute("href").slice(6), b = document.querySelector('.planet[data-planet="' + id + '"]'), u = document.querySelector(".uni");
      if (!b || !u) return;
      ev.preventDefault(); still = true; b.focus({ preventScroll: true }); pick(id);
      // beside the planets on a wide screen; below them on a phone or tablet, where the whole card should be in view
      var card = document.getElementById("card-" + id), below = card.getBoundingClientRect().top > b.getBoundingClientRect().bottom, fits = card.offsetHeight < window.innerHeight - 100;
      (below ? card : u).scrollIntoView({ behavior: window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: below && fits ? "end" : "start" });
    });
  });

  // 6. Jaemi TV: plays here with its own buttons. Each channel plays its newest YouTube films
  //    (the films listed for it in _home/home.json, newest first), one after another.
  var screen = document.getElementById("tv-screen");
  if (screen) {
    var nowEl = document.getElementById("tv-now");
    var tb = function (k) { return document.querySelector('[data-tv="' + k + '"]'); };
    var player = null, ready = false, nowVid = null, apiState = 0, waiting = [];
    var onBtn = function () { return document.querySelector('.ch[aria-pressed="true"]'); };
    var liveVideos = function (btn) {
      var t = Date.now();
      try { return JSON.parse(btn.getAttribute("data-videos") || "[]").filter(function (v) { return (!v.from || Date.parse(v.from) <= t) && (!v.until || t < Date.parse(v.until)); }); } catch (x) { return []; }
    };
    // a channel's programme: its films that are live today, newest first, played one after another
    var programme = function (btn) {
      var vids = liveVideos(btn);
      if (!vids.length) return null;
      return { id: vids[0].id, title: vids[0].title, thumb: vids[0].thumb || btn.getAttribute("data-cover") || "",
               rest: vids.slice(1).map(function (x) { return x.id; }) };
    };
    var enable = function (on) { ["back", "fwd", "mute", "full"].forEach(function (k) { tb(k).disabled = !on; }); };
    var setPlay = function (on) { tb("play").textContent = on ? "❚❚" : "▶"; tb("play").setAttribute("aria-label", on ? "Pause" : "Play"); };
    // YouTube player script: 0 not asked, 1 loading, 2 ready, 3 could not load (then plain YouTube embeds are used)
    var api = function (cb) {
      if (window.YT && YT.Player) { apiState = 2; return cb(); }
      if (apiState === 3) return cb(true);
      waiting.push(cb);
      if (apiState === 1) return;
      apiState = 1;
      var done = function (failed) { apiState = failed ? 3 : 2; var w = waiting; waiting = []; w.forEach(function (f) { f(failed); }); };
      var prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = function () { if (prev) prev(); done(false); };
      var sc = document.createElement("script"); sc.src = "https://www.youtube.com/iframe_api";
      sc.onerror = function () { done(true); };
      document.head.appendChild(sc);
      setTimeout(function () { if (apiState === 1) done(true); }, 6000);
    };
    var plainEmbed = function (v) {
      var f = document.createElement("iframe");
      f.src = "https://www.youtube-nocookie.com/embed/" + v.id + "?autoplay=1&rel=0&playsinline=1" + (v.rest && v.rest.length ? "&playlist=" + v.rest.join(",") : "");
      f.title = "Jaemi TV: " + v.title; f.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen"; f.setAttribute("allowfullscreen", "");
      f.referrerPolicy = "strict-origin-when-cross-origin";
      screen.innerHTML = ""; screen.appendChild(f); ready = false; enable(false); tb("play").disabled = true;
    };
    var play = function (v) {
      nowVid = v; nowEl.textContent = v.title;
      if (player && player.destroy) { try { player.destroy(); } catch (x) {} }
      player = null; ready = false; enable(false); setPlay(false);
      var b = onBtn();
      screen.innerHTML = '<div class="tv-tuning" aria-hidden="true"><span></span></div>';
      if (b) { screen.firstChild.style.setProperty("--accent", b.style.getPropertyValue("--accent")); screen.firstChild.firstChild.textContent = b.querySelector("b").textContent + " · " + b.getAttribute("data-name"); }
      api(function (failed) {
        if (failed || nowVid !== v) { if (nowVid === v) plainEmbed(v); return; }
        screen.innerHTML = '<div id="tv-player"></div>';
        var vars = { autoplay: 1, playsinline: 1, rel: 0, controls: 0, modestbranding: 1, iv_load_policy: 3 };
        // the YouTube player starts from the first entry of "playlist", so the chosen film goes first
        vars.playlist = [v.id].concat(v.rest || []).join(",");
        var opts = { host: "https://www.youtube-nocookie.com", playerVars: vars, events: {
          onReady: function (e) { ready = true; enable(true); tb("play").disabled = false; var f = screen.querySelector("iframe"); if (f) { f.title = "Jaemi TV: " + v.title; } e.target.playVideo(); },
          onStateChange: function (e) {
            setPlay(e.data === 1 || e.data === 3);
            if (e.data === 1 && player.getVideoData) { var d = player.getVideoData(); if (d && d.title) nowEl.textContent = d.title; }
          },
          onError: function (e) {
            // 100: removed or private, 101/150: owner does not allow playing on other sites
            v.errors = (v.errors || 0) + 1;
            if (v.rest && v.rest.length && v.errors < 4 && player && player.nextVideo) { try { player.nextVideo(); return; } catch (x) {} }
            offAir(v);
          } } };
        opts.videoId = v.id;
        player = new YT.Player("tv-player", opts);
      });
      setTimeout(function () { if (nowVid === v && !ready && !screen.querySelector("iframe")) plainEmbed(v); }, 7000);
    };
    var offAir = function (v) {
      var b = onBtn();
      if (player && player.destroy) { try { player.destroy(); } catch (x) {} }
      player = null; ready = false; enable(false); setPlay(false); tb("play").disabled = true;
      screen.innerHTML = '<div class="tv-splash"><div><h3></h3><p>These films play on YouTube.</p><p class="chan-btns" style="justify-content:center"><a class="btn btn-sm btn-primary" target="_blank" rel="noopener">Watch on YouTube</a></p></div></div>';
      if (b) { screen.firstChild.style.setProperty("--accent", b.style.getPropertyValue("--accent")); screen.querySelector("h3").textContent = b.getAttribute("data-name"); screen.querySelector("a").href = b.getAttribute("data-href"); }
      nowEl.textContent = b ? b.getAttribute("data-name") : v.title;
    };
    var cover = function (btn) {
      var v = programme(btn);
      if (player && player.destroy) { try { player.destroy(); } catch (x) {} }
      player = null; ready = false; nowVid = null; enable(false); setPlay(false);
      if (!v) { tb("play").disabled = true; return; }
      tb("play").disabled = false; nowEl.textContent = v.title;
      screen.innerHTML = '<button class="tv-start" type="button"><span class="tv-scan" aria-hidden="true"></span><span class="tv-cover" aria-hidden="true"></span><span class="tv-btn" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7L8 5Z"/></svg></span></button>';
      var st = screen.querySelector(".tv-start"); st.setAttribute("aria-label", "Play " + v.title);
      var im = document.createElement("img"); im.width = 960; im.height = 539; im.alt = v.title + ", on Jaemi TV";
      im.onerror = function () { im.onerror = null; im.src = btn.getAttribute("data-cover") || ""; };
      im.src = v.thumb || ("https://i.ytimg.com/vi/" + v.id + "/hqdefault.jpg");
      st.insertBefore(im, st.firstChild);
    };
    var tune = function (btn, autoplay) {
      document.querySelectorAll(".ch").forEach(function (b) { b.setAttribute("aria-pressed", String(b === btn)); });
      if (autoplay) { var v = programme(btn); if (v) { tb("play").disabled = false; play(v); return; } }
      cover(btn);
    };
    screen.addEventListener("click", function (ev) { if (ev.target.closest(".tv-start")) { var v = programme(onBtn()); if (v) play(v); } });
    tb("play").addEventListener("click", function () {
      if (!ready || !player) { var v = programme(onBtn()); if (v) play(v); return; }
      var st = player.getPlayerState(); if (st === 1 || st === 3) player.pauseVideo(); else player.playVideo();
    });
    tb("back").addEventListener("click", function () { if (ready) player.seekTo(Math.max(0, player.getCurrentTime() - 10), true); });
    tb("fwd").addEventListener("click", function () { if (ready) player.seekTo(player.getCurrentTime() + 10, true); });
    tb("mute").addEventListener("click", function () { if (!ready) return; if (player.isMuted()) { player.unMute(); tb("mute").textContent = "🔊"; tb("mute").setAttribute("aria-label", "Mute"); } else { player.mute(); tb("mute").textContent = "🔇"; tb("mute").setAttribute("aria-label", "Unmute"); } });
    tb("full").addEventListener("click", function () { if (document.fullscreenElement) { document.exitFullscreen(); return; } var r = screen.requestFullscreen || screen.webkitRequestFullscreen; if (r) r.call(screen); });
    document.querySelectorAll(".ch").forEach(function (b) { b.addEventListener("click", function () { tune(b, true); }); });
    // the channels' newest films go in front of the list by themselves (our own API; it leaves seasonal titles out).
    // No answer = the list in the page stays. Never changes a film the reader has started.
    if (window.IntersectionObserver && window.fetch) {
      var near = new IntersectionObserver(function (seen) {
        if (!seen.some(function (x) { return x.isIntersecting; })) return;
        near.disconnect();
        fetch("https://api.jaemispace.com/v1/videos", { credentials: "omit" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
          if (!d || !d.videos) return;
          document.querySelectorAll(".ch[data-key]").forEach(function (b) {
            var fresh = d.videos.filter(function (v) { return v.channel === b.getAttribute("data-key") && /^[\w-]{11}$/.test(v.id); }).slice(0, 6);
            if (!fresh.length) return;
            var ids = fresh.map(function (v) { return v.id; });
            b.setAttribute("data-videos", JSON.stringify(fresh.map(function (v) { return { id: v.id, title: v.title, thumb: v.thumb }; })
              .concat(liveVideos(b).filter(function (v) { return ids.indexOf(v.id) < 0; }))));
            if (b === onBtn() && !nowVid && !player) cover(b);
          });
        }).catch(function () {});
      }, { rootMargin: "600px" });
      near.observe(screen);
    }
    document.querySelectorAll("[data-tune]").forEach(function (a) {
      a.addEventListener("click", function (ev) {
        ev.preventDefault();
        var b = document.querySelector('.ch[data-ch="' + a.getAttribute("data-tune") + '"]');
        if (b) { tune(b, true); screen.scrollIntoView({ block: "center", behavior: "smooth" }); }
      });
    });
  }

  // 6b. films in the top promotions play right inside their slide (the reader stays on the page)
  document.addEventListener("click", function (ev) {
    var b = ev.target.closest && ev.target.closest("[data-play-yt]");
    if (!b) return;
    var id = b.getAttribute("data-play-yt");
    if (!/^[\w-]{11}$/.test(id)) return;
    ev.preventDefault();
    var slide = b.closest(".slide"), art = slide && slide.querySelector(".slide-art");
    if (!art) return;
    var f = document.createElement("iframe");
    f.src = "https://www.youtube-nocookie.com/embed/" + id + "?autoplay=1&rel=0&playsinline=1";
    f.title = b.getAttribute("data-title") || "Film";
    f.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen"; f.setAttribute("allowfullscreen", "");
    f.referrerPolicy = "strict-origin-when-cross-origin";
    var box = document.createElement("div"); box.className = "slide-player"; box.appendChild(f);
    art.innerHTML = ""; art.appendChild(box);
    document.dispatchEvent(new CustomEvent("jaemi:hold-promos"));
  });

  // 7. Jamcat, the robot cat: says hello, then chats from a short list of answers on the reader's device
  var jc = document.getElementById("jc");
  var jbtn = document.getElementById("jc-btn");
  if (jc) {
    var jb = document.getElementById("jc-btn"), chatBox = document.getElementById("jc-chat"), log = document.getElementById("jc-log"),
        bubble = document.getElementById("jc-bubble"), jform = document.getElementById("jc-form"), jin = document.getElementById("jc-input");
    var greeted = false;
    var brain = [
      [/life in the uk|citizenship|exam|test|educat|learn|course|lesson|class|teach|study|school|課程|學|教|考試/i, ["🎓 Jaemi Education is live in beta. Its first course teaches the Life in the UK test in 10 story lessons with practice questions, all free. It's study material only, not immigration advice.", [["Jaemi Education", "/education/"], ["Robot Academy", "/robots/academy/"]]]],
      [/robot|vacuum|mop|mower|lawn|pool|humanoid|dog|buy|price|cost|deal|機械人|機器人|買|價/i, ["🤖 The Jaemi Robot Guide compares robots with real prices from named shops where you live. Start with a buying guide or the robot finder.", [["Robot Guide", "/robots/"], ["Buying guides", "/robots/guides/"], ["Deals this week", "/robots/guides/robot-deals/"]]]],
      [/shop|store|order|deliver|商店|網店/i, ["🛍️ Jaemi Shop is coming soon. Until then, the Robot Guide shows where each robot costs least today.", [["Robot Guide", "/robots/"]]]],
      [/tv|video|watch|film|channel|youtube|電視|影片/i, ["📺 Jaemi TV has two channels: Mino AI News and Jamie's Jazz Rooms. Films play right here on the page.", [["Open Jaemi TV", "/#tv"]]]],
      [/jazz|music|relax|chill|bossa|cafe|café|爵士|音樂/i, ["🎷 Jamie's Jazz Rooms has jazz, bossa nova and café moods. Press play on Jaemi TV.", [["Jaemi TV", "/#tv"], ["Jamie's Jazz Rooms", "https://www.youtube.com/@JamiesJazzRooms"]]]],
      [/\bai\b|news|tech|mino|人工智能|新聞/i, ["🛰️ Mino AI News explains AI and robot news in under a minute.", [["Mino AI News", "https://www.youtube.com/@MinoAINews"]]]],
      [/contact|email|human|person|help|support|brand|partner|press|聯絡|幫/i, ["✉️ Email hello@jaemispace.com or use our contact form. A real person reads every message.", [["Contact us", "/contact/"], ["For brands and shops", "/robots/partners/"]]]],
      [/money|affiliate|commission|independent|trust|research/i, ["Some shop links are affiliate links: if you buy, the shop may pay us a small commission at no extra cost to you. We say where every fact came from.", [["How we research", "/robots/how-we-research/"], ["About us", "/about/"]]]],
      [/member|account|sign ?up|log ?in|register|會員|登入/i, ["A free Jaemi account is on its way for every Jaemi site. Meanwhile, Jaemi Education is free to use now.", [["Jaemi Education", "/education/"]]]],
      [/jaemi|재미|mean|name|意思/i, ["재미 (jaemi) means fun in Korean. That's our whole idea: making the future fun.", []]],
      [/who are you|what are you|are you (a )?(real|human|person|ai|bot)|你是誰|你係邊個/i, ["I'm Jamcat, the robot cat who looks after Jaemi Space. I'm not a person: right now I answer from a short list on your device.", []]],
      [/thank|cheers|謝|多謝|唔該/i, ["Any time. Purr-beep. 💜", []]],
      [/^(hi|hello|hey|yo|hiya|morning|你好|哈囉)/i, ["Hi! Ask me about robots, learning, Jaemi TV or how to reach us.", []]]
    ];
    // answers for newly launched courses come with the page (_home/launches.json) and are tried first
    try { brain = JSON.parse(jc.getAttribute("data-extra") || "[]").map(function (x) { return [new RegExp(x[0], "i"), x[1]]; }).concat(brain); } catch (x) {}
    var say = function (who, text, links) {
      var m = document.createElement("div"); m.className = "jm jm-" + who;
      var p = document.createElement("p"); p.textContent = text; m.appendChild(p);
      if (links && links.length) {
        var row = document.createElement("div"); row.className = "jm-links";
        links.forEach(function (l) { var a = document.createElement("a"); a.textContent = l[0]; a.href = l[1]; if (/^https?:/.test(l[1])) { a.target = "_blank"; a.rel = "noopener"; } else a.addEventListener("click", function () { close(); }); row.appendChild(a); });
        m.appendChild(row);
      }
      log.appendChild(m); log.scrollTop = log.scrollHeight;
    };
    var answer = function (q) {
      q = (q || "").trim().slice(0, 300); if (!q) return;
      say("you", q);
      var t = document.createElement("div"); t.className = "jm jm-bot jm-typing"; t.setAttribute("aria-label", "Jamcat is typing"); t.innerHTML = "<i></i><i></i><i></i>"; log.appendChild(t);
      var r = null; for (var i = 0; i < brain.length; i++) if (brain[i][0].test(q)) { r = brain[i][1]; break; }
      if (!r) r = ["I only know a few things so far. Try robots, learning, Jaemi TV, the shop or how to contact us.", [["Contact us", "/contact/"]]];
      setTimeout(function () { t.remove(); say("bot", r[0], r[1]); }, 500);
    };
    var open = function () {
      chatBox.hidden = false; jb.setAttribute("aria-expanded", "true"); bubble.hidden = true;
      if (!greeted) { greeted = true; say("bot", chatBox.getAttribute("data-intro"), []); }
      if (window.matchMedia && matchMedia("(pointer: fine)").matches) jin.focus(); else document.getElementById("jc-x").focus();
    };
    var close = function () { chatBox.hidden = true; jb.setAttribute("aria-expanded", "false"); jb.focus({ preventScroll: true }); };
    jb.addEventListener("click", function () { if (chatBox.hidden) open(); else close(); });
    document.getElementById("jc-x").addEventListener("click", close);
    document.addEventListener("keydown", function (ev) { if (ev.key === "Escape" && !chatBox.hidden) close(); });
    jform.addEventListener("submit", function (ev) { ev.preventDefault(); var v = jin.value; jin.value = ""; answer(v); });
    jc.querySelectorAll("[data-ask]").forEach(function (b) { b.addEventListener("click", function () { answer(b.getAttribute("data-ask")); }); });
    var seen = false; try { seen = sessionStorage.getItem("jc-hi") === "1"; } catch (x) {}
    if (window.matchMedia && !matchMedia("(min-width: 900px)").matches) seen = true; // phones: no pop-up bubble over the page
    if (!seen) setTimeout(function () { if (chatBox.hidden) { bubble.hidden = false; setTimeout(function () { bubble.hidden = true; }, 5000); } try { sessionStorage.setItem("jc-hi", "1"); } catch (x) {} }, 1800);
    bubble.addEventListener("click", open);
    // step aside over Jaemi TV and the footer, where the buttons are, unless the chat is open
    if ("IntersectionObserver" in window) {
      var busy = new Set();
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (en) { if (en.isIntersecting) busy.add(en.target); else busy.delete(en.target); });
        var away = busy.size > 0 && chatBox.hidden;
        jc.classList.toggle("is-away", away);

      }, { rootMargin: "0px 0px -25% 0px" });
      ["tv", "jc-avoid"].forEach(function () {});
      document.querySelectorAll("#tv .tvset, .foot, .cform").forEach(function (el) { io.observe(el); });
    }
  }

  // 4. contact form
  var form = document.querySelector("form.cform");
  if (!form) return;
  var params = new URLSearchParams(location.search);
  var pre = params.get("topic");
  if (pre) Array.prototype.forEach.call(form.topic.options, function (o) { if (o.value.toLowerCase() === pre.toLowerCase()) form.topic.value = o.value; });
  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var st = form.querySelector(".msg");
    st.className = "msg";
    var em = form.email.value.trim(), text = form.message.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { st.className = "msg err"; st.textContent = "Please check your email address."; form.email.focus(); return; }
    if (text.length < 3) { st.className = "msg err"; st.textContent = "Please write your message."; form.message.focus(); return; }
    if (!form.ok.checked) { st.className = "msg err"; st.textContent = "Please tick the box so we are allowed to reply."; form.ok.focus(); return; }
    var topic = form.topic.value;
    var body = {
      fields: [
        { objectTypeId: "0-1", name: "email", value: em },
        { objectTypeId: "0-1", name: "firstname", value: form.firstname.value.trim().slice(0, 60) },
        { objectTypeId: "0-1", name: "message", value: ("CONTACT (" + topic + ")\nPage: " + location.href.split("#")[0] + "\n\n" + text).slice(0, 4000) },
        { objectTypeId: "0-1", name: "signup_source", value: "contact form · " + topic }
      ],
      context: { pageUri: location.href.slice(0, 500), pageName: ("Contact: " + topic).slice(0, 200) },
      legalConsentOptions: { consent: { consentToProcess: true, text: "I agree to Jaemi Space Ltd storing my details to reply to this message." } }
    };
    var btn = form.querySelector("[type=submit]");
    btn.disabled = true; btn.textContent = "Sending…";
    fetch("https://api.hsforms.com/submissions/v3/integration/submit/" + form.getAttribute("data-hs-portal") + "/" + form.getAttribute("data-hs-form"), {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
    }).then(function (r) {
      if (!r.ok) throw new Error(String(r.status));
      form.querySelectorAll(".field,button").forEach(function (el) { el.hidden = true; });
      st.className = "msg ok";
      st.textContent = "Thank you, your message has been sent. We'll reply to " + em + " as soon as we can.";
      try { window.dataLayer && window.dataLayer.push({ event: "contact_form", topic: topic }); } catch (x) {}
    }).catch(function () {
      btn.disabled = false; btn.textContent = "Send message";
      st.className = "msg err";
      st.innerHTML = "Sorry, that didn't send. Please email us at <a href=\"mailto:hello@jaemispace.com\">hello@jaemispace.com</a>.";
    });
  });
})();
