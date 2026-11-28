#!/usr/bin/env python3
"""Compare ce que la page a compris (résultats de run.cjs) à la vérité (gen.py).
Usage : python3 -I score.py <dossier des fichiers> <dossier résultats> [détail]"""
import json, os, re, sys, unicodedata
from difflib import SequenceMatcher

gen, res = sys.argv[1], sys.argv[2]
detail = len(sys.argv) > 3


def norm(w):
    w = unicodedata.normalize('NFD', w.lower().replace('œ', 'oe').replace('æ', 'ae'))
    return re.sub(r'[^a-z0-9]', '', ''.join(c for c in w if unicodedata.category(c) != 'Mn'))


def words(text):
    return [n for n in (norm(t) for t in re.split(r"[\s’'\-]+", text)) if n]


def canon(n):
    return re.sub(r'\s+', ' ', n.replace("'", '’')).strip().upper()


def seq(items):
    W, L = [], []
    for it in items:
        ws = words(it['text'])
        W += ws; L += [canon(it.get('who', ''))] * len(ws)
    return W, L


rows = []
tot = {}
for f in sorted(os.listdir(res)):
    play = f.split('.')[0]
    if not os.path.exists(os.path.join(gen, play + '.truth.json')): continue
    variant = '.'.join(f.split('.')[1:-1])
    truth = json.load(open(os.path.join(gen, play + '.truth.json')))
    got = json.load(open(os.path.join(res, f)))
    tW, tL = seq(truth['items'])
    gW, gL = seq(got['items'])
    sm = SequenceMatcher(None, tW, gW, autojunk=False) if len(tW) * len(gW) < 4e9 else SequenceMatcher(None, tW, gW)
    same = mis = 0
    extra_runs, mis_pairs = [], {}
    for a, b, n in sm.get_matching_blocks():
        for k in range(n):
            if tL[a + k] == gL[b + k]: same += 1
            else:
                mis += 1
                mis_pairs[(tL[a + k], gL[b + k])] = mis_pairs.get((tL[a + k], gL[b + k]), 0) + 1
    matched = same + mis
    extra = len(gW) - matched
    # mots en trop : on garde quelques exemples
    if detail:
        for op, i1, i2, j1, j2 in sm.get_opcodes():
            if op in ('insert', 'replace') and j2 - j1 >= 2:
                extra_runs.append(' '.join(gW[j1:j2][:14]))
    tS = {}
    for it in truth['items']: tS[canon(it['who'])] = tS.get(canon(it['who']), 0) + 1
    gS = {s['name']: s['count'] for s in got['speakers']}
    major = {n for n, c in tS.items() if c >= 2}
    false_sp = sorted(n for n in gS if n not in tS)
    missed = sorted(n for n in major if n not in gS)
    T = len(tW) or 1
    r = dict(file=f[:-5], variant=variant, poem=got['poem'], tsp=len(major), gsp=len(gS), false=len(false_sp), missed=len(missed),
             ok=100 * same / T, mis=100 * mis / T, miss=100 * (len(tW) - matched) / T, extra=100 * extra / T)
    rows.append(r)
    t = tot.setdefault(variant, [0, 0, 0, 0, 0, 0, 0])
    t[0] += len(tW); t[1] += same; t[2] += mis; t[3] += len(tW) - matched; t[4] += extra; t[5] += len(false_sp); t[6] += len(missed)
    if detail:
        print(f"\n### {r['file']}  ok {r['ok']:.1f}%  mal attribué {r['mis']:.1f}%  manquant {r['miss']:.1f}%  en trop {r['extra']:.1f}%  poème={got['poem']}")
        print('  faux personnages :', false_sp[:25])
        print('  personnages manqués :', missed[:25])
        print('  confusions :', sorted(mis_pairs.items(), key=lambda x: -x[1])[:8])
        print('  mots en trop (ex.) :', extra_runs[:8])

print(f"\n{'fichier':58} {'ok%':>6} {'malatt':>6} {'manq':>6} {'trop':>6} {'faux':>5} {'manqués':>7}")
for r in rows:
    print(f"{r['file']:58} {r['ok']:6.1f} {r['mis']:6.1f} {r['miss']:6.1f} {r['extra']:6.1f} {r['false']:5d} {r['missed']:4d}/{r['tsp']:<3d}{' POÈME' if r['poem'] else ''}")
print('\nPar mise en page (tous textes) :')
for v, t in sorted(tot.items()):
    print(f"  {v:12} ok {100*t[1]/t[0]:5.1f}%  mal attribué {100*t[2]/t[0]:5.1f}%  manquant {100*t[3]/t[0]:5.1f}%  en trop {100*t[4]/t[0]:5.1f}%  faux persos {t[5]:4d}  persos manqués {t[6]:4d}")
