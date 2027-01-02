// PDF da scaricare, SEMPRE su un unico foglio grande quanto il contenuto. I disegni escono identici al sito.
// Il PDF è vettoriale: riquadri, linee e scritte si riportano uno per uno dalle coordinate del disegno, così il testo
// resta nitido a qualsiasi ingrandimento e anche l'albero di tutto il paese si prepara in pochi secondi.
// La libreria si carica solo quando si preme "Scarica PDF".

// misure massime del foglio. Il lettore di PDF dell'iPhone non rimpicciolisce sotto il 10%: un foglio più largo di così
// (3600 punti, che al 10% fanno 360, lo schermo di un telefono) si vedrebbe tagliato ai lati. Essendo vettoriale si può
// comunque ingrandire fino a leggere i nomi, e stampare più in grande senza perdere niente
const MAX_LARGO = 1270, MAX_ALTO = 2200;
const MARG = 4; // il disegno ha già il suo margine
const PT_MM = 72 / 25.4;

/** Quanti mm del foglio vale un'unità del disegno: 0,3 (nomi da 14 punti), o meno se il disegno non ci sta. */
export const scalaFoglio = (vw: number, vh: number) => Math.min(0.3, (MAX_LARGO - 2 * MARG) / vw, (MAX_ALTO - 2 * MARG) / vh);

/** Il PDF pronto da scaricare. */
export type PdfPronto = { nome: string; pdf: Blob };

function nomeFile(titolo: string) {
  const base = titolo.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${base || 'albero'}-${new Date().toISOString().slice(0, 10)}.pdf`;
}

// ------------------------------------------------------------------ caratteri del PDF

// jsPDF non usa i caratteri variabili del sito: ci sono copie fisse dei pesi e delle larghezze dei disegni
// (public/albero/caratteri, fatte da scripts/caratteri-pdf.py)
const CARATTERI = {
  'archivo-900-72': { fam: 'archivo', peso: 900, corsivo: false },
  'archivo-800-74': { fam: 'archivo', peso: 800, corsivo: false },
  'instrument-400': { fam: 'instrument', peso: 400, corsivo: false },
  'instrument-650': { fam: 'instrument', peso: 650, corsivo: false },
  'instrument-700': { fam: 'instrument', peso: 700, corsivo: false },
  'instrument-400i': { fam: 'instrument', peso: 400, corsivo: true },
  'instrument-500i': { fam: 'instrument', peso: 500, corsivo: true },
};
export type Carattere = keyof typeof CARATTERI;

export const NOMI_CARATTERI = Object.keys(CARATTERI) as Carattere[];

/** La copia fissa più vicina al carattere della scritta. */
export function carattereDi(cs: CSSStyleDeclaration): Carattere {
  const fam = /archivo/i.test(cs.fontFamily.split(',')[0]) ? 'archivo' : 'instrument';
  const corsivo = fam === 'instrument' && cs.fontStyle !== 'normal', peso = Number(cs.fontWeight) || 400;
  let scelto: Carattere = 'instrument-400', dist = Infinity;
  for (const [nome, c] of Object.entries(CARATTERI)) {
    if (c.fam !== fam || c.corsivo !== corsivo) continue;
    if (Math.abs(c.peso - peso) < dist) { dist = Math.abs(c.peso - peso); scelto = nome as Carattere; }
  }
  return scelto;
}

const scaricati = new Map<Carattere, Promise<string>>();
export function datiCarattere(nome: Carattere): Promise<string> {
  let d = scaricati.get(nome);
  if (!d) {
    d = fetch(`/albero/caratteri/${nome}.ttf`).then(async (r) => {
      if (!r.ok) throw new Error('Non riesco a scaricare i caratteri del PDF.');
      const b = new Uint8Array(await r.arrayBuffer());
      let s = '';
      for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
      return btoa(s);
    });
    d.catch(() => scaricati.delete(nome));
    scaricati.set(nome, d);
  }
  return d;
}

let copie: Promise<unknown> | null = null;
/** Le copie fisse come caratteri della pagina («alb-…»): la tela e le misure sono uguali al PDF in ogni browser. */
export function caricaCaratteri() {
  return (copie ||= Promise.all(NOMI_CARATTERI.map((n) => new FontFace(`alb-${n}`, `url(/albero/caratteri/${n}.ttf)`).load().then((f) => document.fonts.add(f)).catch(() => {}))));
}

// ------------------------------------------------------------------ dal disegno SVG alle forme

export type Colore = { r: number; g: number; b: number; a: number };
export type Tratto = { colore: Colore; spessore: number; tratteggio: number[]; punta: string; giunto: string };
export type Forma =
  | { t: 'percorso'; op: (string | number)[]; fondo: Colore | null; tratto: Tratto | null }
  | { t: 'riquadro'; x: number; y: number; w: number; h: number; r: number; fondo: Colore | null; tratto: Tratto | null }
  | { t: 'cerchio'; x: number; y: number; r: number; fondo: Colore | null; tratto: Tratto | null }
  | { t: 'testo'; testo: string; x: number; y: number; /** larghezza sul sito (0: quella del carattere) */ largo: number; corpo: number; angolo: number; carattere: Carattere; colore: Colore; /** x è la fine della scritta */ destra?: boolean };

type M = [number, number, number, number, number, number];
const per = (p: M, q: M): M => [
  p[0] * q[0] + p[2] * q[1], p[1] * q[0] + p[3] * q[1],
  p[0] * q[2] + p[2] * q[3], p[1] * q[2] + p[3] * q[3],
  p[0] * q[4] + p[2] * q[5] + p[4], p[1] * q[4] + p[3] * q[5] + p[5],
];
const punto = (m: M, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** I colori calcolati dal browser possono essere in qualsiasi formato (anche color(srgb …)): li legge la tela. */
export function lettoreColori() {
  const c = document.createElement('canvas');
  c.width = c.height = 1;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  const noti = new Map<string, Colore | null>();
  return (v: string): Colore | null => {
    if (!v || v === 'none') return null;
    let x = noti.get(v);
    if (x === undefined) {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = '#000';
      ctx.fillStyle = v;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      x = a ? { r, g, b, a: a / 255 } : null;
      noti.set(v, x);
    }
    return x;
  };
}

/** Un arco SVG (A rx ry rotazione grande verso x y) come curve di Bézier. */
function arco(x1: number, y1: number, rx: number, ry: number, fi: number, grande: number, verso: number, x2: number, y2: number): number[][] {
  if (!rx || !ry || (x1 === x2 && y1 === y2)) return [[x1, y1, x2, y2, x2, y2]];
  const s = Math.sin((fi * Math.PI) / 180), c = Math.cos((fi * Math.PI) / 180);
  const px = (c * (x1 - x2)) / 2 + (s * (y1 - y2)) / 2, py = (-s * (x1 - x2)) / 2 + (c * (y1 - y2)) / 2;
  rx = Math.abs(rx); ry = Math.abs(ry);
  const l = (px * px) / (rx * rx) + (py * py) / (ry * ry);
  if (l > 1) { rx *= Math.sqrt(l); ry *= Math.sqrt(l); }
  const num = rx * rx * ry * ry - rx * rx * py * py - ry * ry * px * px;
  const f = (grande === verso ? -1 : 1) * Math.sqrt(Math.max(0, num / (rx * rx * py * py + ry * ry * px * px)));
  const qx = (f * rx * py) / ry, qy = (-f * ry * px) / rx;
  const cx = c * qx - s * qy + (x1 + x2) / 2, cy = s * qx + c * qy + (y1 + y2) / 2;
  const a1 = Math.atan2((py - qy) / ry, (px - qx) / rx);
  let da = Math.atan2((-py - qy) / ry, (-px - qx) / rx) - a1;
  if (!verso && da > 0) da -= 2 * Math.PI;
  else if (verso && da < 0) da += 2 * Math.PI;
  // gli archetti piccoli (i salti delle linee) con una curva sola: metà del peso, a occhio identici
  const n = Math.max(1, Math.ceil(Math.abs(da) / (Math.max(rx, ry) < 12 ? Math.PI : Math.PI / 2) - 1e-9)), d = da / n, k = (4 / 3) * Math.tan(d / 4);
  const P = (u: number, v: number) => [c * rx * u - s * ry * v + cx, s * rx * u + c * ry * v + cy];
  return Array.from({ length: n }, (_, i) => {
    const p = a1 + i * d, q = p + d;
    return [
      ...P(Math.cos(p) - k * Math.sin(p), Math.sin(p) + k * Math.cos(p)),
      ...P(Math.cos(q) + k * Math.sin(q), Math.sin(q) - k * Math.cos(q)),
      ...P(Math.cos(q), Math.sin(q)),
    ];
  });
}

/** Il «d» di un percorso (comandi assoluti M L H V C A Z, i soli usati nei disegni) già trasformato. */
export function percorso(d: string, m: M = [1, 0, 0, 1, 0, 0]): (string | number)[] {
  const t = d.match(/[A-Za-z]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g) || [];
  const out: (string | number)[] = [];
  let i = 0, cmd = '', x = 0, y = 0, x0 = 0, y0 = 0;
  const n = () => Number(t[i++]);
  const P = (a: number, b: number) => punto(m, a, b);
  while (i < t.length) {
    if (/[A-Za-z]/.test(t[i])) cmd = t[i++];
    if (cmd === 'M') { x = x0 = n(); y = y0 = n(); out.push('M', ...P(x, y)); cmd = 'L'; }
    else if (cmd === 'L') { x = n(); y = n(); out.push('L', ...P(x, y)); }
    else if (cmd === 'H') { x = n(); out.push('L', ...P(x, y)); }
    else if (cmd === 'V') { y = n(); out.push('L', ...P(x, y)); }
    else if (cmd === 'C') { const a = n(), b = n(), c = n(), e = n(); x = n(); y = n(); out.push('C', ...P(a, b), ...P(c, e), ...P(x, y)); }
    else if (cmd === 'A') {
      const rx = n(), ry = n(), fi = n(), grande = n(), verso = n(), a = n(), b = n();
      for (const q of arco(x, y, rx, ry, fi, grande, verso, a, b)) out.push('C', ...P(q[0], q[1]), ...P(q[2], q[3]), ...P(q[4], q[5]));
      x = a; y = b;
    } else if (cmd === 'Z') { out.push('Z'); x = x0; y = y0; cmd = ''; }
    else i++;
  }
  return out;
}

/** Percorre la copia del disegno e raccoglie le forme per il PDF. */
function leggiForme(radice: SVGGraphicsElement) {
  const forme: Forma[] = [];
  const colore = lettoreColori();
  const num = (s: string) => parseFloat(s) || 0;
  const trasp = (s: string) => (s === '' ? 1 : num(s));
  const visita = (el: Element, m: M, opacita: number) => {
    if (el instanceof SVGTitleElement || el instanceof SVGStyleElement) return;
    const cs = getComputedStyle(el);
    if (cs.display === 'none') return;
    const propria = (el as SVGGraphicsElement).transform?.baseVal.consolidate()?.matrix;
    if (propria && el !== radice) m = per(m, [propria.a, propria.b, propria.c, propria.d, propria.e, propria.f]);
    const o = opacita * trasp(cs.opacity);
    const scala = Math.hypot(m[0], m[1]);
    const conOpacita = (c: Colore | null, q: string) => (c && o ? { ...c, a: c.a * o * trasp(q) } : null);
    const stile = () => {
      const s = conOpacita(colore(cs.stroke), cs.strokeOpacity), spessore = num(cs.strokeWidth) * scala;
      const tratteggio = cs.strokeDasharray === 'none' ? [] : cs.strokeDasharray.split(/[ ,]+/).map((x) => num(x) * scala);
      return {
        fondo: conOpacita(colore(cs.fill), cs.fillOpacity),
        tratto: s && spessore ? { colore: s, spessore, tratteggio, punta: cs.strokeLinecap, giunto: cs.strokeLinejoin } : null,
      };
    };
    if (el instanceof SVGTextElement) {
      // posizione e larghezza di ogni pezzo di scritta le dà il browser: valgono allineamento, a capo e spaziature
      let da = 0;
      const tutti = el.getNumberOfChars();
      const scritte = (padre: Element, st: CSSStyleDeclaration, op: number) => {
        for (const n of Array.from(padre.childNodes)) {
          if (n instanceof SVGTSpanElement) {
            const s = getComputedStyle(n);
            scritte(n, s, op * trasp(s.opacity));
          } else if (n.nodeType === Node.TEXT_NODE) {
            let testo = (n.textContent || '').replace(/\s+/g, ' ');
            const quanti = Math.max(0, Math.min(testo.length, tutti - da));
            const c = colore(st.fill);
            if (quanti && c && op && st.visibility !== 'hidden') {
              if (st.textTransform === 'uppercase') testo = testo.toUpperCase();
              const p = el.getStartPositionOfChar(da), [x, y] = punto(m, p.x, p.y);
              forme.push({
                t: 'testo', testo: testo.slice(0, quanti), x, y,
                largo: el.getSubStringLength(da, quanti) * scala, corpo: num(st.fontSize) * scala,
                angolo: (Math.atan2(m[1], m[0]) * 180) / Math.PI, carattere: carattereDi(st),
                colore: { ...c, a: c.a * op * trasp(st.fillOpacity) },
              });
            }
            da += quanti;
          }
        }
      };
      scritte(el, cs, o);
      return;
    }
    if (cs.visibility !== 'hidden') {
      if (el instanceof SVGPathElement) {
        const s = stile();
        if (s.fondo || s.tratto) forme.push({ t: 'percorso', op: percorso(el.getAttribute('d') || '', m), ...s });
      } else if (el instanceof SVGRectElement) {
        const s = stile();
        if (s.fondo || s.tratto) {
          const bx = el.x.baseVal.value, by = el.y.baseVal.value;
          const [x, y] = punto(m, bx, by), [x2, y2] = punto(m, bx + el.width.baseVal.value, by + el.height.baseVal.value);
          const r = cs.getPropertyValue('rx');
          forme.push({ t: 'riquadro', x, y, w: x2 - x, h: y2 - y, r: (r && r !== 'auto' ? num(r) : el.rx.baseVal.value) * scala, ...s });
        }
      } else if (el instanceof SVGCircleElement) {
        const s = stile();
        const [x, y] = punto(m, el.cx.baseVal.value, el.cy.baseVal.value);
        if (s.fondo || s.tratto) forme.push({ t: 'cerchio', x, y, r: el.r.baseVal.value * scala, ...s });
      }
    }
    for (const f of Array.from(el.children)) visita(f, m, o);
  };
  visita(radice, [1, 0, 0, 1, 0, 0], 1);
  return forme;
}

// ------------------------------------------------------------------ il PDF

/** Le forme di un disegno (nel rettangolo vx, vy, vw, vh) su un foglio PDF. */
export async function scriviPdf(forme: Forma[], titolo: string, vx: number, vy: number, vw: number, vh: number): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const usati = [...new Set(forme.flatMap((f) => (f.t === 'testo' ? [f.carattere] : [])))];
  const dati = await Promise.all(usati.map(datiCarattere));
  const k = scalaFoglio(vw, vh);
  const pw = vw * k + 2 * MARG, ph = vh * k + 2 * MARG;
  const doc = new jsPDF({ unit: 'mm', format: [pw, ph], orientation: pw >= ph ? 'landscape' : 'portrait', compress: true, floatPrecision: 2 });
  doc.setProperties({ title: titolo });
  usati.forEach((nome, i) => { doc.addFileToVFS(`${nome}.ttf`, dati[i]); doc.addFont(`${nome}.ttf`, nome, 'normal'); });
  const d = doc as any;
  const X = (x: number) => MARG + (x - vx) * k, Y = (y: number) => MARG + (y - vy) * k;

  // gli stati del PDF (colori, spessori, trasparenze) si scrivono solo quando cambiano
  let ora: Record<string, string> = {};
  const cambia = (voce: string, valore: string, fai: () => void) => { if (ora[voce] !== valore) { ora[voce] = valore; fai(); } };
  const trasparenze = new Map<string, unknown>();
  const trasparenza = (fondo: number, tratto: number) => {
    const chiave = `${fondo.toFixed(3)}/${tratto.toFixed(3)}`;
    cambia('a', chiave, () => {
      let s = trasparenze.get(chiave);
      if (!s) trasparenze.set(chiave, (s = new d.GState({ opacity: fondo, 'stroke-opacity': tratto })));
      d.setGState(s);
    });
  };
  const prepara = (fondo: Colore | null, t: Tratto | null) => {
    trasparenza(fondo?.a ?? 1, t?.colore.a ?? 1);
    if (fondo) cambia('f', `${fondo.r},${fondo.g},${fondo.b}`, () => doc.setFillColor(fondo.r, fondo.g, fondo.b));
    if (!t) return;
    const c = t.colore;
    cambia('s', `${c.r},${c.g},${c.b}`, () => doc.setDrawColor(c.r, c.g, c.b));
    cambia('w', String(t.spessore), () => doc.setLineWidth(t.spessore * k));
    cambia('d', t.tratteggio.join(), () => doc.setLineDashPattern(t.tratteggio.map((x) => x * k), 0));
    cambia('c', t.punta, () => doc.setLineCap(t.punta as any));
    cambia('j', t.giunto, () => doc.setLineJoin(t.giunto as any));
  };
  const chiaveTratto = (f: Extract<Forma, { t: 'percorso' }>) => {
    const s = f.tratto!, c = s.colore;
    return `${c.r},${c.g},${c.b},${c.a},${s.spessore},${s.tratteggio},${s.punta},${s.giunto}`;
  };
  // le linee con lo stesso tratto si scrivono insieme: il file è più piccolo e si apre prima
  let aperto = '';
  const chiudi = () => { if (aperto) { d.stroke(); aperto = ''; } };

  const scrivi = (f: Forma) => {
    if (f.t === 'testo') {
      chiudi();
      const c = f.colore;
      trasparenza(c.a, 1);
      cambia('t', `${c.r},${c.g},${c.b}`, () => doc.setTextColor(c.r, c.g, c.b));
      cambia('font', f.carattere, () => doc.setFont(f.carattere, 'normal'));
      cambia('corpo', String(f.corpo), () => doc.setFontSize(f.corpo * k * PT_MM));
      // spazio tra le lettere tale che la scritta sia larga esattamente come sul sito
      const tra = f.largo ? (f.largo * k - doc.getTextWidth(f.testo)) / f.testo.length : 0;
      const x = f.destra ? X(f.x) - doc.getTextWidth(f.testo) : X(f.x);
      doc.text(f.testo, x, Y(f.y), { ...(tra ? { charSpace: tra } : {}), ...(f.angolo ? { angle: -f.angolo } : {}) });
      delete ora.f; // nel PDF il colore della scritta resta come colore di riempimento: il prossimo riquadro lo riscrive
      return;
    }
    const { fondo, tratto } = f;
    const stile = fondo && tratto ? 'FD' : fondo ? 'F' : 'S';
    if (f.t === 'percorso' && stile === 'S') {
      const c = chiaveTratto(f);
      if (aperto !== c) { chiudi(); prepara(null, tratto); aperto = c; }
    } else {
      chiudi();
      prepara(fondo, tratto);
    }
    if (f.t === 'riquadro') {
      // gli angoli appena smussati, sul foglio invisibili, peserebbero dieci volte un rettangolo semplice
      if (f.r * k > 0.6) doc.roundedRect(X(f.x), Y(f.y), f.w * k, f.h * k, f.r * k, f.r * k, stile);
      else doc.rect(X(f.x), Y(f.y), f.w * k, f.h * k, stile);
    } else if (f.t === 'cerchio') doc.circle(X(f.x), Y(f.y), f.r * k, stile);
    else {
      const o = f.op as any[];
      for (let i = 0; i < o.length;) {
        const c = o[i++];
        if (c === 'M') { d.moveTo(X(o[i]), Y(o[i + 1])); i += 2; }
        else if (c === 'L') { d.lineTo(X(o[i]), Y(o[i + 1])); i += 2; }
        else if (c === 'C') { d.curveTo(X(o[i]), Y(o[i + 1]), X(o[i + 2]), Y(o[i + 3]), X(o[i + 4]), Y(o[i + 5])); i += 6; }
        else d.close();
      }
      if (stile === 'FD') d.fillStroke(); else if (stile === 'F') d.fill();
    }
  };

  for (const f of forme) scrivi(f);
  chiudi();
  return doc.output('blob');
}

// ------------------------------------------------------------------ la frase sopra il disegno

/** Un pezzo di frase. `colore` è quello del riquadro della persona; `sotto`: sottolineato, come i nomi delle due persone scelte. */
export type PezzoSopra = { t: string; colore?: string; sotto?: boolean; forte?: boolean };
/** Le scritte sopra il disegno: `tipo` è l'occhiello maiuscolo, `frase` quella grande, `nota` la riga piccola. */
export type RigaSopra = { stile: 'tipo' | 'frase' | 'nota'; pezzi: PezzoSopra[] };

// grandezze rispetto alla frase grande, come sulla pagina
const SOPRA = {
  tipo: { corpo: 0.43, riga: 1.3, dopo: 0.3, carattere: 'instrument-700', forte: 'instrument-700', tenue: true },
  frase: { corpo: 1, riga: 1.04, dopo: 0.42, carattere: 'archivo-900-72', forte: 'archivo-900-72', tenue: false },
  nota: { corpo: 0.52, riga: 1.42, dopo: 0.35, carattere: 'instrument-400i', forte: 'instrument-700', tenue: true },
} as const;
const LARGO_MINIMO = 640; // un disegno piccolo (padre e figlio) sta su un foglio largo come un A4

/** La frase in testa al foglio: va a capo sulla larghezza del disegno e cresce con lui, così si legge anche col foglio
 *  intero sullo schermo di un telefono. `vx, vy, vw, vh` è il rettangolo del disegno; torna le forme e il foglio nuovo. */
async function conFrase(righe: RigaSopra[], inchiostro: Colore, vx: number, vy: number, vw: number, vh: number) {
  await caricaCaratteri();
  const ctx = document.createElement('canvas').getContext('2d')!;
  const misura = (t: string, carattere: Carattere) => { ctx.font = `100px "alb-${carattere}"`; return ctx.measureText(t).width / 100; };
  const colore = lettoreColori();
  const largo = Math.max(vw, LARGO_MINIMO), x0 = vx - (largo - vw) / 2, pad = 16, utile = largo - 2 * pad;
  const disponi = (corpo: number) => {
    const forme: Forma[] = [];
    let y = 0;
    for (const r of righe) {
      const s = SOPRA[r.stile], c = corpo * s.corpo;
      // parole intere: un nome e la virgola che lo segue non si separano
      const parole: PezzoSopra[][] = [[]];
      for (const p of r.pezzi) (r.stile === 'tipo' ? p.t.toUpperCase() : p.t).split(/\s+/).forEach((t, i) => { if (i) parole.push([]); if (t) parole[parole.length - 1].push({ ...p, t }); });
      const car = (p: PezzoSopra): Carattere => (p.forte ? s.forte : s.carattere);
      const spazio = misura(' ', s.carattere) * c;
      const lunga = (w: PezzoSopra[]) => w.reduce((n, p) => n + misura(p.t, car(p)) * c, 0);
      const linee: PezzoSopra[][][] = [[]];
      let x = 0;
      for (const w of parole.filter((q) => q.length)) {
        const l = lunga(w);
        if (x && x + spazio + l > utile) { linee.push([]); x = 0; }
        x += (x ? spazio : 0) + l;
        linee[linee.length - 1].push(w);
      }
      for (const linea of linee) {
        y += c * s.riga;
        // i pezzi vicini della stessa persona si scrivono insieme, con lo spazio in mezzo
        const tratti: PezzoSopra[] = [];
        linea.forEach((w, i) => w.forEach((p, j) => {
          const u = tratti[tratti.length - 1], stesso = u && u.colore === p.colore && u.sotto === p.sotto && u.forte === p.forte;
          if (stesso) u.t += (i && !j ? ' ' : '') + p.t;
          else tratti.push({ ...p, t: (i && !j && !p.sotto ? ' ' : '') + p.t });
          // lo spazio prima di un nome sottolineato resta fuori dalla riga sotto
          if (!stesso && i && !j && p.sotto) { if (u) u.t += ' '; }
        }));
        let px = x0 + pad;
        for (const t of tratti) {
          const l = misura(t.t, car(t)) * c, pieno = t.sotto ? misura(t.t.trimEnd(), car(t)) * c : 0;
          const tinta = (t.colore && colore(t.colore)) || (s.tenue && !t.forte ? { ...inchiostro, a: 0.64 } : inchiostro);
          forme.push({ t: 'testo', testo: t.t, x: px, y: y - c * (s.riga - 0.86), largo: l, corpo: c, angolo: 0, carattere: car(t), colore: tinta });
          if (t.sotto) forme.push({ t: 'riquadro', x: px, y: y - c * (s.riga - 0.86) + c * 0.1, w: pieno, h: c * 0.07, r: 0, fondo: tinta, tratto: null });
          px += l;
        }
      }
      y += corpo * s.dopo;
    }
    return { forme, alto: y };
  };
  // grande in proporzione al foglio, ma mai più di un terzo dell'altezza del disegno
  let corpo = Math.max(34, largo / 19), d = disponi(corpo);
  while (corpo > 34 && d.alto > vh * 0.34) d = disponi((corpo = Math.max(34, corpo * 0.9)));
  const alto = d.alto + pad + corpo * 0.25, su = vy - alto;
  for (const f of d.forme) if (f.t === 'testo' || f.t === 'riquadro') f.y += su + pad;
  return { forme: d.forme, vx: x0, vy: su, vw: largo, vh: vh + alto };
}

// ------------------------------------------------------------------ insieme

/** Qualsiasi disegno della pagina (albero, ventaglio, mappa) su un foglio unico, identico al sito.
 *  `sopra`: la frase da scrivere in testa (nella parentela dice di chi sono i riquadri colorati). */
export async function pdfDaSvg(svg: SVGSVGElement, titolo: string, sopra?: RigaSopra[]): Promise<PdfPronto> {
  await new Promise((r) => setTimeout(r, 30)); // il pulsante fa in tempo a dire «Preparo il file…»
  // si lavora su una copia senza spostamento e ingrandimento, fuori dallo schermo ma con gli stili della pagina
  const copia = svg.cloneNode(true) as SVGSVGElement;
  const cg = copia.querySelector(':scope > g[transform]') as SVGGElement | null;
  cg?.removeAttribute('transform');
  copia.style.cssText = 'position:absolute;left:-100000px;top:0;width:800px;height:600px;pointer-events:none';
  svg.parentElement!.appendChild(copia);
  let letto: Forma[];
  const inchiostro = lettoreColori()(getComputedStyle(svg).color) ?? { r: 0, g: 0, b: 0, a: 1 };
  let vx = 0, vy = 0, vw = 1, vh = 1;
  try {
    const contenuto = cg ?? copia;
    const bb = contenuto.getBBox(), pad = 16;
    vx = bb.x - pad; vy = bb.y - pad; vw = bb.width + 2 * pad; vh = bb.height + 2 * pad;
    letto = leggiForme(contenuto);
  } finally {
    copia.remove();
  }
  if (sopra?.length) {
    const f = await conFrase(sopra, inchiostro, vx, vy, vw, vh);
    ({ vx, vy, vw, vh } = f);
    letto = [...f.forme, ...letto];
  }
  return { nome: nomeFile(titolo), pdf: await scriviPdf(letto, titolo, vx, vy, vw, vh) };
}

/** Il PDF di forme già pronte (l'albero intero, disegnato sulla tela): niente da leggere dalla pagina. */
export async function pdfDaForme(forme: Forma[], titolo: string, vx: number, vy: number, vw: number, vh: number): Promise<PdfPronto> {
  await new Promise((r) => setTimeout(r, 30));
  return { nome: nomeFile(titolo), pdf: await scriviPdf(forme, titolo, vx, vy, vw, vh) };
}

/** La libreria e i caratteri si prendono prima, a pagina libera: premendo il pulsante il file è subito pronto. */
export function preparaPdf() {
  import('jspdf').catch(() => {});
  for (const n of ['archivo-900-72', 'instrument-400', 'instrument-400i', 'instrument-700'] as const) datiCarattere(n).catch(() => {});
  caricaCaratteri();
}
