// "Come siamo parenti?": dato A e B trova gli antenati comuni più vicini e dà il nome italiano della parentela.
// In un paese piccolo due persone sono spesso parenti per più strade: le si mostra tutte, dalla più stretta.

import type { Persona } from './tipi';
import { Grafo, nomeCompleto } from './grafo';

export type Relazione = {
  tipo: 'stessa' | 'sangue' | 'acquisita' | 'collegamento';
  /** frase completa: "Anna Rossi è la cugina di secondo grado di Mario Bianchi" */
  frase: string;
  /** solo il nome della parentela: "cugina di secondo grado" */
  termine: string;
  /** grado secondo il codice civile (a+b), solo per i parenti di sangue */
  grado: number | null;
  /** generazioni da A all'antenato comune e dall'antenato a B */
  su: number;
  giu: number;
  /** percorso di persone da A a B (passando per l'antenato comune) */
  percorso: string[];
  /** l'antenato comune, o la coppia di antenati comuni */
  comuni: string[];
  mezza?: string;
};

const ORD = ['', 'primo', 'secondo', 'terzo', 'quarto', 'quinto', 'sesto', 'settimo', 'ottavo', 'nono', 'decimo'];
const ord = (n: number) => ORD[n] || `${n}°`;

function ascendente(n: number, F: boolean): string {
  if (n === 1) return F ? 'madre' : 'padre';
  if (n === 2) return F ? 'nonna' : 'nonno';
  if (n === 3) return F ? 'bisnonna' : 'bisnonno';
  if (n === 4) return F ? 'trisnonna' : 'trisnonno';
  if (n === 5) return F ? 'quadrisnonna' : 'quadrisnonno';
  return F ? `antenata di ${n} generazioni` : `antenato di ${n} generazioni`;
}
function discendente(n: number, F: boolean): string {
  if (n === 1) return F ? 'figlia' : 'figlio';
  if (n === 2) return 'nipote';
  if (n === 3) return 'pronipote';
  return F ? `discendente di ${n} generazioni (pronipote della ${n - 2}ª generazione)` : `discendente di ${n} generazioni`;
}
const art = (F: boolean) => (F ? 'la' : 'il');
const di = (F: boolean) => (F ? 'della' : 'del');

/** Antenati con distanza minima e "da quale figlio si arriva" per ricostruire il percorso. */
function salita(g: Grafo, id: string): { dist: Map<string, number>; via: Map<string, string> } {
  const dist = new Map<string, number>([[id, 0]]);
  const via = new Map<string, string>();
  let livello = [id];
  for (let d = 1; livello.length && d < 60; d++) {
    const prossimo: string[] = [];
    for (const x of livello) {
      const p = g.get(x);
      if (!p) continue;
      for (const gid of [p.padre_id, p.madre_id]) {
        if (gid && g.persone.has(gid) && !dist.has(gid)) {
          dist.set(gid, d);
          via.set(gid, x);
          prossimo.push(gid);
        }
      }
    }
    livello = prossimo;
  }
  return { dist, via };
}

function catena(via: Map<string, string>, da: string, a: string): string[] {
  // da antenato (da) giù fino alla persona (a): [da, ..., a]
  const out = [da];
  let x = da;
  let guard = 0;
  while (x !== a && guard++ < 80) {
    const y = via.get(x);
    if (!y) break;
    out.push(y);
    x = y;
  }
  return out;
}

/** Parentele di sangue di B rispetto ad A (tutte le strade, dalla più stretta). */
export function sangue(g: Grafo, aId: string, bId: string): Relazione[] {
  const A = g.get(aId), B = g.get(bId);
  if (!A || !B) return [];
  const sa = salita(g, aId), sb = salita(g, bId);
  const comuni = [...sa.dist.keys()].filter((k) => sb.dist.has(k));
  if (!comuni.length) return [];
  const setComuni = new Set(comuni);
  // i più vicini: nessun loro figlio è anch'esso antenato comune
  const minimi = comuni.filter((c) => !g.figli(g.get(c)!).some((f) => setComuni.has(f.id)));
  // coppie di antenati (marito e moglie alla stessa distanza) contano una volta sola
  const gruppi: string[][] = [];
  const usati = new Set<string>();
  for (const c of minimi) {
    if (usati.has(c)) continue;
    usati.add(c);
    const gr = [c];
    const pc = g.get(c)!;
    for (const { coniuge } of g.coniugi(pc)) {
      if (!usati.has(coniuge.id) && minimi.includes(coniuge.id) && sa.dist.get(coniuge.id) === sa.dist.get(c) && sb.dist.get(coniuge.id) === sb.dist.get(c)) {
        gr.push(coniuge.id); usati.add(coniuge.id);
      }
    }
    // anche senza matrimonio registrato: genitori dello stesso figlio sul percorso
    for (const altro of minimi) {
      if (usati.has(altro)) continue;
      if (sa.dist.get(altro) === sa.dist.get(c) && sb.dist.get(altro) === sb.dist.get(c) && sa.via.get(altro) === sa.via.get(c) && sb.via.get(altro) === sb.via.get(c)) {
        gr.push(altro); usati.add(altro);
      }
    }
    gruppi.push(gr);
  }
  const F = B.sesso === 'F';
  const rel: Relazione[] = gruppi.map((gr) => {
    const c = gr[0];
    const a = sa.dist.get(c)!, b = sb.dist.get(c)!;
    const suA = catena(sa.via, c, aId).reverse(); // A ... C
    const giuB = catena(sb.via, c, bId); // C ... B
    const percorso = [...suA, ...giuB.slice(1)];
    const mezza = gr.length === 1 && a >= 1 && b >= 1 ? (g.get(c)!.sesso === 'F' ? 'per parte di madre' : g.get(c)!.sesso === 'M' ? 'per parte di padre' : 'per parte di un solo genitore') : undefined;
    let termine = '';
    let frase = '';
    const nA = nomeCompleto(A), nB = nomeCompleto(B);
    if (b === 0) termine = ascendente(a, F);
    else if (a === 0) termine = discendente(b, F);
    else if (a === 1 && b === 1) termine = F ? 'sorella' : 'fratello';
    else if (a === 2 && b === 1) termine = F ? 'zia' : 'zio';
    else if (a === 3 && b === 1) termine = F ? 'prozia' : 'prozio';
    else if (a >= 4 && b === 1) {
      const anc = g.get(suA[a - 1]);
      termine = `${F ? 'sorella' : 'fratello'} ${di(anc?.sesso === 'F')} ${ascendente(a - 1, anc?.sesso === 'F')}`;
    } else if (a === 1 && b === 2) termine = 'nipote (figli' + (F ? 'a' : 'o') + ' di ' + (g.get(giuB[1])?.sesso === 'F' ? 'una sorella' : 'un fratello') + ')';
    else if (a === 1 && b === 3) termine = 'pronipote';
    else if (a === 1 && b >= 4) termine = `discendente di ${g.get(giuB[1])?.sesso === 'F' ? 'una sorella' : 'un fratello'}`;
    else if (a === b) termine = `${F ? 'cugina' : 'cugino'} di ${ord(a - 1)} grado`;
    else if (a > b) {
      // B è cugino/a di un antenato di A
      const anc = g.get(suA[a - b]);
      const ancF = anc?.sesso === 'F';
      termine = `${F ? 'cugina' : 'cugino'} di ${ord(b - 1)} grado ${di(ancF)} ${ascendente(a - b, ancF)}`;
      frase = `${nB} è ${art(F)} ${F ? 'cugina' : 'cugino'} di ${ord(b - 1)} grado di ${nomeCompleto(anc)}, ${art(ancF)} ${ascendente(a - b, ancF)} di ${nA}`;
    } else {
      // B discende da un cugino/a di A
      const cug = g.get(giuB[a]);
      const cugF = cug?.sesso === 'F';
      termine = `${discendente(b - a, F)} ${cugF ? 'di una cugina' : 'di un cugino'} di ${ord(a - 1)} grado`;
      frase = `${nB} è ${b - a === 1 ? art(F) + ' ' : ''}${discendente(b - a, F)} di ${nomeCompleto(cug)}, ${cugF ? 'cugina' : 'cugino'} di ${ord(a - 1)} grado di ${nA}`;
    }
    if (mezza && a === 1 && b === 1) termine = `${F ? 'sorella' : 'fratello'} ${mezza}`;
    if (!frase) {
      const articolo = /^(nipote|pronipote|discendente)/.test(termine) ? (F ? 'la ' : 'il ') : art(F) + ' ';
      frase = `${nB} è ${articolo}${termine} di ${nA}`;
    }
    if (mezza && !(a === 1 && b === 1) && a >= 1 && b >= 1) frase += ` (${mezza})`;
    return { tipo: 'sangue' as const, frase, termine, grado: a + b, su: a, giu: b, percorso, comuni: gr, mezza };
  });
  rel.sort((x, y) => (x.grado! - y.grado!) || (x.su - y.su));
  return rel;
}

/** Parentele acquisite (tramite matrimonio): suocero, genero, cognato, ecc. */
function acquisita(g: Grafo, A: Persona, B: Persona): Relazione[] {
  const F = B.sesso === 'F';
  const nA = nomeCompleto(A), nB = nomeCompleto(B);
  const out: Relazione[] = [];
  for (const { coniuge } of g.coniugi(A)) {
    if (coniuge.id === B.id) {
      out.push({ tipo: 'acquisita', termine: F ? 'moglie' : 'marito', frase: `${nB} è ${F ? 'la moglie' : 'il marito'} di ${nA}`, grado: null, su: 0, giu: 0, percorso: [A.id, B.id], comuni: [] });
      return out;
    }
  }
  // B parente del coniuge di A
  for (const { coniuge: S } of g.coniugi(A)) {
    const r = sangue(g, S.id, B.id)[0];
    if (!r) continue;
    const SF = S.sesso === 'F';
    let termine = '';
    if (r.su === 1 && r.giu === 0) termine = F ? 'suocera' : 'suocero';
    else if (r.su === 1 && r.giu === 1) termine = F ? 'cognata' : 'cognato';
    else if (r.su === 0 && r.giu === 1) termine = F ? 'figliastra' : 'figliastro';
    const frase = termine
      ? `${nB} è ${art(F)} ${termine} di ${nA} (${F ? 'parente' : 'parente'} ${SF ? 'della moglie' : 'del marito'} ${nomeCompleto(S)})`
      : `${nB} è ${/^(nipote|pronipote|discendente)/.test(r.termine) ? (F ? 'la ' : 'il ') : art(F) + ' '}${r.termine} ${SF ? 'della moglie' : 'del marito'} di ${nA}, ${nomeCompleto(S)}`;
    out.push({ tipo: 'acquisita', termine: termine || `${r.termine} ${SF ? 'della moglie' : 'del marito'}`, frase, grado: null, su: r.su, giu: r.giu, percorso: [A.id, ...r.percorso], comuni: r.comuni });
  }
  // B coniuge di un parente di A
  for (const { coniuge: S } of g.coniugi(B)) {
    const r = sangue(g, A.id, S.id)[0];
    if (!r) continue;
    let termine = '';
    if (r.su === 0 && r.giu === 1) termine = F ? 'nuora' : 'genero';
    else if (r.su === 1 && r.giu === 1) termine = F ? 'cognata' : 'cognato';
    else if (r.su === 1 && r.giu === 0) termine = F ? 'matrigna' : 'patrigno';
    else if (r.su === 2 && r.giu === 1) termine = F ? 'zia acquisita' : 'zio acquisito';
    const frase = termine
      ? `${nB} è ${art(F)} ${termine} di ${nA} (${F ? 'moglie' : 'marito'} di ${nomeCompleto(S)}, ${r.termine} di ${nA})`
      : `${nB} è ${F ? 'la moglie' : 'il marito'} di ${nomeCompleto(S)}, ${r.termine} di ${nA}`;
    out.push({ tipo: 'acquisita', termine: termine || `${F ? 'moglie' : 'marito'} di ${r.termine}`, frase, grado: null, su: r.su, giu: r.giu, percorso: [...r.percorso, B.id], comuni: r.comuni });
  }
  out.sort((x, y) => x.su + x.giu - (y.su + y.giu));
  return out;
}

/** Collegamento più corto passando per genitori, figli e matrimoni. */
function collegamento(g: Grafo, A: Persona, B: Persona): Relazione | null {
  const prec = new Map<string, string>([[A.id, '']]);
  let livello = [A.id];
  for (let d = 0; d < 40 && livello.length && !prec.has(B.id); d++) {
    const prossimo: string[] = [];
    for (const x of livello) {
      const p = g.get(x)!;
      const vicini = [p.padre_id, p.madre_id, ...g.figli(p).map((f) => f.id), ...g.coniugi(p).map((c) => c.coniuge.id)];
      for (const y of vicini) if (y && g.persone.has(y) && !prec.has(y)) { prec.set(y, x); prossimo.push(y); }
    }
    livello = prossimo;
  }
  if (!prec.has(B.id)) return null;
  const percorso: string[] = [];
  let x = B.id;
  while (x) { percorso.unshift(x); x = prec.get(x) || ''; }
  const passi: string[] = [];
  for (let i = 1; i < percorso.length; i++) {
    const da = g.get(percorso[i - 1])!, a = g.get(percorso[i])!;
    const F = a.sesso === 'F';
    let r = '';
    if (da.padre_id === a.id || da.madre_id === a.id) r = F ? 'madre' : 'padre';
    else if (a.padre_id === da.id || a.madre_id === da.id) r = F ? 'figlia' : 'figlio';
    else r = F ? 'moglie' : 'marito';
    passi.push(`${art(F) === 'la' ? 'la' : 'il'} ${r} è ${nomeCompleto(a)}`);
  }
  return {
    tipo: 'collegamento',
    termine: 'nessuna parentela di sangue',
    frase: `Non risultano parenti di sangue, ma sono collegati: partendo da ${nomeCompleto(A)}, ${passi.join('; poi ')}.`,
    grado: null, su: 0, giu: 0, percorso, comuni: [],
  };
}

export function parentela(g: Grafo, aId: string, bId: string): Relazione[] {
  const A = g.get(aId), B = g.get(bId);
  if (!A || !B) return [];
  if (aId === bId) return [{ tipo: 'stessa', frase: 'È la stessa persona.', termine: 'stessa persona', grado: 0, su: 0, giu: 0, percorso: [aId], comuni: [] }];
  const s = sangue(g, aId, bId);
  const acq = acquisita(g, A, B);
  if (s.length || acq.length) return [...s, ...acq];
  const c = collegamento(g, A, B);
  return c ? [c] : [];
}
