// Rejoue dans la vraie page les répliques « entendues » (noise.py), mot par mot comme les résultats
// intermédiaires de Safari, avec le même cumul que update() : la réplique est-elle reconnue finie ?
// Usage : node sim.cjs <racine voix-app> <cas.json> [détail]
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const [root, file, detail] = process.argv.slice(2);
const ROOT = path.resolve(root);
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': f.endsWith('.js') ? 'text/javascript' : 'text/html' });
  fs.createReadStream(f).pipe(res);
});
(async () => {
  await new Promise((r) => srv.listen(0, r));
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto(`http://localhost:${srv.address().port}/repetition/`);
  const cases = JSON.parse(fs.readFileSync(file, 'utf8'));
  const res = await page.evaluate((cases) => {
    let seed = 1;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const hw = (s) => (typeof heardTokens === 'function' ? heardTokens(s) : tokens(spellNumbers(s)).map(word));
    const ew = (s) => (typeof expTokens === 'function' ? expTokens(s) : tokens(s).map(word));
    const by = {};
    const bad = [];
    for (const c of cases) {
      const exp = ew(c.line);
      const words = c.heard.split(/\s+/).filter(Boolean);
      let pos = 0; const skipped = new Set(); let approx = 0;
      const step = (heardStr) => {
        const r = track(exp, hw(heardStr));
        if (typeof startsWords === 'function') { // nouvelle page : l'alignement le plus récent fait foi
          if (r.pos >= pos) { pos = r.pos; skipped.clear(); for (const i of r.skipped) skipped.add(i); }
        } else { if (r.pos > pos) pos = r.pos; for (const i of r.skipped) if (i < pos) skipped.add(i); }
        approx = [...r.approx.keys()].filter((i) => i < pos).length; // ce qui reste affiché à la fin
        return r;
      };
      for (let k = 1; k <= words.length; k++) {
        let pre = words.slice(0, k);
        if (rnd() < 0.3 && pre[k - 1].length > 3) pre = [...pre.slice(0, -1), pre[k - 1].slice(0, 1 + Math.floor(rnd() * (pre[k - 1].length - 1)))];
        step(pre.join(' '));
      }
      const fin = step(c.heard);
      const done = (typeof finished === 'function' ? finished(exp, hw(c.heard), fin, pos) : pos >= exp.length);
      const b = by[c.profile] || (by[c.profile] = { n: 0, done: 0, skip: 0, approx: 0, rest: 0 });
      b.n++; if (done) b.done++; b.skip += skipped.size; b.approx += approx; if (!done) b.rest += exp.length - pos;
      if (!done && bad.length < 400) bad.push({ p: c.profile, line: c.line, heard: c.heard, pos, n: exp.length, left: exp.slice(pos).map((w) => w.raw).join(' ') });
    }
    return { by, bad };
  }, cases);
  console.log('profil'.padEnd(28), 'finies', '  mots marqués sautés/réplique', ' approchés/réplique', ' mots restants si non finie');
  for (const [p, b] of Object.entries(res.by)) {
    console.log(p.padEnd(28), (100 * b.done / b.n).toFixed(1).padStart(5) + ' %', (b.skip / b.n).toFixed(2).padStart(10), (b.approx / b.n).toFixed(2).padStart(18), (b.n - b.done ? b.rest / (b.n - b.done) : 0).toFixed(1).padStart(20));
  }
  if (detail) for (const x of res.bad.filter((x) => x.p === detail).slice(0, 25)) console.log(`\n[${x.pos}/${x.n}] reste « ${x.left} »\n  texte : ${x.line}\n  dicté : ${x.heard}`);
  await browser.close();
  srv.close();
})();
