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
const ETA_GENITORE = 13 * ANNO; // nessuno si sposa o ha figli prima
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
      r = Math.min(r, n - ETA_GENITORE);
    }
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
  for (const gen of g.genitori(p)) natoDa = Math.max(natoDa, (giorni(gen.nascita, gen.nascita_q)?.[0] ?? -Infinity) + ETA_GENITORE);
  return { natoDa, natoEntro: natoEntro(g, p), vivoFino, mortoEntro: m?.[1] ?? Infinity };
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
