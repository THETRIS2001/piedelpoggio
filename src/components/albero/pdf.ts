// PDF veri da scaricare, SEMPRE su un unico foglio: il foglio prende la misura del contenuto
// (si ingrandisce sullo schermo senza perdere nitidezza; in stampa qualsiasi stampante lo adatta al foglio).
// La libreria si carica solo quando si preme "Scarica PDF".

import type { Grafo } from '../../lib/albero/grafo';
import { nomeCompleto, anni } from '../../lib/albero/grafo';
import type { Nodo } from './disegno';
import { H, PAD, cella } from './disegno';
import type { Ramo } from './calcoloRami';

// lato massimo del foglio: un A0 (119 cm). Fogli più grandi i telefoni non riescono a disegnarli e li tagliano;
// il disegno è vettoriale, quindi resta nitido anche ingrandendo con le dita
const MAX_MM = 1189;

function nomeFile(titolo: string) {
  const base = titolo.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${base || 'albero'}-${new Date().toISOString().slice(0, 10)}.pdf`;
}

type DisegnoPdf = { nodi: Nodo[]; archi: (string | { d: string; c?: string })[]; coppie?: string[]; minX: number; maxX: number; minY: number; maxY: number };

export async function pdfAlbero(d: DisegnoPdf, g: Grafo, titolo: string) {
  (await creaPdfAlbero(d, g, titolo)).save(nomeFile(titolo));
}

/** L'albero disegnato (nodi + linee fatte solo di M/V/H) su un unico foglio grande quanto il disegno. */
export async function creaPdfAlbero(d: DisegnoPdf, g: Grafo, titolo: string) {
  const { jsPDF } = await import('jspdf');
  const larg = d.maxX - d.minX, alt = d.maxY - d.minY;
  const MARG = 4; // il disegno ha già il suo margine
  let k = 0.3; // 1 punto del disegno = 0,3 mm: riquadri larghi circa 5,5 cm, scritte ben leggibili
  if (larg * k + 2 * MARG > MAX_MM) k = (MAX_MM - 2 * MARG) / larg;
  if (alt * k + 2 * MARG > MAX_MM) k = Math.min(k, (MAX_MM - 2 * MARG) / alt);
  const pw = larg * k + 2 * MARG, ph = alt * k + 2 * MARG;
  const doc = new jsPDF({ unit: 'mm', format: [pw, ph], orientation: pw >= ph ? 'landscape' : 'portrait', compress: true });
  doc.setProperties({ title: titolo });
  const X = (x: number) => MARG + (x - d.minX) * k, Y = (y: number) => MARG + (y - d.minY) * k;

  const linee = (dd: string, spessore: number, colore: number | string) => {
    if (typeof colore === 'string') { const n = parseInt(colore.slice(1), 16); doc.setDrawColor((n >> 16) & 255, (n >> 8) & 255, n & 255); }
    else doc.setDrawColor(colore, colore, colore);
    doc.setLineWidth(spessore);
    let cx = 0, cy = 0;
    for (const m of dd.matchAll(/([MVH])\s*(-?[\d.]+)(?:,(-?[\d.]+))?/g)) {
      const [, c, a, b] = m;
      if (c === 'M') { cx = Number(a); cy = Number(b); continue; }
      const nx = c === 'H' ? Number(a) : cx, ny = c === 'V' ? Number(a) : cy;
      doc.line(X(cx), Y(cy), X(nx), Y(ny));
      cx = nx; cy = ny;
    }
  };
  for (const a of d.archi) linee(typeof a === 'string' ? a : a.d, Math.max(0.15, 2 * k), typeof a !== 'string' && a.c ? a.c : 95);
  for (const c of d.coppie || []) linee(c, Math.max(0.25, 2.6 * k), 50);

  // stesse celle del sito: ognuna grande quanto le sue scritte, con lo stesso margine; se una riga in Helvetica
  // non ci sta, si rimpicciolisce solo quella
  const corpo = { nm: Math.max(2.5, 15 * k * 2.2), an: Math.max(2, 12 * k * 2.2), co: Math.max(1.8, 10.5 * k * 2.2) };
  for (const n of d.nodi) {
    if (n.aggiungi || !n.p) continue;
    const c = cella(n.p, g, n.coniuge);
    const cw = n.w ?? c.w, ch = n.h ?? c.h;
    const x = X(n.x - cw / 2), y = Y(n.y - H / 2), w = cw * k, h = ch * k;
    const centro = !!n.centro;
    doc.setDrawColor(180, 180, 180);
    doc.setLineWidth(Math.max(0.1, k * 0.8));
    if (centro) doc.setFillColor(16, 36, 23); else doc.setFillColor(255, 255, 255);
    doc.rect(x, y, w, h, 'FD');
    doc.setTextColor(centro ? 255 : 16, centro ? 255 : 36, centro ? 255 : 23);
    for (const r of c.righe) {
      doc.setFont('helvetica', r.cls === 'nm' ? 'bold' : r.cls === 'co' ? 'italic' : 'normal');
      const t = r.cls === 'nm' ? r.t.toUpperCase() : r.t;
      doc.setFontSize(corpo[r.cls]);
      const largo = doc.getTextWidth(t), posto = w - 2 * PAD * k;
      if (largo > posto) doc.setFontSize(corpo[r.cls] * posto / largo);
      doc.text(t, x + PAD * k, y + r.y * k);
    }
  }
  return doc;
}

export async function pdfRami(rami: Ramo[], g: Grafo, titolo: string) {
  (await creaPdfRami(rami, g, titolo)).save(nomeFile(titolo));
}

/** L'elenco a rami su un unico foglio lungo quanto serve. */
export async function creaPdfRami(rami: Ramo[], g: Grafo, titolo: string) {
  const { jsPDF } = await import('jspdf');
  const PW = 210, M = 16, RIENTRO = 4.5, NUM = 16;
  // prima si preparano le righe, per sapere quanto deve essere lungo il foglio
  const prova = new jsPDF({ unit: 'mm', format: 'a4' });
  type Pezzo = { tipo: 'ramo'; testo: string } | { tipo: 'riga'; num: string; righe: string[]; livello: number; rimando: boolean };
  const pezzi: Pezzo[] = [];
  for (const ramo of rami) {
    pezzi.push({ tipo: 'ramo', testo: ramo.titolo });
    for (const r of ramo.righe) {
      const p = g.get(r.id);
      if (!p) continue;
      const rientro = Math.min(r.livello, 12) * RIENTRO;
      let testo = `${nomeCompleto(p).toUpperCase()}${anni(p, g) ? '  ' + anni(p, g) : ''}`;
      for (const c of r.coniugi) { const s = g.get(c); if (s) testo += `   ${p.sesso === 'F' ? 'sposata con' : 'sposato con'} ${nomeCompleto(s)}${anni(s, g) ? ' (' + anni(s, g) + ')' : ''}`; }
      if (r.rimando) testo += `   (vedi numero ${r.rimando})`;
      prova.setFontSize(9.2);
      pezzi.push({ tipo: 'riga', num: r.num, righe: prova.splitTextToSize(testo, PW - 2 * M - rientro - NUM), livello: r.livello, rimando: !!r.rimando });
    }
  }
  let RIGA = 5.4, TESTA_RAMO = 13;
  const altezza = () => M + pezzi.reduce((s, x) => s + (x.tipo === 'ramo' ? TESTA_RAMO : x.righe.length * RIGA), 0) + M / 2;
  const scala = Math.min(1, MAX_MM / altezza());
  RIGA *= scala; TESTA_RAMO *= scala;
  const PH = altezza();
  const doc = new jsPDF({ unit: 'mm', format: [PW, PH], orientation: 'portrait', compress: true });
  doc.setProperties({ title: titolo });
  let y = M;
  for (const x of pezzi) {
    if (x.tipo === 'ramo') {
      y += 4 * scala;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12 * scala);
      doc.setTextColor(16, 36, 23);
      doc.text(x.testo, M, y);
      y += 2 * scala;
      doc.setDrawColor(150, 150, 150);
      doc.setLineWidth(0.2);
      doc.line(M, y, PW - M, y);
      y += TESTA_RAMO - 6 * scala;
      continue;
    }
    const rientro = Math.min(x.livello, 12) * RIENTRO;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(120, 120, 120);
    doc.setFontSize(7.5 * scala);
    doc.text(x.num, M + rientro, y);
    doc.setFontSize(9.2 * scala);
    doc.setTextColor(x.rimando ? 120 : 20, x.rimando ? 120 : 30, x.rimando ? 120 : 25);
    doc.setFont('helvetica', x.livello === 0 ? 'bold' : 'normal');
    doc.text(x.righe, M + rientro + NUM, y, { lineHeightFactor: 1.35 });
    y += x.righe.length * RIGA;
  }
  return doc;
}

/**
 * Qualsiasi disegno della pagina (ventaglio, linea del tempo, mappa) su un foglio unico:
 * si copia il disegno con i suoi colori, lo si trasforma in un'immagine nitida e la si mette nel PDF.
 */
export async function pdfDaSvg(svg: SVGSVGElement, titolo: string) {
  const { jsPDF } = await import('jspdf');
  const contenuto = svg.querySelector(':scope > g[transform]') as SVGGElement | null;
  const bb = (contenuto || svg).getBBox();
  const pad = 24;
  const vx = bb.x - pad, vy = bb.y - pad, vw = bb.width + 2 * pad, vh = bb.height + 2 * pad;
  const copia = svg.cloneNode(true) as SVGSVGElement;
  const PROP = ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'opacity', 'fill-opacity', 'font-family', 'font-size', 'font-weight', 'font-style', 'font-stretch', 'text-transform', 'letter-spacing', 'text-anchor'];
  const da = [svg, ...Array.from(svg.querySelectorAll('*'))], a = [copia, ...Array.from(copia.querySelectorAll('*'))];
  da.forEach((el, i) => {
    const cs = getComputedStyle(el);
    a[i].setAttribute('style', PROP.map((p) => `${p}:${cs.getPropertyValue(p)}`).join(';'));
  });
  const cg = copia.querySelector(':scope > g[transform]');
  if (cg) cg.removeAttribute('transform');
  const scala = Math.min(4, 9000 / Math.max(vw, vh));
  copia.setAttribute('viewBox', `${vx} ${vy} ${vw} ${vh}`);
  copia.setAttribute('width', String(Math.round(vw * scala)));
  copia.setAttribute('height', String(Math.round(vh * scala)));
  copia.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copia)], { type: 'image/svg+xml' }));
  const img = await new Promise<HTMLImageElement>((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error('Disegno non convertibile')); i.src = url; });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(vw * scala); canvas.height = Math.round(vh * scala);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  URL.revokeObjectURL(url);
  const MARG = 4; // il disegno ha già il suo margine
  let k = 0.3;
  if (vw * k + 2 * MARG > MAX_MM) k = (MAX_MM - 2 * MARG) / vw;
  if (vh * k + 2 * MARG > MAX_MM) k = Math.min(k, (MAX_MM - 2 * MARG) / vh);
  const w = vw * k, h = vh * k;
  const pw = w + 2 * MARG, ph = h + 2 * MARG;
  const doc = new jsPDF({ unit: 'mm', format: [pw, ph], orientation: pw >= ph ? 'landscape' : 'portrait', compress: true });
  doc.setProperties({ title: titolo });
  doc.addImage(canvas.toDataURL('image/png'), 'PNG', MARG, MARG, w, h, undefined, 'FAST');
  doc.save(nomeFile(titolo));
}
