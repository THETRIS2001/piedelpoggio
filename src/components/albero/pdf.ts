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

/** Il rettangolo che occupa una forma nel disegno. */
function ingombro(f: Forma): [number, number, number, number] {
  if (f.t === 'riquadro') return [f.x, f.y, f.x + f.w, f.y + f.h];
  if (f.t === 'cerchio') return [f.x - f.r, f.y - f.r, f.x + f.r, f.y + f.r];
  if (f.t === 'testo') { const w = f.largo || f.testo.length * f.corpo * 0.6; return f.destra ? [f.x - w, f.y - f.corpo, f.x, f.y] : [f.x, f.y - f.corpo, f.x + w, f.y]; }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < f.op.length; i++) {
    if (typeof f.op[i] !== 'number') continue;
    const x = f.op[i] as number, y = f.op[++i] as number;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  return [x0, y0, x1, y1];
}

/** Di una linea, solo i tratti che passano tra `a` e `b`: se no ogni parte del foglio la riscriverebbe tutta. */
function pezzo(op: (string | number)[], a: number, b: number): (string | number)[] {
  const out: (string | number)[] = [];
  let x = 0, y = 0, x0 = 0, y0 = 0, staccato = true;
  for (let i = 0; i < op.length;) {
    const c = op[i++] as string;
    if (c === 'M') { x = x0 = op[i++] as number; y = y0 = op[i++] as number; staccato = true; continue; }
    const punti = c === 'C' ? (op.slice(i, i += 6) as number[]) : c === 'L' ? (op.slice(i, i += 2) as number[]) : [x0, y0];
    const xs = [x, ...punti.filter((_, j) => j % 2 === 0)];
    const nx = punti[punti.length - 2], ny = punti[punti.length - 1];
    if (Math.max(...xs) < a || Math.min(...xs) > b) staccato = true;
    else {
      if (staccato) { out.push('M', x, y); staccato = false; }
      out.push(c === 'C' ? 'C' : 'L', ...punti);
    }
    x = nx; y = ny;
  }
  return out;
}

/**
 * Un disegno molto più largo che alto (tutto il paese è largo 20 volte la sua altezza) sul foglio diventerebbe una
 * striscia che i lettori di PDF mostrano tagliata: si divide in parti messe una sotto l'altra, sempre su un foglio solo.
 * I tagli cadono dove non ci sono riquadri. Torna i confini delle parti (da sinistra a destra).
 */
function tagli(forme: Forma[], vx: number, vw: number, vh: number): number[] {
  const n = vw / vh > 5 ? Math.round(Math.sqrt(vw / vh / 1.414)) : 1;
  if (n < 2) return [vx, vx + vw];
  const occupati: [number, number][] = [];
  for (const f of forme) if (f.t !== 'percorso') { const b = ingombro(f); occupati.push([b[0] - 2, b[2] + 2]); }
  occupati.sort((a, b) => a[0] - b[0]);
  // gli spazi liberi da riquadri e scritte
  const liberi: [number, number][] = [];
  let fine = vx;
  for (const [a, b] of occupati) { if (a > fine) liberi.push([fine, a]); fine = Math.max(fine, b); }
  const out = [vx];
  for (let i = 1; i < n; i++) {
    const meta = vx + (vw * i) / n;
    let scelto = meta, dist = vw / n / 5;
    for (const [a, b] of liberi) {
      const x = Math.min(b, Math.max(a, meta));
      if (Math.abs(x - meta) < dist) { dist = Math.abs(x - meta); scelto = x === meta ? x : (a + b) / 2; }
    }
    out.push(scelto);
  }
  out.push(vx + vw);
  return out;
}

/** Le forme di un disegno (nel rettangolo vx, vy, vw, vh) su un foglio PDF. */
export async function scriviPdf(forme: Forma[], titolo: string, vx: number, vy: number, vw: number, vh: number): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const usati = [...new Set(forme.flatMap((f) => (f.t === 'testo' ? [f.carattere] : [])))];
  const dati = await Promise.all(usati.map(datiCarattere));
  const confini = tagli(forme, vx, vw, vh), parti = confini.length - 1;
  const largaParte = Math.max(...confini.slice(1).map((x, i) => x - confini[i]));
  const spazio = parti > 1 ? vh * 0.07 : 0; // tra una parte e l'altra: la riga con il suo numero
  const altezza = (vh + spazio) * parti;
  let k = 0.3; // mm per unità del disegno
  k = Math.min(k, (MAX_LARGO - 2 * MARG) / largaParte, (MAX_ALTO - 2 * MARG) / altezza);
  const pw = largaParte * k + 2 * MARG, ph = altezza * k + 2 * MARG;
  const doc = new jsPDF({ unit: 'mm', format: [pw, ph], orientation: pw >= ph ? 'landscape' : 'portrait', compress: true, floatPrecision: 2 });
  doc.setProperties({ title: titolo });
  usati.forEach((nome, i) => { doc.addFileToVFS(`${nome}.ttf`, dati[i]); doc.addFont(`${nome}.ttf`, nome, 'normal'); });
  const d = doc as any;
  // spostamento della parte che si sta scrivendo
  let dx = 0, dy = 0;
  const X = (x: number) => MARG + (x - dx) * k, Y = (y: number) => MARG + (y - vy + dy) * k;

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

  if (parti === 1) {
    dx = vx;
    for (const f of forme) scrivi(f);
    chiudi();
    return doc.output('blob');
  }
  const ingombri = forme.map(ingombro);
  for (let p = 0; p < parti; p++) {
    const a = confini[p], b = confini[p + 1];
    dx = a;
    dy = p * (vh + spazio) + spazio;
    // il numero della parte
    d.saveGraphicsState();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(spazio * 0.45 * k * PT_MM);
    doc.setTextColor(120, 130, 124);
    doc.text(`Parte ${p + 1} di ${parti}`, MARG + 12 * k, Y(vy - spazio * 0.3));
    if (p) { doc.setDrawColor(190, 196, 192); doc.setLineWidth(3 * k); d.line(MARG, Y(vy - spazio * 0.9), pw - MARG, Y(vy - spazio * 0.9)); }
    d.restoreGraphicsState();
    ora = {};
    // le linee si fermano al bordo della parte (e continuano nella successiva); riquadri e scritte stanno interi nella loro
    let ritaglio = false;
    const fine = () => { chiudi(); if (ritaglio) { d.restoreGraphicsState(); ritaglio = false; ora = {}; } };
    for (let i = 0; i < forme.length; i++) {
      const f = forme[i], g = ingombri[i];
      if (f.t === 'percorso') {
        if (g[2] < a || g[0] > b) continue;
        if (!ritaglio) {
          chiudi();
          d.saveGraphicsState();
          d.rect(X(a), Y(vy), (b - a) * k, vh * k, null);
          d.clip();
          d.discardPath();
          ritaglio = true;
          ora = {};
        }
        scrivi({ ...f, op: pezzo(f.op, a, b) });
      } else {
        const m = (g[0] + g[2]) / 2;
        if (m < a || (m >= b && p < parti - 1)) continue;
        if (ritaglio) fine();
        scrivi(f);
      }
    }
    fine();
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
  copia.style.cssText = 'position:absolute;left:-100000px;top:0;width:800px;height:600px;pointer-events:none';
  svg.parentElement!.appendChild(copia);
  let letto: Forma[];
  let vx = 0, vy = 0, vw = 1, vh = 1;
  try {
    const contenuto = cg ?? copia;
    const bb = contenuto.getBBox(), pad = 16;
    vx = bb.x - pad; vy = bb.y - pad; vw = bb.width + 2 * pad; vh = bb.height + 2 * pad;
    letto = leggiForme(contenuto);
  } finally {
    copia.remove();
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
  for (const n of ['archivo-900-72', 'instrument-400'] as const) datiCarattere(n).catch(() => {});
}
