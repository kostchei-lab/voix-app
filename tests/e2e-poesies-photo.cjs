// Test de bout en bout de l'ajout par photo de « Mes poésies » (vraie lecture, photos fabriquées, poésie inventée).
// Usage : node tests/e2e-poesies-photo.cjs <racine du dépôt voix-app> <dossier-captures>
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.resolve(process.argv[2]), shots = process.argv[3];
fs.mkdirSync(shots, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain' };
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.writeHead(404); r.end(); return; }
  r.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
});
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'photo-'));
const S1 = 'Les petits chats du vieux voisin\nDorment au soleil du matin,\nL’un sur le mur, l’autre au jardin,\nLe nez posé dans le jasmin.';
const S2 = 'Et le dernier, tout près du pain,\nRêve à la souris de demain.\nQuand la nuit tombe sur le chemin,\nIls rentrent tous, main dans la main.';
const S3 = 'Bonne nuit, petits chats câlins,\nLa lune veille sur vos câlins.\nLe voisin ferme son jardin\nEt tout s’endort jusqu’au matin.';
const words = (s) => (s.toLowerCase().replace(/’/g, "'").match(/\p{L}+/gu) || []).join(' ');
(async () => {
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://localhost:${srv.address().port}`, url = `${base}/poesies/`, b = await chromium.launch();
  const out = [], check = (c, m) => out.push((c ? 'OK   ' : 'ÉCHEC ') + m);
  const shoot = async (name, html, tr = 'none', extra = '') => {
    const p = await b.newPage({ viewport: { width: 1300, height: 1300 } }), f = path.join(tmp, name + '.jpg');
    await p.setContent(`<body style="margin:0;background:#8d7a5f"><div style="position:absolute;inset:150px;background:#f7f3e8;transform:${tr};font:38px/1.5 Caladea;padding:40px;white-space:pre-line">${html}</div>${extra}`);
    await p.screenshot({ path: f, type: 'jpeg', quality: 75 }); await p.close(); return f;
  };
  const A = await shoot('a', `<b style="font-size:1.2em">Les petits chats</b>\nLucie Martin\n\n${S1}\n\n${S2}`, 'rotate(3deg)', '<div style="position:absolute;inset:0;background:linear-gradient(100deg,rgba(0,0,0,.5),transparent 60%)"></div>');
  const B = await shoot('b', S3, 'rotate(90deg)');
  const D = await shoot('d', `${S3}\n<span style="position:absolute;left:0;bottom:0;right:0;height:360px;background:#fff;padding:40px">Exercice 4 : souligne les verbes.\nRecopie la phrase dans ton cahier.</span>`);
  const V = await shoot('vide', '');
  const X = path.join(tmp, 'x.jpg'); fs.writeFileSync(X, 'pas une image');
  const open = async (w, h, scheme = 'light', init) => {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, hasTouch: w < 900 }), page = await ctx.newPage(), errors = [], outside = [];
    if (init) await page.addInitScript(init);
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_INTERNET/.test(m.text())) errors.push(m.text()); });
    page.on('request', (r) => { if (!r.url().startsWith(base) && !/^(data|blob):/.test(r.url())) outside.push(r.url()); });
    const asked = []; page.on('dialog', (d) => { asked.push(d.message()); d.accept(); });
    await page.goto(url); await page.fill('#kidName', 'Léa'); await page.click('#kidForm button[type=submit]'); await page.click('#addBtn');
    const val = (s) => page.$eval(s, (n) => n.value), txt = (s) => page.$eval(s, (n) => n.textContent);
    const pick = async (f) => { await page.setInputFiles('#edPhoto', f); await page.waitForSelector('#phBox:not([hidden])'); };
    const settled = () => page.waitForFunction(() => !ph.busy && (ph.result || /arrive pas|pas encore sur|se croisent/.test(document.querySelector('#phMsg').textContent)), null, { timeout: 40000 });
    const read = async () => { await page.click('#phRead'); await settled(); };
    return { ctx, page, errors, outside, asked, val, txt, pick, read, settled };
  };
  const end = async (t, tag) => {
    check(!(await t.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)), `${tag} pas de défilement horizontal`);
    check(!t.outside.length, `${tag} aucune requête hors du site ${t.outside.join(' ')}`);
    check(!t.errors.length, `${tag} aucune erreur JavaScript ${t.errors.join(' | ')}`);
    await t.ctx.close();
  };
  // Parcours complet : deux photos (penchée avec ombre, puis couchée), relecture, enregistrement, rechargement
  const full = async (w, h, scheme) => {
    const tag = `[${scheme} ${w}]`, t = await open(w, h, scheme), { page, val, txt } = t;
    await t.pick([A, B]);
    check((await txt('#phTitle')) === 'Photo 1 sur 2' && (await page.$$('.corner')).length === 4, `${tag} deux photos choisies, quatre coins à placer`);
    await page.fill('#edTitle', ''); await page.click('#edSave');
    check(/pas encore lue/.test(await txt('#edMsg')), `${tag} enregistrer avant la lecture : refusé avec explication`);
    await page.screenshot({ path: `${shots}/photo-${scheme}-${w}-recadrer.png` });
    await t.read();
    check((await val('#edTitle')) === 'Les petits chats' && (await val('#edAuthor')) === 'Lucie Martin', `${tag} titre et auteur trouvés : ${await val('#edTitle')} / ${await val('#edAuthor')}`);
    check((await val('#edText')) === `${S1}\n\n${S2}`, `${tag} photo 1 : 8 vers, 2 strophes, texte exact${(await val('#edText')) === `${S1}\n\n${S2}` ? '' : JSON.stringify(await val('#edText'))}`);
    const n = (await page.$$('#phWords button')).length;
    check(n === (await page.$$('.ph-pic rect')).length, `${tag} ${n} mots à vérifier, tous encadrés sur la photo`);
    if (n) {
      let good = 0;
      for (const x of await page.$$('#phWords button')) { await x.click(); good += await page.evaluate((s) => { const a = document.activeElement; return a.value && a.value.slice(a.selectionStart, a.selectionEnd) === s; }, await x.textContent()) ? 1 : 0; }
      check(good === n, `${tag} mot touché : retrouvé et sélectionné dans le texte (${good}/${n})`);
    }
    await page.evaluate(() => scrollTo(0, 0)); await page.screenshot({ path: `${shots}/photo-${scheme}-${w}-relire.png`, fullPage: true });
    await page.click('#edSave');
    check(/reste une photo/.test(await txt('#edMsg')), `${tag} photo 2 pas lue : enregistrement refusé`);
    await page.$eval('#edText', (e) => { e.value = e.value.replace('vieux voisin', 'gentil voisin'); });
    await page.click('#phNext'); await page.waitForFunction(() => ph.src && !ph.result); await t.read();
    const all = `${S1.replace('vieux', 'gentil')}\n\n${S2}\n\n${S3}`;
    check((await val('#edText')) === all, `${tag} photo 2 couchée : ajoutée à la suite, correction gardée${(await val('#edText')) === all ? '' : JSON.stringify(await val('#edText'))}`);
    await page.click('#edSave');
    check(/Compare/.test(await txt('#edMsg')), `${tag} sans relecture cochée : enregistrement refusé`);
    await page.check('#phOk'); await page.click('#edSave');
    check((await txt('#rdTitle')) === 'Les petits chats' && (await page.$$('.poem .l')).length === 12, `${tag} poésie enregistrée : 12 vers`);
    check(await page.evaluate(() => ph.src === null && !document.querySelector('.ph-pic canvas') && !document.querySelector('main').classList.contains('wide')), `${tag} photo effacée de la page après l’ajout`);
    const kept = await page.evaluate(async () => { const u = []; for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) u.push(r.url); return { u, ls: JSON.stringify(localStorage) }; });
    check(!kept.u.some((x) => /blob|\.jpe?g/.test(x)) && !/data:image/.test(kept.ls), `${tag} aucune photo gardée sur l’appareil`);
    await page.reload(); await page.waitForSelector('#library:not([hidden]), #who:not([hidden])');
    check((await page.evaluate(() => db.poems.length)) === 2, `${tag} poésie toujours là après rechargement`);
    // deuxième fois, sans Internet
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.evaluate(() => { document.querySelector('#who').hidden ? 0 : document.querySelector('#kids .kid-card').click(); });
    await page.click('#addBtn'); await t.pick(A); await t.read(); await t.ctx.setOffline(true);
    await page.reload(); await page.evaluate(() => { document.querySelector('#who').hidden ? 0 : document.querySelector('#kids .kid-card').click(); });
    await page.click('#addBtn'); await t.pick(A); await t.read();
    check((await val('#edTitle')) === 'Les petits chats', `${tag} sans Internet, après une première lecture : la photo est lue`);
    await end(t, tag);
  };
  const crop = async () => { // recadrage au doigt, coins croisés, relire, quitter pendant la lecture
    const tag = '[recadrage]', t = await open(820, 1180), { page, val, txt } = t;
    await t.pick(D);
    const drag = async (i, fx, fy) => {
      const r = await page.$eval('.ph-pic', (n) => { const q = n.getBoundingClientRect(); return { x: q.x, y: q.y, w: q.width, h: q.height }; });
      const c = await (await page.$$('.corner'))[i].boundingBox();
      await page.mouse.move(c.x + 24, c.y + 24); await page.mouse.down(); await page.mouse.move(r.x + r.w * .5, r.y + r.h * .5); await page.mouse.move(r.x + r.w * fx, r.y + r.h * fy); await page.mouse.up();
    };
    await drag(2, .1, .1); await page.click('#phRead');
    check(/se croisent/.test(await txt('#phMsg')), `${tag} coins croisés : expliqué, rien n’est lu`);
    await drag(2, .88, .6); await drag(3, .12, .6);
    await t.read();
    check((await val('#edText')) === S3 && /ligne coupée/.test(await txt('#phHelp')), `${tag} exercice sous la poésie laissé de côté, ligne coupée signalée${(await val('#edText')) === S3 ? '' : JSON.stringify(await val('#edText'))}`);
    await page.fill('#edText', 'corrigé'); await page.click('#phAgain');
    check(t.asked.some((m) => /corrections/.test(m)) && (await val('#edText')) === '', `${tag} relire après une correction : confirmation demandée, texte de la photo retiré`);
    await page.click('#phLeft'); await page.click('#phRight'); await t.read();
    check((await val('#edText')) === S3, `${tag} tourné à gauche puis à droite : même cadrage, même texte`);
    await page.click('#phAgain'); await page.click('#phRead'); await page.click('#edBack'); await page.click('#addBtn'); await page.waitForTimeout(2500);
    check((await val('#edText')) === '' && (await page.$eval('#phBox', (n) => n.hidden)), `${tag} quitter pendant la lecture : rien n’arrive dans la poésie suivante`);
    await end(t, tag);
  };
  const bad = async () => {
    const tag = '[refus]', t = await open(390, 844), { page, txt } = t;
    await page.setInputFiles('#edPhoto', X); await page.waitForFunction(() => /ouvrir cette image/.test(document.querySelector('#edFileMsg').textContent));
    check(true, `${tag} fichier qui n’est pas une image : expliqué`);
    await t.pick(V); await t.read();
    check(/lire cette photo/.test(await txt('#phMsg')) && (await t.val('#edText')) === '', `${tag} photo sans texte : expliqué, rien d’inventé`);
    await page.click('#phDrop'); check(await page.$eval('#phBox', (n) => n.hidden), `${tag} photo retirée`);
    await end(t, tag);
    const o = await open(390, 844); await o.page.evaluate(() => navigator.serviceWorker.ready); await o.ctx.setOffline(true);
    await o.pick(A); await o.read();
    check(/pas encore sur cet iPad/.test(await o.txt('#phMsg')), `[jamais utilisé, sans Internet] expliqué : ${(await o.txt('#phMsg')).slice(0, 60)}…`);
    await o.ctx.setOffline(false); await o.read();
    check((await o.val('#edTitle')) === 'Les petits chats', '[Internet revenu] « Lire le texte » marche sans recharger');
    await end(o, '[jamais utilisé]');
    const old = await open(820, 1180, 'light', 'WebAssembly.validate = () => false;'); await old.pick(A); await old.read();
    check((await old.val('#edText')) === `${S1}\n\n${S2}` && await old.page.evaluate(async () => (await (await caches.open('poesies-lecture-1')).keys()).every((r) => !/simd/.test(r.url))), '[iPad ancien] lecture sans calcul accéléré : même texte');
    await end(old, '[iPad ancien]');
  };
  await Promise.all([full(820, 1180, 'light'), full(390, 844, 'dark'), full(1280, 900, 'light'), crop(), bad()].map((p) => p.catch((e) => check(false, 'arrêt : ' + e.message.slice(0, 400)))));
  console.log(out.join('\n')); await b.close(); srv.close();
  process.exit(out.some((l) => l.startsWith('ÉCHEC')) ? 1 : 0);
})();
