// Lire une poésie sur une photo, dans la page : la photo n'est ni envoyée, ni enregistrée.
// 1. redresser (quatre coins, quarts de tour, ombres, inclinaison)  2. lire (tesseract, dossier lecture/)
// 3. rendre des vers, des strophes et la liste des mots douteux, à relire par un adulte.
const Photo = (() => {
  const MAX_IN = 3000, MIN_OUT = 1800, MAX_OUT = 2800, DOUBT = 86, PAD = 30; // PAD : marge blanche ajoutée autour de la page
  const STUCK = window.__STUCK || 60000; // lecture sans aucun progrès : abandonnée
  const LIB = new URL('lecture/', location.href).href;
  const LETTERS = /\p{L}/gu;
  const letters = (s) => (s.match(LETTERS) || []).length;
  const fail = (code) => new Error(code);

  // ---------- Image ----------
  async function load(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      await new Promise((ok, ko) => { img.onload = ok; img.onerror = () => ko(fail('image')); img.src = url; });
      const k = Math.min(1, MAX_IN / Math.max(img.naturalWidth, img.naturalHeight));
      const c = canvas(Math.round(img.naturalWidth * k), Math.round(img.naturalHeight * k));
      const x = c.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); // image transparente : fond blanc
      x.drawImage(img, 0, 0, c.width, c.height); // Safari et Chrome appliquent l'orientation notée par l'appareil
      if (c.width < 40 || c.height < 40) throw fail('image');
      return c;
    } finally { URL.revokeObjectURL(url); }
  }
  function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  const free = (c) => { if (c) c.width = c.height = 0; }; // l'iPad limite la mémoire des images : la rendre tout de suite
  function turn(src, dir) { // quart de tour, 1 = vers la droite
    const c = canvas(src.height, src.width), x = c.getContext('2d');
    x.translate(c.width / 2, c.height / 2); x.rotate(dir * Math.PI / 2); x.drawImage(src, -src.width / 2, -src.height / 2);
    return c;
  }
  const turnCorners = (q, dir) => { // coins (0 à 1), ordre : haut gauche, haut droit, bas droit, bas gauche
    const r = q.map(([x, y]) => (dir > 0 ? [1 - y, x] : [y, 1 - x]));
    return dir > 0 ? [r[3], r[0], r[1], r[2]] : [r[1], r[2], r[3], r[0]];
  };
  function convex(q) {
    let area = 0;
    for (let i = 0; i < 4; i++) {
      const [a, b, c] = [q[i], q[(i + 1) % 4], q[(i + 2) % 4]];
      if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) <= 0) return false;
      area += a[0] * b[1] - b[0] * a[1];
    }
    return area / 2 > 0.01;
  }
  // Passage du carré (0 à 1) au quadrilatère (Heckbert)
  function homography([p0, p1, p2, p3]) {
    const sx = p0[0] - p1[0] + p2[0] - p3[0], sy = p0[1] - p1[1] + p2[1] - p3[1];
    const d1x = p1[0] - p2[0], d2x = p3[0] - p2[0], d1y = p1[1] - p2[1], d2y = p3[1] - p2[1];
    const det = d1x * d2y - d2x * d1y;
    const g = (sx * d2y - d2x * sy) / det, h = (d1x * sy - sx * d1y) / det;
    return [p1[0] - p0[0] + g * p1[0], p3[0] - p0[0] + h * p3[0], p0[0], p1[1] - p0[1] + g * p1[1], p3[1] - p0[1] + h * p3[1], p0[1], g, h];
  }
  // Page mise à plat, en gris : { w, h, d }
  function flatten(src, corners) {
    const sw = src.width, sh = src.height, q = corners.map(([x, y]) => [x * (sw - 1), y * (sh - 1)]);
    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    let w = Math.max(dist(q[0], q[1]), dist(q[3], q[2])), h = Math.max(dist(q[0], q[3]), dist(q[1], q[2]));
    const big = Math.max(w, h), k = big > MAX_OUT ? MAX_OUT / big : big < MIN_OUT ? Math.min(2.5, MIN_OUT / big) : 1;
    w = Math.max(20, Math.round(w * k)); h = Math.max(20, Math.round(h * k));
    const px = src.getContext('2d').getImageData(0, 0, sw, sh).data;
    const grey = new Uint8ClampedArray(sw * sh);
    for (let i = 0, j = 0; i < grey.length; i++, j += 4) grey[i] = Math.min(px[j], px[j + 1], px[j + 2]); // la composante la plus sombre : une encre rose ou jaune ressort mieux
    const [a, b, c, d, e, f, g, hh] = homography(q), out = new Uint8ClampedArray(w * h);
    for (let y = 0, o = 0; y < h; y++) {
      const v = y / (h - 1);
      for (let x = 0; x < w; x++, o++) {
        const u = x / (w - 1), z = g * u + hh * v + 1;
        out[o] = pick(grey, sw, sh, (a * u + b * v + c) / z, (d * u + e * v + f) / z, 255);
      }
    }
    return { w, h, d: out };
  }
  function pick(d, w, h, x, y, out) {
    if (x < 0 || y < 0 || x > w - 1 || y > h - 1) return out;
    const x0 = x | 0, y0 = y | 0, x1 = x0 + 1 < w ? x0 + 1 : x0, y1 = y0 + 1 < h ? y0 + 1 : y0, fx = x - x0, fy = y - y0;
    const p = d[y0 * w + x0], q = d[y0 * w + x1], r = d[y1 * w + x0], s = d[y1 * w + x1];
    return (p + (q - p) * fx) * (1 - fy) + (r + (s - r) * fx) * fy;
  }
  // Ombres : chaque point est divisé par la clarté du papier autour de lui. Texte clair sur fond sombre : inversé.
  function clean(im) {
    const { w, h, d } = im, B = Math.max(12, Math.round(Math.max(w, h) / 70)), gw = Math.ceil(w / B), gh = Math.ceil(h / B);
    const cell = (fn) => { const g = new Float32Array(gw * gh); for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) g[gy * gw + gx] = fn(gx * B, gy * B, Math.min(w, gx * B + B), Math.min(h, gy * B + B)); return g; };
    const mean = cell((x0, y0, x1, y1) => { let s = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) s += d[y * w + x]; return s / ((x1 - x0) * (y1 - y0)); });
    let skew = 0;
    for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) { const t = (d[y * w + x] - mean[((y / B) | 0) * gw + ((x / B) | 0)]) / 64; skew += t * t * t; }
    if (skew > 0) for (let i = 0; i < d.length; i++) d[i] = 255 - d[i];
    const hist = new Uint16Array(256);
    let bg = cell((x0, y0, x1, y1) => {
      hist.fill(0); let n = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { hist[d[y * w + x]]++; n++; }
      let v = 255; for (let s = 0; v > 0; v--) { s += hist[v]; if (s >= n * .15) break; }
      return v;
    });
    const around = (g, fn) => { const r = new Float32Array(g.length); for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { const n = []; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const X = x + i, Y = y + j; if (X >= 0 && Y >= 0 && X < gw && Y < gh) n.push(g[Y * gw + X]); } r[y * gw + x] = fn(n); } return r; };
    bg = around(around(bg, (n) => Math.max(...n)), (n) => n.reduce((a, b) => a + b, 0) / n.length);
    // encre la plus sombre autour de chaque point : une strophe pâle est renforcée, le papier vide non
    let ink = cell((x0, y0, x1, y1) => {
      hist.fill(0); let n = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { hist[d[y * w + x]]++; n++; }
      let v = 0; for (let s = 0; v < 255; v++) { s += hist[v]; if (s >= n * .03) break; }
      return v;
    }).map((v, i) => v / Math.max(30, bg[i]));
    ink = around(ink, (n) => Math.min(...n)).map((v) => (v > .88 ? .3 : Math.min(.74, Math.max(.3, v))));
    ink = around(ink, (n) => n.reduce((a, b) => a + b, 0) / n.length);
    const W = w + 2 * PAD, H = h + 2 * PAD, out = new Uint8ClampedArray(W * H).fill(255);
    for (let y = 0, o = 0; y < h; y++) {
      const gy = Math.min(gh - 1, Math.max(0, (y + .5) / B - .5));
      for (let x = 0; x < w; x++, o++) {
        const gx = Math.min(gw - 1, Math.max(0, (x + .5) / B - .5)), lo = pick(ink, gw, gh, gx, gy, .3);
        const v = d[o] / Math.max(30, pick(bg, gw, gh, gx, gy, 255));
        out[(y + PAD) * W + x + PAD] = (v - lo) / (.92 - lo) * 255; // papier → blanc, encre → foncé
      }
    }
    return { w: W, h: H, d: out };
  }
  // Inclinaison : l'angle qui sépare le mieux les lignes (12° au plus)
  function skewAngle(im) {
    const k = Math.max(1, Math.round(Math.max(im.w, im.h) / 900)), pts = [];
    for (let y = 0; y + k <= im.h; y += k) for (let x = 0; x + k <= im.w; x += k) {
      let s = 0; for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) s += im.d[(y + j) * im.w + x + i];
      if (s / (k * k) < 170) pts.push(x / k, y / k);
    }
    const H = im.h / k, W = im.w / k, off = Math.ceil(W * .25), bins = new Float32Array(Math.ceil(H + 2 * off + 4));
    const score = (deg) => {
      const t = deg * Math.PI / 180, s = Math.sin(t), c = Math.cos(t); bins.fill(0);
      for (let i = 0; i < pts.length; i += 2) { const b = Math.round(pts[i + 1] * c - pts[i] * s) + off; if (b >= 0 && b < bins.length) bins[b]++; }
      let r = 0; for (let i = 1; i < bins.length; i++) r += (bins[i] - bins[i - 1]) ** 2;
      return r;
    };
    const best = (list) => list.reduce((m, a) => { const s = score(a); return s > m[1] ? [a, s] : m; }, [0, score(0)])[0];
    const range = (a, b, st) => { const r = []; for (let x = a; x <= b + 1e-9; x += st) r.push(x); return r; };
    const a = best(range(-12, 12, .5));
    return best(range(a - .4, a + .4, .1));
  }
  function rotate(im, deg) {
    if (Math.abs(deg) < .15) return im;
    const t = deg * Math.PI / 180, s = Math.sin(t), c = Math.cos(t);
    const w = Math.round(im.w * c + im.h * Math.abs(s)), h = Math.round(im.h * c + im.w * Math.abs(s)), d = new Uint8ClampedArray(w * h);
    for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, o++) {
      const X = x - w / 2, Y = y - h / 2;
      d[o] = pick(im.d, im.w, im.h, X * c - Y * s + im.w / 2, X * s + Y * c + im.h / 2, 255);
    }
    return { w, h, d };
  }
  function toCanvas(im) {
    const c = canvas(im.w, im.h), x = c.getContext('2d'), id = x.createImageData(im.w, im.h);
    for (let i = 0, j = 0; i < im.d.length; i++, j += 4) { id.data[j] = id.data[j + 1] = id.data[j + 2] = im.d[i]; id.data[j + 3] = 255; }
    x.putImageData(id, 0, 0);
    return c;
  }

  // ---------- Lecture ----------
  let engine = null, engineBusy = null, reading = Promise.resolve(), progress = () => {};
  function simd() { // iPad anciens (avant iOS 16.4) : version sans calcul accéléré
    try { return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11])); } catch { return false; }
  }
  async function start() {
    if (typeof WebAssembly === 'undefined') throw fail('vieux');
    if (!window.Tesseract) {
      await new Promise((ok, ko) => { const s = document.createElement('script'); s.src = LIB + 'tesseract.min.js'; s.onload = ok; s.onerror = () => { s.remove(); ko(fail('outil')); }; document.head.append(s); });
    }
    // un chargement raté peut rester muet dans la bibliothèque : on arrête d'attendre s'il ne se passe plus rien
    let last = Date.now(), timer;
    const stuck = new Promise((_, ko) => { timer = setInterval(() => { if (Date.now() - last > 90000 || navigator.onLine === false && Date.now() - last > 15000) ko(fail('outil')); }, 1000); });
    try {
      const w = await Promise.race([stuck, Tesseract.createWorker('fra', 1, {
        workerPath: LIB + 'worker.min.js', workerBlobURL: false, langPath: LIB.replace(/\/$/, ''), cacheMethod: 'none',
        corePath: LIB + (simd() ? 'tesseract-core-simd-lstm.wasm.js' : 'tesseract-core-lstm.wasm.js'),
        logger: (m) => { last = Date.now(); progress(m); }, errorHandler: () => {},
      })]);
      await w.setParameters({ tessedit_pageseg_mode: '6', user_defined_dpi: '250' });
      return w;
    } catch (e) { throw e && e.message === 'vieux' ? e : fail('outil'); } finally { clearInterval(timer); }
  }
  async function ready() {
    if (engine) return engine;
    if (!engineBusy) engineBusy = start().then((w) => { engine = w; return w; }).finally(() => { engineBusy = null; });
    return engineBusy;
  }
  function stop() { // la lecture en cours finit d'abord : l'arrêter net fait planter la bibliothèque
    const w = engine, wait = Promise.race([reading, new Promise((r) => setTimeout(r, 20000))]); engine = null;
    const end = (x) => wait.then(() => x.terminate()).catch(() => {});
    if (w) end(w); else if (engineBusy) engineBusy.then((x) => { if (engine === x) engine = null; return end(x); }).catch(() => {});
  }

  let known = null; // liste de mots français, pour signaler un mot qui n'existe pas ; sans elle, la lecture marche quand même
  async function loadWords() {
    if (known) return;
    try { const r = await fetch(LIB + 'mots.txt'); if (r.ok) known = await r.text(); } catch { /* tant pis */ }
  }
  const unknown = (s) => !!known && s.toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae').split(/[^\p{L}]+/u).some((w, i, a) => (w.length > 1 ? !known.includes(`\n${w}\n`) && !(i < a.length - 1 && /^(qu|jusqu|lorsqu|puisqu|quoiqu|presqu|quelqu|aujourd)$/.test(w)) : false));

  // Écriture française : ce que la lecture confond souvent
  function tidy(s) {
    return s.replace(/ﬁ/g, 'fi').replace(/ﬂ/g, 'fl').replace(/[‘'´`]/g, '’').replace(/(\p{L})\s*\|\s*’/gu, '$1 l’').replace(/^\|\s*’/, 'l’').replace(/\|/g, 'l')
      .replace(/’{2,}/g, '’').replace(/’ (?=\p{L})/gu, '’').replace(/^([B-DF-HJ-NP-TV-XZ]) (?=\p{Ll})/u, '$1').replace(/\s*…/g, '…').replace(/\s+/g, ' ').trim();
  }
  function assemble(data, W, H) {
    const all = [], notes = {};
    let cut = false;
    for (const b of data.blocks || []) for (const p of b.paragraphs) for (const l of p.lines) {
      const ws = l.words.filter((w) => w.text.trim());
      // bord de la feuille lu comme un trait : un « | » ou un « l » seul au bout de la ligne, ou un signe seul collé au cadre
      const line = (w) => /^[|lI]$/.test(w.text) || (/^[^\p{L}\d»«]{1,2}$/u.test(w.text) && (w.bbox.x0 < PAD + W * .02 || w.bbox.x1 > W * .98 - PAD));
      while (ws.length > 1 && line(ws[0])) ws.shift();
      while (ws.length > 1 && line(ws[ws.length - 1])) ws.pop();
      if (!ws.length) continue;
      const raw = ws.map((w) => w.text).join(' '), n = letters(raw);
      const conf = ws.reduce((s, w) => s + w.confidence * w.text.length, 0) / ws.reduce((s, w) => s + w.text.length, 0);
      // taches, bords de page, numéros de page. Une ligne longue mal lue est gardée et signalée, jamais retirée en silence
      if (n < 2 || (n < 3 && conf < 70) || (n < 8 && conf < 40)) continue;
      // ligne tranchée par le cadre, en haut ou en bas : laissée de côté, et dit au parent
      if (conf < 72 && (l.bbox.y0 < PAD + H * .008 || l.bbox.y1 > H * .992 - PAD)) { cut = true; continue; }
      all.push({ ws, y: (l.bbox.y0 + l.bbox.y1) / 2, y1: l.bbox.y1, y0: l.bbox.y0 });
    }
    const mid = all.map((l) => l.y1 - l.y0).sort((a, b) => a - b)[all.length >> 1] || 0;
    // numéros de vers au début ou à la fin des lignes : retirés, et dit au parent
    for (const end of [false, true]) {
      const nums = all.map((l) => { const t = l.ws[end ? l.ws.length - 1 : 0].text; return l.ws.length > 1 && /^\d{1,3}[.)\]]?$/.test(t) ? parseInt(t, 10) : null; });
      const seq = nums.filter((n) => n != null);
      if (seq.every((n, i) => !i || n > seq[i - 1]) && (seq.length >= 3 || (seq.length === 2 && seq.every((n) => n % 5 === 0)))) { notes.nums = true; all.forEach((l, i) => { if (nums[i] != null) l.ws = end ? l.ws.slice(0, -1) : l.ws.slice(1); }); }
    }
    notes.cols = all.filter((l) => l.ws.some((w, i) => i && w.bbox.x0 - l.ws[i - 1].bbox.x1 > mid * 2.5)).length >= 2;
    notes.side = all.some((l) => { const a = l.ws[0], b = l.ws[l.ws.length - 1]; return a.bbox.x0 < PAD + W * .004 || b.bbox.x1 > W * .996 - PAD; });
    const gaps = all.slice(1).map((l, i) => l.y - all[i].y).filter((g) => g > 0).sort((a, b) => a - b);
    const usual = gaps.length ? gaps[Math.floor((gaps.length - 1) * .4)] : 0;
    const lines = [], doubts = [];
    let off = 0, sum = 0, len = 0;
    all.forEach((l, i) => {
      const gap = i ? l.y - all[i - 1].y : 0;
      if (i && (gap < 0 || gap > usual * 1.4)) { lines.push(''); off += 1; }
      const t = tidy(l.ws.map((w) => w.text).join(' '));
      let from = 0;
      for (const w of l.ws) {
        sum += w.confidence * w.text.length; len += w.text.length;
        const s = tidy(w.text).replace(/^[^\p{L}\d]+|[^\p{L}\d]+$/gu, '');
        if (!s) continue;
        const at = t.indexOf(s, from);
        if (at >= 0) from = at + s.length;
        const odd = /[|\d_~@#$%&*=+<>\\/{}[\]°©®]/.test(w.text) || /\p{Ll}\p{Lu}/u.test(s) || (/^\p{L}$/u.test(s) && !/^[aàyôolnmtsdcjMÀAYÔOLNMTSDCJ]$/.test(s));
        if (w.confidence < DOUBT || odd || unknown(s)) doubts.push({ text: s, at: off + Math.max(0, at), box: w.bbox });
      }
      lines.push(t); off += t.length + 1;
    });
    const low = lines.filter((l) => /^\p{Ll}/u.test(l)).length, full = lines.filter(Boolean).length;
    if (low && low <= full / 2) notes.low = low; // vers replié ? (poèmes tout en minuscules : pas signalé)
    const box = all.flatMap((l) => l.ws.map((w) => w.bbox)).reduce((m, b) => [Math.min(m[0], b.x0), Math.min(m[1], b.y0), Math.max(m[2], b.x1), Math.max(m[3], b.y1)], [1e9, 1e9, 0, 0]);
    return { box, notes, mid, spans: all.map((l) => [l.y0, l.y1, l.ws[0].bbox.x0, l.ws[l.ws.length - 1].bbox.x1]), cut, text: lines.join('\n'), doubts, conf: len ? sum / len : 0, good: all.reduce((s, l) => s + l.ws.reduce((a, w) => a + (w.confidence > 60 ? letters(w.text) : 0), 0), 0) };
  }
  // Encre sans aucun mot lu, dans la largeur du texte : vers oublié, ou dessin. Encadré pour que le parent regarde.
  function missed(im, res) {
    const h = Math.max(12, Math.round(res.mid * .8)), out = [];
    const x0 = Math.max(0, Math.round(res.box[0] - h)), x1 = Math.min(im.w, Math.round(res.box[2] + h)), n = Math.floor((x1 - x0) / h);
    for (let y = 0; y + h <= im.h; y += Math.round(h / 2)) {
      if (res.spans.some(([a, b]) => y < b + h * .15 && y + h > a - h * .15)) continue;
      let hit = 0, from = -1, to = 0;
      for (let k = 0; k < n; k++) {
        let s = 0, edge = 0;
        for (let j = 0; j < h; j++) {
          const o = (y + j) * im.w + x0 + k * h;
          // un trait imprimé a des bords nets ; le flou sombre autour de la feuille n'en a pas
          for (let i = 0; i < h; i++) { if (im.d[o + i] < 140) s++; if (i + 3 < h && Math.abs(im.d[o + i] - im.d[o + i + 3]) > 110) edge++; }
        }
        s /= h * h;
        if (s > .05 && s < .5 && edge > h * 1.2) { hit++; if (from < 0) from = k; to = k + 1; }
      }
      if (hit < 3) continue;
      const b = { x0: x0 + from * h, x1: x0 + to * h, y0: y, y1: y + h }, last = out[out.length - 1];
      if (last && b.y0 <= last.y1 + 2) { last.y1 = b.y1; last.x0 = Math.min(last.x0, b.x0); last.x1 = Math.max(last.x1, b.x1); } else out.push(b);
    }
    return out;
  }
  // Lit la partie choisie. Si c'est illisible, essaie les autres sens (photo couchée ou à l'envers).
  async function read(src, corners, onStep, alive) {
    let shown = '';
    const say = (t) => { if (t !== shown && alive()) onStep(shown = t); };
    say('Je redresse la photo…');
    await new Promise((r) => setTimeout(r, 30)); // laisser l'écran se dessiner
    const flat = clean(flatten(src, corners));
    progress = (m) => { if (/loading|initializ/.test(m.status)) say('Je prépare la lecture (la première fois : environ 8 Mo à télécharger)…'); };
    const [w] = await Promise.all([ready(), loadWords()]);
    if (!alive()) return null;
    let best = null, im = flat;
    for (const q of [0, 1, 3, 2]) {
      im = q ? toGrey(turns(toCanvas(flat), q)) : flat;
      im = rotate(im, skewAngle(im));
      const c = toCanvas(im);
      let beat = Date.now();
      progress = (m) => { beat = Date.now(); if (m.status === 'recognizing text') say(`${q ? 'Je lis dans un autre sens' : 'Je lis'}… ${Math.round(m.progress * 100)} %`); };
      const job = w.recognize(c, {}, { text: false, blocks: true });
      reading = job.catch(() => {});
      let timer;
      const frozen = new Promise((_, ko) => { timer = setInterval(() => { if (Date.now() - beat > STUCK) ko(fail('fige')); }, 500); });
      const r = await Promise.race([job, frozen]).finally(() => clearInterval(timer));
      if (!alive()) return null;
      const got = Object.assign(assemble(r.data, c.width, c.height), { canvas: c, im });
      if (!best || got.good * got.conf > best.good * best.conf) { if (best) free(best.canvas); best = got; } else free(c);
      if (best.conf > 72 && best.good >= 12) break;
    }
    if (best.good < 6 || best.conf < 45) { free(best.canvas); throw fail('illisible'); }
    best.missed = missed(best.im, best); best.im = null;
    // image montrée au parent : resserrée en largeur pour être lisible, mais toute la hauteur gardée (une strophe oubliée reste visible)
    const c = best.canvas, m = Math.round(c.width * .05), x0 = Math.max(0, best.box[0] - m), y0 = 0;
    const out = canvas(Math.min(c.width, best.box[2] + m) - x0, c.height);
    out.getContext('2d').drawImage(c, -x0, -y0);
    free(c); best.canvas = out;
    const shift = (b) => ({ x0: b.x0 - x0, y0: b.y0 - y0, x1: b.x1 - x0, y1: b.y1 - y0 });
    best.doubts = best.doubts.map((d) => ({ ...d, box: shift(d.box) })); best.missed = best.missed.map(shift);
    return best;
  }
  const turns = (c, n) => { for (let i = 0; i < n; i++) { const t = turn(c, 1); free(c); c = t; } return c; };
  function toGrey(c) { const p = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, d = new Uint8ClampedArray(c.width * c.height); for (let i = 0; i < d.length; i++) d[i] = p[i * 4]; const { width: w, height: h } = c; free(c); return { w, h, d }; }

  return { load, free, turn, turnCorners, convex, read, stop };
})();
