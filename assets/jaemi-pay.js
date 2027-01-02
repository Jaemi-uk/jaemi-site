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
  let authP = null, meCache = null, curUid; // curUid: the signed-in account as last seen (null = signed out, undefined = not known yet)
  // Private tester link (?tester=…): remembered on this device and sent with each call; taken out of the address bar.
  const TKEY = "jpay_tester";
  try { const q = new URLSearchParams(location.search), tk = q.get("tester"); if (tk && /^[A-Za-z0-9_-]{20,100}$/.test(tk)) { localStorage.setItem(TKEY, tk); q.delete("tester"); history.replaceState(history.state, "", location.pathname + (q.toString() ? "?" + q : "") + location.hash); } } catch (e) {}
  // ?tester=off ends test mode on this device: forgets the tester link, the "places gone" view and anything pending.
  try { const q = new URLSearchParams(location.search); if (q.get("tester") === "off") { ["jpay_tester", "jpay_enrol"].forEach((k) => localStorage.removeItem(k)); sessionStorage.removeItem("jpay_test_gone"); q.delete("tester"); history.replaceState(history.state, "", location.pathname + (q.toString() ? "?" + q : "") + location.hash); } } catch (e) {}
  const testerTok = () => { try { return localStorage.getItem(TKEY) || ""; } catch (e) { return ""; } };
  // Test only: ?places=gone (with the tester link) shows the "free places have gone" view; ?places=open goes back.
  try { const q = new URLSearchParams(location.search), pv = q.get("places"); if (pv === "gone" || pv === "open") { pv === "gone" ? sessionStorage.setItem("jpay_test_gone", "1") : sessionStorage.removeItem("jpay_test_gone"); q.delete("places"); history.replaceState(history.state, "", location.pathname + (q.toString() ? "?" + q : "") + location.hash); } } catch (e) {}
  const testGone = () => { try { return sessionStorage.getItem("jpay_test_gone") === "1"; } catch (e) { return false; } };
  // The mock pass, also kept in this tab's sessionStorage (B1 thread, Jamie 19:59), so that after a reload a failed marking
  // can be tried again. Same tab only; cleared by end() and cancel(); ignored once expired or if another account is signed in.
  const MOCK = { pass: null, until: 0, uid: null, part: null }, MKEY = "jp_mock";
  let startSeq = 0, startPend = null; // the Start still waiting for its answer (its id is reused by the next press)
  const mockSave = () => { try { if (MOCK.pass) sessionStorage.setItem(MKEY, JSON.stringify(MOCK)); else sessionStorage.removeItem(MKEY); } catch (e) {} };
  try { const m = JSON.parse(sessionStorage.getItem(MKEY) || "null"); if (m && m.pass && m.until > Date.now()) Object.assign(MOCK, m); else sessionStorage.removeItem(MKEY); } catch (e) {}
  // A cancel the page couldn't get to the server (offline, token, closed tab) is kept per account in localStorage until the
  // server has settled it, and sent again by mock.settle() on the next load, 'online' or a new tab (Jamie 27 Dec 02:57).
  const CKEY = "jp_cancel";
  // Per account, one record per pass, so a new mock never overwrites a cancel that hasn't been settled (Jamie 27 Dec 04:56).
  const pendAll = () => { try { const a = JSON.parse(localStorage.getItem(CKEY) || "{}") || {}; for (const u of Object.keys(a)) if (a[u] && a[u].pass) a[u] = { [a[u].pass]: a[u] }; return a; } catch (e) { return {}; } };
  const pendSet = (uid, pass, rec) => { try { const a = pendAll(), now = Date.now(); a[uid] = a[uid] || {}; if (rec) a[uid][pass] = rec; else delete a[uid][pass];
    for (const u of Object.keys(a)) { for (const k of Object.keys(a[u] || {})) if (!a[u][k] || !a[u][k].pass || now - (a[u][k].at || 0) > 172800000) delete a[u][k]; if (!a[u] || !Object.keys(a[u]).length) delete a[u]; }
    Object.keys(a).length ? localStorage.setItem(CKEY, JSON.stringify(a)) : localStorage.removeItem(CKEY); } catch (e) {} };
  // The last cancel the server settled, per account (kept 2 days), so "nothing pending" can be checked against what happened.
  const LKEY = "jp_cancel_last";
  const lastGet = (uid) => { try { const l = (JSON.parse(localStorage.getItem(LKEY) || "{}") || {})[uid]; return l && Date.now() - l.at < 172800000 ? l : null; } catch (e) { return null; } };
  const lastSet = (uid, v) => { try { const a = JSON.parse(localStorage.getItem(LKEY) || "{}") || {}; a[uid] = v; localStorage.setItem(LKEY, JSON.stringify(a)); } catch (e) {} };
  const mockLive = () => { if (MOCK.pass && (Date.now() >= MOCK.until || (MOCK.uid && curUid && curUid !== MOCK.uid))) { MOCK.pass = null; MOCK.until = 0; MOCK.uid = null; mockSave(); } return !!MOCK.pass; };

  async function sendCancel(uid, rec) {
    const t = await idToken().catch(() => null); if (!t) return { ok: false, pending: true };
    const r = await fetch(API + "/mock/cancel", { method: "POST", keepalive: true, signal: AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined, headers: { authorization: "Bearer " + t, "content-type": "application/json", "x-jaemi-mock-pass": rec.pass }, body: JSON.stringify({ course: rec.course || "b1", ...(rec.why ? { reason: rec.why } : {}) }) }).catch(() => null);
    if (!r) return { ok: false, pending: true };
    const done = (j) => { pendSet(uid, rec.pass, null); lastSet(uid === "?" ? (curUid || "?") : uid, { pass: rec.pass, why: rec.why, refunded: !!j.refunded, settled: !!j.settled, at: Date.now() }); return { ...j, ok: true }; };
    if (r.ok) return done(await r.json().catch(() => ({})));
    if (r.status === 403 || r.status === 409) return done({ settled: true, refunded: false }); // already ended or settled
    return { ok: false, pending: true };
  }
  function auth() {
    if (!authP) authP = (async () => {
      const appM = await import(G + "firebase-app.js"), Au = await import(G + "firebase-auth.js");
      const app = appM.getApps().length ? appM.getApp() : appM.initializeApp(FB);
      const A = Au.getAuth(app);
      await new Promise((res) => { Au.onAuthStateChanged(A, (u) => { curUid = u ? u.uid : null; res(); }); });
      return A;
    })();
    return authP;
  }
  async function idToken() { const A = await auth(); return A.currentUser ? A.currentUser.getIdToken() : null; }
  // opt.uid: the account this write is for; if another account is signed in now, nothing is sent (account_changed).
  // opt.tester: the tester link as it was when the learner pressed ("" = none); if it has changed since, nothing is
  // sent (test_mode_changed). Writes to /enrol and /notify say test true/false, and the server checks it.
  // Every write to /enrol or /notify must name the press it belongs to (uid + tester, from JaemiPay.press() or the
  // sheet); one without them is never sent (press_missing). A press with no known account or tester state sends nothing.
  async function call(path, opt = {}) {
    if (/^\/(enrol|notify)/.test(path) && /^(POST|DELETE)$/i.test(opt.method || "GET") && !("uid" in opt && "tester" in opt)) throw Object.assign(new Error(T("出咗少少問題，所以冇送出。請重新載入呢頁。", "Something went wrong, so nothing was sent. Please reload this page.")), { code: "press_missing", status: 0 });
    if ("uid" in opt && !opt.uid) throw Object.assign(new Error(T("你而家登入咗另一個帳戶，所以冇送出。請重新載入呢頁。", "A different account is signed in now, so nothing was sent. Please reload this page.")), { code: "account_changed", status: 0 });
    if ("tester" in opt && typeof opt.tester !== "string") throw Object.assign(new Error(T("測試模式喺另一個分頁改咗，所以冇送出。請重新載入呢頁。", "Test mode was changed in another tab, so nothing was sent. Please reload this page.")), { code: "test_mode_changed", status: 0 });
    if (opt.uid) { const A = await auth(); if (!A.currentUser || A.currentUser.uid !== opt.uid) throw Object.assign(new Error(T("你而家登入咗另一個帳戶，所以冇送出。請重新載入呢頁。", "A different account is signed in now, so nothing was sent. Please reload this page.")), { code: "account_changed", status: 0 }); }
    const tk = opt.tester !== undefined ? opt.tester : testerTok();
    if (opt.tester !== undefined && opt.tester !== testerTok()) throw Object.assign(new Error(T("測試模式喺另一個分頁改咗，所以冇送出。請重新載入呢頁。", "Test mode was changed in another tab, so nothing was sent. Please reload this page.")), { code: "test_mode_changed", status: 0 });
    let t;
    if (opt.uid) { const u = (await auth()).currentUser; t = u && u.uid === opt.uid ? await u.getIdToken() : null; if (!t) throw Object.assign(new Error(T("你而家登入咗另一個帳戶，所以冇送出。請重新載入呢頁。", "A different account is signed in now, so nothing was sent. Please reload this page.")), { code: "account_changed", status: 0 }); } // the token of that very account
    else t = opt.anon ? (opt.ifSignedIn ? await idToken().catch(() => null) : null) : await idToken();
    if (!opt.anon && !t) throw Object.assign(new Error("Please sign in to Jaemi Member."), { code: "sign_in", status: 401 });
    const h = { ...(opt.headers || {}) }; if (t) h.authorization = "Bearer " + t; if (opt.body) h["content-type"] = "application/json";
    if (tk && /^\/(offer|enrol|notify)/.test(path)) { h["x-jaemi-tester"] = tk; if (testGone()) h["x-jaemi-test-gone"] = "1"; }
    if (/^\/(enrol|notify)/.test(path)) { if (opt.body) opt.body = { ...opt.body, test: !!tk }; else path += (path.includes("?") ? "&" : "?") + "test=" + (tk ? 1 : 0); }
    if (mockLive() && /^\/(examiner|mock\/(tts|simli|cancel))/.test(path)) h["x-jaemi-mock-pass"] = MOCK.pass;
    // Every request has a time limit and can be cancelled (Jamie 29 Dec 14:59: a request that never settled hung a real mock
    // for 7 minutes). opt.timeout (ms) overrides the default for the path; opt.signal (an AbortSignal) cancels it. Either way
    // the promise rejects with code "timeout" or "aborted" (status 0), body reading included. Nothing is retried here: a
    // checkout, place claim or "Email me" that timed out is not sent again (and the server never makes a second one).
    const ac = new AbortController(), ms = +(opt.timeout || timeoutFor(path));
    let why = "";
    const timer = setTimeout(() => { why = "timeout"; ac.abort(); }, ms);
    const onAbort = () => { why = why || "aborted"; ac.abort(); };
    if (opt.signal) { if (opt.signal.aborted) onAbort(); else opt.signal.addEventListener("abort", onAbort, { once: true }); }
    const stopped = () => Object.assign(new Error(why === "timeout" ? T("暫時連唔到，請再試一次。", "That took too long. Please try again.") : T("已取消。", "Cancelled.")), { code: why || "aborted", status: 0 });
    try {
      let r;
      try { r = await fetch(API + path, { method: opt.method || "GET", headers: h, body: opt.body ? JSON.stringify(opt.body) : undefined, signal: ac.signal }); }
      catch (e) { if (ac.signal.aborted) throw stopped(); throw e; }
      if (opt.raw && r.ok) { try { const as = opt.as || "blob"; return await (as === "json" ? r.json() : as === "text" ? r.text() : r.blob()); } catch (e) { if (ac.signal.aborted) throw stopped(); throw e; } }
      const j = await r.json().catch(() => { if (ac.signal.aborted) throw stopped(); return {}; });
      if (!r.ok) throw Object.assign(new Error(j.message || "Request failed"), { code: j.error || "error", status: r.status, mode: j.mode });
      return j;
    } finally { clearTimeout(timer); if (opt.signal) opt.signal.removeEventListener("abort", onAbort); }
  }
  // Default time limits: an examiner turn must answer quickly (the page then uses its own fallback); a report may take longer.
  function timeoutFor(path) {
    if (/^\/examiner\/turn/.test(path)) return 15000;
    if (/^\/examiner\/report/.test(path)) return 45000;
    if (/^\/mock\/(tts|simli)/.test(path)) return 12000;
    if (/^\/content\//.test(path)) return 60000;
    return 30000;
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
      legalConsentOptions: { consent: { consentToProcess: true, text: "I agree to Jaemi Space Ltd storing my details to run my Jaemi account. I confirm I am 18 or over, or a parent or guardian signing up for my child.", communications: [{ value: !!opt, subscriptionTypeId: HUB.sub, text: "Email me new courses and news from Jaemi" }] } } }) }).catch(() => {});
  }
  const signInURL = (why) => { const m = (window.JACCT && window.JACCT.member) || (ZH() ? "/member/zh/" : "/member/"); return m + "?next=" + encodeURIComponent(location.href) + "&return=" + encodeURIComponent(location.href) + (why ? "&why=" + why : "#login"); };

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
      return call("/content/" + encodeURIComponent(course) + "/" + file.split("/").map(encodeURIComponent).join("/"), { raw: true, as });
    },
    // Any signed-in API call, e.g. JaemiPay.post('/examiner/turn', {...}, { signal, timeout }). For examiner turns, send a
    // turn_id (the same one on every retry of that turn): the server answers a repeat with the first answer, no second AI call.
    post(path, body, o = {}) { return call(path, { method: "POST", body, signal: o.signal, timeout: o.timeout }); },
    // Signed-in POST that returns a Blob (e.g. examiner audio from /mock/tts).
    postBlob(path, body, o = {}) { return call(path, { method: "POST", body, raw: true, as: "blob", signal: o.signal, timeout: o.timeout }); },
    // B1 recorded answer to text (server /v1/b1/speech, off unless switched on). speech(blob, {type, ms, attempt, lesson,
    // context}, signal) posts the recording as the raw body. Resolves {status, body} for ANY HTTP reply (the engine maps the
    // codes); rejects only on a network failure, abort or the 40 s time limit. Nothing is retried here; the server already
    // retried once. In a mock it carries the running mock's pass (the turn token).
    async speech(blob, meta = {}, signal) {
      const t = await idToken();
      if (!t) return { status: 401, body: { error: "sign_in" } };
      const h = { authorization: "Bearer " + t, "content-type": String(meta.type || blob.type || "audio/mp4"), "x-jaemi-ms": String(Math.round(+meta.ms || 0)), "x-jaemi-attempt": String(meta.attempt || "") };
      if (meta.lesson) h["x-jaemi-lesson"] = String(meta.lesson);
      if (meta.token) h["x-jaemi-speech-token"] = String(meta.token); // from speechToken(lesson), for lesson answers
      if (meta.context) h["x-jaemi-context"] = String(meta.context);
      if (meta.context === "mock" && mockLive()) h["x-jaemi-mock-pass"] = MOCK.pass;
      const ac = new AbortController(), timer = setTimeout(() => ac.abort(), 40000), onAbort = () => ac.abort();
      if (signal) { if (signal.aborted) onAbort(); else signal.addEventListener("abort", onAbort, { once: true }); }
      try {
        const r = await fetch(API + "/b1/speech", { method: "POST", headers: h, body: blob, signal: ac.signal });
        return { status: r.status, body: await r.json().catch(() => ({})) };
      } finally { clearTimeout(timer); if (signal) signal.removeEventListener("abort", onAbort); }
    },
    // A 30-minute token for recorded answers in one lesson (pass it as meta.token). Resolves {status, body}.
    async speechToken(lesson) {
      const t = await idToken(); if (!t) return { status: 401, body: { error: "sign_in" } };
      const r = await fetch(API + "/b1/speech/token?lesson=" + encodeURIComponent(lesson), { headers: { authorization: "Bearer " + t } });
      return { status: r.status, body: await r.json().catch(() => ({})) };
    },
    async signedIn() { return !!(await idToken()); },
    signInURL,
    offer(course) { return call("/offer/" + encodeURIComponent(course), { anon: true, ifSignedIn: true }); },
    // "Email me when it goes on sale" for the signed-in member: notify(course) asks, notify(course, false) cancels,
    // notifyOn(course) says whether they asked. One email about that course, then the request is deleted.
    // press: JaemiPay.press(), taken by the page at the learner's first press, before any wait, and kept for "Try again".
    // Nothing is sent without it, for another account, or if the tester link has changed since (Jamie 26 Dec 11:06).
    notify(course, on = true, press) { const p = press || {}, g = { uid: p.uid, tester: p.tester }; return on ? call("/notify", { method: "POST", body: { course, lang: ZH() ? "zh" : "en" }, ...g }) : call("/notify?course=" + encodeURIComponent(course), { method: "DELETE", ...g }); },
    // The account and test mode at this moment, taken without waiting. uid null = signed out, undefined = not known yet.
    press() { return { uid: curUid, tester: testerTok(), at: Date.now() }; },
    // Learner feedback (B1): save(body) adds or replaces one per kind; mine(course) lists their own; remove(course, kind) deletes it for good.
    feedback: {
      save(b) { return call("/feedback", { method: "POST", body: { course: "b1", lang: ZH() ? "zh" : "en", ...(b || {}) } }); },
      mine(course = "b1") { return call("/feedback/mine?course=" + encodeURIComponent(course)); },
      remove(course = "b1", kind) { return call("/feedback/" + encodeURIComponent(kind) + "?course=" + encodeURIComponent(course), { method: "DELETE" }); },
    },
    notifyOn(course) { return call("/notify?course=" + encodeURIComponent(course)).then((r) => !!r.on).catch(() => false); },
    enrol(course, o = {}) { return sheet(course, o); },
    orders(box) { return ordersInto(box); }, // account area only: "Orders and payments" (never in the buying path)
    mock: {
      status(course = "b1") { return call("/mock/status?course=" + encodeURIComponent(course)); },
      // Start. o = { signal, timeout } (default 20 s). Pressing Start again after a Start that got no answer (timeout,
      // cancelled, offline) REUSES that start's id, so the server answers with the same mock and counts nothing more:
      // a late first answer can never swap, orphan or count a second mock (Jamie 29 Dec 19:05). A late answer that
      // still differs from the mock running in this page never touches it: that mock is cancelled (given back) and the
      // answer is { ok: false, superseded: true }. The server also gives back, after 20 quiet minutes, a mock whose
      // Start answer never reached the page.
      async start(course = "b1", o = {}) {
        const seq = ++startSeq;
        const st = await call("/mock/status?course=" + encodeURIComponent(course), { signal: o.signal, timeout: o.timeout || 20000 });
        const turnstile = st.robot_check && st.turnstile_site_key ? await robotCheck(st.turnstile_site_key) : undefined;
        // o.part = "topic" | "conv": practise one part (tester accounts only while PART_PRACTICE is off for learners).
        const part = o.part === "topic" || o.part === "conv" ? o.part : undefined;
        if (!startPend || startPend.course !== course || startPend.part !== part || Date.now() - startPend.at > 540000) startPend = { id: (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2)).replace(/[^A-Za-z0-9_-]/g, ""), course, part, at: Date.now() };
        const pend = startPend, start_id = pend.id;
        const go = () => call("/mock/start", { method: "POST", body: { course, turnstile, start_id, ...(part ? { part } : {}) }, signal: o.signal, timeout: o.timeout || 20000 });
        // Retried once, only when no answer came back at all (never after a time limit or a cancel: the next press reuses the id).
        let r;
        try { r = await go().catch((e) => (e && (e.status || e.code === "timeout" || e.code === "aborted") ? Promise.reject(e) : go())); }
        catch (e) { if (e && e.status && startPend === pend) startPend = null; throw e; } // a real answer (e.g. today's mock used): a new press is a new start
        if (startPend === pend) startPend = null;
        const uid = ((await auth()).currentUser || {}).uid || null;
        if (mockLive() && MOCK.pass !== r.mock_pass) { // an older start answering after another mock began here
          sendCancel(uid || "?", { pass: r.mock_pass, why: "service", course, at: Date.now() }).catch(() => {});
          return { ok: false, superseded: true };
        }
        if (seq !== startSeq && mockLive()) return { ok: true, expires_at: new Date(MOCK.until).toISOString(), again: true };
        MOCK.pass = r.mock_pass; MOCK.until = Date.parse(r.expires_at) || 0; MOCK.uid = uid; MOCK.part = part || null; mockSave();
        if (part) return { ok: true, part, expires_at: r.expires_at, part_left_today: r.part_left_today };
        return { ok: true, expires_at: r.expires_at, mocks_left_today: r.mocks_left_today, mocks_left_month: r.mocks_left_month };
      },
      active() { return mockLive(); },
      tts(text, voice = "m", rate = "0", o = {}) { return call("/mock/tts", { method: "POST", body: { text, voice, rate }, raw: true, as: "blob", signal: o.signal, timeout: o.timeout }); },
      // Ends the mock in this page. A part practice run that reached its end is also settled on the server (its unused
      // voice and units back, and what it used measured); returns that answer, or undefined for a full mock.
      end() {
        const pass = MOCK.pass, part = MOCK.part;
        MOCK.pass = null; MOCK.until = 0; MOCK.uid = null; MOCK.part = null; mockSave();
        if (part && pass) return call("/mock/part-end", { method: "POST", body: {}, headers: { "x-jaemi-mock-pass": pass }, timeout: 15000 }).catch((e) => ({ ok: false, error: e.code || "error" }));
      },
      // Leaving a mock before any report: closes the pass; with 3 turns or fewer the mock is given back. keepalive so it survives the page closing.
      // why "service": the page stopped the mock because our service failed; the server gives it back whatever the turn
      // count, but only if it recorded that failure itself. why "reload": the page is being reloaded or closed mid-mock;
      // given back once per learner per UK day if no report yet. The answer says refunded true/false.
      // Kept until the server settles it: on a network or sign-in failure the answer is { ok: false, pending: true } and
      // mock.settle() sends it again later. A repeat never counts twice (the server answers settled: true).
      async cancel(course = "b1", why) {
        if (!mockLive()) return this.settle();
        const uid = MOCK.uid || curUid || "?", rec = this.stage(course, why);
        return sendCancel(uid, rec);
      },
      // Saves the cancel for the live pass with its reason, with no network call (offline), and ends the pass in this page.
      stage(course = "b1", why) {
        if (!mockLive()) return null;
        const uid = MOCK.uid || curUid || "?", rec = { pass: MOCK.pass, why: why === "service" || why === "reload" ? why : "", course, at: Date.now() };
        pendSet(uid, rec.pass, rec); MOCK.pass = null; MOCK.until = 0; MOCK.uid = null; mockSave(); // no more examiner calls with it
        return rec;
      },
      // Sends every saved cancel of the signed-in account. Nothing saved: { ok: true, none: true, active, last } where active
      // says a mock pass is still live (so nothing has been settled) and last is the last cancel the server settled.
      async settle() {
        await auth().catch(() => null);
        const a = pendAll(), uids = [curUid, "?"].filter((u) => u && a[u] && Object.keys(a[u]).length);
        if (!uids.length) return { ok: true, none: true, active: mockLive(), last: lastGet(curUid || "?") };
        let out = null;
        for (const u of uids) for (const rec of Object.values(a[u]).filter((x) => x && x.pass)) { const r = await sendCancel(u, rec); if (!r.ok) return r; out = r; }
        return out;
      },
      pending() { const a = pendAll(); return !!((curUid && a[curUid]) || a["?"]); },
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
.jpe .jpe-once{color:#475569;font-size:13px;line-height:1.4;margin:-2px 2px 8px}.jpe .jpe-once b{color:#0f766e;font-weight:600}
.jpe .jpe-sr{position:absolute!important;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.jpe .jpe-sum{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;background:#f8fafc;border:1.5px solid #e2e8f0;border-radius:12px;padding:10px 12px;margin:0 0 12px;font-size:14px}.jpe .jpe-sum b{font-weight:600}
.jpe .jpe-hd{display:flex;gap:12px;align-items:center;margin:0 0 12px}.jpe .jpe-ht{min-width:0}.jpe .jpe-hd h2{margin:0 0 4px;font-size:19px;line-height:1.25}
.jpe .jpe-im{width:56px;height:60px;object-fit:contain;flex:0 0 56px;background:#ecfdf5;border-radius:14px;padding:4px}
.jpe ul.jpe-inc{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:2px 12px;font-size:13.5px;color:#334155}
.jpe ul.jpe-inc li{white-space:nowrap}.jpe ul.jpe-inc li::before{content:"✓ ";color:#0f766e;font-weight:700}
@media(max-width:639px){.jpe .jpe-pay{position:sticky;bottom:calc(-20px - env(safe-area-inset-bottom));background:#fff;margin:0 -20px;padding:4px 20px calc(10px + env(safe-area-inset-bottom));box-shadow:0 -6px 14px rgba(15,23,42,.06);z-index:1}}
.jpe h2{font-size:20px;margin:0 0 4px}.jpe .jpe-p{font-size:22px;font-weight:700;margin:10px 0 2px}.jpe .jpe-n{color:#475569;font-size:14px;margin:0 0 14px}
.jpe button.jpe-go{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;min-height:50px;border:0;border-radius:12px;background:#0f766e;color:#fff;font-size:17px;font-weight:600;line-height:1.2;font-family:inherit;cursor:pointer;margin-top:8px}
.jpe button.jpe-g{background:#fff;color:#0f172a;border:1.5px solid #cbd5e1}.jpe button:disabled{opacity:.6;cursor:wait}
.jpe label{display:flex;gap:10px;align-items:flex-start;font-size:14px;margin:8px 0;color:#334155;cursor:pointer}.jpe label input{width:20px;height:20px;margin:0;flex:none}
.jpe .jpe-later{display:block;margin:14px auto 0;min-height:44px;padding:0 18px;border:0;background:none;color:#64748b;font:15px/1 inherit;font-family:inherit;text-decoration:underline;cursor:pointer}
.jpe .jpe-e{display:block;text-align:center;margin:14px 0 2px;color:#0f766e;font-weight:600;text-decoration:underline;font-size:15px}
.jpe .jpe-t{background:#fef3c7;color:#78350f;border:1.5px solid #f59e0b;border-radius:10px;padding:7px 10px;font-size:12.5px;font-weight:600;line-height:1.35;margin:8px 0}
.jpe .jpe-o{color:#0f766e;font-size:14px;font-weight:600;margin:0 0 6px}.jpe label.jpe-c{background:#f1f5f9;border-radius:10px;padding:10px 12px;margin:10px 0}.jpe label.jpe-c a{color:#0f766e}
.jpe .jpe-k{display:inline-block;margin:4px 0;background:none;border:0;padding:6px 0;color:#0f766e;text-decoration:underline;font:14px/1.3 inherit;font-family:inherit;cursor:pointer}.jpe input.jpe-ki{width:100%;box-sizing:border-box;min-height:44px;border:1.5px solid #cbd5e1;border-radius:10px;padding:0 12px;font:16px inherit;font-family:inherit;text-transform:uppercase}
.jpe .jpe-m{min-height:1.4em;font-size:14px;margin-top:10px;color:#b91c1c}.jpe .jpe-m.ok{color:#0f766e}.jpe .jpe-s{font-size:13px;color:#64748b;margin-top:12px;text-align:center}
.jpe ol.jpe-st{display:flex;gap:6px;list-style:none;padding:0;margin:0 0 12px;font-size:12px;font-weight:600;color:#94a3b8;counter-reset:s}
.jpe ol.jpe-st li{flex:1;border-top:3px solid #e2e8f0;padding-top:6px;counter-increment:s}.jpe ol.jpe-st li::before{content:counter(s) ". "}
.jpe ol.jpe-st li.on{color:#0f766e;border-color:#0f766e}.jpe ol.jpe-st li.done{color:#475569;border-color:#5eead4}
.jpe .jpe-inc{color:#334155;font-size:15px;margin:2px 0 12px}
.jpe .jpe-note{background:#ecfdf5;color:#065f46;border-radius:10px;padding:10px 12px;font-size:14px;margin:8px 0 12px}
.jpe .jpe-cart{border:1.5px solid #e2e8f0;border-radius:12px;padding:4px 14px;margin:6px 0 8px}
.jpe .jpe-r{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:8px 0;font-size:15px;border-bottom:1px solid #f1f5f9}.jpe .jpe-r:last-child{border-bottom:0}
.jpe .jpe-a{white-space:nowrap;font-variant-numeric:tabular-nums}.jpe .jpe-d .jpe-a{color:#0f766e;font-weight:600}
.jpe .jpe-tot{font-weight:700;font-size:18px}.jpe .jpe-x{background:none;border:0;padding:4px 2px;color:#64748b;text-decoration:underline;font-size:13px;font-family:inherit;cursor:pointer;min-height:28px}
.jpe .jpe-cw{margin:10px 0 6px}.jpe label.jpe-cl{display:block;font-size:13px;font-weight:600;color:#475569;margin:0 0 4px}
.jpe .jpe-cr{display:flex;gap:8px}.jpe .jpe-cr input{flex:1;min-width:0}
.jpe .jpe-ap{flex:none;min-height:44px;padding:0 16px;border:1.5px solid #0f766e;border-radius:10px;background:#fff;color:#0f766e;font-size:15px;font-weight:600;font-family:inherit;cursor:pointer}
.jpe .jpe-ce{color:#b91c1c;font-size:14px;margin-top:6px}
.jpe .jpe-fine{color:#64748b;font-size:12.5px;line-height:1.4;margin:8px 2px 0;text-align:center}.jpe .jpe-fine a{color:#475569}
.jpe .jpe-ok{width:56px;height:56px;border-radius:50%;background:#ccfbf1;color:#0f766e;font-size:30px;line-height:56px;font-weight:700;text-align:center;margin:4px auto 10px}.jpe .jpe-c2{text-align:center}
.jpe .jpe-spin{width:44px;height:44px;margin:6px auto 12px;border-radius:50%;border:4px solid #ccfbf1;border-top-color:#0f766e;animation:jpe-spin .8s linear infinite}
@keyframes jpe-spin{to{transform:rotate(360deg)}}`;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const NM = (o) => (o && ((ZH() && o.name_zh) || o.name)) || "";
const day = (iso) => new Date(iso).toLocaleDateString(ZH() ? "zh-HK" : "en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/London" }); // UK dates, same as the email
  const PEND = "jpay_enrol";
  // Pending presses (Jamie 26 Dec): one record per press, with its own id, kept for this tab (sessionStorage holds the
  // id). Two tabs never overwrite each other, and a press is only finished in the tab that made it, or later by the
  // same account it was first tied to. A new press in the same tab replaces that tab's older one.
  const TABP = "jpay_pend_tab";
  const pends = () => { try { const v = JSON.parse(localStorage.getItem(PEND) || "null"); if (!v || typeof v !== "object") return {}; if (v.course) return { [v.id || "old"]: v }; return v; } catch (e) { return {}; } };
  const savePends = (all) => { try { Object.keys(all).length ? localStorage.setItem(PEND, JSON.stringify(all)) : localStorage.removeItem(PEND); } catch (e) {} };
  const myPendId = () => { try { return sessionStorage.getItem(TABP) || ""; } catch (e) { return ""; } };
  const putPend = (rec) => { const all = pends(); if (!rec.id) { const old = myPendId(); if (old) delete all[old]; rec.id = Math.random().toString(36).slice(2) + Date.now().toString(36); try { sessionStorage.setItem(TABP, rec.id); } catch (e) {} } all[rec.id] = rec; savePends(all); };
  const dropPend = (id) => { const all = pends(), k = id || myPendId(); delete all[k]; savePends(all); try { localStorage.removeItem("jpay_pend_uid:" + k); } catch (e) {} try { if (!id || id === myPendId()) sessionStorage.removeItem(TABP); } catch (e) {} };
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

  // The buying sheet (Jaemi 23 Dec): a shopping cart first, for everyone. Steps on top: Cart, Account (only when
  // not signed in), Payment. One main button per screen; a quiet "Not now" at the bottom; Esc, a tap outside and Back close.
  const OPEN = "jpay_open"; // the cart while the learner is on Stripe's page: back here = the same cart; paid = welcome
  const money = (n, cur) => new Intl.NumberFormat(ZH() ? "zh-HK" : "en-GB", { style: "currency", currency: (cur || "gbp").toUpperCase() }).format(n / 100);
  function linkify(words, into) {
    let last = 0; words.replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g, (m0, txt, url, at) => { into.append(words.slice(last, at)); const a = el("a", "", txt); a.href = url; a.target = "_blank"; a.rel = "noopener"; into.append(a); last = at + m0.length; return m0; });
    into.append(words.slice(last)); return into;
  }
  function css() { if (!document.getElementById("jpe-css")) { const st = el("style"); st.id = "jpe-css"; st.textContent = CSS; document.head.appendChild(st); } }
  let lastClose = 0;
  function frame(label, onClose) {
    css();
    const veil = el("div", "jpe-veil"), box = el("div", "jpe"), prev = document.activeElement;
    box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-label", label);
    const esc = (e) => { if (e.key === "Escape") close(); };
    const onBack = () => close(null, true);
    function close(v, fromBack) {
      if (!veil.isConnected) return; window.removeEventListener("popstate", onBack);
      if (!fromBack && !(v && v.redirect)) try { if (history.state && history.state.jpe) history.back(); } catch (e) {}
      lastClose = Date.now(); veil.remove(); document.removeEventListener("keydown", esc); if (prev && prev.focus) prev.focus(); onClose(v || { entitled: false, cancelled: true });
    }
    document.addEventListener("keydown", esc); veil.addEventListener("click", (e) => { if (e.target === veil) close(); });
    // A window opened right after another one closed (a retry, a confirmation) must not be shut by that window's own
    // history step back, which arrives a moment later: wait for it before listening for Back.
    const listen = () => { try { history.pushState({ jpe: 1 }, ""); } catch (e) {} window.addEventListener("popstate", onBack); };
    if (Date.now() - lastClose < 600) setTimeout(() => { if (veil.isConnected) listen(); }, 400); else listen();
    veil.appendChild(box); document.body.appendChild(veil);
    return { box, close, leave: () => window.removeEventListener("popstate", onBack) };
  }
  // ---------- account area: Orders and payments ----------
  async function ordersInto(box) {
    const T2 = (zh, en) => (ZH() ? zh : en), put = (...n) => { box.textContent = ""; box.append(...n); };
    if (!document.getElementById("jpo-css")) { const st = el("style"); st.id = "jpo-css"; st.textContent = `.jpo{font:16px/1.5 inherit}.jpo .o{border:1.5px solid #e2e8f0;border-radius:14px;padding:14px 16px;margin:0 0 14px;background:#fff}
.jpo .h{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:baseline}.jpo .h b{font-size:17px;color:#0B1638}.jpo .tag{font-size:12px;font-weight:700;border-radius:999px;padding:2px 9px;background:#dcfce7;color:#166534}.jpo .tag.off{background:#f1f5f9;color:#475569}.jpo .tag.t{background:#fef3c7;color:#78350f;margin-left:6px}
.jpo dl{display:grid;grid-template-columns:auto 1fr;gap:4px 14px;margin:10px 0;font-size:14.5px}.jpo dt{color:#64748b}.jpo dd{margin:0;text-align:right}.jpo .tot{font-weight:700}
.jpo .row{display:flex;gap:10px;flex-wrap:wrap;margin-top:8px;align-items:center}.jpo button,.jpo a.go{min-height:44px;border-radius:10px;padding:0 16px;font:600 15px/1 inherit;font-family:inherit;cursor:pointer;border:1.5px solid #0f766e;background:#fff;color:#0f766e;display:inline-flex;align-items:center;text-decoration:none}.jpo a.go{background:#0f766e;color:#fff}
.jpo .help{margin-top:10px}.jpo .help>summary{cursor:pointer;font-size:14px;color:#475569;text-decoration:underline;text-underline-offset:3px;min-height:32px;display:inline-flex;align-items:center;list-style:none}.jpo .help>summary::-webkit-details-marker{display:none}.jpo .help[open]>summary{color:#0B1638}.jpo .help .in{border-top:1px solid #e2e8f0;margin-top:6px;padding-top:4px}.jpo .help button{border-color:#94a3b8;color:#334155;margin-top:10px}.jpo .help a{color:#0f766e}
.jpo .n{font-size:13.5px;color:#475569;margin:8px 0 0}.jpo .m{font-size:14px;margin-top:8px}.jpo .m.ok{color:#166534}.jpo .m.err{color:#991b1b}`; document.head.append(st); }
    box.classList.add("jpo");
    if (!(await idToken().catch(() => null))) { const a = el("a", "", T2("登入", "Sign in")); a.href = signInURL(); const p = el("p", "", T2("請先登入，睇你嘅訂單同付款。", "Sign in to see your orders and payments. ")); p.append(a); return put(p); }
    put(el("p", "n", T2("載入緊…", "Loading…")));
    let r; try { r = await call("/purchases"); } catch (e) { return put(el("p", "m err", e.message || T2("暫時連唔到，請再試。", "We can't connect right now. Please try again."))); }
    if (!r.purchases.length) return put(el("p", "", T2("你仲未有任何訂單。", "You have no orders yet.")));
    const st2 = { active: T2("已付款", "Paid"), refunded: T2("已退款", "Refunded"), partially_refunded: T2("部分退款", "Part refunded"), disputed: T2("有爭議", "Disputed") };
    const list = r.purchases.slice().sort((a, b) => String(b.at).localeCompare(String(a.at))).map((p) => {
      const o = el("div", "o"), h = el("div", "h"), name = el("b", "", (ZH() && p.name_zh) || p.name || p.courses.join(", ")), tg = el("span");
      tg.append(el("span", "tag" + (p.status === "active" ? "" : " off"), st2[p.status] || p.status)); if (p.test) tg.append(el("span", "tag t", T2("測試，冇收錢", "Test, no money taken")));
      h.append(name, tg);
      const dl = el("dl"), row = (a, b, c) => { dl.append(el("dt", "", a), el("dd", c || "", b)); };
      row(T2("日期", "Date"), day(p.at)); row(T2("課程價錢", "Price"), p.price);
      if (p.discount) row(p.code ? T2("優惠碼 ", "Code ") + p.code : T2("折扣", "Discount"), p.discount);
      row(T2("已付", "Paid"), p.amount, "tot"); if (p.refunded) row(T2("已退回", "Refunded"), p.refunded);
      row(T2("訂單編號", "Order ref"), p.ref);
      const acts = el("div", "row"), msg = el("div", "m"); msg.setAttribute("role", "status");
      const home = { b1: "/lab/b1-speak/", driving: "/lab/driving/" }[p.courses[0]];
      if (p.status === "active" && home) { const go = el("a", "go", T2("開始上堂", "Start your course")); go.href = home; acts.append(go); }
      const rc = el("button", "", T2("睇收據", "View receipt")); rc.type = "button";
      rc.addEventListener("click", async () => { rc.disabled = true; try { const x = await call("/receipt?purchase=" + encodeURIComponent(p.id)); window.open(x.url, "_blank", "noopener"); } catch (e) { msg.className = "m err"; msg.textContent = e.message; } rc.disabled = false; });
      acts.append(rc);
      o.append(h, dl, acts);
      // Refunds stay honest and easy to find, but quiet: a plain "Help with this order" link (Jaemi 23 Dec: like Amazon, don't push refunds).
      const help = el("details", "help"), in2 = el("div", "in");
      help.append(el("summary", "", T2("關於呢張訂單嘅幫助", "Help with this order")), in2);
      if (p.status === "active" && p.refundable) {
        const rr = p.refund_rules || r.refund_rules, free = rr.lessons === null && rr.mocks === null;
        if (free) in2.append(el("p", "n", T2(`你可以喺 ${day(p.refund_until)}（英國時間）或之前取消，全數退款。退款後課程會停止開放。`, `You can cancel until the end of ${day(p.refund_until)} (UK time) for a full refund. The course then closes on your account.`)));
        else in2.append(el("p", "n", T2(`Jaemi Space 5 日退款保證：${day(p.refund_until)} 之前，開咗唔多過 ${rr.lessons} 堂付費課堂而且未做過完整模擬考試，就可以全數退款。退款後課程會停止開放。`,
          `Our 5-day money-back promise: until ${day(p.refund_until)}, if you have opened no more than ${rr.lessons} paid lessons and not taken a full mock exam, you can have a full refund. The course then closes on your account.`)));
        const rb = el("button", "", free ? T2("取消並退款", "Cancel and get a refund") : T2("申請退款", "Ask for a refund")); rb.type = "button"; in2.append(rb);
        rb.addEventListener("click", async () => {
          if (rb.dataset.sure !== "1") { rb.dataset.sure = "1"; rb.textContent = T2("確認退款 " + p.amount, "Confirm refund of " + p.amount); return; }
          rb.disabled = true; msg.className = "m"; msg.textContent = T2("處理緊…", "One moment…");
          try { const x = await call("/refund", { method: "POST", body: { purchase: p.id } }); meCache = null; msg.className = "m ok"; msg.textContent = (x.requested && x.message) || (x.test || p.test ? T2("已退款。呢張係測試訂單，冇收過任何真錢。", "Refunded. This was a test order, so no real money was taken.") : T2("已退款。款項會喺 5 至 10 個工作天內退回你張卡。", "Refunded. The money goes back to your card in 5 to 10 working days.")); setTimeout(() => ordersInto(box), 2500); }
          catch (e) { rb.disabled = false; msg.className = "m err"; msg.textContent = e.message; }
        });
      } else if (p.status === "active" && p.refund_note) in2.append(el("p", "n", p.refund_note));
      in2.append(el("p", "n", T2("如果課程有問題或者唔符合描述，你喺《2015 年消費者權利法》下嘅權利不受影響。完整條款見", "If a course is faulty or not as described, your rights under the Consumer Rights Act 2015 are not affected. Full details are in the ")));
      const tl = el("a", "", T2("課程條款", "course terms")); tl.href = ZH() ? "/education/zh/course-terms/" : "/education/course-terms/"; in2.lastChild.append(tl, ZH() ? "。" : ".");
      o.append(help, msg);
      return o;
    });
    put(...list);
  }

  function stepsBar(at, signedIn) {
    const names = signedIn ? [T("購物車", "Basket"), T("付款", "Payment")] : [T("購物車", "Basket"), T("帳戶", "Account"), T("付款", "Payment")];
    const ol = el("ol", "jpe-st"); ol.setAttribute("aria-label", T("步驟", "Steps"));
    names.forEach((n, i) => { const li = el("li", i < at ? "done" : i === at ? "on" : "", n); if (i === at) li.setAttribute("aria-current", "step"); ol.append(li); });
    return ol;
  }

  async function sheet(course, o) {
    // Taken before anything else (Jamie 26 Dec 11:06): the press the page passed in, or this moment.
    const p0 = o.press || JaemiPay.press();
    let off = await JaemiPay.offer(course).catch(() => ({ mode: "closed", name: course }));
    if (o.code !== undefined && off.cart && (off.cart.code || "") !== o.code) off = await call("/offer/" + encodeURIComponent(course) + "?code=" + encodeURIComponent(o.code), { anon: true, ifSignedIn: true }).catch(() => off);
    // enrol(course, {only: "free_places"}): a page button for one kind of offer. If the offer is anything else now
    // (closed, paid…), nothing opens, no basket and never Stripe; the page gets {mode, error: "offer_changed"} to redraw.
    if (o.only && off.mode !== o.only) return { mode: off.mode, error: "offer_changed" };
    // enrol(course, {only: "free_places", intent: "notify"}): signed out on the "places gone" page; straight to sign-in for
    // the one "email me when it goes on sale" request. If places are free again, nothing opens: {mode, error: "offer_changed"}.
    if (o.intent === "notify" && !(off.mode === "free_places" && off.places_left === 0)) return { mode: off.mode, places_left: off.places_left, error: "offer_changed" };
    const m0 = await JaemiPay.me().catch(() => ({ signedIn: false, courses: {} }));
    if (off.mode === "paid") preconnect(); // warm up the road to Stripe while the learner reads the cart
    const owns = async () => { const m = await JaemiPay.me(); return !!(m.all || m.courses[course]) && !(off.mode === "paid" && m.beta && m.beta[course]); };
    return new Promise((resolve) => {
      // Closed without finishing ("Not now", Esc, Back): their press in this tab is cancelled too.
      const F = frame(NM(off) || course, (v) => { if (!v || v.cancelled) dropPend(); resolve(v); }), box = F.box, body = el("div"), later = el("button", "jpe-later", T("遲啲先", "Not now"));
      later.type = "button"; later.addEventListener("click", () => F.close());
      box.append(body, later);
      const msg = el("div", "jpe-m"); msg.setAttribute("role", "status");
      const say = (t, ok) => { msg.textContent = t || ""; msg.className = "jpe-m" + (ok ? " ok" : ""); };
      let cart = off.cart || null, note = o.note || "";
      const signedIn = async () => !!(await idToken().catch(() => null));
      // Fixed for this sheet (Jamie 26 Dec 06:04): the tester link as it was when it opened, and the account that
      // signed in for it. A write is never sent for another account or in another mode.
      const whoNow = async () => { const A = await auth().catch(() => null); return (A && A.currentUser && A.currentUser.uid) || null; };
      const tk0 = typeof p0.tester === "string" ? p0.tester : null, who0 = p0.uid !== undefined ? Promise.resolve(p0.uid) : whoNow(); let who = null; // who0: the account signed in at the press
      const stopMsg = (e) => e.code === "account_changed" ? T("你而家登入咗另一個帳戶。請關閉呢個視窗再試。", "A different account is signed in now. Please close this window and start again.") : e.code === "test_mode_changed" ? T("測試模式喺另一個分頁改咗。請重新載入呢頁再試。", "Test mode was changed in another tab. Please reload this page and try again.") : e.code === "press_missing" ? e.message : null;
      const start = () => { F.close({ entitled: true, redirect: !!off.start }); if (off.start) location.hash = off.start; };

      // Already has it: no cart, just a way in.
      function owned() {
        body.textContent = ""; say("");
        const go = el("button", "jpe-go", off.start_label ? T(off.start_label_zh || off.start_label, off.start_label) : T("開始", "Open the course"));
        go.addEventListener("click", start);
        body.append(el("h2", "", T("你已經有呢個課程", "You already have this course")), el("p", "jpe-n", T((NM(off) || "") + " 已經喺你個帳戶入面，隨時可以開始。", (NM(off) || "It") + " is in your account, ready when you are.")), go, msg);
        if (off.test) {
          const again = el("button", "jpe-k", T("只限測試：喺呢個帳戶移除課程，再試一次購買", "Test only: remove it from this account and buy again")); again.type = "button";
          again.addEventListener("click", async () => { again.disabled = true; try { await call("/uat/fresh", { method: "POST", body: { course } }); meCache = null; off = await JaemiPay.offer(course); cart = off.cart; note = ""; showCart(); } catch (e) { say(e.message); again.disabled = false; } });
          body.append(again);
        }
        go.focus();
      }

      async function showCart() {
        body.textContent = ""; say("");
        const inNow = await signedIn();
        if (off.mode === "closed") { body.append(el("h2", "", NM(off) || ""), el("p", "jpe-n", T("暫時未開放報名。", "This course isn't open for enrolment yet.")), msg); return; }
        if (off.mode === "paid") body.append(stepsBar(0, inNow));
        // Course head: picture, name and what the course has (short, from the offer; " · " separates the points).
        const hd = el("div", "jpe-hd"), ht = el("div", "jpe-ht");
        if (off.image && /^https:\/\/jaemispace\.com\//.test(off.image)) { const im = el("img", "jpe-im"); im.src = off.image; im.alt = ""; im.width = 56; im.height = 60; hd.append(im); }
        ht.append(el("h2", "", NM(off) || ""));
        if (off.includes) { const ul = el("ul", "jpe-inc"); T(off.includes_zh || off.includes, off.includes).split(" · ").forEach((x) => ul.append(el("li", "", x))); ht.append(ul); }
        hd.append(ht); body.append(hd);
        if (off.test) body.append(el("div", "jpe-t", T(off.test_note_zh || "測試：唔會真係收錢。", off.test_note || "TEST: no money is taken.")));
        if (note) body.append(el("div", "jpe-note", note));
        let main;
        if (off.mode === "free_beta") {
          body.append(el("div", "jpe-p", T("今日 £0（測試期免費）", "£0 today (free beta)")), el("p", "jpe-n", T("免費至 " + day(off.beta_until) + "。唔使信用卡。", "Free until " + day(off.beta_until) + ". No card needed.")));
          main = el("button", "jpe-go", T("免費報名", "Enrol free"));
        } else {
          const tb = el("div", "jpe-cart");
          const row = (a, b, cls) => { const r = el("div", "jpe-r" + (cls ? " " + cls : "")); const l = el("span"); typeof a === "string" ? l.append(a) : l.append(...a); r.append(l, el("span", "jpe-a", b)); tb.append(r); return r; };
          const cur = cart || { price: off.price, total: off.price, code: null, total_amount: null };
          row(T("課程", "Course"), cur.price);
          if (cur.code) {
            const rm = el("button", "jpe-x", T("移除", "Remove")); rm.type = "button";
            rm.addEventListener("click", () => applyCode(""));
            row([el("span", "", T("優惠碼 ", "Promo code ")), el("b", "", cur.code), " ", rm], cur.discount || "", "jpe-d");
          }
          row(T("總數", "Total"), cur.total, "jpe-tot");
          body.append(tb);
          const once = el("p", "jpe-once");
          if (cur.code && cur.code === cur.default_code && off.offer_note) once.append(el("b", "", T(off.offer_note_zh || off.offer_note, off.offer_note) + T("。", ". ")));
          once.append(T("一次過付款，唔係月費。課程仍然提供期間，你可以繼續使用。", "One-off payment. No subscription. Access for as long as we offer this course.")); body.append(once);
          // The code box: the current offer is filled in; the buyer can clear it and type a gift or promo code.
          const cw = el("div", "jpe-cw"), lab = el("label", "jpe-cl"), inp = el("input", "jpe-ki"), ap = el("button", "jpe-ap", T("使用", "Apply"));
          lab.textContent = T("禮物碼或優惠碼", "Gift or promo code"); inp.id = "jpe-code"; lab.htmlFor = "jpe-code"; lab.className = "jpe-cl jpe-sr"; inp.placeholder = T("禮物碼或優惠碼", "Gift or promo code");
          inp.value = cur.code || ""; inp.autocomplete = "off"; inp.autocapitalize = "characters"; inp.spellcheck = false; ap.type = "button";
          ap.addEventListener("click", () => applyCode(inp.value));
          inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); applyCode(inp.value); } });
          const row2 = el("div", "jpe-cr"); row2.append(inp, ap); cw.append(lab, row2);
          if (cur.code_error) cw.append(el("div", "jpe-ce", T(cur.code_error.message_zh || cur.code_error.message, cur.code_error.message)));
          body.append(cw);
          const amt = cur.total_amount;
          main = el("button", "jpe-go", amt === 0 ? T("免費取得，即刻開始", "Get it free and start now") : inNow ? T("付款 " + cur.total + "，即刻開始", "Pay " + cur.total + " and start now") : T("繼續前往安全付款 · " + cur.total, "Continue to secure payment · " + cur.total));
          main._code = () => { const typed = inp.value.trim().toUpperCase(); return typed !== (cur.code || "") ? typed : null; }; // "" = removed
        }
        main.addEventListener("click", async () => {
          if (main._busy) return; main._busy = true; main.disabled = true; setTimeout(() => { main._busy = false; if (main.isConnected) main.disabled = false; }, 15000);
          if (main._code && main._code() !== null) { main._busy = false; await applyCode(main._code()); return; } // show the new total first; the buyer presses the new Pay button
          if (await signedIn()) { if (await owns()) return owned(); return pay(main); }
          showAccount();
        });
        const bar = el("div", "jpe-pay"); bar.append(main);
        if (off.consent && off.mode === "paid") bar.append(linkify(T(off.consent.text_zh || off.consent.text, off.consent.text), el("p", "jpe-fine")));
        // Who sells, before paying (Jamie 23 Dec): the business name here, the full seller details on the terms page.
        if (off.mode === "paid") { const sl = el("p", "jpe-fine"), sa = el("a", "", T("賣家資料", "Seller details")); sa.href = (ZH() ? "/education/zh/course-terms/" : "/education/course-terms/") + (off.seller_preview ? "?uat=1" : "") + "#seller"; sa.target = "_blank"; sa.rel = "noopener";
          const sn = (ZH() && off.seller_zh) || off.seller || "Jaemi Space"; sl.append(T("賣家：" + sn + " · ", "Sold by " + sn + " · "), sa); bar.append(sl); }
        body.append(bar);
        body.append(msg);
        if (inNow) { const A = await auth(); body.append(el("p", "jpe-s", T("已登入：", "Signed in as ") + ((A.currentUser && A.currentUser.email) || ""))); }
        else body.append(el("p", "jpe-s", T("安全付款由 Stripe 處理。", "Secure checkout by Stripe.")));
      }

      async function applyCode(v) {
        const c = String(v || "").trim().toUpperCase();
        say(T("檢查緊…", "Checking…"), true);
        try { const r = await call("/offer/" + encodeURIComponent(course) + "?code=" + encodeURIComponent(c), { anon: true, ifSignedIn: true }); off = r; cart = r.cart; }
        catch (e) { say(e.message || T("暫時連唔到，請再試。", "We can't connect right now. Please try again.")); return false; }
        note = ""; await showCart();
        const box2 = body.querySelector(".jpe-ki");
        if (cart && cart.code_error) { if (box2) { box2.value = c; box2.focus(); } return false; }
        say(c ? T("已使用 " + c + "。", c + " applied.") : T("已移除優惠碼。", "Code removed."), true);
        return true;
      }

      // Not signed in: one step, log in or create a free account; then straight on to payment with the same cart.
      function showAccount() {
        body.textContent = ""; say("");
        const sum = el("div", "jpe-sum");
        if (cart) { sum.append(el("b", "", NM(off) || ""), el("span", "", (cart.code ? cart.code + " " + (cart.discount || "") + " · " : "") + T("總數 ", "Total ") + cart.total)); }
        const fp = off.mode === "free_places", nt = fp && wantNotify;
        want0 = nt ? "notify" : off.mode;
        if (nt) sum.append(el("b", "", NM(off) || ""), el("span", "", T("開售時 email 通知你一次", "One email when it goes on sale")));
        // Say the offer plainly (Jaemi 31 Dec 18:32): the whole course free, for the first N learners, how many are left.
        else if (fp) { const tot = off.places_total || 20; sum.append(el("b", "", NM(off) || ""), el("span", "", T(`成個課程免費 · 只限首 ${tot} 位學員`, `Full course free · first ${tot} learners only`))); } // never how many are left (Jaemi 31 Dec 21:52)
        body.append(...(fp ? [] : [stepsBar(1, false)]), sum, el("h2", "", nt ? T("開個免費帳戶，開售時我哋 email 通知你", "Create a free account and we'll email you when it goes on sale") : fp ? T("開個免費帳戶，領取你嘅名額", "Create a free account to get your free place") : T("登入，或者開個免費帳戶", "Sign in or create a free account")),
          el("p", "jpe-n", nt ? T("只會寄一封關於呢個課程嘅 email，之後就刪除你嘅要求。已經有帳戶？用同一個掣登入就得。", "We'll send one email about this course and then delete your request. Already have an account? Use the same buttons to log in.") : fp ? T("課程會儲存喺你嘅 Jaemi 帳戶，任何裝置都用得到。已經有帳戶？用同一個掣登入就得。", "Your course is saved in your Jaemi account, so you can use it on any device. Already have an account? Use the same buttons to log in.") : T("課程會儲存喺你嘅 Jaemi 帳戶，任何裝置都用得到。", "Your course is saved in your Jaemi account, so you can use it on any device.")));
        const g = el("button", "jpe-go jpe-g", T("用 Google 繼續", "Continue with Google"));
        const mail = el("a", "jpe-e", fp ? T("用 email 開帳戶或者登入", "Use email instead") : T("用 email 登入或者開帳戶", "Use email instead"));
        const opt = el("input"); opt.type = "checkbox"; const l2 = el("label"); l2.append(opt, el("span", "", T("Email 新課程同消息畀我（可以隨時取消）", "Email me about new courses and news (unsubscribe at any time)")));
        const keep = () => ({ course, at: Date.now(), want: want0, tester: tk0, consent: off.consent ? off.consent.version : undefined, code: cart ? cart.code || "" : undefined, lang: ZH() ? "zh" : "en", ...(wantNotify ? { notify: true } : {}) });
        mail.href = signInURL(nt ? "notify" : fp ? "free" : undefined); // new learners land on Sign up, with a line saying why
        mail.addEventListener("click", () => { const r = keep(); putPend(r); mail.href = signInURL(nt ? "notify" : fp ? "free" : undefined) + "&pend=" + encodeURIComponent(r.id); });
        g.addEventListener("click", async () => {
          g.disabled = true;
          try {
            const A = await auth(), Au = await import(G + "firebase-auth.js"), pr = new Au.GoogleAuthProvider(); pr.setCustomParameters({ prompt: "select_account", hl: ZH() ? "zh-HK" : "en-GB" }); try { A.languageCode = ZH() ? "zh-HK" : "en-GB"; } catch (e) {} // Google's window in the buyer's language
            const c = await Au.signInWithPopup(A, pr); who = c.user && c.user.uid;
            hub(c.user, opt.checked); meCache = null;
            if (await owns()) return owned();
            off = await JaemiPay.offer(course).catch(() => off); if (off.cart && cart && cart.code !== off.cart.code) off = await call("/offer/" + encodeURIComponent(course) + "?code=" + encodeURIComponent(cart.code || ""), { anon: true, ifSignedIn: true }).catch(() => off);
            cart = off.cart || cart; note = "";
            // What they pressed must still be on offer; if it changed during sign-in, they see the new state, never a basket.
            if (want0 === "notify") { if (off.mode === "free_places" && off.places_left === 0) { await full(); return full.ask && full.ask(); } if (off.mode === "free_places") return placesOpen(); return changed(off.mode === "paid" ? T("呢個課程而家已經開售，可以喺課程頁睇詳情。", "This course is on sale now. You can see the details on the course page.") : off.mode === "free_places" ? null : T("呢個課程暫時未開放報名。我哋會喺課程頁公佈。", "This course isn't open right now. We'll announce it on the course page.")); }
            if (want0 === "free_places" && off.mode !== "free_places") return changed();
            if (off.mode === "free_places") return off.places_left === 0 ? full() : claim(); // free place: straight in, no basket
            await showCart(); // back to the basket, signed in: the buyer checks the total and presses Pay
          } catch (e) {
            g.disabled = false;
            if (!/popup-closed|cancelled-popup/.test(e.code || "")) say(/popup-blocked/.test(e.code || "") ? T("瀏覽器擋咗登入視窗，請容許彈出視窗再試，或者用 email。", "Your browser blocked the sign-in window. Allow pop-ups, or use email instead.") : T("登入唔到，請再試或者用 email。", "We couldn't sign you in. Please try again, or use email instead."));
          }
        });
        const back = el("button", "jpe-k", T("← 返回購物車", "← Back to basket")); back.type = "button"; back.addEventListener("click", showCart);
        body.append(g, mail, msg, ...(nt ? [] : [l2]), el("p", "jpe-s", T("新用戶開帳戶免費。繼續即表示你 18 歲或以上，或者係幫子女登記嘅家長／監護人。", "New here? Creating an account is free. By continuing, you confirm that you're 18 or over, or a parent or guardian.")), ...(fp ? [] : [back]));
        g.focus();
      }
      let want0 = null;
      // They asked to be told when it goes on sale, but free places are open again: say so, save nothing, one clear button.
      function placesOpen(text) {
        body.textContent = ""; say(""); wantNotify = false;
        const b = el("button", "jpe-go", T("領取我嘅免費名額", "Get my free place")); b.type = "button"; b.addEventListener("click", claim);
        body.append(el("h2", "", NM(off) || ""), el("p", "jpe-n", text || T("好消息：而家又有免費名額，可以即刻領取。", "Good news: free places are available again, so you can get one now.")), b, msg);
        window.dispatchEvent(new CustomEvent("jaemipay", { detail: { error: "places_open", mode: "free_places", course } }));
        b.focus();
      }
      // The offer changed between the press and now: the new state as information only, no basket, no payment button.
      function changed(text, mode) {
        body.textContent = ""; say("");
        body.append(el("h2", "", NM(off) || ""), el("p", "jpe-n", text || (off.mode === "paid" ? T("免費名額已經結束。課程而家要付費，你可以喺課程頁睇詳情。", "The free places have ended. The course is now paid, and you can see the details on the course page.") : off.mode === "closed" ? T("呢個課程暫時未開放報名。第 1 同第 2 堂仍然免費。", "This course isn't open right now. Lessons 1 and 2 are still free.") : T("課程有變，請返去課程頁睇吓。", "Something about this course has changed. Please look at the course page."))), msg);
        window.dispatchEvent(new CustomEvent("jaemipay", { detail: { error: "offer_changed", mode: mode || off.mode, course } }));
      }

      // Free places (Jaemi 26 Dec): no basket, no price, no code. Signed in: take a place and go straight in.
      async function full() {
        body.textContent = ""; say("");
        body.append(el("h2", "", T("免費名額已經全部送出", "All the free places have gone")), el("p", "jpe-n", T("多謝你嘅支持！第 1 同第 2 堂仍然免費。", "Thank you for your interest. Lessons 1 and 2 are still free.")));
        const on = (await signedIn()) && (await JaemiPay.notifyOn(course));
        const done = () => { body.querySelectorAll(".jpe-go,.jpe-ns").forEach((x) => x.remove()); say(T("搞掂。課程開售時，我哋會用 email 通知你一次。", "Done. We'll email you once when the course goes on sale."), true); };
        const tell = (d) => window.dispatchEvent(new CustomEvent("jaemipay", { detail: { course, ...d } }));
        if (on) { body.append(msg); done(); tell({ notify: true, already: true }); }
        else {
          const nb = el("button", "jpe-go", T("開售時用 email 通知我", "Email me when it goes on sale")); nb.type = "button";
          nb.addEventListener("click", async () => { nb.disabled = true; if (!(await signedIn())) { wantNotify = true; return showAccount(); } await askNotify(); nb.disabled = false; });
          body.append(nb, el("p", "jpe-s jpe-ns", T("只會寄一封關於呢個課程嘅 email，之後就刪除你嘅要求。你可以隨時取消。", "We'll send one email about this course and then delete your request. You can cancel at any time.")), msg);
        }
        window.dispatchEvent(new CustomEvent("jaemipay", { detail: { error: "places_full", course } }));
        async function askNotify() { try { who = who || (await who0); await call("/notify", { method: "POST", body: { course, lang: ZH() ? "zh" : "en" }, uid: who, tester: tk0 }); done(); tell({ notify: true }); } catch (e) { tell({ notify: false, error: e.code || "error" }); if (e.code === "on_sale") { off = await JaemiPay.offer(course).catch(() => off); return changed(e.message, "paid"); } if (e.code === "places_open") { off = await JaemiPay.offer(course).catch(() => off); return placesOpen(e.message); } if (e.code === "tester_invalid") return say(e.message); if (stopMsg(e)) return say(stopMsg(e)); say(e.code === "verify_email" ? T("請先喺 email 撳確認連結，然後再試。", "Please confirm your email address with the link we sent you, then try again.") : T("出咗少少問題，請再試。", "Something went wrong. Please try again.")); } }
        full.ask = askNotify;
      }
      let wantNotify = false;
      async function claim() {
        body.textContent = ""; body.append(el("h2", "", NM(off) || ""), msg); say(T("處理緊…", "One moment…"), true);
        try {
          who = who || (await who0);
          const r = await call("/enrol", { method: "POST", body: { course, want: "free_places", return: o.return || location.href, lang: ZH() ? "zh" : "en" }, uid: who, tester: tk0 });
          dropPend();
          meCache = null; const m = await JaemiPay.me(true);
          window.dispatchEvent(new CustomEvent("jaemipay", { detail: { ...m, enrolled: course } }));
          F.close({ entitled: true, mode: "free_places", already: !!r.already });
        } catch (e) {
          if (e.code === "places_full") return full();
          if (stopMsg(e)) return say(stopMsg(e));
          if (e.code === "offer_changed") { off = await JaemiPay.offer(course).catch(() => off); return changed(e.message, e.mode); }
          say(e.code === "verify_email" ? T("請先喺 email 撳確認連結，然後再試。", "Please confirm your email address with the link we sent you, then try again.") : e.message || T("出咗少少問題，請再試。", "Something went wrong. Please try again."));
        }
      }

      async function pay(btn) {
        btn.disabled = true; say(off.mode === "paid" ? T("打開緊安全付款頁…", "Taking you to secure checkout…") : T("處理緊…", "One moment…"), true);
        try {
          const extra = off.mode === "paid" ? { ...(off.consent ? { consent: off.consent.version } : {}), ...(cart ? { code: cart.code || "" } : {}) } : {};
          who = who || (await who0);
          const r = await call("/enrol", { method: "POST", body: { course, want: off.mode, return: o.return || location.href, lang: ZH() ? "zh" : "en", ...extra }, uid: who, tester: tk0 });
          dropPend();
          if (r.already) { meCache = null; return owned(); }
          if (r.checkout_url) {
            try { sessionStorage.setItem(OPEN, JSON.stringify({ course, at: Date.now(), sid: r.session, code: cart ? cart.code || "" : undefined, name: NM(off), start: off.start, start_label: off.start_label, start_label_zh: off.start_label_zh, test: !!off.test, lang: o.lang })); } catch (e) {}
            F.leave(); location.href = r.checkout_url; return;
          }
          meCache = null; const m = await JaemiPay.me(true);
          window.dispatchEvent(new CustomEvent("jaemipay", { detail: { ...m, enrolled: course } }));
          say(T("報名咗！", "You're in!"), true); setTimeout(() => F.close({ entitled: true, mode: r.mode, until: r.until || null }), 700);
        } catch (e) {
          btn.disabled = false; btn._busy = false;
          if (e.code === "bad_code") { await showCart(); return say(e.message); }
          say(e.code === "verify_email" ? T("請先喺 email 撳確認連結，然後再試。", "Please confirm your email address with the link we sent you, then try again.") : e.message || T("出咗少少問題，請再試。", "Something went wrong. Please try again."));
        }
      }

      (async () => {
        if (await signedIn() && (await owns())) return off.mode === "free_places" ? F.close({ entitled: true, mode: "free_places", already: true }) : owned();
        if (off.mode === "free_places" && o.intent === "notify") { wantNotify = true; return (await signedIn()) ? (await full(), full.ask && full.ask()) : showAccount(); }
        if (off.mode === "free_places") return off.places_left === 0 ? full() : (await signedIn()) ? claim() : showAccount();
        await showCart(); const b = body.querySelector(".jpe-go"); if (b) b.focus(); })()
        .catch(() => say(T("暫時連唔到，請稍後再試。", "We can't connect right now. Please try again in a moment.")));
      void m0;
    });
  }
  // A short message after coming back from email sign-in, when no sheet is open, in the language they started in.
  async function notice(lang, h, n, again, label) {
    await new Promise((ok) => (document.body ? ok() : document.addEventListener("DOMContentLoaded", ok)));
    const L = (pair) => (lang === "zh" ? pair[0] : pair[1]), F = frame("", () => {}), box = F.box;
    box.append(el("h2", "jpe-c2", L(h)), el("p", "jpe-n jpe-c2", L(n)));
    if (again) { const b = el("button", "jpe-go", L(label || ["再試一次", "Try again"])); b.type = "button"; b.addEventListener("click", () => { F.close(); again(); }); box.append(b); }
    const x = el("button", again ? "jpe-later" : "jpe-go", L(again ? ["遲啲先", "Not now"] : ["好", "OK"])); x.type = "button"; x.addEventListener("click", () => F.close()); box.append(x);
    (again ? box.querySelector(".jpe-go") : x).focus();
  }
  // The tester link on this device no longer works: say so, and offer to carry on without it.
  function testerGone(lang, text) { notice(lang, ["測試連結用唔到", "This test link can't be used"], [text, text], () => { try { localStorage.removeItem(TKEY); } catch (e) {} location.reload(); }, ["唔用測試連結，繼續", "Continue without the test link"]); }
  // Who is this for? Shown when the account signed in now isn't the one that signed in for the press.
  async function askWho(lang, email) {
    await new Promise((ok) => (document.body ? ok() : document.addEventListener("DOMContentLoaded", ok)));
    const L = (pair) => (lang === "zh" ? pair[0] : pair[1]);
    return new Promise((res) => {
      const F = frame("", (v) => res(!!(v && v.yes))), box = F.box;
      box.append(el("h2", "jpe-c2", L(["繼續之前確認一下", "Before we carry on"])), el("p", "jpe-n jpe-c2", L(["你而家用緊呢個帳戶登入：", "You're signed in as:"]) + " " + email), el("p", "jpe-n jpe-c2", L(["係咪用呢個帳戶完成你啱先嘅要求？", "Should we finish your earlier request with this account?"])));
      const y = el("button", "jpe-go", L(["係，用呢個帳戶", "Yes, use this account"])); y.type = "button"; y.addEventListener("click", () => F.close({ yes: true }));
      const n = el("button", "jpe-later", L(["唔係我，取消", "Not me, cancel"])); n.type = "button"; n.addEventListener("click", () => F.close({ yes: false }));
      box.append(y, n); y.focus();
    });
  }
  // After paying: a warm welcome with one button into the course.
  async function welcome(w) {
    if (!w.name && w.course) { const o2 = await JaemiPay.offer(w.course).catch(() => null); if (o2) Object.assign(w, { name: o2.name, start: o2.start, start_label: o2.start_label, start_label_zh: o2.start_label_zh }); }
    const F = frame(w.name || "", () => {}), box = F.box;
    const go = el("button", "jpe-go", w.start_label ? T(w.start_label_zh || w.start_label, w.start_label) : T("開始", "Start"));
    go.addEventListener("click", () => { F.close({ entitled: true, redirect: !!w.start }); if (w.start) location.hash = w.start; });
    box.append(el("div", "jpe-ok", "✓"), el("h2", "jpe-c2", T("報名成功！", "You're in!")),
      el("p", "jpe-n jpe-c2", T("付款成功。歡迎加入 " + (w.name || "") + "。課程仍然提供期間，你可以繼續使用。", "Payment successful. Welcome to " + (w.name || "the course") + ". You have access for as long as we offer it.")));
    if (w.test) box.append(el("p", "jpe-s", T("測試購買：冇收到任何錢。", "Test purchase: no money was taken.")));
    box.append(go); const x = el("button", "jpe-later", T("關閉", "Close")); x.type = "button"; x.addEventListener("click", () => F.close()); box.append(x);
    go.focus();
  }
  // Back from Stripe without paying (Back button, cancelled, or the page was closed): the same cart, nothing lost.
  async function reopenCart() {
    let p = null; try { p = JSON.parse(sessionStorage.getItem(OPEN) || "null"); sessionStorage.removeItem(OPEN); } catch (e) {}
    if (!p || !p.course || Date.now() - p.at > 2 * 3600e3) return;
    document.querySelectorAll(".jpe-veil").forEach((v) => v.remove());
    if (p.sid) { const r = await call("/confirm", { method: "POST", anon: true, body: { session: p.sid } }).catch(() => null); if (r && r.paid) { try { sessionStorage.setItem(OPEN, JSON.stringify(p)); } catch (e) {} return settle(p.sid, p); } }
    JaemiPay.enrol(p.course, { code: p.code, lang: p.lang, note: T("冇收到任何錢。你嘅購物車保持原樣，準備好就可以繼續。", "No payment was taken. Your basket is just as you left it.") });
  }
  window.addEventListener("pageshow", (e) => { if (e.persisted && !new URLSearchParams(location.search).get("paid")) reopenCart(); });
  window.JaemiPay = JaemiPay;

  // Back from Stripe: a clear waiting screen at once, confirm by the session id (no wait for sign-in), then the welcome.
  // The ?paid= stays in the address until it's settled, so a refresh carries on instead of losing the payment.
  async function settle(sid, w) {
    const go = () => new Promise((ok) => (document.body ? ok() : document.addEventListener("DOMContentLoaded", ok)));
    await go();
    const F = frame(T("確認付款", "Confirming your payment"), () => {}), box = F.box;
    const spin = el("div", "jpe-spin"), h = el("h2", "jpe-c2", T("確認緊你嘅付款…", "Confirming your payment…")), n = el("p", "jpe-n jpe-c2", T("幾秒就得。請唔好重新載入、撳返回或者再付款。", "This takes a few seconds. Please don't refresh, press Back or pay again."));
    box.append(spin, h, n);
    const clean = () => { try { const u = new URL(location.href); u.searchParams.delete("paid"); history.replaceState(null, "", u.pathname + u.search + u.hash); } catch (e) {} };
    let r = null;
    for (let tries = 0; tries < 20; tries++) {
      try { r = await call("/confirm", { method: "POST", anon: true, body: { session: sid } }); } catch (e) { r = null; }
      if (r && (r.paid || r.expired || r.status)) break;
      if (tries === 6) n.textContent = T("Stripe 仲處理緊，請再等一陣。你嘅付款係安全嘅。", "Still waiting for Stripe. Your payment is safe, so please wait a moment.");
      await new Promise((ok) => setTimeout(ok, tries < 6 ? 600 : 1500));
    }
    try { sessionStorage.removeItem(OPEN); } catch (e) {}
    if (r && r.paid) {
      clean(); meCache = null; F.leave(); box.closest(".jpe-veil").remove();
      const course = (w && w.course) || Object.keys(r.courses || {})[0];
      window.dispatchEvent(new CustomEvent("jaemipay", { detail: { justPaid: true, enrolled: course, courses: r.courses || {} } }));
      welcome({ ...(w || {}), course, test: r.test });
      return;
    }
    clean(); spin.remove();
    if (r && r.status && !r.paid) { h.textContent = T("呢張訂單已經退款", "This order was refunded"); n.textContent = T("佢唔會再開啟課程。你可以隨時喺課程頁再買。", "It no longer opens the course. You can buy the course again on its page at any time."); }
    else if (r && r.expired) { h.textContent = T("付款未完成", "Payment not completed"); n.textContent = T("冇收到任何錢。你可以隨時再試。", "No money was taken. You can try again any time."); }
    else { h.textContent = T("你嘅付款係安全嘅", "Your payment is safe"); n.textContent = T("Stripe 仲未確認完。一確認，課程就會自動喺你個帳戶開啟，唔使再付款。", "Stripe is still confirming your payment. The course will appear in your account as soon as it does. There's no need to pay again."); }
    const x = el("button", "jpe-go", T("好", "OK")); x.addEventListener("click", () => F.close()); box.append(x);
    window.dispatchEvent(new CustomEvent("jaemipay", { detail: { justPaid: false, pending: !(r && r.expired) } }));
  }
  const sid = new URLSearchParams(location.search).get("paid");
  if (sid && /^cs_[A-Za-z0-9_]{10,200}$/.test(sid)) {
    let w = null; try { w = JSON.parse(sessionStorage.getItem(OPEN) || "null"); } catch (e) {}
    JaemiPay.ready = settle(sid, w);
  } else JaemiPay.ready = (async () => {
    // Back from the Jaemi Member page after "Use email": finish what they pressed without another tap.
    const all0 = pends(); Object.entries(all0).forEach(([k, x]) => { if (!x || !x.course || Date.now() - x.at > 86400000) delete all0[k]; }); savePends(all0);
    const mine = all0[myPendId()];
    const A0 = mine || Object.values(all0).some((x) => x.uid) ? await auth().catch(() => null) : null, u0 = A0 && A0.currentUser;
    // This tab's own press first; otherwise only a press already tied to the account that is signed in now.
    const p = mine || (u0 && Object.values(all0).filter((x) => x.uid === u0.uid).sort((x, y) => y.at - x.at)[0]);
    if (!p) { if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", reopenCart); else reopenCart(); return; }
    const A = await auth().catch(() => null), u = A && A.currentUser;
    if (!u) return;
    // Only for the account that signed in for this press (Jamie 26 Dec): an account that was already signed in before
    // the press, or a different account later, never picks it up.
    if (p.uid && p.uid !== u.uid) return;
    if (!p.uid) {
      // Tied only by the sign-in made for this press on the member page (it records which account signed in there).
      // Anything else (an account that was already signed in, or one signed in on another tab) must be confirmed.
      let tied = ""; try { tied = localStorage.getItem("jpay_pend_uid:" + p.id) || ""; } catch (e) {}
      if (tied !== u.uid && !(await askWho(p.lang === "zh" ? "zh" : "en", u.email || ""))) { dropPend(p.id); return; }
      p.uid = u.uid; const all = pends(); all[p.id] = p; savePends(all);
    }
    const lang = p.lang === "zh" ? "zh" : "en", say2 = (zh, en) => (lang === "zh" ? zh : en);
    const tell = (d) => window.dispatchEvent(new CustomEvent("jaemipay", { detail: { course: p.course, ...d } }));
    // Another account signed in, or test mode changed in another tab, since the press: send nothing, say so.
    const stopped = (e) => {
      if (e.code === "account_changed") { notice(lang, ["已經轉咗帳戶", "A different account is signed in"], ["你啱先嘅要求屬於另一個帳戶，所以我哋冇用而家呢個帳戶送出。用返原本個帳戶登入，就會自動完成。", "Your earlier request belongs to another account, so nothing was sent for this one. Sign back in with the original account and it will finish by itself."]); return true; }
      if (e.code === "test_mode_changed") { dropPend(p.id); notice(lang, ["測試模式改咗", "Test mode changed"], ["測試模式喺另一個分頁改咗，所以我哋冇送出你啱先嘅要求。請重新再撳一次。", "Test mode was changed in another tab, so your earlier request wasn't sent. Please press the button again."]); return true; }
      if (e.code === "press_missing") { dropPend(p.id); notice(lang, ["冇送出", "Nothing was sent"], ["出咗少少問題，所以我哋冇送出你啱先嘅要求。請重新載入呢頁，再撳一次。", "Something went wrong, so your earlier request wasn't sent. Please reload this page and press the button again."]); return true; }
      return false;
    };
    const confirmFirst = (what) => notice(lang, ["請先確認你嘅 email", "Please confirm your email address"], ["我哋已經寄咗確認連結去你個 email。撳完連結再返嚟呢頁，我哋就會自動幫你" + (what === "notify" ? "登記" : "完成") + "。", "We've sent a confirmation link to your email. Once you've clicked it, come back to this page and we'll " + (what === "notify" ? "save your request" : "finish for you") + " automatically."]);
    if (p.notify || p.want === "notify") { // places had gone: they pressed "Email me when it goes on sale", then signed in by email
      // Kept pending until the server confirms (Jamie 26 Dec): an unconfirmed email or a failed call keeps the request.
      const tryNotify = async () => {
        try {
          await call("/notify", { method: "POST", body: { course: p.course, lang }, uid: p.uid, tester: p.tester });
          dropPend(p.id); tell({ notify: true });
          notice(lang, ["搞掂", "Done"], ["課程開售時，我哋會用 email 通知你一次。", "We'll email you once when the course goes on sale."]);
        } catch (e) {
          tell({ notify: false, error: e.code || "error" });
          if (e.code === "verify_email") confirmFirst("notify");
          else if (e.code === "tester_invalid") { dropPend(p.id); testerGone(lang, e.message); }
          else if (stopped(e)) {}
          else if (e.code === "places_open") { dropPend(p.id); notice(lang, ["而家有免費名額", "Free places are available"], [e.message, e.message], () => JaemiPay.enrol(p.course, { lang, only: "free_places" }), ["領取我嘅免費名額", "Get my free place"]); }
          else if (e.code === "on_sale") { dropPend(p.id); notice(lang, ["課程已經開售", "The course is on sale now"], [e.message, e.message]); }
          else notice(lang, ["未能登記", "We couldn't save your request"], ["可能係網絡問題，請再試一次。", "This may be a connection problem. Please try again."], tryNotify);
        }
      };
      return tryNotify();
    }
    if (p.consent !== undefined || p.want === "paid") { // paid: show the basket again, signed in now, same code; nothing is bought without Pay
      dropPend(p.id);
      await new Promise((ok) => (document.body ? ok() : document.addEventListener("DOMContentLoaded", ok)));
      return JaemiPay.enrol(p.course, { lang: p.lang, code: p.code });
    }
    // Free (a free place or free beta): the server checks that the same free offer is still on (want), so this can
    // never become a checkout. Anything else is shown as information.
    const tryFree = async () => {
      try {
        await call("/enrol", { method: "POST", body: { course: p.course, want: p.want || "free_places", return: location.href, lang }, uid: p.uid, tester: p.tester });
        dropPend(p.id);
        meCache = null; tell({ ...(await JaemiPay.me(true)), enrolled: p.course });
      } catch (e) {
        if (e.code === "verify_email") return confirmFirst("free");
        if (e.code === "tester_invalid") { dropPend(p.id); return testerGone(lang, e.message); }
        if (stopped(e)) return;
        if (!e.code || ["network", "error", "server_error"].includes(e.code) || (e.status || 0) >= 500) return notice(lang, ["未能完成", "We couldn't finish that"], ["可能係網絡問題，請再試一次。", "This may be a connection problem. Please try again."], tryFree);
        dropPend(p.id);
        if (e.code === "places_full") tell({ error: "places_full" });
        else if (e.code === "offer_changed") { tell({ error: "offer_changed", mode: e.mode }); notice(lang, ["課程有變", "This course has changed"], [e.message, e.message]); }
        else notice(lang, ["未能完成", "We couldn't finish that"], [e.message || "請聯絡我哋。", e.message || "Please contact us."]);
      }
    };
    return tryFree();
  })();
})();
