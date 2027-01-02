// Il disegno dell'albero intero (tutta la famiglia o tutto il paese), senza React: si usa nella pagina
// e anche in un worker, che prepara in sottofondo l'albero di tutto il paese (vedi paese.ts).
// Generazioni in righe, coppie come blocchi; tra tutti gli ordini provati vince l'albero più stretto,
// e a parità di larghezza quello con le linee più corte.

import { nomeCompleto, perNascita, generazioniSopra, type Grafo } from '../../lib/albero/grafo';
import { H, cella, misuraCelle, misuraPersone, firmaCaratteri, type Cella, type Nodo } from './disegno';

const GC = 16;     // spazio tra marito e moglie
const GF = 24;     // spazio tra fratelli (stessi genitori)
const GU = 84;     // spazio tra famiglie diverse: ogni gruppo di fratelli resta staccato
const SOPRA = 24;  // dal fondo dei genitori alla prima linea dei figli
const SOTTO = 28;  // dall'ultima linea alla cima dei figli
const CORSIA = 18; // famiglie le cui linee si sovrapporrebbero vanno ad altezze diverse
const SALTO = 5;   // raggio del salto di una linea orizzontale sopra una verticale che incrocia
const PRESTO = 400; // oltre queste persone l'ordine dei rami si sceglie in modo veloce, non provando ogni posto
const VOLTE = 120;  // quante volte si riordina, nel modo veloce
/** Inchiostri delle linee: ogni coppia ha il suo colore, due famiglie vicine non hanno mai lo stesso. */
export const INCHIOSTRI = ['#2f6b4f', '#b0472c', '#2d5a8c', '#97701b', '#7a3d6e', '#1f7a7a', '#5c4a8a', '#8a3b3b'];

/** Chi si è sposato più volte ha una linea di matrimonio per parte: ognuna sta alla sua altezza nel riquadro, se no sembrano
 *  una linea sola che lega tutti (regola del 2/1/2027). Per `n` matrimoni di fila, a che punto dell'altezza va ognuno. */
const altezzeNozze = (n: number): number[] => Array.from({ length: n }, (_, i) => {
  const posto = n < 4 ? i : i % 2 ? Math.ceil(n / 2) + (i - 1) / 2 : i / 2; // da quattro in su, alternate: due vicine restano ben distanti
  return 0.26 + (0.48 * posto) / (n - 1);
});
/** Da una fila di riquadri, i matrimoni che ne hanno un altro accanto: per ognuno quanto sta sopra (−) o sotto (+) il mezzo
 *  (chiave: i due id in ordine). Chi ha un matrimonio solo non c'è: la sua linea resta a metà. */
export function scartiNozze(fila: string[], sposati: (a: string, b: string) => boolean, alto: (id: string) => number, su = new Map<string, number>()): Map<string, number> {
  for (let i = 0; i + 1 < fila.length; i++) {
    let j = i;
    while (j + 1 < fila.length && fila[j] && fila[j + 1] && sposati(fila[j], fila[j + 1])) j++;
    if (j - i < 2) continue;
    const h = Math.min(...fila.slice(i, j + 1).map(alto));
    altezzeNozze(j - i).forEach((q, k) => su.set([fila[i + k], fila[i + k + 1]].sort().join('|'), (q - 0.5) * h));
    i = j - 1;
  }
  return su;
}

type Unita = { n: number; membri: string[]; gen: number; x: number; w: number; su: number[]; giu: number[] };
export type DisegnoIntero = {
  /** l'altezza delle righe con cui è stato fatto il disegno (le celle si mettono in riga con questa) */
  hr: number;
  nodi: Nodo[]; archi: { d: string; c: string; da: number; a: number }[]; coppie: string[]; minX: number; maxX: number; minY: number; maxY: number; quante: number;
  /** la linea che porta dai genitori a ogni figlio, e la linea di ogni matrimonio (chiave: i due id in ordine): servono per evidenziare un ramo */
  lineaFiglio: Record<string, string>; nozze: Record<string, string>; coloreFiglio: Record<string, string>;
  /** la riga (generazione) di ognuno, e quella di ogni matrimonio: servono per mostrare solo alcune generazioni */
  riga: Record<string, number>; righeCoppie: number[];
  /** quanto è larga la disposizione scelta e quanto sono lunghe le sue linee: serve a scegliere tra i modi provati in lavori separati */
  costo?: number[];
  /** disegno a cerchio (cerchio.ts): si inquadra sempre per intero */
  tondo?: boolean;
  /** nel cerchio: gli anelli leggeri delle generazioni, sotto a tutto */
  anelli?: string[];
};

/** La riga di ognuno rispetto alla persona scelta (0 = la sua, −1 = genitori, +1 = figli): gli antenati fino a `su`
 *  generazioni sopra e tutti i loro discendenti fino a `giu` generazioni sotto la persona. */
export function livelli(g: Grafo, id: string, su: number, giu: number): Map<string, number> {
  const liv = new Map<string, number>([[id, 0]]);
  for (const [a, dist] of g.antenati(id, su)) liv.set(a, -dist);
  const coda = [...liv.keys()];
  while (coda.length) {
    const x = coda.shift()!;
    const l = liv.get(x)!;
    if (l >= giu) continue;
    for (const f of g.figli(g.get(x)!)) {
      const prima = liv.get(f.id);
      if (prima === undefined || l + 1 < prima) { liv.set(f.id, l + 1); coda.push(f.id); }
    }
  }
  return liv;
}

/** Chi mostrare: antenati e discendenti come in `livelli`, con mariti e mogli; senza persona, tutti (o il gruppo dato). */
export function scegliPersone(g: Grafo, id: string | null, su: number, giu = 99, gruppo?: string[]): Set<string> {
  if (!id) return new Set(gruppo ?? g.persone.keys());
  const s = new Set(livelli(g, id, su, giu).keys());
  for (const x of [...s]) for (const { coniuge } of g.coniugi(g.get(x)!)) s.add(coniuge.id);
  return s;
}

/** Il ramo diretto di una persona: lei, tutti i suoi antenati e tutti i suoi discendenti, con mariti e mogli (le coppie
 *  restano unite), senza fratelli, zii, cugini e le loro famiglie. È «Solo il ramo» di «Come sono parenti» applicato a una persona. */
export function ramoDi(g: Grafo, id: string): Set<string> {
  const s = new Set<string>([id, ...g.antenati(id).keys(), ...g.discendenti(id).keys()]);
  for (const x of [...s]) for (const { coniuge } of g.coniugi(g.get(x)!)) s.add(coniuge.id);
  return s;
}

/** Il percorso di chi si tocca in un albero: il suo ramo, solo tra le persone disegnate e collegate a lui. */
export function percorsoDi(g: Grafo, d: DisegnoIntero, id: string): Set<string> {
  const ramo = ramoDi(g, id), ci = new Set(d.nodi.map((n) => n.id)), out = new Set<string>([id]);
  for (const x of out) {
    const p = g.get(x)!;
    for (const y of [p.padre_id, p.madre_id, ...g.figli(p).map((f) => f.id), ...g.coniugi(p).map((c) => c.coniuge.id)]) if (y && ramo.has(y) && ci.has(y)) out.add(y);
  }
  return out;
}

/** Le linee che uniscono tra loro le persone di `chi`: genitori – figlio (con il colore della coppia) e marito – moglie. */
export function lineeTra(g: Grafo, d: DisegnoIntero, chi: Set<string>): { d: string; c?: string }[] {
  const out: { d: string; c?: string }[] = [];
  for (const x of chi) {
    const p = g.get(x)!;
    if (d.lineaFiglio[x] && ((p.padre_id && chi.has(p.padre_id)) || (p.madre_id && chi.has(p.madre_id)))) out.push({ d: d.lineaFiglio[x], c: d.coloreFiglio[x] });
    for (const { coniuge } of g.coniugi(p)) {
      const nozze = x < coniuge.id && chi.has(coniuge.id) && d.nozze[[x, coniuge.id].sort().join('|')];
      if (nozze) out.push({ d: nozze });
    }
  }
  return out;
}

/** Confronto tra due disposizioni: conta la prima voce (a meno di 1 px); se sono pari, la seconda, e così via. Vero se `a` è meglio di `b`. */
export function meglioCosto(a: number[], b: number[]): boolean {
  for (let i = 0; i < a.length; i++) {
    if (Math.abs(a[i] - b[i]) <= (i === 0 ? 1 : 0.5)) continue;
    return a[i] < b[i];
  }
  return false;
}

/** Il nome di un albero separato: i cognomi più frequenti se è grande, se no il capostipite. */
export function nomeAlbero(g: Grafo, ids: string[]): string {
  const n = ids.length;
  const persone = ids.map((x) => g.get(x)!);
  if (n === 1) return `${nomeCompleto(persone[0])} (senza parenti nell'albero)`;
  if (n >= 20) {
    const conta = new Map<string, number>();
    for (const p of persone) if (p.cognome) conta.set(p.cognome, (conta.get(p.cognome) || 0) + 1);
    const primi = [...conta].sort((a, b) => b[1] - a[1]).slice(0, 3).map((x) => x[0]);
    return `${primi.join(', ')} e altri · ${n} persone`;
  }
  const capo = persone.filter((p) => !g.padre(p) && !g.madre(p))
    .sort((a, b) => g.discendenti(b.id).size - g.discendenti(a.id).size || perNascita(a, b))[0] || persone[0];
  return `${nomeCompleto(capo)} e famiglia · ${n} persone`;
}

/**
 * Una catena di matrimoni (lei, il primo marito, la prima moglie del secondo marito…) messa in fila: la fila più lunga di persone
 * sposate una con l'altra, preferendo accanto le coppie con figli; chi non ci entra sta al capo più vicino al suo coniuge, e lo lega il ponte.
 */
function inFila(g: Grafo, catena: string[], passo: Map<string, number> | null): string[] {
  const ci = new Set(catena);
  const con = new Map(catena.map((x) => [x, [...new Set(g.coniugi(g.get(x)!).map((c) => c.coniuge.id))].filter((c) => ci.has(c))]));
  const valore = (a: string, b: string) => 1000 + g.figli(g.get(a)!).filter((f) => f.padre_id === b || f.madre_id === b).length;
  let fila: string[] = [], punti = -1, prove = 0;
  const cerca = (giro: string[], somma: number) => {
    if (somma > punti) { punti = somma; fila = [...giro]; }
    const ultimo = giro[giro.length - 1];
    for (const c of con.get(ultimo)!) if (!giro.includes(c) && ++prove < 20000) cerca([...giro, c], somma + valore(ultimo, c));
  };
  for (const x of catena) cerca([x], 0);
  for (let resto = catena.filter((x) => !fila.includes(x)); resto.length; resto = resto.filter((x) => !fila.includes(x))) {
    const x = resto.find((r) => con.get(r)!.some((c) => fila.includes(c)));
    if (!x) { fila.push(...resto); break; }
    const i = fila.findIndex((c) => con.get(x)!.includes(c));
    if (i < fila.length / 2) fila.unshift(x); else fila.push(x);
  }
  // da che parte comincia: con un percorso, da chi ci arriva prima; se no dal verso in cui più mariti stanno a sinistra della moglie
  const peso = (l: string[]) => l.reduce((s, x, i) => {
    if (passo) return s + (passo.has(x) ? passo.get(x)! * i : 0);
    return s + (i && g.get(l[i - 1])!.sesso === 'M' && con.get(x)!.includes(l[i - 1]) ? valore(l[i - 1], x) : 0);
  }, 0);
  const alContrario = [...fila].reverse();
  return peso(alContrario) > peso(fila) ? alContrario : fila;
}

/** I modi provati per mettere in fila i fratelli (vedi sotto); si restringono solo nelle prove. */
export type ModoFratelli = 'stretto' | 'magro' | 'linee';
export const TUTTI_I_MODI: ModoFratelli[] = ['stretto', 'magro', 'linee'];

/**
 * La riga (generazione) di ogni persona: genitore una riga sopra, figlio una sotto, coniugi sulla stessa riga.
 * Si parte dalla persona scelta e si va di parente in parente. Se però nello stesso gruppo due strade
 * non tornano (es. due parenti di generazioni diverse sposati tra loro, come cugini di quarto grado con un
 * ramo più lungo dell'altro), allora le righe si rifanno per coppie: i coniugi restano accanto, ogni figlio
 * sta sotto TUTTI e due i genitori e, dove serve, una linea scende di più righe (regola del 14/12/2026:
 * prima una coppia di antenati poteva finire sulla riga del figlio e il legame spariva dal disegno).
 */
export function generazioni(g: Grafo, S: Set<string>, fuoco: string | null): Map<string, number> {
  const gen = new Map<string, number>();
  const semi = [...(fuoco && S.has(fuoco) ? [fuoco] : []), ...[...S].sort((a, b) => perNascita(g.get(a)!, g.get(b)!))];
  for (const seme of semi) {
    if (gen.has(seme)) continue;
    const comp: string[] = [];
    gen.set(seme, 0);
    const coda = [seme];
    while (coda.length) {
      const x = coda.shift()!;
      comp.push(x);
      const p = g.get(x)!, gx = gen.get(x)!;
      const vicini: [string | null | undefined, number][] = [
        [p.padre_id, gx - 1], [p.madre_id, gx - 1],
        ...g.figli(p).map((f) => [f.id, gx + 1] as [string, number]),
        ...g.coniugi(p).map((c) => [c.coniuge.id, gx] as [string, number]),
      ];
      for (const [y, gy] of vicini) if (y && S.has(y) && !gen.has(y)) { gen.set(y, gy); coda.push(y); }
    }
    if (!righeGiuste(g, S, comp, gen)) righePerCoppie(g, S, comp, gen);
    const min = Math.min(...comp.map((x) => gen.get(x)!));
    for (const x of comp) gen.set(x, gen.get(x)! - min);
  }
  return gen;
}

/** Ogni figlio sta sotto i genitori (anche più righe sotto) e ogni coppia sta sulla stessa riga? */
function righeGiuste(g: Grafo, S: Set<string>, comp: string[], gen: Map<string, number>): boolean {
  for (const x of comp) {
    const p = g.get(x)!, gx = gen.get(x)!;
    for (const y of [p.padre_id, p.madre_id]) if (y && S.has(y) && gx - gen.get(y)! < 1) return false;
    for (const c of g.coniugi(p)) if (S.has(c.coniuge.id) && gen.get(c.coniuge.id) !== gx) return false;
  }
  return true;
}

/**
 * Righe rifatte per coppie: i coniugi formano un gruppo e ogni gruppo sta almeno una riga sotto i gruppi dei
 * genitori; dove serve una linea scende di più righe, e si cerca di farne il meno possibile. Se i dati fanno un giro (es. sposato con un proprio
 * antenato) si lasciano le righe di prima.
 */
function righePerCoppie(g: Grafo, S: Set<string>, comp: string[], gen: Map<string, number>) {
  const capo = new Map<string, string>(comp.map((x) => [x, x]));
  const trova = (x: string): string => { while (capo.get(x) !== x) { capo.set(x, capo.get(capo.get(x)!)!); x = capo.get(x)!; } return x; };
  for (const x of comp) for (const c of g.coniugi(g.get(x)!)) if (capo.has(c.coniuge.id)) capo.set(trova(c.coniuge.id), trova(x));
  const figli = new Map<string, Set<string>>(), entrano = new Map<string, number>();
  for (const x of comp) { const k = trova(x); if (!figli.has(k)) { figli.set(k, new Set()); entrano.set(k, 0); } }
  for (const x of comp) {
    const p = g.get(x)!, b = trova(x);
    for (const y of [p.padre_id, p.madre_id]) {
      if (!y || !S.has(y) || !capo.has(y)) continue;
      const a = trova(y);
      if (a === b) return;
      if (!figli.get(a)!.has(b)) { figli.get(a)!.add(b); entrano.set(b, entrano.get(b)! + 1); }
    }
  }
  const ordine: string[] = [...figli.keys()].filter((k) => entrano.get(k) === 0);
  for (let i = 0; i < ordine.length; i++) for (const b of figli.get(ordine[i])!) { entrano.set(b, entrano.get(b)! - 1); if (entrano.get(b) === 0) ordine.push(b); }
  if (ordine.length !== figli.size) return;
  // una linea per figlio, dal gruppo dei genitori al suo
  const su = new Map<string, Map<string, number>>(), giu = new Map<string, Map<string, number>>();
  for (const k of figli.keys()) { su.set(k, new Map()); giu.set(k, new Map()); }
  for (const x of comp) {
    const p = g.get(x)!, b = trova(x);
    const gs = new Set([p.padre_id, p.madre_id].filter((y): y is string => !!y && capo.has(y)).map(trova));
    for (const a of gs) { su.get(b)!.set(a, (su.get(b)!.get(a) ?? 0) + 1); giu.get(a)!.set(b, (giu.get(a)!.get(b) ?? 0) + 1); }
  }
  /** Da righe di partenza: chi sta sopra o accanto a un genitore scende (con i suoi discendenti); poi ogni gruppo
   *  si sposta, tra genitori e figli, dove le linee lunghe sono meno. Torna le righe e quante righe in più fanno le linee. */
  const sistema = (riga: Map<string, number>): [Map<string, number>, number] => {
    for (const a of ordine) for (const b of figli.get(a)!) riga.set(b, Math.max(riga.get(b)!, riga.get(a)! + 1));
    for (let giro = 0, mosso = true; mosso && giro < 50; giro++) {
      mosso = false;
      for (const k of ordine) {
        let lo = -Infinity, hi = Infinity, pend = 0;
        for (const [a, n] of su.get(k)!) { lo = Math.max(lo, riga.get(a)! + 1); pend += n; }
        for (const [b, n] of giu.get(k)!) { hi = Math.min(hi, riga.get(b)! - 1); pend -= n; }
        const r = riga.get(k)!, nuova = pend > 0 ? lo : pend < 0 ? hi : r;
        if (Number.isFinite(nuova) && nuova !== r) { riga.set(k, nuova); mosso = true; }
      }
    }
    let costo = 0;
    for (const [b, m] of su) for (const [a, n] of m) costo += n * (riga.get(b)! - riga.get(a)! - 1);
    return [riga, costo];
  };
  // due partenze, si tiene quella con le linee più corte (a pari, la prima: linee lunghe in cima, verso gli antenati)
  // 1) strada più lunga dall'alto, poi chi ha figli scende fin sopra il figlio più in alto
  const r1 = new Map<string, number>(ordine.map((k) => [k, 0]));
  for (const a of ordine) for (const b of figli.get(a)!) r1.set(b, Math.max(r1.get(b)!, r1.get(a)! + 1));
  for (let i = ordine.length - 1; i >= 0; i--) {
    const f = [...figli.get(ordine[i])!];
    if (f.length) r1.set(ordine[i], Math.min(...f.map((b) => r1.get(b)!)) - 1);
  }
  // 2) le righe di prima (la coppia sulla riga più bassa dei due): si sposta solo chi non ci sta
  const r2 = new Map<string, number>();
  for (const x of comp) { const k = trova(x); r2.set(k, Math.max(r2.get(k) ?? -Infinity, gen.get(x)!)); }
  const [a1, c1] = sistema(r1), [a2, c2] = sistema(r2);
  const riga = c2 < c1 ? a2 : a1;
  for (const x of comp) gen.set(x, riga.get(trova(x))!);
}

/**
 * `strada`: se c'è, è un percorso da una persona all'altra (la parentela): allora ogni cosa sta nell'ordine
 * del percorso, da sinistra a destra (coppie, fratelli, rami), così la strada si legge senza linee che si incrociano.
 */
export function disponiIntero(g: Grafo, S: Set<string>, fuoco: string | null, modi: ModoFratelli[] = TUTTI_I_MODI, strada?: string[], avanza?: (frazione: number) => void): DisegnoIntero {
  // l'avanzamento del lavoro (da 0 a 1, solo in avanti), per la barra di chi aspetta: si dice al massimo dieci volte al secondo
  let fatto = 0, dettoAlle = 0;
  const prog = (f: number) => {
    if (!avanza) return;
    fatto = Math.max(fatto, Math.min(1, f));
    const t = Date.now();
    if (t - dettoAlle < 100 && fatto < 1) return;
    dettoAlle = t;
    avanza(fatto);
  };
  const passo = strada ? new Map(strada.map((id, i) => [id, i])) : null;
  // ogni cella grande quanto le sue scritte; W e H sono la più larga e la più alta
  misuraPersone([...S].map((x) => g.get(x)!), g);
  const celle = new Map<string, Cella>([...S].map((x) => [x, cella(g.get(x)!, g)]));
  misuraCelle(celle.values());
  const lw = (id: string) => celle.get(id)!.w, lh = (id: string) => celle.get(id)!.h;
  // 1) generazioni: genitore = -1, figlio = +1, coniuge = stessa riga (per ogni gruppo collegato)
  const gen = generazioni(g, S, fuoco);
  prog(0.005);

  // 2) unità: una persona con i suoi coniugi accanto (marito a sinistra), e i coniugi dei coniugi: chi è legato da una catena di
  //    matrimoni sta tutto insieme, se no l'altro marito di una moglie resterebbe staccato (e senza linea)
  const unita: Unita[] = [];
  const unitaDi = new Map<string, number>();
  const ordine = [...S].sort((a, b) => gen.get(a)! - gen.get(b)! || perNascita(g.get(a)!, g.get(b)!));
  const coniugiLiberi = (id: string, gn: number | undefined) => g.coniugi(g.get(id)!).map((c) => c.coniuge.id).filter((c) => S.has(c) && !unitaDi.has(c) && gen.get(c) === gn);
  for (let x of ordine) {
    if (unitaDi.has(x)) continue;
    let coniugi = coniugiLiberi(x, gen.get(x));
    // chi ha più coniugi sta al centro dell'unità, con ognuno dei suoi accanto: se si parte da una moglie (o un marito)
    // il cui coniuge ha altri coniugi, si parte da lui, se no le altre coppie resterebbero staccate (e senza linea)
    if (coniugi.length === 1) {
      const altri = coniugiLiberi(coniugi[0], gen.get(x)).filter((c) => c !== x);
      if (altri.length) { x = coniugi[0]; coniugi = coniugiLiberi(x, gen.get(x)); }
    }
    const catena = [x];
    for (const y of catena) for (const c of coniugiLiberi(y, gen.get(x))) if (!catena.includes(c)) catena.push(c);
    const p = g.get(x)!;
    let membri = [x, ...coniugi];
    if (coniugi.length === 1 && p.sesso === 'F' && g.get(coniugi[0])?.sesso !== 'F') membri = [coniugi[0], x];
    if (coniugi.length > 1) membri = [coniugi[1], x, coniugi[0], ...coniugi.slice(2)];
    if (passo && membri.length < 3) membri.sort((a, b) => (passo.get(a) ?? Infinity) - (passo.get(b) ?? Infinity));
    else if (passo) {
      // più coniugi: la persona resta in mezzo e ogni coppia resta unita; da che parte va ciascun coniuge lo decide
      // la strada (chi porta ai primi passi a sinistra), con le linee che non si incrociano
      const prima = (c: string) => Math.min(passo.get(c) ?? Infinity, ...g.figli(g.get(c)!).map((f) => passo.get(f.id) ?? Infinity));
      const sp = [...coniugi].sort((a, b) => prima(a) - prima(b));
      membri = [sp[0], x, ...sp.slice(1)];
    }
    if (catena.length > membri.length) membri = inFila(g, catena, passo);
    const u: Unita = { n: unita.length, membri, gen: gen.get(x)!, x: 0, w: membri.reduce((t, m) => t + lw(m), 0) + (membri.length - 1) * GC, su: [], giu: [] };
    unita.push(u);
    for (const m of membri) unitaDi.set(m, u.n);
  }
  for (const u of unita) {
    for (const m of u.membri) {
      const p = g.get(m)!;
      for (const gid of [p.padre_id, p.madre_id]) {
        const pu = gid && S.has(gid) ? unitaDi.get(gid) : undefined;
        if (pu !== undefined && pu !== u.n && !u.su.includes(pu)) { u.su.push(pu); unita[pu].giu.push(u.n); }
      }
    }
  }

  prog(0.01);
  // 3) ogni coppia ha UNA famiglia d'origine in cui sta disegnata (quella del marito, o quella che porta
  //    alla persona scelta); i figli stanno tutti sotto i genitori, a blocchi che non si mescolano
  const anniU = (u: Unita) => Math.min(...u.membri.map((m) => g.annoNascita(g.get(m)!, true) ?? 9999));
  const famiglia = (pid: string) => {
    const p = g.get(pid)!;
    const pa = p.padre_id && S.has(p.padre_id) ? p.padre_id : '', ma = p.madre_id && S.has(p.madre_id) ? p.madre_id : '';
    return pa || ma ? `${pa}|${ma}` : '';
  };
  const fuocoU = fuoco ? unitaDi.get(fuoco) : undefined;
  const sue = new Set<number>();
  if (fuocoU !== undefined) { const sali = (i: number) => { if (sue.has(i)) return; sue.add(i); unita[i].su.forEach(sali); }; sali(fuocoU); }
  const primario = new Map<number, number>();
  const figliT = new Map<number, Unita[]>();
  for (const u of unita) {
    const ok = u.su.filter((k) => unita[k].gen < u.gen);
    if (!ok.length) continue;
    const k = ok.find((x) => sue.has(x)) ?? ok[0];
    primario.set(u.n, k);
    if (!figliT.has(k)) figliT.set(k, []);
    figliT.get(k)!.push(u);
  }
  // figli in ordine: prima per coppia di genitori (se più matrimoni), poi per nascita
  for (const l of figliT.values()) {
    const fam = (u: Unita) => u.membri.map(famiglia).find(Boolean) || '';
    l.sort((x, y) => fam(x).localeCompare(fam(y)) || anniU(x) - anniU(y));
  }

  prog(0.02);
  // 4) disposizione a blocchi: ogni sotto-albero ha un contorno (dove comincia e dove finisce ciascuna riga) e si
  //    accosta al vicino il più possibile, con poco spazio tra fratelli e più spazio tra famiglie diverse
  const NG = Math.max(0, ...unita.map((u) => u.gen)) + 1;
  type Contorno = { l: Float64Array; r: Float64Array };
  const vuoto = (): Contorno => ({ l: new Float64Array(NG).fill(Infinity), r: new Float64Array(NG).fill(-Infinity) });
  const unaRiga = (gn: number, da: number, a: number) => { const c = vuoto(); c.l[gn] = da; c.r[gn] = a; return c; };
  const rel = new Map<number, number>();
  /** Di quanto spostare dx perché stia subito a destra di sx: nella riga gn0 basta lo spazio stretto, nelle altre GU. */
  const accosta = (sx: Contorno | null, dx: Contorno, stretto: number, gn0: number) => {
    if (!sx) return 0;
    let off = -Infinity, maxR = -Infinity, minL = Infinity;
    for (let gn = 0; gn < NG; gn++) {
      const l = dx.l[gn], r = sx.r[gn];
      if (r > maxR) maxR = r;
      if (l < minL) minL = l;
      if (l !== Infinity && r !== -Infinity) { const o = r + (gn === gn0 ? stretto : GU) - l; if (o > off) off = o; }
    }
    return off === -Infinity ? maxR + GU - minL : off;
  };
  const unisci = (into: Contorno, c: Contorno, off: number) => {
    for (let gn = 0; gn < NG; gn++) {
      if (c.l[gn] === Infinity) continue;
      if (c.l[gn] + off < into.l[gn]) into.l[gn] = c.l[gn] + off;
      if (c.r[gn] + off > into.r[gn]) into.r[gn] = c.r[gn] + off;
    }
  };
  const ampiezza = (c: Contorno) => { let a = Infinity, b = -Infinity; for (let gn = 0; gn < NG; gn++) { if (c.l[gn] < a) a = c.l[gn]; if (c.r[gn] > b) b = c.r[gn]; } return b - a; };
  /** La somma delle righe: a parità di larghezza, un blocco più "magro" si incastra meglio con i vicini. */
  const profilo = (c: Contorno) => { let t = 0; for (let gn = 0; gn < NG; gn++) if (c.l[gn] !== Infinity) t += c.r[gn] - c.l[gn]; return t; };
  // punti esatti delle linee dentro una coppia: il centro di una persona, o il mezzo tra marito e moglie
  const centroMembro = (u: Unita, i: number) => { let x = 0; for (let j = 0; j < i; j++) x += lw(u.membri[j]) + GC; return x + lw(u.membri[i]) / 2; };
  const daGenitori = (m: string, u: Unita) => { const q = g.get(m)!; return [q.padre_id, q.madre_id].filter((x): x is string => !!x && unitaDi.get(x) === u.n); };
  const ancoraSu = (u: Unita, c: Unita) => {
    for (const m of c.membri) {
      const idx = daGenitori(m, u).map((x) => u.membri.indexOf(x)).sort((a, b) => a - b);
      if (!idx.length) continue;
      if (idx.length === 2 && idx[1] - idx[0] === 1) return centroMembro(u, idx[0]) + lw(u.membri[idx[0]]) / 2 + GC / 2;
      return centroMembro(u, idx[0]);
    }
    return u.w / 2;
  };
  const ancoraGiu = (c: Unita, u: Unita) => {
    const i = c.membri.findIndex((m) => daGenitori(m, u).length > 0);
    return i < 0 ? c.w / 2 : centroMembro(c, i);
  };
  // confronto tra due disposizioni: conta la prima voce (a meno di 1 px); se sono pari, la seconda, e così via
  const meglio = meglioCosto;
  // da che parte stanno i genitori del coniuge (−1 a sinistra, +1 a destra): si misura sulla disposizione del giro prima
  const verso = new Map<number, number>();
  const nato = new Map<number, number>(); // posto tra i fratelli in ordine di nascita
  for (const l of figliT.values()) l.forEach((u, i) => nato.set(u.n, i));
  // Modi di mettere in fila i fratelli; si provano tutti e si tiene l'albero più stretto (a parità, linee più corte):
  //  'stretto' = il gruppo più stretto; 'magro' = il gruppo con le righe più corte (si incastra meglio); 'linee' = solo linee corte
  let modoFigli: ModoFratelli = 'stretto';
  /** L'ordine dei fratelli: chi ha sposato qualcuno di una famiglia che sta a sinistra va a sinistra (linee corte),
   *  poi l'ordine di nascita; nei modi 'stretto' e 'magro' prima di tutto conta quanto è largo il gruppo. */
  const ordinaFigli = (kids: Unita[], cc: Map<number, Contorno>): Unita[] => {
    if (kids.length < 2) return kids;
    const base = [...kids].sort((a, b) => (verso.get(a.n) || 0) - (verso.get(b.n) || 0) || nato.get(a.n)! - nato.get(b.n)!);
    if (modoFigli === 'linee') return base;
    const ins = vuoto();
    // prima di tutto: chi ha sposato qualcuno di un'altra famiglia sta all'estremità del gruppo, dalla parte
    // di quella famiglia (sv = quante coppie di fratelli sono al contrario); così la linea dei genitori del
    // coniuge non passa in mezzo ai fratelli e lui non sembra figlio di questi genitori.
    // Poi la larghezza (o le righe), che può solo crescere aggiungendo fratelli: appena supera la migliore, si smette
    const costo = (ord: Unita[], mig: number[] | null) => {
      let sv = 0, inv = 0;
      for (let i = 0; i < ord.length; i++) for (let j = i + 1; j < ord.length; j++) {
        if ((verso.get(ord[i].n) || 0) > (verso.get(ord[j].n) || 0)) sv++;
        if (nato.get(ord[i].n)! > nato.get(ord[j].n)!) inv++;
      }
      if (mig && sv * 100 > mig[0]) return null;
      const limite = mig && sv * 100 === mig[0] ? mig[1] : Infinity;
      ins.l.fill(Infinity); ins.r.fill(-Infinity);
      for (let i = 0; i < ord.length; i++) {
        const k = cc.get(ord[i].n)!;
        unisci(ins, k, i ? accosta(ins, k, GF, ord[i].gen) : 0);
        if ((modoFigli === 'magro' ? profilo(ins) : ampiezza(ins)) > limite + 1) return null;
      }
      const w = ampiezza(ins), p = profilo(ins);
      return modoFigli === 'magro' ? [sv * 100, p, w, inv] : [sv * 100, w, p, inv];
    };
    let best = base, bc = costo(base, null)!;
    const prova = (ord: Unita[]) => { const c = costo(ord, bc); if (!c || !meglio(c, bc)) return false; best = [...ord]; bc = c; return true; };
    if (kids.length <= 7) {
      // pochi fratelli: si provano tutti gli ordini possibili (algoritmo di Heap)
      const a = [...base], cnt = new Array(a.length).fill(0);
      for (let i = 0; i < a.length;) {
        if (cnt[i] < i) { const k = i % 2 ? cnt[i] : 0; [a[k], a[i]] = [a[i], a[k]]; prova(a); cnt[i]++; i = 0; }
        else { cnt[i] = 0; i++; }
      }
    } else {
      // tanti fratelli: si sposta uno alla volta finché qualcosa migliora
      for (let giro = 0, cambiato = true; cambiato && giro < 20; giro++) {
        cambiato = false;
        const ora = [...best];
        for (let i = 0; i < ora.length && !cambiato; i++) {
          const senza = ora.filter((_, k) => k !== i);
          for (let j = 0; j <= senza.length; j++) if (j !== i && prova([...senza.slice(0, j), ora[i], ...senza.slice(j)])) { cambiato = true; break; }
        }
      }
    }
    return best;
  };
  const disponi = (u: Unita): Contorno => {
    let kids = figliT.get(u.n) || [];
    if (!kids.length) return unaRiga(u.gen, 0, u.w);
    const cc = new Map(kids.map((c) => [c.n, disponi(c)] as [number, Contorno]));
    kids = ordinaFigli(kids, cc);
    figliT.set(u.n, kids);
    let insieme: Contorno | null = null;
    const offs: number[] = [];
    for (const c of kids) {
      const k = cc.get(c.n)!;
      const off = accosta(insieme, k, GF, c.gen);
      offs.push(off);
      if (!insieme) insieme = vuoto();
      unisci(insieme, k, off);
    }
    // i genitori stanno esattamente sopra il mezzo dei figli: con un figlio solo la linea scende dritta
    const punti = kids.map((c, i) => offs[i] + ancoraGiu(c, u));
    let mezzo = (punti[0] + punti[punti.length - 1]) / 2;
    // se un figlio cade quasi sotto il mezzo, i genitori vanno proprio sopra di lui: niente gradini nella linea
    const vicino = punti.reduce((m, x) => (Math.abs(x - mezzo) < Math.abs(m - mezzo) ? x : m), punti[0]);
    if (Math.abs(vicino - mezzo) < 40) mezzo = vicino;
    const px = mezzo - ancoraSu(u, kids[0]);
    kids.forEach((c, i) => rel.set(c.n, offs[i] - px));
    const tutto = unaRiga(u.gen, 0, u.w);
    unisci(tutto, insieme!, -px);
    return tutto;
  };
  const radiceDi = new Map<number, number>();
  const radiciT = unita.filter((u) => !primario.has(u.n));
  const segna = (u: Unita, r: number) => { radiceDi.set(u.n, r); (figliT.get(u.n) || []).forEach((c) => segna(c, r)); };
  radiciT.forEach((r) => segna(r, r.n));
  // gli alberi legati da un matrimonio (coppia con genitori in due famiglie) partono uno accanto all'altro
  const legati = new Map<number, Set<number>>();
  for (const u of unita) for (const k of u.su) {
    const a = radiceDi.get(u.n)!, b = radiceDi.get(k)!;
    if (a === b) continue;
    if (!legati.has(a)) legati.set(a, new Set());
    if (!legati.has(b)) legati.set(b, new Set());
    legati.get(a)!.add(b); legati.get(b)!.add(a);
  }
  const grandezza = new Map<number, number>();
  for (const r of radiceDi.values()) grandezza.set(r, (grandezza.get(r) || 0) + 1);
  radiciT.sort((a, b) => Number(sue.has(b.n)) - Number(sue.has(a.n)) || (grandezza.get(b.n)! > 1 ? 1 : 0) - (grandezza.get(a.n)! > 1 ? 1 : 0) || a.gen - b.gen || anniU(a) - anniU(b));
  const ordineR: Unita[] = [];
  const messe = new Set<number>();
  const metti = (r: Unita) => {
    if (messe.has(r.n)) return;
    messe.add(r.n); ordineR.push(r);
    for (const x of radiciT) if (legati.get(r.n)?.has(x.n)) metti(x);
  };
  radiciT.forEach(metti);
  /** Il primo passo della strada che sta in questo ramo (la coppia e chi è disegnato sotto di lei). */
  const chiave = (u: Unita): number => Math.min(...u.membri.map((m) => passo?.get(m) ?? Infinity), ...(figliT.get(u.n) || []).map(chiave));
  if (passo) ordineR.sort((a, b) => chiave(a) - chiave(b));
  const posa = (u: Unita, x: number) => { u.x = x; (figliT.get(u.n) || []).forEach((c) => posa(c, x + rel.get(c.n)!)); };
  // l'avanzamento dentro la disposizione: ogni modo ha la sua fetta (0.06–0.90), e dentro il modo ogni disposizione completa la sua
  // (pesi e giri attesi misurati sull'albero del paese: la prima passata è la più lunga, le altre sempre meno; la barra così
  // sale di pari passo con il tempo che passa invece di fermarsi a metà)
  const PESI = [0.33, 0.29, 0.21, 0.17], GIRI_ATTESI = [20, 19, 15, 12];
  let modoDa = 0.02, modoAmp = 0.96, daT = 0.02, aT = 0.98, fetta = -1, scalaGiri = 1;
  const fase = (k: number, n: number) => {
    const da = n === 4 ? PESI.slice(0, k).reduce((x, y) => x + y, 0) : k / n;
    const a = n === 4 ? da + PESI[k] : (k + 1) / n;
    daT = modoDa + modoAmp * da; aT = modoDa + modoAmp * a; fetta = n === 4 ? k : -1;
  };
  const sub = (s: number) => prog(daT + (aT - daT) * s);
  /** Quanta parte della passata è fatta dopo `x` giri di riordino: in proporzione ai giri attesi, poi sempre più piano. */
  const quanto = (x: number) => {
    const E = (fetta >= 0 ? GIRI_ATTESI[fetta] : 15) * scalaGiri;
    return x < E ? (0.97 * x) / E : 1 - (0.03 * E) / x;
  };
  const disponiTutto = () => {
    rel.clear();
    // ogni ramo da solo: il suo contorno e la posizione interna di ogni coppia
    const contorni = new Map<number, Contorno>();
    const dentro = new Map<number, number>();
    for (const r of ordineR) { contorni.set(r.n, disponi(r)); posa(r, 0); }
    sub(0.04);
    for (const u of unita) dentro.set(u.n, u.x + u.w / 2);
    // i legami tra rami: una coppia e i genitori di uno dei due, che stanno in un altro ramo (a gruppi di 4 numeri)
    const R = ordineR.length, rami = [...ordineR], cont = rami.map((r) => contorni.get(r.n)!);
    const posto = new Map(rami.map((r, i) => [r.n, i]));
    const cmin = cont.map((c) => Math.min(...c.l)), cmax = cont.map((c) => Math.max(...c.r));
    const legami: number[] = [];
    for (const u of unita) for (const k of u.su) {
      const ra = radiceDi.get(u.n)!, rb = radiceDi.get(k)!;
      if (ra !== rb) legami.push(posto.get(ra)!, dentro.get(u.n)!, posto.get(rb)!, dentro.get(k)!);
    }
    // i rami accostati in un certo ordine: quanto è largo l'albero e quanto sono lunghe le linee tra i rami;
    // la larghezza può solo crescere aggiungendo rami: appena supera la migliore, si smette.
    // Per fare presto (le prove sono decine di migliaia): i contorni stanno in tabelle piatte, ogni ramo guarda
    // solo le righe che occupa, e di ogni foresta conta solo il lato destro (il sinistro non serve ad accostare).
    const off = new Float64Array(R);
    const r0 = new Int32Array(R), r1 = new Int32Array(R), CL = new Float64Array(R * NG), CR = new Float64Array(R * NG);
    cont.forEach((c, i) => {
      let lo = NG, hi = -1;
      for (let gn = 0; gn < NG; gn++) { CL[i * NG + gn] = c.l[gn]; CR[i * NG + gn] = c.r[gn]; if (c.l[gn] !== Infinity) { if (gn < lo) lo = gn; hi = gn; } }
      r0[i] = lo; r1[i] = hi;
    });
    /** Mette il ramo i accanto alla foresta (lato destro fr, larga fino ad a): dà di quanto va spostato. */
    const metti = (i: number, fr: Float64Array, primo: boolean, a: number) => {
      let o = 0;
      if (!primo) {
        o = -Infinity;
        for (let gn = r0[i]; gn <= r1[i]; gn++) { const l = CL[i * NG + gn], r = fr[gn]; if (l !== Infinity && r !== -Infinity) { const v = r + GU - l; if (v > o) o = v; } }
        if (o === -Infinity) o = a + GU - cmin[i];
      }
      for (let gn = r0[i]; gn <= r1[i]; gn++) { const r = CR[i * NG + gn]; if (r !== -Infinity && r + o > fr[gn]) fr[gn] = r + o; }
      return o;
    };
    const linee = () => { let t = 0; for (let q = 0; q < legami.length; q += 4) t += Math.abs(off[legami[q]] + legami[q + 1] - off[legami[q + 2]] - legami[q + 3]); return t; };
    const fr = new Float64Array(NG), lavoro = new Float64Array(NG);
    const accostaRami = (ord: number[], limite: number) => {
      fr.fill(-Infinity);
      let da = Infinity, a = -Infinity;
      for (let k = 0; k < ord.length; k++) {
        const i = ord[k], o = metti(i, fr, k === 0, a);
        off[i] = o; da = Math.min(da, cmin[i] + o); a = Math.max(a, cmax[i] + o);
        if (a - da > limite + 1) return null;
      }
      return [a - da, linee()];
    };
    // si sposta un ramo per volta e si tiene l'ordine più stretto (a parità, linee più corte), finché nessuno spostamento migliora.
    // Spostando il ramo r al posto j, i rami prima di j sono messi come nella prova precedente: si riprende da lì.
    // Per fare presto: dopo r si mettono i rami seguenti finché il bordo destro di ogni riga torna uguale a quello della disposizione
    // senza r: da lì in poi tutto è identico (stesse posizioni, stessa larghezza), quindi non si rifà il conto.
    let ord = rami.map((_, i) => i), migliore = accostaRami(ord, Infinity)!;
    // Negli alberi grandi provare ogni ramo in ogni posto costa troppo (con migliaia di persone più di un'ora):
    // ogni ramo va invece, tutti insieme, verso la media di chi gli è legato, per un numero fisso di volte, e si tiene
    // l'ordine venuto meglio contando insieme larghezza e linee. Ci mette pochi secondi.
    const presto = S.size > PRESTO;
    if (presto && R > 1 && !passo) {
      const peso = (0.5 * migliore[0]) / (migliore[1] || 1), voto = (c: number[]) => c[0] + c[1] * peso;
      let scelto = ord, costoScelto = migliore;
      const somma = new Float64Array(R), quanti = new Float64Array(R), meta = new Float64Array(R);
      for (let it = 0; it < VOLTE; it++) {
        sub(0.04 + 0.95 * (it / VOLTE));
        somma.fill(0); quanti.fill(0);
        for (let q = 0; q < legami.length; q += 4) {
          const i = legami[q], x = legami[q + 1], j = legami[q + 2], y = legami[q + 3];
          somma[i] += off[j] + y - x; quanti[i]++;
          somma[j] += off[i] + x - y; quanti[j]++;
        }
        // verso la fine i passi si dimezzano, se no l'ordine continua a oscillare
        const passoVerso = it < (VOLTE * 2) / 3 ? 1 : 0.5;
        for (let i = 0; i < R; i++) meta[i] = quanti[i] ? off[i] + passoVerso * (somma[i] / quanti[i] - off[i]) : off[i];
        ord = [...ord].sort((i, j) => meta[i] - meta[j]);
        const c = accostaRami(ord, Infinity)!;
        if (voto(c) < voto(costoScelto)) { costoScelto = c; scelto = ord; }
      }
      ord = scelto; migliore = costoScelto;
    }
    const rifFr = new Float64Array((R + 1) * NG), rifOff = new Float64Array(R), rifMin = new Float64Array(R + 1), rifMax = new Float64Array(R + 1);
    const diverso = new Uint8Array(NG);
    let xGiri = 0;
    for (let giro = 0; !presto && giro < 30 && R > 1 && !passo; giro++) {
      let cambiato = false;
      for (let i = 0; i < R; i++) {
        // di quanto si è fatto: una scala che tende a 1 man mano che i giri si ripetono (quanti ne servano non si sa prima)
        xGiri = giro + i / R;
        sub(0.04 + 0.95 * quanto(xGiri));
        const r = ord[i], senza = ord.filter((_, k) => k !== i), n = senza.length;
        // gli altri rami da soli, uno dopo l'altro: il bordo dopo ognuno, dove sta ognuno, e il minimo e il massimo da lì in avanti
        lavoro.fill(-Infinity);
        rifFr.fill(-Infinity, 0, NG);
        let ra = -Infinity;
        for (let k = 0; k < n; k++) {
          const e = senza[k], o = metti(e, lavoro, k === 0, ra);
          rifOff[k] = o; ra = Math.max(ra, cmax[e] + o);
          rifFr.set(lavoro, (k + 1) * NG);
        }
        rifMin[n] = Infinity; rifMax[n] = -Infinity;
        for (let k = n - 1; k >= 0; k--) { rifMin[k] = Math.min(rifMin[k + 1], cmin[senza[k]] + rifOff[k]); rifMax[k] = Math.max(rifMax[k + 1], cmax[senza[k]] + rifOff[k]); }
        fr.fill(-Infinity);
        let pda = Infinity, pa = -Infinity;
        for (let j = 0; j <= n; j++) {
          if (j > 0) {
            const e = senza[j - 1], o = metti(e, fr, j === 1, pa);
            off[e] = o; pda = Math.min(pda, cmin[e] + o); pa = Math.max(pa, cmax[e] + o);
            // già i rami prima di j sono troppo larghi: lo saranno anche tutte le prove seguenti
            if (pa - pda > migliore[0] + 1) break;
          }
          if (j === i) continue;
          lavoro.set(fr);
          const limite = migliore[0] + 1;
          // r al posto j
          let o = metti(r, lavoro, j === 0, pa);
          off[r] = o;
          let da = Math.min(pda, cmin[r] + o), a = Math.max(pa, cmax[r] + o), ok = a - da <= limite;
          if (ok) {
            // le righe dove il bordo è diverso da quello senza r
            let nd = 0;
            for (let gn = 0; gn < NG; gn++) { const x = lavoro[gn] !== rifFr[j * NG + gn] ? 1 : 0; diverso[gn] = x; nd += x; }
            let k = j;
            for (; k < n && nd > 0; k++) {
              const e = senza[k];
              o = metti(e, lavoro, false, a);
              off[e] = o; da = Math.min(da, cmin[e] + o); a = Math.max(a, cmax[e] + o);
              if (a - da > limite) { ok = false; break; }
              for (let gn = r0[e]; gn <= r1[e]; gn++) { const x = lavoro[gn] !== rifFr[(k + 1) * NG + gn] ? 1 : 0; nd += x - diverso[gn]; diverso[gn] = x; }
            }
            if (ok && k < n) {
              // da qui in poi è tutto come senza r
              da = Math.min(da, rifMin[k]); a = Math.max(a, rifMax[k]);
              if (a - da > limite) ok = false;
              else for (let q = k; q < n; q++) off[senza[q]] = rifOff[q];
            }
          }
          if (!ok) continue;
          const c = [a - da, linee()];
          if (meglio(c, migliore)) { migliore = c; ord = [...senza.slice(0, j), r, ...senza.slice(j)]; cambiato = true; break; }
        }
      }
      if (!cambiato) break;
    }
    // quanti giri ci sono voluti nella prima passata dice quanti ne serviranno nelle altre
    if (fetta === 0) scalaGiri = Math.min(2, Math.max(0.5, xGiri / GIRI_ATTESI[0]));
    accostaRami(ord, Infinity);
    ordineR.splice(0, R, ...ord.map((i) => rami[i]));
    ord.forEach((i) => posa(rami[i], off[i]));
    sub(1);
  };
  const centroU = (u: Unita) => u.x + u.w / 2;
  const membri0 = unita.map((u) => [...u.membri]), figli0 = [...figliT].map(([k, l]) => [k, [...l]] as [number, Unita[]]), rami0 = [...ordineR];
  /** Una disposizione completa nel modo scelto; dà quanto è largo l'albero e quanto sono lunghe le linee verso i genitori. */
  const disponiNelModo = () => {
    unita.forEach((u, i) => { u.membri = [...membri0[i]]; });
    for (const [k, l] of figli0) figliT.set(k, [...l]);
    ordineR.splice(0, ordineR.length, ...rami0);
    verso.clear();
    // con la strada, fratelli in fila nell'ordine della strada; senza, come vengono meglio
    if (passo) for (const l of figliT.values()) for (const u of l) verso.set(u.n, chiave(u));
    const nF = passo ? 1 : 4;
    fase(0, nF);
    disponiTutto();
    if (!passo) {
      // chi ha sposato qualcuno di una famiglia che sta più a sinistra va a sinistra tra i fratelli, e viceversa:
      // così la linea verso i genitori del coniuge resta corta (due giri bastano a sistemarsi)
      for (let giro = 0; giro < 2; giro++) {
        let cambiato = false;
        for (const [k, l] of figliT) for (const u of l) {
          const altri = u.su.filter((x) => x !== k);
          const v = altri.length ? Math.sign(centroU(unita[altri[0]]) - centroU(unita[k])) : 0;
          if ((verso.get(u.n) || 0) !== v) { verso.set(u.n, v); cambiato = true; }
        }
        if (!cambiato) break;
        fase(1 + giro, nF);
        disponiTutto();
      }
      // nella coppia, chi viene da un'altra famiglia sta dal lato dei suoi genitori
      for (const u of unita) {
        if (u.membri.length !== 2) continue;
        const casa = (m: string) => { const p = g.get(m)!; const k = [p.padre_id, p.madre_id].map((x) => (x && S.has(x) ? unitaDi.get(x) : undefined)).find((x) => x !== undefined); return k; };
        for (const [i, m] of u.membri.entries()) {
          const k = casa(m);
          if (k === undefined || k === primario.get(u.n)) continue;
          const aSinistra = centroU(unita[k]) < centroU(u);
          if ((aSinistra && i === 1) || (!aSinistra && i === 0)) u.membri.reverse();
          break;
        }
      }
      fase(3, nF);
      disponiTutto();
    }
    prog(modoDa + modoAmp);
    let da = Infinity, a = -Infinity, linee = 0;
    for (const u of unita) { da = Math.min(da, u.x); a = Math.max(a, u.x + u.w); for (const k of u.su) linee += Math.abs(centroU(u) - centroU(unita[k])); }
    return [a - da, linee];
  };
  // si provano tutti i modi e si tiene l'albero più stretto; a parità di larghezza, quello con le linee più corte
  let scelta: { costo: number[]; x: number[]; membri: string[][] } | null = null;
  const listaModi = passo ? ['linee' as const] : modi;
  for (const [mi, m] of listaModi.entries()) {
    modoDa = 0.02 + (0.96 * mi) / listaModi.length; modoAmp = 0.96 / listaModi.length; scalaGiri = 1;
    modoFigli = m;
    const costo = disponiNelModo();
    if (!scelta || meglio(costo, scelta.costo)) scelta = { costo, x: unita.map((u) => u.x), membri: unita.map((u) => [...u.membri]) };
  }
  unita.forEach((u, i) => { u.x = scelta!.x[i]; u.membri = scelta!.membri[i]; });
  const gens = [...new Set(unita.map((u) => u.gen))].sort((a, b) => a - b);

  prog(0.98);
  // 5) famiglie (genitori → figli): ognuna ha la sua linea orizzontale; se due linee si toccherebbero,
  //    vanno ad altezze diverse, e lo spazio tra le generazioni cresce quanto serve
  const posX = new Map<string, number>();
  for (const u of unita) { let x = u.x; for (const m of u.membri) { posX.set(m, x + lw(m) / 2); x += lw(m) + GC; } }
  // a che altezza del riquadro passa la linea di ogni matrimonio: a metà, o sfalsata se uno dei due ne ha un altro accanto
  const sposati = (a: string, b: string) => g.coniugi(g.get(a)!).some((c) => c.coniuge.id === b);
  const scarti = new Map<string, number>();
  for (const u of unita) if (u.membri.length > 2) scartiNozze(u.membri, sposati, lh, scarti);
  const quotaNozze = (u: Unita, a: string, b: string) => {
    const s = scarti.get([a, b].sort().join('|'));
    return s === undefined ? Math.min(lh(a), lh(b)) / 2 : Math.min(...u.membri.map(lh)) / 2 + s;
  };
  type Fam = { gp: number; ax: number; ay: number; daCoppia: boolean; figli: string[]; sx: number; dx: number; corsia: number; c: string };
  const fams = new Map<string, Fam>();
  for (const c of S) {
    const k = famiglia(c);
    if (!k) continue;
    let f = fams.get(k);
    if (!f) {
      const [pa, ma] = k.split('|');
      const u = unitaDi.get(pa);
      const stessa = !!pa && !!ma && u !== undefined && u === unitaDi.get(ma);
      const coppia = stessa && Math.abs(unita[u!].membri.indexOf(pa) - unita[u!].membri.indexOf(ma)) === 1;
      // più mogli (o mariti) in fila: se i due genitori non stanno accanto, i figli partono da quello dei due che non sta al
      // centro (la moglie, non il marito che ne ha più d'una): così si vede di quale moglie sono; il ponte sopra le carte
      // (vedi sotto) la lega al marito
      const nConiugi = (m: string) => unita[u!].membri.filter((o) => o !== m && g.coniugi(g.get(m)!).some((c) => c.coniuge.id === o)).length;
      const unico = stessa && !coppia ? (nConiugi(pa) <= nConiugi(ma) ? pa : ma) : pa || ma;
      // dalla linea del matrimonio (a metà tra i due) o dal fondo della cella dell'unico genitore
      const [sx_, dx_] = coppia ? [pa, ma].sort((a, b) => posX.get(a)! - posX.get(b)!) : [unico, unico];
      const ax = coppia ? (posX.get(sx_)! + lw(sx_) / 2 + posX.get(dx_)! - lw(dx_) / 2) / 2 : posX.get(unico)!;
      const ay = coppia ? quotaNozze(unita[u!], pa, ma) : lh(unico);
      f = { gp: gen.get(pa || ma)!, ax, ay, daCoppia: coppia, figli: [], sx: ax, dx: ax, corsia: 0, c: '' };
      fams.set(k, f);
    }
    // tutti i figli pendono dalla stessa linea dei genitori, anche chi è disegnato accanto al coniuge
    // in un'altra famiglia: la linea si allunga fin sopra di lui (come nell'albero di una persona)
    f.figli.push(c);
  }
  // dove la linea arriva sul figlio: di solito al centro del riquadro; ma se proprio lì scende la linea
  // di un'altra coppia della stessa generazione, le due linee si sovrapporrebbero e il figlio sembrerebbe
  // di quella coppia: allora la linea arriva un po' più in là, dalla parte dei suoi genitori
  const attacco = new Map<string, number>();
  const discese = [...fams.values()].filter((f) => f.figli.length);
  for (const f of discese) for (const c of f.figli) {
    const cx = posX.get(c)!, libero = (x: number) => !discese.some((o) => o !== f && o.gp === f.gp && Math.abs(o.ax - x) < 8);
    let x = cx;
    if (!libero(cx)) {
      const verso = Math.sign(f.ax - cx) || 1;
      for (const k of [1, 2, 3, -1, -2, -3]) { const y = cx + verso * k * 12; if (Math.abs(y - cx) <= lw(c) / 2 - 10 && libero(y)) { x = y; break; } }
    }
    attacco.set(c, x);
    f.sx = Math.min(f.sx, x); f.dx = Math.max(f.dx, x);
  }
  const corsie = new Map<number, number>();
  const assegna = (voci: { sx: number; dx: number; corsia: number }[], primo: number) => {
    const fine: number[] = [];
    for (const v of voci.sort((a, b) => a.sx - b.sx || a.dx - b.dx)) {
      let i = fine.findIndex((e) => e + 40 < v.sx);
      if (i < 0) { i = fine.length; fine.push(0); }
      fine[i] = v.dx; v.corsia = primo + i;
    }
    return fine.length;
  };
  for (const gn of gens) {
    corsie.set(gn, assegna([...fams.values()].filter((f) => f.gp === gn && f.figli.length), 0));
  }
  const rigaY = new Map<number, number>();
  let yy = 0;
  for (let gn = 0; gn <= Math.max(0, ...gens); gn++) {
    rigaY.set(gn, yy);
    const n = corsie.get(gn) || 0;
    yy += H + Math.max(64, SOPRA + SOTTO + Math.max(0, n - 1) * CORSIA);
  }
  const Y = (gn: number) => rigaY.get(gn)!;

  const nodi: Nodo[] = [];
  for (const u of unita) u.membri.forEach((m) => nodi.push({ k: m, id: m, p: g.get(m), x: posX.get(m)!, y: Y(u.gen), w: lw(m), h: lh(m), hr: H, centro: m === fuoco }));
  const coppie: string[] = [];
  const righeCoppie: number[] = [];
  const nozze: Record<string, string> = {};
  const lineaFiglio: Record<string, string> = {}, coloreFiglio: Record<string, string> = {};
  for (const u of unita) {
    for (let i = 0; i + 1 < u.membri.length; i++) {
      const a = u.membri[i], b = u.membri[i + 1];
      // due mogli (o due mariti) di fila non sono sposate tra loro: niente trattino
      if (!sposati(a, b)) continue;
      const x1 = posX.get(a)! + lw(a) / 2, x2 = posX.get(b)! - lw(b) / 2;
      const dd = `M${x1},${Y(u.gen) - H / 2 + quotaNozze(u, a, b)} H${x2}`;
      coppie.push(dd);
      righeCoppie.push(u.gen);
      nozze[[a, b].sort().join('|')] = dd;
    }
  }
  // colori a giro da sinistra a destra, per generazione: le linee vicine hanno sempre colori diversi
  for (const gn of gens) [...fams.values()].filter((f) => f.gp === gn).sort((a, b) => a.ax - b.ax).forEach((f, i) => (f.c = INCHIOSTRI[i % INCHIOSTRI.length]));
  // prima si raccolgono i tratti (spezzate fatte solo di tratti orizzontali e verticali), poi si disegnano:
  // dove una linea orizzontale passa sopra una verticale di un'altra famiglia fa un piccolo salto,
  // così si vede che le due linee non si toccano; le verticali restano dritte
  type Spezzata = [number, number][];
  const verticali: { x: number; y1: number; y2: number; f: Fam }[] = [];
  const segnaVerticali = (ls: Spezzata[], f: Fam) => {
    for (const l of ls) for (let i = 0; i + 1 < l.length; i++) {
      const [[x0, y0], [x1, y1]] = [l[i], l[i + 1]];
      if (x0 === x1 && y0 !== y1) verticali.push({ x: x0, y1: Math.min(y0, y1), y2: Math.max(y0, y1), f });
    }
    return ls;
  };
  const disegna = (ls: Spezzata[], f: Fam) => ls.map((l) => {
    let d = `M${l[0][0]},${l[0][1]}`;
    for (let i = 1; i < l.length; i++) {
      const [x0, y0] = l[i - 1], [x1, y1] = l[i];
      if (y0 !== y1) { d += ` V${y1}`; continue; }
      const v = Math.sign(x1 - x0), lo = Math.min(x0, x1), hi = Math.max(x0, x1);
      const xs = verticali.filter((t) => t.f !== f && t.x > lo + 1 && t.x < hi - 1 && t.y1 < y0 - 1 && t.y2 > y0 + 1)
        .map((t) => t.x).sort((a, b) => (a - b) * v);
      // incroci vicini: un solo salto più largo
      const gruppi: [number, number][] = [];
      for (const x of xs) { const gr = gruppi[gruppi.length - 1]; if (gr && Math.abs(x - gr[1]) < 2 * SALTO + 4) gr[1] = x; else gruppi.push([x, x]); }
      for (const [a, b] of gruppi) {
        const r = Math.min(SALTO, Math.abs(a - x0) - 1, Math.abs(x1 - b) - 1);
        if (r < 2) continue;
        const s = a - v * r, e = b + v * r;
        d += ` H${s} A${Math.abs(e - s) / 2},${r} 0 0 ${v > 0 ? 1 : 0} ${e},${y0}`;
      }
      d += ` H${x1}`;
    }
    return d;
  }).join(' ');
  const tratti: { ls: Spezzata[]; f: Fam; da: number; a: number }[] = [];
  const percorsi: [string, Spezzata[], Fam][] = [];
  for (const f of fams.values()) {
    if (!f.figli.length) continue;
    const by = Y(f.gp) + H / 2 + SOPRA + f.corsia * CORSIA, da = Y(f.gp) - H / 2 + f.ay;
    const ls: Spezzata[] = [[[f.ax, da], [f.ax, by]]];
    if (f.dx > f.sx) ls.push([[f.sx, by], [f.dx, by]]);
    for (const c of f.figli) {
      const cx = attacco.get(c)!, cima = Y(gen.get(c)!) - H / 2;
      ls.push([[cx, by], [cx, cima]]);
      percorsi.push([c, [Math.abs(cx - f.ax) < 1 ? [[cx, da], [cx, cima]] : [[f.ax, da], [f.ax, by], [cx, by], [cx, cima]]], f]);
    }
    tratti.push({ ls: segnaVerticali(ls, f), f, da: f.gp, a: Math.max(...f.figli.map((c) => gen.get(c)!)) });
  }
  prog(0.985);
  const archi = tratti.map((t) => ({ d: disegna(t.ls, t.f), c: t.f.c, da: t.da, a: t.a }));
  prog(0.99);
  for (const [c, ls, f] of percorsi) { lineaFiglio[c] = disegna(ls, f); coloreFiglio[c] = f.c; }
  prog(0.995);
  // più mogli (o mariti): chi non sta accanto alla persona al centro è legato a lei da un ponte sopra le carte, che scavalca
  // le altre; ha il colore dei figli di quella coppia (che partono dalla moglie), o il grigio dei matrimoni se non ne hanno
  let sopraMin = -H / 2 - 30;
  for (const u of unita) {
    let k = 0;
    for (let i = 0; i < u.membri.length; i++) for (let j = i + 2; j < u.membri.length; j++) {
      const a = u.membri[i], b = u.membri[j];
      if (!sposati(a, b)) continue;
      const f = fams.get(`${a}|${b}`) ?? fams.get(`${b}|${a}`);
      // si attacca un po' di lato rispetto al centro della carta, dove scende la linea dei genitori
      const xa = posX.get(a)! + lw(a) * 0.25, xb = posX.get(b)! - lw(b) * 0.25;
      const top = Y(u.gen) - H / 2, alto = top - 14 - 8 * k++;
      sopraMin = Math.min(sopraMin, alto - 16);
      const ponte = disegna([[[xa, top], [xa, alto], [xb, alto], [xb, top]]], f ?? ({} as Fam));
      if (f && f.figli.length) archi.push({ d: ponte, c: f.c, da: u.gen, a: u.gen });
      else { coppie.push(ponte); righeCoppie.push(u.gen); }
      nozze[[a, b].sort().join('|')] = ponte;
    }
  }
  let minX = Infinity, maxX = -Infinity, maxY = 0;
  for (const nd of nodi) { minX = Math.min(minX, nd.x - nd.w! / 2); maxX = Math.max(maxX, nd.x + nd.w! / 2); maxY = Math.max(maxY, nd.y); }
  const riga: Record<string, number> = {};
  for (const u of unita) for (const m of u.membri) riga[m] = u.gen;
  prog(1);
  return { hr: H, nodi, archi, coppie, minX: minX - 30, maxX: maxX + 30, minY: sopraMin, maxY: maxY + H / 2 + 30, quante: S.size, lineaFiglio, nozze, coloreFiglio, riga, righeCoppie, costo: scelta!.costo };
}

/** Il livello di ognuno rispetto alla persona, contando i passi di parentela e non le righe del disegno: genitore −1,
 *  figlio +1, marito o moglie lo stesso livello. Si va di parente in parente senza uscire da `−su … +giu`, quindi chi
 *  si raggiunge solo passando da un livello escluso (es. i cugini, senza i genitori) non c'è.
 *  Non si usano le righe del disegno intero perché lì un padre molto più vecchio della moglie del figlio può stare due
 *  righe sopra di lui, e con «1 generazione sopra» si vedrebbero i genitori di lei e non i suoi. */
function livelliPassi(g: Grafo, d: DisegnoIntero, fuoco: string, su: number, giu: number): Map<string, number> {
  const liv = new Map<string, number>([[fuoco, 0]]);
  const coda = [fuoco];
  while (coda.length) {
    const x = coda.shift()!, l = liv.get(x)!, p = g.get(x)!;
    const vicini: [string | null | undefined, number][] = [[p.padre_id, l - 1], [p.madre_id, l - 1], ...g.figli(p).map((f) => [f.id, l + 1] as [string, number]), ...g.coniugi(p).map((c) => [c.coniuge.id, l] as [string, number])];
    for (const [y, ly] of vicini) if (y && y in d.riga && !liv.has(y) && ly >= -su && ly <= giu) { liv.set(y, ly); coda.push(y); }
  }
  return liv;
}

/** Chi si vede scegliendo `su` generazioni sopra la persona e `giu` sotto (le due scelte sono indipendenti): chi è legato
 *  alla persona da una linea di genitori, figli e coniugi che non esce da quelle generazioni. */
export function visibili(g: Grafo, d: DisegnoIntero, fuoco: string, su: number, giu: number): Set<string> {
  return new Set(livelliPassi(g, d, fuoco, su, giu).keys());
}

/** Quante generazioni sopra e sotto si vedono davvero nell'albero di `id`, partendo da quelle chieste (vedi sotto). */
export function fasciaDi(g: Grafo, pieno: DisegnoIntero, id: string, su: number | null, giu: number | null) {
  const tutti = [...livelliPassi(g, pieno, id, 99, 99).values()];
  const tutteSu = Math.max(0, ...tutti.map((l) => -l)), tutteGiu = Math.max(0, ...tutti);
  const finoSopra = (gg: number) => Math.max(0, ...[...livelliPassi(g, pieno, id, tutteSu, gg).values()].map((l) => -l));
  const finoSotto = (ss: number) => Math.max(0, ...livelliPassi(g, pieno, id, ss, tutteGiu).values());
  let S = su == null ? tutteSu : Math.max(0, Math.min(tutteSu, su));
  let G = giu == null ? tutteGiu : Math.max(0, Math.min(tutteGiu, giu));
  let maxSu = tutteSu, maxGiu = tutteGiu;
  for (let giro = 0; giro < 6; giro++) {
    maxGiu = finoSotto(S); G = Math.min(G, maxGiu);
    maxSu = finoSopra(G);
    if (S <= maxSu) break;
    S = maxSu;
  }
  return { S, G, maxSu, maxGiu, tutteSu, tutteGiu };
}

/** Le persone che si vedono in «L'albero di …» di `id`, con le stesse generazioni sopra e sotto. */
export function famigliaDi(g: Grafo, id: string, su: number | null, giu: number | null, ramo = false): Set<string> {
  const pieno = disponiInteroMemo(g, ramo ? ramoDi(g, id) : scegliPersone(g, id, generazioniSopra(g, id), 99), id);
  const f = fasciaDi(g, pieno, id, su, giu);
  return visibili(g, pieno, id, f.S, f.G);
}

/** I disegni già fatti (gli ultimi 24): tornando su un albero già visto non si ricalcola niente. */
const memo = new Map<string, DisegnoIntero>();
export const chiaveDisegno = (g: Grafo, S: Set<string>, fuoco: string | null, modi?: ModoFratelli[], strada?: string[]) =>
  [g.v, firmaCaratteri(), fuoco, modi?.join(',') ?? '', strada?.join(',') ?? '', [...S].sort().join(',')].join('|');
export function disegnoFatto(k: string): DisegnoIntero | undefined {
  const d = memo.get(k);
  if (d) { memo.delete(k); memo.set(k, d); }
  return d;
}
export function tieniDisegno(k: string, d: DisegnoIntero) {
  memo.set(k, d);
  if (memo.size > 24) memo.delete(memo.keys().next().value!);
}
/** Come disponiIntero, ma se lo stesso disegno è già stato fatto (stessi dati, stesse persone, stessi caratteri) lo riusa. */
export function disponiInteroMemo(g: Grafo, S: Set<string>, fuoco: string | null, modi?: ModoFratelli[], strada?: string[]): DisegnoIntero {
  const k = chiaveDisegno(g, S, fuoco, modi, strada);
  let d = disegnoFatto(k);
  if (!d) tieniDisegno(k, (d = disponiIntero(g, S, fuoco, modi, strada)));
  return d;
}
