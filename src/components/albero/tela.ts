// L'albero intero disegnato su una tela (canvas): migliaia di persone senza un solo elemento nella pagina.
// Mentre ci si muove si sposta e si ingrandisce l'immagine già disegnata (lo fa la scheda grafica, senza ridisegnare);
// appena fermi si ridisegna nitida, e solo quello che sta nello schermo e un po' intorno.
// Le stesse forme servono per il PDF, che così è pronto senza leggere niente dalla pagina.

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Grafo } from '../../lib/albero/grafo';
import type { PanZoom, Vista } from './ui';
import { PAD, W, H, righeCella, type Nodo } from './disegno';
import { NOMI_CARATTERI, carattereDi, lettoreColori, percorso, type Carattere, type Colore, type Forma, type Tratto } from './pdf';

export type Linea = { d: string; classe: string; colore?: string };
type Box = [number, number, number, number]; // x0, y0, x1, y1

type Penna = { fondo: Colore | null; tratto: Tratto | null };
/** Le linee con lo stesso tratto, da disegnare insieme. */
type Fascio = { tratto: Tratto; linee: { op: (string | number)[]; box: Box }[] };
type Scritta = { t: string; x: number; y: number; corpo: number; carattere: Carattere; colore: Colore; destra: boolean };
type Persona = { id: string | null; x: number; y: number; w: number; h: number; r: number; penna: Penna; testi: Scritta[] };
export type Scena = { fasci: Fascio[]; persone: Persona[] };

// ------------------------------------------------------------------ caratteri

let caratteri: Promise<unknown> | null = null;
/** Le stesse copie fisse dei caratteri che finiscono nel PDF: la tela è uguale al PDF in ogni browser. */
function caricaCaratteri() {
  return (caratteri ||= Promise.all(NOMI_CARATTERI.map((n) => new FontFace(`alb-${n}`, `url(/albero/caratteri/${n}.ttf)`).load().then((f) => document.fonts.add(f)).catch(() => {}))));
}

// ------------------------------------------------------------------ gli stili, presi dal foglio di stile della pagina

/** Un campione invisibile per ogni tipo di riquadro e di linea: i colori restano quelli di albero.css. */
function campioni(dentro: Element) {
  const NS = 'http://www.w3.org/2000/svg';
  const crea = (tipo: string, classe: string, padre: Element) => { const e = document.createElementNS(NS, tipo); if (classe) e.setAttribute('class', classe); padre.appendChild(e); return e; };
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.cssText = 'position:absolute;width:0;height:0;visibility:hidden';
  dentro.appendChild(svg);
  const colore = lettoreColori();
  const num = (s: string) => parseFloat(s) || 0;
  const trasp = (s: string) => (s === '' ? 1 : num(s));
  const conOpacita = (c: Colore | null, o: number) => (c && o ? { ...c, a: c.a * o } : null);
  const penna = (cs: CSSStyleDeclaration, o: number): Penna => {
    const s = conOpacita(colore(cs.stroke), o * trasp(cs.strokeOpacity)), spessore = num(cs.strokeWidth);
    return {
      fondo: conOpacita(colore(cs.fill), o * trasp(cs.fillOpacity)),
      tratto: s && spessore ? { colore: s, spessore, tratteggio: cs.strokeDasharray === 'none' ? [] : cs.strokeDasharray.split(/[ ,]+/).map(num), punta: cs.strokeLinecap, giunto: cs.strokeLinejoin } : null,
    };
  };
  const persone = new Map<string, ReturnType<typeof persona>>(), linee = new Map<string, Tratto | null>();
  function persona(classe: string) {
    const g = crea('g', classe, svg), rect = crea('rect', 'fondo', g), csg = getComputedStyle(g), o = trasp(csg.opacity);
    const csr = getComputedStyle(rect);
    const riquadro = { penna: penna(csr, o * trasp(csr.opacity)), r: num(csr.getPropertyValue('rx')) };
    const testo = (cls: string) => {
      const cs = getComputedStyle(crea('text', cls, g));
      const c = colore(cs.fill)!;
      return { corpo: num(cs.fontSize), carattere: carattereDi(cs), colore: { ...c, a: c.a * o * trasp(cs.opacity) * trasp(cs.fillOpacity) }, maiuscole: cs.textTransform === 'uppercase' };
    };
    return { ...riquadro, testi: { nm: testo('nm'), an: testo('an'), co: testo('co'), rp: testo('rp') } };
  }
  return {
    persona(classe: string) { let s = persone.get(classe); if (!s) persone.set(classe, (s = persona(classe))); return s; },
    linea(l: Linea, gruppo: string): Tratto | null {
      const chiave = `${gruppo}|${l.classe}|${l.colore}`;
      let t = linee.get(chiave);
      if (t === undefined) {
        const p = crea('path', l.classe, crea('g', gruppo, svg)) as SVGPathElement;
        if (l.colore) p.style.stroke = l.colore;
        const cs = getComputedStyle(p);
        linee.set(chiave, (t = penna(cs, trasp(cs.opacity)).tratto));
      }
      return t;
    },
    via: () => svg.remove(),
  };
}

// ------------------------------------------------------------------ le forme

const operazioni = new Map<string, { op: (string | number)[]; box: Box }>();
/** Il «d» di una linea in comandi già pronti, con il rettangolo che occupa (una volta per linea). */
function linea(d: string) {
  let l = operazioni.get(d);
  if (!l) {
    const op = percorso(d), box: Box = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = 0; i < op.length; i++) {
      if (typeof op[i] !== 'number') continue;
      const x = op[i] as number, y = op[++i] as number;
      box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y);
    }
    if (operazioni.size > 40000) operazioni.clear();
    operazioni.set(d, (l = { op, box }));
  }
  return l;
}

type Disegnato = { hr: number; archi: Linea[]; evid: Linea[]; spente: boolean; nodi: Nodo[]; sel: string | null; g: Grafo };

function scenaDi(dentro: Element, x: Disegnato): Scena {
  const stili = campioni(dentro);
  const fasci = new Map<string, Fascio>();
  const metti = (l: Linea, gruppo: string) => {
    const tratto = stili.linea(l, gruppo);
    if (!tratto) return;
    const c = tratto.colore, chiave = `${gruppo}|${c.r},${c.g},${c.b},${c.a}|${tratto.spessore}|${tratto.tratteggio}`;
    let f = fasci.get(chiave);
    if (!f) fasci.set(chiave, (f = { tratto, linee: [] }));
    f.linee.push(linea(l.d));
  };
  for (const l of x.archi) metti(l, `ab-archi${x.spente ? ' spento' : ''}`);
  for (const l of x.evid) metti(l, 'ab-archi');
  const persone = x.nodi.filter((n) => n.p).map((n): Persona => {
    const classe = `ab-n${n.centro ? ' centro' : ''}${n.ramo ? ' ramo' : ''}${n.spento ? ' spento' : ''}${x.sel === n.id && !n.centro ? ' sel' : ''}${n.ripetuto ? ' rip' : ''}`;
    const s = stili.persona(classe);
    const righe = righeCella(n.p!, x.g, n.coniuge);
    const w = n.w ?? W, h = n.h ?? H, x0 = n.x - w / 2, y0 = n.y - (n.hr ?? x.hr) / 2;
    const testi: Scritta[] = righe.map((r) => {
      const t = s.testi[r.cls];
      return { t: t.maiuscole ? r.t.toUpperCase() : r.t, x: x0 + PAD, y: y0 + r.y, corpo: t.corpo, carattere: t.carattere, colore: t.colore, destra: false };
    });
    if (n.ripetuto) testi.push({ ...s.testi.rp, t: '↺', x: x0 + w - 8, y: y0 + 16, destra: true });
    return { id: n.id, x: x0, y: y0, w, h, r: s.r, penna: s.penna, testi };
  });
  stili.via();
  return { fasci: [...fasci.values()], persone };
}

/** La scena come forme del PDF, con il rettangolo di tutto il disegno. */
export function formeDi(s: Scena): { forme: Forma[]; vx: number; vy: number; vw: number; vh: number } {
  const forme: Forma[] = [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const tieni = (b: Box) => { x0 = Math.min(x0, b[0]); y0 = Math.min(y0, b[1]); x1 = Math.max(x1, b[2]); y1 = Math.max(y1, b[3]); };
  for (const f of s.fasci) for (const l of f.linee) { forme.push({ t: 'percorso', op: l.op, fondo: null, tratto: f.tratto }); tieni(l.box); }
  for (const p of s.persone) {
    forme.push({ t: 'riquadro', x: p.x, y: p.y, w: p.w, h: p.h, r: p.r, ...p.penna });
    for (const t of p.testi) forme.push({ t: 'testo', testo: t.t, x: t.x, y: t.y, largo: 0, corpo: t.corpo, angolo: 0, carattere: t.carattere, colore: t.colore, destra: t.destra });
    tieni([p.x, p.y, p.x + p.w, p.y + p.h]);
  }
  if (x0 > x1) x0 = y0 = x1 = y1 = 0;
  const pad = 24;
  return { forme, vx: x0 - pad, vy: y0 - pad, vw: x1 - x0 + 2 * pad, vh: y1 - y0 + 2 * pad };
}

// ------------------------------------------------------------------ il disegno sulla tela

const rgba = (c: Colore) => `rgba(${c.r},${c.g},${c.b},${c.a})`;

/** Disegna la scena vista con `t`, in una tela che sborda di `mx` e `my` punti per lato. */
function dipingi(tela: HTMLCanvasElement, s: Scena, t: Vista, w: number, h: number, mx: number, my: number, dpr: number) {
  const lw = w + 2 * mx, lh = h + 2 * my, pw = Math.round(lw * dpr), ph = Math.round(lh * dpr);
  if (tela.width !== pw || tela.height !== ph) {
    tela.width = pw; tela.height = ph;
    tela.style.width = `${lw}px`; tela.style.height = `${lh}px`;
    tela.style.left = `${-mx}px`; tela.style.top = `${-my}px`;
  }
  tela.style.transform = '';
  const c = tela.getContext('2d')!;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, pw, ph);
  c.setTransform(dpr * t.k, 0, 0, dpr * t.k, dpr * (t.x + mx), dpr * (t.y + my));
  // il pezzo di disegno che sta nella tela
  const x0 = (-mx - t.x) / t.k - 8, y0 = (-my - t.y) / t.k - 8, x1 = (w + mx - t.x) / t.k + 8, y1 = (h + my - t.y) / t.k + 8;
  const fuori = (b: Box) => b[2] < x0 || b[0] > x1 || b[3] < y0 || b[1] > y1;
  c.lineJoin = 'round';
  // da molto lontano linee e riquadri sarebbero più sottili di un punto dello schermo e sbiadirebbero fino a sparire
  // (ai lati, dove sono pochi): hanno uno spessore minimo

  for (const f of s.fasci) {
    const s = f.tratto;
    c.beginPath();
    for (const l of f.linee) {
      if (fuori(l.box)) continue;
      const o = l.op as any[];
      for (let i = 0; i < o.length;) {
        const k = o[i++];
        if (k === 'M') { c.moveTo(o[i], o[i + 1]); i += 2; }
        else if (k === 'L') { c.lineTo(o[i], o[i + 1]); i += 2; }
        else if (k === 'C') { c.bezierCurveTo(o[i], o[i + 1], o[i + 2], o[i + 3], o[i + 4], o[i + 5]); i += 6; }
        else c.closePath();
      }
    }
    c.strokeStyle = rgba(s.colore); c.lineWidth = Math.max(s.spessore, 0.3 / t.k); c.lineCap = s.punta as CanvasLineCap;
    c.setLineDash(s.tratteggio);
    c.stroke();
  }

  const visibili = s.persone.filter((p) => !(p.x + p.w < x0 || p.x > x1 || p.y + p.h < y0 || p.y > y1));
  // i riquadri, raccolti per stile
  const perStile = new Map<Penna, Persona[]>();
  for (const p of visibili) { let l = perStile.get(p.penna); if (!l) perStile.set(p.penna, (l = [])); l.push(p); }
  const tondi = t.k > 0.25 && !!c.roundRect;
  for (const [penna, lista] of perStile) {
    c.beginPath();
    for (const p of lista) if (tondi) c.roundRect(p.x, p.y, p.w, p.h, p.r); else c.rect(p.x, p.y, p.w, p.h);
    if (penna.fondo) { c.fillStyle = rgba(penna.fondo); c.fill(); }
    if (penna.tratto) { c.strokeStyle = rgba(penna.tratto.colore); c.lineWidth = Math.max(penna.tratto.spessore, 0.35 / t.k); c.setLineDash(penna.tratto.tratteggio); c.stroke(); }
  }
  c.setLineDash([]);
  // le scritte, solo quando sono grandi abbastanza da leggersi
  let font = '', colore: Colore | null = null;
  for (const p of visibili) {
    for (const q of p.testi) {
      if (q.corpo * t.k < 2.5) continue;
      const f = `${q.corpo}px alb-${q.carattere}, sans-serif`;
      if (f !== font) c.font = font = f;
      if (q.colore !== colore) { colore = q.colore; c.fillStyle = rgba(colore); }
      if (q.destra) { c.textAlign = 'right'; c.fillText(q.t, q.x, q.y); c.textAlign = 'left'; }
      else c.fillText(q.t, q.x, q.y);
    }
  }
}

// ------------------------------------------------------------------ insieme

/** La tela dell'albero dentro il riquadro di `pz` (che deve contenere <canvas className="ab-disegno">). */
export function useTela(pz: PanZoom, x: Disegnato | null, dipende: unknown[]) {
  const [pronti, setPronti] = useState(false);
  useEffect(() => { caricaCaratteri().then(() => setPronti(true)); }, []);
  const stato = useRef({ scena: null as Scena | null, resa: null as null | { t: Vista; w: number; h: number; mx: number; my: number }, costo: 0, fine: 0, ultimo: 0 });

  const disegna = (t: Vista) => {
    const el = pz.ref.current, tela = el?.querySelector<HTMLCanvasElement>(':scope > canvas.ab-disegno'), s = stato.current;
    if (!el || !tela || !s.scena) return;
    const w = el.clientWidth, h = el.clientHeight;
    if (!w || !h) return;
    // la tela sborda dal riquadro, così spostandosi c'è già il disegno; senza esagerare con la memoria (telefoni)
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const m = Math.max(0.1, Math.min(0.5, (Math.sqrt(9e6 / (w * h * dpr * dpr)) - 1) / 2));
    const mx = Math.round(w * m), my = Math.round(h * m);
    const t0 = performance.now();
    dipingi(tela, s.scena, t, w, h, mx, my, dpr);
    s.ultimo = performance.now();
    s.costo = s.ultimo - t0;
    s.resa = { t: { ...t }, w, h, mx, my };
  };

  const muovi = (t: Vista) => {
    const el = pz.ref.current, tela = el?.querySelector<HTMLCanvasElement>(':scope > canvas.ab-disegno'), s = stato.current;
    if (!el || !tela) return true;
    const r = s.resa;
    window.clearTimeout(s.fine);
    // gli alberi piccoli si rifanno a ogni fotogramma; per i grandi, mentre ci si muove, si sposta l'immagine già fatta
    if (!r || r.w !== el.clientWidth || r.h !== el.clientHeight || (s.scena?.persone.length ?? 0) < 250) { disegna(t); return true; }
    const q = t.k / r.t.k, dx = t.x - q * r.t.x, dy = t.y - q * r.t.y;
    // l'immagine non copre più lo schermo o è troppo ingrandita: si rifà anche mentre ci si muove, ma non di continuo
    const scoperto = dx - q * r.mx > 1 || dy - q * r.my > 1 || dx + q * (r.w + r.mx) < r.w - 1 || dy + q * (r.h + r.my) < r.h - 1;
    if ((scoperto || q > 2.5 || q < 0.4) && performance.now() - s.ultimo > Math.max(120, s.costo * 4)) { disegna(t); return true; }
    tela.style.transformOrigin = '0 0';
    tela.style.transform = `translate3d(${dx + r.mx - q * r.mx}px,${dy + r.my - q * r.my}px,0) scale(${q})`;
    s.fine = window.setTimeout(() => disegna(pz.t), 110);
    return true;
  };
  const sempre = useRef(muovi);
  sempre.current = muovi;

  useLayoutEffect(() => pz.ascolta((t) => sempre.current(t)), []);
  useLayoutEffect(() => {
    const s = stato.current;
    s.scena = x && pz.ref.current ? scenaDi(pz.ref.current, x) : null;
    s.resa = null;
    window.clearTimeout(s.fine);
    disegna(pz.t);
  }, [...dipende, pronti]);
  useEffect(() => () => window.clearTimeout(stato.current.fine), []);

  return {
    /** La persona sotto il punto (in coordinate della finestra), se c'è. */
    personaIn(clientX: number, clientY: number): string | null {
      const el = pz.ref.current, s = stato.current.scena;
      if (!el || !s) return null;
      const r = el.getBoundingClientRect(), t = pz.t, x = (clientX - r.left - t.x) / t.k, y = (clientY - r.top - t.y) / t.k;
      return s.persone.find((p) => x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h)?.id ?? null;
    },
    forme: () => formeDi(stato.current.scena ?? { fasci: [], persone: [] }),
  };
}
