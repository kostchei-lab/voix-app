// Répétition 0.2 : vrais formats de textes et dictée imparfaite, sans iPhone.
// Textes inventés seulement (aucun vrai rôle). Usage : node tests/e2e-repetition-textes.cjs <racine du dépôt voix-app> <dossier-captures>
//  1. repérage des personnages dans les mises en page courantes (parenthèses, tabulation, liste des personnages,
//     personnages numérotés, titres d'acte et de scène, faux personnages) ;
//  2. suivi de la voix quand la dictée se trompe (homophones, nom coupé, chiffres, abréviations, « euh », mot oublié) ;
//  3. fichiers : Word avec didascalies en italique, PDF avec en-tête et numéros de page, texte en UTF-16 ;
//  4. séances : poésie récitée d'un trait, réplique muette, écoute coupée sans cesse pendant un blanc, faux doublon.
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const [root, shots] = process.argv.slice(2);
const ROOT = path.resolve(root);
fs.mkdirSync(shots, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

// ---------- Word fait à la main (zip + XML), avec italique direct et style italique ----------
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
const run = (t, it) => `<w:r>${it ? '<w:rPr><w:i/></w:rPr>' : ''}<w:t xml:space="preserve">${esc(t)}</w:t></w:r>`;
const par = (runs, style) => `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}${runs.map(([t, i]) => run(t, i)).join('')}</w:p>`;
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
function docx(paras) {
  return zip([
    { name: '[Content_Types].xml', data: Buffer.from('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>') },
    { name: 'word/styles.xml', data: Buffer.from(`<?xml version="1.0" encoding="UTF-8"?><w:styles ${W}><w:style w:type="paragraph" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Didascalie"><w:name w:val="Didascalie"/><w:basedOn w:val="Normal"/><w:rPr><w:i/></w:rPr></w:style></w:styles>`) },
    { name: 'word/document.xml', data: Buffer.from(`<?xml version="1.0" encoding="UTF-8"?><w:document ${W}><w:body>${paras.join('')}</w:body></w:document>`) },
  ]);
}

let out = [], errors = [];
process.on('unhandledRejection', (e) => { console.log(out.join('\n')); console.log('ARRÊT :', e.message.split('\n')[0], errors.join(' | ')); process.exit(1); });
(async () => {
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const url = `http://localhost:${srv.address().port}/repetition/`;
  const browser = await chromium.launch();
  const check = (c, m) => out.push((c ? 'OK   ' : 'ÉCHEC ') + m);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(`
    window.__TIMING = { stall: 400, step: 300, end: 150, deaf: 3000, readBase: 50, readWord: 0, readMin: 100, readMax: 200 };
    window.__recs = [];
    class FakeRec {
      constructor() { window.__rec = this; window.__recs.push(this); this.results = []; }
      start() { setTimeout(() => { this.onstart && this.onstart(); this.onaudiostart && this.onaudiostart(); }, 10); }
      stop() { setTimeout(() => this.onend && this.onend(), 10); }
    }
    window.webkitSpeechRecognition = FakeRec;
    window.SpeechRecognition = FakeRec;
    window.__say = (text, final = true) => {
      const r = window.__rec; const item = [{ transcript: text }]; item.isFinal = final;
      if (r.results.length && !r.results[r.results.length - 1].isFinal) r.results.pop();
      r.results.push(item);
      r.onresult && r.onresult({ results: r.results });
    };
    window.__end = () => { const r = window.__rec; r.onend && r.onend(); };
  `);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('dialog', (d) => d.accept());
  await page.goto(url);
  const parse = (t) => page.evaluate((x) => { const p = parseScript(x); return { poem: p.poem, names: p.speakers.map((s) => s.name), items: p.items }; }, t);
  const who = (p) => p.names.join(' / ');

  // ---------- 1. Repérage des personnages ----------
  let p = await parse(['La barrière', '', 'Personnages :', 'GASPARD : le gardien, soixante ans', 'AUBRY : une voisine', '',
    'GASPARD (à voix basse) : Halte, qui va là ?', 'AUBRY : Une amie. Laissez-moi passer.', 'GASPARD (il lève la lanterne) : À cette heure-ci ?', 'AUBRY : La pluie ne m’a pas laissé le choix.'].join('\n'));
  check(who(p) === 'GASPARD / AUBRY' && p.items.length === 4 && p.items[0].text === 'Halte, qui va là ?' && p.items[0].didas === 'à voix basse' && !p.items.some((i) => /gardien|voisine/.test(i.text)),
    `« NOM (didascalie) : texte » et liste « NOM : description » non dite : ${who(p)}, ${p.items.length} répliques, 1re « ${p.items[0] && p.items[0].text} »`);
  p = await parse('GASPARD\tHalte, qui va là ?\nAUBRY\tUne amie.\nGASPARD\tÀ cette heure-ci ?\nAUBRY\tOui.');
  check(who(p) === 'GASPARD / AUBRY' && p.items.length === 4 && p.items[2].text === 'À cette heure-ci ?', `« NOM<tabulation>texte » (colonnes de Word) : ${who(p)}, ${p.items.length} répliques`);
  p = await parse('FEMME 1 : Tu viens ?\nHOMME : Où ça ?\nFEMME 2 : Moi je viens.\nFEMME 1 : Pourquoi ?\nHOMME : Pour voir.\nFEMME 2 : Allons-y.');
  check(who(p) === 'FEMME 1 / HOMME / FEMME 2' && p.items[0].text === 'Tu viens ?', `personnages numérotés séparés : ${who(p)}`);
  p = await parse('1ER GARDE : Halte !\nM. PERRIN. — Un ami.\nMme Aubry : Laissez-le.\nA : Tu entends ?\nB : Rien.\n1ER GARDE : Bon.\nM. PERRIN. — Merci.\nMme Aubry : Bonne nuit.\nA : Écoute.\nB : Rien du tout.');
  check(who(p) === '1ER GARDE / M. PERRIN / MME AUBRY / A / B' && p.items.length === 10, `noms « 1ER GARDE », « M. PERRIN », « Mme Aubry », « A », « B » : ${who(p)}`);
  p = await parse('GASPARD : Il faut mettre\nfin à tout cela, et sortir de la\nscène sans un mot.\nAUBRY : Vraiment ?\nGASPARD : Vraiment.\nAUBRY : Bien.');
  check(p.items[0] && p.items[0].text === 'Il faut mettre fin à tout cela, et sortir de la scène sans un mot.', `ligne qui commence par « fin… » ou « scène… » gardée dans la réplique : « ${p.items[0] && p.items[0].text} »`);
  p = await parse('ACTE I\nSCÈNE PREMIÈRE. Gaspard, Aubry.\nGASPARD : Bonsoir.\nAUBRY : Bonsoir.\nScène 2\nGASPARD : Encore vous ?\nAUBRY : Encore moi.\nRIDEAU');
  check(p.items.length === 4 && !p.items.some((i) => /SCÈNE|Scène|ACTE|RIDEAU/.test(i.text)), `titres d’acte et de scène écartés : ${p.items.map((i) => i.text).join(' | ')}`);
  p = await parse('LILI : Bonjour.\nMAX : Bonsoir.\nLILI : Déjà ?\nMAX : Déjà.');
  check(who(p) === 'LILI / MAX', `« LILI » n’est pas un chiffre romain : ${who(p) || 'poésie'}`);
  p = await parse('GASPARD, à M. Aubry. — Sortez !\nAUBRY. — Pas question.\nGASPARD. — Alors restez.\nAUBRY. — Merci.');
  check(p.items[0] && p.items[0].didas === 'à M. Aubry' && p.items[0].text === 'Sortez !', `didascalie avec « M. » : (${p.items[0] && p.items[0].didas}) « ${p.items[0] && p.items[0].text} »`);
  p = await parse('GASPARD : Encore une nuit.\nGASPARD : Encore une lampe à allumer.\nGASPARD : Et personne pour la voir.');
  check(!p.poem && who(p) === 'GASPARD' && p.items.length === 3 && p.items[0].text === 'Encore une nuit.', `monologue : un seul personnage, le nom n’est pas à dire (${p.poem ? 'poésie' : who(p)})`);
  p = await parse('GASPARD : Il m’a dit : reviens demain.\nAUBRY : Et alors ?\nGASPARD : Il m’a dit : reviens demain, je te dis.\nAUBRY : JAMAIS. Vous m’entendez ?\nGASPARD : JAMAIS. Pourquoi crier ?\nAUBRY : A, E, I.\nGASPARD : A, E, I, O.');
  check(who(p) === 'GASPARD / AUBRY' && p.items.length === 7, `pas de faux personnages (« Il m’a dit : », « JAMAIS. », « A, E, I. ») : ${who(p)}`);
  p = await parse('GASPARD : Je regarde la mon-\ntagne au loin.\nAUBRY : Belle vue.\nGASPARD : Oui.\nAUBRY : Oui.');
  check(p.items[0] && p.items[0].text === 'Je regarde la montagne au loin.', `mot coupé en fin de ligne recollé : « ${p.items[0] && p.items[0].text} »`);

  // ---------- 2. Suivi de la voix ----------
  const tr = (line, heard) => page.evaluate(([l, h]) => {
    const exp = tokens(l).map(word);
    const r = track(exp, tokens(spellNumbers(h)).map(word));
    return { done: r.pos >= exp.length, pos: r.pos, n: exp.length, skipped: r.skipped.map((i) => exp[i].raw), approx: [...r.approx].map(([i, w]) => `${w}→${exp[i].raw}`) };
  }, [line, heard]);
  const T2 = [
    ['Madame, ce n’est pas tout.', 'Madame se n’est pas tout', 'homophone « se » pour « ce »'],
    ['Il faut rendre la justice.', 'il faut rendre la jus tice', 'mot coupé en deux par la dictée'],
    ['Rendez-vous au 12.', 'rendez-vous au douze', 'chiffre du texte dit en lettres'],
    ['Rendez-vous au 12.', 'rendez-vous au 12', 'chiffre du texte écrit en chiffres par la dictée'],
    ['C’est au 2e étage.', 'c’est au deuxième étage', '« 2e » dit « deuxième »'],
    ['Bonjour, M. Dupont.', 'bonjour monsieur Dupont', '« M. » dit « monsieur »'],
    ['T’es là ?', 'tu es là', '« t’es » dit « tu es »'],
    ['Je ne sais pas ce que je veux.', 'je euh ne sais pas euh ce que je veux', '« euh » ignorés'],
    ['Montfleury est un mauvais acteur.', 'montfleura est un mauvais acteur', 'nom propre mal reconnu'],
  ];
  for (const [l, h, m] of T2) {
    const r = await tr(l, h);
    check(r.done && !r.skipped.length, `${m} : réplique finie, rien de sauté (${r.pos}/${r.n}${r.approx.length ? ', approché ' + r.approx.join(', ') : ''})`);
  }
  let r = await tr('Je vous l’envoie par une lettre.', 'je vous l’envoie par lettre');
  check(r.done && r.skipped.join() === 'une', `petit mot oublié avant le dernier : réplique finie, « ${r.skipped.join()} » marqué sauté`);
  r = await tr('Je vous l’envoie par une lettre.', 'je vous l’envoie par');
  check(!r.done && r.pos === 5, `témoin : arrêt avant la fin, réplique pas finie (${r.pos}/${r.n})`);
  r = await tr('Elle s’appelle Célimène et elle chante.', 'elle s’appelle célim');
  check(r.pos === 3 && !r.approx.length, `mot en cours de dictée (« célim… ») ni compté ni marqué approché (${r.pos}/${r.n})`);
  r = await tr('Je regarderai la lumière depuis la côte.', 'je regarde la lumière depuis la côte');
  check(r.done && r.approx.length === 1 && !r.skipped.length, `mot approché signalé : ${r.approx.join(', ')}`);

  // ---------- 3. Fichiers ----------
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'repetition-textes-'));
  const load = async (file) => {
    await page.click('#add');
    await page.setInputFiles('#file', file);
    await page.waitForFunction(() => !/Lecture/.test(document.getElementById('file-status').textContent));
    const t = await page.$eval('#ed-text', (n) => n.value);
    await page.click('#ed-back');
    return t;
  };
  const DOCX = path.join(tmp, 'barriere.docx');
  fs.writeFileSync(DOCX, docx([
    par([['LA BARRIÈRE', false]]),
    par([['GASPARD. — ', false], ['il lève la lanterne', true], [' Qui va là, à cette heure ? Je ne dors ', false], ['jamais', true], [' la nuit.', false]]),
    par([['Le vent souffle sur la barrière.', false]], 'Didascalie'),
    par([['AUBRY. — Une amie. Laissez-moi passer.', false]]),
    par([['Elle pose la main sur la barrière.', true]]),
    par([['GASPARD. — Passez donc, la pluie va tomber.', false]]),
    par([['AUBRY. — Merci, Gaspard.', false]]),
  ]));
  p = await parse(await load(DOCX));
  const all = p.items.map((i) => i.text).join(' | ');
  check(who(p) === 'GASPARD / AUBRY' && p.items[0].text === 'Qui va là, à cette heure ? Je ne dors jamais la nuit.' && p.items[0].didas === 'il lève la lanterne' && !/vent souffle|pose la main/.test(all),
    `Word : didascalies en italique (directes et par style) écartées, mot appuyé en italique gardé : « ${p.items[0] && p.items[0].text} »`);

  const PDF = path.join(tmp, 'barriere.pdf');
  {
    const pg = await browser.newPage();
    const scene = [];
    for (let k = 0; k < 3; k++) {
      scene.push(`<div style="${k ? 'page-break-before: always' : ''}">`);
      scene.push('<p>GASPARD</p><p>Qui va là, à cette heure de la nuit ?</p><p><i>Il lève la lanterne.</i></p><p>AUBRY</p><p>Une amie. Laissez-moi passer, je vous prie.</p>');
      scene.push('</div>');
    }
    await pg.setContent(`<html><body style="font: 15px serif">${scene.join('')}</body></html>`);
    await pg.pdf({ path: PDF, format: 'A5', displayHeaderFooter: true, margin: { top: '60px', bottom: '60px' },
      headerTemplate: '<div style="font-size:10px; width:100%; text-align:center">LA BARRIÈRE</div>',
      footerTemplate: '<div style="font-size:10px; width:100%; text-align:center">page <span class="pageNumber"></span></div>' });
    await pg.close();
  }
  const pdfText = await load(PDF);
  p = await parse(pdfText);
  check(who(p) === 'GASPARD / AUBRY' && p.items.length === 6 && !/BARRIÈRE|page \d|lanterne/.test(p.items.map((i) => i.text).join(' ')),
    `PDF : en-tête et numéros de page retirés, didascalie en italique écartée : ${who(p)}, ${p.items.length} répliques`);

  const U16 = path.join(tmp, 'barriere.txt');
  fs.writeFileSync(U16, Buffer.concat([Buffer.from([0xFF, 0xFE]), Buffer.from('GASPARD : Qui va là ?\nAUBRY : Une amie.\nGASPARD : Passez.\nAUBRY : Merci.', 'utf16le')]));
  p = await parse(await load(U16));
  check(who(p) === 'GASPARD / AUBRY' && p.items.length === 4, `fichier texte en UTF-16 : ${who(p) || 'illisible'}`);

  // ---------- 4. Séances ----------
  const addText = async (title, body, role) => {
    await page.click('#add');
    await page.fill('#ed-title', title);
    await page.fill('#ed-text', body);
    await page.click('#ed-parse');
    if (role) await page.check(`#ed-cast input[value="${role}"]`);
    await page.click('#ed-save');
    await page.waitForSelector('#session:not([hidden])');
  };
  const say = (t, f = true) => page.evaluate(([a, b]) => window.__say(a, b), [t, f]);
  const endText = async () => { await page.waitForSelector('#se-end:not([hidden])', { timeout: 15000 }); return page.$eval('#se-end', (n) => n.textContent); };
  const back = async () => { await page.click('#se-back'); await page.waitForSelector('#library:not([hidden])'); };

  const POEM = ['Le vent du soir passe la porte,', 'Il cherche un coin pour se poser,', 'Mais la maison est déjà morte', 'Et les volets sont bien fermés.',
    'Alors il monte sur le toit', 'Et chante seul, à demi-voix,', 'Une chanson que nul n’écoute', 'Sinon la lune sur la route.'];
  await addText('Le vent du soir', POEM.join('\n'));
  await page.click('#go');
  await page.waitForFunction(() => window.__recs.length >= 1 && document.querySelector('#se-progress').textContent.startsWith('1 /'));
  await page.waitForTimeout(150);
  await say(POEM.join(' ').replace(/[,.]/g, ''));
  let e = await endText();
  check(e.includes('sans aucune aide') && e.includes('2 répliques sur 2') && e.includes('0 mot sauté'), `poésie récitée d’un trait : le 2e morceau compte ce qui a déjà été dit (${e.replace(/\s+/g, ' ').slice(0, 90)})`);
  await back();

  await addText('Nuit', 'AUBRY : Tu dors ?\nGASPARD : …\nAUBRY : Bon, je m’en vais.\nGASPARD : Bonne nuit.', 'GASPARD');
  await page.click('#go');
  await page.waitForFunction(() => document.querySelector('#se-progress').textContent.startsWith('2 /'), null, { timeout: 5000 }).catch(() => {});
  const muted = (await page.$eval('#se-progress', (n) => n.textContent)).startsWith('2 /');
  check(muted, 'réplique muette « … » : un temps, puis la suite, sans rien dire');
  await say('bonne nuit');
  e = await endText();
  check(e.includes('2 répliques sur 2'), `réplique muette : séance finie (${e.replace(/\s+/g, ' ').slice(0, 60)})`);
  await back();

  await addText('Lanterne', 'AUBRY : Qui est là ?\nGASPARD : Le gardien de la barrière.\nAUBRY : Bonsoir.\nGASPARD : Bonsoir.', 'GASPARD');
  await page.click('#go');
  await page.waitForFunction(() => window.__recs.length >= 1);
  // l'iPhone coupe l'écoute toutes les 100 ms pendant le blanc : le souffleur doit quand même venir
  let hint = '';
  for (let k = 0; k < 20 && !hint; k++) {
    await page.waitForTimeout(100);
    await page.evaluate(() => window.__end());
    hint = await page.$eval('#bubble', (n) => n.textContent);
  }
  check(hint.includes('L'), `écoute coupée sans cesse pendant un blanc : le souffleur vient quand même (« ${hint} »)`);
  await page.click('#stop');
  await back();

  await addText('Là', 'AUBRY : Encore toi ?\nGASPARD : Là. Laissez-moi tranquille.\nAUBRY : Bon.\nGASPARD : Merci.', 'GASPARD');
  await page.click('#go');
  await page.waitForFunction(() => window.__recs.length >= 1 && document.querySelector('#status').textContent !== 'Lis le signal…');
  await say('Là');
  await say('Laissez-moi tranquille');
  await page.waitForFunction(() => document.querySelector('#se-progress').textContent.startsWith('2 /'), null, { timeout: 5000 }).catch(() => {});
  await say('merci');
  e = await endText();
  check(e.includes('0 mot sauté'), `« Là » puis « Laissez-moi » : pas pris pour un doublon (${e.replace(/\s+/g, ' ').slice(0, 80)})`);
  await page.screenshot({ path: `${shots}/textes-fin.png` });
  await back();

  check(!errors.length, 'aucune erreur dans la console' + (errors.length ? ' : ' + errors.join(' | ') : ''));
  console.log(out.join('\n'));
  const bad = out.filter((l) => l.startsWith('ÉCHEC')).length;
  console.log(`\n${out.length - bad} OK, ${bad} échec(s)`);
  await browser.close();
  srv.close();
  process.exit(bad ? 1 : 0);
})();
