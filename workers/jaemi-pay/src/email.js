// Our own thank-you email after a course purchase (Jaemi 23 Dec 2026: "a confirmation email is a must").
// Sent once per order through Resend's HTTP API when RESEND_API_KEY is set (free plan: 3,000 a month, 100 a day);
// without a key nothing is sent and the order is logged as email.skipped. Test orders say TEST in the subject.
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const money = (n, cur) => new Intl.NumberFormat("en-GB", { style: "currency", currency: String(cur || "gbp").toUpperCase() }).format((n || 0) / 100);

// o: {name, subtotal, discount, total, currency, code, open_url, terms_url, help, reply (a reply-to inbox is set),
//     test, confirm (the start-now confirmation, small print), promise (the money-back promise, small print, after
//     purchase only), closing (3-month notice), terms_version, seller (as at purchase), order_id, date, lang}. Works for any course.
// Built for email clients: tables, inline styles, a bulletproof button (Outlook), alt text when pictures are
// blocked, and fixed light colours (color-scheme light) so dark mode doesn't turn it unreadable.
const NAVY = "#0A1230", INK = "#0B1A4A", MUTED = "#5E6A8C", LINE = "#DCE3F2", MINT = "#5BE49B", SOFT = "#F4F7FD";
export function thankYouEmail(o) {
  const zh = o.lang === "zh", C = (n) => money(n, o.currency), FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Noto Sans HK','PingFang HK',Arial,sans-serif";
  const L = zh ? { subj: `多謝你！你已經報讀 ${o.name}`, pre: `付款成功，${o.name} 已經喺你個帳戶開咗。`, hi: "多謝你，歡迎加入！", lead: `你已經成功報讀 <b>${esc(o.name)}</b>。課程已經喺你嘅 Jaemi 帳戶開咗。一次過付款，唔係月費；課程仍然提供期間，你可以繼續使用。`, sum: "訂單摘要", course: "課程", code: "優惠碼", total: "已付總數", date: "日期", order: "訂單編號", open: "開始上堂", how: "用買課程嗰個 Jaemi 帳戶登入，手機、平板、電腦都用得到。", tip: "小貼士：每日學少少，好過一次過學好多。", help: "需要幫手？", reply: "直接回覆呢封 email 就得。", terms: "條款及退款", test: "測試購買：冇收到任何錢。", bye: "祝你考試順利！", team: "Jamcat 同 Jaemi Space 團隊", cat: "Jamcat 揮手" }
              : { subj: `Thank you! You're enrolled in ${o.name}`, pre: `Payment successful. ${o.name} is now open in your account.`, hi: "Thank you, and welcome!", lead: `You're now enrolled in <b>${esc(o.name)}</b>. It's open in your Jaemi account. One-off payment, no subscription: you have access for as long as we offer this course.`, sum: "Order summary", course: "Course", code: "Code", total: "Total paid", date: "Date", order: "Order", open: "Start your course", how: "Sign in with the same Jaemi account you used to buy it, on your phone, tablet or computer.", tip: "Tip: a little every day beats a lot once a week.", help: "Need help?", reply: "Just reply to this email.", terms: "Terms and refunds", test: "Test purchase: no money was taken.", bye: "Good luck with your exam!", team: "Jamcat and the Jaemi Space team", cat: "Jamcat waving" };
  const subject = (o.test ? "[TEST] " : "") + L.subj;
  const row = (a, b, opt = {}) => `<tr><td style="padding:12px 0;border-bottom:1px solid ${LINE};font-size:15px;color:${opt.strong ? INK : MUTED};${opt.strong ? "font-weight:700;font-size:17px;" : ""}">${a}</td><td align="right" style="padding:12px 0;border-bottom:1px solid ${LINE};font-size:15px;color:${opt.green ? "#0F7A4F" : INK};font-weight:${opt.strong || opt.green ? 700 : 400};${opt.strong ? "font-size:17px;" : ""}white-space:nowrap">${b}</td></tr>`;
  const rows = [row(L.course + `<br><span style="color:${INK};font-weight:600">${esc(o.name)}</span>`, esc(C(o.subtotal)))];
  if (o.discount) rows.push(row(`${L.code} <span style="display:inline-block;padding:2px 8px;border-radius:6px;background:#E8FBF1;color:#0F7A4F;font-weight:700;font-size:13px;letter-spacing:.5px">${esc(o.code || "")}</span>`, "−" + esc(C(o.discount)), { green: true }));
  rows.push(row(L.total, esc(C(o.total)), { strong: true }));
  const help = o.help ? `${L.help} <a href="mailto:${esc(o.help)}" style="color:${INK}">${esc(o.help)}</a>` : o.reply ? `${L.help} ${L.reply}` : "";
  const html = `<!doctype html><html lang="${zh ? "zh-HK" : "en-GB"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:${SOFT};font-family:${FONT};color:${INK};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(L.pre)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${SOFT}" style="background:${SOFT}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px">
<tr><td bgcolor="${NAVY}" style="background:${NAVY};border-radius:18px 18px 0 0;padding:18px 28px;font-family:${FONT}">
  <span style="color:#ffffff;font-size:18px;font-weight:800;letter-spacing:.2px">Jaemi Space</span><span style="color:${MINT};font-size:18px;font-weight:800"> · ${zh ? "教育" : "Education"}</span></td></tr>
<tr><td bgcolor="#ffffff" style="background:#ffffff;padding:28px 28px 8px;font-family:${FONT}" align="center">
  ${o.test ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="padding:10px 12px;background:#FEF3C7;border:1px solid #F59E0B;border-radius:10px;color:#78350F;font-size:14px;font-weight:700" align="left">${L.test}</td></tr></table><div style="height:16px"></div>` : ""}
  <img src="https://jaemispace.com/assets/email/jamcat-wave.png" width="132" height="140" alt="${L.cat}" style="display:block;margin:0 auto 6px;width:132px;height:auto;border:0;color:${MUTED};font-size:13px">
  <h1 style="margin:8px 0 8px;font-size:26px;line-height:1.25;color:${INK};font-weight:800">${L.hi}</h1>
  <p style="margin:0 0 20px;font-size:16px;line-height:1.55;color:#334155">${L.lead}</p>
</td></tr>
<tr><td bgcolor="#ffffff" style="background:#ffffff;padding:0 28px;font-family:${FONT}">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${LINE};border-radius:14px"><tr><td style="padding:6px 18px 4px">
    <div style="font-size:12px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:${MUTED};padding:10px 0 2px">${L.sum}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows.join("")}</table>
    <div style="font-size:13px;color:${MUTED};padding:10px 0 10px">${L.date}: ${esc(o.date)} · ${L.order}: ${esc(o.order_id)}</div>
  </td></tr></table>
</td></tr>
<tr><td bgcolor="#ffffff" align="center" style="background:#ffffff;padding:26px 28px 6px;font-family:${FONT}">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="${NAVY}" style="background:${NAVY};border-radius:12px;border:2px solid ${MINT}">
    <a href="${esc(o.open_url)}" style="display:inline-block;padding:16px 34px;font-family:${FONT};font-size:17px;font-weight:800;color:#ffffff;text-decoration:none">${L.open} &rarr;</a></td></tr></table>
  <p style="margin:12px 0 0;font-size:14px;line-height:1.5;color:${MUTED}">${L.how}</p>
</td></tr>
<tr><td bgcolor="#ffffff" style="background:#ffffff;border-radius:0 0 18px 18px;padding:20px 28px 26px;font-family:${FONT}">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="background:#E8FBF1;border-radius:12px;padding:12px 14px;font-size:14px;line-height:1.5;color:#0F5132">${L.tip}</td></tr></table>
  <p style="margin:20px 0 0;font-size:15px;line-height:1.5;color:${INK}">${L.bye}<br><b>${L.team}</b></p>
</td></tr>
<tr><td style="padding:16px 28px 0;font-family:${FONT};font-size:12px;line-height:1.6;color:${MUTED}" align="center">
  ${help ? help + "<br>" : ""}<a href="${esc(o.terms_url)}" style="color:${MUTED}">${L.terms}</a> · Jaemi Space · jaemispace.com
  ${o.confirm ? `<br><span style="color:#94A3B8">${esc(o.confirm)}</span>` : ""}
  ${o.promise ? `<br><span style="color:#94A3B8">${esc(o.promise)}</span>` : ""}
  ${o.closing ? `<br><span style="color:#94A3B8">${esc(o.closing)}</span>` : ""}
  ${o.terms_version ? `<br><span style="color:#94A3B8">${esc(o.terms_version)}</span>` : ""}
  ${o.seller ? `<br><span style="color:#94A3B8">${esc(o.seller)}</span>` : ""}
</td></tr>
</table></td></tr></table></body></html>`;
  const text = [o.test ? L.test : "", L.hi, L.lead.replace(/<[^>]+>/g, ""), "", `${L.course}: ${o.name} ${C(o.subtotal)}`, o.discount ? `${L.code} ${o.code || ""}: −${C(o.discount)}` : "", `${L.total}: ${C(o.total)}`, `${L.date}: ${o.date} · ${L.order}: ${o.order_id}`, "", `${L.open}: ${o.open_url}`, L.how, "", L.tip, "", `${L.bye}`, L.team, "", help.replace(/<[^>]+>/g, ""), `${L.terms}: ${o.terms_url}`, o.confirm || "", o.promise || "", o.closing || "", o.terms_version || "", o.seller || ""].filter(Boolean).join("\n");
  return { subject, html, text };
}

export async function sendEmail(env, to, m, key) {
  if (!env.RESEND_API_KEY || !env.MAIL_FROM) return { sent: false, reason: "no_email_service" };
  // A network error or a slow answer (over 8 s) is a failed send, never a crash: the caller queues a retry.
  const ac = new AbortController(), tm = setTimeout(() => ac.abort(), +(env.MAIL_TIMEOUT_MS || 8000));
  let r;
  try { r = await fetch("https://api.resend.com/emails", { signal: ac.signal, method: "POST", headers: { authorization: "Bearer " + env.RESEND_API_KEY, "content-type": "application/json", ...(key ? { "idempotency-key": key } : {}) },
    body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject: m.subject, html: m.html, text: m.text, ...(env.MAIL_REPLY_TO ? { reply_to: env.MAIL_REPLY_TO } : {}) }) }); }
  catch (e) { return { sent: false, reason: ac.signal.aborted ? "timeout" : "network: " + String(e && e.message || e).slice(0, 120) }; }
  finally { clearTimeout(tm); }
  const j = await r.json().catch(() => ({}));
  return r.ok ? { sent: true, id: j.id } : { sent: false, reason: (j && j.message) || "send_failed", status: r.status };
}
