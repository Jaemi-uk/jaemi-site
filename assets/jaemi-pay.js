/* Jaemi Pay client: use the one payment system from any Jaemi page.
   <script src="/assets/jaemi-pay.js"></script>, then:
     await JaemiPay.me()                         -> {signedIn, uid, email, courses:{b1:true}, all}
     await JaemiPay.has('b1')                     -> true / false
     await JaemiPay.catalog()                     -> [{product:'course_b1', name, price:'£19.99', courses:['b1']}]
     await JaemiPay.buy('course_b1', {lang:'zh'}) -> goes to Stripe Checkout (asks to sign in first if needed)
     await JaemiPay.content('b1', 'lessons-paid.json') -> the paid file, or throws {code:'not_purchased'|'sign_in'}
   After Stripe sends the learner back (?paid=cs_...), the purchase is confirmed automatically
   and a "jaemipay" event fires on window with the new access. */
(() => {
  if (window.JaemiPay) return;
  const API = window.JAEMI_PAY_API || "https://api.jaemispace.com/v1";
  const FB = window.JFB || { apiKey: "AIzaSyCg6UO5-IkB3JoPZdxlchuX2e3ZYtotszQ", authDomain: "jaemi-member.firebaseapp.com", projectId: "jaemi-member", appId: "1:159629659551:web:37e4a38a59b7e61cfb41aa" };
  const G = "https://www.gstatic.com/firebasejs/10.12.2/";
  let authP = null, meCache = null;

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
    const t = opt.anon ? null : await idToken();
    if (!opt.anon && !t) throw Object.assign(new Error("Please sign in to Jaemi Member."), { code: "sign_in", status: 401 });
    const h = {}; if (t) h.authorization = "Bearer " + t; if (opt.body) h["content-type"] = "application/json";
    const r = await fetch(API + path, { method: opt.method || "GET", headers: h, body: opt.body ? JSON.stringify(opt.body) : undefined });
    if (opt.raw && r.ok) return r;
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.message || "Request failed"), { code: j.error || "error", status: r.status });
    return j;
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
  };
  window.JaemiPay = JaemiPay;

  // Back from Stripe: confirm the purchase, tidy the address bar, tell the page.
  const sid = new URLSearchParams(location.search).get("paid");
  if (sid && /^cs_/.test(sid)) {
    JaemiPay.ready = (async () => {
      try {
        const r = await call("/confirm", { method: "POST", body: { session: sid } });
        meCache = null; const m = await JaemiPay.me(true);
        window.dispatchEvent(new CustomEvent("jaemipay", { detail: { ...m, justPaid: !!r.paid } }));
      } catch (e) { window.dispatchEvent(new CustomEvent("jaemipay", { detail: { error: e.code || "error" } })); }
      const u = new URL(location.href); u.searchParams.delete("paid"); history.replaceState(null, "", u.pathname + u.search + u.hash);
    })();
  } else JaemiPay.ready = Promise.resolve();
})();
