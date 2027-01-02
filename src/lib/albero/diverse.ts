// «Sono di sicuro due persone diverse?»: le cose che rendono impossibile che due schede siano la stessa persona.
// Vale solo ciò che è certo: si confronta ogni limite di una scheda con quello opposto dell'altra, con margini larghi
// per le date incerte. Nel dubbio la risposta è no e la coppia resta da controllare.

import type { Persona } from './tipi';
import type { Grafo } from './grafo';
import { leggiData, ANNO_OGGI } from './date';
import { somiglianzaNome, somiglianzaCognome } from './nomi';

export const ANNO = 365.25;
const CIRCA = 10 * ANNO; // le età scritte negli atti sbagliano anche di parecchi anni
export const MESE = 31; // battesimo al posto della nascita, sepoltura al posto della morte
export const DOPO_IL_PADRE = 300; // un figlio può nascere mesi dopo la morte del padre
export const ETA_GENITORE = 13 * ANNO; // nessuno si sposa prima
// i casi estremi trovati nell'albero: padre da 18 anni e mezzo (1933) a 72 (1940), madre da 16 e mezzo (1820) a quasi 47 (1859).
// Senza margine: se un atto ne trova uno fuori vale l'atto, e qui si allarga (lo segnala controllo-completo.py)
// (in anni: le usano anche i punteggi di riconosci.ts, e sono scritte in «Come leggere le date» nella pagina iniziale)
export const ETA_FIGLI = { M: { min: 18, max: 73 }, F: { min: 16, max: 47 } };
const ETA_PADRE = ETA_FIGLI.M.min * ANNO;
const ETA_MADRE = ETA_FIGLI.F.min * ANNO;
// Gli indizi per la stima: quanti anni separano la nascita da quel fatto, e di quanto si sbaglia di solito (chi sbaglia di meno pesa di più).
// Sono i valori che rendono minimo l'errore medio su chi ha la data vera: li trova strumenti/controllo/taratura-stima.py, rifarlo se l'albero
// cresce molto. Servono solo per la stima mostrata, non escludono nessuno. Se cambiano, aggiornare «Come leggere le date» nella pagina iniziale.
const INDIZI = {
  nozze: { F: 24, M: 28, scarto: 4 },
  // la media degli anni dei figli che si conoscono; più sono, meno si sbaglia
  figli: { F: 32, M: 36, scarto: (sesso: 'F' | 'M', quanti: number) => (sesso === 'F' ? Math.hypot(0.5, 3.5 / Math.sqrt(quanti)) : Math.hypot(2.5, 5 / Math.sqrt(quanti))) },
  coniuge: { F: -4, M: 4, scarto: 3 }, // il marito ha di solito 4 anni più della moglie
  fratelli: { scarto: 4.5 }, // la media dei loro anni
  madre: { anni: 33, scarto: 4 },
  padre: { anni: 36, scarto: 10 },
  nozzeGenitori: { anni: 7, scarto: 3.5 },
};
// distanza massima tra fratelli: nell'albero al più 29 anni con la stessa madre, 36 con lo stesso padre
const FRATELLI_MADRE = 30 * ANNO;
const FRATELLI_PADRE = 35 * ANNO;
const ULTIMO_FIGLIO = { F: ETA_FIGLI.F.max * ANNO, M: ETA_FIGLI.M.max * ANNO };
export const ANNI_MASSIMI = 110; // nell'albero il più longevo ne ha 103
const VITA_MASSIMA = ANNI_MASSIMI * ANNO;

/** Il primo e l'ultimo giorno che una data può indicare. «prima» dà solo il limite più tardo, «dopo» solo il più presto. */
export function giorni(data: string | null | undefined, q?: string | null): [number, number] | null {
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
export type Vita = {
  natoDa: number; // non può essere nato prima di qui…
  natoEntro: number; // …né dopo
  vivoFino: number; // non può essere morto prima di quel giorno (che può anche venire prima della nascita)
  mortoEntro: number; // era di sicuro già morto dopo
};

/** Gli altri figli della madre e del padre, ognuno con la distanza massima che può avere da p. */
function fratelliCon(g: Grafo, p: Persona): [Persona, number][] {
  const out: [Persona, number][] = [];
  const madre = g.madre(p), padre = g.padre(p);
  if (madre) for (const f of g.figli(madre)) if (f.id !== p.id) out.push([f, FRATELLI_MADRE]);
  if (padre) for (const f of g.figli(padre)) if (f.id !== p.id) out.push([f, FRATELLI_PADRE]);
  return out;
}

const propria = (p: Persona): Vita => {
  const n = giorni(p.nascita, p.nascita_q), m = giorni(p.morte, p.morte_q);
  const natoDa = n?.[0] ?? -Infinity;
  // nessuno nasce dopo oggi: da qui viene un limite anche per i genitori e i nonni di chi non ha date
  return { natoDa, natoEntro: Math.max(natoDa, Math.min(n?.[1] ?? Infinity, Date.now() / 864e5)), vivoFino: Math.max(natoDa, m?.[0] ?? -Infinity), mortoEntro: m?.[1] ?? Infinity };
};

/**
 * Stringe la vita di una persona con quello che si sa adesso dei parenti (le loro vite in `vite`). true se è cambiato qualcosa.
 * Un limite che contraddice una data scritta non si applica: la data scritta vale di più.
 */
function stringi(g: Grafo, p: Persona, v: Vita, vite: Map<string, Vita>): boolean {
  let cambiata = false;
  const natoDa = (x: number) => { if (x > v.natoDa + 1 && x <= v.natoEntro + MESE) { v.natoDa = Math.min(x, v.natoEntro); cambiata = true; } };
  const natoEntro = (x: number) => { if (x < v.natoEntro - 1 && x >= v.natoDa - MESE) { v.natoEntro = Math.max(x, v.natoDa); cambiata = true; } };
  const vivoFino = (x: number) => { if (x > v.vivoFino + 1 && x <= v.mortoEntro + MESE) { v.vivoFino = x; cambiata = true; } };
  vivoFino(v.natoDa);
  natoEntro(v.mortoEntro);
  for (const { coniuge, unione } of g.coniugi(p)) {
    const u = giorni(unione?.data, unione?.data_q), c = vite.get(coniuge.id);
    if (u) { natoEntro(u[1] - ETA_GENITORE); vivoFino(u[0]); }
    // anche senza la data delle nozze: quel giorno erano vivi e in età tutti e due
    if (c) { vivoFino(c.natoDa + ETA_GENITORE); natoEntro(c.mortoEntro - ETA_GENITORE); }
  }
  for (const f of g.figli(p)) {
    const c = vite.get(f.id);
    if (!c) continue;
    const padre = f.padre_id === p.id;
    natoEntro(c.natoEntro - (padre ? ETA_PADRE : ETA_MADRE));
    natoDa(c.natoDa - (padre ? ULTIMO_FIGLIO.M : ULTIMO_FIGLIO.F));
    vivoFino(c.natoDa - (padre ? DOPO_IL_PADRE : 0));
  }
  for (const gen of g.genitori(p)) {
    const c = vite.get(gen.id);
    if (!c) continue;
    const padre = gen.id === p.padre_id;
    natoDa(c.natoDa + (padre ? ETA_PADRE : ETA_MADRE));
    natoEntro(c.natoEntro + (padre ? ULTIMO_FIGLIO.M : ULTIMO_FIGLIO.F));
    natoEntro(c.mortoEntro + (padre ? DOPO_IL_PADRE : 0));
  }
  // la distanza tra fratelli serve solo a chi non ha la data
  if (leggiData(p.nascita).anno == null) for (const [f, scarto] of fratelliCon(g, p)) {
    const c = vite.get(f.id);
    if (c) { natoDa(c.natoDa - scarto); natoEntro(c.natoEntro + scarto); }
  }
  natoDa(v.vivoFino - VITA_MASSIMA); // chi era vivo quel giorno non può essere nato più di 110 anni prima
  const fine = v.natoEntro + VITA_MASSIMA;
  if (fine < v.mortoEntro - 1 && fine >= v.vivoFino - MESE) { v.mortoEntro = fine; cambiata = true; }
  return cambiata;
}

const memoVite = new WeakMap<Grafo, Map<string, Vita>>();
/** Le vite di tutti: i limiti passano da un parente all'altro (nonni, nipoti, cognati…) finché non c'è più niente da stringere. */
function vite(g: Grafo): Map<string, Vita> {
  let m = memoVite.get(g);
  if (m) return m;
  memoVite.set(g, (m = new Map()));
  for (const p of g.persone.values()) m.set(p.id, propria(p));
  for (let giro = 0, cambia = true; cambia && giro < 30; giro++) {
    cambia = false;
    for (const p of g.persone.values()) if (stringi(g, p, m.get(p.id)!, m)) cambia = true;
  }
  return m;
}
export function vita(g: Grafo, p: Persona): Vita {
  const tutte = vite(g);
  if (g.persone.get(p.id) === p) return tutte.get(p.id)!;
  // una scheda non ancora salvata: le sue date, strette con i parenti indicati
  const v = propria(p);
  stringi(g, p, v, tutte);
  return v;
}

export const annoDi = (giorno: number) => new Date(giorno * 864e5).getUTCFullYear();

/** Per chi non ha date: quello che si sa comunque per certo dai parenti (anni). */
export function limitiAnni(g: Grafo, p: Persona): { natoPrima: number | null; natoDopo: number | null; vivoNel: number | null } {
  const v = vita(g, p);
  return {
    natoPrima: annoDi(v.natoEntro) < ANNO_OGGI ? annoDi(v.natoEntro) + 1 : null,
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

/** L'ultimo anno in cui era di sicuro ancora vivo, per chi non ha la data di morte: nozze o nascita di un figlio. null se non dice niente di più della nascita. */
export function vivoNoto(g: Grafo, p: Persona): number | null {
  if (p.morte && p.morte_q !== 'prima') return null;
  const { vivoNel, natoPrima } = limitiAnni(g, p);
  return vivoNel != null && vivoNel > (leggiData(p.nascita).anno ?? annoProbabile(g, p) ?? natoPrima ?? 9999) + 12 ? vivoNel : null;
}

/**
 * Anno di nascita probabile per chi non ha la data: la media di tutti gli indizi che ci sono (nozze, figli, fratelli, genitori,
 * nozze dei genitori, coniuge), dove pesa di più chi sbaglia di meno, sempre dentro i limiti. Provata il 2/1/2027 nascondendo la data
 * a chi ce l'ha: in media sbaglia di 3,5 anni; lasciando solo gli indizi che hanno di solito le persone senza data, di 4,7. Un calcolo
 * molto più complicato (la probabilità di ogni anno) arriva a 3,4 e 4,65: non ne vale la pena. Se non c'è nessun indizio, dalla
 * stima dei figli. È solo un'indicazione: nei suggerimenti toglie punti, non è mai un divieto.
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
  const figli = g.figli(p), madre = g.madre(p), padre = g.padre(p);
  const sesso = p.sesso === 'F' || (!p.sesso && figli.some((f) => f.madre_id === p.id)) ? 'F' : 'M';
  const coniugi = g.coniugi(p);
  const nozze = anni(coniugi.map(({ unione }) => [unione?.data, unione?.data_q]));
  const nati = anni(figli.map((f) => [f.nascita, f.nascita_q]));
  const fratelli = anni([...new Set(fratelliCon(g, p).map(([f]) => f))].map((f) => [f.nascita, f.nascita_q]));
  const media = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
  const nozzeGenitori = madre && padre ? anni(g.coniugi(madre).filter((c) => c.coniuge.id === padre.id).map(({ unione }) => [unione?.data, unione?.data_q])) : [];
  const indizi: [number, number][] = []; // [anno, di quanto sbaglia]
  if (nozze.length) indizi.push([nozze[0] - INDIZI.nozze[sesso], INDIZI.nozze.scarto]);
  if (nati.length) indizi.push([media(nati) - INDIZI.figli[sesso], INDIZI.figli.scarto(sesso, nati.length)]);
  if (fratelli.length) indizi.push([media(fratelli), INDIZI.fratelli.scarto]);
  if (nozzeGenitori.length) indizi.push([nozzeGenitori[0] + INDIZI.nozzeGenitori.anni, INDIZI.nozzeGenitori.scarto]);
  for (const a of anni([[madre?.nascita, madre?.nascita_q]])) indizi.push([a + INDIZI.madre.anni, INDIZI.madre.scarto]);
  for (const a of anni([[padre?.nascita, padre?.nascita_q]])) indizi.push([a + INDIZI.padre.anni, INDIZI.padre.scarto]);
  for (const a of anni(coniugi.map(({ coniuge }) => [coniuge.nascita, coniuge.nascita_q])).slice(0, 1)) indizi.push([a - INDIZI.coniuge[sesso], INDIZI.coniuge.scarto]);
  const stimati = figli.map((f) => annoProbabile(g, f)).filter((a): a is number => a != null);
  const primo = Math.min(...nati, ...stimati); // il primo figlio, contando anche quelli di cui c'è solo la stima
  if (!indizi.length && stimati.length) indizi.push([media(stimati) - INDIZI.figli[sesso], 1]);
  if (!indizi.length) return null;
  let somma = 0, pesi = 0;
  for (const [a, scarto] of indizi) { somma += a / scarto ** 2; pesi += 1 / scarto ** 2; }
  let a = Math.round(somma / pesi);
  // l'età giusta anche rispetto ai figli stimati e ai genitori con una data «circa», e per ultimi i limiti certi
  for (const x of anni([[madre?.nascita, madre?.nascita_q]])) a = Math.max(a, x + ETA_FIGLI.F.min);
  for (const x of anni([[padre?.nascita, padre?.nascita_q]])) a = Math.max(a, x + ETA_FIGLI.M.min);
  a = Math.min(a, primo - ETA_FIGLI[sesso].min);
  const l = limitiAnni(g, p);
  if (l.natoDopo != null) a = Math.max(a, l.natoDopo + 1);
  if (l.natoPrima != null) a = Math.min(a, l.natoPrima - 1);
  return a;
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
