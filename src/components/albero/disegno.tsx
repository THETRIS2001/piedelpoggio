// Disposizione e disegno dell'albero a clessidra: antenati sopra, discendenti sotto la persona centrale.
// Usato sia nella vista interattiva sia nella stampa. Qui stanno anche le misure delle celle.

import { memo, useEffect, useState, type CSSProperties } from 'react';
import type { Persona } from '../../lib/albero/tipi';
import { nomeCompleto, nomeAlbero, partiNome, righeDate, type Grafo } from '../../lib/albero/grafo';

export const GX = 22, GY = 58;
/** Margine dentro ogni cella: uguale per tutte, sopra, sotto e ai lati. */
export const PAD = 12;
/**
 * Ogni cella è grande quanto le sue scritte (più margine): chi ha meno scritto ha una cella più stretta o più bassa.
 * W e H sono la cella più larga e la più alta del disegno: servono per gli spazi tra le righe e le colonne.
 */
export let W = 184, H = 72;

// misure delle scritte con i caratteri veri della pagina (in memoria, una volta per scritta)
const misure = new Map<string, number>();
let misuratore: { nm: SVGTextElement; an: SVGTextElement; co: SVGTextElement } | null = null;
/** Nelle date le cifre sono tutte larghe uguali (tabular-nums): «1775» e «1816» si misurano una volta sola, non migliaia. */
const comune = (t: string, cls: 'nm' | 'an' | 'co') => (cls === 'an' && t !== PROVA ? t.replace(/\d/g, '0') : t);
export function larghezza(scritta: string, cls: 'nm' | 'an' | 'co'): number {
  if (!scritta) return 0;
  const t = comune(scritta, cls), k = cls + '|' + t;
  const m = misure.get(k);
  if (m != null) return m;
  let w: number;
  if (typeof document === 'undefined') w = t.length * (cls === 'nm' ? 10.2 : 7.2);
  else {
    if (t !== PROVA && !misure.has('nm|' + PROVA)) firmaCaratteri();
    if (!misuratore || !misuratore.nm.isConnected) {
      const NS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('aria-hidden', 'true');
      svg.style.cssText = 'position:absolute;left:-9999px;top:0;width:10px;height:10px;visibility:hidden';
      const gr = document.createElementNS(NS, 'g');
      gr.setAttribute('class', 'ab-n');
      const crea = (c: string) => { const e = document.createElementNS(NS, 'text'); e.setAttribute('class', c); gr.appendChild(e); return e; };
      misuratore = { nm: crea('nm'), an: crea('an'), co: crea('co') };
      svg.appendChild(gr);
      (document.querySelector('.alb') || document.body).appendChild(svg);
    }
    const e = misuratore[cls];
    e.textContent = cls === 'nm' ? t.toUpperCase() : t;
    w = e.getComputedTextLength() + 1;
  }
  misure.set(k, w);
  return w;
}
const PROVA = 'Abcdefghijklmnopqrstuvwxyz 0123456789';
/** Una firma dei caratteri in uso (la misura di una scritta di prova): se cambia, i disegni già fatti non valgono più. */
export function firmaCaratteri(): string {
  return `${larghezza(PROVA, 'nm').toFixed(2)}/${larghezza(PROVA, 'an').toFixed(2)}/${larghezza(PROVA, 'co').toFixed(2)}`;
}
/** Le misure già prese, per passarle a un worker (che non ha la pagina e non può misurare le scritte). */
export function misureNote(): [string, number][] {
  return [...misure];
}
export function aggiungiMisure(l: [string, number][]) {
  for (const [k, w] of l) misure.set(k, w);
}
/** Se i caratteri sono cambiati da quando si è misurato (la scritta di prova non misura più uguale), le misure si buttano. */
function caratteriCambiati(): boolean {
  const CL = ['nm', 'an', 'co'];
  const prima = CL.map((c) => misure.get(c + '|' + PROVA));
  if (prima.some((x) => x == null)) return false; // non si è ancora misurato niente
  CL.forEach((c) => misure.delete(c + '|' + PROVA));
  const ora = CL.map((c) => larghezza(PROVA, c as 'nm'));
  if (ora.every((x, i) => Math.abs(x - prima[i]!) < 0.01)) return false;
  misure.clear();
  return true;
}
/**
 * Quando i caratteri della pagina sono pronti si controlla se le misure prese prima valgono ancora:
 * se no si rifanno, e questo numero cambia così i disegni si rifanno.
 */
export function useCaratteri(): number {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (typeof document === 'undefined' || !document.fonts) return;
    let vivo = true;
    document.fonts.ready.then(() => { if (caratteriCambiati() && vivo) setV((x) => x + 1); });
    return () => { vivo = false; };
  }, []);
  return v;
}

/**
 * Misura in una volta sola le scritte di molte persone: tutte insieme costano una sola impaginazione della pagina,
 * una per volta ne costerebbero centinaia (con un albero grande, secondi).
 */
export function misuraPersone(ps: Iterable<Persona>, g: Grafo) {
  misuraInBlocco(function* () { for (const p of ps) yield* testiCella(p, g); }());
}
/** Come misuraPersone, per le persone (e i coniugi scritti sotto) di un disegno già fatto. */
export function misuraNodi(nodi: Iterable<Nodo>, g: Grafo) {
  misuraInBlocco(function* () { for (const n of nodi) if (n.p) yield* testiCella(n.p, g, n.coniuge); }());
}
function* testiCella(p: Persona, g: Grafo, coniuge?: Persona): Generator<[string, 'nm' | 'an' | 'co']> {
  for (const t of righeNome(p)) yield [t, 'nm'];
  for (const t of righeDate(p, g)) yield [t, 'an'];
  if (coniuge) yield [sposato(p) + nomeAlbero(coniuge), 'co'];
}
function misuraInBlocco(testi: Iterable<[string, 'nm' | 'an' | 'co']>) {
  if (typeof document === 'undefined') return;
  const da = new Map<string, [string, 'nm' | 'an' | 'co']>();
  for (const [scritta, cls] of testi) {
    const t = comune(scritta, cls), k = cls + '|' + t;
    if (t && !misure.has(k)) da.set(k, [t, cls]);
  }
  if (da.size < 2) return;
  if (!misure.has('nm|' + PROVA)) firmaCaratteri();
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.cssText = 'position:absolute;left:-9999px;top:0;width:10px;height:10px;visibility:hidden';
  const gr = document.createElementNS(NS, 'g');
  gr.setAttribute('class', 'ab-n');
  const el: [string, SVGTextElement][] = [];
  for (const [k, [t, cls]] of da) {
    const e = document.createElementNS(NS, 'text');
    e.setAttribute('class', cls);
    e.textContent = cls === 'nm' ? t.toUpperCase() : t;
    gr.appendChild(e);
    el.push([k, e]);
  }
  svg.appendChild(gr);
  (document.querySelector('.alb') || document.body).appendChild(svg);
  for (const [k, e] of el) misure.set(k, e.getComputedTextLength() + 1);
  svg.remove();
}

const sposato = (p: Persona) => (p.sesso === 'F' ? 'sposata con ' : 'sposato con ');
/** Le due righe del nome: nome sopra, cognome sotto (quello che non si conosce è un trattino). */
export function righeNome(p: Persona): string[] {
  return partiNome(p);
}

export type RigaCella = { t: string; cls: 'nm' | 'an' | 'co'; y: number };
export type Cella = { righe: RigaCella[]; w: number; h: number };
// distanza tra le righe (dalla base di una alla base della successiva) e altezza delle lettere maiuscole
const PASSO = { nm: 18, an: 17, co: 15 } as const;
const MAIUSCOLA = 12.5;
/** Le righe scritte in una cella, con l'altezza di ognuna (senza misurare niente). */
export function righeCella(p: Persona, g: Grafo, coniuge?: Persona): RigaCella[] {
  const testi: { t: string; cls: RigaCella['cls'] }[] = righeNome(p).map((t) => ({ t, cls: 'nm' as const }));
  for (const t of righeDate(p, g)) testi.push({ t, cls: 'an' });
  if (coniuge) testi.push({ t: sposato(p) + nomeAlbero(coniuge), cls: 'co' });
  let y = PAD + MAIUSCOLA;
  return testi.map((x, i) => { if (i) y += PASSO[x.cls]; return { ...x, y }; });
}
/** Le scritte di una persona nella cella e la misura della cella: margine PAD uguale per tutte. */
export function cella(p: Persona, g: Grafo, coniuge?: Persona): Cella {
  const righe = righeCella(p, g, coniuge);
  const ultima = righe[righe.length - 1];
  const h = Math.round((ultima?.y ?? PAD + MAIUSCOLA) + PAD + (ultima?.cls === 'co' ? 3 : 0));
  const w = Math.ceil(Math.max(...righe.map((x) => larghezza(x.t, x.cls)), 30) + 2 * PAD);
  return { righe, w, h };
}
const SEGNAPOSTO = (come: 'padre' | 'madre') => `+ Aggiungi ${come === 'padre' ? 'il padre' : 'la madre'}`;
function cellaSegnaposto(come: 'padre' | 'madre'): Cella {
  return { righe: [{ t: SEGNAPOSTO(come), cls: 'an', y: PAD + 10 }], w: Math.ceil(larghezza(SEGNAPOSTO(come), 'an') + 2 * PAD), h: PAD * 2 + 10 };
}
/** W e H del disegno: la cella più larga e la più alta, per gli spazi tra colonne e righe. */
export function misuraCelle(celle: Iterable<Cella>) {
  W = 60; H = 30;
  for (const c of celle) { W = Math.max(W, c.w); H = Math.max(H, c.h); }
}

export type Nodo = { k: string; id: string | null; p?: Persona; x: number; y: number; w?: number; h?: number; /** l'altezza della riga con cui è stato disegnato */ hr?: number; ripetuto?: boolean; aggiungi?: { come: 'padre' | 'madre'; di: string }; centro?: boolean; coniuge?: Persona; ramo?: boolean; spento?: boolean; /** colore di chi è nominato in una frase (parentela) */ colore?: string; acceso?: boolean; /** nell'albero a cerchio: un punto con il nome lungo il raggio */ tondo?: Tondo; /** nell'albero a cerchio con poche persone: il riquadro segue la curva dell'anello */ curva?: Curva };
/** Un riquadro ad arco: il contorno e le lettere, ognuna girata al suo posto (coordinate del disegno, `ang` in radianti). */
export type Curva = { d: string; lettere: { t: string; cls: 'nm' | 'an' | 'co'; x: number; y: number; ang: number; w: number }[] };
/** La scritta di una persona nell'albero a cerchio, girata di `ang` radianti attorno al suo punto (raggio `r`, colore `c` della famiglia): occupa da `da` a `a`. */
export type Tondo = { ang: number; da: number; a: number; alto: number; r: number; c: string | null; righe: { t: string; cls: 'nm' | 'an'; corpo: number; x: number; y: number; w: number }[] };
export type Arco = { d: string };
export type Disegno = { nodi: Nodo[]; archi: Arco[]; minX: number; maxX: number; minY: number; maxY: number; troppi: boolean };

const MAX_NODI = 2500;

/** Le celle stanno allineate in alto nella loro riga: y è il centro della riga (alta H). */
export function disponi(g: Grafo, rootId: string, su: number, giu: number, segnaposti = true): Disegno {
  const root = g.get(rootId)!;
  const nodi: Nodo[] = [];
  const archi: Arco[] = [];
  let troppi = false;
  let conta = 0;

  // ---- antenati
  type A = { id: string | null; gen: number; figlio?: string; come?: 'padre' | 'madre'; genitori: A[]; x?: number };
  const visti = new Set<string>();
  const costruisciSu = (id: string, gen: number): A => {
    const p = g.get(id)!;
    const n: A = { id, gen, genitori: [] };
    if (gen >= su || conta > MAX_NODI) { if (gen < su) troppi = true; return n; }
    for (const come of ['padre', 'madre'] as const) {
      const gid = come === 'padre' ? p.padre_id : p.madre_id;
      if (gid && g.get(gid)) { conta++; n.genitori.push(costruisciSu(gid, gen + 1)); }
      else if (segnaposti && gen < 2) n.genitori.push({ id: null, gen: gen + 1, figlio: id, come, genitori: [] });
    }
    return n;
  };
  const albSu = costruisciSu(rootId, 0);
  let cursore = 0;
  const piazzaSu = (n: A): number => {
    if (!n.genitori.length) { n.x = cursore++; return n.x; }
    const xs = n.genitori.map(piazzaSu);
    n.x = (xs[0] + xs[xs.length - 1]) / 2;
    return n.x;
  };
  piazzaSu(albSu);
  const spostaSu = albSu.x!;

  // ---- discendenti
  type D = { id: string; gen: number; figli: D[]; x?: number };
  const costruisciGiu = (id: string, gen: number): D => {
    const n: D = { id, gen, figli: [] };
    if (gen >= giu || conta > MAX_NODI) { if (gen < giu && g.figli(g.get(id)!).length) troppi = true; return n; }
    for (const f of g.inOrdine(g.figli(g.get(id)!))) { conta++; n.figli.push(costruisciGiu(f.id, gen + 1)); }
    return n;
  };
  const albGiu = costruisciGiu(rootId, 0);
  cursore = 0;
  const piazzaGiu = (n: D): number => {
    if (!n.figli.length) { n.x = cursore++; return n.x; }
    const xs = n.figli.map(piazzaGiu);
    n.x = (xs[0] + xs[xs.length - 1]) / 2;
    return n.x;
  };
  piazzaGiu(albGiu);
  const spostaGiu = albGiu.x!;

  // ---- misure: ogni cella la sua, le colonne e le righe prendono la più grande
  const celle = new Map<string, Cella>();
  const cellaDi = (id: string, conConiuge: boolean) => {
    const k = id + (conConiuge ? '+' : '');
    if (!celle.has(k)) { const p = g.get(id)!; celle.set(k, cella(p, g, conConiuge ? g.coniugi(p)[0]?.coniuge : undefined)); }
    return celle.get(k)!;
  };
  const tutteSu = (n: A): Cella[] => [n.id ? cellaDi(n.id, false) : cellaSegnaposto(n.come!), ...n.genitori.flatMap(tutteSu)];
  const tutteGiu = (n: D): Cella[] => [cellaDi(n.id, true), ...n.figli.flatMap(tutteGiu)];
  misuraCelle([...tutteSu(albSu).slice(1), ...tutteGiu(albGiu)]);
  const LH = H + GY, UX = W + GX;
  const alto = (y: number) => y - H / 2; // cima della riga

  // ---- nodi e archi in pixel (la persona centrale in 0,0)
  const px = (u: number) => u * UX;
  const percorsoSu = (n: A) => {
    const x = px(n.x! - spostaSu), y = -n.gen * LH;
    if (n.gen > 0) {
      const p = n.id ? g.get(n.id) : undefined;
      const ripetuto = !!n.id && visti.has(n.id);
      if (n.id) visti.add(n.id);
      const c = n.id ? cellaDi(n.id, false) : cellaSegnaposto(n.come!);
      nodi.push(n.id ? { k: `a${n.gen}-${x}`, id: n.id, p, x, y, w: c.w + (ripetuto ? 14 : 0), h: c.h, ripetuto } : { k: `s${n.gen}-${x}`, id: null, x, y, w: c.w, h: c.h, aggiungi: { come: n.come!, di: n.figlio! } });
    }
    for (const c of n.genitori) {
      const cx = px(c.x! - spostaSu), cy = -c.gen * LH;
      const hc = c.id ? cellaDi(c.id, false).h : cellaSegnaposto(c.come!).h;
      const mid = alto(y) - GY / 2;
      archi.push({ d: `M${x},${alto(y)} V${mid} H${cx} V${alto(cy) + hc}` });
      percorsoSu(c);
    }
  };
  const percorsoGiu = (n: D) => {
    const x = px(n.x! - spostaGiu), y = n.gen * LH;
    const c0 = cellaDi(n.id, true);
    if (n.gen > 0) {
      const p = g.get(n.id)!;
      nodi.push({ k: `d${n.gen}-${x}`, id: n.id, p, x, y, w: c0.w, h: c0.h, coniuge: g.coniugi(p)[0]?.coniuge });
    }
    for (const c of n.figli) {
      const cx = px(c.x! - spostaGiu), cy = c.gen * LH;
      const mid = alto(y) + H + GY / 2;
      archi.push({ d: `M${x},${alto(y) + c0.h} V${mid} H${cx} V${alto(cy)}` });
      percorsoGiu(c);
    }
  };
  percorsoSu(albSu);
  percorsoGiu(albGiu);
  const cr = cellaDi(rootId, true);
  nodi.push({ k: 'centro', id: rootId, p: root, x: 0, y: 0, w: cr.w, h: cr.h, centro: true, coniuge: g.coniugi(root)[0]?.coniuge });
  let minX = 0, maxX = 0, minY = 0, maxY = 0;
  for (const n of nodi) { minX = Math.min(minX, n.x - (n.w ?? W) / 2); maxX = Math.max(maxX, n.x + (n.w ?? W) / 2); minY = Math.min(minY, n.y); maxY = Math.max(maxY, n.y); }
  return { nodi, archi, minX: minX - 20, maxX: maxX + 20, minY: minY - H / 2 - 20, maxY: maxY + H / 2 + 20, troppi };
}

/**
 * Il pulsante che centra, in tutti gli alberi: la persona sta nel mezzo dello spazio w × h (che comincia a `alto` dal
 * bordo di sopra). I suoi (`famiglia`) le stanno intorno tutti, se i nomi restano leggibili; se no si guarda da vicino lei.
 */
export function vistaPersona(f: Nodo, famiglia: Nodo[], hr: number, w: number, h: number, alto: number): { k: number; x: number; y: number } {
  // il mezzo del suo riquadro; nel cerchio, quello della sua targa
  const o = f.tondo, [da, a] = o ? lungoTarga(o, true) : [0, 0];
  const cx = f.x + (o ? (Math.cos(o.ang) * (da + a)) / 2 : 0), cy = o ? f.y + (Math.sin(o.ang) * (da + a)) / 2 : f.y - hr / 2 + (f.h ?? hr) / 2;
  // fin dove arrivano i suoi da lei, a destra o a sinistra, sopra o sotto
  const mx = Math.max((f.w ?? 0) / 2, ...famiglia.map((n) => Math.abs(n.x - cx) + (n.w ?? 0) / 2));
  const my = Math.max(hr, ...famiglia.map((n) => Math.max(cy - (n.y - hr / 2), n.y - hr / 2 + (n.h ?? hr) - cy)));
  const tutti = Math.min(0.8, (w / 2 - 24) / (mx || 1), (h / 2 - 24) / my), k = tutti >= 0.35 ? tutti : 0.45;
  return { k, x: w / 2 - cx * k, y: alto + h / 2 - cy * k };
}

/** Nell'albero a punti, da dove a dove va la targa di chi è in evidenza (chiara: finisce dove si attaccano le linee dei figli). */
export function lungoTarga(o: Tondo, scura?: boolean): [number, number] {
  const m = scura ? 6 : 4;
  return [Math.min(o.da, -o.r) - m, Math.max(o.a, o.r) + m];
}

// memo: in un albero di migliaia di persone si rifanno solo quelle che cambiano
export const NodoSvg = memo(function NodoSvg({ n, g, onClick }: { n: Nodo; g: Grafo; onClick?: (n: Nodo) => void }) {
  if (n.aggiungi) {
    const c = cellaSegnaposto(n.aggiungi.come);
    const w = n.w ?? c.w, h = n.h ?? c.h;
    return (
      <g className="ab-n agg" transform={`translate(${n.x - w / 2},${n.y - (n.hr ?? H) / 2})`} onClick={() => onClick?.(n)} role="button" tabIndex={0}>
        <rect className="fondo" width={w} height={h} rx={8} />
        <text x={w / 2} y={c.righe[0].y} textAnchor="middle">{c.righe[0].t}</text>
      </g>
    );
  }
  const p = n.p!;
  if (n.tondo) {
    const o = n.tondo, [da, a] = lungoTarga(o, n.centro), stile = { ...(o.c ? { '--c': o.c } : {}), ...(n.colore ? { '--col': n.colore } : {}) } as CSSProperties;
    return (
      <g className={`ab-n tondo${n.centro ? ' centro' : ''}${n.ramo ? ' ramo' : ''}${n.spento ? ' spento' : ''}${n.colore ? ' col' : ''}${n.acceso ? ' acceso' : ''}`} style={stile} data-id={n.id ?? undefined} transform={`translate(${n.x},${n.y}) rotate(${(o.ang * 180) / Math.PI})`} onClick={() => onClick?.(n)} role="button" tabIndex={0} aria-label={nomeCompleto(p)}>
        <rect className="targa" x={da} y={-o.alto / 2} width={a - da} height={o.alto} rx={2} />
        <circle className="fondo" r={o.r} />
        {o.righe.map((r, i) => <text key={i} x={r.x} y={r.y} className={r.cls} style={{ fontSize: r.corpo }}>{r.t}</text>)}
      </g>
    );
  }
  if (n.curva) return (
    <g className={`ab-n curvo${n.centro ? ' centro' : ''}${n.ramo ? ' ramo' : ''}${n.spento ? ' spento' : ''}${n.colore ? ' col' : ''}${n.acceso ? ' acceso' : ''}`} style={(n.colore ? { '--col': n.colore } : {}) as CSSProperties} data-id={n.id ?? undefined} onClick={() => onClick?.(n)} role="button" tabIndex={0} aria-label={nomeCompleto(p)}>
      <path className="fondo" d={n.curva.d} strokeLinejoin="round" />
      {n.curva.lettere.map((l, i) => <text key={i} className={l.cls} transform={`translate(${l.x},${l.y}) rotate(${(l.ang * 180) / Math.PI})`}>{l.t}</text>)}
    </g>
  );
  const c = cella(p, g, n.coniuge);
  const w = n.w ?? c.w, h = n.h ?? c.h;
  return (
    <g className={`ab-n${n.centro ? ' centro' : ''}${n.ramo ? ' ramo' : ''}${n.spento ? ' spento' : ''}${n.ripetuto ? ' rip' : ''}${n.colore ? ' col' : ''}${n.acceso ? ' acceso' : ''}`} style={n.colore ? ({ '--col': n.colore } as CSSProperties) : undefined} data-id={n.id ?? undefined} transform={`translate(${n.x - w / 2},${n.y - (n.hr ?? H) / 2})`} onClick={() => onClick?.(n)} role="button" tabIndex={0} aria-label={nomeCompleto(p)}>
      <rect className="fondo" width={w} height={h} rx={8} />
      {c.righe.map((r, i) => <text key={i} x={PAD} y={r.y} className={r.cls}>{r.t}</text>)}
      {n.ripetuto && <text x={w - 8} y={16} textAnchor="end" className="rp" aria-label="compare più volte">↺</text>}
    </g>
  );
});

export function SvgAlbero({ d, g, onNodo }: { d: Disegno; g: Grafo; onNodo?: (n: Nodo) => void }) {
  return (
    <>
      <g className="ab-archi">{d.archi.map((a, i) => <path key={i} d={a.d} />)}</g>
      {d.nodi.map((n) => <NodoSvg key={n.k} n={n} g={g} onClick={onNodo} />)}
    </>
  );
}
