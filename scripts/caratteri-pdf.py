# Caratteri fissi per i PDF dell'albero (public/albero/caratteri/): il PDF è vettoriale e jsPDF non sa usare i caratteri
# variabili del sito, quindi da quelli (node_modules/@fontsource-variable) si ricavano i pesi e le larghezze usati nei
# disegni, con le cifre tutte larghe uguali come sulla pagina. Da rifare solo se cambiano caratteri o pesi:
#   python scripts/caratteri-pdf.py      (richiede fonttools e brotli)
# Scrive anche scripts/larghezze-caratteri.json: le larghezze delle lettere (con le coppie avvicinate) per misurare le
# scritte senza browser, nel disegno preparato mentre si pubblica il sito (scripts/disegno-paese.mjs).
import json
import pathlib
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

radice = pathlib.Path(__file__).resolve().parent.parent
origine = radice / "node_modules/@fontsource-variable"
dove = radice / "public/albero/caratteri"

# nome del file: (famiglia, corsivo, peso, larghezza); gli stessi nomi stanno in src/components/albero/pdf.ts
FILE = {
    "archivo-900-72": ("archivo", False, 900, 72),
    "archivo-800-74": ("archivo", False, 800, 74),
    "instrument-400": ("instrument-sans", False, 400, 100),
    "instrument-650": ("instrument-sans", False, 650, 100),
    "instrument-700": ("instrument-sans", False, 700, 100),
    "instrument-400i": ("instrument-sans", True, 400, 100),
    "instrument-500i": ("instrument-sans", True, 500, 100),
}


def cifre_tabellari(f):
    """Come font-variant-numeric: tabular-nums: le cifre puntano direttamente alle loro forme tabellari."""
    if "GSUB" not in f:
        return
    t = f["GSUB"].table
    scambi = {}
    for fr in t.FeatureList.FeatureRecord:
        if fr.FeatureTag != "tnum":
            continue
        for i in fr.Feature.LookupListIndex:
            for st in t.LookupList.Lookup[i].SubTable:
                st = getattr(st, "ExtSubTable", st)
                scambi.update(getattr(st, "mapping", {}))
    for tabella in f["cmap"].tables:
        for codice in range(0x30, 0x3A):
            g = tabella.cmap.get(codice)
            if g in scambi:
                tabella.cmap[codice] = scambi[g]


# le scritte delle persone nel disegno: (file, grandezza in px)
SCRITTE = {"nm": ("archivo-900-72", 17), "an": ("instrument-400", 13), "co": ("instrument-400i", 11.5)}
LETTERE = [chr(c) for c in [*range(32, 127), *range(160, 256), 0x2013, 0x2014, 0x2019, 0x2018, 0x201C, 0x201D, 0x2026, 0x21BA]]


def larghezze(f):
    """La larghezza di ogni lettera e di quanto si avvicinano (o allontanano) certe coppie: la «kern» del carattere."""
    cmap, hmtx = f.getBestCmap(), f["hmtx"]
    glifi = {c: cmap[ord(c)] for c in LETTERE if ord(c) in cmap}
    tabelle = []
    if "GPOS" in f:
        t = f["GPOS"].table
        indici = sorted({i for fr in t.FeatureList.FeatureRecord if fr.FeatureTag == "kern" for i in fr.Feature.LookupListIndex})
        for i in indici:
            sotto = [getattr(st, "ExtSubTable", st) for st in t.LookupList.Lookup[i].SubTable]
            tabelle.append([st for st in sotto if getattr(st, "PairSet", None) is not None or getattr(st, "Class1Record", None) is not None])

    def kern(a, b):
        tot = 0
        for sotto in tabelle:
            for st in sotto:
                if a not in st.Coverage.glyphs:
                    continue
                if st.Format == 1:
                    rec = next((r for r in st.PairSet[st.Coverage.glyphs.index(a)].PairValueRecord if r.SecondGlyph == b), None)
                    if rec is None:
                        continue
                    valore = rec.Value1
                else:
                    c1, c2 = st.ClassDef1.classDefs.get(a, 0), st.ClassDef2.classDefs.get(b, 0)
                    valore = st.Class1Record[c1].Class2Record[c2].Value1
                tot += getattr(valore, "XAdvance", 0) or 0 if valore is not None else 0
                break
        return tot

    coppie = {x + y: k for x, gx in glifi.items() for y, gy in glifi.items() if (k := kern(gx, gy))}
    return {"em": f["head"].unitsPerEm, "l": {c: hmtx[g][0] for c, g in glifi.items()}, "k": coppie}


misure = {}
dove.mkdir(parents=True, exist_ok=True)
for nome, (famiglia, corsivo, peso, larghezza) in FILE.items():
    f = TTFont(origine / famiglia / f"files/{famiglia}-latin-standard-{'italic' if corsivo else 'normal'}.woff2")
    instantiateVariableFont(f, {"wght": peso, "wdth": larghezza}, inplace=True)
    cifre_tabellari(f)
    for classe, (file, px) in SCRITTE.items():
        if file == nome:
            misure[classe] = {"px": px, **larghezze(f)}
    f.flavor = None
    for t in ("GSUB", "GPOS", "GDEF", "STAT", "HVAR", "MVAR"):
        if t in f:
            del f[t]
    f.save(dove / f"{nome}.ttf")
    print(nome, (dove / f"{nome}.ttf").stat().st_size)
(radice / "scripts/larghezze-caratteri.json").write_text(json.dumps(misure, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print("larghezze", (radice / "scripts/larghezze-caratteri.json").stat().st_size)
