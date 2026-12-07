// PDF veri da scaricare, SEMPRE su un unico foglio: il foglio prende la misura del contenuto
// (si ingrandisce sullo schermo senza perdere nitidezza; in stampa qualsiasi stampante lo adatta al foglio).
// La libreria si carica solo quando si preme "Scarica PDF".

import type { Grafo } from '../../lib/albero/grafo';
import { nomeCompleto, anni } from '../../lib/albero/grafo';
import type { Nodo } from './disegno';
import { W, H } from './disegno';
import { coloreCognome } from './ui';
import type { Ramo } from './calcoloRami';

const MAX_MM = 5000; // limite di misura di una pagina PDF (circa 5 metri)

function rgb(colore: string): [number, number, number] {
  const m = /hsl\((\d+)\s+(\d+)%\s+(\d+)%\)/.exec(colore);
  if (!m) return [120, 120, 120];
  const h = Number(m[1]) / 360, s = Number(m[2]) / 100, l = Number(m[3]) / 100;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = (t: number) => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  return [Math.round(f(h + 1 / 3) * 255), Math.round(f(h) * 255), Math.round(f(h - 1 / 3) * 255)];
}

function nomeFile(titolo: string) {
  const base = titolo.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${base || 'albero'}-${new Date().toISOString().slice(0, 10)}.pdf`;
}

const PIE = () => `Albero genealogico di Piedelpoggio · piedelpoggio.org/info/albero · ${new Date().toLocaleDateString('it-IT')}`;

type DisegnoPdf = { nodi: Nodo[]; archi: (string | { d: string; c?: string })[]; coppie?: string[]; rimandi?: { x: number; y: number; testo: string; c: string; centrato?: boolean }[]; minX: number; maxX: number; minY: number; maxY: number };

export async function pdfAlbero(d: DisegnoPdf, g: Grafo, titolo: string) {
  (await creaPdfAlbero(d, g, titolo)).save(nomeFile(titolo));
}

/** L'albero disegnato (nodi + linee fatte solo di M/V/H) su un unico foglio su misura. */
export async function creaPdfAlbero(d: DisegnoPdf, g: Grafo, titolo: string) {
  const { jsPDF } = await import('jspdf');
  const larg = d.maxX - d.minX, alt = d.maxY - d.minY;
  const MARG = 12, TESTA = 22, PIEDE = 8;
  let k = 0.3; // 1 punto del disegno = 0,3 mm: riquadri larghi circa 5,5 cm, scritte ben leggibili
  if (larg * k + 2 * MARG > MAX_MM) k = (MAX_MM - 2 * MARG) / larg;
  if (alt * k + 2 * MARG + TESTA + PIEDE > MAX_MM) k = Math.min(k, (MAX_MM - 2 * MARG - TESTA - PIEDE) / alt);
  const pw = Math.max(297, larg * k + 2 * MARG), ph = Math.max(210, alt * k + 2 * MARG + TESTA + PIEDE);
  const doc = new jsPDF({ unit: 'mm', format: [pw, ph], orientation: pw >= ph ? 'landscape' : 'portrait', compress: true });
  const ox = MARG + (pw - 2 * MARG - larg * k) / 2, oy = MARG + TESTA;
  const X = (x: number) => ox + (x - d.minX) * k, Y = (y: number) => oy + (y - d.minY) * k;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(Math.min(60, Math.max(18, pw / 25)));
  doc.setTextColor(16, 36, 23);
  doc.text(titolo.toUpperCase(), MARG, MARG + 10);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(110, 110, 110);
  doc.text(PIE(), MARG, ph - MARG / 2);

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
  for (const a of d.archi) {
    if (typeof a === 'string' || !a.c) linee(typeof a === 'string' ? a : a.d, Math.max(0.15, 1.6 * k), 120);
    else linee(a.d, Math.max(0.2, 2 * k), a.c);
  }
  for (const c of d.coppie || []) linee(c, Math.max(0.25, 2.6 * k), 50);

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(Math.max(2, 12 * k * 2.2));
  for (const r of d.rimandi || []) {
    const n = parseInt(r.c.slice(1), 16);
    doc.setTextColor((n >> 16) & 255, (n >> 8) & 255, n & 255);
    doc.text(r.testo.replace(/[↑↓↘]/g, '').trim(), X(r.x), Y(r.y), r.centrato ? { align: 'center' } : undefined);
  }
  const fsNome = Math.max(2.5, 15 * k * 2.2), fsAnni = Math.max(2, 12 * k * 2.2);
  for (const n of d.nodi) {
    if (n.aggiungi || !n.p) continue;
    const x = X(n.x - W / 2), y = Y(n.y - H / 2), w = W * k, h = H * k;
    const centro = !!n.centro;
    doc.setDrawColor(180, 180, 180);
    doc.setLineWidth(Math.max(0.1, k * 0.8));
    if (centro) doc.setFillColor(16, 36, 23); else doc.setFillColor(255, 255, 255);
    doc.rect(x, y, w, h, 'FD');
    const [r, gg, b] = rgb(coloreCognome(n.p.cognome));
    doc.setFillColor(r, gg, b);
    doc.rect(x + 12 * k, y + h - 6 * k, w - 24 * k, 3 * k, 'F');
    doc.setTextColor(centro ? 255 : 16, centro ? 255 : 36, centro ? 255 : 23);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(fsNome);
    const righe = doc.splitTextToSize(nomeCompleto(n.p).toUpperCase(), w - 22 * k).slice(0, 2);
    doc.text(righe, x + 11 * k, y + 22 * k, { baseline: 'alphabetic', lineHeightFactor: 1.05 });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(fsAnni);
    const an = anni(n.p, g);
    if (an) doc.text(an, x + 11 * k, y + (righe.length > 1 ? 58 : 46) * k);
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
      for (const c of r.coniugi) { const s = g.get(c); if (s) testo += `   sp. ${nomeCompleto(s)}${anni(s, g) ? ' (' + anni(s, g) + ')' : ''}`; }
      if (r.rimando) testo += `   (vedi n. ${r.rimando})`;
      prova.setFontSize(9.2);
      pezzi.push({ tipo: 'riga', num: r.num, righe: prova.splitTextToSize(testo, PW - 2 * M - rientro - NUM), livello: r.livello, rimando: !!r.rimando });
    }
  }
  let RIGA = 5.4, TESTA_RAMO = 13;
  const altezza = () => M + 14 + pezzi.reduce((s, x) => s + (x.tipo === 'ramo' ? TESTA_RAMO : x.righe.length * RIGA), 0) + 14;
  const scala = Math.min(1, MAX_MM / altezza());
  RIGA *= scala; TESTA_RAMO *= scala;
  const PH = Math.max(297, altezza());
  const doc = new jsPDF({ unit: 'mm', format: [PW, PH], orientation: 'portrait', compress: true });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.setTextColor(16, 36, 23);
  doc.text(titolo.toUpperCase(), M, M + 6);
  let y = M + 14;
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
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(120, 120, 120);
  doc.text(PIE(), M, PH - 8);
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
  const MARG = 12, TESTA = 22, PIEDE = 8;
  let k = 0.3;
  if (vw * k + 2 * MARG > MAX_MM) k = (MAX_MM - 2 * MARG) / vw;
  if (vh * k + 2 * MARG + TESTA + PIEDE > MAX_MM) k = Math.min(k, (MAX_MM - 2 * MARG - TESTA - PIEDE) / vh);
  const w = vw * k, h = vh * k;
  const pw = Math.max(297, w + 2 * MARG), ph = Math.max(210, h + 2 * MARG + TESTA + PIEDE);
  const doc = new jsPDF({ unit: 'mm', format: [pw, ph], orientation: pw >= ph ? 'landscape' : 'portrait', compress: true });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(Math.min(60, Math.max(18, pw / 25)));
  doc.setTextColor(16, 36, 23);
  doc.text(titolo.toUpperCase(), MARG, MARG + 10);
  doc.addImage(canvas.toDataURL('image/png'), 'PNG', (pw - w) / 2, MARG + TESTA, w, h, undefined, 'FAST');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(110, 110, 110);
  doc.text(PIE(), MARG, ph - MARG / 2);
  doc.save(nomeFile(titolo));
}
