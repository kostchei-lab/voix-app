#!/usr/bin/env python3
"""Fabrique ce que la dictée de l'iPhone pourrait renvoyer pour de vraies répliques (bruit réaliste).
Usage : python3 -I noise.py <dossier des vérités> <sortie.json>"""
import json, os, random, re, sys

gen, out = sys.argv[1], sys.argv[2]
R = random.Random(7)
HOMO = {
    'et': ['est', 'ai'], 'est': ['et', 'ait'], 'a': ['à'], 'à': ['a'], 'ce': ['se'], 'se': ['ce'], 'ces': ['ses', "c'est"],
    'ses': ['ces', "c'est"], 'on': ['ont'], 'ont': ['on'], 'son': ['sont'], 'sont': ['son'], 'ou': ['où'], 'où': ['ou'],
    'la': ['là'], 'là': ['la'], 'mais': ['mes', 'met'], 'mes': ['mais'], 'peu': ['peut'], 'peut': ['peu'], 'si': ['s\'y', 'ci'],
    'cœur': ['coeur'], 'vers': ['vert', 'verre'], 'sang': ['cent', 'sans'], 'sans': ['sang', "s'en"], 'cent': ['sans'],
    'quand': ['quant', 'camp'], 'leur': ['leurs'], 'leurs': ['leur'], 'tout': ['tous'], 'tous': ['tout'], 'ni': ['n\'y'],
    'foi': ['fois', 'foie'], 'fois': ['foi'], 'voix': ['voie', 'vois'], 'maître': ['mettre', 'mètre'], 'mer': ['mère', 'maire'],
    'faites': ['fête'], 'tant': ['temps', 'tend'], 'temps': ['tant'], 'dont': ['donc'], 'vous': ['vou'], 'eux': ['œufs'],
}
ARCH = {'encor': 'encore', 'jusques': 'jusque', 'avecque': 'avec', 'treuve': 'trouve', 'je fais': 'je fait', 'fut': 'fût',
        'oeil': 'œil', 'coeur': 'cœur', 'soeur': 'sœur', 'Monsieur': 'monsieur', 'Madame': 'madame'}
NUM = {'deux': '2', 'trois': '3', 'quatre': '4', 'cinq': '5', 'six': '6', 'dix': '10', 'vingt': '20', 'trente': '30', 'cent': '100', 'mille': '1000'}
END = [('é', 'er'), ('er', 'é'), ('ez', 'é'), ('ais', 'ait'), ('ait', 'ais'), ('ai', 'ais'), ('ent', 'e'), ('s', ''), ('e', 'es'), ('x', 's')]


def words_of(text):
    return re.findall(r"[\w’'\-]+", text)


def mangle_name(w):
    # nom propre : coupé en deux, une lettre changée (« Célimène » → « c'est limène »)
    k = max(1, len(w) // 2)
    a, b = w[:k].lower(), w[k:].lower()
    if R.random() < 0.5: return f"{a} {b}"
    return a + b[:-1] + R.choice('eaiou') if len(b) > 1 else a + b


def perturb(text, prof):
    ws = words_of(text.replace('’', "'"))
    out = []
    for i, w in enumerate(ws):
        lw = w.lower()
        if prof.get('arch') and lw in ARCH: w = ARCH[lw]; lw = w
        if prof.get('names') and i > 0 and w[:1].isupper() and len(w) >= 4 and R.random() < 0.8: out.append(mangle_name(w)); continue
        if prof.get('homo') and lw in HOMO and R.random() < prof['homo']: out.append(R.choice(HOMO[lw])); continue
        if prof.get('end') and len(lw) >= 5 and R.random() < prof['end']:
            for a, b in R.sample(END, len(END)):
                if lw.endswith(a): w = lw[: -len(a)] + b; break
        if prof.get('num') and lw in NUM: out.append(NUM[lw]); continue
        if prof.get('drop') and len(lw) <= 3 and R.random() < prof['drop']: continue
        out.append(w.lower() if R.random() < 0.5 else w)
        if prof.get('filler') and R.random() < prof['filler']: out.append(R.choice(['euh', 'heu', 'hum']))
    if prof.get('stop_early'): out = out[: max(0, len(out) - prof['stop_early'])]
    s = ' '.join(out)
    return re.sub(r"\s+", ' ', s).strip()


PROFILES = {
    'propre': {},
    'homophones': {'homo': 0.7},
    'terminaisons': {'end': 0.25},
    'mots_avalés': {'drop': 0.12},
    'euh': {'filler': 0.08},
    'noms_propres': {'names': True},
    'ancien→moderne': {'arch': True},
    'chiffres': {'num': True},
    'tout_ensemble': {'homo': 0.5, 'end': 0.15, 'drop': 0.06, 'filler': 0.04, 'names': True, 'arch': True, 'num': True},
    'TÉMOIN_arrêt_2_mots_avant': {'stop_early': 2},
}

lines = []
for f in sorted(os.listdir(gen)):
    if not f.endswith('.truth.json') or f.startswith('synth'): continue
    items = json.load(open(os.path.join(gen, f)))['items']
    for it in items:
        n = len(words_of(it['text']))
        if 4 <= n <= 60: lines.append(it['text'])
R.shuffle(lines)
lines = lines[:1500]
cases = []
for name, prof in PROFILES.items():
    for t in lines:
        cases.append({'profile': name, 'line': t, 'heard': perturb(t, prof)})
json.dump(cases, open(out, 'w'), ensure_ascii=False)
print(len(cases), 'cas,', len(lines), 'répliques')
print('exemple :', cases[len(lines) * 8 + 3])
