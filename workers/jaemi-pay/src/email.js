// Our own thank-you email after a course purchase (Jaemi 23 Dec 2026: "a confirmation email is a must").
// Sent once per order through Resend's HTTP API when RESEND_API_KEY is set (free plan: 3,000 a month, 100 a day);
// without a key nothing is sent and the order is logged as email.skipped. Test orders say TEST in the subject.
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const money = (n, cur) => new Intl.NumberFormat("en-GB", { style: "currency", currency: String(cur || "gbp").toUpperCase() }).format((n || 0) / 100);

// o: {reply (a reply-to inbox is set), name, subtotal, discount, total, currency, code, open_url, terms_url, help, test, order_id, date, lang}
export function thankYouEmail(o) {
  const zh = o.lang === "zh", C = (n) => money(n, o.currency);
  const subject = (o.test ? "[TEST] " : "") + (zh ? `多謝你！你已經報讀 ${o.name}` : `Thank you! You're enrolled in ${o.name}`);
  const rows = [[zh ? "課程" : "Course", o.name, C(o.subtotal)]];
  if (o.discount) rows.push([zh ? "優惠碼" : "Code", o.code || (zh ? "優惠" : "Offer"), "−" + C(o.discount)]);
  const L = zh ? { hi: "多謝你報讀！", paid: "我哋已經收到你嘅付款，課程已經喺你個 Jaemi 帳戶開咗，永久屬於你。", total: "已付總數", open: "開始上堂", how: "用買課程嗰個 Jaemi 帳戶登入，任何裝置都用得到。", order: "訂單編號", date: "日期", terms: "條款及退款", help: "需要幫手？", test: "測試購買：冇收到任何錢。", bye: "祝你考試順利！<br>Jaemi Space" }
              : { hi: "Thank you for enrolling!", paid: "We've received your payment, and the course is now open in your Jaemi account, yours to keep.", total: "Total paid", open: "Start learning", how: "Sign in with the same Jaemi account you used to buy it, on any device.", order: "Order", date: "Date", terms: "Terms and refunds", help: "Need help?", test: "Test purchase: no money was taken.", bye: "Good luck with your exam!<br>Jaemi Space" };
  const html = `<!doctype html><html lang="${zh ? "zh-HK" : "en-GB"}"><body style="margin:0;background:#f1f5f9;font-family:-apple-system,'Segoe UI',Roboto,'Noto Sans HK',Arial,sans-serif;color:#0f172a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:#0f766e;padding:20px 28px;color:#ffffff;font-size:18px;font-weight:700">Jaemi Space</td></tr>
<tr><td style="padding:28px">
${o.test ? `<p style="margin:0 0 16px;padding:10px 12px;background:#fef3c7;border:1px solid #f59e0b;border-radius:8px;color:#78350f;font-size:14px;font-weight:600">${L.test}</p>` : ""}
<h1 style="margin:0 0 8px;font-size:24px">${L.hi}</h1>
<p style="margin:0 0 20px;font-size:16px;line-height:1.5;color:#334155">${L.paid}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e2e8f0;border-radius:10px;font-size:15px">
${rows.map(([a, b, c]) => `<tr><td style="padding:12px 14px;border-bottom:1px solid #f1f5f9;color:#475569">${esc(a)}</td><td style="padding:12px 4px;border-bottom:1px solid #f1f5f9">${esc(b)}</td><td align="right" style="padding:12px 14px;border-bottom:1px solid #f1f5f9;white-space:nowrap">${esc(c)}</td></tr>`).join("")}
<tr><td colspan="2" style="padding:12px 14px;font-weight:700;font-size:17px">${L.total}</td><td align="right" style="padding:12px 14px;font-weight:700;font-size:17px;white-space:nowrap">${esc(C(o.total))}</td></tr>
</table>
<p style="margin:24px 0 8px" align="center"><a href="${esc(o.open_url)}" style="display:inline-block;background:#0f766e;color:#ffffff;text-decoration:none;font-weight:700;font-size:16px;padding:14px 28px;border-radius:10px">${L.open}</a></p>
<p style="margin:0 0 22px;font-size:14px;color:#475569;text-align:center">${L.how}</p>
<p style="margin:0;font-size:13px;color:#64748b;line-height:1.6">${L.order}: ${esc(o.order_id)}<br>${L.date}: ${esc(o.date)}<br>
<a href="${esc(o.terms_url)}" style="color:#0f766e">${L.terms}</a>${o.help ? ` · ${L.help} <a href="mailto:${esc(o.help)}" style="color:#0f766e">${esc(o.help)}</a>` : o.reply ? ` · ${L.help} ${zh ? "直接回覆呢封 email。" : "Just reply to this email."}` : ""}</p>
<p style="margin:22px 0 0;font-size:15px">${L.bye}</p>
</td></tr></table></td></tr></table></body></html>`;
  const text = [o.test ? L.test : "", L.hi, L.paid.replace(/<[^>]+>/g, ""), "", ...rows.map(([a, b, c]) => `${a}: ${b} ${c}`), `${L.total}: ${C(o.total)}`, "", `${L.open}: ${o.open_url}`, L.how, "", `${L.order}: ${o.order_id}`, `${L.terms}: ${o.terms_url}`, o.help ? `${L.help} ${o.help}` : ""].filter((x) => x !== null).join("\n");
  return { subject, html, text };
}

export async function sendEmail(env, to, m) {
  if (!env.RESEND_API_KEY || !env.MAIL_FROM) return { sent: false, reason: "no_email_service" };
  const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { authorization: "Bearer " + env.RESEND_API_KEY, "content-type": "application/json" },
    body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject: m.subject, html: m.html, text: m.text, ...(env.MAIL_REPLY_TO ? { reply_to: env.MAIL_REPLY_TO } : {}) }) });
  const j = await r.json().catch(() => ({}));
  return r.ok ? { sent: true, id: j.id } : { sent: false, reason: (j && j.message) || "send_failed", status: r.status };
}
