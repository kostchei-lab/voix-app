// Mesure la lecture des photos de Poésies (poesies/photo.js) sur des photos simulées de poèmes du domaine public.
// Usage : node tests/mesure-photo.cjs [dossier où garder les images]
// Mots justes : mots de la poésie retrouvés dans l'ordre. Erreurs signalées : mots faux présents dans la liste à vérifier.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), keep = process.argv[2];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript' };
const srv = http.createServer((q, r) => {
  const p = decodeURIComponent(new URL(q.url, 'http://x').pathname), f = path.join(ROOT, p);
  if (p === '/poesies/banc.html') { r.writeHead(200, { 'Content-Type': 'text/html' }); r.end('<!doctype html><meta charset="utf-8"><script src="photo.js"></script>'); return; }
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
  r.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
});
const P = [
  ['Le Corbeau et le Renard', 'Jean de La Fontaine', 'Maître corbeau, sur un arbre perché,\nTenait en son bec un fromage.\nMaître renard, par l’odeur alléché,\nLui tint à peu près ce langage :\n« Hé ! bonjour, Monsieur du Corbeau.\nQue vous êtes joli ! que vous me semblez beau !\n\nSans mentir, si votre ramage\nSe rapporte à votre plumage,\nVous êtes le phénix des hôtes de ces bois. »\nÀ ces mots, le corbeau ne se sent pas de joie ;'],
  ['Chanson d’automne', 'Paul Verlaine', 'Les sanglots longs\nDes violons\nDe l’automne\nBlessent mon cœur\nD’une langueur\nMonotone.\n\nTout suffocant\nEt blême, quand\nSonne l’heure,\nJe me souviens\nDes jours anciens\nEt je pleure ;'],
  ['Demain, dès l’aube', 'Victor Hugo', 'Demain, dès l’aube, à l’heure où blanchit la campagne,\nJe partirai. Vois-tu, je sais que tu m’attends.\nJ’irai par la forêt, j’irai par la montagne.\nJe ne puis demeurer loin de toi plus longtemps.\n\nJe marcherai les yeux fixés sur mes pensées,\nSans rien voir au dehors, sans entendre aucun bruit,\nSeul, inconnu, le dos courbé, les mains croisées,\nTriste, et le jour pour moi sera comme la nuit.'],
];
const ombre = '<div style="position:absolute;inset:0;background:linear-gradient(115deg,rgba(0,0,0,.6),transparent 65%)"></div>';
// nom : [transformation, filtre, par-dessus, réduction, qualité JPEG, coins placés par le parent ?]
const CAS = {
  'bien cadrée': ['none', 'none', '', 1, 80, true],
  'penchée 8°': ['rotate(8deg)', 'blur(.5px)', '', 1, 70, false],
  'ombre et biais, coins placés': ['perspective(1800px) rotateY(11deg) rotateX(9deg) rotate(2deg)', 'blur(.7px) contrast(.75)', ombre, 1, 70, true],
  'ombre et biais, sans toucher aux coins': ['perspective(1800px) rotateY(11deg) rotateX(9deg) rotate(2deg)', 'blur(.7px) contrast(.75)', ombre, 1, 70, false],
  'couchée': ['rotate(90deg)', 'none', '', 1, 80, false],
  'petite image de messagerie': ['rotate(-2deg)', 'none', '', .5, 45, false],
  'capture d’écran, fond noir': ['none', 'invert(1)', '', .8, 80, true],
};
const FONTS = [['Caladea', 40], ['Carlito', 38], ['DejaVu Sans', 32]];
const words = (s) => s.toLowerCase().replace(/’/g, "'").match(/\p{L}+/gu) || [];
(async () => {
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://localhost:${srv.address().port}`, b = await chromium.launch(), tot = {};
  const jobs = Object.keys(CAS).flatMap((c) => P.map((p, i) => [c, p, FONTS[i]]));
  if (keep) fs.mkdirSync(keep, { recursive: true });
  await Promise.all([0, 1, 2].map(async () => {
    const lab = await b.newPage(); await lab.goto(base + '/poesies/banc.html');
    for (let j; (j = jobs.shift());) {
      const [cas, [title, author, text], [font, size]] = j, [tr, fl, over, zoom, quality, placed] = CAS[cas];
      const c = await b.newContext({ viewport: { width: 1500, height: 1500 }, deviceScaleFactor: zoom }), p = await c.newPage();
      await p.setContent(`<body style="margin:0;background:#8d7a5f"><div id="f" style="position:absolute;inset:170px 150px;background:#f7f3e8;color:#222;transform:${tr};filter:${fl};font:${size}px/1.5 '${font}';padding:50px;white-space:pre-line"><i style="position:absolute;left:0;top:0"></i><i style="position:absolute;right:0;top:0"></i><i style="position:absolute;right:0;bottom:0"></i><i style="position:absolute;left:0;bottom:0"></i><b style="font-size:1.25em">${title}</b>\n${author}\n\n${text}</div>${over}`);
      const corners = placed ? await p.$$eval('#f > i', (n) => n.map((e) => { const r = e.getBoundingClientRect(); return [r.x / 1500, r.y / 1500]; })) : [[0, 0], [1, 0], [1, 1], [0, 1]];
      const jpg = await p.screenshot({ type: 'jpeg', quality }); await c.close();
      if (keep) fs.writeFileSync(path.join(keep, `${cas}-${title}.jpg`.replace(/[^\p{L}\d.-]+/gu, '_')), jpg);
      const t0 = Date.now();
      const r = await lab.evaluate(async ([d, q]) => {
        const blob = await (await fetch('data:image/jpeg;base64,' + d)).blob();
        try { const x = await Photo.read(await Photo.load(blob), q, () => {}, () => true); return { text: x.text, doubts: x.doubts.map((y) => y.text), conf: x.conf }; } catch (e) { return { err: e.message, text: '', doubts: [] }; }
      }, [jpg.toString('base64'), corners]);
      const ref = words(`${title} ${author} ${text}`), got = words(r.text);
      const L = Array.from({ length: ref.length + 1 }, () => new Int16Array(got.length + 1));
      for (let i = ref.length - 1; i >= 0; i--) for (let k = got.length - 1; k >= 0; k--) L[i][k] = ref[i] === got[k] ? 1 + L[i + 1][k + 1] : Math.max(L[i + 1][k], L[i][k + 1]);
      const wrong = []; for (let i = 0, k = 0; k < got.length;) { if (i < ref.length && ref[i] === got[k]) { i++; k++; } else if (i < ref.length && L[i + 1][k] >= L[i][k + 1]) i++; else wrong.push(got[k++]); }
      const flag = words(r.doubts.join(' ')), seen = wrong.filter((w) => flag.includes(w)).length;
      const gaps = r.text.split('\n').filter((l) => !l).length, t = tot[cas] = tot[cas] || { ok: 0, n: 0, wrong: 0, seen: 0, flag: 0, ms: 0, st: 0, miss: [] };
      t.ok += L[0][0]; t.n += ref.length; t.wrong += wrong.length; t.seen += seen; t.flag += r.doubts.length; t.ms += Date.now() - t0; t.st += r.text.includes('\n\n') && gaps === 2;
      t.miss.push(...wrong.filter((w) => !flag.includes(w))); if (r.err) t.miss.push('[' + r.err + ']');
      if (process.env.VOIR) console.log(`--- ${cas} / ${title}\n${r.text}\n   à vérifier : ${r.doubts.join(', ')}`);
    }
  }));
  for (const c of Object.keys(CAS)) { const t = tot[c]; console.log(`${c.padEnd(40)} mots justes ${t.ok}/${t.n} | faux ${t.wrong}, dont signalés ${t.seen} | mots à vérifier ${t.flag} | strophes justes ${t.st}/3 | ${(t.ms / 3000).toFixed(1)} s | non signalés : ${t.miss.join(', ') || '—'}`); }
  await b.close(); srv.close();
})().catch((e) => { console.log('ÉCHEC', e.message); process.exit(1); });
