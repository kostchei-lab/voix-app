// Moteur du mode « pas à pas » et des trous (poesies/guide.js). Usage : node tests/guide.test.cjs
const fs = require('fs'), path = require('path');
const m = { exports: {} };
new Function('module', fs.readFileSync(path.join(__dirname, '../poesies/guide.js'), 'utf8'))(m);
const G = m.exports;
let bad = 0;
const check = (c, t) => { console.log((c ? 'OK   ' : 'ÉCHEC ') + t); if (!c) bad++; };

// Morceaux
const alex = [9, 9, 9, 9, null, 9, 9, 9, 9, null, 9, 9, 9, 9];
check(G.parts(alex).length === 3, 'trois quatrains : trois morceaux');
check(G.parts(Array(18).fill(8)).every((p) => p.l1 - p.l0 >= 1 && p.n <= 45), 'fable d’un seul bloc : morceaux de 2 vers au moins, 45 mots au plus');
check(G.parts([3, 2, 2, 3, 2, 1, null, 2, 3, 2, 4, 3, 3]).length === 2, 'vers très courts : une strophe par morceau');
check(G.parts([5, null, 9, 9, 9]).length === 1, 'vers isolé : rejoint la strophe voisine');
check(G.parts([4]).length === 1 && G.parts([]).length === 0, 'un seul vers, ou rien : pas d’erreur');
for (const c of [alex, Array(18).fill(8), [5, null, 9, 9, 9], [2, null, 2, null, 2]]) {
  const seen = G.parts(c).flatMap((p) => c.map((n, i) => (n && i >= p.l0 && i <= p.l1 ? i : -1)).filter((i) => i >= 0));
  check(seen.length === c.filter(Boolean).length && new Set(seen).size === seen.length, 'chaque vers dans un morceau et un seul');
}
// Trous
for (const n of [1, 5, 9, 40, 133]) {
  const ids = Array.from({ length: n }, (_, i) => i * 2), r = [0, 1, 2, 3, 4, 5].map((k) => G.holes(ids, k));
  check(ids.every((i) => r[0].has(i) + r[1].has(i) + r[2].has(i) === 1) && ids.every((i) => r[3].has(i) + r[4].has(i) + r[5].has(i) === 1), `${n} mots : tous cachés une fois en trois tours`);
}
const pat = [...G.holes(Array.from({ length: 60 }, (_, i) => i), 0)].map((x, i) => x - i * 3).join('');
check(new Set(pat).size === 3, 'place des trous irrégulière : ' + pat);

// Programme : un enfant simulé, plusieurs jours
function live(nParts, { fail = () => false, days = 40, exam = null, n = 30 } = {}) {
  const s = G.fresh(nParts, 'x'), log = [];
  s.exam = exam;
  for (let d = 100; d < 100 + days; d++) {
    if (exam && d >= exam) break;
    G.plan(s, d);
    let k = 0;
    while (s.queue.length) {
      const t = s.queue[0], size = t.b - t.a + 1;
      log.push({ d, ...t });
      G.result(s, Array.from({ length: size }, () => (fail(t, d) ? 9 : 0)), Array(size).fill(n), d);
      if (++k > 200) throw new Error('programme sans fin');
    }
  }
  return { s, log };
}
{
  const { s, log } = live(5);
  const d0 = log.filter((x) => x.d === 100).map((x) => x.k + x.a);
  check(d0.join(' ') === 'decouvre0 lire0 sens0 trous0 lire1 sens1 trous1 initiales0 initiales1 coeur0 coeur1 lier0', 'jour 1 : ' + d0.join(' '));
  check(log.filter((x) => x.d === 101)[0].k === 'revoir', 'jour 2 : commence par le rappel, sans relire');
  check(log.some((x) => x.k === 'tout' && x.a === 0 && x.b === 4) && G.known(s) === 5, 'dernier morceau appris : toute la poésie');
  const rev = log.filter((x) => x.k === 'revoir' && x.a <= 0 && x.b >= 0).map((x) => x.d - 100);
  check(rev.join() === '1,4,11,25', 'premier morceau revu aux jours ' + rev.join(', '));
  log.forEach((x, i) => { if (x.k === 'coeur' && ['lire', 'relire'].includes(log[i - 1].k)) bad++; });
  check(!log.some((x, i) => x.k === 'coeur' && log[i - 1].k === 'lire'), 'jamais de « par cœur » juste après la lecture');
}
{
  const { log } = live(1, { days: 1 });
  check(log.map((x) => x.k).join(' ') === 'decouvre lire sens trous initiales pause coeur', 'poésie d’un seul morceau : une pause avant le « par cœur »');
  const all = live(3, { fail: (t) => t.step !== 'lire', days: 12 });
  const per = {}; all.log.forEach((x) => { per[x.d] = (per[x.d] || 0) + 1; });
  check(Math.max(...Object.values(per)) <= 45, `enfant qui échoue à tout : jamais bloqué, ${Math.max(...Object.values(per))} exercices au plus en un jour`);
  check(all.s.parts.every((p) => p.lv <= 0), 'enfant qui échoue à tout : tout reste à revoir le lendemain');
}
{
  const { s, log } = live(8, { exam: 105 });
  check(G.known(s) === 8, 'récitation dans 5 jours, 8 morceaux : tous appris avant');
  const eve = log.filter((x) => x.d === 104 && x.k === 'revoir').reduce((n, x) => n + x.b - x.a + 1, 0);
  check(eve === 8, `veille de la récitation : ${eve} morceaux sur 8 revus`);
  check(live(4, { exam: 101 }).log.length > 0, 'récitation demain : programme quand même');
}
{
  const s = G.fresh(2, 'x'); s.seen = true; s.parts = [{ lv: 2, due: 100 }, { lv: 1, due: 100 }];
  G.plan(s, 100);
  check(G.result(s, [0, 9], [20, 20], 100) === false && s.parts[0].lv === 3 && s.parts[1].lv === 0 && s.parts[1].due === 101, 'rappel : seul le morceau oublié repart de zéro');
  check(s.queue[0].k === 'relire' && s.queue[0].a === 1 && s.queue[1].k === 'revoir', 'on relit le morceau oublié, puis nouvel essai');
  G.result(s, [0], [20], 100); G.result(s, [0, 0], [20, 20], 100);
  check(s.parts[1].lv === 0 && s.parts[0].lv === 3, 'réussir tout de suite après avoir relu ne repousse pas le rendez-vous');
  G.plan(s, 100); check(!s.queue.length, 'rien à revoir : pas de programme inutile');
}
{
  const s = G.fresh(3, 'x'); G.plan(s, 100);
  while (s.queue.length && s.queue[0].k !== 'coeur') G.result(s, [0], [30], 100);
  G.result(s, [9], [30], 100); G.result(s, [0], [30], 100); G.result(s, [9], [30], 100);
  check(s.parts[0].lv === -1 && s.queue[0].k === 'aide' && !s.queue.some((q) => q.k === 'lier'), 'par cœur raté deux fois : pas compté comme appris, rien ne s’enchaîne dessus');
  const n = s.queue.length; G.result(s, [9], [30], 100); check(s.queue.length === n - 1, 'essai plus facile raté : pas de nouveau cycle');
  G.plan(s, 101); check(s.queue[0].k === 'lire' && s.queue[0].a === 0, 'le lendemain : ce morceau est réappris en premier');
  const r = G.fresh(1, 'x'); r.seen = true; G.plan(r, 1); check(G.result(r, [15], [30], 1) === false && r.queue[0].k === 'lire', 'lecture avec un grand bout sauté : à relire');
  const o = G.fresh(3, 'x'); o.parts = [{ lv: 2, due: 9, txt: 'a' }, { lv: 1, due: 5, txt: 'b' }, { lv: -1, due: null, txt: 'c' }];
  const c1 = G.fresh(3, 'y'); ['a', 'b bis', 'c'].forEach((x, i) => { c1.parts[i].txt = x; }); G.carry(o, c1, 4);
  const c2 = G.fresh(2, 'z'); ['b', 'd'].forEach((x, i) => { c2.parts[i].txt = x; }); G.carry(o, c2, 4);
  check(c1.parts.map((p) => p.lv).join() === '2,1,-1' && c2.parts.map((p) => p.lv).join() === '1,-1', 'faute corrigée par le parent : niveaux gardés');
}
if (bad) { console.log(`${bad} échec(s)`); process.exit(1); }
console.log('Tout est bon.');
