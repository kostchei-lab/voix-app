#!/usr/bin/env python3
"""Fabrique, à partir de pièces TEI (DraCor), des fichiers comme ceux qu'on trouve en vrai
(texte copié, Word, PDF) dans plusieurs mises en page, avec la vérité : qui dit quoi.
Usage : python3 -I gen.py <dossier tei> <dossier sortie> <pièce> [<pièce>...]"""
import json, os, re, sys, subprocess
import xml.etree.ElementTree as ET
from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Pt

T = '{http://www.tei-c.org/ns/1.0}'
tag = lambda e: e.tag.replace(T, '') if isinstance(e.tag, str) else ''
ws = lambda s: re.sub(r'\s+', ' ', s or '').strip()


def chunks(el):
    """Morceaux d'une ligne : [('say'|'stage', texte)], notes retirées."""
    out = []
    def add(kind, s):
        if not s: return
        if out and out[-1][0] == kind: out[-1] = (kind, out[-1][1] + s)
        else: out.append((kind, s))
    def rec(e, kind):
        t = tag(e)
        if t == 'note': return
        k = 'stage' if t == 'stage' else kind
        add(k, e.text)
        for c in e:
            rec(c, k)
            add(kind if t != 'stage' else 'stage', c.tail)
    rec(el, 'say')
    return [(k, ws(s)) for k, s in out if ws(s)]


def speaker_parts(s):
    s = ws(s).rstrip('.').strip()
    m = re.match(r'^([^,]+?)\s*,\s*(.+)$', s)
    return (m.group(1), m.group(2).rstrip('.')) if m else (s, '')


def canon(n):
    return re.sub(r'\s+', ' ', n.replace("'", '’')).strip().upper()


def load(path):
    root = ET.parse(path).getroot()
    title = ''
    for t in root.iter(T + 'title'):
        if t.get('type') in (None, 'main'):
            title = ws(''.join(t.itertext())); break
    cast = []
    for ci in root.iter(T + 'castItem'):
        r = ci.find(T + 'role')
        if r is None: continue
        name = ws(''.join(r.itertext()))
        full = ws(''.join(ci.itertext()))
        desc = (full[len(name):] if full.startswith(name) else full).lstrip(',').strip().rstrip('.')
        cast.append((name, desc))
    blocks = []
    body = root.find(f'.//{T}body')
    def walk(e):
        for c in e:
            t = tag(c)
            if t == 'head': blocks.append(('head', ws(''.join(c.itertext()))))
            elif t == 'div': walk(c)
            elif t == 'stage': blocks.append(('stage', ws(''.join(c.itertext()))))
            elif t == 'sp':
                spk = c.find(T + 'speaker')
                name, did = speaker_parts(''.join(spk.itertext()) if spk is not None else '')
                segs = []
                def seg(x):
                    for d in x:
                        dt = tag(d)
                        if dt in ('l', 'p', 'ab'):
                            ch = chunks(d)
                            if ch: segs.append((dt, ch))
                        elif dt == 'lg': seg(d)
                        elif dt == 'stage':
                            s = ws(''.join(d.itertext()))
                            if s: segs.append(('stage', [('stage', s)]))
                seg(c)
                if name: blocks.append(('sp', name, did, segs))
    walk(body)
    return title, cast, blocks


def truth(blocks):
    items = []
    for b in blocks:
        if b[0] != 'sp': continue
        say = ws(' '.join(s for _, ch in b[3] for k, s in ch if k == 'say'))
        if say: items.append({'who': canon(b[1]), 'text': say})
    return items


def strip_paren(s):
    s = s.strip()
    return s[1:-1].strip() if s.startswith('(') and s.endswith(')') else s


# ---------- Mises en page « texte » ----------
def txt_colon(title, cast, blocks):
    L = [title, '', 'PERSONNAGES']
    L += [f'{n}, {d}' if d else n for n, d in cast]
    for b in blocks:
        if b[0] == 'head': L += ['', b[1], '']
        elif b[0] == 'stage': L.append(f'({strip_paren(b[1])})')
        else:
            _, name, did, segs = b
            first = True
            for kind, ch in segs:
                line = ' '.join(s if k == 'say' else f'({strip_paren(s)})' for k, s in ch)
                if first: line = f'{name}{", " + did if did else ""} : {line}'; first = False
                L.append(line)
            if first: L.append(f'{name} :')
    return '\n'.join(L)


def txt_alone(title, cast, blocks):
    """Copie d'une édition classique : nom seul, didascalies sans parenthèses (l'italique est perdu)."""
    L = [title.upper(), '', 'PERSONNAGES', '']
    L += [f'{n}, {d}.' if d else f'{n}.' for n, d in cast]
    for b in blocks:
        if b[0] == 'head': L += ['', b[1], '']
        elif b[0] == 'stage': L += [strip_paren(b[1])]
        else:
            _, name, did, segs = b
            L.append(f'{name}{", " + did if did else ""}.')
            for kind, ch in segs:
                L.append(' '.join(s if k == 'say' else strip_paren(s) for k, s in ch))
    return '\n'.join(L)


def txt_paren(title, cast, blocks):
    """Texte contemporain : « NOM (didascalie) : texte », distribution « NOM : description »."""
    L = [title, '', 'Personnages :']
    L += [f'{n} : {d}' if d else n for n, d in cast]
    L.append('')
    for b in blocks:
        if b[0] == 'head': L += ['', b[1].title(), '']
        elif b[0] == 'stage': L += ['', f'({strip_paren(b[1])})', '']
        else:
            _, name, did, segs = b
            parts = [' '.join(s if k == 'say' else f'({strip_paren(s)})' for k, s in ch) for _, ch in segs]
            L.append(f'{name}{" (" + did + ")" if did else ""} : ' + ' '.join(parts))
    return '\n'.join(L)


# ---------- Word ----------
def page_field(par):
    run = par.add_run()
    f = OxmlElement('w:fldSimple'); f.set(qn('w:instr'), 'PAGE')
    r = OxmlElement('w:r'); t = OxmlElement('w:t'); t.text = '1'; r.append(t); f.append(r)
    par._p.append(f)


def new_doc(header, footer_prefix=''):
    d = Document()
    st = d.styles['Normal']; st.font.name = 'Liberation Serif'; st.font.size = Pt(11.5)
    sec = d.sections[0]
    if header:
        hp = sec.header.paragraphs[0]; hp.text = header; hp.alignment = WD_ALIGN_PARAGRAPH.CENTER
    fp = sec.footer.paragraphs[0]; fp.alignment = WD_ALIGN_PARAGRAPH.CENTER
    if footer_prefix: fp.add_run(footer_prefix)
    page_field(fp)
    return d


def add_runs(p, ch, italic_stage=True, paren=False):
    for k, s in ch:
        if k == 'say': p.add_run(s + ' ')
        else:
            r = p.add_run((f'({strip_paren(s)})' if paren else strip_paren(s)) + ' ')
            r.italic = italic_stage


def docx_dash(title, cast, blocks, path, header=None, footer=''):
    d = new_doc(header, footer)
    p = d.add_paragraph(); r = p.add_run(title.upper()); r.bold = True; p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    d.add_paragraph('PERSONNAGES').alignment = WD_ALIGN_PARAGRAPH.CENTER
    for n, desc in cast:
        p = d.add_paragraph(); p.add_run(n); p.add_run(f', {desc}.' if desc else '.')
    for b in blocks:
        if b[0] == 'head':
            p = d.add_paragraph(); p.add_run(b[1]).bold = True; p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        elif b[0] == 'stage':
            p = d.add_paragraph(); p.add_run(strip_paren(b[1])).italic = True
        else:
            _, name, did, segs = b
            p = d.add_paragraph(); p.add_run(name).bold = True
            if did: p.add_run(', '); p.add_run(did).italic = True
            p.add_run('. — ')
            first = True
            for kind, ch in segs:
                if not first: p = d.add_paragraph()
                add_runs(p, ch); first = False
    d.save(path)


def docx_alone(title, cast, blocks, path, header=None, footer=''):
    d = new_doc(header, footer)
    p = d.add_paragraph(); p.add_run(title).bold = True; p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    d.add_paragraph('PERSONNAGES')
    for n, desc in cast: d.add_paragraph(f'{n}, {desc}.' if desc else f'{n}.')
    for b in blocks:
        if b[0] == 'head':
            p = d.add_paragraph(b[1]); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        elif b[0] == 'stage':
            p = d.add_paragraph(); p.add_run(strip_paren(b[1])).italic = True; p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        else:
            _, name, did, segs = b
            p = d.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
            p.add_run(name.upper())
            if did: p.add_run(', '); p.add_run(did).italic = True
            # les vers : retours à la ligne dans un même paragraphe (Maj + Entrée)
            p = d.add_paragraph()
            for i, (kind, ch) in enumerate(segs):
                if i: p.add_run().add_break()
                add_runs(p, ch)
    d.save(path)


def docx_tab(title, cast, blocks, path):
    d = new_doc(None)
    d.add_paragraph(title)
    for b in blocks:
        if b[0] == 'head': d.add_paragraph(b[1].upper())
        elif b[0] == 'stage':
            p = d.add_paragraph(); p.add_run('\t'); p.add_run(f'({strip_paren(b[1])})').italic = True
        else:
            _, name, did, segs = b
            p = d.add_paragraph(); p.add_run(name)
            p.add_run('\t')
            if did: p.add_run(f'({did}) ').italic = True
            for kind, ch in segs: add_runs(p, ch, paren=True)
    d.save(path)


def main():
    tei, out, plays = sys.argv[1], sys.argv[2], sys.argv[3:]
    os.makedirs(out, exist_ok=True)
    pdf_src = []
    for play in plays:
        title, cast, blocks = load(os.path.join(tei, play + '.xml'))
        tr = truth(blocks)
        json.dump({'title': title, 'items': tr}, open(f'{out}/{play}.truth.json', 'w'), ensure_ascii=False)
        open(f'{out}/{play}.colon.txt', 'w').write(txt_colon(title, cast, blocks))
        open(f'{out}/{play}.alone.txt', 'w').write(txt_alone(title, cast, blocks))
        open(f'{out}/{play}.paren.txt', 'w').write(txt_paren(title, cast, blocks))
        docx_dash(title, cast, blocks, f'{out}/{play}.dash.docx')
        docx_alone(title, cast, blocks, f'{out}/{play}.alone.docx')
        docx_tab(title, cast, blocks, f'{out}/{play}.tab.docx')
        # pour les PDF : en-tête et pied de page comme dans une vraie édition
        os.makedirs(f'{out}/_pdfsrc', exist_ok=True)
        docx_alone(title, cast, blocks, f'{out}/_pdfsrc/{play}.alonepdf.docx', header=title.upper())
        docx_dash(title, cast, blocks, f'{out}/_pdfsrc/{play}.dashpdf.docx', header=f'{title} — comédie', footer='page ')
        pdf_src += [f'{out}/_pdfsrc/{play}.alonepdf.docx', f'{out}/_pdfsrc/{play}.dashpdf.docx']
        print(play, len(tr), 'répliques', len({i['who'] for i in tr}), 'personnages', flush=True)
    subprocess.run(['soffice', '--headless', '--convert-to', 'pdf', '--outdir', out] + pdf_src, check=True,
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=900)


main()
