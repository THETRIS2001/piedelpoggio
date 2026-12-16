// L'albero di tutto il paese: con centinaia di persone il disegno richiede qualche secondo di calcolo.
// Per non far aspettare: si prepara in sottofondo (in un worker) appena l'albero è caricato, si tiene in memoria
// e anche sul telefono (finché i dati non cambiano), così aprirlo e passare da un albero all'altro è immediato.
// Gli alberi piccoli si disegnano subito, sul posto.

import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { alberiSeparati, type Grafo } from '../../lib/albero/grafo';
import { misuraPersone, misureNote, firmaCaratteri } from './disegno';
import { disponiIntero, disponiInteroMemo, meglioCosto, TUTTI_I_MODI, type DisegnoIntero, type ModoFratelli } from './intero-disegno';
import { testoDati, grafo as grafoAttuale } from './negozio';

/** Da quante persone in su il disegno si prepara in sottofondo. */
const GRANDE = 150;
const SUL_TELEFONO = 'albero-pdp-paese-v1';

const pronti = new Map<string, DisegnoIntero>();
/** L'ultimo disegno di ogni albero (per la sua prima persona): si mostra mentre si prepara quello con i dati nuovi. */
const ultimo = new Map<string, DisegnoIntero>();
const inCorso = new Map<string, Promise<DisegnoIntero>>();
/** A che punto è il disegno in corso di ogni albero (da 0 a 1), detto dal worker mentre lavora. */
const avanzamento = new Map<string, number>();
/** Il disegno in lavorazione di ogni albero (per la sua prima persona), per poterlo fermare se ne serve uno nuovo. */
const lavoroPer = new Map<string, { k: string; annulla: () => void }>();

let versione = 0;
const ascolta = new Set<() => void>();
const cambiato = () => { versione++; ascolta.forEach((f) => f()); };

const chiaveDi = (g: Grafo, gruppo: string[]) => `${g.v}|${firmaCaratteri()}|${gruppo.length}|${gruppo[0]}`;
const conPersone = (g: Grafo, d: DisegnoIntero): DisegnoIntero => ({ ...d, nodi: d.nodi.map((n) => ({ ...n, p: n.id ? g.get(n.id) : undefined })) });

function ricorda(k: string, gruppo: string[], d: DisegnoIntero) {
  pronti.set(k, d);
  ultimo.set(gruppo[0], d);
  while (pronti.size > 8) pronti.delete(pronti.keys().next().value!);
}

// ---------------------------------------------------------------- sul telefono (un solo disegno: il più recente)

let letto: { k: string; d: DisegnoIntero } | null | undefined;
function dalTelefono(g: Grafo, k: string): DisegnoIntero | null {
  if (letto === undefined) {
    try { letto = JSON.parse(localStorage.getItem(SUL_TELEFONO) || 'null'); } catch { letto = null; }
  }
  if (!letto || letto.k !== k) return null;
  return conPersone(g, letto.d);
}
function salva(k: string, d: DisegnoIntero) {
  const leggero = { ...d, nodi: d.nodi.map(({ p, ...x }) => x) };
  letto = { k, d: leggero };
  try { localStorage.setItem(SUL_TELEFONO, JSON.stringify(letto)); } catch {}
}

// ---------------------------------------------------------------- worker
// Il disegno prova tre modi di mettere in fila i fratelli e tiene il migliore. I tre modi non dipendono l'uno dall'altro:
// ognuno lavora in un worker per conto suo (se il dispositivo ha più processori), così si finisce in circa un terzo del tempo.
// Il risultato è identico a quello di un lavoro solo: si sceglie con lo stesso confronto, nello stesso ordine.

type Lavoratore = { w: Worker; v: number; libero: boolean };
type Attesa = { ok: (d: DisegnoIntero) => void; ko: (e: Error) => void; avanza: (f: number) => void; l: Lavoratore };
type Compito = { avvia: (l: Lavoratore) => void; ko: (e: Error) => void };
let lavoratori: Lavoratore[] = [];
let senzaWorker = false;
let numero = 0;
const attese = new Map<number, Attesa>();
const coda: Compito[] = [];

/** Quanti worker usare: uno per modo, lasciando un processore alla pagina. */
const quantiWorker = () => Math.max(1, Math.min(TUTTI_I_MODI.length, (typeof navigator !== 'undefined' && navigator.hardwareConcurrency || 2) - 1));

function fermaTutto() {
  senzaWorker = true;
  for (const l of lavoratori) l.w.terminate();
  lavoratori = [];
  const errore = new Error('worker fermo');
  for (const a of attese.values()) a.ko(errore);
  attese.clear();
  for (const c of coda.splice(0)) c.ko(errore);
}

function pompa() {
  while (coda.length) {
    const l = lavoratori.find((x) => x.libero);
    if (!l) return;
    coda.shift()!.avvia(l);
  }
}

function nuovoLavoratore(): Lavoratore | null {
  try {
    const l: Lavoratore = { w: new Worker(new URL('./intero-worker.ts', import.meta.url), { type: 'module' }), v: -1, libero: true };
    l.w.onmessage = (e: MessageEvent) => {
      const a = attese.get(e.data.n);
      if (!a) return;
      if (e.data.progresso !== undefined) { a.avanza(e.data.progresso); return; }
      attese.delete(e.data.n);
      a.l.libero = true;
      if (e.data.errore) a.ko(new Error(e.data.errore));
      else a.ok(e.data.d);
      pompa();
    };
    l.w.onerror = () => fermaTutto();
    return l;
  } catch {
    senzaWorker = true;
    return null;
  }
}

/** Un lavoro su un worker libero: disegna `gruppo` provando solo i `modi` dati. */
function lavora(l: Lavoratore, g: Grafo, testo: string, gruppo: string[], modi: ModoFratelli[], avanza: (f: number) => void): { n: number; promessa: Promise<DisegnoIntero> } {
  const n = ++numero;
  l.libero = false;
  l.w.postMessage({ n, v: g.v, testo: g.v !== l.v ? testo : null, gruppo, modi, misure: misureNote() });
  l.v = g.v;
  return { n, promessa: new Promise((ok, ko) => attese.set(n, { ok, ko, avanza, l })) };
}

/** Un disegno in lavorazione nei worker, che si può annullare (i worker che ci stanno lavorando si fermano). */
type Lavoro = { promessa: Promise<DisegnoIntero>; annulla: () => void };

function nelWorker(g: Grafo, gruppo: string[], avanza: (f: number) => void): Lavoro {
  const no = (m: string): Lavoro => ({ promessa: Promise.reject(new Error(m)), annulla: () => {} });
  if (senzaWorker || typeof Worker === 'undefined') return no('niente worker');
  const testo = testoDati();
  if (grafoAttuale() !== g || !testo) return no('dati cambiati');
  while (lavoratori.length < quantiWorker()) {
    const l = nuovoLavoratore();
    if (!l) return no('niente worker');
    lavoratori.push(l);
  }
  // le scritte si misurano qui, con i caratteri veri della pagina; i worker usano queste misure
  misuraPersone(gruppo.map((id) => g.get(id)!).filter(Boolean), g);
  firmaCaratteri();
  // un solo worker: tutti i modi di fila; se no, un modo a testa
  const compiti: ModoFratelli[][] = lavoratori.length > 1 ? TUTTI_I_MODI.map((m) => [m]) : [TUTTI_I_MODI];
  const fatto = compiti.map(() => 0);
  const miei: Compito[] = [], mieiN: number[] = [];
  const risultati = compiti.map((modi, i) => new Promise<DisegnoIntero>((ok, ko) => {
    const c: Compito = {
      avvia: (l) => {
        const { n, promessa } = lavora(l, g, testo, gruppo, modi, (f) => { fatto[i] = f; avanza(fatto.reduce((x, y) => x + y, 0) / fatto.length); });
        mieiN.push(n);
        promessa.then(ok, ko);
      },
      ko,
    };
    miei.push(c);
    coda.push(c);
  }));
  // annullare: via i compiti ancora in coda, e i worker che ci stanno lavorando si fermano (se ne riprendono di nuovi)
  const annulla = () => {
    const errore = new Error('annullato');
    for (const c of miei) { const i = coda.indexOf(c); if (i >= 0) coda.splice(i, 1); }
    for (const n of mieiN) {
      const a = attese.get(n);
      if (!a) continue;
      attese.delete(n);
      a.l.w.terminate();
      lavoratori = lavoratori.filter((x) => x !== a.l);
      a.ko(errore);
    }
    for (const c of miei) c.ko(errore);
  };
  pompa();
  const promessa = Promise.all(risultati).then((ds) => {
    // si tiene il migliore, nell'ordine dei modi: cambia solo se un altro è davvero meglio
    let miglior = ds[0];
    for (const d of ds.slice(1)) if (meglioCosto(d.costo!, miglior.costo!)) miglior = d;
    // le persone non arrivano dai worker: la pagina le ha già, le rimette lei
    return conPersone(g, miglior);
  });
  return { promessa, annulla };
}

/** Senza worker si disegna sulla pagina, dopo aver lasciato il tempo di mostrare «Sto preparando…». */
const sulPosto = (g: Grafo, gruppo: string[]) =>
  new Promise<DisegnoIntero>((ok) => setTimeout(() => ok(disponiIntero(g, new Set(gruppo), null)), 50));

/** Il disegno di un albero di tutto il paese: subito se è già pronto, se no lo si prepara. */
export function prepara(g: Grafo, gruppo: string[]): Promise<DisegnoIntero> {
  const k = chiaveDi(g, gruppo);
  const fatto = pronti.get(k) ?? dalTelefono(g, k);
  if (fatto) { if (!pronti.has(k)) { ricorda(k, gruppo, fatto); cambiato(); } return Promise.resolve(fatto); }
  const gia = inCorso.get(k);
  if (gia) return gia;
  // se i caratteri sono cambiati mentre si disegnava (la pagina ha finito di caricarli), il disegno di prima non serve più:
  // si ferma, così i worker lavorano subito per quello giusto
  const altro = lavoroPer.get(gruppo[0]);
  if (altro && altro.k !== k) altro.annulla();
  const lavoro = nelWorker(g, gruppo, (f) => { avanzamento.set(k, f); cambiato(); });
  lavoroPer.set(gruppo[0], { k, annulla: lavoro.annulla });
  const pr = lavoro.promessa
    .catch((e: Error) => (e?.message === 'annullato' ? Promise.reject(e) : sulPosto(g, gruppo)))
    .then((d) => {
      ricorda(k, gruppo, d);
      if (gruppo.length >= GRANDE) salva(k, d);
      return d;
    })
    .finally(() => {
      inCorso.delete(k); avanzamento.delete(k);
      if (lavoroPer.get(gruppo[0])?.k === k) lavoroPer.delete(gruppo[0]);
      cambiato();
    });
  inCorso.set(k, pr);
  return pr;
}

/** Appena l'albero è caricato (e i caratteri pronti), si prepara in sottofondo il disegno dell'albero più grande. */
export function preparaInSottofondo(g: Grafo) {
  const via = () => {
    if (grafoAttuale() !== g) return;
    const gr = alberiSeparati(g)[0];
    if (gr && gr.length >= GRANDE) prepara(g, gr).catch(() => {});
  };
  const quandoLibero = () => ('requestIdleCallback' in window ? (window as any).requestIdleCallback(via, { timeout: 3000 }) : setTimeout(via, 800));
  if (typeof document !== 'undefined' && document.fonts) document.fonts.ready.then(quandoLibero);
  else quandoLibero();
}

/**
 * Il disegno dell'albero `gruppo` di tutto il paese. Se è grande e non è ancora pronto, si mostra l'ultimo
 * disegno fatto di quell'albero (con i dati di prima, `vecchio`), oppure niente finché non arriva.
 */
export function usePaese(g: Grafo | null, gruppo: string[] | undefined, caratteri: number): { d: DisegnoIntero | null; vecchio: boolean; avanza: number } {
  useSyncExternalStore((f) => { ascolta.add(f); return () => { ascolta.delete(f); }; }, () => versione, () => versione);
  const piccolo = !!gruppo && gruppo.length < GRANDE;
  const dPiccolo = useMemo(() => (g && gruppo && piccolo ? disponiInteroMemo(g, new Set(gruppo), null) : null), [g, gruppo, piccolo, caratteri]);
  const k = g && gruppo && !piccolo ? chiaveDi(g, gruppo) : '';
  const pronto = k ? pronti.get(k) ?? dalTelefono(g!, k) : null;
  useEffect(() => { if (k && g && gruppo) prepara(g, gruppo).catch(() => {}); }, [k]);
  if (!g || !gruppo) return { d: null, vecchio: false, avanza: 0 };
  if (piccolo) return { d: dPiccolo, vecchio: false, avanza: 1 };
  if (pronto) return { d: pronto, vecchio: false, avanza: 1 };
  const prima = ultimo.get(gruppo[0]);
  return { d: prima ?? null, vecchio: !!prima, avanza: avanzamento.get(k) ?? 0 };
}
