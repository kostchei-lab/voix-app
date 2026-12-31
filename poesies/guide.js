// Mode « pas à pas » : quel morceau travailler, comment, et quand le revoir. Aucun affichage ici (testé par tests/guide.test.cjs).
// Principes et sources : dépôt privé essai, souffleur/mode-guide-fondements.md. Les nombres (taille des morceaux, délais,
// seuils) sont des choix de conception, à régler sur l'usage.
const Guide = (() => {
  const GAPS = [1, 3, 7, 14, 30]; // jours avant de revoir un morceau, après 0, 1, 2… rappels réussis un autre jour
  const NEW = 2;                  // nouveaux morceaux par jour sans date de récitation

  // Morceaux : 2 à 6 vers, une trentaine de mots, jamais à cheval sur deux strophes (sauf strophes minuscules).
  // counts : nombre de mots de chaque ligne, null pour un blanc ou une ligne sans mot. Rend [{ l0, l1, n }] (lignes comprises).
  function parts(counts) {
    const blocks = [];
    let cur = [];
    counts.forEach((n, i) => { if (n) cur.push(i); else if (cur.length) { blocks.push(cur); cur = []; } });
    if (cur.length) blocks.push(cur);
    const sum = (ls) => ls.reduce((s, i) => s + counts[i], 0), out = [];
    for (const b of blocks) {
      const k = Math.min(b.length, Math.max(Math.ceil(sum(b) / 38), Math.ceil(b.length / 6)));
      for (let g = 0; g < k; g++) { const ls = b.slice(Math.round(g * b.length / k), Math.round((g + 1) * b.length / k)); out.push({ l0: ls[0], l1: ls[ls.length - 1], n: sum(ls) }); }
    }
    // un vers isolé ou une strophe de quelques mots rejoint son voisin
    for (let i = 0; i < out.length && out.length > 1;) {
      if (out[i].n >= 8) { i++; continue; }
      const j = i + 1 < out.length ? i + 1 : i - 1, a = Math.min(i, j), b = Math.max(i, j);
      if (out[a].n + out[b].n > 45) { i++; continue; }
      out.splice(a, 2, { l0: out[a].l0, l1: out[b].l1, n: out[a].n + out[b].n });
      i = a;
    }
    return out;
  }

  const fresh = (count, sig) => ({ sig, parts: Array.from({ length: count }, () => ({ lv: -1, due: null })), queue: [], day: null, done: 0, seen: false, exam: null });
  const known = (s) => s.parts.filter((p) => p.lv >= 0).length;
  function due(s, lv, today) {
    const d = today + GAPS[Math.min(lv, GAPS.length - 1)];
    return s.exam && s.exam > today ? Math.min(d, Math.max(today + 1, s.exam - 1)) : d; // toujours revu la veille de la récitation
  }
  function quota(s, today) {
    const left = s.parts.length - known(s);
    if (!s.exam || s.exam <= today) return Math.min(left, NEW);
    return Math.min(left, 4, Math.max(1, Math.ceil(left / Math.max(1, s.exam - today - 1)))); // la veille sert à tout revoir
  }
  const T = (k, step, a, b = a) => ({ k, step, a, b });

  // Programme du jour. more : « encore un morceau » demandé par l'enfant.
  function plan(s, today, more) {
    const q = [], last = s.parts.length - 1;
    if (!s.seen) q.push(T('decouvre', null, 0, last));
    // 1. rappel de ce qui a été appris les autres jours, sans relire avant
    if (!more) for (let i = 0; i <= last; i++) {
      if (s.parts[i].lv < 0 || s.parts[i].due > today) continue;
      let b = i;
      while (b < last && b - i < 2 && s.parts[b + 1].lv >= 0 && s.parts[b + 1].due <= today) b++;
      q.push(T('revoir', 'coeur', i, b)); i = b;
    }
    // 2. nouveaux morceaux, deux par deux et entrelacés : le « par cœur » n'arrive jamais juste après la lecture
    const news = s.parts.map((p, i) => (p.lv < 0 ? i : -1)).filter((i) => i >= 0).slice(0, more ? 1 : quota(s, today));
    for (let g = 0; g < news.length; g += 2) {
      const two = news.slice(g, g + 2), a = two[0], b = two[two.length - 1];
      for (const i of two) q.push(T('lire', 'lire', i), T('sens', null, i), T('trous', 'trous', i));
      for (const i of two) q.push(T('initiales', 'initiales', i));
      if (two.length === 1) q.push(T('pause', null, a));
      for (const i of two) q.push(T('coeur', 'coeur', i));
      // 3. enchaîner avec le morceau d'avant : c'est entre deux strophes qu'on se perd
      const from = a > 0 && s.parts[a - 1].lv >= 0 || news.includes(a - 1) ? a - 1 : a;
      if (b > from) q.push(T('lier', 'coeur', from, b));
    }
    // 4. toute la poésie quand le dernier morceau est appris
    if (news.length && known(s) + news.length === s.parts.length && last > 0) {
      const l = q[q.length - 1];
      if (l.k === 'lier' && l.a === 0 && l.b === last) l.k = 'tout'; else q.push(T('tout', 'coeur', 0, last));
    }
    s.queue = q; s.day = today; s.done = 0; s.fails = 0;
    return q;
  }
  const allowed = (n) => Math.max(1, Math.floor(n * .08)); // la dictée se trompe parfois : une aide est toujours pardonnée

  // Résultat de l'exercice en tête : helps[i] = aides (mots soufflés, sautés, dits autrement) dans le morceau a + i.
  // Rend true (réussi) ou false, et met à jour les rendez-vous et la suite du programme.
  function result(s, helps, sizes, today) {
    const t = s.queue.shift();
    s.done++;
    if (!t.step) { if (t.k === 'decouvre') s.seen = true; return true; }
    if (t.step === 'lire') { // un grand bout pas lu : on relit une fois
      if (t.tries || !helps.some((h, i) => h > sizes[i] / 3)) return true;
      s.queue.unshift({ ...t, tries: 1 });
      return false;
    }
    const bad = helps.map((h, i) => h > allowed(sizes[i]));
    const ok = !bad.includes(true);
    if (t.k === 'revoir' && !t.tries) helps.forEach((_, i) => { const p = s.parts[t.a + i]; p.lv = bad[i] ? 0 : p.lv + 1; p.due = due(s, p.lv, today); });
    if (t.k === 'coeur' && ok) { const p = s.parts[t.a]; p.lv = 0; p.due = due(s, 0, today); }
    if (ok || t.k === 'aide') return ok; // l'essai plus facile ne relance jamais de cycle
    // le morceau le plus faible : relu, puis nouvel essai ; second échec : un essai plus facile et on avance (à revoir demain)
    const w = t.a + helps.indexOf(Math.max(...helps));
    if (!t.tries) s.queue.unshift({ ...T('relire', 'lire', w), hard: true }, { ...t, tries: 1 });
    else {
      if (t.k === 'coeur') { // pas su : il reviendra demain comme un nouveau morceau, et rien ne s'enchaîne dessus aujourd'hui
        s.queue = s.queue.filter((q) => !((q.k === 'lier' || q.k === 'tout') && q.a <= t.a && q.b >= t.a));
        if (++s.fails >= 2) s.queue = []; // deux morceaux ratés : assez pour aujourd'hui
      }
      if (t.step === 'coeur') s.queue.unshift(T('aide', 'initiales', w));
      for (let i = t.a; i <= t.b; i++) if (bad[i - t.a] && s.parts[i].lv > 0) { s.parts[i].lv = 0; s.parts[i].due = due(s, 0, today); }
    }
    return false;
  }
  function skip(s) { const t = s.queue.shift(); s.done++; if (t && t.k === 'decouvre') s.seen = true; }
  // Texte corrigé par le parent : un morceau garde son niveau si son texte est le même, ou si le découpage n'a pas changé
  function carry(old, s, today) {
    s.parts.forEach((p, i) => {
      const o = old.parts.find((x) => x.txt && x.txt === p.txt) || (old.parts.length === s.parts.length ? old.parts[i] : null);
      if (o) { p.lv = o.lv; p.due = o.due == null ? null : Math.max(o.due, today); }
    });
    s.exam = old.exam || null; s.seen = !!old.seen;
    return s;
  }
  const next = (s) => { const d = s.parts.filter((p) => p.lv >= 0).map((p) => p.due); return d.length ? Math.min(...d) : null; };

  // Trous : les mots sont groupés par trois ; à chaque tour un autre mot de chaque groupe est caché. En trois tours, tous
  // l'ont été ; l'ordre change d'un groupe et d'un cycle à l'autre. ids : numéros des mots qu'on peut cacher.
  const ORD = [[0, 1, 2], [1, 2, 0], [2, 0, 1], [0, 2, 1], [1, 0, 2], [2, 1, 0]];
  function holes(ids, round) {
    const cyc = Math.floor(round / 3), out = new Set();
    for (let g = 0; g * 3 < ids.length; g++) { const id = ids[g * 3 + ORD[(g * 5 + cyc * 7 + ((g * g + cyc) % 4)) % 6][round % 3]]; if (id != null) out.add(id); }
    return out;
  }
  const today = () => { if (typeof window !== 'undefined' && window.__DAY != null) return window.__DAY; const d = new Date(); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); };
  return { carry, parts, fresh, known, plan, result, skip, next, holes, allowed, today, quota };
})();
if (typeof module !== 'undefined') module.exports = Guide;
