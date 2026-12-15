// L'albero di tutto il paese: con centinaia di persone il disegno richiede qualche secondo di calcolo.
// Per non far aspettare: si prepara in sottofondo (in un worker) appena l'albero è caricato, si tiene in memoria
// e anche sul telefono (finché i dati non cambiano), così aprirlo e passare da un albero all'altro è immediato.
// Gli alberi piccoli si disegnano subito, sul posto.

import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { alberiSeparati, type Grafo } from '../../lib/albero/grafo';
import { misuraPersone, misureNote, firmaCaratteri } from './disegno';
import { disponiIntero, disponiInteroMemo, type DisegnoIntero } from './intero-disegno';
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

let worker: Worker | null = null;
let senzaWorker = false;
let numero = 0;
let vMandata = -1;
const attese = new Map<number, { ok: (d: DisegnoIntero) => void; ko: (e: Error) => void; g: Grafo; avanza: (f: number) => void }>();

function nelWorker(g: Grafo, gruppo: string[], avanza: (f: number) => void): Promise<DisegnoIntero> {
  if (senzaWorker || typeof Worker === 'undefined') return Promise.reject(new Error('niente worker'));
  const testo = testoDati();
  if (grafoAttuale() !== g || !testo) return Promise.reject(new Error('dati cambiati'));
  if (!worker) {
    try {
      worker = new Worker(new URL('./intero-worker.ts', import.meta.url), { type: 'module' });
    } catch {
      senzaWorker = true;
      return Promise.reject(new Error('niente worker'));
    }
    worker.onmessage = (e: MessageEvent) => {
      const a = attese.get(e.data.n);
      if (!a) return;
      if (e.data.progresso !== undefined) { a.avanza(e.data.progresso); return; }
      attese.delete(e.data.n);
      if (e.data.errore) a.ko(new Error(e.data.errore));
      else a.ok(conPersone(a.g, e.data.d));
    };
    worker.onerror = () => {
      senzaWorker = true;
      worker?.terminate();
      worker = null;
      for (const a of attese.values()) a.ko(new Error('worker fermo'));
      attese.clear();
    };
  }
  // le scritte si misurano qui, con i caratteri veri della pagina; il worker usa queste misure
  misuraPersone(gruppo.map((id) => g.get(id)!).filter(Boolean), g);
  firmaCaratteri();
  const n = ++numero;
  worker.postMessage({ n, v: g.v, testo: g.v !== vMandata ? testo : null, gruppo, misure: misureNote() });
  vMandata = g.v;
  return new Promise((ok, ko) => attese.set(n, { ok, ko, g, avanza }));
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
  const pr = nelWorker(g, gruppo, (f) => { avanzamento.set(k, f); cambiato(); })
    .catch(() => sulPosto(g, gruppo))
    .then((d) => {
      ricorda(k, gruppo, d);
      if (gruppo.length >= GRANDE) salva(k, d);
      return d;
    })
    .finally(() => { inCorso.delete(k); avanzamento.delete(k); cambiato(); });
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
