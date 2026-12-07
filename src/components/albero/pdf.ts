// PDF da scaricare, SEMPRE su un unico foglio grande quanto il contenuto. I disegni escono identici al sito.
// La libreria si carica solo quando si preme "Scarica PDF".


// lato massimo del foglio: un A0 (119 cm). Fogli più grandi i telefoni non riescono a disegnarli e li tagliano
const MAX_MM = 1189;

function nomeFile(titolo: string) {
  const base = titolo.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${base || 'albero'}-${new Date().toISOString().slice(0, 10)}.pdf`;
}

/**
 * Qualsiasi disegno della pagina (albero, ventaglio, linea del tempo, mappa) su un foglio unico, IDENTICO al sito:
 * si copia il disegno con i suoi stili e i caratteri del sito incorporati, lo si trasforma in immagini nitide
 * (a pezzi, così anche un albero enorme resta definito) e le si mettono una accanto all'altra nel PDF.
 */
export async function pdfDaSvg(svg: SVGSVGElement, titolo: string) {
  const { jsPDF } = await import('jspdf');
  const contenuto = svg.querySelector(':scope > g[transform]') as SVGGElement | null;
  const bb = (contenuto || svg).getBBox();
  const pad = 16;
  const vx = bb.x - pad, vy = bb.y - pad, vw = bb.width + 2 * pad, vh = bb.height + 2 * pad;

  // copia con gli stili calcolati scritti dentro ogni elemento: fuori dalla pagina il disegno resta uguale
  const copia = svg.cloneNode(true) as SVGSVGElement;
  const da = [svg, ...Array.from(svg.querySelectorAll('*'))], a = [copia, ...Array.from(copia.querySelectorAll('*'))];
  const famiglie = new Set<string>();
  da.forEach((el, i) => {
    const cs = getComputedStyle(el);
    a[i].setAttribute('style', PROP.map((p) => `${p}:${cs.getPropertyValue(p)}`).join(';'));
    if (el instanceof SVGTextElement || el instanceof SVGTSpanElement) famiglie.add(cs.fontFamily.split(',')[0].replace(/["']/g, '').trim().toLowerCase());
  });
  const cg = copia.querySelector(':scope > g[transform]');
  if (cg) cg.removeAttribute('transform');
  copia.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  copia.removeAttribute('class');
  copia.setAttribute('preserveAspectRatio', 'none');
  const stile = document.createElementNS('http://www.w3.org/2000/svg', 'style');
  stile.textContent = await caratteriIncorporati(famiglie);
  copia.insertBefore(stile, copia.firstChild);
  copia.setAttribute('viewBox', '__VB__');
  copia.setAttribute('width', '__W__');
  copia.setAttribute('height', '__H__');
  const modello = new XMLSerializer().serializeToString(copia);

  // risoluzione: circa 3 punti immagine per punto del disegno, ma senza superare una memoria ragionevole
  const S = Math.min(3, Math.sqrt(60_000_000 / (vw * vh)));
  const PEZZO = 4096 / S; // lato massimo di un pezzo, in unità del disegno

  const MARG = 4; // il disegno ha già il suo margine
  let k = 0.3; // mm per unità del disegno
  if (vw * k + 2 * MARG > MAX_MM) k = (MAX_MM - 2 * MARG) / vw;
  if (vh * k + 2 * MARG > MAX_MM) k = Math.min(k, (MAX_MM - 2 * MARG) / vh);
  const pw = vw * k + 2 * MARG, ph = vh * k + 2 * MARG;
  const doc = new jsPDF({ unit: 'mm', format: [pw, ph], orientation: pw >= ph ? 'landscape' : 'portrait', compress: true });
  doc.setProperties({ title: titolo });

  for (let ty = 0; ty < vh; ty += PEZZO) {
    for (let tx = 0; tx < vw; tx += PEZZO) {
      const tw = Math.min(PEZZO, vw - tx), th = Math.min(PEZZO, vh - ty);
      const px = Math.max(1, Math.round(tw * S)), py = Math.max(1, Math.round(th * S));
      const testo = modello.replace('__VB__', `${vx + tx} ${vy + ty} ${tw} ${th}`).replace('__W__', String(px)).replace('__H__', String(py));
      const url = URL.createObjectURL(new Blob([testo], { type: 'image/svg+xml' }));
      try {
        const img = await new Promise<HTMLImageElement>((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error('Disegno non convertibile')); i.src = url; });
        await new Promise((r) => setTimeout(r, 60)); // i caratteri incorporati hanno bisogno di un attimo
        const canvas = document.createElement('canvas');
        canvas.width = px; canvas.height = py;
        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, px, py);
        ctx.drawImage(img, 0, 0, px, py);
        doc.addImage(canvas.toDataURL('image/png'), 'PNG', MARG + tx * k, MARG + ty * k, tw * k, th * k, undefined, 'FAST');
      } finally { URL.revokeObjectURL(url); }
    }
  }
  doc.save(nomeFile(titolo));
}

const PROP = ['fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'rx', 'ry',
  'font-family', 'font-size', 'font-weight', 'font-style', 'font-stretch', 'font-variation-settings', 'text-transform', 'letter-spacing', 'text-anchor', 'dominant-baseline', 'visibility', 'display'];

/** Le regole @font-face dei caratteri usati nel disegno, con i file dentro (così il PDF usa i caratteri del sito). */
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
