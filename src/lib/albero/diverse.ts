// «Sono di sicuro due persone diverse?»: le cose che rendono impossibile che due schede siano la stessa persona.
// Vale solo ciò che è certo: si confronta ogni limite di una scheda con quello opposto dell'altra, con margini larghi
// per le date incerte. Nel dubbio la risposta è no e la coppia resta da controllare.

import type { Persona } from './tipi';
import type { Grafo } from './grafo';
import { leggiData, ANNO_OGGI } from './date';
import { somiglianzaNome, somiglianzaCognome } from './nomi';

const ANNO = 365.25;
const CIRCA = 10 * ANNO; // le età scritte negli atti sbagliano anche di parecchi anni
const MESE = 31; // battesimo al posto della nascita, sepoltura al posto della morte
const DOPO_IL_PADRE = 300; // un figlio può nascere mesi dopo la morte del padre
const ETA_GENITORE = 13 * ANNO; // nessuno si sposa prima
// nessuno ha figli prima: nell'albero il padre più giovane ha 19 anni e la madre più giovane 16, qui c'è un margine sotto
// (in anni: le usano anche i punteggi di riconosci.ts, e sono scritte in «Come leggere le date» nella pagina iniziale)
export const ETA_FIGLI = { M: { min: 16, max: 80 }, F: { min: 15, max: 55 } };
const ETA_PADRE = ETA_FIGLI.M.min * ANNO;
const ETA_MADRE = ETA_FIGLI.F.min * ANNO;
// età tipica al primo figlio, misurata nell'albero: serve solo per la stima mostrata, non esclude nessuno
const PRIMO_FIGLIO = { F: 27, M: 31 };
const ALLE_NOZZE = { F: 24, M: 28 };
// età tipica dei genitori alla nascita di un figlio qualunque (non solo del primo)
const GENITORE = { F: 30, M: 34 };
// distanza massima tra fratelli: nell'albero al più 29 anni con la stessa madre, 36 con lo stesso padre
const FRATELLI_MADRE = 30 * ANNO;
const FRATELLI_PADRE = 35 * ANNO;
const ULTIMO_FIGLIO = { F: ETA_FIGLI.F.max * ANNO, M: ETA_FIGLI.M.max * ANNO };
const ANNI_MASSIMI = 110; // nell'albero il più longevo ne ha 103
const VITA_MASSIMA = ANNI_MASSIMI * ANNO;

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
  // chi era vivo quel giorno non può essere nato più di 110 anni prima
  natoDa = Math.max(natoDa, vivoFino - VITA_MASSIMA);
  let entro = natoEntro(g, p);
  // la distanza tra fratelli serve solo a chi non ha la data: quella scritta vale sempre di più
  if (!n) for (const [f, scarto] of fratelliCon(g, p)) {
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

/**
 * L'anno prima del quale è morto, contando al massimo 110 anni di vita (dalla nascita stimata 10 di più, come per «circa»): per chi non ha la data di morte, o ha un
 * «prima del» più largo di così. null se non aggiunge niente (è vivo, c'è la data, o i 110 anni non sono ancora passati).
 */
export function mortoPrima(g: Grafo, p: Persona): number | null {
  if (p.vivo === 'si' || (p.morte && p.morte_q !== 'prima')) return null;
  const { natoPrima } = limitiAnni(g, p);
  if (natoPrima == null) return null;
  const stima = annoProbabile(g, p), scritto = leggiData(p.morte).anno;
  const a = Math.min(natoPrima, stima != null ? stima + 11 : Infinity) + ANNI_MASSIMI;
  return a <= ANNO_OGGI && (scritto == null || a < scritto) ? a : null;
}

/** L'ultimo anno in cui era di sicuro ancora vivo, per chi non ha la data di morte: nozze o nascita di un figlio. null se si sa solo che è nato. */
export function vivoNoto(g: Grafo, p: Persona): number | null {
  if (p.morte && p.morte_q !== 'prima') return null;
  const { vivoNel } = limitiAnni(g, p);
  return vivoNel != null && vivoNel > (leggiData(p.nascita).anno ?? -9999) + 12 ? vivoNel : null;
}

/**
 * Anno di nascita probabile per chi non ha la data: dalle nozze, altrimenti dal primo figlio, dai fratelli, dai genitori e, se
 * nemmeno i figli hanno una data, dalla loro stima (il primo che sta nei limiti). Provata su chi ha la data vera, nascondendola:
 * di solito sbaglia di 4 anni, 9 volte su 10 meno di 10; dai figli stimati di 5 anni, 9 volte su 10 al massimo di 13.
 * È solo un'indicazione: nei suggerimenti toglie punti, non è mai un divieto.
 */
export function annoProbabile(g: Grafo, p: Persona): number | null {
  if (leggiData(p.nascita).anno != null) return null;
  let m = memoStima.get(g);
  if (!m) memoStima.set(g, (m = new Map()));
  let r = m.get(p.id);
  if (r === undefined) {
    m.set(p.id, null); // contro i giri
    m.set(p.id, (r = calcolaStima(g, p)));
  }
  return r;
}
const memoStima = new WeakMap<Grafo, Map<string, number | null>>();
function calcolaStima(g: Grafo, p: Persona): number | null {
  const anni = (v: [string | null | undefined, string | null | undefined][]) =>
    v.filter(([, q]) => !q || q === 'circa').map(([d]) => leggiData(d).anno).filter((a): a is number => a != null).sort((a, b) => a - b);
  const figli = g.figli(p);
  const sesso = p.sesso === 'F' || figli.some((f) => f.madre_id === p.id) ? 'F' : p.sesso === 'M' || figli.length ? 'M' : null;
  const nozze = anni(g.coniugi(p).map(({ unione }) => [unione?.data, unione?.data_q]));
  const nati = anni(figli.map((f) => [f.nascita, f.nascita_q]));
  const fratelli = anni(fratelliCon(g, p).map(([f]) => [f.nascita, f.nascita_q]));
  const stime: number[] = [];
  if (sesso && nozze.length) stime.push(nozze[0] - ALLE_NOZZE[sesso]);
  if (nati.length) stime.push(nati[0] - PRIMO_FIGLIO[sesso ?? 'M']);
  if (fratelli.length) stime.push(fratelli[Math.floor(fratelli.length / 2)]);
  for (const [chi, età] of [[g.madre(p), GENITORE.F], [g.padre(p), GENITORE.M]] as const) for (const a of anni([[chi?.nascita, chi?.nascita_q]])) stime.push(a + età);
  const stimati = figli.map((f) => annoProbabile(g, f)).filter((a): a is number => a != null);
  const primo = Math.min(...nati, ...stimati); // il primo figlio, contando anche quelli di cui c'è solo la stima
  if (primo !== Infinity) stime.push(primo - PRIMO_FIGLIO[sesso ?? 'M']);
  const l = limitiAnni(g, p), eta = ETA_FIGLI[sesso ?? 'M'].min;
  // dentro i limiti certi, e con l'età giusta anche rispetto ai figli stimati e ai genitori con una data «circa»
  const daGenitori = Math.max(-Infinity, ...anni([[g.madre(p)?.nascita, g.madre(p)?.nascita_q]]).map((a) => a + ETA_FIGLI.F.min), ...anni([[g.padre(p)?.nascita, g.padre(p)?.nascita_q]]).map((a) => a + ETA_FIGLI.M.min));
  return stime.find((a) => (l.natoPrima == null || a < l.natoPrima) && (l.natoDopo == null || a > l.natoDopo) && a + eta <= primo && a >= daGenitori) ?? null;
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
  let da = Math.max(n?.[0] ?? -Infinity, (m?.[0] ?? -Infinity) - VITA_MASSIMA);
  let entro = Math.min(n?.[1] ?? Infinity, m?.[1] ?? Infinity);
  // una delle due era già morta quando l'altra nasceva o era ancora viva
  if (da > v.mortoEntro + MESE || (m && v.vivoFino > m[1] + MESE)) return true;
  const di = posto ? g.get(posto.di) : undefined;
  if (di) {
    const w = vita(g, di);
    if (posto!.come === 'padre' || posto!.come === 'madre') {
      entro = Math.min(entro, w.natoEntro - (posto!.come === 'madre' ? ETA_MADRE : ETA_PADRE));
      da = Math.max(da, w.natoDa - ULTIMO_FIGLIO[posto!.come === 'madre' ? 'F' : 'M']);
      // morta prima che il figlio nascesse (il padre fino a 10 mesi prima)
      if (w.natoDa > Math.min(v.mortoEntro, m?.[1] ?? Infinity) + (posto!.come === 'padre' ? DOPO_IL_PADRE : 0) + MESE) return true;
    } else if (posto!.come === 'fratello') {
      const f = giorni(di.nascita, di.nascita_q);
      if (f) { da = Math.max(da, f[0] - FRATELLI_PADRE); entro = Math.min(entro, f[1] + FRATELLI_PADRE); }
    } else if (posto!.come === 'figlio') {
      da = Math.max(da, w.natoDa + (di.sesso === 'F' ? ETA_MADRE : ETA_PADRE));
      entro = Math.min(entro, w.natoEntro + ULTIMO_FIGLIO[di.sesso === 'F' ? 'F' : 'M'], w.mortoEntro + (di.sesso === 'F' ? 0 : DOPO_IL_PADRE));
      // e nemmeno troppo lontano dagli altri figli
      const scarto = di.sesso === 'F' ? FRATELLI_MADRE : FRATELLI_PADRE;
      for (const f of g.figli(di)) {
        const nf = f.id !== b.id && giorni(f.nascita, f.nascita_q);
        if (nf) { da = Math.max(da, nf[0] - scarto); entro = Math.min(entro, nf[1] + scarto); }
      }
    } else if (posto!.come === 'coniuge') {
      // tutti e due devono essere stati vivi e in età da sposarsi
      if (w.natoDa + ETA_GENITORE > Math.min(v.mortoEntro, m?.[1] ?? Infinity) + MESE || Math.max(da, v.natoDa) + ETA_GENITORE > w.mortoEntro + MESE) return true;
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
    if (x.vivoFino - y.natoEntro > VITA_MASSIMA) return `avrebbe vissuto più di ${ANNI_MASSIMI} anni`;
  }
  return null;
}
