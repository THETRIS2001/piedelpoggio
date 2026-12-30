// L'albero intero disegnato su una tela (canvas): migliaia di persone senza un solo elemento nella pagina.
// Mentre ci si muove si sposta e si ingrandisce l'immagine già disegnata (lo fa la scheda grafica, senza ridisegnare);
// appena fermi si ridisegna nitida, e solo quello che sta nello schermo e un po' intorno.
// Le stesse forme servono per il PDF, che così è pronto senza leggere niente dalla pagina.

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Grafo } from '../../lib/albero/grafo';
import type { PanZoom, Vista } from './ui';
import { PAD, W, H, righeCella, lungoTarga, type Nodo } from './disegno';
import { NOMI_CARATTERI, carattereDi, lettoreColori, percorso, type Carattere, type Colore, type Forma, type Tratto } from './pdf';

export type Linea = { d: string; classe: string; colore?: string };
type Box = [number, number, number, number]; // x0, y0, x1, y1

type Penna = { fondo: Colore | null; tratto: Tratto | null };
/** Le linee con lo stesso tratto, da disegnare insieme. `forte`: il percorso in evidenza, che si deve vedere anche da lontano. */
type Fascio = { tratto: Tratto; forte: boolean; linee: { op: (string | number)[]; box: Box }[] };
type Scritta = { t: string; x: number; y: number; corpo: number; carattere: Carattere; colore: Colore; destra: boolean };
/** Nell'albero a cerchio: un punto e il nome lungo il raggio. Le scritte sono nelle coordinate girate, con il punto in 0,0. */
type Girata = { cx: number; cy: number; ang: number; r: number; da: number; a: number; alto: number; punto: Colore; /** il fondo della targa di chi è in evidenza */ targa: Colore | null; bordo: Tratto | null; testi: { t: string; x: number; y: number; corpo: number; largo: number; carattere: Carattere; colore: Colore }[] };
type Persona = { id: string | null; x: number; y: number; w: number; h: number; r: number; penna: Penna; testi: Scritta[]; girata?: Girata; /** riquadro ad arco: il contorno e le lettere girate */ curva?: { op: (string | number)[]; lettere: (Scritta & { ang: number; largo: number })[] } };
export type Scena = { fasci: Fascio[]; persone: Persona[]; tondo: boolean };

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
    return { ...riquadro, opaco: o, testi: { nm: testo('nm'), an: testo('an'), co: testo('co'), rp: testo('rp') } };
  }
  return {
    /** Un colore del foglio di stile, con l'opacità di chi lo usa. */
    colore: (c: string, o: number): Colore => ({ ...(colore(c) ?? { r: 0, g: 0, b: 0, a: 1 }), a: o }),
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

type Disegnato = { hr: number; archi: Linea[]; evid: Linea[]; spente: boolean; nodi: Nodo[]; g: Grafo };

function scenaDi(dentro: Element, x: Disegnato): Scena {
  const stili = campioni(dentro);
  const fasci = new Map<string, Fascio>();
  const metti = (l: Linea, gruppo: string, forte: boolean) => {
    const tratto = stili.linea(l, gruppo);
    if (!tratto) return;
    const c = tratto.colore, chiave = `${gruppo}|${c.r},${c.g},${c.b},${c.a}|${tratto.spessore}|${tratto.tratteggio}`;
    let f = fasci.get(chiave);
    if (!f) fasci.set(chiave, (f = { tratto, forte, linee: [] }));
    f.linee.push(linea(l.d));
  };
  for (const l of x.archi) metti(l, `ab-archi${x.spente ? ' spento' : ''}`, false);
  for (const l of x.evid) metti(l, 'ab-archi', true);
  const persone = x.nodi.filter((n) => n.p).map((n): Persona => {
    if (n.tondo) {
      const o = n.tondo;
      const s = stili.persona(`ab-n tondo${n.centro ? ' centro' : ''}${n.ramo ? ' ramo' : ''}${n.spento ? ' spento' : ''}`);
      const co = Math.cos(o.ang), si = Math.sin(o.ang), [da, a] = lungoTarga(o, n.centro), m = o.alto / 2 + 2;
      const px = [n.x + da * co, n.x + a * co], py = [n.y + da * si, n.y + a * si];
      return {
        id: n.id, x: Math.min(...px) - m, y: Math.min(...py) - m, w: Math.abs(px[1] - px[0]) + 2 * m, h: Math.abs(py[1] - py[0]) + 2 * m, r: 0, penna: s.penna, testi: [],
        girata: {
          cx: n.x, cy: n.y, ang: o.ang, r: o.r, da, a, alto: o.alto,
          punto: n.centro || !o.c ? { ...s.penna.fondo!, a: s.opaco } : stili.colore(o.c, s.opaco), targa: n.centro ? s.penna.fondo : null, bordo: n.ramo ? s.penna.tratto : null,
          testi: o.righe.map((r) => { const t = s.testi[r.cls]; return { t: r.cls === 'nm' ? r.t.toUpperCase() : r.t, x: r.x, y: r.y, corpo: r.corpo, largo: r.w, carattere: t.carattere, colore: t.colore }; }),
        },
      };
    }
    const classe = `ab-n${n.curva ? ' curvo' : ''}${n.centro ? ' centro' : ''}${n.ramo ? ' ramo' : ''}${n.spento ? ' spento' : ''}${n.ripetuto ? ' rip' : ''}`;
    const s = stili.persona(classe);
    if (n.curva) {
      const l = linea(n.curva.d);
      return {
        id: n.id, x: l.box[0], y: l.box[1], w: l.box[2] - l.box[0], h: l.box[3] - l.box[1], r: 0, penna: s.penna, testi: [],
        curva: { op: l.op, lettere: n.curva.lettere.map((q) => { const t = s.testi[q.cls]; return { t: q.t, x: q.x, y: q.y, ang: q.ang, largo: q.w, corpo: t.corpo, carattere: t.carattere, colore: t.colore, destra: false }; }) },
      };
    }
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
  return { fasci: [...fasci.values()], persone, tondo: persone.some((p) => p.girata) };
}

/** La scena come forme del PDF, con il rettangolo di tutto il disegno. */
export function formeDi(s: Scena): { forme: Forma[]; vx: number; vy: number; vw: number; vh: number } {
  const forme: Forma[] = [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const tieni = (b: Box) => { x0 = Math.min(x0, b[0]); y0 = Math.min(y0, b[1]); x1 = Math.max(x1, b[2]); y1 = Math.max(y1, b[3]); };
  for (const f of s.fasci) for (const l of f.linee) { forme.push({ t: 'percorso', op: l.op, fondo: null, tratto: f.tratto }); tieni(l.box); }
  for (const p of s.persone) {
    const o = p.girata;
    if (o) {
      const co = Math.cos(o.ang), si = Math.sin(o.ang), P = (u: number, v: number): [number, number] => [o.cx + u * co - v * si, o.cy + u * si + v * co];
      if (o.targa || o.bordo) forme.push({ t: 'percorso', op: ['M', ...P(o.da, -o.alto / 2), 'L', ...P(o.a, -o.alto / 2), 'L', ...P(o.a, o.alto / 2), 'L', ...P(o.da, o.alto / 2), 'Z'], fondo: o.targa, tratto: o.targa ? null : o.bordo });
      forme.push({ t: 'cerchio', x: o.cx, y: o.cy, r: o.r, fondo: o.targa ? o.testi[0]?.colore ?? o.punto : o.punto, tratto: null });
      for (const t of o.testi) { const [x, y] = P(t.x, t.y); forme.push({ t: 'testo', testo: t.t, x, y, largo: t.largo, corpo: t.corpo, angolo: (o.ang * 180) / Math.PI, carattere: t.carattere, colore: t.colore }); }
      tieni([p.x, p.y, p.x + p.w, p.y + p.h]);
      continue;
    }
    if (p.curva) {
      forme.push({ t: 'percorso', op: p.curva.op, ...p.penna });
      for (const t of p.curva.lettere) if (t.t !== ' ') forme.push({ t: 'testo', testo: t.t, x: t.x, y: t.y, largo: t.largo, corpo: t.corpo, angolo: (t.ang * 180) / Math.PI, carattere: t.carattere, colore: t.colore });
      tieni([p.x, p.y, p.x + p.w, p.y + p.h]);
      continue;
    }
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
function traccia(c: CanvasRenderingContext2D, op: (string | number)[]) {
  const o = op as any[];
  for (let i = 0; i < o.length;) {
    const k = o[i++];
    if (k === 'M') { c.moveTo(o[i], o[i + 1]); i += 2; }
    else if (k === 'L') { c.lineTo(o[i], o[i + 1]); i += 2; }
    else if (k === 'C') { c.bezierCurveTo(o[i], o[i + 1], o[i + 2], o[i + 3], o[i + 4], o[i + 5]); i += 6; }
    else c.closePath();
  }
}
let prova: CanvasRenderingContext2D | null = null;
/** Se un punto cade dentro un riquadro ad arco: il rettangolo che lo contiene coprirebbe anche i vicini. */
function dentroLaForma(op: (string | number)[], x: number, y: number) {
  prova ??= document.createElement('canvas').getContext('2d');
  if (!prova) return true;
  prova.beginPath();
  traccia(prova, op);
  return prova.isPointInPath(x, y);
}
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
  // tutto il paese a cerchio visto da lontano: migliaia di linee sottili coprirebbero le persone, allora si schiariscono
  const chiare = s.tondo ? Math.max(s.persone.length > 2000 ? 0.2 : 0.65, Math.min(1, t.k / 0.3)) : 1;
  // da molto lontano linee e riquadri sarebbero più sottili di un punto dello schermo e sbiadirebbero fino a sparire
  // (ai lati, dove sono pochi): hanno uno spessore minimo

  for (const f of s.fasci) {
    const s = f.tratto;
    c.beginPath();
    for (const l of f.linee) {
      if (fuori(l.box)) continue;
      traccia(c, l.op);
    }
    c.globalAlpha = f.forte ? 1 : chiare;
    c.strokeStyle = rgba(s.colore); c.lineWidth = Math.max(s.spessore, (f.forte ? 1.3 : 0.3) / t.k); c.lineCap = s.punta as CanvasLineCap;
    c.setLineDash(s.tratteggio);
    c.stroke();
  }

  c.globalAlpha = 1;
  const inVista = s.persone.filter((p) => !(p.x + p.w < x0 || p.x > x1 || p.y + p.h < y0 || p.y > y1));
  const visibili = inVista.filter((p) => !p.girata), girate = inVista.flatMap((p) => (p.girata ? [p.girata] : []));
  if (girate.length) dipingiGirate(c, girate, t, dpr, mx, my);
  // i riquadri, raccolti per stile
  const perStile = new Map<Penna, Persona[]>();
  for (const p of visibili) { let l = perStile.get(p.penna); if (!l) perStile.set(p.penna, (l = [])); l.push(p); }
  const tondi = t.k > 0.25 && !!c.roundRect;
  for (const [penna, lista] of perStile) {
    c.beginPath();
    for (const p of lista) if (p.curva) traccia(c, p.curva.op); else if (tondi) c.roundRect(p.x, p.y, p.w, p.h, p.r); else c.rect(p.x, p.y, p.w, p.h);
    if (penna.fondo) { c.fillStyle = rgba(penna.fondo); c.fill(); }
    if (penna.tratto) { c.strokeStyle = rgba(penna.tratto.colore); c.lineWidth = Math.max(penna.tratto.spessore, 0.35 / t.k); c.setLineDash(penna.tratto.tratteggio); c.stroke(); }
  }
  c.setLineDash([]);
  // le scritte, solo quando sono grandi abbastanza da leggersi; negli alberi piccoli anche minuscole, se no i
  // riquadri visti per intero sul telefono sembrano vuoti
  const minimo = s.persone.length > 300 ? 2.5 : 0.8;
  let font = '', colore: Colore | null = null;
  for (const p of visibili) {
    for (const q of p.testi) {
      if (q.corpo * t.k < minimo) continue;
      const f = `${q.corpo}px alb-${q.carattere}, sans-serif`;
      if (f !== font) c.font = font = f;
      if (q.colore !== colore) { colore = q.colore; c.fillStyle = rgba(colore); }
      if (q.destra) { c.textAlign = 'right'; c.fillText(q.t, q.x, q.y); c.textAlign = 'left'; }
      else c.fillText(q.t, q.x, q.y);
    }
    if (!p.curva) continue;
    for (const q of p.curva.lettere) {
      if (q.corpo * t.k < minimo || q.t === ' ') continue;
      const f = `${q.corpo}px alb-${q.carattere}, sans-serif`, co = Math.cos(q.ang) * t.k * dpr, si = Math.sin(q.ang) * t.k * dpr;
      if (f !== font) c.font = font = f;
      if (q.colore !== colore) { colore = q.colore; c.fillStyle = rgba(colore); }
      c.setTransform(co, si, -si, co, dpr * (q.x * t.k + t.x + mx), dpr * (q.y * t.k + t.y + my));
      c.fillText(q.t, 0, 0);
    }
    c.setTransform(dpr * t.k, 0, 0, dpr * t.k, dpr * (t.x + mx), dpr * (t.y + my));
  }
}

/** I punti e i nomi dell'albero a cerchio. */
function dipingiGirate(c: CanvasRenderingContext2D, girate: Girata[], t: Vista, dpr: number, mx: number, my: number) {
  // i punti, raccolti per colore; da lontano non diventano mai più piccoli di così, se no il cerchio sparirebbe
  const perColore = new Map<string, Girata[]>();
  for (const o of girate) if (!o.targa) { const k = rgba(o.punto); let l = perColore.get(k); if (!l) perColore.set(k, (l = [])); l.push(o); }
  for (const [colore, lista] of perColore) {
    c.beginPath();
    for (const o of lista) { const r = Math.max(o.r, 1.05 / t.k); c.moveTo(o.cx + r, o.cy); c.arc(o.cx, o.cy, r, 0, 2 * Math.PI); }
    c.fillStyle = colore; c.fill();
  }
  const gira = (o: Girata) => { const co = Math.cos(o.ang) * t.k * dpr, si = Math.sin(o.ang) * t.k * dpr; c.setTransform(co, si, -si, co, dpr * (o.cx * t.k + t.x + mx), dpr * (o.cy * t.k + t.y + my)); };
  let font = '', colore: Colore | null = null;
  for (const o of girate) {
    const leggibile = (o.testi[0]?.corpo ?? 0) * t.k >= 3;
    if (!leggibile && !o.targa && !o.bordo) continue;
    gira(o);
    if (o.targa || o.bordo) {
      c.beginPath();
      // da lontano la targa di chi è in evidenza è un punto grande, che si trova subito
      if (leggibile) c.rect(o.da, -o.alto / 2, o.a - o.da, o.alto); else c.arc(0, 0, Math.max(o.r, (o.targa ? 6 : 2.2) / t.k), 0, 2 * Math.PI);
      if (o.targa) { c.fillStyle = rgba(o.targa); c.fill(); if (!leggibile) { c.strokeStyle = '#fff'; c.lineWidth = 2 / t.k; c.stroke(); } }
      else if (o.bordo) { c.strokeStyle = rgba(o.bordo.colore); c.lineWidth = Math.max(o.bordo.spessore * 0.6, 0.9 / t.k); c.stroke(); }
      colore = null;
      if (!leggibile) continue;
      if (o.targa) { c.beginPath(); c.arc(0, 0, o.r, 0, 2 * Math.PI); c.fillStyle = rgba(o.testi[0]?.colore ?? o.punto); c.fill(); }
    }
    for (const q of o.testi) {
      const f = `${q.corpo}px alb-${q.carattere}, sans-serif`;
      if (f !== font) c.font = font = f;
      if (q.colore !== colore) { colore = q.colore; c.fillStyle = rgba(colore); }
      c.fillText(q.t, q.x, q.y);
    }
  }
  c.setTransform(dpr * t.k, 0, 0, dpr * t.k, dpr * (t.x + mx), dpr * (t.y + my));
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
      // a cerchio: il nome toccato, o se no il punto più vicino al dito
      let vicino: string | null = null, dist = 14 / t.k;
      for (const p of s.persone) {
        const o = p.girata;
        if (!o) continue;
        const dx = x - o.cx, dy = y - o.cy, u = dx * Math.cos(o.ang) + dy * Math.sin(o.ang), v = dy * Math.cos(o.ang) - dx * Math.sin(o.ang);
        if (u >= o.da && u <= o.a && Math.abs(v) <= o.alto / 2) return p.id;
        const q = Math.hypot(dx, dy);
        if (q < dist) { dist = q; vicino = p.id; }
      }
      if (vicino) return vicino;
      return s.persone.find((p) => !p.girata && x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h && (!p.curva || dentroLaForma(p.curva.op, x, y)))?.id ?? null;
    },
    /** Le forme per il PDF: del disegno mostrato, o di un altro disegno delle stesse persone. */
    forme: (altro?: Disegnato) => formeDi((altro && pz.ref.current ? scenaDi(pz.ref.current, altro) : stato.current.scena) ?? { fasci: [], persone: [], tondo: false }),
  };
}
