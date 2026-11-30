// Test de bout en bout de Répétition 0.3 : signal lu à voix haute (synthèse et reconnaissance simulées).
// Seul texte utilisé : la scène inventée « Cent douze marches ».
// Usage : node tests/e2e-repetition-voix.cjs <racine du dépôt voix-app> <dossier-captures>
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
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

const FAKE = `
  window.__TIMING = { stall: 400, step: 300, end: 150, deaf: 3000, readBase: 50, readWord: 0, readMin: 100, readMax: 200 };
  window.__recs = [];
  class FakeRec {
    constructor() { window.__rec = this; window.__recs.push(this); this.results = []; }
    start() { setTimeout(() => { this.onstart && this.onstart(); this.onaudiostart && this.onaudiostart(); }, 10); }
    stop() { setTimeout(() => this.onend && this.onend(), 10); }
  }
  window.webkitSpeechRecognition = FakeRec;
  window.SpeechRecognition = FakeRec;
  try { Object.defineProperty(navigator, 'audioSession', { value: { type: 'auto' }, configurable: true }); } catch (e) {}
  window.__say = (text, final = true) => {
    const r = window.__rec; const item = [{ transcript: text }]; item.isFinal = final;
    if (r.results.length && !r.results[r.results.length - 1].isFinal) r.results.pop();
    r.results.push(item);
    r.onresult && r.onresult({ results: r.results });
  };
  // Synthèse simulée : chaque phrase dure window.__sayMs ; window.__sayStuck = true : la fin n'arrive jamais.
  window.__spoken = []; window.__cancels = 0; window.__sayMs = 300; window.__sayStuck = false;
  const voices = [
    { name: 'Amélie', lang: 'fr-CA', voiceURI: 'com.apple.voice.compact.fr-CA.Amelie' },
    { name: 'Thomas', lang: 'fr-FR', voiceURI: 'com.apple.voice.compact.fr-FR.Thomas' },
    { name: 'Thomas', lang: 'fr-FR', voiceURI: 'com.apple.voice.compact.fr-FR.Thomas' },
    { name: 'Samantha', lang: 'en-US', voiceURI: 'com.apple.voice.compact.en-US.Samantha' },
  ];
  let cur = null;
  const synth = {
    getVoices: () => voices,
    addEventListener() {},
    speak(u) {
      window.__spoken.push({ text: u.text, voice: u.voice && u.voice.voiceURI, volume: u.volume });
      cur = u;
      setTimeout(() => { u.onstart && u.onstart(); }, 5);
      if (!window.__sayStuck) setTimeout(() => { if (cur === u) { cur = null; u.onend && u.onend(); } }, u.text.trim() ? window.__sayMs : 1);
    },
    cancel() { window.__cancels++; const u = cur; cur = null; if (u && u.onerror) u.onerror({ error: 'canceled' }); },
  };
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
  window.SpeechSynthesisUtterance = function (text) { this.text = text; this.volume = 1; };
`;
const FORBIDDEN = ['marches', 'lampe', 'GASPARD', 'Gaspard', 'INSPECTRICE', 'brume', 'Cent douze', 'phare', 'mouettes'];

(async () => {
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const url = `http://localhost:${srv.address().port}/repetition/`;
  const browser = await chromium.launch();
  const out = [];
  const check = (c, m) => out.push((c ? 'OK   ' : 'ÉCHEC ') + m);
  for (const [scheme, width, height] of [['light', 390, 844], ['dark', 390, 844], ['light', 1280, 900]]) {
    const tag = `[${scheme} ${width}]`;
    const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: scheme });
    await ctx.addInitScript(FAKE);
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('dialog', (d) => d.accept());
    await page.goto(url);
    const text = (s) => page.$eval(s, (n) => n.textContent);
    const say = (t, f = true) => page.evaluate(([a, b]) => window.__say(a, b), [t, f]);
    const waitLine = (k) => page.waitForFunction((x) => document.querySelector('#se-progress').textContent.startsWith(x + ' /'), k);
    const spoken = () => page.evaluate(() => window.__spoken.filter((x) => x.text.trim()).map((x) => x.text));

    await page.click('#example');
    check(!(await page.isHidden('#voice-box')) && (await page.getAttribute('#voice-off', 'aria-pressed')) === 'true' && await page.isHidden('#voice-pick'),
      `${tag} réglage du signal visible, « en silence » par défaut`);
    await page.click('#voice-on');
    const opts = await page.$$eval('#voice-name option', (ns) => ns.map((n) => n.textContent));
    check(opts.length === 2 && opts[0].startsWith('Thomas (fr-FR') && opts[1].startsWith('Amélie (fr-CA'), `${tag} voix françaises seulement, sans doublon, fr-FR d’abord : ${opts.join(' ; ')}`);
    await page.selectOption('#voice-name', 'com.apple.voice.compact.fr-CA.Amelie');
    if (width === 390) await page.screenshot({ path: `${shots}/${scheme}-${width}-voix-reglage.png`, fullPage: true });

    // Réplique 1 : voix, écho capté pendant la voix (ignoré), puis la réplique dite
    await page.evaluate(() => { window.__sayMs = 900; });
    await page.click('#go');
    await waitLine(1);
    check((await page.evaluate(() => window.__spoken[0])).volume === 0, `${tag} voix débloquée dans le toucher « Commencer »`);
    await page.waitForFunction(() => window.__spoken.filter((x) => x.text.trim()).length === 1);
    const s1 = await spoken();
    check(s1[0] === 'Monsieur Gaspard ? On m’a dit que je vous trouverais ici, tout en haut.', `${tag} la voix lit le signal, sans le nom du personnage`);
    check((await page.evaluate(() => window.__spoken[1].voice)) === 'com.apple.voice.compact.fr-CA.Amelie', `${tag} voix choisie utilisée`);
    check((await text('#status')) === 'Écoute le signal…', `${tag} pendant la voix : « Écoute le signal… »`);
    await say('Monsieur Gaspard on m’a dit que je vous trouverais ici');
    await page.waitForTimeout(600);
    check((await text('#bubble')) === '' && (await page.$$eval('#line .w.done', (n) => n.length)) === 0, `${tag} pendant la voix : pas d’aide, rien compté comme dit (écho de la voix ignoré)`);
    await page.waitForFunction(() => document.querySelector('#status').textContent === 'À toi.');
    await say('Où voulez-vous que je sois depuis trente ans je monte ces cent douze marches deux fois par jour');
    await waitLine(2);
    check(true, `${tag} après la voix : réplique suivie, signal suivant enchaîné`);
    // Réplique 2 : aide après le blanc, une fois la voix finie
    await page.evaluate(() => { window.__sayMs = 200; });
    await page.waitForFunction(() => document.querySelector('#status').textContent === 'À toi.');
    await page.waitForFunction(() => document.querySelector('#bubble').textContent === '« U… »');
    check(true, `${tag} souffleur actif après la voix (« U… »)`);
    await say('Une lettre posez-la sur la table à côté de la lampe je la lirai quand la nuit sera tombée');
    await waitLine(3);
    // Réplique 3 : « Réplique suivante » pendant la voix : voix coupée, signal suivant lu
    await page.evaluate(() => { window.__sayMs = 2000; });
    await waitLine(3);
    await page.waitForFunction(() => document.querySelector('#status').textContent === 'Écoute le signal…');
    const c0 = await page.evaluate(() => window.__cancels);
    await page.click('#skip');
    await waitLine(4);
    check((await page.evaluate(() => window.__cancels)) > c0 && (await spoken()).slice(-1)[0].startsWith('Le phare sera automatisé'), `${tag} « Réplique suivante » pendant la voix : voix coupée, signal suivant lu`);
    // Réplique 4 : la voix ne finit jamais (défaut connu de Safari) : la page continue après le délai
    await page.evaluate(() => { window.__sayStuck = true; window.__sayMs = 200; });
    await page.click('#skip');
    await waitLine(5);
    await page.waitForFunction(() => document.querySelector('#status').textContent === 'À toi.', null, { timeout: 9000 });
    check(true, `${tag} voix sans fin : la page reprend seule après le délai`);
    await page.evaluate(() => { window.__sayStuck = false; });
    await say('Je regarderai la lumière depuis la côte comme tout le monde et je me demanderai qui veille sur elle');
    await waitLine(6);
    await page.click('#stop');
    await page.waitForSelector('#se-end:not([hidden])');
    await page.click('#copy');
    const rep = await text('#report');
    if (process.env.SHOW_REPORT) console.log(rep);
    check(rep.includes('RÉPÉTITION 0.3.0') && rep.includes('Voix du signal : oui, Amélie (fr-CA)') && /fin normale \d/.test(rep) && rep.includes('délai dépassé 1') && /voix \d+\.\d s, \d+ captés/.test(rep),
      `${tag} rapport : voix, fins normales, délai dépassé, voix et mots captés par réplique`);
    check(/^ {2}1 : .*voix \d+\.\d s, [1-9]\d* captés/m.test(rep), `${tag} rapport : écho de la voix compté à la réplique 1`);
    const leak = FORBIDDEN.filter((w) => rep.includes(w));
    check(!leak.length, `${tag} rapport sans aucun mot du texte${leak.length ? ' — trouvé : ' + leak.join(', ') : ''}`);
    check((await page.evaluate(() => navigator.audioSession.type)) === 'auto', `${tag} réglage son remis à « auto »`);

    // Préférence gardée ; « en silence » : aucune voix
    await page.reload();
    await page.click('.text-card');
    check((await page.getAttribute('#voice-on', 'aria-pressed')) === 'true' && (await page.inputValue('#voice-name')) === 'com.apple.voice.compact.fr-CA.Amelie', `${tag} choix de la voix gardé après rechargement`);
    await page.click('#voice-off');
    const n0 = (await spoken()).length;
    await page.selectOption('#se-from', '0');
    await page.click('#go');
    await waitLine(1);
    await page.waitForTimeout(300);
    check((await spoken()).length === n0 && (await text('#status')) !== 'Écoute le signal…', `${tag} signal en silence : aucune voix`);
    await page.click('#stop');
    await page.waitForSelector('#se-end:not([hidden])');
    await page.click('#copy');
    check((await text('#report')).includes('Voix du signal : non'), `${tag} rapport : « Voix du signal : non »`);
    check(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${tag} pas de défilement horizontal`);
    check(!errors.length, `${tag} aucune erreur dans la console${errors.length ? ' — ' + errors.join(' | ') : ''}`);
    await ctx.close();
  }
  await browser.close();
  srv.close();
  console.log(out.join('\n'));
  const bad = out.filter((l) => l.startsWith('ÉCHEC')).length;
  console.log(`\n${out.length - bad} OK, ${bad} échec(s)`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
