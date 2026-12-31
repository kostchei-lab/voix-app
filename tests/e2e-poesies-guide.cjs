// Trous qui changent, passages et mode « pas à pas » de « Mes poésies » (reconnaissance simulée, poésie inventée).
// Usage : node tests/e2e-poesies-guide.cjs <racine du dépôt voix-app> <dossier-captures>
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(process.argv[2]), shots = process.argv[3];
fs.mkdirSync(shots, { recursive: true });
const FAKE = /const FAKE = `([\s\S]*?)`;/.exec(fs.readFileSync(path.join(__dirname, 'e2e-poesies.cjs'), 'utf8'))[1];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain' };
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.writeHead(404); r.end(); return; }
  r.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
});
const S = ['Les petits chats du vieux voisin\nDorment au soleil du matin,\nL’un sur le mur, l’autre au jardin,\nLe nez posé dans le jasmin.',
  'Et le dernier, tout près du pain,\nRêve à la souris de demain.\nQuand la nuit tombe sur le chemin,\nIls rentrent tous, main dans la main.',
  'Bonne nuit, petits chats câlins,\nLa lune veille sur vos câlins.\nLe voisin ferme son portail\nEt chacun reprend son travail.'];
const plain = (t) => t.replace(/[«»:;!?.,…\n]/g, ' ').replace(/\s+/g, ' ').trim();
(async () => {
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://localhost:${srv.address().port}`, b = await chromium.launch(), out = [];
  const check = (c, m) => out.push((c ? 'OK   ' : 'ÉCHEC ') + m);
  const open = async (w, h, scheme, day = 20000) => {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, colorScheme: scheme }), page = await ctx.newPage(), errors = [], outside = [];
    page.setDefaultTimeout(9000);
    await page.addInitScript(FAKE);
    await page.addInitScript(() => { window.__TIMING.tap = 0; });
    await page.addInitScript((d) => { window.__DAY = +(sessionStorage.getItem('jour') || d); }, day);
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (d) => { const m = /(\d+) × (\d+)/.exec(d.message()); d.accept(m ? String(m[1] * m[2]) : undefined); });
    page.on('request', (r) => { if (!r.url().startsWith(base) && !/^(data|blob):/.test(r.url())) outside.push(r.url()); });
    await page.goto(base + '/poesies/');
    await page.fill('#kidName', 'Léa'); await page.click('#kidForm button[type=submit]');
    await page.evaluate((text) => { db.plane = false; db.poems.push({ id: 'p1', title: 'Les petits chats', author: 'Lucie Martin', text }); save(); renderList(); }, S.join('\n\n'));
    await page.click('.poem-card:nth-child(2)');
    const t = { ctx, page, errors, outside, txt: (s) => page.$eval(s, (n) => n.textContent), n: (s) => page.$$eval(s, (x) => x.length) };
    t.start = async () => { await page.click('#go'); await page.waitForFunction(() => session && session.openAt && document.querySelector('#status').textContent.includes('je t’écoute')); };
    // dit ce qui est attendu (words = passage en cours), en changeant éventuellement le texte
    t.recite = async (change = (x) => x) => {
      await t.start();
      const said = change(plain(await page.evaluate(() => words.map((w) => w.w + (/[’'-]$/.test(w.w) ? '' : ' ')).join(''))));
      // comme la vraie dictée : le début arrive d'abord, provisoire
      await page.evaluate((x) => { window.__say(x.split(' ').slice(0, 3).join(' '), false); window.__say(x, true); }, said);
      await page.waitForSelector('#bravo:not([hidden])').catch(async () => { throw new Error('séance pas finie : ' + JSON.stringify(await page.evaluate(() => ({ step, pos: session && session.pos, n: exp.length, act: session && session.active, st: document.querySelector('#status').textContent, base: ear.base, fin: ear.finals, from: session && session.from, w: words.map((x) => x.w).join(' ') })))); });
    };
    t.end = async (tag) => {
      check(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)), `${tag} pas de défilement horizontal`);
      check(!errors.length, `${tag} aucune erreur JavaScript ${errors.join(' | ')}`); check(!outside.length, `${tag} aucune requête hors du site`);
      await ctx.close();
    };
    return t;
  };
  const trous = async () => {
    const tag = '[trous]', t = await open(820, 1180, 'light'), { page } = t;
    const masks = () => page.evaluate(() => [...document.querySelectorAll('.poem .w')].map((e, i) => (e.classList.contains('mask') ? i : -1)).filter((i) => i >= 0));
    await page.click('#step-trous');
    const a = await masks(); await page.click('#newHoles'); const c = await masks(); await page.click('#newHoles'); const d = await masks();
    const all = new Set([...a, ...c, ...d]), can = await page.evaluate(() => allExp.map((e, i) => (e.n.length >= 2 ? i : -1)).filter((i) => i >= 0));
    check(!a.some((i) => c.includes(i)) && can.every((i) => all.has(i)), `${tag} « Changer les trous » : trois tours, tous les mots cachés une fois (${a.length}, ${c.length}, ${d.length})`);
    await t.recite((x) => x.replace('lune ', ''));
    const lune = await page.evaluate(() => allExp.findIndex((e) => e.n === 'lune'));
    check((await t.txt('#go')).includes('autres trous'), `${tag} fin : « Recommencer avec d’autres trous »`);
    await t.start(); const e = await masks();
    check(e.includes(lune) && !d.every((i) => e.includes(i)), `${tag} « Recommencer » : d’autres mots, et le mot raté (« lune ») caché de nouveau`);
    await page.click('#stop'); await page.click('#step-lire'); await page.click('#step-trous');
    check((await masks()).join() !== e.join(), `${tag} après « J’arrête » aussi, les trous changent`);
    await t.end(tag);
  };
  const repete = async () => { // même texte redit, sous toutes les formes que prend la dictée de Safari
    const tag = '[redire]', t = await open(820, 1180, 'light'), { page } = t;
    await page.click('#passPart'); await page.click('#passList button:nth-child(1)');
    const V = plain(S[0]), ev = (list) => page.evaluate((l) => { const r = window.__rec; r.results = l.map(([x, f]) => { const i = [{ transcript: x }]; i.isFinal = f; return i; }); r.onresult({ results: r.results }); }, list);
    const over = () => page.evaluate(() => !session), pos = () => page.evaluate(() => (session ? session.pos : -1));
    const half = V.split(' ').slice(0, 6).join(' '), more = V.split(' ').slice(0, 12).join(' ');
    await t.start(); await ev([[half, false]]); await ev([[V, false]]);
    check(await over(), `${tag} première fois : finie sur un résultat encore provisoire`);
    await t.start(); await ev([[V, true]]);
    check((await pos()) === 0, `${tag} l’ancien résultat devenu définitif : ne compte pas pour la nouvelle séance`);
    await ev([[V, true], [half, false]]); await ev([[V, true], [V, true]]);
    check(await over(), `${tag} même strophe redite, nouveau résultat : terminée`);
    await t.start(); await ev([[V, true], [V + ' ' + half, false]]);
    check((await pos()) === 6, `${tag} même résultat qui s’allonge : seule la suite compte (${await pos()})`);
    await ev([[V, true], [V + ' ' + V, true]]); check(await over(), `${tag} puis terminée`);
    await t.start(); await ev([[V, true], [V + ' ' + V, true], [`${V} ${V} ${V} ${half}`, false]]);
    check((await pos()) === 6, `${tag} doublon de tout l’ancien texte : pas pris pour une récitation (${await pos()})`);
    await page.click('#stop');
    await t.start(); await ev([[half, false]]); check((await pos()) === 6, `${tag} liste repartie de zéro : le début compte`);
    await ev([[more, false]]); await ev([[V, true]]); check(await over(), `${tag} puis terminée`);
    await t.end(tag);
  };
  const passage = async (w, h, scheme) => {
    const tag = `[passage ${w}]`, t = await open(w, h, scheme), { page } = t, stars = () => page.evaluate(() => db.hist.length);
    await page.click('#passPart');
    check((await page.$eval('#go', (n) => n.hidden)) && (await t.n('#passList button')) === 3 && (await t.n('.poem .pick')) === 12, `${tag} « Un passage » : 3 strophes proposées, vers à toucher, pas de départ sans choix`);
    await page.click('#passList button:nth-child(2)');
    check((await t.n('.poem .l.off')) === 8 && (await page.evaluate(() => words[0].w)) === 'Et', `${tag} strophe 2 : le reste en gris`);
    await page.screenshot({ path: `${shots}/passage-${w}.png`, fullPage: true });
    await t.recite();
    check((await t.n('.poem .w.done')) === (await page.evaluate(() => exp.length)) && (await stars()) === 0, `${tag} strophe 2 dite : terminé sans relire le reste, étoiles de la poésie inchangées`);
    await page.click('#passNext');
    check((await page.evaluate(() => words[0].w)) === 'Bonne', `${tag} « Passage suivant » : strophe 3`);
    await t.recite(); check(!(await t.n('#passNext')), `${tag} dernière strophe : plus de passage suivant`);
    await page.click('#passPart'); await page.locator('.poem .pick').nth(2).click(); await page.locator('.poem .pick').nth(4).click();
    check((await page.evaluate(() => [words[0].w, words[words.length - 1].li].join())) === 'L’,5', `${tag} premier puis dernier vers : passage libre, à cheval sur deux strophes`);
    await page.click('#step-coeur');
    check((await t.n('.poem .l.off')) <= 2 && (await t.n('.poem .w.mask')) === (await page.evaluate(() => exp.length)), `${tag} même passage par cœur : seul le vers d’avant sert d’amorce`);
    await t.recite(); await page.click('#passAll');
    check((await page.evaluate(() => exp.length === allExp.length)) && (await t.n('.poem .off')) === 0, `${tag} retour à toute la poésie`);
    await t.recite((x) => x.split(' ').filter((_, i) => i < 12 || (i >= 27 && i < 40) || i >= 55).join(' '));
    check((await stars()) === 0 && (await t.txt('#bravo')).includes('Il manque un grand bout'), `${tag} plus d’un tiers sauté : pas d’étoile`);
    await page.click('#passPart'); check((await page.$$eval('.poem .pick', (l) => Math.max(...l.map((x) => x.querySelectorAll('.w').length)))) === 1, `${tag} choisir un passage par cœur : un seul mot par vers montré`);
    await page.click('#passAll');
    await t.recite(); check((await stars()) === 1, `${tag} poésie entière : les étoiles comptent`);
    await t.end(tag);
  };
  const guide = async (w, h, scheme) => {
    const tag = `[pas à pas ${w}]`, t = await open(w, h, scheme), { page } = t;
    const title = () => t.txt('#gdTitle'), seen = [];
    await page.click('#step-guide');
    check((await title()) === 'Découvre la poésie' && (await t.txt('#gdCount')) === 'Exercice 1 sur 12' && (await t.n('#gdDots i')) === 3, `${tag} départ : poésie entière à découvrir, 3 morceaux, 12 exercices`);
    // un exercice : bouton, ou récitation
    const one = async (change) => {
      seen.push(await title());
      if (await page.$eval('#gdOk', (n) => !n.hidden)) { await page.click('#gdOk'); return; }
      await t.recite(change); await page.click('#gdNext');
    };
    await one();
    // lecture avec un grand bout sauté
    await t.recite((x) => { const m = x.split(' '); return [...m.slice(0, 6), ...m.slice(-6)].join(' '); });
    check((await t.txt('#bravo')).includes('Il manque un bout'), `${tag} la moitié du morceau pas lue : refusé`); await page.click('#gdNext');
    await one();
    check((await title()) === 'Raconte' && ((await t.n('.poem .w')) === 0) === (await page.evaluate(() => promptOf(guide.queue[0]) < 2)), `${tag} « Raconte » : texte caché quand il faut s’en souvenir`);
    await one();
    check((await title()) === 'Avec des trous' && (await t.n('.poem .w')) === (await page.evaluate(() => exp.length)), `${tag} morceau seul à l’écran`);
    await page.reload();
    await page.evaluate(() => { if (!document.querySelector('#who').hidden) document.querySelector('#kids .kid-card').click(); }); await page.click('.poem-card:nth-child(2)');
    check((await title()) === 'Avec des trous' && (await t.txt('#gdCount')) === 'Exercice 5 sur 13', `${tag} page rechargée : reprend au même exercice`);
    await one(); await one(); await one(); await one();
    check((await title()) === 'La première lettre' && (await t.n('.poem .rest')) > 15, `${tag} première lettre seule visible`);
    await page.screenshot({ path: `${shots}/guide-lettres-${w}.png`, fullPage: true });
    await one(); await one();
    // par cœur raté : on relit, mots oubliés en bleu, nouvel essai
    await t.recite((x) => x.replace('petits chats du vieux voisin', '').replace('soleil ', ''));
    check((await t.txt('#bravo')).includes('Presque'), `${tag} par cœur avec oublis : « Presque ! »`);
    await page.click('#gdNext');
    check((await title()) === 'On relit' && (await t.n('.poem .w.hard')) >= 4, `${tag} relecture du morceau, mots oubliés en bleu`);
    await page.screenshot({ path: `${shots}/guide-relit-${w}.png`, fullPage: true });
    await one(); check((await t.txt('#gdText')).includes('Nouvel essai'), `${tag} puis nouvel essai`);
    await one(); await one();
    check((await title()) === 'Enchaîne', `${tag} puis les deux morceaux à la suite`);
    await one();
    check((await title()).includes('Fini pour aujourd’hui') && (await t.txt('#gdText')).includes('2 morceaux sur 3') && (await t.txt('#gdText')).includes('demain') && (await t.n('.poem .w')) === 0, `${tag} fin du jour : ${await t.txt('#gdText')}`);
    await page.screenshot({ path: `${shots}/guide-fin-${w}.png`, fullPage: true });
    // le lendemain
    await page.evaluate(() => sessionStorage.setItem('jour', 20001)); await page.reload();
    await page.evaluate(() => { if (!document.querySelector('#who').hidden) document.querySelector('#kids .kid-card').click(); }); await page.click('.poem-card:nth-child(2)');
    check((await title()) === 'Tu t’en souviens ?' && (await t.n('.poem .w.mask')) === (await t.n('.poem .w')), `${tag} lendemain : d’abord le rappel, sans le texte`);
    for (let i = 0; i < 20 && (await page.evaluate(() => guide.queue.length)); i++) {
      if ((await title()) === 'Petite pause') check((await t.n('.poem .w')) === 0, `${tag} pause : texte caché`);
      await one();
    }
    check(seen.includes('Toute la poésie !') && (await title()).includes('toute la poésie') && (await page.evaluate(() => best(poem.id, 'coeur'))) === 3, `${tag} toute la poésie dite par cœur : 3 étoiles, message final`);
    await page.click('#step-lire');
    check((await page.$eval('#guide', (n) => n.hidden)) && (await page.evaluate(() => exp.length === allExp.length)), `${tag} retour aux exercices libres`);
    await t.end(tag);
  };
  const reste = async () => { // date de récitation, passer, arrêter, poésie corrigée, suppression
    const tag = '[réglages]', t = await open(820, 1180, 'light'), { page } = t;
    await page.click('#step-guide');
    await page.fill('#gdDate', new Date(20002 * 864e5).toISOString().slice(0, 10)); await page.dispatchEvent('#gdDate', 'change');
    check((await page.evaluate(() => guide.queue.filter((q) => q.k === 'coeur').length)) === 3, `${tag} récitation dans deux jours : les 3 morceaux au programme du jour`);
    await page.evaluate(() => { T.tap = 600; }); await page.waitForTimeout(650);
    await page.dblclick('#gdSkip'); check((await t.txt('#gdTitle')) === 'Lis à voix haute', `${tag} « Passer cet exercice », double appui : un seul exercice passé`);
    await page.evaluate(() => { T.tap = 0; });
    await t.start(); check((await page.$eval('#guide', (n) => n.hidden)), `${tag} consigne rangée pendant la lecture`);
    await page.click('#stop'); check((await t.txt('#gdTitle')) === 'Lis à voix haute' && (await page.$eval('#guide', (n) => !n.hidden)), `${tag} « J’arrête » : même exercice`);
    for (let i = 0; i < 6; i++) await page.click('#gdSkip');
    await page.click('#gdEnd'); check((await t.txt('#gdTitle')).includes('Fini'), `${tag} « C’est assez pour aujourd’hui »`);
    await page.evaluate(() => { db.poems[1].text = db.poems[1].text.split('\n\n').slice(0, 2).join('\n\n'); save(); openPoem('p1'); });
    check((await page.$eval('#guide', (n) => n.hidden)), `${tag} texte corrigé : pas de vieux programme`);
    await page.click('#step-guide'); check((await t.n('#gdDots i')) === 2 && /Découvre|Lis à voix haute/.test(await t.txt('#gdTitle')), `${tag} texte corrigé : nouveau programme`);
    await page.evaluate(() => { guide.parts[0].lv = 2; guide.parts[0].due = 20003; db.poems[1].text = db.poems[1].text.replace('vieux voisin', 'grand vieux voisin'); save(); openPoem('p1'); openGuide(); });
    check((await page.evaluate(() => guide.parts.map((p) => p.lv).join())) === '2,-1', `${tag} mot ajouté par le parent : morceau appris gardé`);
    await page.click('#rdBack'); await page.click('#libParents'); await page.click('#poemAdmin .kid-row:nth-child(2) button:last-child');
    check((await page.evaluate(() => Object.keys(db.guide).length + Object.keys(db.holes).length)) === 0, `${tag} poésie supprimée : son programme aussi`);
    await t.end(tag);
  };
  const jobs = [trous(), repete(), passage(820, 1180, 'light'), passage(390, 844, 'dark'), guide(820, 1180, 'light'), guide(390, 844, 'dark'), reste()];
  await Promise.all(jobs.map((p) => p.catch((e) => check(false, 'arrêt : ' + e.stack.slice(0, 700)))));
  console.log(out.join('\n')); await b.close(); srv.close();
  process.exit(out.some((l) => l.startsWith('ÉCHEC')) ? 1 : 0);
})();
