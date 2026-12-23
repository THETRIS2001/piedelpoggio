// PDF da scaricare, SEMPRE su un unico foglio grande quanto il contenuto. I disegni escono identici al sito.
// Il PDF è vettoriale: riquadri, linee e scritte si riportano uno per uno dalle coordinate del disegno, così il testo
// resta nitido a qualsiasi ingrandimento e anche l'albero di tutto il paese si prepara in pochi secondi.
// La libreria si carica solo quando si preme "Scarica PDF".

// lato massimo del foglio: 14400 punti (5 metri), il massimo del formato PDF. Essendo vettoriale un foglio grande non
// pesa di più, e un albero enorme si può ingrandire fino a leggere i nomi
const MAX_MM = 5080;
const MARG = 4; // il disegno ha già il suo margine
const PT_MM = 72 / 25.4;

/** Il PDF pronto, con la figura (lo stesso disegno in SVG) per l'anteprima e la stampa. */
export type PdfPronto = { titolo: string; nome: string; pdf: Blob; figura: Blob; largo: number; alto: number };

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
type Carattere = keyof typeof CARATTERI;

/** La copia fissa più vicina al carattere della scritta. */
function carattereDi(cs: CSSStyleDeclaration): Carattere {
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
function datiCarattere(nome: Carattere): Promise<string> {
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

// ------------------------------------------------------------------ dal disegno SVG alle forme

type Colore = { r: number; g: number; b: number; a: number };
type Tratto = { colore: Colore; spessore: number; tratteggio: number[]; punta: string; giunto: string };
type Forma =
  | { t: 'percorso'; op: (string | number)[]; fondo: Colore | null; tratto: Tratto | null }
  | { t: 'riquadro'; x: number; y: number; w: number; h: number; r: number; fondo: Colore | null; tratto: Tratto | null }
  | { t: 'cerchio'; x: number; y: number; r: number; fondo: Colore | null; tratto: Tratto | null }
  | { t: 'testo'; testo: string; x: number; y: number; largo: number; corpo: number; angolo: number; carattere: Carattere; colore: Colore };

type M = [number, number, number, number, number, number];
const per = (p: M, q: M): M => [
  p[0] * q[0] + p[2] * q[1], p[1] * q[0] + p[3] * q[1],
  p[0] * q[2] + p[2] * q[3], p[1] * q[2] + p[3] * q[3],
  p[0] * q[4] + p[2] * q[5] + p[4], p[1] * q[4] + p[3] * q[5] + p[5],
];
const punto = (m: M, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** I colori calcolati dal browser possono essere in qualsiasi formato (anche color(srgb …)): li legge la tela. */
function lettoreColori() {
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
  const n = Math.max(1, Math.ceil(Math.abs(da) / (Math.PI / 2) - 1e-9)), d = da / n, k = (4 / 3) * Math.tan(d / 4);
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
function percorso(d: string, m: M): (string | number)[] {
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

/**
 * Percorre la copia del disegno: raccoglie le forme (per il PDF) e scrive gli stili calcolati dentro ogni elemento
 * (così la figura resta uguale fuori dalla pagina).
 */
function leggiForme(radice: SVGGraphicsElement) {
  const forme: Forma[] = [], famiglie = new Set<string>();
  const colore = lettoreColori();
  const num = (s: string) => parseFloat(s) || 0;
  const trasp = (s: string) => (s === '' ? 1 : num(s));
  const stili = (el: Element) => {
    const cs = getComputedStyle(el);
    if (el instanceof SVGTextElement || el instanceof SVGTSpanElement) famiglie.add(cs.fontFamily.split(',')[0].replace(/["']/g, '').trim().toLowerCase());
    return cs;
  };
  // gli stili si scrivono alla fine: scriverli subito farebbe ricalcolare la pagina a ogni elemento
  const daScrivere: [Element, string][] = [];
  const annota = (el: Element, cs: CSSStyleDeclaration) => daScrivere.push([el, PROP.map((p) => `${p}:${cs.getPropertyValue(p)}`).join(';')]);
  const visita = (el: Element, m: M, opacita: number) => {
    if (el instanceof SVGTitleElement || el instanceof SVGStyleElement) return;
    const cs = stili(el);
    annota(el, cs);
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
            const s = stili(n);
            annota(n, s);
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
  for (const [el, s] of daScrivere) el.setAttribute('style', s);
  return { forme, famiglie };
}

// ------------------------------------------------------------------ il PDF

async function scriviPdf(forme: Forma[], titolo: string, vx: number, vy: number, vw: number, vh: number): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  let k = 0.3; // mm per unità del disegno
  if (vw * k + 2 * MARG > MAX_MM) k = (MAX_MM - 2 * MARG) / vw;
  if (vh * k + 2 * MARG > MAX_MM) k = Math.min(k, (MAX_MM - 2 * MARG) / vh);
  const pw = vw * k + 2 * MARG, ph = vh * k + 2 * MARG;
  const doc = new jsPDF({ unit: 'mm', format: [pw, ph], orientation: pw >= ph ? 'landscape' : 'portrait', compress: true, floatPrecision: 4 });
  doc.setProperties({ title: titolo });
  const usati = [...new Set(forme.flatMap((f) => (f.t === 'testo' ? [f.carattere] : [])))];
  for (const nome of usati) {
    doc.addFileToVFS(`${nome}.ttf`, await datiCarattere(nome));
    doc.addFont(`${nome}.ttf`, nome, 'normal');
  }
  const X = (x: number) => MARG + (x - vx) * k, Y = (y: number) => MARG + (y - vy) * k;
  const d = doc as any;

  // gli stati del PDF (colori, spessori, trasparenze) si scrivono solo quando cambiano
  const ora: Record<string, string> = {};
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

  for (const f of forme) {
    if (f.t === 'testo') {
      const c = f.colore;
      trasparenza(c.a, 1);
      doc.setTextColor(c.r, c.g, c.b);
      cambia('font', f.carattere, () => doc.setFont(f.carattere, 'normal'));
      doc.setFontSize(f.corpo * k * PT_MM);
      // spazio tra le lettere tale che la scritta sia larga esattamente come sul sito
      const spazio = (f.largo * k - doc.getTextWidth(f.testo)) / f.testo.length;
      doc.text(f.testo, X(f.x), Y(f.y), { charSpace: spazio, ...(f.angolo ? { angle: -f.angolo } : {}) });
      delete ora.f; // nel PDF il colore della scritta resta come colore di riempimento: il prossimo riquadro lo riscrive
      continue;
    }
    const { fondo, tratto } = f;
    prepara(fondo, tratto);
    const stile = fondo && tratto ? 'FD' : fondo ? 'F' : 'S';
    if (f.t === 'riquadro') {
      if (f.r > 0) doc.roundedRect(X(f.x), Y(f.y), f.w * k, f.h * k, f.r * k, f.r * k, stile);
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
      if (stile === 'FD') d.fillStroke(); else if (stile === 'F') d.fill(); else d.stroke();
    }
  }
  return doc.output('blob');
}

// ------------------------------------------------------------------ insieme

/** Qualsiasi disegno della pagina (albero, ventaglio, mappa) su un foglio unico, identico al sito. */
export async function pdfDaSvg(svg: SVGSVGElement, titolo: string): Promise<PdfPronto> {
  await new Promise((r) => setTimeout(r, 30)); // il pulsante fa in tempo a dire «Preparo il file…»
  // si lavora su una copia senza spostamento e ingrandimento, fuori dallo schermo ma con gli stili della pagina
  const copia = svg.cloneNode(true) as SVGSVGElement;
  const cg = copia.querySelector(':scope > g[transform]') as SVGGElement | null;
  cg?.removeAttribute('transform');
  // nel foglio c'è tutto, anche quello che sullo schermo non si sta disegnando (veloce.ts)
  copia.removeAttribute('data-lontano');
  copia.querySelectorAll('[data-fuori]').forEach((el) => el.removeAttribute('data-fuori'));
  copia.style.cssText = 'position:absolute;left:-100000px;top:0;width:800px;height:600px;pointer-events:none';
  svg.parentElement!.appendChild(copia);
  let letto: ReturnType<typeof leggiForme>;
  let vx = 0, vy = 0, vw = 1, vh = 1;
  try {
    const contenuto = cg ?? copia;
    const bb = contenuto.getBBox(), pad = 16;
    vx = bb.x - pad; vy = bb.y - pad; vw = bb.width + 2 * pad; vh = bb.height + 2 * pad;
    letto = leggiForme(contenuto);
  } finally {
    copia.remove();
  }
  const pdf = await scriviPdf(letto.forme, titolo, vx, vy, vw, vh);

  // la figura: la stessa copia con i caratteri del sito dentro, per vederla e stamparla
  copia.removeAttribute('style');
  copia.removeAttribute('class');
  copia.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  copia.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  const stile = document.createElementNS('http://www.w3.org/2000/svg', 'style');
  stile.textContent = await caratteriIncorporati(letto.famiglie);
  copia.insertBefore(stile, copia.firstChild);
  const lato = Math.min(1, 16000 / Math.max(vw, vh));
  copia.setAttribute('viewBox', `${vx} ${vy} ${vw} ${vh}`);
  copia.setAttribute('width', String(Math.round(vw * lato)));
  copia.setAttribute('height', String(Math.round(vh * lato)));
  const figura = new Blob([new XMLSerializer().serializeToString(copia)], { type: 'image/svg+xml' });
  return { titolo, nome: nomeFile(titolo), pdf, figura, largo: vw, alto: vh };
}

const PROP = ['fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'rx', 'ry',
  'font-family', 'font-size', 'font-weight', 'font-style', 'font-stretch', 'font-variation-settings', 'font-variant-numeric', 'text-transform', 'letter-spacing', 'text-anchor', 'dominant-baseline', 'visibility', 'display'];

/** Le regole @font-face dei caratteri usati nel disegno, con i file dentro (così la figura usa i caratteri del sito). */
const giaPresi = new Map<string, Promise<string>>();
async function caratteriIncorporati(famiglie: Set<string>): Promise<string> {
  const regole: Promise<string>[] = [];
  for (const sh of Array.from(document.styleSheets)) {
    let lista: CSSRuleList;
    try { lista = sh.cssRules; } catch { continue; }
    const visita = (rr: CSSRuleList) => {
      for (const r of Array.from(rr)) {
        if ((r as CSSImportRule).styleSheet) { try { visita((r as CSSImportRule).styleSheet!.cssRules); } catch { /* foglio esterno */ } continue; }
        if (!(r instanceof CSSFontFaceRule)) continue;
        const fam = r.style.getPropertyValue('font-family').replace(/["']/g, '').trim().toLowerCase();
        if (!famiglie.has(fam)) continue;
        const intervallo = r.style.getPropertyValue('unicode-range');
        if (intervallo && !/U\+0+(-|,|$)|U\+0?100/i.test(intervallo)) continue; // solo alfabeto latino
        const m = /url\((["']?)([^"')]+)\1\)/.exec(r.style.getPropertyValue('src'));
        if (!m) continue;
        const indirizzo = new URL(m[2], sh.href || location.href).href;
        if (!giaPresi.has(indirizzo)) {
          giaPresi.set(indirizzo, fetch(indirizzo).then((x) => x.blob()).then((b) => new Promise<string>((ok) => { const f = new FileReader(); f.onload = () => ok(String(f.result)); f.readAsDataURL(b); })));
        }
        const testo = r.cssText;
        regole.push(giaPresi.get(indirizzo)!.then((dato) => testo.replace(/src:[^;]+;/, `src: url(${dato});`)).catch(() => ''));
      }
    };
    visita(lista);
  }
  return (await Promise.all(regole)).join('\n');
}
