// B1: no answer a learner is told to say, or hears, may contain a gap or placeholder (Jaemi 29 Dec 22:15).
// Checks model answers, choices, samples, teaching examples and default fills. Patterns (pat) may keep ___ on screen.
// Usage: node .github/scripts/check_b1_gaps.cjs [extra lessons.json ...]
const fs = require('fs'), path = require('path');
const GAP = /_{2,}|＿|\[[^\]]*\]/;
const bad = [];
const scan = (lessons, src) => {
  for (const l of lessons) {
    const id = l.id || '?';
    const look = (it, where) => {
      if (!it || typeof it !== 'object') return;
      const chk = (t, f) => { if (typeof t === 'string' && GAP.test(t.replace(/[{}]/g, ''))) bad.push(`${src} ${id} ${where} ${f}: ${t}`); };
      chk(it.model, 'model');
      for (const k of ['choices', 'samples']) (it[k] || []).forEach((c, i) => chk(c && c.en, `${k}[${i}]`));
      if (it.build && it.build.def) for (const [k, v] of Object.entries(it.build.def)) chk(v, `build.def.${k}`);
      if (it.uk) look(it.uk, where + '.uk');
    };
    for (const st of ['qa', 'own']) (l[st] || []).forEach((it, i) => look(it, `${st}[${i}]`));
    if (l.teach) (l.teach.ex || []).forEach((c, i) => { if (c && GAP.test(String(c.en || ''))) bad.push(`${src} ${id} teach.ex[${i}]: ${c.en}`); });
  }
};
global.window = {};
require(path.resolve(__dirname, '../../lab/b1-speak/lessons.js'));
scan(window.LESSONS || [], 'lessons.js');
for (const f of process.argv.slice(2)) { const d = JSON.parse(fs.readFileSync(f, 'utf8')); scan(Object.values(d.lessons || d), path.basename(f)); }
if (bad.length) { console.error('B1 answers with a gap or placeholder:\n' + bad.join('\n')); process.exit(1); }
console.log('B1 answers: no gaps or placeholders');
