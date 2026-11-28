// Passe chaque fichier fabriqué dans la vraie page (import de fichier puis repérage des personnages).
// Usage : node run.cjs <racine voix-app> <dossier des fichiers> <dossier résultats>
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const [root, gen, out] = process.argv.slice(2);
const ROOT = path.resolve(root);
fs.mkdirSync(out, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
(async () => {
  await new Promise((r) => srv.listen(0, r));
  const port = srv.address().port;
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`http://localhost:${port}/repetition/`);
  const files = fs.readdirSync(gen).filter((f) => /\.(txt|docx|pdf)$/.test(f)).sort();
  for (const f of files) {
    await page.click('#add');
    await page.setInputFiles('#file', path.join(gen, f));
    await page.waitForFunction(() => !/Lecture/.test(document.getElementById('file-status').textContent), null, { timeout: 120000 });
    const status = await page.textContent('#file-status');
    const res = await page.evaluate(() => {
      const t = document.getElementById('ed-text').value;
      const p = parseScript(t);
      return { text: t, poem: p.poem, speakers: p.speakers, items: p.items, me: p.me, title: document.getElementById('ed-title').value };
    });
    res.status = status;
    fs.writeFileSync(path.join(out, f + '.json'), JSON.stringify(res));
    process.stdout.write('.');
    await page.click('#ed-back');
  }
  console.log('\n' + files.length + ' fichiers', errors.length ? 'ERREURS: ' + errors.join(' | ') : '');
  await browser.close();
  srv.close();
})();
