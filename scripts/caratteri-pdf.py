# Caratteri fissi per i PDF dell'albero (public/albero/caratteri/): il PDF è vettoriale e jsPDF non sa usare i caratteri
# variabili del sito, quindi da quelli (node_modules/@fontsource-variable) si ricavano i pesi e le larghezze usati nei
# disegni, con le cifre tutte larghe uguali come sulla pagina. Da rifare solo se cambiano caratteri o pesi:
#   python scripts/caratteri-pdf.py      (richiede fonttools e brotli)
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


dove.mkdir(parents=True, exist_ok=True)
for nome, (famiglia, corsivo, peso, larghezza) in FILE.items():
    f = TTFont(origine / famiglia / f"files/{famiglia}-latin-standard-{'italic' if corsivo else 'normal'}.woff2")
    instantiateVariableFont(f, {"wght": peso, "wdth": larghezza}, inplace=True)
    cifre_tabellari(f)
    f.flavor = None
    for t in ("GSUB", "GPOS", "GDEF", "STAT", "HVAR", "MVAR"):
        if t in f:
            del f[t]
    f.save(dove / f"{nome}.ttf")
    print(nome, (dove / f"{nome}.ttf").stat().st_size)
