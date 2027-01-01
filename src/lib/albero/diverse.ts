// «Sono di sicuro due persone diverse?»: le cose che rendono impossibile che due schede siano la stessa persona.
// Vale solo ciò che è certo: si confronta ogni limite di una scheda con quello opposto dell'altra, con margini larghi
// per le date incerte. Nel dubbio la risposta è no e la coppia resta da controllare.

import type { Persona } from './tipi';
import type { Grafo } from './grafo';
import { leggiData } from './date';
import { somiglianzaNome, somiglianzaCognome } from './nomi';

const ANNO = 365.25;
const CIRCA = 10 * ANNO; // le età scritte negli atti sbagliano anche di parecchi anni
const MESE = 31; // battesimo al posto della nascita, sepoltura al posto della morte
const DOPO_IL_PADRE = 300; // un figlio può nascere mesi dopo la morte del padre
const ETA_GENITORE = 13 * ANNO; // nessuno si sposa prima
// nessuno ha figli prima: nell'albero il padre più giovane ha 19 anni e la madre più giovane 16, qui c'è un margine sotto
const ETA_PADRE = 16 * ANNO;
const ETA_MADRE = 15 * ANNO;
// età tipica al primo figlio, misurata nell'albero: serve solo per la stima mostrata, non esclude nessuno
const PRIMO_FIGLIO = { F: 27, M: 31 };
const ALLE_NOZZE = { F: 24, M: 28 };
// distanza massima tra fratelli: nell'albero al più 29 anni con la stessa madre, 36 con lo stesso padre
const FRATELLI_MADRE = 30 * ANNO;
const FRATELLI_PADRE = 35 * ANNO;
const ULTIMO_FIGLIO = { F: 55 * ANNO, M: 80 * ANNO };
const VITA_MASSIMA = 110 * ANNO;

/** Il primo e l'ultimo giorno che una data può indicare. «prima» dà solo il limite più tardo, «dopo» solo il più presto. */
function giorni(data: string | null | undefined, q?: string | null): [number, number] | null {
  const { anno, mese, giorno } = leggiData(data);
  if (anno == null) return null;
  const t = (a: number, m: number, g: number) => Date.UTC(a, m, g) / 864e5;
  let da = giorno ? t(anno, mese! - 1, giorno) : mese ? t(anno, mese - 1, 1) : t(anno, 0, 1);
  let a = giorno ? da : mese ? t(anno, mese, 0) : t(anno, 11, 31);
  if (q === 'circa') { da -= CIRCA; a += CIRCA; }
  else if (q === 'prima') da = -Infinity;
  else if (q === 'dopo') a = Infinity;
  return [da, a];
}

/** Quello che si sa con certezza di una vita (giorni contati dal 1970). */
type Vita = {
  natoDa: number; // non può essere nato prima di qui…
  natoEntro: number; // …né dopo
  vivoFino: number; // era di sicuro ancora vivo quel giorno
  mortoEntro: number; // era di sicuro già morto dopo
};

const memoEntro = new WeakMap<Grafo, Map<string, number>>();
const memoNonPrima = new WeakMap<Grafo, Map<string, number>>();

/** L'ultimo giorno in cui può essere nato, guardando anche matrimoni, figli, nipoti e genitori. */
function natoEntro(g: Grafo, p: Persona, livello = 0): number {
  let r = giorni(p.nascita, p.nascita_q)?.[1] ?? Infinity;
  r = Math.min(r, giorni(p.morte, p.morte_q)?.[1] ?? Infinity);
  for (const { unione } of g.coniugi(p)) {
    const u = giorni(unione.data, unione.data_q);
    if (u) r = Math.min(r, u[1] - ETA_GENITORE);
  }
  const madre = g.madre(p), padre = g.padre(p);
  if (madre) r = Math.min(r, giorni(madre.morte, madre.morte_q)?.[1] ?? Infinity);
  if (padre) r = Math.min(r, (giorni(padre.morte, padre.morte_q)?.[1] ?? Infinity) + DOPO_IL_PADRE);
  if (livello < 12) {
    let memo = memoEntro.get(g);
    if (!memo) memoEntro.set(g, (memo = new Map()));
    for (const f of g.figli(p)) {
      let n = memo.get(f.id);
      if (n === undefined) memo.set(f.id, (n = natoEntro(g, f, livello + 1)));
      r = Math.min(r, n - (f.padre_id === p.id ? ETA_PADRE : ETA_MADRE));
    }
  }
  return r;
}

/** Il primo giorno in cui può essere nato, guardando anche genitori, nonni e più su. */
function natoNonPrima(g: Grafo, p: Persona, livello = 0): number {
  let r = giorni(p.nascita, p.nascita_q)?.[0] ?? -Infinity;
  if (livello >= 12) return r;
  let memo = memoNonPrima.get(g);
  if (!memo) memoNonPrima.set(g, (memo = new Map()));
  for (const gen of g.genitori(p)) {
    let n = memo.get(gen.id);
    if (n === undefined) memo.set(gen.id, (n = natoNonPrima(g, gen, livello + 1)));
    r = Math.max(r, n + (gen.id === p.padre_id ? ETA_PADRE : ETA_MADRE));
  }
  return r;
}

const memoVita = new WeakMap<Grafo, WeakMap<Persona, Vita>>();

function vita(g: Grafo, p: Persona): Vita {
  let memo = memoVita.get(g);
  if (!memo) memoVita.set(g, (memo = new WeakMap()));
  let v = memo.get(p);
  if (!v) memo.set(p, (v = calcolaVita(g, p)));
  return v;
}

/** Gli altri figli della madre e del padre, ognuno con la distanza massima che può avere da p. */
function fratelliCon(g: Grafo, p: Persona): [Persona, number][] {
  const out: [Persona, number][] = [];
  const madre = g.madre(p), padre = g.padre(p);
  if (madre) for (const f of g.figli(madre)) if (f.id !== p.id) out.push([f, FRATELLI_MADRE]);
  if (padre) for (const f of g.figli(padre)) if (f.id !== p.id) out.push([f, FRATELLI_PADRE]);
  return out;
}

function calcolaVita(g: Grafo, p: Persona): Vita {
  const n = giorni(p.nascita, p.nascita_q), m = giorni(p.morte, p.morte_q);
  let natoDa = n?.[0] ?? -Infinity;
  let vivoFino = Math.max(natoDa, m?.[0] ?? -Infinity);
  natoDa = Math.max(natoDa, (m?.[0] ?? -Infinity) - VITA_MASSIMA);
  for (const { unione } of g.coniugi(p)) vivoFino = Math.max(vivoFino, giorni(unione.data, unione.data_q)?.[0] ?? -Infinity);
  for (const f of g.figli(p)) {
    const nf = giorni(f.nascita, f.nascita_q)?.[0];
    if (nf === undefined) continue;
    const èPadre = f.padre_id === p.id;
    vivoFino = Math.max(vivoFino, èPadre ? nf - DOPO_IL_PADRE : nf);
    natoDa = Math.max(natoDa, nf - (èPadre ? ULTIMO_FIGLIO.M : ULTIMO_FIGLIO.F));
  }
  for (const gen of g.genitori(p)) natoDa = Math.max(natoDa, natoNonPrima(g, gen) + (gen.id === p.padre_id ? ETA_PADRE : ETA_MADRE));
  let entro = natoEntro(g, p);
  for (const [f, scarto] of fratelliCon(g, p)) {
    const nf = giorni(f.nascita, f.nascita_q);
    if (!nf) continue;
    natoDa = Math.max(natoDa, nf[0] - scarto);
    entro = Math.min(entro, nf[1] + scarto);
  }
  return { natoDa, natoEntro: entro, vivoFino, mortoEntro: m?.[1] ?? Infinity };
}

const annoDi = (giorno: number) => new Date(giorno * 864e5).getUTCFullYear();

/** Per chi non ha date: quello che si sa comunque per certo dai parenti (anni). */
export function limitiAnni(g: Grafo, p: Persona): { natoPrima: number | null; natoDopo: number | null; vivoNel: number | null } {
  const v = vita(g, p);
  return {
    natoPrima: Number.isFinite(v.natoEntro) ? annoDi(v.natoEntro) + 1 : null,
    natoDopo: Number.isFinite(v.natoDa) ? annoDi(v.natoDa) - 1 : null,
    vivoNel: Number.isFinite(v.vivoFino) ? annoDi(v.vivoFino) : null,
  };
}

/** Anno di nascita probabile per chi non ha la data: dalle nozze, altrimenti dal primo figlio, altrimenti dai fratelli. Da mostrare soltanto. */
export function annoProbabile(g: Grafo, p: Persona): number | null {
  if (leggiData(p.nascita).anno != null) return null;
  const anni = (v: [string | null | undefined, string | null | undefined][]) =>
    v.filter(([, q]) => !q || q === 'circa').map(([d]) => leggiData(d).anno).filter((a): a is number => a != null).sort((a, b) => a - b);
  const figli = g.figli(p);
  const sesso = p.sesso === 'F' || figli.some((f) => f.madre_id === p.id) ? 'F' : p.sesso === 'M' || figli.length ? 'M' : null;
  const nozze = anni(g.coniugi(p).map(({ unione }) => [unione?.data, unione?.data_q]));
  const nati = anni(figli.map((f) => [f.nascita, f.nascita_q]));
  const fratelli = anni(fratelliCon(g, p).map(([f]) => [f.nascita, f.nascita_q]));
  let a: number;
  if (sesso && nozze.length) a = nozze[0] - ALLE_NOZZE[sesso];
  else if (nati.length) a = nati[0] - PRIMO_FIGLIO[sesso ?? 'M'];
  else if (fratelli.length) a = fratelli[Math.floor(fratelli.length / 2)];
  else return null;
  const l = limitiAnni(g, p);
  return (l.natoPrima != null && a >= l.natoPrima) || (l.natoDopo != null && a <= l.natoDopo) ? null : a;
}

/** true se chi si sta inserendo (date scritte e posto nell'albero) non può essere b, già presente. */
export function impossibileQui(
  g: Grafo,
  date: { nascita: string; nascita_q?: string; morte?: string; morte_q?: string },
  b: Persona,
  posto: { come: string; di: string } | null,
): boolean {
  const v = vita(g, b);
  const n = giorni(date.nascita, date.nascita_q), m = giorni(date.morte, date.morte_q);
  let da = n?.[0] ?? -Infinity;
  let entro = Math.min(n?.[1] ?? Infinity, m?.[1] ?? Infinity);
  const di = posto ? g.get(posto.di) : undefined;
  if (di) {
    const w = vita(g, di);
    if (posto!.come === 'padre' || posto!.come === 'madre') {
      entro = Math.min(entro, w.natoEntro - (posto!.come === 'madre' ? ETA_MADRE : ETA_PADRE));
      da = Math.max(da, w.natoDa - ULTIMO_FIGLIO[posto!.come === 'madre' ? 'F' : 'M']);
    } else if (posto!.come === 'fratello') {
      const f = giorni(di.nascita, di.nascita_q);
      if (f) { da = Math.max(da, f[0] - FRATELLI_PADRE); entro = Math.min(entro, f[1] + FRATELLI_PADRE); }
    } else if (posto!.come === 'figlio') {
      da = Math.max(da, w.natoDa + (di.sesso === 'F' ? ETA_MADRE : ETA_PADRE));
      entro = Math.min(entro, w.natoEntro + ULTIMO_FIGLIO[di.sesso === 'F' ? 'F' : 'M']);
    }
  }
  return da > v.natoEntro + MESE || v.natoDa > entro + MESE;
}

/** Padri (o madri) collegati tutti e due e con un nome o un cognome che non ha niente in comune. */
function altroGenitore(x: Persona | undefined, y: Persona | undefined): boolean {
  if (!x || !y || x.id === y.id) return false;
  return somiglianzaNome(x.nome, y.nome) === 0 || (!!x.cognome && !!y.cognome && somiglianzaCognome(x.cognome, y.cognome) === 0);
}

/** Il motivo per cui le due schede sono di sicuro persone diverse, oppure null se non si può escludere. */
export function diverseDiSicuro(g: Grafo, a: Persona, b: Persona): string | null {
  if (a.sesso && b.sesso && a.sesso !== b.sesso) return 'sesso diverso';
  if ((a.vivo === 'si' && b.morte) || (b.vivo === 'si' && a.morte)) return 'una è in vita e l\'altra è morta';
  if (g.coniugi(a).some((c) => c.coniuge.id === b.id)) return 'sono marito e moglie';
  // con un solo genitore diverso può essere un collegamento o un nome sbagliato: servono tutti e due
  if (altroGenitore(g.padre(a), g.padre(b)) && altroGenitore(g.madre(a), g.madre(b))) return 'padre e madre diversi';
  const va = vita(g, a), vb = vita(g, b);
  const sposataOGenitore = (p: Persona) => g.coniugi(p).length > 0 || g.figli(p).length > 0;
  const mortaDaBambina = (v: Vita) => v.mortoEntro - v.natoDa < ETA_GENITORE;
  if ((mortaDaBambina(va) && sposataOGenitore(b)) || (mortaDaBambina(vb) && sposataOGenitore(a))) return 'una è morta da bambina, l\'altra ha un coniuge o dei figli';
  for (const [x, y] of [[va, vb], [vb, va]]) {
    if (x.natoDa > y.natoEntro + MESE) return 'le date di nascita possibili non coincidono';
    if (x.vivoFino > y.mortoEntro + MESE) return 'una era già morta quando l\'altra era ancora viva';
    if (x.vivoFino - y.natoEntro > VITA_MASSIMA) return 'avrebbe vissuto più di 110 anni';
  }
  return null;
}
