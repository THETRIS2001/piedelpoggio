// Disposizione e disegno dell'albero a clessidra: antenati sopra, discendenti sotto la persona centrale.
// Usato sia nella vista interattiva sia nella stampa.

import type { Persona } from '../../lib/albero/tipi';
import { nomeCompleto, anni, type Grafo } from '../../lib/albero/grafo';
import { coloreCognome } from './ui';

export const W = 184, H = 74, GX = 22, GY = 58;
const LH = H + GY;
const UX = W + GX;

export type Nodo = { k: string; id: string | null; p?: Persona; x: number; y: number; ripetuto?: boolean; aggiungi?: { come: 'padre' | 'madre'; di: string }; centro?: boolean; coniuge?: Persona };
export type Arco = { d: string };
export type Disegno = { nodi: Nodo[]; archi: Arco[]; minX: number; maxX: number; minY: number; maxY: number; troppi: boolean };

const MAX_NODI = 2500;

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
    for (const f of g.figli(g.get(id)!)) { conta++; n.figli.push(costruisciGiu(f.id, gen + 1)); }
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

  // ---- nodi e archi in pixel (la persona centrale in 0,0)
  const px = (u: number) => u * UX;
  const percorsoSu = (n: A) => {
    const x = px(n.x! - spostaSu), y = -n.gen * LH;
    if (n.gen > 0) {
      const p = n.id ? g.get(n.id) : undefined;
      const ripetuto = !!n.id && visti.has(n.id);
      if (n.id) visti.add(n.id);
      nodi.push(n.id ? { k: `a${n.gen}-${x}`, id: n.id, p, x, y, ripetuto } : { k: `s${n.gen}-${x}`, id: null, x, y, aggiungi: { come: n.come!, di: n.figlio! } });
    }
    for (const c of n.genitori) {
      const cx = px(c.x! - spostaSu), cy = -c.gen * LH;
      const mid = y - H / 2 - GY / 2;
      archi.push({ d: `M${x},${y - H / 2} V${mid} H${cx} V${cy + H / 2}` });
      percorsoSu(c);
    }
  };
  const percorsoGiu = (n: D) => {
    const x = px(n.x! - spostaGiu), y = n.gen * LH;
    if (n.gen > 0) {
      const p = g.get(n.id)!;
      const con = g.coniugi(p)[0]?.coniuge;
      nodi.push({ k: `d${n.gen}-${x}`, id: n.id, p, x, y, coniuge: con });
    }
    for (const c of n.figli) {
      const cx = px(c.x! - spostaGiu), cy = c.gen * LH;
      const mid = y + H / 2 + GY / 2;
      archi.push({ d: `M${x},${y + H / 2} V${mid} H${cx} V${cy - H / 2}` });
      percorsoGiu(c);
    }
  };
  percorsoSu(albSu);
  percorsoGiu(albGiu);
  nodi.push({ k: 'centro', id: rootId, p: root, x: 0, y: 0, centro: true, coniuge: g.coniugi(root)[0]?.coniuge });
  let minX = 0, maxX = 0, minY = 0, maxY = 0;
  for (const n of nodi) { minX = Math.min(minX, n.x); maxX = Math.max(maxX, n.x); minY = Math.min(minY, n.y); maxY = Math.max(maxY, n.y); }
  return { nodi, archi, minX: minX - W / 2 - 20, maxX: maxX + W / 2 + 20, minY: minY - H / 2 - 20, maxY: maxY + H / 2 + 20, troppi };
}

function taglia(s: string, n: number) {
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

export function NodoSvg({ n, g, sel, onClick }: { n: Nodo; g: Grafo; sel?: boolean; onClick?: (n: Nodo) => void }) {
  const x = n.x - W / 2, y = n.y - H / 2;
  if (n.aggiungi) {
    return (
      <g className="ab-n agg" transform={`translate(${x},${y})`} onClick={() => onClick?.(n)} role="button" tabIndex={0}>
        <rect className="fondo" width={W} height={H} rx={8} />
        <text x={W / 2} y={H / 2 + 5} textAnchor="middle">+ Aggiungi {n.aggiungi.come === 'padre' ? 'il padre' : 'la madre'}</text>
      </g>
    );
  }
  const p = n.p!;
  const nome = nomeCompleto(p);
  const righe = nome.length > 19 ? [taglia(p.nome || '', 19), taglia(p.cognome || '', 19)] : [nome];
  return (
    <g className={`ab-n${n.centro ? ' centro' : ''}${sel ? ' sel' : ''}${n.ripetuto ? ' rip' : ''}`} transform={`translate(${x},${y})`} onClick={() => onClick?.(n)} role="button" tabIndex={0} aria-label={nome}>
      <rect className="fondo" width={W} height={H} rx={8} />
      <rect className="fam" x={12} y={H - 6} width={W - 24} height={3} fill={coloreCognome(p.cognome)} />
      <text x={14} y={righe.length > 1 ? 23 : 27} className="nm">{righe.map((r, i) => <tspan key={i} x={14} dy={i ? 17 : 0}>{r}</tspan>)}</text>
      <text x={14} y={righe.length > 1 ? 57 : 45} className="an">{anni(p, g) || ' '}</text>
      {n.coniuge && righe.length === 1 && <text x={14} y={61} className="co">sp. {taglia(nomeCompleto(n.coniuge), 26)}</text>}
      {n.ripetuto && <text x={W - 10} y={18} textAnchor="end" className="rp" aria-label="compare più volte">↺</text>}
    </g>
  );
}

export function SvgAlbero({ d, g, sel, onNodo }: { d: Disegno; g: Grafo; sel?: string | null; onNodo?: (n: Nodo) => void }) {
  return (
    <>
      <g className="ab-archi">{d.archi.map((a, i) => <path key={i} d={a.d} />)}</g>
      {d.nodi.map((n) => <NodoSvg key={n.k} n={n} g={g} sel={!!sel && n.id === sel && !n.centro} onClick={onNodo} />)}
    </>
  );
}
