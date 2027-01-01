// Il riepilogo dell'albero per la pagina iniziale del sito: quante persone, quante famiglie, quante generazioni,
// e la forma del ventaglio più completo. Nessun nome nel ventaglio: solo il colore della famiglia di ogni antenato.

import { chiaveCognome } from './nomi';
import { Grafo } from './grafo';
import type { Persona, Unione } from './tipi';

export type RigaRiepilogo = { id: string; nome: string | null; cognome: string | null; p: string | null; m: string | null; a: string | null; d: string | null; q?: string | null; dq?: string | null; s?: string | null };
export type UnioneRiepilogo = { id: string; a_id: string; b_id: string; data: string | null; data_q?: string | null };

export type Riepilogo = {
  persone: number;
  matrimoni: number;
  generazioni: number;
  /** l'anno di nascita più lontano */
  anno: number | null;
  /** true se quell'anno è stimato dai parenti o scritto come «circa»: sul sito si scrive «circa» */
  annoStimato?: boolean;
  /** le famiglie (cognomi con le grafie diverse insieme), dalla più numerosa: n = nome, c = persone, k = chiave per il link */
  famiglie: { n: string; c: number; k: string }[];
  ventaglio: Ventaglio | null;
};

export type Ventaglio = {
  /** generazioni mostrate */
  G: number;
  /** per ogni generazione (1..G) i suoi 2^g posti: 0 = antenato non ancora trovato, i = famiglia numero i (1 = la più presente) */
  s: number[][];
  /** per ogni generazione, i posti occupati da antenati che compaiono più di una volta */
  r: number[][];
  /** tinta di ogni famiglia (indice i-1), -1 = senza cognome */
  t: number[];
  /** quanti posti per ogni famiglia (indice i-1) */
  c: number[];
  trovati: number;
  posti: number;
  /** quanti antenati compaiono più di una volta */
  ripetuti: number;
};

/** La stessa tinta che usa l'albero (coloreCognome in components/albero/ui.tsx). */
const TINTE = [12, 32, 48, 95, 140, 168, 195, 215, 250, 285, 320, 345];
function tinta(c: string): number {
  const s = (c || '').toLowerCase().normalize('NFD').replace(/[^a-z]/g, '');
  if (!s) return -1;
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return TINTE[h % TINTE.length];
}

const G_VENTAGLIO = 7;

export function calcolaRiepilogo(righe: RigaRiepilogo[], unite: Map<string, string>, unioni: UnioneRiepilogo[]): Riepilogo {
  const per = new Map<string, RigaRiepilogo>();
  for (const r of righe) per.set(r.id, r);
  const vero = (id: string | null): RigaRiepilogo | undefined => {
    for (let i = 0; id && i < 8; i++) {
      const r = per.get(id);
      if (r) return r;
      id = unite.get(id) || null;
    }
    return undefined;
  };
  const padre = new Map<string, RigaRiepilogo | undefined>();
  const madre = new Map<string, RigaRiepilogo | undefined>();
  for (const r of righe) {
    const p = vero(r.p), m = vero(r.m);
    padre.set(r.id, p && p.id !== r.id ? p : undefined);
    madre.set(r.id, m && m.id !== r.id ? m : undefined);
  }

  // famiglie
  const fam = new Map<string, { grafie: Map<string, number>; c: number }>();
  for (const r of righe) {
    const nome = (r.cognome || '').trim();
    const k = chiaveCognome(nome);
    if (!k) continue;
    const f = fam.get(k) || { grafie: new Map<string, number>(), c: 0 };
    f.grafie.set(nome, (f.grafie.get(nome) || 0) + 1);
    f.c++;
    fam.set(k, f);
  }
  const famiglie = [...fam.entries()]
    .map(([k, f]) => ({ n: [...f.grafie.entries()].sort((a, b) => b[1] - a[1])[0][0], c: f.c, k }))
    .sort((a, b) => b.c - a.c || a.n.localeCompare(b.n, 'it'));

  // l'anno più lontano: lo stesso che si vede nelle pagine delle famiglie, quindi anche stimato dai parenti
  const g = new Grafo({
    persone: righe.map((r) => ({ id: r.id, nome: r.nome || '', cognome: r.cognome || '', padre_id: r.p, madre_id: r.m, sesso: r.s || '', nascita: r.a || '', nascita_q: r.q || '', morte: r.d || '', morte_q: r.dq || '' }) as unknown as Persona),
    unioni: unioni as unknown as Unione[],
  });
  let anno: number | null = null;
  let annoStimato = false;
  for (const p of g.persone.values()) {
    const y = g.annoNascita(p, true);
    if (y == null || y < 1000 || y > 2100) continue;
    const stimato = g.annoNascita(p) == null || !!per.get(p.id)?.q;
    // a parità di anno vale quello scritto negli atti
    if (anno === null || y < anno) { anno = y; annoStimato = stimato; }
    else if (y === anno && !stimato) annoStimato = false;
  }

  // generazioni: la linea più lunga da un antenato a un discendente
  const prof = new Map<string, number>();
  const profondita = (r: RigaRiepilogo, giro = 0): number => {
    const x = prof.get(r.id);
    if (x !== undefined) return x;
    if (giro > 60) return 1;
    prof.set(r.id, 1); // contro i cerchi
    const p = padre.get(r.id), m = madre.get(r.id);
    const v = 1 + Math.max(p ? profondita(p, giro + 1) : 0, m ? profondita(m, giro + 1) : 0);
    prof.set(r.id, v);
    return v;
  };
  let generazioni = 0;
  for (const r of righe) generazioni = Math.max(generazioni, profondita(r));

  // il ventaglio più completo: quanti posti occupati entro G generazioni (gli antenati ripetuti contano ogni volta)
  const memo = new Map<string, number>();
  const posti = (r: RigaRiepilogo, g: number): number => {
    if (g === 0) return 0;
    const key = r.id + ':' + g;
    const x = memo.get(key);
    if (x !== undefined) return x;
    memo.set(key, 0);
    let s = 0;
    for (const q of [padre.get(r.id), madre.get(r.id)]) if (q) s += 1 + posti(q, g - 1);
    memo.set(key, s);
    return s;
  };
  let radice: RigaRiepilogo | undefined, meglio = -1, meglio9 = -1;
  for (const r of righe) {
    const a = posti(r, G_VENTAGLIO);
    if (a < meglio) continue;
    const b = posti(r, 9);
    if (a > meglio || b > meglio9 || (b === meglio9 && radice && r.id < radice.id)) { radice = r; meglio = a; meglio9 = b; }
  }
  let ventaglio: Ventaglio | null = null;
  if (radice && meglio > 0) {
    const G = Math.max(2, Math.min(G_VENTAGLIO, profondita(radice) - 1));
    const livelli: (RigaRiepilogo | undefined)[][] = [];
    let liv: (RigaRiepilogo | undefined)[] = [radice];
    for (let g = 1; g <= G; g++) {
      const n = 2 ** g;
      const prossimo: (RigaRiepilogo | undefined)[] = new Array(n);
      for (let k = 0; k < n; k++) {
        const figlio = liv[k >> 1];
        prossimo[k] = figlio ? (k % 2 ? madre.get(figlio.id) : padre.get(figlio.id)) : undefined;
      }
      livelli.push(prossimo);
      liv = prossimo;
    }
    const volte = new Map<string, number>();
    const perFam = new Map<string, { n: number; t: number }>();
    for (const l of livelli) for (const p of l) {
      if (!p) continue;
      volte.set(p.id, (volte.get(p.id) || 0) + 1);
      const k = chiaveCognome((p.cognome || '').trim()) || '?';
      const f = perFam.get(k) || { n: 0, t: tinta(k === '?' ? '' : (p.cognome || '')) };
      f.n++;
      perFam.set(k, f);
    }
    const ordine = [...perFam.entries()].sort((a, b) => b[1].n - a[1].n);
    const indice = new Map(ordine.map(([k], i) => [k, i + 1]));
    const s = livelli.map((l) => l.map((p) => (p ? indice.get(chiaveCognome((p.cognome || '').trim()) || '?') || 0 : 0)));
    const r = livelli.map((l) => l.flatMap((p, k) => (p && (volte.get(p.id) || 0) > 1 ? [k] : [])));
    ventaglio = {
      G, s, r,
      t: ordine.map(([, f]) => f.t),
      c: ordine.map(([, f]) => f.n),
      trovati: livelli.reduce((a, l) => a + l.filter(Boolean).length, 0),
      posti: 2 ** (G + 1) - 2,
      ripetuti: [...volte.values()].filter((v) => v > 1).length,
    };
  }

  return { persone: righe.length, matrimoni: unioni.length, generazioni, anno, annoStimato, famiglie, ventaglio };
}
