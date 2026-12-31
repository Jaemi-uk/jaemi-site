/* Jaemi Member · My courses
   What am I studying, how far am I, what's next.
   Reads each course's progress from the member's account (Firestore members/{uid}/progress/{course})
   merged with this browser's saved progress (same keys the courses use), so it also works before log in.
   A course shows here only if it is public (live) or the member has already started it.
   Courses can add  summary:{pct,done,total,next:{href,en,zh},at}  to their progress doc; it wins over the built-in count. */
(async function () {
  "use strict";
  const ZH = /^zh/i.test(document.documentElement.lang), T = (z, e) => (ZH ? z : e);
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const ls = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } };
  const app = $("#mc");
  const memberHome = ZH ? "/member/zh/" : "/member/";
  const here = location.href.split("#")[0];
  const loginURL = memberHome + "?next=" + encodeURIComponent(here) + "&return=" + encodeURIComponent(here) + "#login";
  const when = (t) => { if (!t) return ""; const d = new Date(t); return isNaN(d) ? "" : d.toLocaleDateString(ZH ? "zh-HK" : "en-GB", { day: "numeric", month: "short" }); };

  /* ---------- Course definitions ---------- */
  const LITUK = [[1, "價值觀同英國係乜", "Values and what the UK is"], [2, "石器時代到 1066", "Early Britain to 1066"], [3, "中世紀到都鐸", "Middle Ages and the Tudors"], [4, "斯圖亞特到大不列顛", "The Stuarts to Great Britain"], [5, "工業、帝國同維多利亞", "Industry, Empire and Victoria"], [6, "20 世紀到今日", "The 20th century to today"], [7, "人口、宗教同節日", "People, religion and festivals"], [8, "運動、藝術、食物同名勝", "Sport, arts, food and places"], [9, "國會、選舉同政府", "Parliament, elections and government"], [10, "法律、稅務同社區生活", "Law, tax and community life"]];
  const COURSES = [
    {
      id: "lituk", live: true, icon: "🇬🇧",
      name: T("Life in the UK 入籍試", "Life in the UK test"),
      blurb: T("10 堂故事課，每堂有小測。第 1–2 堂免費，免費登記解鎖其餘課堂。", "10 story lessons with a quiz each. Lessons 1–2 are free; a free account unlocks the rest."),
      home: ZH ? "/education/zh/life-in-the-uk/" : "/education/life-in-the-uk/",
      local: () => ({ p: ls("lituk10") || {}, r: ls("lituk10_rev") || {}, l: ls("lituk10_last") }),
      merge(loc, rem) {
        const best = (a, b) => !a ? b : !b ? a : ((b.s / b.n) > (a.s / a.n) ? b : a);
        const p = Object.assign({}, loc.p);
        Object.keys((rem && rem.p) || {}).forEach((k) => { p[k] = best(p[k], rem.p[k]); });
        const r = Object.assign({}, (rem && rem.r) || {}, loc.r);
        const rl = rem && rem.l, l = rl && (!loc.l || (rl.at || 0) > (loc.l.at || 0)) ? rl : loc.l;
        return { p, r, l, summary: rem && rem.summary };
      },
      started: (d) => Object.keys(d.p).length > 0 || Object.keys(d.r).length > 0,
      view(d) {
        const done = LITUK.filter(([id]) => d.p[id]);
        let nx = LITUK.find(([id]) => !d.p[id]), resume = null;
        const lm = d.l && /^#lesson-(\d+)$/.exec(d.l.h || "");
        if (lm && !d.p[+lm[1]]) { const hit = LITUK.find(([id]) => id === +lm[1]); if (hit) { nx = hit; resume = { h: d.l.h, f: d.l.f || 0 }; } }
        const last = done.map(([id, z, e]) => Object.assign({ id, title: T(z, e) }, d.p[id])).sort((a, b) => (b.t || 0) - (a.t || 0))[0];
        const now = Date.now(), dueN = Object.values(d.r).filter((v) => v && v.next && v.next <= now).length;
        return {
          pct: Math.round(done.length / LITUK.length * 100), done: done.length, total: LITUK.length, unit: T("堂", "lessons"),
          next: nx ? { href: this.home + "#lesson-" + nx[0], resume, label: (resume && resume.f > .03 ? T("由上次停低嘅位置繼續（約 " + Math.round(resume.f * 100) + "%）· ", "Pick up where you stopped (about " + Math.round(resume.f * 100) + "% through) · ") : "") + T("第 " + nx[0] + " 堂：" + nx[1], "Lesson " + nx[0] + ": " + nx[2]) } : null,
          result: last ? T("最近合格：第 " + last.id + " 堂小測 " + last.s + "/" + last.n + "（" + Math.round(last.s / last.n * 100) + "%）", "Last quiz passed: Lesson " + last.id + ", " + last.s + "/" + last.n + " (" + Math.round(last.s / last.n * 100) + "%)") + (last.t ? " · " + when(last.t) : "") : "",
          practise: dueN ? { href: this.home, label: T("今日有 " + dueN + " 條溫習題", dueN + " review question" + (dueN > 1 ? "s" : "") + " due today") } : null,
          at: Math.max((last && last.t) || 0, (d.l && d.l.at) || 0)
        };
      }
    },
    {
      id: "b1", live: false, icon: "🗣️",
      name: T("英國 B1 英語口試", "UK B1 English speaking test"),
      blurb: T("Trinity GESE Grade 5：考試介紹、12 課開口練習、模擬試。", "Trinity GESE Grade 5: the exam explained, 12 speaking lessons and mock tests."),
      home: ZH ? "/education/zh/uk-b1-speaking/" : "/education/uk-b1-speaking/",
      local: () => ls("jb1_prog"),
      merge(loc, rem) {
        const a = loc || {}, b = rem || {};
        const lessons = Object.assign({}, a.lessons || {});
        Object.entries(b.lessons || {}).forEach(([id, r]) => { const l = lessons[id]; lessons[id] = !l ? r : Object.assign({}, l, (r.at || 0) > (l.at || 0) ? r : {}, { best: Math.max(l.best ?? -1, r.best ?? -1) >= 0 ? Math.max(l.best ?? -1, r.best ?? -1) : undefined }); });
        const mocks = [...(a.mocks || []), ...(b.mocks || [])].filter((m, i, all) => all.findIndex((x) => (x.at || x.t) === (m.at || m.t) && x.score === m.score) === i).sort((x, y) => (x.at || x.t || 0) - (y.at || y.t || 0));
        const topic = (b.topic && (!a.topic || b.topic.best > a.topic.best)) ? b.topic : a.topic;
        return { lessons, mocks, topic, last: a.last || b.last, summary: b.summary || a.summary };
      },
      started: (d) => Object.keys(d.lessons).length > 0 || d.mocks.length > 0 || !!d.topic,
      view(d) {
        /* Same rules as the course page (lab/b1-speak lessonDone + mockDone, Jamie 30 Dec 07:56): a lesson counts only when it is
           passed, and the mock step only when a complete spoken mock was saved. The saved summary is not trusted for the count,
           because older course pages counted any mock. Links always go to the public course page in the viewer's language. */
        const L = window.LESSONS || [];
        const name = (l) => l ? (ZH ? (l.zh || l.t) : (l.t || l.zh)) : "";
        const passed = (id) => { const r = d.lessons[id]; return !!(r && r.v === 2 && r.passed === true); };
        // Jamie 30 Dec 10:05: an old record counts only with a positively known completed verdict and no flag against it.
        const mockDone = (m) => { if (!m || typeof m !== "object") return false; const clean = !m.stopped && !m.typed && !m.silent && !m.reading; if (typeof m.completed === "boolean") return m.completed === true && clean; return typeof m.verdict === "string" && /^(checked|ready|near|notyet)$/.test(m.verdict) && clean; };
        const ids = L.length ? L.map((l) => l.id) : ["l1", "l2", "l3", "l4", "l5", "l6", "c1", "c2", "c3", "c4", "c5", "c6"];
        const lessonN = ids.filter(passed).length, mockOK = d.mocks.some(mockDone);
        const total = ids.length + 2, done = lessonN + (d.topic ? 1 : 0) + (mockOK ? 1 : 0);
        const resume = d.last && d.lessons[d.last.id] && d.lessons[d.last.id].resume && !passed(d.last.id) ? L.find((l) => l.id === d.last.id) : null;
        const nxl = resume || L.find((l) => !passed(l.id));
        const next = nxl ? { href: this.home + "#" + nxl.id, label: (resume ? T("繼續：", "Carry on: ") : "") + name(nxl) }
          : !L.length && lessonN < ids.length ? { href: this.home, label: T("繼續課程", "Carry on with the course") }
          : !d.topic ? { href: this.home + "#topic", label: T("Topic 環節練習", "Topic phase practice") }
          : !mockOK ? { href: this.home + "#mock", label: T("做一次完整模擬試", "Take a full mock test") } : null;
        const m = d.mocks[d.mocks.length - 1];
        const scored = L.filter((l) => d.lessons[l.id] && typeof d.lessons[l.id].best === "number");
        const weak = scored.filter((l) => d.lessons[l.id].best < 70).sort((x, y) => d.lessons[x.id].best - d.lessons[y.id].best)[0];
        const pct = Math.round(done / total * 100);
        return {
          pct, done, total, unit: T("步", "steps"), next: done >= total ? null : next,
          result: m ? T("最近模擬試：" + (mockDone(m) ? "完成" : "未完成"), "Latest mock: " + (mockDone(m) ? "completed" : "not finished")) + ((m.at || m.t) ? " · " + when(m.at || m.t) : "") : "",
          practise: weak ? { href: this.home + "#" + weak.id, label: T("要再練：" + name(weak) + "（最好 " + d.lessons[weak.id].best + "%）", "Practise again: " + name(weak) + " (best " + d.lessons[weak.id].best + "%)") } : null,
          at: Math.max(0, ...Object.values(d.lessons).map((r) => r.at || 0), ...(d.mocks.map((x) => x.at || x.t || 0)))
        };
      }
    },
    {
      id: "driving", live: false, icon: "🚗",
      name: T("英國駕駛理論試", "UK driving theory test"),
      blurb: T("Jamcat 學車記：故事、危險感知練習同模擬試。", "Jamcat learns to drive: story episodes, hazard drills and a mock test."),
      home: "/lab/driving/",
      local: () => ls("jcd_prog"),
      merge(loc, rem) {
        const a = loc || {}, b = rem || {}, eps = Object.assign({}, a.eps || {});
        Object.entries(b.eps || {}).forEach(([k, r]) => { const l = eps[k]; eps[k] = !l || (r.at || 0) > (l.at || 0) ? r : l; });
        const newer = (x, y) => (x && (!y || (x.at || 0) >= (y.at || 0))) ? x : y;
        return { eps, summary: newer(b.summary, a.summary), last: newer(b.last, a.last) };
      },
      started: (d) => Object.keys(d.eps).length > 0 || !!(d.summary && d.summary.done),
      view(d) {
        const total = (d.summary && d.summary.total) || 3;
        const done = Object.values(d.eps).filter((e) => e && e.q && e.q[2] && e.q[0] >= e.q[2]).length;
        let pct = Math.round(done / total * 100), doneN = done, next = { href: this.home, label: T("下一集", "Next episode") };
        const s = d.summary;
        if (s && typeof s.pct === "number") { pct = Math.max(0, Math.min(100, Math.round(s.pct))); doneN = s.done != null ? s.done : done; }
        if (s && s.next && s.next.href) next = { href: s.next.href, label: ZH ? (s.next.zh || s.next.en) : (s.next.en || s.next.zh) };
        const lastEp = Object.entries(d.eps).filter(([, e]) => e && e.q && e.q[0]).sort((x, y) => (y[1].at || 0) - (x[1].at || 0))[0];
        const res = lastEp ? T("最近小測：第 " + (+lastEp[0] + 1) + " 集 " + lastEp[1].q[1] + "/" + lastEp[1].q[2], "Latest quiz: Episode " + (+lastEp[0] + 1) + ", " + lastEp[1].q[1] + "/" + lastEp[1].q[2]) + (lastEp[1].at ? " · " + when(lastEp[1].at) : "") : "";
        return { pct, done: doneN, total, unit: T("集", "episodes"), next: pct >= 100 ? null : next, result: res, practise: null,
          at: Math.max((s && s.at) || 0, ...Object.values(d.eps).map((e) => (e && e.at) || 0)) };
      }
    }
  ];

  /* ---------- Render ---------- */
  function card(c, v) {
    const btn = v.next ? (v.done ? T("繼續", "Continue") : T("開始", "Start")) : T("溫習", "Revise");
    return `<article class="mc-card${v.pct >= 100 ? " fin" : ""}">
      <div class="mc-hd"><span class="mc-ic" aria-hidden="true">${c.icon}</span><div><h3>${esc(c.name)}</h3>
      <p class="mc-sub">${esc(T("完成 " + v.done + " / " + v.total + " " + v.unit, v.done + " of " + v.total + " " + v.unit + " done"))}</p></div>
      <b class="mc-pct">${v.pct}%</b></div>
      <div class="mc-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${v.pct}" aria-label="${esc(c.name)}"><i style="width:${v.pct}%"></i></div>
      ${v.next ? `<p class="mc-next"><span>${esc(T("下一步", "Next"))}</span> ${esc(v.next.label)}</p>` : `<p class="mc-next done">🎉 ${esc(T("你完成咗成個課程！隨時返嚟溫習。", "You've finished this course. Come back any time to revise."))}</p>`}
      ${v.result ? `<p class="mc-res">📊 ${esc(v.result)}</p>` : ""}
      ${v.practise ? `<p class="mc-res">🎯 <a href="${esc(v.practise.href)}">${esc(v.practise.label)}</a></p>` : ""}
      <div class="mc-act"><a class="mc-go" href="${esc(v.next ? v.next.href : c.home)}"${v.next && v.next.resume ? ` data-resume='${esc(JSON.stringify(v.next.resume))}'` : ""}>${btn} ▶</a><a class="mc-home" href="${esc(c.home)}">${esc(T("課程主頁", "Course home"))}</a></div>
    </article>`;
  }
  function tryCard(c) {
    return `<article class="mc-card try"><div class="mc-hd"><span class="mc-ic" aria-hidden="true">${c.icon}</span><div><h3>${esc(c.name)}</h3><p class="mc-sub">${esc(c.blurb)}</p></div></div>
      <div class="mc-act"><a class="mc-go" href="${esc(c.home)}">${esc(T("免費開始", "Start free"))} ▶</a></div></article>`;
  }
  function render(state) {
    const rows = COURSES.map((c) => {
      const d = c.merge(c.local(), state.remote[c.id]);
      return { c, d, on: c.started(d) };
    });
    const started = rows.filter((r) => r.on).map((r) => Object.assign(r, { v: r.c.view(r.d) })).sort((a, b) => (b.v.at || 0) - (a.v.at || 0));
    const active = started.filter((r) => r.v.pct < 100), fin = started.filter((r) => r.v.pct >= 100);
    const fresh = rows.filter((r) => !r.on && r.c.live);
    let h = "";
    if (state.user === null) {
      h += `<div class="mc-note">🔐 ${esc(T("登入之後，你喺手機、平板同電腦嘅進度都會喺度見到。", "Log in to see your progress from your phone, tablet and computer in one place."))} <a class="mc-go sm" href="${esc(loginURL)}">${esc(T("登入", "Log in"))}</a></div>`;
    }
    if (active.length) h += `<h2>${esc(T("學緊", "In progress"))}</h2><div class="mc-grid">${active.map((r) => card(r.c, r.v)).join("")}</div>`;
    if (!started.length) {
      h += `<div class="mc-empty"><svg aria-hidden="true"><use href="#jamcat"/></svg><div><h2>${esc(T("你仲未開始任何課程", "You haven't started a course yet"))}</h2><p>${esc(T("揀一個課程，免費試第一堂。你嘅進度會自動儲喺呢度。", "Pick a course and try the first lesson free. Your progress is saved here automatically."))}</p></div></div>`;
    }
    if (fresh.length) h += `<h2>${esc(started.length ? T("再學多樣嘢", "Start another course") : T("可以即刻免費開始", "Start free now"))}</h2><div class="mc-grid">${fresh.map((r) => tryCard(r.c)).join("")}</div>`;
    if (fin.length) h += `<h2>${esc(T("已完成", "Completed"))}</h2><div class="mc-grid">${fin.map((r) => card(r.c, r.v)).join("")}</div>`;
    h += `<p class="mc-more"><a href="${ZH ? "/education/zh/topics/" : "/education/topics/"}">🧭 ${esc(T("去知識庫睇更多免費指南", "More free guides in the Knowledge hub"))}</a></p>`;
    app.innerHTML = h;
    app.setAttribute("aria-busy", "false");
  }

  /* Continue = straight back to the place inside the lesson (the course page restores the scroll position). */
  app.addEventListener("click", (e) => { const a = e.target.closest && e.target.closest("a[data-resume]"); if (!a) return; try { sessionStorage.setItem("jx_resume", a.getAttribute("data-resume")); } catch (x) {} });

  /* ---------- Load ---------- */
  const state = { user: undefined, remote: {} };
  render(Object.assign({}, state, { user: undefined }));
  if (!window.JFB) { state.user = null; render(state); return; }
  try {
    const G = "https://www.gstatic.com/firebasejs/10.12.2/";
    const AM = await import(G + "firebase-app.js"), Au = await import(G + "firebase-auth.js"), Fs = await import(G + "firebase-firestore.js");
    const a0 = AM.getApps().length ? AM.getApp() : AM.initializeApp(window.JFB);
    const A = Au.getAuth(a0), D = Fs.getFirestore(a0);
    Au.onAuthStateChanged(A, async (u) => {
      if (!u) { state.user = null; state.remote = {}; render(state); return; }
      state.user = u;
      const got = await Promise.all(COURSES.map((c) => Fs.getDoc(Fs.doc(D, "members", u.uid, "progress", c.id)).then((s) => s.exists() ? s.data() : null).catch(() => null)));
      COURSES.forEach((c, i) => { state.remote[c.id] = got[i]; });
      render(state);
    });
  } catch (e) { state.user = null; render(state); }
})();
