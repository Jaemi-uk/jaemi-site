const V = "10.12.2", G = "https://www.gstatic.com/firebasejs/" + V + "/";
const C = window.JACCT || {}, ZH = C.lang === "zh", T = (z, e) => (ZH ? z : e);
const root = document.documentElement;
const box = document.getElementById("acct");
const css = `
#acct{position:relative;display:inline-flex;align-items:center}
.ac-btn{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:4px 12px 4px 4px;border-radius:999px;border:2px solid #5BE49B;background:#12261F;color:#EAFBF2;font:700 14px Inter,system-ui,sans-serif;cursor:pointer;max-width:220px}
.ac-btn:focus-visible{outline:3px solid #3D7BFF;outline-offset:2px}
.ac-av{flex:none;width:32px;height:32px;border-radius:50%;display:grid;place-items:center;background:#5BE49B;color:#0B0F17;font:800 15px Poppins,Inter,sans-serif;overflow:hidden}
.ac-av img{width:100%;height:100%;object-fit:cover}
.ac-nm{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ac-dot{width:10px;height:10px;border-radius:50%;background:#FFB020;flex:none}
.ac-menu{position:absolute;right:0;top:calc(100% + 8px);z-index:50;min-width:250px;background:#fff;color:#0B1A4A;border-radius:16px;box-shadow:0 18px 40px rgba(0,0,0,.28);padding:8px;font:15px Inter,system-ui,sans-serif}
.ac-menu[hidden]{display:none}
.ac-hd{padding:10px 12px 12px;border-bottom:1px solid #E3E8F4;margin-bottom:6px}
.ac-hd b{display:block;font-size:16px}.ac-hd small{color:#5E6A8C;word-break:break-all}
.ac-ok{display:inline-block;margin-top:6px;background:#E8F8F4;color:#0B6E5D;border-radius:999px;padding:2px 10px;font-size:12px;font-weight:700}
.ac-warn{display:inline-block;margin-top:6px;background:#FFF3D6;color:#7A5200;border-radius:999px;padding:2px 10px;font-size:12px;font-weight:700}
.ac-it{display:flex;align-items:center;gap:10px;width:100%;min-height:46px;padding:10px 12px;border:0;border-radius:10px;background:none;color:inherit;font:600 15px Inter,system-ui,sans-serif;text-align:left;text-decoration:none;cursor:pointer}
.ac-it:hover,.ac-it:focus-visible{background:#F1F5FD;outline:none}
.ac-out{color:#B3261E}
.ac-in{display:inline-flex;align-items:center;min-height:44px;padding:8px 14px;border-radius:999px;border:1px solid #25324A;background:#121A28;color:#EEF3FA;font:600 14px Inter,system-ui,sans-serif;text-decoration:none}
.ac-top{position:fixed;right:16px;bottom:calc(18px + env(safe-area-inset-bottom,0px));z-index:85;width:48px;height:48px;border-radius:999px;border:2px solid #5BE49B;background:#0B0F17;color:#5BE49B;font:800 22px Inter,system-ui,sans-serif;cursor:pointer;box-shadow:0 8px 22px rgba(0,0,0,.35);opacity:0;visibility:hidden;transform:translateY(8px);transition:opacity .2s,transform .2s,visibility .2s}.ac-top.on{opacity:1;visibility:visible;transform:none}.ac-top:hover{background:#5BE49B;color:#0B0F17}
@media(max-width:430px){header .wm{display:none!important}header .tb,header .btn{padding-left:9px!important;padding-right:9px!important}.ac-top{width:46px;height:46px;right:12px}.ac-nm{max-width:60px}}
html[data-auth=in] [data-acct=guest]{display:none!important}
html:not([data-auth=in]) [data-acct=member]{display:none!important}
@media(max-width:560px){.ac-nm{max-width:64px;font-size:13px}.ac-btn{padding:3px 8px 3px 3px;gap:6px}.ac-av{width:28px;height:28px;font-size:13px}.ac-in{padding:8px 10px;font-size:13px}}
`;
const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
const here = () => location.href.split("#")[0] + location.hash;
const memberURL = (hash) => (C.member || "/member/") + "?next=" + encodeURIComponent(here()) + "&return=" + encodeURIComponent(here()) + (hash || "");
// Preserve the source page separately from the successful-login destination.
function rememberMemberOrigin(a) {
  if (!a || !a.href) return;
  try {
    const u = new URL(a.href, location.href);
    if (u.origin !== location.origin || !/^\/member(?:\/zh)?\/?$/.test(u.pathname)) return;
    if (a.hasAttribute("data-member-current")) {
      u.searchParams.set("next", here());
      u.searchParams.set("return", here());
    } else if (!u.searchParams.has("return")) u.searchParams.set("return", here());
    a.href = u.href;
  } catch (_) {}
}
document.querySelectorAll("a[href]").forEach(rememberMemberOrigin);
["click", "contextmenu"].forEach(name => document.addEventListener(name, e => {
  rememberMemberOrigin(e.target.closest && e.target.closest("a[href]"));
}, true));
const esc = (s) => String(s || "").replace(new RegExp("[&<>\"]", "g"), (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
function flag(on) { try { if (on) { localStorage.setItem("jaemi_member", "1"); localStorage.setItem("lituk10_member", "1") } else { localStorage.removeItem("jaemi_member"); localStorage.removeItem("lituk10_member") } } catch (e) {} }
const verified = (u) => u && (u.emailVerified || (u.providerData || []).some((p) => p.providerId === "google.com"));

function guest() {
  root.dataset.auth = "out";
  if (!box || box.dataset.noGuest === "1") { if (box) box.innerHTML = ""; return; }
  box.innerHTML = `<a class="ac-in" href="${esc(memberURL("#login"))}">${T("登入", "Log in")}</a>`;
}
function member(u, A, Au) {
  const ok = verified(u);
  root.dataset.auth = ok ? "in" : "pending";
  if (!box) return;
  const name = u.displayName || (u.email || "").split("@")[0];
  const ini = (name || "?").trim().charAt(0).toUpperCase();
  const av = u.photoURL ? `<img src="${esc(u.photoURL)}" alt="" referrerpolicy="no-referrer">` : esc(ini);
  box.innerHTML = `<button class="ac-btn" type="button" aria-haspopup="true" aria-expanded="false" aria-label="${esc(T("你嘅帳戶：", "Your account: ") + name)}">
   <span class="ac-av" aria-hidden="true">${av}</span><span class="ac-nm">${esc(name)}</span>${ok ? "" : '<span class="ac-dot" aria-hidden="true"></span>'}</button>
   <div class="ac-menu" role="menu" hidden>
    <div class="ac-hd"><b>${esc(name)}</b><small>${esc(u.email || "")}</small><br>${ok ? `<span class="ac-ok">✓ ${T("已登入 Jaemi 會員", "Signed in to Jaemi")}</span>` : `<span class="ac-warn">${T("未開通：請撳 email 入面條連結", "Not activated: click the link in your email")}</span>`}</div>
    ${ok ? "" : `<a class="ac-it" role="menuitem" href="${esc(memberURL(""))}">📬 ${T("開通帳戶", "Activate my account")}</a>`}
    <a class="ac-it" role="menuitem" href="${ZH ? "/member/zh/courses/" : "/member/courses/"}">📚 ${T("我嘅課程同進度", "My courses and progress")}</a>
    <a class="ac-it" role="menuitem" href="${ZH ? "/member/zh/orders/" : "/member/orders/"}">🧾 ${T("訂單同付款", "Orders and payments")}</a>
    <a class="ac-it" role="menuitem" href="${esc(C.courses || "/education/")}">🎓 ${T("所有課程", "All courses")}</a>
    <a class="ac-it" role="menuitem" href="${ZH ? "/member/zh/" : "/member/"}">👤 ${T("我嘅帳戶", "My account")}</a>
    <button class="ac-it ac-out" role="menuitem" type="button">↩ ${T("登出", "Log out")}</button>
   </div>`;
  const b = box.querySelector(".ac-btn"), m = box.querySelector(".ac-menu");
  const close = () => { m.hidden = true; b.setAttribute("aria-expanded", "false") };
  b.onclick = (e) => { e.stopPropagation(); const o = m.hidden; m.hidden = !o; b.setAttribute("aria-expanded", String(o)); if (o) m.querySelector(".ac-it").focus() };
  document.addEventListener("click", (e) => { if (!box.contains(e.target)) close() });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !m.hidden) { close(); b.focus() } });
  box.querySelector(".ac-out").onclick = async () => {
    close(); flag(false);
    try { await Au.signOut(A) } catch (e) {}
    try { sessionStorage.setItem("jaemi_toast", T("你已經登出。", "You're logged out.")) } catch (e) {}
    location.reload();
  };
}
function toast() {
  let m = null; try { m = sessionStorage.getItem("jaemi_toast"); sessionStorage.removeItem("jaemi_toast") } catch (e) {}
  if (!m) return;
  const d = document.createElement("div"); d.setAttribute("role", "status");
  d.style.cssText = "position:fixed;left:50%;top:76px;transform:translateX(-50%);z-index:60;background:#0B0F17;color:#fff;border:2px solid #5BE49B;border-radius:999px;padding:10px 18px;font:700 15px Inter,system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.3)";
  d.textContent = "✓ " + m; document.body.appendChild(d); setTimeout(() => d.remove(), 3500);
}
toast();
document.addEventListener("click", (e) => {
  const a = e.target.closest && e.target.closest('a[href^="mailto:"]');
  if (!a || !/Error%20report|Error report/i.test(a.getAttribute("href") || "")) return;
  e.preventDefault(); fb(a.getAttribute("href"));
});
function fb(mailto) {
  const d = document.createElement("div");
  d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true"); d.setAttribute("aria-labelledby", "fb-h");
  d.style.cssText = "position:fixed;inset:0;z-index:90;background:rgba(5,9,25,.6);display:grid;place-items:center;padding:16px";
  d.innerHTML = `<form style="background:#fff;color:#0B1A4A;border-radius:20px;padding:22px;width:min(440px,100%);box-sizing:border-box;font:16px Inter,system-ui,sans-serif;box-shadow:0 20px 50px rgba(0,0,0,.3)">
   <h2 id="fb-h" style="margin:0 0 6px;font:800 22px Poppins,Inter,sans-serif">${T("見到錯？話我哋知", "Spotted a mistake? Tell us")}</h2>
   <p style="margin:0 0 12px;color:#44517A;font-size:15px">${T("我哋會連埋呢一頁嘅地址一齊收到。", "We'll get the address of this page with your message.")}</p>
   <label style="display:block;font-weight:700;margin-bottom:6px" for="fb-t">${T("邊度有問題？", "What's wrong?")}</label>
   <textarea id="fb-t" required maxlength="1500" rows="4" style="width:100%;box-sizing:border-box;font:inherit;border:2px solid #D3DBF0;border-radius:12px;padding:10px"></textarea>
   <label style="display:block;font-weight:700;margin:10px 0 6px" for="fb-e">${T("你嘅 email（想我哋回覆先填）", "Your email (only if you'd like a reply)")}</label>
   <input id="fb-e" type="email" autocomplete="email" style="width:100%;box-sizing:border-box;font:inherit;border:2px solid #D3DBF0;border-radius:12px;padding:10px;min-height:48px">
   <p id="fb-s" role="status" style="min-height:1.4em;margin:10px 0 0;font-weight:700"></p>
   <div style="display:flex;gap:10px;margin-top:8px;flex-wrap:wrap"><button type="submit" style="flex:1;min-height:50px;border:0;border-radius:14px;background:#5BE49B;color:#0B0F17;font:800 16px Inter,sans-serif;cursor:pointer">${T("送出", "Send")}</button>
   <button type="button" id="fb-x" style="min-height:50px;padding:0 18px;border:2px solid #D3DBF0;border-radius:14px;background:#fff;font:700 15px Inter,sans-serif;cursor:pointer">${T("取消", "Cancel")}</button></div>
   <p style="margin:12px 0 0;font-size:13px;color:#5E6A8C">${T("或者直接 email：", "Or email us: ")}<a class="fb-mail" href="${esc(mailto)}" style="color:#0B8F79">hello@jaemispace.com</a></p></form>`;
  document.body.appendChild(d);
  d.querySelector(".fb-mail").addEventListener("click", (e) => { e.stopPropagation(); location.href = mailto; e.preventDefault() });
  const back = document.activeElement, f = d.querySelector("form");
  const x = () => { d.parentNode && d.parentNode.removeChild(d); if (back && back.focus) back.focus() };
  d.querySelector("#fb-x").onclick = x; d.onclick = (e) => { if (e.target === d) x() };
  d.addEventListener("keydown", (e) => { if (e.key === "Escape") x() });
  d.querySelector("#fb-t").focus();
  f.onsubmit = async (e) => {
    e.preventDefault(); const t = d.querySelector("#fb-t").value.trim(), em = d.querySelector("#fb-e").value.trim(), s = d.querySelector("#fb-s");
    if (!t) { s.style.color = "#C8324A"; s.textContent = T("請寫低邊度有問題。", "Please tell us what's wrong."); return }
    if (em && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { s.style.color = "#C8324A"; s.textContent = T("email 格式唔啱。", "That email doesn't look right."); return }
    s.style.color = "#0B8F79"; s.textContent = T("送緊…", "Sending…");
    try {
      const r = await fetch("https://api.hsforms.com/submissions/v3/integration/submit/248125260/bd9aabce-4e47-49e4-b1fb-5f827e81288e", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fields: [{ objectTypeId: "0-1", name: "message", value: ("[Feedback] " + location.href + "\n" + t + (em ? "\nReply to: " + em : "")).slice(0, 1900) }], context: { pageUri: location.href.slice(0, 500), pageName: "Feedback" } }) });
      if (!r.ok) throw 0;
      s.textContent = "✓ " + T("收到，多謝你！", "Thank you, we've got it!"); setTimeout(x, 1600);
    } catch (err) { s.style.color = "#C8324A"; s.textContent = T("送唔到，請用下面嘅 email。", "Couldn't send. Please use the email link below.") }
  };
}
if (box && !document.getElementById("totop")) {
  const tb = document.createElement("button"); tb.type = "button"; tb.className = "ac-top"; tb.textContent = "↑";
  tb.setAttribute("aria-label", T("返回頂部", "Back to top")); tb.onclick = () => scrollTo({ top: 0, behavior: "smooth" });
  document.body.appendChild(tb);
  const upd = () => { tb.classList.toggle("on", scrollY > 300); const ck = document.querySelector(".ck-bar"); tb.style.bottom = ck ? (innerHeight - ck.getBoundingClientRect().top + 12) + "px" : "" };
  addEventListener("scroll", upd, { passive: true }); addEventListener("resize", upd); addEventListener("click", () => setTimeout(upd, 50)); setTimeout(upd, 800); upd();
}
/* Education phone header + one ☰ menu on guide, hub, home and readable lesson pages (Jaemi 1 Jan 2027).
   Phones: cat logo left; round account picture (or round sign-in icon) + ☰ right. Everything else lives in ☰,
   in the same order as the course menu: language, this course, account, courses, hub, homes. */
(function eduNav() {
  const hd = document.querySelector("header#top.top"), tools = hd && hd.querySelector(".tools");
  if (!hd || !tools || document.querySelector("header.jx-top") || !/^\/education\//.test(location.pathname) || hd.querySelector(".ac-mbtn")) return;
  const si = tools.querySelector("a.si"), jn = tools.querySelector("a.tb.p"), lg = tools.querySelector("#lg"), P = ZH ? "/education/zh/" : "/education/", M = ZH ? "/member/zh/" : "/member/";
  const icon = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23EEF3FA' stroke-width='2' stroke-linecap='round'%3E%3Ccircle cx='12' cy='8' r='4'/%3E%3Cpath d='M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6'/%3E%3C/svg%3E";
  const st = document.createElement("style");
  st.textContent = `.ac-mbtn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:44px;min-width:44px;padding:0 12px;border-radius:999px;border:1px solid #25324A;background:#121A28;color:#EEF3FA;font:700 14px Inter,system-ui,sans-serif;cursor:pointer}
.ac-gi,.ac-lb{display:none}
#jx-elang{position:fixed;z-index:96;min-width:190px;background:#fff;color:#0B1A4A;border:1px solid #DCE3F2;border-radius:14px;box-shadow:0 12px 40px rgba(10,18,48,.25);padding:6px;font:15px Inter,system-ui,sans-serif}#jx-elang[hidden]{display:none}
#jx-elang .mi{display:flex;align-items:center;min-height:44px;padding:10px 12px;border-radius:10px;color:inherit;text-decoration:none;font-weight:600}#jx-elang .mi.cur{background:#E8F8F4;font-weight:800}#jx-elang a.mi:hover,#jx-elang a.mi:focus-visible{background:#F1F5FD;outline:none}
#jx-emenu{position:fixed;right:max(8px,calc((100vw - 1100px)/2 + 8px));width:min(340px,calc(100vw - 16px));overflow:auto;background:#fff;color:#0B1A4A;border:1px solid #DCE3F2;border-radius:16px;box-shadow:0 12px 40px rgba(10,18,48,.25);z-index:95;padding:6px;font:15px Inter,system-ui,sans-serif}
#jx-emenu[hidden],#jx-escrim[hidden]{display:none}#jx-escrim{position:fixed;inset:0;background:rgba(10,18,48,.25);z-index:94}
#jx-emenu .mh{font-size:12px;font-weight:800;letter-spacing:.04em;text-transform:uppercase;color:#5E6A8C;padding:10px 10px 4px}
#jx-emenu .mi{display:flex;align-items:center;gap:10px;width:100%;box-sizing:border-box;min-height:44px;padding:10px;border:0;border-radius:10px;background:none;color:inherit;font:600 15px Inter,system-ui,sans-serif;text-align:left;text-decoration:none;cursor:pointer}
#jx-emenu .mi:hover,#jx-emenu .mi:focus-visible{background:#F1F5FD;outline:none}#jx-emenu .mi.cur{background:#E8F8F4;font-weight:800}
#jx-emenu .mlang{display:flex;gap:6px;padding:2px 4px 6px}#jx-emenu .mlang .mi{flex:1;justify-content:center;border:1.5px solid #DCE3F2;font-weight:700}#jx-emenu .mlang .mi.cur{border-color:#0B8F79}
@media(max-width:640px){header#top.top .beta,header#top.top .back,header#top.top .gnav,header#top.top #lg,header#top.top .tools a[data-acct=guest].tb,header#top.top .wm{display:none!important}
header#top.top .tools{margin-left:auto;display:flex;align-items:center;gap:8px}
html:not([data-auth=in]):not([data-auth=pending]) header#top.top .ac-gi{display:inline-flex;order:1;width:44px;height:44px;border-radius:50%;border:1px solid #25324A;background:#121A28 url("${icon}") center/22px no-repeat}
header#top.top .ac-lb{display:inline-flex;order:0;align-items:center;gap:4px;height:44px;min-width:44px;padding:0 11px;border-radius:999px;border:1px solid #25324A;background:#121A28;color:#EEF3FA;font:800 14px Inter,system-ui,sans-serif;cursor:pointer}
header#top.top #acct{order:1}header#top.top .ac-mbtn{order:2;width:44px;height:44px;padding:0;border-radius:50%;font-size:19px}header#top.top .ac-mbtn .t{display:none}
header#top.top #acct .ac-nm{display:none}header#top.top #acct .ac-btn{position:relative;width:44px;height:44px;padding:0;gap:0;justify-content:center;border-radius:50%}
header#top.top #acct .ac-av{width:36px;height:36px;font-size:16px}header#top.top #acct .ac-dot{position:absolute;right:0;top:0}}`;
  document.head.appendChild(st);
  const gi = document.createElement("a"); gi.className = "ac-gi"; gi.href = si ? si.href : memberURL("#login"); gi.setAttribute("aria-label", T("登入", "Log in"));
  const b = document.createElement("button"); b.type = "button"; b.className = "ac-mbtn"; b.setAttribute("aria-haspopup", "true"); b.setAttribute("aria-expanded", "false"); b.setAttribute("aria-controls", "jx-emenu"); b.setAttribute("aria-label", T("選單", "Menu"));
  b.innerHTML = '<span aria-hidden="true">☰</span><span class="t">' + T("選單", "Menu") + "</span>";
  if (lg) {
    const lb = document.createElement("button"); lb.type = "button"; lb.className = "ac-lb"; lb.setAttribute("aria-haspopup", "true"); lb.setAttribute("aria-expanded", "false"); lb.setAttribute("aria-controls", "jx-elang");
    lb.setAttribute("aria-label", T("語言：繁體·香港", "Language: English")); lb.innerHTML = '<span aria-hidden="true">🌐</span><span>' + (ZH ? "繁" : "EN") + "</span>";
    tools.insertBefore(lb, tools.firstChild);
    const lp = document.createElement("div"); lp.id = "jx-elang"; lp.setAttribute("role", "menu"); lp.hidden = true;
    lp.innerHTML = `<span class="mi cur" role="menuitem" aria-current="true">${ZH ? "繁體·香港" : "English"}</span><a class="mi" role="menuitem" href="${esc(lg.href)}" hreflang="${esc(lg.getAttribute("hreflang") || "")}">${ZH ? "English" : "繁體·香港"}</a>`;
    document.body.appendChild(lp);
    const lc = () => { lp.hidden = true; lb.setAttribute("aria-expanded", "false") };
    lb.onclick = (e) => { e.stopPropagation(); if (!lp.hidden) return lc(); const r = lb.getBoundingClientRect(); lp.style.top = Math.round(r.bottom + 6) + "px"; lp.style.right = Math.max(8, Math.round(innerWidth - r.right)) + "px"; lp.hidden = false; lb.setAttribute("aria-expanded", "true"); const a = lp.querySelector("a"); if (a) a.focus({ preventScroll: true }) };
    document.addEventListener("click", (e) => { if (!lp.hidden && !lp.contains(e.target) && !lb.contains(e.target)) lc() });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !lp.hidden) { lc(); lb.focus() } });
  }
  /* Switching language keeps the reader at the same place on the same page. */
  document.addEventListener("click", (e) => {
    const a = e.target.closest && e.target.closest('a[hreflang]'); if (!a || !(a.id === "lg" || a.closest("#jx-elang"))) return;
    try { sessionStorage.setItem("jx_lpos", JSON.stringify({ to: new URL(a.href, location.href).pathname, f: scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight) })) } catch (x) {}
  }, true);
  try { const q = JSON.parse(sessionStorage.getItem("jx_lpos") || "null"); if (q && q.to === location.pathname) { sessionStorage.removeItem("jx_lpos"); if (q.f > 0) { const go = () => setTimeout(() => scrollTo(0, q.f * (document.documentElement.scrollHeight - innerHeight)), 60); document.readyState === "complete" ? go() : addEventListener("load", go) } } } catch (x) {}
  tools.appendChild(gi); tools.insertBefore(b, tools.querySelector("a[data-acct=guest]") || tools.querySelector("#acct") || null);
  const m = document.createElement("div"); m.id = "jx-emenu"; m.setAttribute("role", "menu"); m.hidden = true;
  const sc = document.createElement("div"); sc.id = "jx-escrim"; sc.hidden = true; document.body.appendChild(sc); document.body.appendChild(m);
  const here = location.pathname, it = (h, t, cur) => `<a class="mi${cur ? " cur" : ""}" href="${esc(h)}"${cur ? ' aria-current="page"' : ""}>${t}</a>`;
  const course = [["life-in-the-uk", T("Life in the UK 入籍試", "Life in the UK test")], ["uk-b1-speaking", T("英國 B1 英語口試", "UK B1 English speaking test")]];
  const build = () => {
    const au = root.dataset.auth, c = course.find((x) => here.indexOf(P + x[0] + "/") === 0);
    let h = "";
    if (c) h += `<div class="mh">${T("呢個課程", "This course")}</div>` + it(P + c[0] + "/", "🏠 " + T("課程表", "Course plan")) + it(P + c[0] + "/lessons/", "📚 " + T("全部課堂", "All lessons"), here === P + c[0] + "/lessons/");
    h += `<div class="mh">${T("帳戶", "Your account")}</div>` + (au === "in" || au === "pending"
      ? it(M + "courses/", "📚 " + T("我嘅課程同進度", "My courses and progress")) + it(M, "👤 " + T("我嘅帳戶", "My account")) + `<button class="mi" type="button" data-out="1">↩ ${T("登出", "Log out")}</button>`
      : it(si ? si.href : memberURL("#login"), "🔑 " + T("登入", "Log in")) + it(jn ? jn.href : memberURL(""), "✨ " + T("免費加入", "Join free")));
    h += `<div class="mh">${T("Jaemi Education 課程", "Jaemi Education courses")}</div>` + course.map((x) => it(P + x[0] + "/", "📘 " + x[1], here === P + x[0] + "/")).join("");
    h += it(P + "topics/", "🧭 " + T("知識庫", "Knowledge hub"), here === P + "topics/") + it(P + "topics/school-and-family/grammar-school-finder/", "🏫 " + T("英國文法學校助手", "UK Grammar School Helper")) +
      it(P, "🎓 " + T("Jaemi Education 主頁", "Jaemi Education home"), here === P) + it("/", "🪐 " + T("Jaemi Space 主頁", "Jaemi Space home"));
    m.innerHTML = h;
    const o = m.querySelector("[data-out]"); if (o) o.onclick = () => { const x = document.querySelector("#acct .ac-out"); close(); if (x) x.click() };
  };
  const close = () => { m.hidden = true; sc.hidden = true; b.setAttribute("aria-expanded", "false") };
  const open = () => { build(); const hb = Math.round(hd.getBoundingClientRect().bottom); m.style.top = Math.max(8, hb + 6) + "px"; m.style.maxHeight = "calc(100vh - " + (Math.max(8, hb) + 16) + "px)"; m.hidden = false; sc.hidden = false; b.setAttribute("aria-expanded", "true"); const f = m.querySelector(".mi[href]"); if (f) f.focus({ preventScroll: true }) };
  b.onclick = (e) => { e.stopPropagation(); m.hidden ? open() : close() };
  sc.onclick = close; m.addEventListener("click", (e) => { if (e.target.closest("a")) close() });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !m.hidden) { close(); b.focus() } });
})();
const GA = C.ga || "", CK = "jrg-consent"; // same key as Robot Guide: one choice covers all of jaemispace.com
const gaLoad = () => {
  if (!GA || window.__ga) return; window.__ga = 1;
  window.dataLayer = window.dataLayer || []; window.gtag = function () { dataLayer.push(arguments) };
  gtag("consent", "default", { ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied", analytics_storage: "granted" });
  dataLayer.push({ page_type: "education" });
  if (GA.indexOf("GTM-") === 0) { dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" }); const s = document.createElement("script"); s.async = true; s.src = "https://www.googletagmanager.com/gtm.js?id=" + GA; document.head.appendChild(s); return }
  gtag("js", new Date()); gtag("config", GA, { anonymize_ip: true, allow_google_signals: false, allow_ad_personalization_signals: false });
  const s = document.createElement("script"); s.async = true; s.src = "https://www.googletagmanager.com/gtag/js?id=" + GA; document.head.appendChild(s);
};
const ckGet = () => { try { const v = localStorage.getItem(CK) || { y: "yes", n: "no" }[localStorage.getItem("jm_consent")] || null; return v === "yes" ? "y" : v === "no" ? "n" : null } catch (e) { return null } };
const ckSet = (v) => { try { localStorage.setItem(CK, v === "y" ? "yes" : "no") } catch (e) {} };
const ckBar = () => {
  if (!GA || document.querySelector(".ck-bar")) return;
  const st = document.createElement("style");
  st.textContent = ".ck-bar{position:fixed;left:12px;right:12px;bottom:12px;z-index:80;max-width:560px;margin:0 auto;background:#0B0F17;color:#EEF3FA;border:2px solid #5BE49B;border-radius:16px;padding:14px 16px;box-shadow:0 18px 40px rgba(0,0,0,.35);font:15px/1.5 Inter,system-ui,sans-serif}.ck-bar p{margin:0 0 10px}.ck-bar a{color:#5BE49B}.ck-row{display:flex;gap:10px;flex-wrap:wrap}.ck-row button{flex:1 1 140px;min-height:44px;border-radius:999px;font:700 15px Inter,system-ui,sans-serif;cursor:pointer;border:2px solid #5BE49B}.ck-y{background:#5BE49B;color:#0B0F17}.ck-n{background:transparent;color:#EEF3FA}";
  document.head.appendChild(st);
  const b = document.createElement("div"); b.className = "ck-bar"; b.setAttribute("role", "dialog"); b.setAttribute("aria-label", T("Cookie 設定", "Cookie settings"));
  b.innerHTML = "<p>" + T("我哋想用 Google Analytics 匿名統計，睇下邊啲內容最有用。你揀「唔同意」都一樣可以用晒網站。", "We'd like to use Google Analytics to count visits anonymously and see which pages help most. Everything works the same if you say no.") + " <a href=\"" + (C.privacy || "/member/privacy/") + "\">" + T("私隱政策", "Privacy policy") + "</a></p><div class=\"ck-row\"><button type=\"button\" class=\"ck-y\">" + T("同意", "Accept") + "</button><button type=\"button\" class=\"ck-n\">" + T("唔同意", "No thanks") + "</button></div>";
  document.body.appendChild(b);
  b.querySelector(".ck-y").onclick = () => { ckSet("y"); b.remove(); gaLoad() };
  b.querySelector(".ck-n").onclick = () => { const was = ckGet() === "y"; ckSet("n"); b.remove(); if (was) location.reload() };
};
if (GA) {
  if (ckGet() === "y") gaLoad(); else if (ckGet() !== "n") ckBar();
  const ft = document.querySelector("footer") || document.body;
  if (!document.querySelector(".ck-link")) {
    const l = document.createElement("button"); l.type = "button"; l.className = "ck-link"; l.textContent = T("Cookie 設定", "Cookie settings");
    l.style.cssText = "background:none;border:0;color:inherit;text-decoration:underline;font:inherit;cursor:pointer;padding:8px 0;min-height:44px";
    l.onclick = ckBar; const w = document.createElement("div"); w.style.cssText = "text-align:center;opacity:.85"; w.appendChild(l); ft.appendChild(w);
  }
}
if (window.JFB) {
  try {
    const appM = await import(G + "firebase-app.js"), Au = await import(G + "firebase-auth.js");
    const app = appM.getApps().length ? appM.getApp() : appM.initializeApp(window.JFB);
    const A = Au.getAuth(app);
    Au.onAuthStateChanged(A, (u) => { if (u) { flag(verified(u)); member(u, A, Au) } else { flag(false); guest() } });
  } catch (e) { guest() }
} else guest();
