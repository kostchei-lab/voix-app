// Mesure du suivi de « Mes poésies » sur des récitations simulées (poèmes du domaine public), avec une dictée imparfaite
// comme celle de l'iPad sans Internet : mots écrits autrement mais dits pareil (« mètre » pour « maître », « teint » pour
// « tint », « an » pour « en »…), petits mots avalés, mot coupé en deux, mot mal compris d'une lettre.
// Deux séries : un enfant qui récite juste (tout ce qui est marqué l'est à tort), puis un enfant qui saute ou remplace
// de vrais mots (ce qu'on doit trouver). Les erreurs de dictée sont un modèle choisi pour ce test, pas une mesure de l'iPad.
// Usage : node tests/mesure-poesies.cjs <poesies/index.html> [<autre version de la page, pour comparer>] [--exemples]
const fs = require('fs');

function load(file) {
  const html = fs.readFileSync(file, 'utf8');
  const code = html.slice(html.indexOf('const WINDOW'), html.indexOf('// ---------- Lecture des fichiers'));
  // eslint-disable-next-line no-new-func
  return new Function(`let exp = [];\n${code}\nreturn { WINDOW, KEEP, EXAMPLE, norm, displayWords, word, tokens, spellNumbers, track, same,
    judge: typeof judge === 'function' ? judge : null, setExp: (e) => { exp = e; } };`)();
}

const POEMS = {
  cigale: `La Cigale, ayant chanté
Tout l'été,
Se trouva fort dépourvue
Quand la bise fut venue :
Pas un seul petit morceau
De mouche ou de vermisseau.
Elle alla crier famine
Chez la Fourmi sa voisine,
La priant de lui prêter
Quelque grain pour subsister
Jusqu'à la saison nouvelle.
« Je vous paierai, lui dit-elle,
Avant l'Oût, foi d'animal,
Intérêt et principal. »
La Fourmi n'est pas prêteuse :
C'est là son moindre défaut.
Que faisiez-vous au temps chaud ?
Dit-elle à cette emprunteuse.
— Nuit et jour à tout venant
Je chantais, ne vous déplaise.
— Vous chantiez ? j'en suis fort aise.
Eh bien ! dansez maintenant.`,
  demain: `Demain, dès l'aube, à l'heure où blanchit la campagne,
Je partirai. Vois-tu, je sais que tu m'attends.
J'irai par la forêt, j'irai par la montagne.
Je ne puis demeurer loin de toi plus longtemps.

Je marcherai les yeux fixés sur mes pensées,
Sans rien voir au dehors, sans entendre aucun bruit,
Seul, inconnu, le dos courbé, les mains croisées,
Triste, et le jour pour moi sera comme la nuit.

Je ne regarderai ni l'or du soir qui tombe,
Ni les voiles au loin descendant vers Harfleur,
Et quand j'arriverai, je mettrai sur ta tombe
Un bouquet de houx vert et de bruyère en fleur.`,
  automne: `Les sanglots longs
Des violons
De l'automne
Blessent mon cœur
D'une langueur
Monotone.

Tout suffocant
Et blême, quand
Sonne l'heure,
Je me souviens
Des jours anciens
Et je pleure ;

Et je m'en vais
Au vent mauvais
Qui m'emporte
Deçà, delà,
Pareil à la
Feuille morte.`,
};

// Hasard reproductible
function rng(seed) { return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// Écritures qui se disent pareil (ou presque), comme la dictée peut en produire
const HOMO = [
  [/ai(?![nm])/, 'è'], [/è/, 'ai'], [/ê/, 'è'], [/é$/, 'er'], [/é$/, 'ez'], [/é$/, 'ée'], [/er$/, 'é'], [/ez$/, 'é'], [/ée$/, 'é'],
  [/ait$/, 'ais'], [/ais$/, 'ait'], [/ait$/, 'é'],
  [/an(?=[^aeiouyn]|$)/, 'en'], [/en(?=[^aeiouyn]|$)/, 'an'], [/ain(?=[^aeiouyn]|$)/, 'in'], [/in(?=[^aeiouyn]|$)/, 'ain'], [/ein/, 'in'], [/^un$/, 'hein'],
  [/eau/, 'o'], [/au/, 'o'], [/ô/, 'o'], [/([aiouéy])$/, '$1e'], [/ie$/, 'i'], [/ue$/, 'u'], [/([^sx])$/, '$1s'], [/s$/, ''],
  [/ph/, 'f'], [/([lmnprt])\1/, '$1'], [/^hé$/, 'eh'], [/^eh$/, 'hé'], [/^ô$/, 'oh'], [/^à$/, 'a'], [/où/, 'ou'], [/ç/, 'ss'],
];
const FUNC = new Set(['l’', 'd’', 'j’', 'm’', 'n’', 's’', 'qu’', 'c’', 'le', 'la', 'les', 'un', 'une', 'des', 'de', 'du', 'au', 'aux', 'à', 'en', 'et', 'ou', 'ne', 'se', 'ce', 'que', 'qui', 'il', 'je', 'tu', 'me', 'te', 'ma', 'sa', 'mon', 'son', 'mes', 'ses', 'lui', 'par', 'sur', 'pour', 'dans']);
const OTHER = ['maison', 'voiture', 'jardin', 'cheval', 'nuage', 'bateau', 'table', 'chanson', 'rivière', 'pomme', 'soleil', 'montagne', 'lapin', 'crayon'];

// Ce que l'enfant dit, mot par mot (élisions collées au mot suivant, comme la dictée les écrit)
function spoken(display) {
  const out = [];
  for (let i = 0; i < display.length; i++) {
    const w = display[i].toLowerCase().replace(/^[«»"“”(\[—–\s]+/, '').replace(/[«»"“”)\].,;:!?…—–\s]+$/, '');
    if (!w) continue;
    out.push({ w, k: i });
  }
  return out;
}
function noisy(list, R, opt) {
  const said = [], truth = { skip: new Set(), sub: new Set() };
  for (const { w, k } of list) {
    const content = !FUNC.has(w) && w.replace(/[^a-zà-ÿ]/g, '').length >= 4;
    if (opt.errors && content && R() < 0.04) { truth.skip.add(k); continue; }
    if (opt.errors && content && R() < 0.03) { truth.sub.add(k); said.push(OTHER[Math.floor(R() * OTHER.length)]); continue; }
    // dictée
    if (FUNC.has(w) && R() < 0.07) continue; // petit mot avalé
    let h = w;
    if (R() < 0.10) {
      // sur un petit mot, la dictée n'écrit qu'un autre petit mot qui existe (« eh », « a », « ou », « hein »)
      const rules = content ? HOMO : HOMO.filter(([re]) => re.source.startsWith('^'));
      for (let tries = 0; tries < 4 && rules.length; tries++) {
        const [re, by] = rules[Math.floor(R() * rules.length)];
        if (re.test(h)) { h = h.replace(re, by); break; }
      }
    } else if (h.length >= 7 && R() < 0.02) h = h.slice(0, Math.ceil(h.length / 2)) + ' ' + h.slice(Math.ceil(h.length / 2));
    else if (h.length >= 5 && R() < 0.02) { const p = 1 + Math.floor(R() * (h.length - 2)); h = h.slice(0, p) + 'aeioulrst'[Math.floor(R() * 9)] + h.slice(p + 1); }
    said.push(h);
  }
  // les élisions collées : « l’ odeur » → « l’odeur »
  return { text: said.join(' ').replace(/’ /g, '’'), truth };
}

// Suivi vers par vers, comme la page (même fenêtre, même début arrêté)
function follow(L, exp, chunks) {
  let C = 0, anchor = 0, pos = 0, heard = '';
  const cSkipped = [], cApprox = new Map();
  let res = { skipped: [], approx: [] };
  for (const chunk of chunks) {
    heard += ' ' + chunk;
    const all = L.tokens(L.spellNumbers(heard)).map(L.word);
    for (let pass = 0; pass < 50; pass++) {
      const r = L.track(exp.slice(C, Math.min(exp.length, C + L.WINDOW)), all.slice(anchor));
      const p = C + r.pos;
      if (p < pos) break;
      pos = p;
      res = { skipped: [...cSkipped, ...r.skipped.map((k) => k + C)], approx: [...cApprox, ...[...r.approx].map(([k, v]) => [k + C, v])] };
      const K = r.pos - L.KEEP;
      if (K < 12 || r.rowJ[K] == null) break;
      for (const k of r.skipped) if (k < K) cSkipped.push(k + C);
      for (const [k, v] of r.approx) if (k < K) cApprox.set(k + C, v);
      anchor += r.rowJ[K]; C += K;
    }
  }
  if (L.judge) { L.setExp(exp); return { pos, ...L.judge(res.skipped, res.approx, pos) }; }
  // version 0.2.0 : tout mot sauté compte ; un mot entendu à la place est « presque » s'il est proche, sinon « dit autrement »
  const approx = new Map(), other = new Map();
  for (const [k, v] of res.approx) (L.same(exp[k], L.word(v)) ? approx : other).set(k, v);
  return { pos, skipped: new Set(res.skipped), pardon: new Set(), approx, other };
}

function measure(file, runs = 300, examples = false) {
  const seen = new Map();
  const note = (k, exp, kind, v) => { const key = `${kind} : ${exp[k].raw}${v ? ' ← ' + v : ''}`; seen.set(key, (seen.get(key) || 0) + 1); };
  const L = load(file);
  const poems = { corbeau: L.EXAMPLE.text, ...POEMS };
  const tot = { words: 0, sessions: 0, three: 0, reached: 0, skip: 0, other: 0, approx: 0, pardon: 0,
    eWords: 0, realSkip: 0, foundSkip: 0, realSub: 0, foundSub: 0, eFalse: 0 };
  let seed = 1;
  for (const text of Object.values(poems)) {
    const lines = text.split('\n').filter((l) => l.trim() && L.norm(l)).map((l) => L.displayWords(l));
    const display = lines.flat();
    const exp = display.map((x) => L.word(x.replace(/^[«»"“”(\[—–\s]+/, '').replace(/[«»"“”)\].,;:!?…—–\s]+$/, '')));
    const sp = spoken(display);
    for (const errors of [false, true]) {
      for (let n = 0; n < runs; n++) {
        const R = rng(seed++);
        // un morceau de dictée par vers
        const chunks = [], truth = { skip: new Set(), sub: new Set() };
        let i = 0;
        for (const l of lines) {
          const part = sp.slice(i, i + l.length); i += l.length;
          const r = noisy(part, R, { errors });
          chunks.push(r.text);
          for (const k of r.truth.skip) truth.skip.add(k);
          for (const k of r.truth.sub) truth.sub.add(k);
        }
        const out = follow(L, exp, chunks);
        if (!errors) {
          tot.sessions++; tot.words += exp.length;
          if (out.pos >= exp.length) tot.reached++;
          tot.skip += out.skipped.size; tot.other += out.other.size; tot.approx += out.approx.size; tot.pardon += out.pardon.size;
          if (out.skipped.size + out.other.size === 0 && out.pos >= exp.length) tot.three++;
          if (examples) {
            for (const k of out.skipped) note(k, exp, 'sauté');
            for (const [k, v] of out.other) note(k, exp, 'dit autrement', v);
            for (const [k, v] of out.approx) note(k, exp, 'presque', v);
          }
        } else {
          tot.eWords += exp.length;
          tot.realSkip += truth.skip.size; tot.realSub += truth.sub.size;
          for (const k of truth.skip) if (out.skipped.has(k)) tot.foundSkip++;
          for (const k of truth.sub) if (out.other.has(k) || out.skipped.has(k)) tot.foundSub++;
          for (const k of out.skipped) if (!truth.skip.has(k) && !truth.sub.has(k)) tot.eFalse++;
          for (const k of out.other.keys()) if (!truth.skip.has(k) && !truth.sub.has(k)) tot.eFalse++;
        }
      }
    }
  }
  const per100 = (x, n) => (100 * x / n).toFixed(2);
  const pc = (x, n) => (100 * x / n).toFixed(1) + ' %';
  return [
    `Enfant qui récite juste (${tot.sessions} récitations, ${Object.keys(poems).length} poèmes) :`,
    `  marqués à tort pour 100 mots : sautés ${per100(tot.skip, tot.words)}, dits autrement ${per100(tot.other, tot.words)}, presque ${per100(tot.approx, tot.words)}`,
    `  petits mots accordés pour 100 mots : ${per100(tot.pardon, tot.words)}`,
    `  récitations finies sans rien d’orange (3 étoiles hors souffleur) : ${pc(tot.three, tot.sessions)} ; poésie suivie jusqu’au bout : ${pc(tot.reached, tot.sessions)}`,
    `Enfant qui se trompe (même nombre de récitations) :`,
    `  vrais mots sautés trouvés : ${pc(tot.foundSkip, tot.realSkip)} (${tot.realSkip}) ; vrais mots remplacés trouvés : ${pc(tot.foundSub, tot.realSub)} (${tot.realSub})`,
    `  autres mots marqués en orange pour 100 mots : ${per100(tot.eFalse, tot.eWords)}`,
    ...(examples ? ['Marqués à tort le plus souvent (enfant qui récite juste) :', ...[...seen].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, n]) => `  ${n} × ${k}`)] : []),
  ].join('\n');
}

const examples = process.argv.includes('--exemples');
const files = process.argv.slice(2).filter((a) => a !== '--exemples');
if (!files.length) { console.log('Usage : node tests/mesure-poesies.cjs <poesies/index.html> [<autre version>]'); process.exit(1); }
for (const f of files) { console.log(`== ${f}`); console.log(measure(f, 300, examples)); }
