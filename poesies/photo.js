// Lire une poésie sur une photo, dans la page : la photo n'est ni envoyée, ni enregistrée.
// 1. redresser (quatre coins, quarts de tour, ombres, inclinaison)  2. lire (tesseract, dossier lecture/)
// 3. rendre des vers, des strophes et la liste des mots douteux, à relire par un adulte.
const Photo = (() => {
  const MAX_IN = 3000, MIN_OUT = 1800, MAX_OUT = 2800, DOUBT = 86;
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
    for (let i = 0, j = 0; i < grey.length; i++, j += 4) grey[i] = px[j] * .3 + px[j + 1] * .59 + px[j + 2] * .11;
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
    const out = new Uint8ClampedArray(w * h);
    for (let y = 0, o = 0; y < h; y++) {
      const gy = Math.min(gh - 1, Math.max(0, (y + .5) / B - .5));
      for (let x = 0; x < w; x++, o++) {
        const v = d[o] / Math.max(30, pick(bg, gw, gh, Math.min(gw - 1, Math.max(0, (x + .5) / B - .5)), gy, 255));
        out[o] = (v - .3) / .62 * 255; // papier → blanc, encre → foncé
      }
    }
    return { w, h, d: out };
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
    const w = engine, wait = reading; engine = null;
    const end = (x) => wait.then(() => x.terminate()).catch(() => {});
    if (w) end(w); else if (engineBusy) engineBusy.then((x) => { if (engine === x) engine = null; return end(x); }).catch(() => {});
  }

  // Écriture française : ce que la lecture confond souvent
  function tidy(s) {
    return s.replace(/ﬁ/g, 'fi').replace(/ﬂ/g, 'fl').replace(/[‘'´`]/g, '’').replace(/(\p{L})\s*\|\s*’/gu, '$1 l’').replace(/^\|\s*’/, 'l’').replace(/\|/g, 'l')
      .replace(/’ (?=\p{L})/gu, '’').replace(/\s*…/g, '…').replace(/\s+/g, ' ').trim();
  }
  function assemble(data, H) {
    const all = [];
    let cut = false;
    for (const b of data.blocks || []) for (const p of b.paragraphs) for (const l of p.lines) {
      const ws = l.words.filter((w) => w.text.trim());
      if (!ws.length) continue;
      const raw = ws.map((w) => w.text).join(' '), n = letters(raw);
      const conf = ws.reduce((s, w) => s + w.confidence * w.text.length, 0) / ws.reduce((s, w) => s + w.text.length, 0);
      // taches, bords de page, numéros de page. Une ligne longue mal lue est gardée et signalée, jamais retirée en silence
      if (n < 2 || (n < 3 && conf < 70) || (n < 8 && conf < 40)) continue;
      // ligne tranchée par le cadre, en haut ou en bas : laissée de côté, et dit au parent
      if (conf < 72 && (l.bbox.y0 < H * .012 || l.bbox.y1 > H * .988)) { cut = true; continue; }
      all.push({ ws, y: (l.bbox.y0 + l.bbox.y1) / 2, y1: l.bbox.y1, y0: l.bbox.y0 });
    }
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
        if (w.confidence < DOUBT || odd) doubts.push({ text: s, at: off + Math.max(0, at), box: w.bbox });
      }
      lines.push(t); off += t.length + 1;
    });
    const box = all.flatMap((l) => l.ws.map((w) => w.bbox)).reduce((m, b) => [Math.min(m[0], b.x0), Math.min(m[1], b.y0), Math.max(m[2], b.x1), Math.max(m[3], b.y1)], [1e9, 1e9, 0, 0]);
    return { box, cut, text: lines.join('\n'), doubts, conf: len ? sum / len : 0, good: all.reduce((s, l) => s + l.ws.reduce((a, w) => a + (w.confidence > 60 ? letters(w.text) : 0), 0), 0) };
  }
  // Lit la partie choisie. Si c'est illisible, essaie les autres sens (photo couchée ou à l'envers).
  async function read(src, corners, onStep, alive) {
    let shown = '';
    const say = (t) => { if (t !== shown && alive()) onStep(shown = t); };
    say('Je redresse la photo…');
    await new Promise((r) => setTimeout(r, 30)); // laisser l'écran se dessiner
    const flat = clean(flatten(src, corners));
    progress = (m) => { if (/loading|initializ/.test(m.status)) say('Je prépare la lecture (la première fois : environ 5 Mo à télécharger)…'); };
    const w = await ready();
    if (!alive()) return null;
    let best = null, im = flat;
    for (const q of [0, 1, 3, 2]) {
      im = q ? toGrey(turns(toCanvas(flat), q)) : flat;
      const c = toCanvas(rotate(im, skewAngle(im)));
      progress = (m) => { if (m.status === 'recognizing text') say(`${q ? 'Je lis dans un autre sens' : 'Je lis'}… ${Math.round(m.progress * 100)} %`); };
      const job = w.recognize(c, {}, { text: false, blocks: true });
      reading = job.catch(() => {});
      const r = await job;
      if (!alive()) return null;
      const got = Object.assign(assemble(r.data, c.height), { canvas: c });
      if (!best || got.good * got.conf > best.good * best.conf) best = got;
      if (best.conf > 72 && best.good >= 12) break;
    }
    if (best.good < 6 || best.conf < 45) throw fail('illisible');
    // image montrée au parent : resserrée autour des lignes lues, avec une marge (une ligne oubliée juste à côté reste visible)
    const c = best.canvas, m = Math.round(c.width * .05), [x0, y0] = [Math.max(0, best.box[0] - m), Math.max(0, best.box[1] - m * 2)];
    const out = canvas(Math.min(c.width, best.box[2] + m) - x0, Math.min(c.height, best.box[3] + m * 2) - y0);
    out.getContext('2d').drawImage(c, -x0, -y0);
    best.canvas = out;
    best.doubts = best.doubts.map((d) => ({ ...d, box: { x0: d.box.x0 - x0, y0: d.box.y0 - y0, x1: d.box.x1 - x0, y1: d.box.y1 - y0 } }));
    return best;
  }
  const turns = (c, n) => { for (let i = 0; i < n; i++) c = turn(c, 1); return c; };
  function toGrey(c) { const p = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, d = new Uint8ClampedArray(c.width * c.height); for (let i = 0; i < d.length; i++) d[i] = p[i * 4]; return { w: c.width, h: c.height, d }; }

  return { load, turn, turnCorners, convex, read, stop };
})();
