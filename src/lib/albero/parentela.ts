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
  /** solo per i collegamenti: la stessa strada detta con le parentele, con meno passaggi possibile
   *  ("Il fratello del bisnonno di Marco Risa, Virgilio Risa, era sposato con Caterina Pietrolucci, cugina del padre di …") */
  breve?: string;
  /** le stesse frasi a pezzi: dove c'è `id` il pezzo indica una persona del disegno (il nome, o una parola
   *  come «bisnonno» se `nome` è falso), così si può colorare come il suo riquadro */
  pezzi?: Pezzo[];
  pezziBreve?: Pezzo[];
};
export type Pezzo = { t: string; id?: string; nome?: boolean };

// dentro le frasi le persone si segnano così: \u0001 id \u0002 testo \u0003 (nomi) o \u0004 id \u0002 testo \u0003 (parole)
const segnaNome = (g: Grafo, id: string) => `\u0001${id}\u0002${nomeCompleto(g.get(id))}\u0003`;
const segnaParola = (id: string | undefined, t: string) => (id ? `\u0004${id}\u0002${t}\u0003` : t);
const SEGNI = /([\u0001\u0004])([^\u0002]*)\u0002([^\u0003]*)\u0003/g;
/** Una frase coi segni → i suoi pezzi; senza segni → il testo pulito. */
export function aPezzi(s: string): Pezzo[] {
  const out: Pezzo[] = [];
  let i = 0;
  for (const m of s.matchAll(SEGNI)) {
    if (m.index! > i) out.push({ t: s.slice(i, m.index) });
    out.push({ t: m[3], id: m[2], nome: m[1] === '\u0001' });
    i = m.index! + m[0].length;
  }
  if (i < s.length) out.push({ t: s.slice(i) });
  return out;
}
const pulisci = (s: string) => s.replace(SEGNI, '$3');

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
    const nA = segnaNome(g, A.id), nB = segnaNome(g, B.id);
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
      const k = a - b;
      const anc = g.get(suA[k]);
      const ancF = anc?.sesso === 'F';
      const cug = `${F ? 'cugina' : 'cugino'} di ${ord(b - 1)} grado`;
      if (k <= 2) {
        // nell'uso di tutti i giorni il cugino di un genitore è uno zio, quello di un nonno un prozio
        termine = `${k === 1 ? (F ? 'zia' : 'zio') : (F ? 'prozia' : 'prozio')} di ${ord(b)} grado`;
        frase = `${nB} è ${articolo(termine, F)}${termine} di ${nA} (${cug} ${di(ancF)} ${ascendente(k, ancF)}, ${segnaNome(g, suA[k])})`;
      } else {
        termine = `${cug} ${di(ancF)} ${ascendente(k, ancF)}`;
        frase = `${nB} è ${art(F)} ${cug} di ${segnaNome(g, suA[k])}, ${art(ancF)} ${ascendente(k, ancF)} di ${nA}`;
      }
    } else {
      // B discende da un cugino/a di A
      const k = b - a;
      const cugino = g.get(giuB[a]);
      const cugF = cugino?.sesso === 'F';
      const cug = `${cugF ? 'cugina' : 'cugino'} di ${ord(a - 1)} grado`;
      if (k <= 2) {
        termine = `${k === 1 ? 'nipote' : 'pronipote'} di ${ord(a)} grado`;
        frase = `${nB} è ${articolo(termine, F)}${termine} di ${nA} (${discendente(k, F)} di ${segnaNome(g, giuB[a])}, ${cugF ? 'sua' : 'suo'} ${cug})`;
      } else {
        termine = `${discendente(k, F)} ${cugF ? 'di una cugina' : 'di un cugino'} di ${ord(a - 1)} grado`;
        frase = `${nB} è ${discendente(k, F)} di ${segnaNome(g, giuB[a])}, ${cug} di ${nA}`;
      }
    }
    if (mezza && a === 1 && b === 1) termine = `${F ? 'sorella' : 'fratello'} ${mezza}`;
    if (!frase) {
      frase = `${nB} è ${articolo(termine, F)}${termine} di ${nA}`;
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
  const nA = segnaNome(g, A.id), nB = segnaNome(g, B.id);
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
      ? `${nB} è ${articolo(termine, F)}${termine} di ${nA} (${F ? 'parente' : 'parente'} ${SF ? 'della moglie' : 'del marito'} ${segnaNome(g, S.id)})`
      : `${nB} è ${articolo(r.termine, F)}${r.termine} ${SF ? 'della moglie' : 'del marito'} di ${nA}, ${segnaNome(g, S.id)}`;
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
      ? `${nB} è ${articolo(termine, F)}${termine} di ${nA} (${F ? 'moglie' : 'marito'} di ${segnaNome(g, S.id)}, ${r.termine} di ${nA})`
      : `${nB} è ${F ? 'la moglie' : 'il marito'} di ${segnaNome(g, S.id)}, ${r.termine} di ${nA}`;
    out.push({ tipo: 'acquisita', termine: termine || `${F ? 'moglie' : 'marito'} di ${r.termine}`, frase, grado: null, su: r.su, giu: r.giu, percorso: [...r.percorso, B.id], comuni: r.comuni });
  }
  out.sort((x, y) => x.su + x.giu - (y.su + y.giu));
  return out;
}

/** Articolo davanti al nome della parentela: il padre, lo zio, l'antenato, la cugina. */
function articolo(parola: string, F: boolean): string {
  if (/^[aeiouàèéìòù]/i.test(parola)) return "l'";
  if (F) return 'la ';
  if (/^(z|s[^aeiouàèéìòù]|gn|ps|x|y)/i.test(parola)) return 'lo ';
  return 'il ';
}
/** «del padre», «dello zio», «dell'antenato», «della nonna». */
function de(parola: string, F: boolean, id?: string): string {
  return ({ 'il ': 'del ', 'lo ': 'dello ', "l'": "dell'", 'la ': 'della ' } as Record<string, string>)[articolo(parola, F)] + segnaParola(id, parola);
}

/**
 * Nome corto della parentela di sangue di y vista da x, dato il ramo che sale da x all'antenato comune (su: x … C)
 * e scende da lì a y (giu: C … y): «padre», «zia», «fratello del bisnonno», «cugina del padre», «figlio di un cugino».
 */
function nomeCorto(g: Grafo, su: string[], giu: string[]): string {
  const a = su.length - 1, b = giu.length - 1;
  const F = g.get(giu[b])?.sesso === 'F';
  const fem = (id?: string) => g.get(id)?.sesso === 'F';
  const cug = (n: number, f: boolean) => (f ? 'cugina' : 'cugino') + (n > 1 ? ` di ${ord(n)} grado` : '');
  if (a === 0 && b === 0) return '';
  const disc = (n: number, f: boolean) => (n <= 3 ? discendente(n, f) : `discendente alla ${n}ª generazione`);
  if (b === 0) return ascendente(a, F);
  if (a === 0) return disc(b, F);
  if (b === 1) {
    if (a === 1) return F ? 'sorella' : 'fratello';
    if (a === 2) return F ? 'zia' : 'zio';
    if (a === 3) return F ? 'prozia' : 'prozio';
    const anc = su[a - 1];
    return `${F ? 'sorella' : 'fratello'} ${de(ascendente(a - 1, fem(anc)), fem(anc), anc)}`;
  }
  if (a === 1) {
    if (b === 2) return 'nipote';
    if (b === 3) return 'pronipote';
    return `discendente di ${segnaParola(giu[1], fem(giu[1]) ? 'una sorella' : 'un fratello')}`;
  }
  if (a === b) return cug(a - 1, F);
  if (a > b) {
    const anc = su[a - b];
    return `${cug(b - 1, F)} ${de(ascendente(a - b, fem(anc)), fem(anc), anc)}`;
  }
  const c = giu[a];
  return `${disc(b - a, F)} di ${segnaParola(c, fem(c) ? 'una cugina' : 'un cugino')}${a - 1 > 1 ? ` di ${ord(a - 1)} grado` : ''}`;
}

type Passo = 'su' | 'giu' | 'coniuge' | 'figli';

/**
 * La strada da A a B con meno matrimoni possibile e, a parità, con meno passi. Tra un matrimonio e l'altro si può solo
 * salire e poi scendere (così ogni tratto è una parentela di sangue con un nome). Chi ha avuto figli con qualcuno senza
 * un matrimonio scritto conta come un matrimonio.
 */
function stradaCorta(g: Grafo, da: string, a: string): { ids: string[]; passi: Passo[] } | null {
  const MATR = 1000;
  const k = (id: string, f: number) => `${f}|${id}`;
  const dist = new Map<string, number>();
  const prima = new Map<string, [string, Passo]>();
  // coda con priorità (heap binario): [costo, id, fase]; fase 0 = si può ancora salire, 1 = si sta scendendo
  const heap: [number, string, number][] = [];
  const metti = (x: [number, string, number]) => {
    heap.push(x);
    let i = heap.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; }
  };
  const togli = () => {
    const top = heap[0], ult = heap.pop()!;
    if (heap.length) {
      heap[0] = ult;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1; let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]]; i = m;
      }
    }
    return top;
  };
  const prova = (c: number, id: string, f: number, dal: string, passo: Passo) => {
    if (!g.persone.has(id)) return;
    const kk = k(id, f);
    if (dist.has(kk) && dist.get(kk)! <= c) return;
    dist.set(kk, c); prima.set(kk, [dal, passo]); metti([c, id, f]);
  };
  dist.set(k(da, 0), 0); metti([0, da, 0]);
  let fine = '';
  while (heap.length) {
    const [c, x, f] = togli();
    const kx = k(x, f);
    if (c > dist.get(kx)!) continue;
    if (x === a) { fine = kx; break; }
    const p = g.get(x);
    if (!p) continue;
    if (f === 0) for (const gid of [p.padre_id, p.madre_id]) if (gid) prova(c + 1, gid, 0, kx, 'su');
    const coniugi = new Set(g.coniugi(p).map((u) => u.coniuge.id));
    for (const ch of g.figli(p)) {
      prova(c + 1, ch.id, 1, kx, 'giu');
      const altro = ch.padre_id === p.id ? ch.madre_id : ch.padre_id;
      if (altro && altro !== p.id && !coniugi.has(altro)) prova(c + MATR + 1, altro, 0, kx, 'figli');
    }
    for (const s of coniugi) prova(c + MATR, s, 0, kx, 'coniuge');
  }
  if (!fine) return null;
  const ids: string[] = [], passi: Passo[] = [];
  let x = fine;
  while (x) {
    ids.unshift(x.slice(x.indexOf('|') + 1));
    const pr = prima.get(x);
    if (!pr) break;
    passi.unshift(pr[1]);
    x = pr[0];
  }
  return { ids, passi };
}

/** La strada detta in breve, partendo dal lato di B: «Il fratello del bisnonno di B: X, era sposato con Y, cugina del padre di A». */
function fraseBreve(g: Grafo, ids: string[], passi: Passo[]): string {
  // tratti di sangue (da A verso B) separati dai matrimoni
  const tratti: { n: string[]; cima: number }[] = [];
  const legami: Passo[] = [];
  let cur: string[] = [ids[0]];
  for (let i = 0; i < passi.length; i++) {
    if (passi[i] === 'coniuge' || passi[i] === 'figli') { tratti.push({ n: cur, cima: 0 }); legami.push(passi[i]); cur = [ids[i + 1]]; }
    else cur.push(ids[i + 1]);
  }
  tratti.push({ n: cur, cima: 0 });
  // la cima di ogni tratto: dopo l'ultimo passo in su
  let t = 0, pos = 0;
  for (let i = 0; i < passi.length; i++) {
    if (passi[i] === 'coniuge' || passi[i] === 'figli') { t++; pos = 0; continue; }
    pos++;
    if (passi[i] === 'su') tratti[t].cima = pos;
  }
  const nome = (id: string) => segnaNome(g, id);
  // parentela dell'ultimo nodo vista dal primo (versoB) o del primo vista dall'ultimo
  const daA = (tr: { n: string[]; cima: number }) => nomeCorto(g, tr.n.slice(0, tr.cima + 1), tr.n.slice(tr.cima));
  const daB = (tr: { n: string[]; cima: number }) => nomeCorto(g, tr.n.slice(tr.cima).reverse(), tr.n.slice(0, tr.cima + 1).reverse());
  const verbo = (l: Passo, chi: string, altro: string) => {
    const p = g.get(chi)!, q = g.get(altro)!;
    if (l === 'figli') return 'ha avuto figli con';
    const ora = p.vivo === 'si' && q.vivo === 'si' && !p.morte && !q.morte;
    return `${ora ? 'è' : 'era'} ${p.sesso === 'F' ? 'sposata' : 'sposato'} con`;
  };
  const T = [...tratti].reverse(), L = [...legami].reverse();
  if (T.length < 2) return '';
  let s = '';
  for (let i = 0; i < T.length; i++) {
    const tr = T[i];
    const latoB = tr.n[tr.n.length - 1], latoA = tr.n[0];
    if (i === 0) {
      const r = daB(tr);
      s = r ? `${articolo(r, g.get(latoA)?.sesso === 'F')}${r} di ${nome(latoB)}: ${nome(latoA)},` : nome(latoB);
    } else {
      s += ` ${nome(latoB)}`;
      if (i === T.length - 1) {
        const r = daA(tr);
        if (r) s += `, ${r} di ${nome(latoA)}`;
        break;
      }
      const r = daB(tr);
      s += r ? `; ${articolo(r, g.get(latoA)?.sesso === 'F')}${r} di ${nome(latoB)}: ${nome(latoA)},` : `; ${nome(latoB)}`;
      if (!r) { s += ` ${verbo(L[i], latoA, T[i + 1].n[T[i + 1].n.length - 1]).replace(' con', ' anche con')}`; continue; }
    }
    s += ` ${verbo(L[i], latoA, T[i + 1].n[T[i + 1].n.length - 1])}`;
  }
  return s.charAt(0).toUpperCase() + s.slice(1) + '.';
}

/** Collegamento passando per genitori, figli e matrimoni: quello con meno matrimoni e, a parità, il più corto. */
function collegamento(g: Grafo, A: Persona, B: Persona): Relazione | null {
  const st = stradaCorta(g, A.id, B.id);
  if (!st) return null;
  const { ids: percorso, passi: tipi } = st;
  const passi: string[] = [];
  for (let i = 1; i < percorso.length; i++) {
    const a = g.get(percorso[i])!;
    const F = a.sesso === 'F';
    const t = tipi[i - 1];
    if (t === 'figli') { passi.push(`ha avuto figli con ${segnaNome(g, a.id)}`); continue; }
    const r = t === 'su' ? (F ? 'madre' : 'padre') : t === 'giu' ? (F ? 'figlia' : 'figlio') : (F ? 'moglie' : 'marito');
    passi.push(`${F ? 'la' : 'il'} ${r} è ${segnaNome(g, a.id)}`);
  }
  return {
    tipo: 'collegamento',
    termine: 'nessuna parentela di sangue',
    frase: `Non risultano parenti di sangue, ma sono collegati: partendo da ${segnaNome(g, A.id)}, ${passi.join('; poi ')}`,
    breve: fraseBreve(g, percorso, tipi),
    grado: null, su: 0, giu: 0, percorso, comuni: [],
  };
}

export function parentela(g: Grafo, aId: string, bId: string): Relazione[] {
  const A = g.get(aId), B = g.get(bId);
  if (!A || !B) return [];
  if (aId === bId) return [{ tipo: 'stessa', frase: 'È la stessa persona.', termine: 'stessa persona', grado: 0, su: 0, giu: 0, percorso: [aId], comuni: [] }];
  const s = sangue(g, aId, bId);
  const acq = acquisita(g, A, B);
  const c = s.length || acq.length ? null : collegamento(g, A, B);
  // le frasi escono pulite; i pezzi tengono le persone a cui si riferiscono
  return (c ? [c] : [...s, ...acq]).map((r) => ({
    ...r, frase: pulisci(r.frase), pezzi: aPezzi(r.frase),
    ...(r.breve ? { breve: pulisci(r.breve), pezziBreve: aPezzi(r.breve) } : {}),
  }));
}
