// Tap check (education/COURSE-STANDARD.md section 9): on phone and desktop widths, every sample Education page
// must show a language control and ☰ in the top bar, ☰ must open a menu with working links, the language
// control must go to the same page in the other language, and Life in the UK lessons must open from ☰.
// Fails on any dead control. Usage: node check_tap_nav.cjs <site-root>
const { chromium } = require('playwright');
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const root = path.resolve(process.argv[2] || '.');
const PAGES = ['education/index.html', 'education/zh/index.html', 'education/topics/index.html', 'education/zh/topics/index.html',
  'education/topics/work-cards/hgv-driver-cpc-start/index.html', 'education/zh/life-in-the-uk/lesson-1/index.html', 'education/life-in-the-uk/lessons/index.html',
  'education/life-in-the-uk/index.html', 'education/zh/life-in-the-uk/index.html'].filter(f => fs.existsSync(path.join(root, f)));
const VIEWS = [{ w: 320, h: 640, m: true }, { w: 390, h: 844, m: true }, { w: 700, h: 900 }, { w: 1366, h: 768 }];
(async () => {
  const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
  const server = http.createServer((req, res) => {
    let f = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!f.startsWith(root)) { res.writeHead(403); return res.end() }
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!fs.existsSync(f)) { res.writeHead(404); return res.end() }
    res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
  });
  await new Promise(r => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const br = await chromium.launch(); const fails = [];
  for (const v of VIEWS) {
    const ctx = await br.newContext({ viewport: { width: v.w, height: v.h }, isMobile: !!v.m, hasTouch: !!v.m });
    await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort());
    await ctx.addInitScript(() => { try { localStorage.setItem('jrg-consent', 'no') } catch (e) {} });
    const p = await ctx.newPage();
    const act = async (el) => { try { await (v.m ? el.tap({ timeout: 4000 }) : el.click({ timeout: 4000 })); return true } catch (e) { return false } };
    for (const f of PAGES) {
      const url = base + f.replace(/index\.html$/, ''), tag = `${v.w}px ${f}`;
      await p.goto(url, { waitUntil: 'load' }); await p.waitForTimeout(600);
      const top = await p.evaluate(() => {
        const vis = e => { if (!e) return false; const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden' && r.right <= innerWidth + 1 };
        const h = document.querySelector('header'); if (!h) return { none: true };
        const lang = [...h.querySelectorAll('#lgb,select.jx-lang,.ac-lb,#lg')].find(vis), menu = [...h.querySelectorAll('#mbtn,.ac-mbtn,.jx-mbtn')].find(vis);
        return { lang: lang ? (lang.id ? '#' + lang.id : '.' + lang.className.split(' ')[0]) : null, menu: menu ? (menu.id ? '#' + menu.id : '.' + menu.className.split(' ')[0]) : null, over: document.documentElement.scrollWidth > innerWidth + 1 };
      });
      if (top.none) { fails.push(`${tag}: no header`); continue }
      if (!top.lang) fails.push(`${tag}: no visible language control in the top bar`);
      if (!top.menu) fails.push(`${tag}: no visible ☰ in the top bar`);
      if (top.menu) {
        await act(p.locator(top.menu).first()); await p.waitForTimeout(300);
        const links = await p.$$eval('#menu a, #jx-emenu a, #jx-menu a', as => as.filter(a => a.offsetParent).map(a => a.getAttribute('href')));
        if (links.length < 4) fails.push(`${tag}: ☰ opened ${links.length} links`);
        for (const h of links.filter(h => h && h.startsWith('/'))) { const r = await p.request.get(base + h.slice(1).split('?')[0].split('#')[0]); if (r.status() !== 200) fails.push(`${tag}: ☰ link ${h} gives ${r.status()}`) }
        await p.keyboard.press('Escape');
        if (/life-in-the-uk\/index\.html$/.test(f) && f.startsWith('education/zh/')) {
          if (await p.$eval('#menu', m => m.hidden).catch(() => true)) { await act(p.locator(top.menu).first()); await p.waitForTimeout(250) }
          const it2 = await p.$('#menu [data-m="1"]');
          if (!it2) fails.push(`${tag}: ☰ has no lesson 2`); else { if (!await act(it2)) fails.push(`${tag}: ☰ lesson 2 could not be tapped`); await p.waitForTimeout(500); if (!/#lesson-2$/.test(p.url())) fails.push(`${tag}: ☰ lesson 2 did nothing (${p.url()})`) }
        }
      }
      if (top.lang && top.lang !== '.jx-lang') {
        await p.goto(url, { waitUntil: 'load' }); await p.waitForTimeout(400);
        const before = p.url(); const el = p.locator(top.lang).first();
        if (top.lang === '#lg') await act(el); else { await act(el); await p.waitForTimeout(200); const o = p.locator('#lgpop [data-l]:not(.cur), #jx-elang a').first(); await act(o) }
        await p.waitForTimeout(900);
        const after = p.url(), zhB = /\/zh\//.test(before), zhA = /\/zh\//.test(after);
        if (zhA === zhB) fails.push(`${tag}: language control did not switch language (${after})`);
        else if (after.replace('/zh/', '/').replace(/#.*$/, '') !== before.replace('/zh/', '/').replace(/#.*$/, '')) fails.push(`${tag}: language switch left the page (${before} -> ${after})`);
      }
    }
    await ctx.close();
  }
  await br.close(); server.close();
  for (const f of fails) console.log('::error::' + f);
  console.log(`Tap check: ${PAGES.length} pages x ${VIEWS.length} widths, ${fails.length} problem(s).`);
  process.exit(fails.length ? 1 : 0);
})();
