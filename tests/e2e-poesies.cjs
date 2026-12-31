// Test de bout en bout de « Mes poésies » 0.2.1 avec une reconnaissance simulée et une coupure du réseau simulée.
// La reconnaissance simulée peut devenir sourde quand on la rouvre (window.__deafFrom), comme sur l'iPhone à l'essai de la 0.2.0.
// Usage : node tests/e2e-poesies.cjs <racine du dépôt voix-app> <dossier-captures>
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const [root, shots] = process.argv.slice(2);
const ROOT = path.resolve(root);
fs.mkdirSync(shots, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain' };
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

// ---------- Fichiers à importer : une poésie inventée pour les tests ----------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'poesies-'));
const INV = { title: 'Les trois chats', author: 'Lucie Martin', verses: [['Les 3 petits chats du voisin', 'Dorment au soleil du matin,', 'L’un sur le mur, l’autre au jardin,'], ['Et le dernier, tout près du pain,', 'Rêve à la souris de demain.']] };
const TXT = path.join(tmp, 'chats.txt');
fs.writeFileSync(TXT, `${INV.title}\n${INV.author}\n\n${INV.verses.map((s) => s.join('\n')).join('\n\n')}\n`);
const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b) => { let c = 0xFFFFFFFF; for (const x of b) c = CRC[(c ^ x) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function zip(files) {
  const locals = [], centrals = [];
  let off = 0;
  for (const { name, data } of files) {
    const nb = Buffer.from(name), comp = zlib.deflateRawSync(data), crc = crc32(data);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(8, 8);
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nb.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(8, 10);
    ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(nb.length, 28); ch.writeUInt32LE(off, 42);
    locals.push(lh, nb, comp); centrals.push(ch, nb);
    off += 30 + nb.length + comp.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, end]);
}
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// Word : un paragraphe par strophe, vers séparés par Maj + Entrée (<w:br/>), le titre en deux morceaux.
const wp = (runs) => `<w:p>${runs}</w:p>`;
const wr = (t) => `<w:r><w:t xml:space="preserve">${esc(t)}</w:t></w:r>`;
const DOCX = path.join(tmp, 'chats.docx');
fs.writeFileSync(DOCX, zip([
  { name: '[Content_Types].xml', data: Buffer.from('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>') },
  { name: 'word/document.xml', data: Buffer.from(`<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${
    wp(wr('Les trois ') + wr('chats')) + wp(wr(INV.author)) + wp('') + INV.verses.map((s) => wp(s.map((v, i) => (i ? '<w:r><w:br/></w:r>' : '') + wr(v)).join(''))).join(wp(''))
  }</w:body></w:document>`) },
]));
const PDF = path.join(tmp, 'chats.pdf');

const FAKE = `
  window.__TIMING = { stall: 500, step: 400, first: 200, deaf: 3000, ping: 800, recheck: 600, lastWord: 300, planePoll: 300, idle: 60000, sourde: 1500, settle: 300 };
  window.__recs = [];
  class FakeRec {
    constructor() { window.__rec = this; window.__recs.push(this); this.results = []; this.deaf = window.__recs.length > (window.__deafFrom ?? Infinity); }
    start() { setTimeout(() => { this.onstart && this.onstart(); this.onaudiostart && this.onaudiostart(); }, 10); }
    stop() { this.stopped = true; setTimeout(() => this.onend && this.onend(), 10); }
    abort() { this.aborted = true; setTimeout(() => this.onend && this.onend(), 10); }
  }
  window.webkitSpeechRecognition = FakeRec;
  window.SpeechRecognition = FakeRec;
  window.__say = (text, final = true) => {
    const r = window.__rec; if (r.deaf) return;
    const item = [{ transcript: text }]; item.isFinal = final;
    if (r.results.length && !r.results[r.results.length - 1].isFinal) r.results.pop();
    r.results.push(item);
    r.onresult && r.onresult({ results: r.results });
  };
  window.__end = () => { const r = window.__rec; r.onend && r.onend(); };
  window.__err = (code) => { const r = window.__rec; r.onerror && r.onerror({ error: code }); r.onend && r.onend(); };
`;
const plain = (l) => l.replace(/[«»:;!?.,…]/g, ' ').replace(/\s+/g, ' ').trim();
// Ce qui ne doit jamais figurer dans le rapport : mots de la poésie, titres, prénoms.
const FORBIDDEN = ['corbeau', 'Corbeau', 'renard', 'fromage', 'ramage', 'Léa', 'Tom', 'chats', 'Lucie', 'La Fontaine'];

(async () => {
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://localhost:${srv.address().port}`;
  const url = `${base}/poesies/`;
  const browser = await chromium.launch();
  const out = [];
  const check = (c, m) => out.push((c ? 'OK   ' : 'ÉCHEC ') + m);
  {
    const p = await browser.newPage();
    await p.setContent(`<html><body style="font: 16px serif; margin: 40px"><p style="font-size:22px">${INV.title}</p><p>${INV.author}</p>${INV.verses.map((s) => `<p style="margin:28px 0 0">${s.map(esc).join('<br>')}</p>`).join('')}</body></html>`);
    await p.pdf({ path: PDF, format: 'A5' });
    await p.close();
  }

  let first = true;
  for (const [scheme, width, height] of [['light', 820, 1180], ['dark', 390, 844], ['light', 1280, 900]]) {
    const tag = `[${scheme} ${width}]`;
    const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: scheme });
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
    await ctx.addInitScript(FAKE);
    const page = await ctx.newPage();
    const errors = [], outside = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(m.text())) errors.push(m.text()); });
    page.on('dialog', (d) => { const m = /(\d+) × (\d+)/.exec(d.message()); d.accept(m ? String(m[1] * m[2]) : d.type() === 'prompt' ? 'Zoé' : undefined); });
    page.on('request', (r) => { if (!r.url().startsWith(base) && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) outside.push(r.url()); });
    await page.goto(url);
    const text = (s) => page.$eval(s, (n) => n.textContent);
    const say = (t, f = true) => page.evaluate(([a, b]) => window.__say(a, b), [t, f]);
    const count = (sel) => page.$$eval(sel, (n) => n.length);
    const visible = (s) => page.$eval(s, (n) => !n.hidden);
    const listening = () => page.waitForFunction(() => document.querySelector('#status').textContent.includes('je t’écoute'));
    const verses = await page.evaluate(() => EXAMPLE.text.split('\n'));
    const pw = verses.map(plain);
    const all = pw.join(' ');

    // Qui récite ? (aucun enfant au départ)
    check((await text('#whoTitle')) === 'Qui va réciter ?' && (await visible('#kidForm')), `${tag} premier lancement : on demande le prénom`);
    if (width === 820) await page.screenshot({ path: `${shots}/${scheme}-${width}-qui.png` });
    await page.fill('#kidName', 'Léa');
    await page.click('#kidForm button[type=submit]');
    check((await text('#libTitle')) === 'Les poésies de Léa' && (await text('#list')).includes('nouvelle'), `${tag} bibliothèque de Léa, poésie d’exemple nouvelle`);

    // Étape 1 : je lis. Connecté → on demande le mode avion ; hors ligne → la séance démarre
    await page.click('.poem-card');
    check((await page.getAttribute('#step-lire', 'aria-pressed')) === 'true' && (await count('.poem .w.mask')) === 0, `${tag} étape « Je lis », texte visible`);
    check((await text('#poem')).includes('Maître corbeau, sur un arbre perché,'), `${tag} texte de l’exemple aligné sur la source`);
    await page.click('#go');
    await page.waitForSelector('#plane:not([hidden])');
    check((await text('#planeMsg')).includes('encore connecté') && (await page.evaluate(() => window.__recs.length)) === 0, `${tag} connecté : mode avion demandé, micro pas ouvert`);
    if (width !== 1280) await page.screenshot({ path: `${shots}/${scheme}-${width}-avion.png` });
    await ctx.setOffline(true);
    await page.click('#planeOk');
    await listening();
    check(!(await visible('#plane')), `${tag} hors ligne : la séance démarre`);
    await say(pw.slice(0, 2).join(' '));
    const d1 = await count('.poem .w.done');
    check(d1 === 12, `${tag} deux vers suivis : ${d1} mots verts`);
    await page.evaluate(() => window.__end());
    await page.waitForTimeout(50);
    check((await page.evaluate(() => window.__recs.length)) === 2, `${tag} écoute relancée après une coupure`);
    // doublon de Safari : le second résultat redonne tout le premier
    await say(pw.slice(2, 5).join(' '));
    await say(pw.slice(2, 8).join(' '));
    check((await count('.poem .w.done')) === (await page.evaluate(() => words.filter((w) => w.li < 8).length)), `${tag} doublon de Safari absorbé (${await count('.poem .w.done')} mots verts)`);
    await say(pw.slice(8).join(' '));
    await page.waitForSelector('#bravo:not([hidden])');
    check((await text('#bravo')).includes('Bravo, sans aucune aide') && (await count('#bravo .stars .off')) === 0, `${tag} fin de l’étape 1 : 3 étoiles`);
    if (width === 820) await page.screenshot({ path: `${shots}/${scheme}-${width}-bravo.png` });

    // Étape 2 : avec des trous ; « perché » oublié (sauté), « ces » dit « ses » (même son), « plumage » mal compris (presque)
    await page.click('#bravo button');
    check((await page.getAttribute('#step-trous', 'aria-pressed')) === 'true' && (await count('.poem .w.mask')) > 20, `${tag} étape « Avec des trous » : ${await count('.poem .w.mask')} mots cachés`);
    await page.click('#go');
    await listening();
    await say(all.replace('arbre perché', 'arbre').replace('de ces bois', 'de ses bois').replace('votre plumage', 'votre plumache'));
    await page.waitForSelector('#bravo:not([hidden])');
    const tb = await text('#bravo');
    check(tb.includes('1 mot sauté') && (await count('.poem .w.skip')) === 1, `${tag} un mot sauté, en orange, 2 étoiles`);
    check((await count('.poem .w.approx')) === 1 && (await page.$eval('.poem .w.approx', (n) => n.textContent)).startsWith('plumage'), `${tag} « plumache » : mot presque juste, en violet, sans pénalité`);

    // Étape 3 : par cœur ; le souffleur donne la première lettre, puis le début du mot
    await page.click('#bravo button');
    check((await count('.poem .w.mask')) === (await count('.poem .w')), `${tag} étape « Par cœur » : tout est caché`);
    await page.click('#go');
    await listening();
    await say(pw[0]);
    await page.waitForFunction(() => document.querySelector('#bubble').textContent.includes('Ça commence'));
    const b1 = await text('#bubble');
    check(b1.includes('« T… »'), `${tag} souffleur : ${b1}`);
    await page.waitForFunction(() => document.querySelector('#bubble').textContent.includes('Ten'));
    const b2 = await text('#bubble');
    check(b2.includes('« Ten… »'), `${tag} puis le début du mot : ${b2}`);
    if (width !== 1280) await page.screenshot({ path: `${shots}/${scheme}-${width}-souffleur.png` });
    await say(pw.slice(1).join(' '));
    await page.waitForSelector('#bravo:not([hidden])');
    check((await text('#bravo')).includes('1 mot soufflé') && (await count('.poem .w.hinted')) === 1, `${tag} fin par cœur : 1 mot soufflé (en bleu)`);
    check((await page.evaluate(() => window.__recs.length)) === 2 && (await visible('#micInfo')), `${tag} trois étapes avec la même écoute (aucune réouverture), micro ouvert signalé entre les séances`);

    if (first) {
      // Dictée hors ligne : homophones (« mètre », « teint », « eh ») et petit mot avalé (« en ») : rien de marqué, 3 étoiles
      await page.click('#step-lire');
      await page.click('#go');
      await listening();
      await say(all.replace('Maître corbeau', 'mètre corbeau').replace('Tenait en son', 'Tenait son').replace('Lui tint', 'lui teint').replace('Hé bonjour', 'eh bonjour'));
      await page.waitForSelector('#bravo:not([hidden])');
      const marked = await count('.poem .w.skip, .poem .w.other, .poem .w.approx');
      check(marked === 0 && (await text('#bravo')).includes('Bravo, sans aucune aide'), `${tag} homophones et petit mot avalé par la dictée : ${marked} mot marqué, 3 étoiles`);
      // Mot faux pendant qu'on parle : sa marque orange attend que la dictée se pose
      await page.click('#go');
      await listening();
      await say(pw[0] + ' tenait en son bec un gâteau maître renard', false);
      const pend = await count('.poem .w.pend'), early = await count('.poem .w.other');
      await page.waitForTimeout(700);
      check(pend === 1 && early === 0 && (await count('.poem .w.other')) === 1, `${tag} mot faux : marque orange montrée une fois la dictée posée (${pend} en attente, puis ${await count('.poem .w.other')})`);
      await page.click('#stop');
      await say(pw[0] + ' tenait en son bec un gâteau maître renard'); // la dictée rend définitif le résultat en cours, après « J'arrête »
      await page.click('#step-coeur');

      // Un vers entier oublié : on le retrouve plus loin, ses 6 mots sont sautés
      await page.click('#go');
      await listening();
      await say(pw.slice(0, 2).join(' ') + ' ' + pw.slice(3).join(' '));
      await page.waitForSelector('#bravo:not([hidden])');
      check((await count('.poem .w.skip')) === 6, `${tag} un vers oublié : ${await count('.poem .w.skip')} mots sautés, la suite est suivie`);

      // Mot remplacé (« gâteau ») et dernier mot jamais reconnu (« jamais ») : « dit autrement », pas 3 étoiles, la séance finit
      await page.click('#go');
      await listening();
      await say(all.replace('un fromage', 'un gâteau').replace(/prendrait plus$/, 'prendrait jamais'));
      await page.waitForSelector('#bravo:not([hidden])', { timeout: 5000 });
      check((await count('.poem .w.other')) === 2 && (await text('#bravo')).includes('2 mots dits autrement') && (await count('#bravo .stars .off')) >= 1, `${tag} mot remplacé et dernier mot faux : 2 « dits autrement », la séance finit`);

      // Élision : le souffleur donne « l’o… » pour « l’odeur »
      await page.click('#go');
      await listening();
      await say(pw.slice(0, 2).join(' ') + ' Maître renard par');
      await page.waitForFunction(() => document.querySelector('#bubble').textContent.includes('Ça commence'));
      check((await text('#bubble')).includes('« l’o… »'), `${tag} souffleur sur une élision : ${await text('#bubble')}`);
      // Silence : pause, puis « Je continue » (toujours hors ligne) reprend à la même place
      await page.waitForFunction(() => !document.querySelector('#resume').hidden, null, { timeout: 10000 });
      check((await text('#status')).includes('Je n’entends plus rien'), `${tag} pause après un long silence`);
      const rp = await page.evaluate(() => window.__recs.length);
      await say('lui tint à peu près ce langage'); // dit pendant la pause : ne compte pas
      await page.click('#resume');
      await listening();
      check((await page.evaluate(() => window.__recs.length)) === rp, `${tag} « Je continue » sans rouvrir l’écoute`);
      await say('l’odeur alléché ' + pw.slice(3).join(' '));
      await page.waitForSelector('#bravo:not([hidden])');
      check((await count('.poem .w.skip')) === 0, `${tag} reprise à la même place, fin sans mot sauté, mots dits pendant la pause ignorés`);

      // Reconnexion pendant la séance : pause, « Je continue » redemande le mode avion
      await page.click('#go');
      await listening();
      await say(pw[0]);
      await ctx.setOffline(false);
      await page.waitForFunction(() => document.querySelector('#status').textContent.includes('reconnecté'), null, { timeout: 5000 });
      check(await page.evaluate(() => !ear.open && window.__recs[window.__recs.length - 1].aborted), `${tag} reconnexion pendant la séance : pause, écoute fermée`);
      await page.click('#resume');
      await page.waitForSelector('#plane:not([hidden])');
      check(true, `${tag} « Je continue » connecté : mode avion redemandé`);
      await ctx.setOffline(true);
      await page.click('#planeOk');
      await listening();
      await page.click('#stop');

      // Sans Internet, la reconnaissance échoue : message clair, pas de relance en boucle
      await page.click('#go');
      await listening();
      const n0 = await page.evaluate(() => window.__recs.length);
      await page.evaluate(() => window.__err('network'));
      await page.waitForTimeout(100);
      check((await text('#status')).includes('Sans Internet') && (await page.evaluate(() => window.__recs.length)) === n0, `${tag} erreur « network » hors ligne : message, pas de relance`);
      await page.click('#stop');
      // Écoute rouverte (coupure de l'iPhone) qui reste sourde : message, « Réveiller l'écoute » recharge la page au même endroit
      await page.click('#go');
      await listening();
      await say(pw[0]);
      const stepNow = await page.evaluate(() => step);
      await page.evaluate(() => { window.__deafFrom = window.__recs.length; window.__end(); });
      await page.waitForFunction(() => !document.querySelector('#wake').hidden, null, { timeout: 10000 });
      check((await text('#status')).includes('n’entend plus') && (await visible('#wakeHelp')), `${tag} écoute rouverte sourde : ${await text('#status')}`);
      await Promise.all([page.waitForEvent('load'), page.click('#wake')]);
      await page.waitForFunction(() => document.querySelector('#status').textContent.includes('réveillée'));
      check((await text('#rdTitle')) === 'Le Corbeau et le Renard' && (await page.evaluate(() => step)) === stepNow, `${tag} page réveillée : même poésie, même étape`);
      await page.click('#go');
      await listening();
      await say(pw[0]);
      check((await count('.poem .w.done')) === 6, `${tag} après le réveil : la voix est de nouveau suivie`);
      await page.click('#stop');

      // Étape 2 : pas d'aide sur un mot visible (« Tenait »)
      await page.click('#step-trous');
      await page.click('#go');
      await listening();
      await say(pw[0]);
      await page.waitForTimeout(1200);
      check((await text('#bubble')) === '', `${tag} étape 2 : pas de souffleur sur un mot visible`);
      await page.click('#stop');
      check(await visible('#micInfo'), `${tag} après « J’arrête » : micro encore ouvert, signalé`);
      await page.evaluate(() => { T.idle = 300; armIdle(); });
      await page.waitForTimeout(700);
      check(!(await visible('#micInfo')) && (await page.evaluate(() => !ear.open && window.__rec.stopped)), `${tag} sans séance pendant T.idle : écoute fermée`);
      await page.evaluate(() => { T.idle = 60000; });
      // Connecté : carte mode avion, puis retour ; la coupure du réseau ne lance rien en cachette
      await ctx.setOffline(false);
      const r0 = await page.evaluate(() => window.__recs.length);
      await page.click('#go');
      await page.waitForSelector('#plane:not([hidden])');
      check(!(await visible('#go')), `${tag} carte mode avion : un seul bouton`);
      await page.click('#rdBack');
      await ctx.setOffline(true);
      await page.waitForTimeout(900);
      check((await page.evaluate(() => window.__recs.length)) === r0 && (await visible('#library')), `${tag} retour pendant la carte mode avion : aucune écoute cachée`);
      // Mode avion mis pendant que la carte est affichée : la séance démarre toute seule
      await ctx.setOffline(false);
      await page.click('.poem-card');
      await page.click('#go');
      await page.waitForSelector('#plane:not([hidden])');
      await ctx.setOffline(true);
      await listening();
      check(true, `${tag} coupure d’Internet détectée : la séance démarre sans toucher`);
      await page.click('#stop');
      await ctx.setOffline(false);

      // Deuxième enfant : progrès séparés
      await page.click('#rdBack');
      await page.click('#libWho');
      await page.click('#kidAdd');
      await page.fill('#kidName', 'Tom');
      await page.click('#kidForm button[type=submit]');
      check((await text('#libTitle')) === 'Les poésies de Tom' && (await text('#list')).includes('nouvelle'), `${tag} deuxième enfant : ses propres progrès`);
      await page.click('#libWho');
      check((await count('#kids .kid-card')) === 2, `${tag} « Qui récite ? » : deux enfants`);
      await page.click('#kids .kid-card:first-child');
      check((await text('#list')).includes('Par cœur'), `${tag} retour à Léa : ses étoiles`);

      // Import : texte, Word, PDF (titre, auteur, strophes, nombre en chiffres)
      for (const [f, kind] of [[TXT, 'texte'], [DOCX, 'Word'], [PDF, 'PDF']]) {
        await page.click('#addBtn');
        await page.setInputFiles('#edFile', f);
        await page.waitForFunction(() => /Vérifie|n’arrive|aucun|ancien/.test(document.querySelector('#edFileMsg').textContent), null, { timeout: 15000 });
        const got = await page.evaluate(() => ({ t: edTitle.value, a: edAuthor.value, x: edText.value, m: edFileMsg.textContent }));
        const want = INV.verses.map((s) => s.join('\n')).join('\n\n');
        check(got.t === INV.title && got.a === INV.author && got.x === want, `${tag} import ${kind} : titre, auteur, 5 vers, 2 strophes${got.x === want ? '' : ' — ' + JSON.stringify(got)}`);
        if (kind === 'PDF') break;
        await page.click('#edBack');
      }
      if (width === 820) await page.screenshot({ path: `${shots}/${scheme}-${width}-ajout.png` });
      await page.click('#edSave');
      check((await text('#rdTitle')) === INV.title && (await count('.poem .l')) === 5 && (await count('.poem .gap')) === 1, `${tag} poésie importée : 5 vers, un blanc entre les strophes`);
      await ctx.setOffline(true);
      await page.click('#go');
      await listening();
      await say('les trois petits chats du voisin dorment au soleil du matin l\'un sur le mur l\'autre au jardin et le dernier tout près du pain rêve à la souris de demain');
      await page.waitForSelector('#bravo:not([hidden])');
      check((await text('#bravo')).includes('Bravo'), `${tag} « 3 » du texte dit « trois » : reconnu`);
      await ctx.setOffline(false);

      // Fichier sans titre (premier vers sans ponctuation) et ligne « * * * » : rien n'est retiré, l'étoile n'est pas à dire
      await page.click('#rdBack');
      await page.click('#addBtn');
      const T2 = path.join(tmp, 'pluie.txt');
      fs.writeFileSync(T2, 'Il pleut il pleut\nLes escargots sortent\nEt les fleurs aussi\n* * *\nLe ciel est gris\nLe soleil dort\n');
      await page.setInputFiles('#edFile', T2);
      await page.waitForFunction(() => /Vérifie/.test(document.querySelector('#edFileMsg').textContent));
      check((await page.$eval('#edTitle', (n) => n.value)) === '' && (await page.$eval('#edText', (n) => n.value)).startsWith('Il pleut il pleut'), `${tag} premier vers sans ponctuation : pas pris pour un titre`);
      await page.fill('#edTitle', 'Pluie');
      await page.click('#edSave');
      check((await count('.poem .deco')) === 1 && (await count('.poem .w')) === 18, `${tag} ligne « * * * » affichée, pas à dire (${await count('.poem .w')} mots)`);
      await page.click('#step-coeur');
      await ctx.setOffline(true);
      await page.click('#go');
      await listening();
      await say('il pleut il pleut les escargots sortent et les fleurs aussi');
      await page.waitForFunction(() => document.querySelector('#bubble').textContent.includes('Ça commence'));
      check((await text('#bubble')).includes('« L… »'), `${tag} pause entre strophes : le souffleur passe « * * * » et donne « L… »`);
      await say('il pleut il pleut les escargots sortent et les fleurs aussi le ciel est gris le soleil dort');
      await page.waitForSelector('#bravo:not([hidden])');
      await ctx.setOffline(false);

      // Pour les parents : rapport sans aucun mot, réglage du mode avion
      await page.click('#rdBack');
      await page.click('#libParents');
      check(await page.$eval('#planeOpt', (n) => n.checked), `${tag} parents : mode avion demandé par défaut`);
      const rep = await page.$eval('#report', (n) => n.value);
      const leaks = FORBIDDEN.filter((w) => rep.includes(w));
      check(rep.includes('Séance 1') && rep.includes('network') && rep.includes('sourde') && rep.includes('connexion') && rep.includes('doublons 1')
        && rep.includes('petits mots accordés 1') && rep.includes('gardée de la séance d’avant') && rep.includes('page réveillée') && /n° \d+ : 0/.test(rep), `${tag} rapport : séances, erreurs, pauses, doublon, écoute gardée, résultats par ouverture`);
      check(leaks.length === 0, `${tag} rapport sans texte ni prénom${leaks.length ? ' — trouvé : ' + leaks.join(', ') : ''}`);
      await page.click('#copyReport');
      await page.waitForFunction(() => document.querySelector('#reportMsg').textContent);
      check((await text('#reportMsg')).includes('Copié'), `${tag} rapport copié`);
      await page.screenshot({ path: `${shots}/${scheme}-${width}-parents.png`, fullPage: true });
      // Option « Mots du Corbeau » : une séance du Corbeau avec un mot remplacé ; jamais les mots d'une autre poésie
      await page.click('#detailOpt');
      await page.click('#paBack');
      await page.click('.poem-card');
      await page.click('#step-lire');
      await ctx.setOffline(true);
      await page.click('#go');
      await listening();
      await say(all.replace('un fromage', 'un gâteau'));
      await page.waitForSelector('#bravo:not([hidden])');
      await ctx.setOffline(false);
      await page.click('#rdBack');
      await page.click('#libParents');
      const rep2 = await page.$eval('#report', (n) => n.value);
      check(rep2.includes('fromage → « gâteau » : dit autrement') && rep2.includes('entendu : Maître corbeau sur un arbre perché') && !['chats', 'Lucie', 'Léa', 'Tom', 'escargots'].some((w) => rep2.includes(w)), `${tag} option « Mots du Corbeau » : mots marqués et ce qui a été entendu, rien d’autre`);
      await page.click('#detailOpt');
      await page.click('#planeOpt');
      check((await text('#planeInfo')).includes('Attention'), `${tag} mode avion décoché : avertissement`);
      await page.click('#paBack');
      await page.click('.poem-card');
      await page.click('#go');
      await listening();
      check(!(await visible('#plane')), `${tag} sans mode avion demandé : la séance démarre connectée`);
      await page.click('#stop');
      await page.click('#rdBack');
      await page.click('#libParents');
      await page.click('#planeOpt');
      await page.click('#paBack');
    } else await page.click('#rdBack');

    // Rechargement : enfants, étoiles et poésies gardés ; suppression
    await ctx.setOffline(false);
    await page.reload();
    if (first) {
      check((await count('#kids .kid-card')) === 2, `${tag} après rechargement : « Qui récite ? » avec deux enfants`);
      await page.click('#kids .kid-card:first-child');
    }
    const lib = await text('#list');
    check(lib.includes('Par cœur') && (first ? lib.includes(INV.title) : true), `${tag} progrès gardés après rechargement`);
    if (first) {
      await page.click('#libParents');
      await page.click('#poemAdmin .kid-row:nth-child(2) button:last-child');
      check(!(await text('#poemAdmin')).includes(INV.title), `${tag} parents : suppression d’une poésie`);
      await page.click('#kidAdmin .kid-row:last-child button:first-of-type');
      check((await text('#kidAdmin')).includes('Zoé'), `${tag} parents : enfant renommé`);
      await page.click('#kidAdmin .kid-row:last-child button:last-of-type');
      check(!(await text('#kidAdmin')).includes('Zoé'), `${tag} parents : enfant supprimé`);
      await page.click('#paBack');
    }
    if (first) {
      await page.evaluate(() => navigator.serviceWorker.ready);
      await ctx.setOffline(true);
      await page.reload();
      check(await page.evaluate(() => !document.querySelector('#who').hidden || !document.querySelector('#library').hidden), `${tag} hors ligne : la page s’ouvre depuis la copie locale`);
      check((await page.evaluate(() => netState())) === 'hors ligne', `${tag} hors ligne : la vérification n’est jamais servie par la copie locale`);
      await ctx.setOffline(false);
      await page.reload();
    }
    await page.screenshot({ path: `${shots}/${scheme}-${width}-bibliotheque.png` });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    check(!overflow, `${tag} pas de défilement horizontal`);
    check(outside.length === 0, `${tag} aucune requête hors du site ${outside.join(' ')}`);
    check(errors.length === 0, `${tag} aucune erreur JavaScript ${errors.join(' | ')}`);
    await ctx.close();
    first = false;
  }

  // Page neuve, hors ligne, rien reçu du tout : l'iPad ne sait peut-être pas écouter sans Internet
  {
    const ctx = await browser.newContext({ viewport: { width: 820, height: 1180 } });
    await ctx.addInitScript(FAKE);
    const page = await ctx.newPage();
    await page.goto(url);
    await page.fill('#kidName', 'Léa');
    await page.click('#kidForm button[type=submit]');
    await page.click('.poem-card');
    await ctx.setOffline(true);
    await page.click('#go');
    await page.waitForFunction(() => !document.querySelector('#resume').hidden, null, { timeout: 10000 });
    const st = await page.$eval('#status', (n) => n.textContent);
    check(st.includes('sans Internet') && (await page.$eval('#wake', (n) => n.hidden)), `[page neuve] rien reçu hors ligne : ${st}`);
    await ctx.close();
  }

  // Reprise des données de la version 0.1.0 : l'historique va à « Enfant 1 »
  {
    const ctx = await browser.newContext({ viewport: { width: 820, height: 1180 } });
    await ctx.addInitScript(FAKE);
    const page = await ctx.newPage();
    await page.goto(url);
    await page.evaluate(() => {
      localStorage.clear();
      localStorage.setItem('poesies-v1', JSON.stringify({ poems: [{ id: 'exemple-corbeau', title: 'Le Corbeau et le Renard', author: 'Jean de La Fontaine', text: 'Maître Corbeau, sur un arbre perché,', history: [{ date: '2026-11-30T10:00:00Z', step: 'coeur', stars: 2, hints: 1, skipped: 0, dur: 40 }] }, { id: 'pabc', title: 'Ma poésie', author: '', text: 'Un vers\nDeux vers', history: [] }] }));
    });
    await page.reload();
    const lib = await page.$eval('#list', (n) => n.textContent);
    const st = await page.evaluate(() => ({ old: localStorage.getItem('poesies-v1'), v2: JSON.parse(localStorage.getItem('poesies-v2')) }));
    check((await page.$eval('#libTitle', (n) => n.textContent)) === 'Les poésies d’Enfant 1' && lib.includes('Par cœur') && lib.includes('Ma poésie'), '[reprise 0.1.0] historique et poésies repris pour « Enfant 1 »');
    check(st.old === null && st.v2.poems[0].text.startsWith('Maître corbeau'), '[reprise 0.1.0] ancienne mémoire effacée, exemple mis à jour');
    await ctx.close();
  }
  await browser.close();
  srv.close();
  console.log(out.join('\n'));
  process.exit(out.some((l) => l.startsWith('ÉCHEC')) ? 1 : 0);
})();
