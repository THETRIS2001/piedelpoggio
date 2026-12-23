// Spostamento e zoom fluidi anche con migliaia di persone (tutto il paese).
// Da vicino si disegnano solo le persone e le linee che stanno nello schermo (e un po' intorno);
// da lontano, dove le scritte non si leggono, tutto il disegno passa su una tela (canvas) con gli stessi colori.

import { useLayoutEffect, useRef } from 'react';
import type { PanZoom, Vista } from './ui';

// sotto questo ingrandimento le scritte sono alte meno di 2 punti: si passa alla tela
const LONTANO = 0.1;

type Box = [number, number, number, number]; // x0, y0, x1, y1
type Cosa = { el: Element; box: Box; fuori: boolean };
const note = new WeakMap<Element, { chiave: string; box: Box }>();

/** Il rettangolo che occupa un elemento del disegno (una persona o una linea), dai suoi soli attributi. */
function riquadroDi(el: Element): Box {
  const linea = el.tagName === 'path';
  const chiave = el.getAttribute(linea ? 'd' : 'transform') || '';
  const n = note.get(el);
  if (n && n.chiave === chiave) return n.box;
  let box: Box;
  if (linea) {
    let x = 0, y = 0;
    box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const m of chiave.matchAll(/([MLHVCAZ])([^MLHVCAZ]*)/g)) {
      const a = m[2].split(/[ ,]+/).filter(Boolean).map(Number);
      if (m[1] === 'H') x = a[a.length - 1];
      else if (m[1] === 'V') y = a[a.length - 1];
      else if (a.length >= 2) { x = a[a.length - 2]; y = a[a.length - 1]; }
      else continue;
      box = [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)];
    }
    box = [box[0] - 8, box[1] - 8, box[2] + 8, box[3] + 8];
  } else {
    const [x = 0, y = 0] = (chiave.match(/-?[\d.]+/g) || []).map(Number), r = el.firstElementChild;
    box = [x - 8, y - 8, x + Number(r?.getAttribute('width') || 0) + 8, y + Number(r?.getAttribute('height') || 0) + 8];
  }
  note.set(el, { chiave, box });
  return box;
}

// ------------------------------------------------------------------ la tela per la vista da lontano

type Penna = { fondo: string; tratto: string; spessore: number; tratteggio: number[]; opacita: number; forme: Path2D };
type Scritta = { x: number; y: number; t: string; font: string; stretta: boolean; colore: string; opacita: number };
type Scena = { penne: Penna[]; scritte: Scritta[] };

/** Le forme del disegno raccolte per stile (poche «pennate» per migliaia di cose), con gli stili presi dalla pagina. */
function scenaDi(cose: Cosa[]): Scena {
  const penne = new Map<string, Penna>(), scritte: Scritta[] = [], stili = new Map<string, any>();
  const num = (s: string) => parseFloat(s) || 0;
  const stile = <T,>(chiave: string, fai: () => T): T => { let v = stili.get(chiave); if (!v) stili.set(chiave, (v = fai())); return v; };
  const penna = (el: Element, gruppo: number): Penna => {
    const cs = getComputedStyle(el);
    return {
      fondo: cs.fill, tratto: cs.stroke, spessore: num(cs.strokeWidth),
      tratteggio: cs.strokeDasharray === 'none' ? [] : cs.strokeDasharray.split(/[ ,]+/).map(num),
      opacita: gruppo * (cs.opacity === '' ? 1 : num(cs.opacity)), forme: new Path2D(),
    };
  };
  const metti = (chiave: string, modello: Penna) => {
    let p = penne.get(chiave);
    if (!p) penne.set(chiave, (p = { ...modello, forme: new Path2D() }));
    return p;
  };
  for (const { el } of cose) {
    if (el.tagName === 'path') {
      const chiave = `l|${el.parentElement!.getAttribute('class')}|${el.getAttribute('class')}|${el.getAttribute('style')}`;
      metti(chiave, stile(chiave, () => penna(el, 1))).forme.addPath(new Path2D(el.getAttribute('d') || ''));
      continue;
    }
    const classe = el.getAttribute('class') || '', rect = el.firstElementChild!;
    const opacita = stile(`o|${classe}`, () => ({ v: getComputedStyle(el).opacity })).v;
    const [x = 0, y = 0] = (el.getAttribute('transform')!.match(/-?[\d.]+/g) || []).map(Number);
    const w = Number(rect.getAttribute('width')), h = Number(rect.getAttribute('height'));
    const r = stile(`r|${classe}`, () => ({ v: penna(rect, num(opacita)), raggio: num(getComputedStyle(rect).getPropertyValue('rx')) }));
    const forme = metti(`r|${classe}`, r.v).forme;
    if (forme.roundRect) forme.roundRect(x, y, w, h, r.raggio); else forme.rect(x, y, w, h);
    for (const t of Array.from(el.getElementsByTagName('text'))) {
      const s = stile(`t|${classe}|${t.getAttribute('class')}`, () => {
        const cs = getComputedStyle(t);
        return { font: `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`, stretta: cs.fontStretch !== '100%', maiuscole: cs.textTransform === 'uppercase', colore: cs.fill, opacita: num(opacita) * (cs.opacity === '' ? 1 : num(cs.opacity)) };
      });
      const testo = t.textContent || '';
      scritte.push({ x: x + Number(t.getAttribute('x')), y: y + Number(t.getAttribute('y')), t: s.maiuscole ? testo.toUpperCase() : testo, font: s.font, stretta: s.stretta, colore: s.colore, opacita: s.opacita });
    }
  }
  return { penne: [...penne.values()], scritte };
}

function dipingi(tela: HTMLCanvasElement, s: Scena, t: Vista, w: number, h: number, scritte: boolean) {
  const dpr = window.devicePixelRatio || 1;
  if (tela.width !== Math.round(w * dpr) || tela.height !== Math.round(h * dpr)) { tela.width = Math.round(w * dpr); tela.height = Math.round(h * dpr); }
  const c = tela.getContext('2d')!;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, tela.width, tela.height);
  c.setTransform(dpr * t.k, 0, 0, dpr * t.k, dpr * t.x, dpr * t.y);
  c.lineJoin = 'round';
  for (const p of s.penne) {
    c.globalAlpha = p.opacita;
    if (p.fondo !== 'none') { c.fillStyle = p.fondo; c.fill(p.forme); }
    if (p.tratto !== 'none' && p.spessore) { c.strokeStyle = p.tratto; c.lineWidth = p.spessore; c.setLineDash(p.tratteggio); c.stroke(p.forme); }
  }
  if (!scritte) return;
  const x0 = -t.x / t.k - 250, x1 = (w - t.x) / t.k + 50;
  for (const q of s.scritte) {
    if (q.x < x0 || q.x > x1) continue;
    c.globalAlpha = q.opacita;
    c.font = q.font;
    (c as any).fontStretch = q.stretta ? 'condensed' : 'normal';
    c.fillStyle = q.colore;
    c.fillText(q.t, q.x, q.y);
  }
}

// ------------------------------------------------------------------ insieme

/** Rende leggero il disegno dentro la tela di `pz`: nella tela deve esserci anche <canvas className="ab-lontano">.
 *  `dipende`: ciò da cui dipende il disegno (quando cambia si riguarda che cosa c'è dentro). */
export function useVeloce(pz: PanZoom, dipende: unknown[]) {
  const stato = useRef({ cose: [] as Cosa[], area: null as Box | null, scena: null as Scena | null, attesa: 0 });
  const aggiorna = useRef((_t: Vista): boolean => false);
  aggiorna.current = (t: Vista) => {
    const el = pz.ref.current, svg = el?.querySelector(':scope > svg'), tela = el?.querySelector(':scope > canvas') as HTMLCanvasElement | null;
    if (!el || !svg || !tela) return false;
    const s = stato.current, w = el.clientWidth, h = el.clientHeight;
    window.clearTimeout(s.attesa);
    if (t.k < LONTANO) {
      s.scena ??= scenaDi(s.cose);
      svg.setAttribute('data-lontano', '');
      tela.style.visibility = 'visible';
      // mentre ci si muove solo forme e linee; appena fermi anche le scritte, come nel disegno vero
      dipingi(tela, s.scena, t, w, h, false);
      s.attesa = window.setTimeout(() => dipingi(tela, s.scena!, t, w, h, true), 180);
      return true;
    }
    svg.removeAttribute('data-lontano');
    tela.style.visibility = 'hidden';
    const x0 = -t.x / t.k, y0 = -t.y / t.k, vw = w / t.k, vh = h / t.k, a = s.area;
    // si rifà la scelta solo quando lo schermo esce dalla zona già pronta (o si è ingrandito molto)
    if (a && x0 >= a[0] && y0 >= a[1] && x0 + vw <= a[2] && y0 + vh <= a[3] && a[2] - a[0] < vw * 4) return false;
    const z: Box = [x0 - vw / 2, y0 - vh / 2, x0 + vw * 1.5, y0 + vh * 1.5];
    s.area = z;
    for (const c of s.cose) {
      const b = c.box, fuori = b[2] < z[0] || b[0] > z[2] || b[3] < z[1] || b[1] > z[3];
      if (fuori === c.fuori) continue;
      c.fuori = fuori;
      if (fuori) c.el.setAttribute('data-fuori', ''); else c.el.removeAttribute('data-fuori');
    }
    return false;
  };
  useLayoutEffect(() => pz.ascolta((t) => aggiorna.current(t)), []);
  // quando il disegno cambia le cose dentro sono altre
  useLayoutEffect(() => {
    const g = pz.ref.current?.querySelector(':scope > svg > g');
    const s = stato.current;
    s.cose = g ? Array.from(g.querySelectorAll('g.ab-n, path'), (el) => ({ el, box: riquadroDi(el), fuori: el.hasAttribute('data-fuori') })) : [];
    s.area = null;
    s.scena = null;
    if (!g) return;
    aggiorna.current(pz.t);
    // la tela per la vista da lontano si prepara con calma, così il primo rimpicciolimento non si inceppa
    const prepara = window.setTimeout(() => { s.scena ??= scenaDi(s.cose); }, 400);
    return () => window.clearTimeout(prepara);
  }, dipende);
  useLayoutEffect(() => () => window.clearTimeout(stato.current.attesa), []);
}
