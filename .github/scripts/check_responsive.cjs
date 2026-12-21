// Responsive check: every page must fit phone, iPad, laptop and desktop widths.
// Usage: node check_responsive.cjs <site-root> [--all | file.html ...]
// Fails on: page wider than the screen (sideways scroll), or text/images cut off past the right edge.
// Warns on: tap targets smaller than 24x24 px on phone widths.
const { chromium } = require('playwright');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(process.argv[2] || '.');
const args = process.argv.slice(3);
const VIEWS = [
  { name: 'phone-small', width: 360, height: 740, mobile: true },
  { name: 'phone', width: 390, height: 844, mobile: true },
  { name: 'ipad', width: 820, height: 1180, mobile: true },
  { name: 'laptop', width: 1366, height: 768 },
  { name: 'desktop', width: 1920, height: 1080 },
];
const SKIP = /^(node_modules|\.git|\.github)\//;

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name), rel = path.relative(root, p);
    if (SKIP.test(rel + '/')) continue;
    if (e.isDirectory()) walk(p, out); else if (e.name.endsWith('.html')) out.push(rel);
  }
  return out;
}
function isRedirectStub(rel) {
  const h = fs.readFileSync(path.join(root, rel), 'utf8').slice(0, 2000).toLowerCase();
  return h.includes('http-equiv="refresh"') || /noindex/.test(h) && h.length < 1500;
}
let files = args.includes('--all') || !args.length ? walk(root) : args.filter(f => f.endsWith('.html') && fs.existsSync(path.join(root, f)));
files = files.filter(f => !isRedirectStub(f)).sort();

(async () => {
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.xml': 'application/xml', '.txt': 'text/plain', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let f = path.join(root, p);
  if (!f.startsWith(root)) { res.writeHead(403); return res.end(); }
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise(r => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}/`;
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

const browser = await chromium.launch();
const fails = [], warns = [];
for (const v of VIEWS) {
  const ctx = await browser.newContext({ viewport: { width: v.width, height: v.height }, isMobile: !!v.mobile, hasTouch: !!v.mobile, deviceScaleFactor: 1 });
  // Only our own pages: third-party requests (fonts, analytics) are blocked so the check is fast and stable.
  // Third-party photos (shop images) get a stand-in picture, so the page lays out as if they had loaded.
  await ctx.route('**/*', r => {
    const u = r.request().url();
    if (u.startsWith(base) || u.startsWith('data:')) return r.continue();
    // Web fonts load as they do for visitors: a fallback font can be much wider and would give false alarms.
    if (/^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(u)) return r.continue();
    if (r.request().resourceType() === 'image') return r.fulfill({ status: 200, contentType: 'image/png', body: PIXEL });
    return r.abort();
  });
  const page = await ctx.newPage();
  for (const f of files) {
    const url = base + f.replace(/index\.html$/, '');
    try { await page.goto(url, { waitUntil: 'load', timeout: 20000 }); } catch (e) { fails.push(`${f} [${v.name}] did not load: ${e.message.split('\n')[0]}`); continue; }
    await page.evaluate(() => document.fonts && document.fonts.ready).catch(() => {});
    await page.waitForTimeout(150);
    const r = await page.evaluate(({ mobile }) => {
      const W = document.documentElement.clientWidth;
      const over = document.documentElement.scrollWidth - W;
      const cut = [];
      const small = [];
      const visible = el => { const s = getComputedStyle(el); return s.display !== 'none' && s.visibility !== 'hidden' && el.getClientRects().length; };
      const inClip = el => { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) { const s = getComputedStyle(p); if (/(hidden|clip|auto|scroll)/.test(s.overflowX)) return true; if (s.position === 'fixed') return true; } return false; };
      const name = el => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '');
      for (const el of document.body.querySelectorAll('*')) {
        if (!visible(el) || el.closest('[aria-hidden="true"],svg,script,style,noscript')) continue;
        const b = el.getBoundingClientRect();
        if (b.width > 0 && b.right > W + 2 && !inClip(el) && getComputedStyle(el).position !== 'fixed') cut.push(`${name(el)} ends at ${Math.round(b.right)}px`);
        if (mobile && el.matches('a[href],button,input,select,textarea,[role=button]') && !el.closest('p,li,td,figcaption') && b.width > 0 && (b.width < 24 || b.height < 24)) small.push(`${name(el)} ${Math.round(b.width)}x${Math.round(b.height)}`);
      }
      return { over, cut: [...new Set(cut)].slice(0, 5), small: [...new Set(small)].slice(0, 5), nsmall: small.length };
    }, { mobile: !!v.mobile });
    if (r.over > 1 || r.cut.length) fails.push(`${f} [${v.name} ${v.width}px] wider than screen by ${Math.max(r.over, 0)}px${r.cut.length ? ' — ' + r.cut.join('; ') : ''}`);
    if (r.nsmall) warns.push(`${f} [${v.name}] ${r.nsmall} small tap target(s): ${r.small.join('; ')}`);
  }
  await ctx.close();
}
await browser.close(); server.close();
console.log(`Checked ${files.length} pages at ${VIEWS.map(v => v.width).join(', ')} px.`);
if (warns.length) { console.log(`\nWarnings (${warns.length}): tap targets under 24x24 px`); warns.slice(0, 40).forEach(w => console.log('  ' + w)); }
if (fails.length) { console.log(`\nFAILED (${fails.length}): pages that do not fit the screen`); fails.forEach(f => console.log('  ' + f)); process.exit(1); }
console.log('\nAll pages fit every screen width.');
})().catch(e => { console.error(e); process.exit(1); });
