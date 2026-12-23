/* Jaemi Pay client: use the one payment system from any Jaemi page.
   <script src="/assets/jaemi-pay.js"></script>, then:
     await JaemiPay.me()                         -> {signedIn, uid, email, courses:{b1:true}, all}
     await JaemiPay.has('b1')                     -> true / false
     await JaemiPay.catalog()                     -> [{product:'course_b1', name, price:'£19.99', courses:['b1']}]
     await JaemiPay.buy('course_b1', {lang:'zh'}) -> goes to Stripe Checkout (asks to sign in first if needed)
     await JaemiPay.content('b1', 'lessons-paid.json') -> the paid file, or throws {code:'not_purchased'|'sign_in'}
     Mock exam: await JaemiPay.mock.status('b1') -> /v1/mock/status JSON; await JaemiPay.mock.start('b1') -> {ok, mocks_left_today, ...}
       (runs the Turnstile robot check itself, shown only if Cloudflare needs a tap), then JaemiPay.post('/examiner/turn', ...)
       and JaemiPay.mock.tts(text, 'm'|'f', '-10%'|'0'|'+10%') -> Blob carry the mock pass automatically. JaemiPay.mock.end() drops it.
     await JaemiPay.enrol('b1')                   -> ONE sheet for sign-up, sign-in and enrol/pay (see below)
   Enrol sheet: shows the course and what it costs today (free beta, or the price). Signed in: one button.
   Not signed in: "Continue with Google" creates or opens the Jaemi Member account and enrols in the same step;
   "Use email" goes to the Jaemi Member page and enrols automatically on the way back. Free never touches Stripe;
   paid goes to Stripe Checkout (email filled in, Apple Pay / Google Pay) and comes back unlocked.
   Resolves {entitled:true, mode} when done; fires window "jaemipay" with {enrolled: course}.
   After Stripe sends the learner back (?paid=cs_...), the purchase is confirmed automatically
   and a "jaemipay" event fires on window with the new access. */
(() => {
  if (window.JaemiPay) return;
  const API = window.JAEMI_PAY_API || "https://api.jaemispace.com/v1";
  const FB = window.JFB || { apiKey: "AIzaSyCg6UO5-IkB3JoPZdxlchuX2e3ZYtotszQ", authDomain: "jaemi-member.firebaseapp.com", projectId: "jaemi-member", appId: "1:159629659551:web:37e4a38a59b7e61cfb41aa" };
  const G = "https://www.gstatic.com/firebasejs/10.12.2/";
  let authP = null, meCache = null;
  // Private tester link (?tester=…): remembered on this device and sent with each call; taken out of the address bar.
  const TKEY = "jpay_tester";
  try { const q = new URLSearchParams(location.search), tk = q.get("tester"); if (tk && /^[A-Za-z0-9_-]{20,100}$/.test(tk)) { localStorage.setItem(TKEY, tk); q.delete("tester"); history.replaceState(history.state, "", location.pathname + (q.toString() ? "?" + q : "") + location.hash); } } catch (e) {}
  const testerTok = () => { try { return localStorage.getItem(TKEY) || ""; } catch (e) { return ""; } };
  const MOCK = { pass: null, until: 0 };

  function auth() {
    if (!authP) authP = (async () => {
      const appM = await import(G + "firebase-app.js"), Au = await import(G + "firebase-auth.js");
      const app = appM.getApps().length ? appM.getApp() : appM.initializeApp(FB);
      const A = Au.getAuth(app);
      await new Promise((res) => { const off = Au.onAuthStateChanged(A, () => { off(); res(); }); });
      return A;
    })();
    return authP;
  }
  async function idToken() { const A = await auth(); return A.currentUser ? A.currentUser.getIdToken() : null; }
  async function call(path, opt = {}) {
    const t = opt.anon ? (opt.ifSignedIn ? await idToken().catch(() => null) : null) : await idToken();
    if (!opt.anon && !t) throw Object.assign(new Error("Please sign in to Jaemi Member."), { code: "sign_in", status: 401 });
    const h = { ...(opt.headers || {}) }; if (t) h.authorization = "Bearer " + t; if (opt.body) h["content-type"] = "application/json";
    if (testerTok() && /^\/(offer|enrol)/.test(path)) h["x-jaemi-tester"] = testerTok();
    if (MOCK.pass && /^\/(examiner|mock\/(tts|simli|cancel))/.test(path)) h["x-jaemi-mock-pass"] = MOCK.pass;
    const r = await fetch(API + path, { method: opt.method || "GET", headers: h, body: opt.body ? JSON.stringify(opt.body) : undefined });
    if (opt.raw && r.ok) return r;
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.message || "Request failed"), { code: j.error || "error", status: r.status });
    return j;
  }
  const ZH = () => /^zh/i.test(document.documentElement.lang || "");
  const T = (zh, en) => (ZH() ? zh : en);
  const HUB = { portal: "248125260", form: "a2d0239f-b6a8-4849-92c3-ec955369e215", sub: 4267655190 };
  // Same consent record as the Jaemi Member sign-up page (HubSpot), sent once per account.
  function hub(u, opt) {
    const k = "jm_hub_" + u.uid;
    try { if (localStorage.getItem(k)) return; localStorage.setItem(k, "1"); localStorage.setItem("jm_opt_" + u.uid, opt ? "1" : "0"); localStorage.setItem("jaemi_member", "1"); } catch (e) {}
    fetch("https://api.hsforms.com/submissions/v3/integration/submit/" + HUB.portal + "/" + HUB.form, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
      fields: [{ objectTypeId: "0-1", name: "email", value: u.email || "" }, { objectTypeId: "0-1", name: "firstname", value: (u.displayName || "").split(" ")[0] }],
      context: { pageUri: location.href.slice(0, 500), pageName: "Jaemi enrol" },
      legalConsentOptions: { consent: { consentToProcess: true, text: "I agree to Jaemi Space storing my details to run my Jaemi account. I confirm I am 18 or over, or a parent or guardian signing up for my child.", communications: [{ value: !!opt, subscriptionTypeId: HUB.sub, text: "Email me new courses and news from Jaemi" }] } } }) }).catch(() => {});
  }
  const signInURL = () => { const m = (window.JACCT && window.JACCT.member) || "/member/"; return m + "?next=" + encodeURIComponent(location.href) + "&return=" + encodeURIComponent(location.href) + "#login"; };

  const JaemiPay = {
    async me(fresh) {
      if (meCache && !fresh) return meCache;
      try { meCache = { signedIn: true, ...(await call("/me")) }; }
      catch (e) { if (e.code === "sign_in" || e.status === 401) return { signedIn: false, courses: {}, all: false }; throw e; }
      return meCache;
    },
    async has(course) { const m = await JaemiPay.me(); return !!(m.all || m.courses[course]); },
    async catalog() { return (await call("/catalog", { anon: true })).products; },
    async buy(product, o = {}) {
      if (!(await idToken())) { location.href = signInURL(); return; }
      const r = await call("/checkout", { method: "POST", body: { product, return: o.return || location.href, lang: o.lang } });
      if (r.already) { meCache = null; window.dispatchEvent(new CustomEvent("jaemipay", { detail: await JaemiPay.me(true) })); return r; }
      location.href = r.url;
    },
    async content(course, file, as = "json") {
      const r = await call("/content/" + encodeURIComponent(course) + "/" + file.split("/").map(encodeURIComponent).join("/"), { raw: true });
      return as === "json" ? r.json() : as === "text" ? r.text() : r.blob();
    },
    // Any signed-in API call, e.g. JaemiPay.post('/examiner/turn', {...})
    post(path, body) { return call(path, { method: "POST", body }); },
    // Signed-in POST that returns a Blob (e.g. examiner audio from /mock/tts).
    async postBlob(path, body) { return (await call(path, { method: "POST", body, raw: true })).blob(); },
    async signedIn() { return !!(await idToken()); },
    signInURL,
    offer(course) { return call("/offer/" + encodeURIComponent(course), { anon: true, ifSignedIn: true }); },
    enrol(course, o = {}) { return sheet(course, o); },
    mock: {
      status(course = "b1") { return call("/mock/status?course=" + encodeURIComponent(course)); },
      async start(course = "b1") {
        const st = await call("/mock/status?course=" + encodeURIComponent(course));
        const turnstile = st.robot_check && st.turnstile_site_key ? await robotCheck(st.turnstile_site_key) : undefined;
        const r = await call("/mock/start", { method: "POST", body: { course, turnstile } });
        MOCK.pass = r.mock_pass; MOCK.until = Date.parse(r.expires_at) || 0;
        return { ok: true, expires_at: r.expires_at, mocks_left_today: r.mocks_left_today, mocks_left_month: r.mocks_left_month };
      },
      active() { return !!MOCK.pass && Date.now() < MOCK.until; },
      async tts(text, voice = "m", rate = "0") { return (await call("/mock/tts", { method: "POST", body: { text, voice, rate }, raw: true })).blob(); },
      end() { MOCK.pass = null; MOCK.until = 0; },
      // Leaving a mock before any report: closes the pass; with 3 turns or fewer the mock is given back. keepalive so it survives the page closing.
      async cancel(course = "b1") {
        if (!MOCK.pass) return { ok: false };
        const pass = MOCK.pass; MOCK.pass = null; MOCK.until = 0;
        const t = await idToken().catch(() => null); if (!t) return { ok: false };
        const r = await fetch(API + "/mock/cancel", { method: "POST", keepalive: true, headers: { authorization: "Bearer " + t, "content-type": "application/json", "x-jaemi-mock-pass": pass }, body: JSON.stringify({ course }) }).catch(() => null);
        return r && r.ok ? r.json().catch(() => ({ ok: true })) : { ok: false };
      },
    },
  };

  // Cloudflare Turnstile: invisible unless Cloudflare needs a tap; then a small card appears with a way out.
  let tsP = null;
  function robotCheck(sitekey) {
    if (!tsP) tsP = new Promise((res, rej) => { const sc = document.createElement("script"); sc.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"; sc.async = true; sc.onload = () => res(window.turnstile); sc.onerror = () => { tsP = null; rej(Object.assign(new Error(T("機械人檢查載入唔到，請再試。", "The robot check couldn't load. Please try again.")), { code: "robot_check_needed" })); }; document.head.appendChild(sc); });
    return tsP.then((ts) => new Promise((res, rej) => {
      const wrap = document.createElement("div");
      wrap.style.cssText = "position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:2147483001;background:#fff;border-radius:12px;box-shadow:0 6px 30px rgba(0,0,0,.2);padding:0;max-width:calc(100vw - 24px)";
      const box = document.createElement("div"); wrap.appendChild(box); document.body.appendChild(wrap);
      const later = document.createElement("button"); later.type = "button"; later.textContent = T("遲啲先", "Not now");
      later.style.cssText = "display:none;margin:4px auto 8px;min-height:40px;border:0;background:none;color:#64748b;text-decoration:underline;font:15px system-ui;cursor:pointer";
      const done = (fn, v) => { try { ts.remove(id); } catch (e) {} wrap.remove(); fn(v); };
      later.onclick = () => done(rej, Object.assign(new Error(T("已取消。", "Cancelled.")), { code: "cancelled" })); wrap.appendChild(later);
      const id = ts.render(box, { sitekey, appearance: "interaction-only", language: ZH() ? "zh-tw" : "en",
        callback: (tok) => done(res, tok),
        "before-interactive-callback": () => { wrap.style.padding = "8px"; later.style.display = "block"; },
        "error-callback": () => done(rej, Object.assign(new Error(T("機械人檢查唔成功，請重新載入頁面。", "The robot check didn't pass. Please refresh the page.")), { code: "robot_check_failed" })),
        "timeout-callback": () => done(rej, Object.assign(new Error(T("機械人檢查逾時，請再試。", "The robot check timed out. Please try again.")), { code: "robot_check_needed" })) });
    }));
  }

  /* ---------- the enrol sheet: sign-up + sign-in + enrol/pay in one place ---------- */
  const CSS = `.jpe-veil{position:fixed;inset:0;background:rgba(15,23,42,.45);z-index:2147483000;display:flex;align-items:flex-end;justify-content:center}
@media(min-width:640px){.jpe-veil{align-items:center}}
.jpe{background:#fff;color:#0f172a;width:100%;max-width:440px;border-radius:18px 18px 0 0;padding:22px 20px calc(20px + env(safe-area-inset-bottom));font:16px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans HK",sans-serif;box-shadow:0 -8px 40px rgba(0,0,0,.18);max-height:92vh;overflow:auto;position:relative}
@media(min-width:640px){.jpe{border-radius:18px}}
.jpe h2{font-size:20px;margin:0 0 4px}.jpe .jpe-p{font-size:22px;font-weight:700;margin:10px 0 2px}.jpe .jpe-n{color:#475569;font-size:14px;margin:0 0 14px}
.jpe button.jpe-go{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;min-height:50px;border:0;border-radius:12px;background:#0f766e;color:#fff;font:600 17px/1 inherit;font-family:inherit;cursor:pointer;margin-top:8px}
.jpe button.jpe-g{background:#fff;color:#0f172a;border:1.5px solid #cbd5e1}.jpe button:disabled{opacity:.6;cursor:wait}
.jpe label{display:flex;gap:10px;align-items:flex-start;font-size:14px;margin:8px 0;color:#334155;cursor:pointer}.jpe label input{width:20px;height:20px;margin:0;flex:none}
.jpe .jpe-later{display:block;margin:14px auto 0;min-height:44px;padding:0 18px;border:0;background:none;color:#64748b;font:15px/1 inherit;font-family:inherit;text-decoration:underline;cursor:pointer}
.jpe .jpe-e{display:block;text-align:center;margin:14px 0 2px;color:#0f766e;font-weight:600;text-decoration:underline;font-size:15px}
.jpe .jpe-t{background:#fef3c7;color:#78350f;border:1.5px solid #f59e0b;border-radius:10px;padding:10px 12px;font-size:14px;font-weight:600;margin:10px 0}
.jpe .jpe-o{color:#0f766e;font-size:14px;font-weight:600;margin:0 0 6px}.jpe label.jpe-c{background:#f1f5f9;border-radius:10px;padding:10px 12px;margin:10px 0}.jpe label.jpe-c a{color:#0f766e}
.jpe .jpe-k{display:inline-block;margin:4px 0;background:none;border:0;padding:6px 0;color:#0f766e;text-decoration:underline;font:14px/1.3 inherit;font-family:inherit;cursor:pointer}.jpe input.jpe-ki{width:100%;box-sizing:border-box;min-height:44px;border:1.5px solid #cbd5e1;border-radius:10px;padding:0 12px;font:16px inherit;font-family:inherit;text-transform:uppercase}
.jpe .jpe-m{min-height:1.4em;font-size:14px;margin-top:10px;color:#b91c1c}.jpe .jpe-m.ok{color:#0f766e}.jpe .jpe-s{font-size:13px;color:#64748b;margin-top:12px;text-align:center}`;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const day = (iso) => new Date(iso).toLocaleDateString(ZH() ? "zh-HK" : "en-GB", { day: "numeric", month: "short", year: "numeric" });
  const PEND = "jpay_enrol";
  function preconnect() {
    for (const h of ["https://checkout.stripe.com", "https://js.stripe.com", "https://m.stripe.network"]) {
      if (document.querySelector('link[rel="preconnect"][href="' + h + '"]')) continue;
      const l = el("link"); l.rel = "preconnect"; l.href = h; l.crossOrigin = "anonymous"; document.head.appendChild(l);
    }
  }
  // A small status bar for the return from Stripe, so the learner always sees what is happening.
  function banner() {
    const b = el("div"); b.setAttribute("role", "status"); b.setAttribute("aria-live", "polite");
    b.style.cssText = "position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:2147483002;display:flex;align-items:center;gap:10px;max-width:calc(100vw - 24px);padding:12px 18px;border-radius:16px;background:#0f172a;color:#fff;font:600 15px/1.3 system-ui,-apple-system,'Segoe UI',Roboto,'Noto Sans HK',sans-serif;box-shadow:0 6px 30px rgba(0,0,0,.25)";
    const dot = el("span"); dot.style.cssText = "width:16px;height:16px;flex:none;border-radius:50%;border:2.5px solid rgba(255,255,255,.35);border-top-color:#5eead4;animation:jpe-spin .8s linear infinite";
    const t = el("span"); b.append(dot, t);
    if (!document.getElementById("jpe-spin")) { const st = el("style"); st.id = "jpe-spin"; st.textContent = "@keyframes jpe-spin{to{transform:rotate(360deg)}}"; document.head.appendChild(st); }
    const show = () => { if (!b.isConnected) (document.body || document.documentElement).appendChild(b); };
    if (document.body) show(); else document.addEventListener("DOMContentLoaded", show);
    return {
      say(text, kind) { t.textContent = text; dot.style.display = kind ? "none" : ""; b.style.background = kind === "ok" ? "#0f766e" : kind === "err" ? "#b91c1c" : "#0f172a"; },
      done(ms) { setTimeout(() => b.remove(), ms); },
    };
  }

  async function sheet(course, o) {
    if (!document.getElementById("jpe-css")) { const st = el("style"); st.id = "jpe-css"; st.textContent = CSS; document.head.appendChild(st); }
    const [off] = await Promise.all([JaemiPay.offer(course), JaemiPay.me()]); // both at once: the sheet opens sooner
    if (off.mode === "paid") preconnect(); // warm up the road to Stripe while the learner reads the sheet
    if (await JaemiPay.has(course) && !(off.mode === "paid" && (await JaemiPay.me()).beta && (await JaemiPay.me()).beta[course])) {
      // Testers on Stripe test mode can make their account "new" again, to see a test purchase open the course.
      if (!off.test || !window.confirm(T("測試帳戶：你已經有呢個課程。要唔要移除呢個帳戶嘅課程，再試一次測試付款？（唔會收錢）", "Test account: you already have this course. Remove it from this account so you can test buying it again? (No money is taken.)"))) return { entitled: true, already: true, mode: off.mode };
      await call("/uat/fresh", { method: "POST", body: { course } }); meCache = null;
    }
    return new Promise((resolve) => {
      const veil = el("div", "jpe-veil"), box = el("div", "jpe"), prev = document.activeElement;
      box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-label", off.name);
      const close = (v, fromBack) => { if (!veil.isConnected) return; window.removeEventListener("popstate", onBack); if (!fromBack && !(v && v.redirect)) try { if (history.state && history.state.jpe) history.back(); } catch (e) {} veil.remove(); document.removeEventListener("keydown", esc); if (prev && prev.focus) prev.focus(); resolve(v || { entitled: false, cancelled: true }); };
      const esc = (e) => { if (e.key === "Escape") close(); };
      document.addEventListener("keydown", esc); veil.addEventListener("click", (e) => { if (e.target === veil) close(); });
      box.append(el("h2", "", off.name));
      // The way out: a quiet "Not now" at the bottom, always there; Esc, a tap outside and the Back button also close.
      const later = el("button", "jpe-later", T("遲啲先", "Not now")); later.type = "button"; later.addEventListener("click", () => close());
      try { history.pushState({ jpe: 1 }, ""); } catch (e) {}
      const onBack = () => close(null, true); window.addEventListener("popstate", onBack);
      if (off.mode === "free_beta") { box.append(el("div", "jpe-p", T("今日 £0（測試期免費）", "£0 today (free beta)")), el("p", "jpe-n", T("免費至 " + day(off.beta_until) + "。唔使信用卡。", "Free until " + day(off.beta_until) + ". No card needed."))); }
      let tick = null, code = null;
      if (off.mode === "paid") {
        if (off.test) box.append(el("div", "jpe-t", T(off.test_note_zh || "測試：唔會真係收錢。", off.test_note || "TEST: no money is taken.")));
        box.append(el("div", "jpe-p", off.price || ""));
        if (off.offer_note) box.append(el("p", "jpe-o", T(off.offer_note_zh || off.offer_note, off.offer_note)));
        box.append(el("p", "jpe-n", T("一次過付款，永久擁有。安全付款由 Stripe 處理（可用 Apple Pay / Google Pay）。", "One-off payment, yours to keep. Secure checkout by Stripe (Apple Pay / Google Pay).")));
        if (off.consent) {
          // The buyer's express request + acknowledgement (UK CCR 2013 reg. 37), ticked here before paying.
          tick = el("input"); tick.type = "checkbox";
          const words = T(off.consent.text_zh || off.consent.text, off.consent.text), span = el("span"), lab = el("label", "jpe-c");
          let last = 0; words.replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g, (m0, txt, url, at) => { span.append(words.slice(last, at)); const a = el("a", "", txt); a.href = url; a.target = "_blank"; a.rel = "noopener"; span.append(a); last = at + m0.length; return m0; });
          span.append(words.slice(last)); lab.append(tick, span); box.append(lab);
        }
        const kb = el("button", "jpe-k", T("有禮物碼或優惠碼？", "Have a gift or promo code?")); kb.type = "button";
        kb.addEventListener("click", () => { code = el("input", "jpe-ki"); code.placeholder = T("輸入代碼", "Type the code"); code.autocomplete = "off"; code.setAttribute("aria-label", T("代碼", "Code")); kb.replaceWith(code); code.focus(); });
        box.append(kb);
      }
      else { box.append(el("p", "jpe-n", T("暫時未開放報名。", "Enrolment is closed right now."))); }
      const msg = el("div", "jpe-m"); msg.setAttribute("role", "status");
      const say = (t, ok) => { msg.textContent = t; msg.className = "jpe-m" + (ok ? " ok" : ""); };
      const goLabel = off.mode === "free_beta" ? T("免費報名", "Enrol free") : T("付款並開始", "Pay and start");
      const extra = () => (off.mode === "paid" ? { ...(tick ? { consent: tick.checked ? off.consent.version : "" } : {}), ...(code && code.value.trim() ? { code: code.value.trim() } : {}) } : {});
      const tickOk = () => { if (!tick || tick.checked) return true; say(T("請先剔選上面同意嗰格。", "Please tick the box above first.")); tick.focus(); return false; };
      async function proceed(btn) {
        if (!tickOk()) { btn.disabled = false; return; }
        btn.disabled = true; say(off.mode === "paid" ? T("打開緊安全付款頁…", "Opening secure payment…") : T("處理緊…", "One moment…"), true);
        try {
          const r = await call("/enrol", { method: "POST", body: { course, return: o.return || location.href, lang: o.lang || (ZH() ? "zh" : "en"), ...extra() } });
          try { localStorage.removeItem(PEND); } catch (e) {}
          if (r.checkout_url) { window.removeEventListener("popstate", onBack); location.href = r.checkout_url; return; }
          meCache = null; const m = await JaemiPay.me(true);
          window.dispatchEvent(new CustomEvent("jaemipay", { detail: { ...m, enrolled: course } }));
          say(T("報名咗！", "You're in!"), true); setTimeout(() => close({ entitled: true, mode: r.mode, until: r.until || null }), 700);
        } catch (e) {
          btn.disabled = false;
          say(e.code === "verify_email" ? T("請先喺 email 撳確認連結，然後再試。", "Please confirm your email (check your inbox), then try again.") : e.message || T("出咗少少問題，請再試。", "Something went wrong. Please try again."));
        }
      }
      (async () => {
        if (off.mode === "closed") { box.append(msg, later); return; }
        const A = await auth(), u = A.currentUser;
        if (u) {
          const b = el("button", "jpe-go", goLabel); b.addEventListener("click", () => proceed(b));
          box.append(el("p", "jpe-n", T("已登入：", "Signed in as ") + (u.email || "")), b, msg, later); b.focus(); return;
        }
        const age = el("input"); age.type = "checkbox"; const l1 = el("label"); l1.append(age, el("span", "", T("我 18 歲或以上，或者係幫子女登記嘅家長／監護人。", "I'm 18 or over, or a parent or guardian signing up my child.")));
        const opt = el("input"); opt.type = "checkbox"; const l2 = el("label"); l2.append(opt, el("span", "", T("Email 新課程同消息畀我（可以隨時取消）", "Email me new courses and news (you can stop any time)")));
        const g = el("button", "jpe-go jpe-g", T("用 Google 繼續", "Continue with Google"));
        const mail = el("a", "jpe-e", T("用 email 登記或登入", "Use email instead"));
        mail.href = signInURL();
        mail.addEventListener("click", (e) => { if (!tickOk()) { e.preventDefault(); return; } if (!age.checked) { e.preventDefault(); say(T("請先剔 18 歲或家長嗰格。", "Please tick the 18+ or parent box first.")); age.focus(); return; } try { localStorage.setItem(PEND, JSON.stringify({ course, at: Date.now(), ...extra(), lang: o.lang })); } catch (x) {} });
        g.addEventListener("click", async () => {
          if (!tickOk()) return;
          if (!age.checked) { say(T("請先剔 18 歲或家長嗰格。", "Please tick the 18+ or parent box first.")); age.focus(); return; }
          g.disabled = true;
          try {
            const Au = await import(G + "firebase-auth.js"), pr = new Au.GoogleAuthProvider(); pr.setCustomParameters({ prompt: "select_account" });
            const c = await Au.signInWithPopup(A, pr);
            hub(c.user, opt.checked); meCache = null;
            await proceed(g); // straight on: no second tap
          } catch (e) {
            g.disabled = false;
            if (!/popup-closed|cancelled-popup/.test(e.code || "")) say(/popup-blocked/.test(e.code || "") ? T("瀏覽器擋咗登入視窗，請容許彈出視窗再試，或者用 email。", "Your browser blocked the sign-in window. Allow pop-ups, or use email instead.") : T("登入唔到，請再試或者用 email。", "Couldn't sign in. Try again or use email instead."));
          }
        });
        box.append(l1, l2, g, mail, msg, el("p", "jpe-s", T("同一個 Jaemi Member 帳戶，適用於所有 Jaemi 網站。", "One Jaemi Member account for every Jaemi site.")), later);
        g.focus();
      })().catch(() => say(T("暫時連唔到，請稍後再試。", "Can't connect right now. Please try again shortly.")));
      veil.appendChild(box); document.body.appendChild(veil);
    });
  }
  window.JaemiPay = JaemiPay;

  // Back from Stripe: confirm the purchase, tidy the address bar, tell the page.
  const sid = new URLSearchParams(location.search).get("paid");
  if (sid && /^cs_/.test(sid)) {
    const bar = banner();
    bar.say(T("確認緊你嘅付款…", "Confirming your payment…"));
    JaemiPay.ready = (async () => {
      const u = new URL(location.href); u.searchParams.delete("paid"); history.replaceState(null, "", u.pathname + u.search + u.hash);
      try {
        // We ask Stripe directly (no waiting for the webhook). Card and wallet payments are paid at once;
        // a slower method can still be "processing", so ask again a few times before giving up.
        let r, tries = 0;
        for (;;) {
          r = await call("/confirm", { method: "POST", body: { session: sid } });
          if (r.paid || ++tries >= 8) break;
          bar.say(T("Stripe 仲處理緊付款，請等等…", "Stripe is still processing the payment…"));
          await new Promise((ok) => setTimeout(ok, 1500));
        }
        if (r.paid) {
          // /confirm already returns the account, so no second request is needed.
          const { paid, ...m } = r; meCache = { signedIn: true, ...m };
          bar.say(T("付款完成，課程已經解鎖！", "Payment done. Your course is unlocked!"), "ok"); bar.done(3500);
          window.dispatchEvent(new CustomEvent("jaemipay", { detail: { ...meCache, justPaid: true } }));
        } else {
          bar.say(T("付款仲處理緊。完成後課程會自動解鎖。", "Your payment is still processing. The course unlocks by itself when it's done."), "err"); bar.done(9000);
          window.dispatchEvent(new CustomEvent("jaemipay", { detail: { justPaid: false, pending: true } }));
        }
      } catch (e) {
        bar.say(T("暫時確認唔到付款。請重新載入頁面；如果已經扣款，課程會自動解鎖。", "Couldn't confirm the payment yet. Please reload the page; if you were charged, the course unlocks by itself."), "err"); bar.done(10000);
        window.dispatchEvent(new CustomEvent("jaemipay", { detail: { error: e.code || "error" } }));
      }
    })();
  } else JaemiPay.ready = (async () => {
    // Back from the Jaemi Member page after "Use email": finish the enrol without another tap.
    let p = null; try { p = JSON.parse(localStorage.getItem(PEND) || "null"); } catch (e) {}
    if (!p || !p.course || Date.now() - p.at > 86400000) return;
    if (!(await idToken())) return;
    try {
      const r = await call("/enrol", { method: "POST", body: { course: p.course, return: location.href, ...(p.consent !== undefined ? { consent: p.consent } : {}), ...(p.code ? { code: p.code } : {}), ...(p.lang ? { lang: p.lang } : {}) } });
      try { localStorage.removeItem(PEND); } catch (e) {}
      if (r.checkout_url) { location.href = r.checkout_url; return; }
      meCache = null; window.dispatchEvent(new CustomEvent("jaemipay", { detail: { ...(await JaemiPay.me(true)), enrolled: p.course } }));
    } catch (e) {
      if (e.code !== "verify_email") try { localStorage.removeItem(PEND); } catch (x) {}
      if (e.code === "consent_needed" || e.code === "bad_code") JaemiPay.enrol(p.course, { lang: p.lang }); // show the sheet again to fix it
    }
  })();
})();
