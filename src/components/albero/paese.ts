// L'albero di tutto il paese: con centinaia di persone il disegno richiede qualche secondo di calcolo.
// Per non far aspettare: si prepara in sottofondo (in un worker) appena l'albero è caricato, si tiene in memoria
// e anche sul telefono, così aprirlo e passare da un albero all'altro è immediato. Quando l'albero cambia si mostra
// subito il disegno di prima, e quello nuovo lo sostituisce appena è pronto.
// Gli alberi piccoli si disegnano subito, sul posto.

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { alberiSeparati, type Grafo } from '../../lib/albero/grafo';
import { cella, misuraPersone, misureNote, firmaCaratteri } from './disegno';
import { nomeCompleto } from '../../lib/albero/grafo';
import { disponiIntero, disponiInteroMemo, chiaveDisegno, disegnoFatto, tieniDisegno, meglioCosto, TUTTI_I_MODI, type DisegnoIntero, type ModoFratelli } from './intero-disegno';
import { testoDati, grafo as grafoAttuale } from './negozio';

/** Da quante persone in su il disegno si prepara in sottofondo. */
const GRANDE = 150;
/** Oltre questo il calcolo terrebbe un telefono occupato per decine di minuti: si mostra solo il disegno già fatto
 *  (scripts/disegno-paese-a-mano.mjs) e il dispositivo non calcola niente. */
const TROPPO = 3000;
/** Dove si tiene il disegno sul telefono: nella memoria delle pagine, che a differenza di localStorage (5 MB su iPhone,
 *  quasi tutti presi dai dati) ha posto. La voce in localStorage è quella di prima, letta finché c'è. */
const DEPOSITO = 'albero-pdp-disegno';
const VOCE = '/albero-disegno-paese';
const SUL_TELEFONO = 'albero-pdp-paese-v1';

const pronti = new Map<string, DisegnoIntero>();
/** L'ultimo disegno di ogni albero (per la sua prima persona): si mostra mentre si prepara quello con i dati nuovi. */
const ultimo = new Map<string, DisegnoIntero>();
const inCorso = new Map<string, Promise<DisegnoIntero>>();
/** A che punto è il disegno in corso di ogni albero (per la sua prima persona, da 0 a 1), detto dal worker mentre lavora. */
const avanzamento = new Map<string, number>();
/** Il disegno in lavorazione di ogni albero (per la sua prima persona). Finché non è cominciato il calcolo lo si può
 *  fermare per farne uno più nuovo; cominciato il calcolo, finisce. */
type InLavorazione = { k: string; firma: string; calcola: boolean; promessa?: Promise<DisegnoIntero>; annulla: () => void };
const lavoroPer = new Map<string, InLavorazione>();
/** I dati arrivati mentre si calcolava: appena finito se ne fa uno solo, con gli ultimi. */
const dopo = new Map<string, { g: Grafo; gruppo: string[] }>();

let versione = 0;
const ascolta = new Set<() => void>();
const cambiato = () => { versione++; ascolta.forEach((f) => f()); };

const chiaveDi = (g: Grafo, gruppo: string[]) => `${g.v}|${firmaCaratteri()}|${gruppo.length}|${gruppo[0]}`;
/** Le persone di adesso nei riquadri di un disegno salvato. Se intanto a qualcuno si è aggiunta una data o un nome
 *  più lungo, il suo riquadro cresce: le scritte non escono mai. */
const conPersone = (g: Grafo, d: DisegnoIntero): DisegnoIntero => ({ ...d, nodi: d.nodi.map((n) => {
  const p = n.id ? g.get(n.id) : undefined;
  if (!p || n.tondo || n.curva) return { ...n, p };
  const c = cella(p, g, n.coniuge);
  return { ...n, p, w: Math.max(n.w ?? c.w, c.w), h: Math.max(n.h ?? c.h, c.h) };
}) });

function ricorda(k: string, gruppo: string[], d: DisegnoIntero) {
  pronti.set(k, d);
  ultimo.set(gruppo[0], d);
  while (pronti.size > 8) pronti.delete(pronti.keys().next().value!);
}

// ---------------------------------------------------------------- sul telefono (un solo disegno: il più recente)

type Salvato = { v: number; n: number; primo: string; firma: string; d: DisegnoIntero };
/** Il disegno preparato mentre si pubblicava il sito (scripts/disegno-paese.mjs): si scarica una volta sola. */
const PUBBLICATO = '/data/albero-paese.json';
let pubblicato: Promise<Salvato | null> | null = null;
const leggiPubblicato = () => (pubblicato ||= fetch(PUBBLICATO, { signal: AbortSignal.timeout?.(60_000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null) as Promise<Salvato | null>);
let salvato: Salvato | null = null;
let lettura: Promise<void> | null = null;

/** Si legge una volta sola il disegno tenuto sul telefono. */
function leggiSalvato(): Promise<void> {
  return (lettura ||= (async () => {
    try {
      // in qualche browser la memoria delle pagine non risponde mai: dopo 2 secondi si va avanti senza
      salvato = await Promise.race([
        caches.open(DEPOSITO).then((c) => c.match(VOCE)).then((r) => (r ? (r.json() as Promise<Salvato>) : null)),
        new Promise<null>((ok) => setTimeout(() => ok(null), 2000)),
      ]);
    } catch {}
    if (!salvato) {
      try {
        const x = JSON.parse(localStorage.getItem(SUL_TELEFONO) || 'null');
        if (x?.k && x.d) {
          const [v, firma, n, primo] = String(x.k).split('|');
          salvato = { v: Number(v), firma, n: Number(n), primo, d: x.d };
        }
      } catch {}
    }
    cambiato();
  })());
}

async function salva(g: Grafo, gruppo: string[], firma: string, d: DisegnoIntero) {
  salvato = { v: g.v, n: gruppo.length, primo: gruppo[0], firma, d: { ...d, nodi: d.nodi.map(({ p, ...x }) => x) } };
  try {
    await (await caches.open(DEPOSITO)).put(VOCE, new Response(JSON.stringify(salvato), { headers: { 'Content-Type': 'application/json' } }));
    localStorage.removeItem(SUL_TELEFONO);
  } catch {}
}

/** Le misure delle scritte possono variare di qualche decimo di pixel da una volta all'altra (ingrandimento della
 *  pagina, schermo): sono gli stessi caratteri finché la differenza resta sotto l'1%. */
function stessiCaratteri(a: string, b: string): boolean {
  const x = a.split('/').map(Number), y = b.split('/').map(Number);
  return x.length === y.length && x.every((v, i) => Math.abs(v - y[i]) <= y[i] * 0.01);
}

/** Il disegno salvato, se è proprio quello di questo albero con i dati di adesso. */
function dalTelefono(g: Grafo, gruppo: string[]): DisegnoIntero | null {
  const s = salvato;
  if (!s || s.v !== g.v || s.n !== gruppo.length || s.primo !== gruppo[0] || !stessiCaratteri(s.firma, firmaCaratteri())) return null;
  return conPersone(g, s.d);
}

// ---------------------------------------------------------------- il disegno di prima, mentre si prepara il nuovo

const vecchi = new WeakMap<DisegnoIntero, { g: Grafo; d: DisegnoIntero }>();
/** Un disegno fatto con i dati di prima: senza le persone che non ci sono più, con le scritte di quelle di adesso. */
function comeVecchio(g: Grafo, d: DisegnoIntero): DisegnoIntero {
  const c = vecchi.get(d);
  if (c && c.g === g) return c.d;
  const out = conPersone(g, { ...d, nodi: d.nodi.filter((n) => !n.id || g.persone.has(n.id)) });
  vecchi.set(d, { g, d: out });
  return out;
}

const suoi = new WeakMap<string[], { d: DisegnoIntero; si: boolean }>();
/** Il disegno salvato è di questo albero? Sì se più di metà delle sue persone ci sta ancora (due alberi possono
 *  essersi uniti, o uno essersi diviso, e la prima persona non essere più la stessa). */
function salvatoDi(gruppo: string[]): DisegnoIntero | null {
  if (!salvato) return null;
  let c = suoi.get(gruppo);
  if (!c || c.d !== salvato.d) {
    const S = new Set(gruppo);
    c = { d: salvato.d, si: salvato.d.nodi.filter((n) => n.id && S.has(n.id)).length * 2 > salvato.d.nodi.length };
    suoi.set(gruppo, c);
  }
  return c.si ? c.d : null;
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
function lavora(l: Lavoratore, g: Grafo, testo: string, gruppo: string[], modi: ModoFratelli[], avanza: (f: number) => void, chi?: Chi): { n: number; promessa: Promise<DisegnoIntero> } {
  const n = ++numero;
  l.libero = false;
  l.w.postMessage({ n, v: g.v, testo: g.v !== l.v ? testo : null, gruppo, modi, misure: misureNote(), ...chi });
  l.v = g.v;
  return { n, promessa: new Promise((ok, ko) => attese.set(n, { ok, ko, avanza, l })) };
}

/** Un disegno in lavorazione nei worker, che si può annullare (i worker che ci stanno lavorando si fermano). */
type Lavoro = { promessa: Promise<DisegnoIntero>; annulla: () => void };

/** Per l'albero di una persona o di una parentela: chi sta in evidenza e la strada da mettere in fila. */
type Chi = { fuoco: string | null; strada?: string[] };

function nelWorker(g: Grafo, gruppo: string[], avanza: (f: number) => void, chi?: Chi): Lavoro {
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
  const compiti: ModoFratelli[][] = lavoratori.length > 1 && !chi?.strada ? TUTTI_I_MODI.map((m) => [m]) : [TUTTI_I_MODI];
  const fatto = compiti.map(() => 0);
  const miei: Compito[] = [], mieiN: number[] = [];
  const risultati = compiti.map((modi, i) => new Promise<DisegnoIntero>((ok, ko) => {
    const c: Compito = {
      avvia: (l) => {
        const { n, promessa } = lavora(l, g, testo, gruppo, modi, (f) => { fatto[i] = f; avanza(fatto.reduce((x, y) => x + y, 0) / fatto.length); }, chi);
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

/** Fino a tante persone il disegno è immediato e si fa sul posto; oltre, in sottofondo con la barra. */
const SUBITO = 400;

/** Il disegno di un albero di una persona o di una parentela: `d` è null finché si calcola, `avanza` va da 0 a 1. */
export function useDisegno(g: Grafo | null, S: Set<string> | null, fuoco: string | null, caratteri: number, strada?: string[]): { d: DisegnoIntero | null; avanza: number } {
  const k = useMemo(() => (g && S?.size ? chiaveDisegno(g, S, fuoco, undefined, strada) : ''), [g, S, fuoco, strada, caratteri]);
  const subito = !k || S!.size <= SUBITO || senzaWorker || typeof Worker === 'undefined';
  const d = !k ? null : subito ? disponiInteroMemo(g!, S!, fuoco, undefined, strada) : disegnoFatto(k) ?? null;
  const [stato, setStato] = useState({ k: '', avanza: 0 });
  useEffect(() => {
    if (!k || d) return;
    let vivo = true, ultimo = -1;
    const lavoro = nelWorker(g!, [...S!], (f) => { const n = Math.round(f * 100); if (vivo && n !== ultimo) { ultimo = n; setStato({ k, avanza: f }); } }, { fuoco, strada });
    lavoro.promessa
      // senza worker si calcola sulla pagina, dopo aver lasciato il tempo di mostrare la barra
      .catch((e: Error) => (e?.message === 'annullato' ? Promise.reject(e) : new Promise<DisegnoIntero>((ok) => setTimeout(() => ok(disponiIntero(g!, S!, fuoco, undefined, strada)), 80))))
      .then((r) => { tieniDisegno(k, r); if (vivo) setStato({ k, avanza: 1 }); })
      .catch(() => {});
    return () => { vivo = false; lavoro.annulla(); };
  }, [k, !d]);
  return { d, avanza: stato.k === k ? stato.avanza : 0 };
}

/**
 * Avviso in console quando il disegno a schermo non coincide con le persone e i legami che ci dovrebbero stare
 * (di solito il disegno di tutto il paese, che si rifà a mano): così chi gestisce l'albero se ne accorge.
 */
export function useControlloDisegno(g: Grafo | null, dove: string, attese: Iterable<string> | null | undefined, d: DisegnoIntero | null) {
  useEffect(() => {
    if (!g || !d || !attese) return;
    const devono = new Set(attese), ci = new Set<string>();
    for (const n of d.nodi) if (n.id) ci.add(n.id);
    const mancano = [...devono].filter((id) => !ci.has(id)), inPiu = [...ci].filter((id) => !devono.has(id));
    const senzaLinea = [...ci].filter((id) => {
      const p = g.get(id);
      return !!p && [p.padre_id, p.madre_id].some((x) => !!x && ci.has(x)) && !d.lineaFiglio[id];
    });
    if (!mancano.length && !inPiu.length && !senzaLinea.length) return;
    const chi = (ids: string[]) => ids.slice(0, 10).map((id) => { const p = g.get(id); return `${p ? nomeCompleto(p) : '?'} [${id}]`; }).join(', ') + (ids.length > 10 ? ` e altri ${ids.length - 10}` : '');
    console.warn([
      `[albero] ${dove}: il disegno a schermo non coincide con i dati. Persone attese ${devono.size}, disegnate ${ci.size}.`,
      mancano.length ? `Mancano ${mancano.length}: ${chi(mancano)}` : '',
      inPiu.length ? `In più ${inPiu.length}: ${chi(inPiu)}` : '',
      senzaLinea.length ? `Senza la linea ai genitori ${senzaLinea.length}: ${chi(senzaLinea)}` : '',
    ].filter(Boolean).join('\n'));
  }, [g, d, attese, dove]);
}

/** C'è un disegno (anche di una versione di prima) da far vedere mentre si prepara quello nuovo. */
const daMostrare = (gruppo: string[]) => ultimo.has(gruppo[0]) || !!salvatoDi(gruppo);

/** Aspetta che il disegno a schermo sia comparso (finché c'è l'avviso «Sto disegnando» non lo è) e la pagina sia libera. */
async function calma() {
  const attendi = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
  for (let i = 0; i < 120 && document.querySelector('.ab-carica'); i++) await attendi(500);
  await attendi(1500);
  await new Promise<void>((ok) => ('requestIdleCallback' in window ? (window as any).requestIdleCallback(() => ok(), { timeout: 8000 }) : ok()));
}

/** Il disegno di un albero di tutto il paese: subito se è già pronto, se no lo si prepara. */
export function prepara(g: Grafo, gruppo: string[]): Promise<DisegnoIntero> {
  const k = chiaveDi(g, gruppo);
  const fatto = pronti.get(k);
  if (fatto) return Promise.resolve(fatto);
  const gia = inCorso.get(k);
  if (gia) return gia;
  const firma = firmaCaratteri();
  const altro = lavoroPer.get(gruppo[0]);
  if (altro && altro.k !== k) {
    // dati nuovi mentre si calcola: non si ricomincia (con dati che cambiano di continuo non si finirebbe mai).
    // Si finisce, si mostra quello, e poi se ne fa uno con i dati di quel momento
    if (altro.calcola && altro.firma === firma) {
      dopo.set(gruppo[0], { g, gruppo });
      return altro.promessa!;
    }
    // calcolo non ancora cominciato, o caratteri cambiati: quello non serve più
    altro.annulla();
  }
  dopo.delete(gruppo[0]);
  let annullato = false;
  let lavoro: Lavoro | null = null;
  const mio: InLavorazione = { k, firma, calcola: false, annulla: () => { annullato = true; lavoro?.annulla(); } };
  lavoroPer.set(gruppo[0], mio);
  const pr = leggiSalvato()
    .then(async () => {
      // nel frattempo possono essere arrivati dati nuovi: questo disegno non serve più
      if (annullato || grafoAttuale() !== g) throw new Error('annullato');
      const tenuto = dalTelefono(g, gruppo);
      if (tenuto) return tenuto;
      if (gruppo.length > TROPPO) {
        const p = await leggiPubblicato();
        if (annullato || grafoAttuale() !== g) throw new Error('annullato');
        if (p?.d && (!salvato || p.v > salvato.v)) { salvato = p; cambiato(); }
        const s = salvatoDi(gruppo);
        if (!s) throw new Error('nessun disegno pronto');
        return comeVecchio(g, s);
      }
      if (gruppo.length >= GRANDE) {
        const p = await leggiPubblicato();
        if (annullato || grafoAttuale() !== g) throw new Error('annullato');
        if (p?.d && p.v === g.v && p.n === gruppo.length && p.primo === gruppo[0] && stessiCaratteri(p.firma, firma)) {
          const d = conPersone(g, p.d);
          salva(g, gruppo, firma, d);
          return d;
        }
        // di una versione di prima: intanto si vede quello (se è più recente di ciò che il dispositivo ha già)
        if (p?.d && (!salvato || p.v > salvato.v)) { salvato = p; cambiato(); }
      }
      // se si vede già il disegno di prima, quello nuovo si comincia dopo che è comparso, a pagina libera
      if (daMostrare(gruppo)) {
        await calma();
        if (annullato || grafoAttuale() !== g) throw new Error('annullato');
      }
      lavoro = nelWorker(g, gruppo, (f) => {
        const prima = Math.round((avanzamento.get(gruppo[0]) ?? 0) * 100);
        avanzamento.set(gruppo[0], f);
        // la pagina si ridisegna solo per la barra: se c'è già un albero a schermo non serve (e con migliaia di
        // persone ridisegnarlo a ogni passo la bloccherebbe)
        if (Math.round(f * 100) !== prima && !daMostrare(gruppo)) cambiato();
      });
      mio.calcola = true;
      return lavoro.promessa
        .catch((e: Error) => (e?.message === 'annullato' || e?.message === 'dati cambiati' ? Promise.reject(e) : sulPosto(g, gruppo)))
        .then((d) => {
          if (gruppo.length >= GRANDE) salva(g, gruppo, firma, d);
          return d;
        });
    })
    .then((d) => {
      ricorda(k, gruppo, d);
      return d;
    })
    .finally(() => {
      inCorso.delete(k);
      if (lavoroPer.get(gruppo[0]) === mio) {
        lavoroPer.delete(gruppo[0]);
        avanzamento.delete(gruppo[0]);
        const poi = dopo.get(gruppo[0]);
        dopo.delete(gruppo[0]);
        if (poi && grafoAttuale() === poi.g) prepara(poi.g, poi.gruppo).catch(() => {});
      }
      cambiato();
    });
  mio.promessa = pr;
  inCorso.set(k, pr);
  return pr;
}

/** Appena l'albero è caricato (e i caratteri pronti), si prepara in sottofondo il disegno dell'albero più grande. */
export function preparaInSottofondo(g: Grafo) {
  const via = () => {
    if (grafoAttuale() !== g) return;
    const gr = alberiSeparati(g)[0];
    // quello enorme non si prepara in anticipo: il suo disegno pesa diversi MB e si scarica solo aprendolo
    if (gr && gr.length >= GRANDE && gr.length <= TROPPO) prepara(g, gr).catch(() => {});
  };
  const quandoLibero = () => ('requestIdleCallback' in window ? (window as any).requestIdleCallback(via, { timeout: 3000 }) : setTimeout(via, 800));
  if (typeof document !== 'undefined' && document.fonts) document.fonts.ready.then(quandoLibero);
  else quandoLibero();
}

/** I caratteri della pagina sono già pronti (servono per riconoscere il disegno salvato). */
let caricati = false;

/**
 * Il disegno dell'albero `gruppo` di tutto il paese. Se è grande e non è ancora pronto, si mostra l'ultimo
 * disegno fatto di quell'albero, in questa visita o in una di prima (`vecchio`), oppure niente finché non arriva.
 */
export function usePaese(g: Grafo | null, gruppo: string[] | undefined, caratteri: number): { d: DisegnoIntero | null; vecchio: boolean; avanza: number } {
  useSyncExternalStore((f) => { ascolta.add(f); return () => { ascolta.delete(f); }; }, () => versione, () => versione);
  const piccolo = !!gruppo && gruppo.length < GRANDE;
  const dPiccolo = useMemo(() => (g && gruppo && piccolo ? disponiInteroMemo(g, new Set(gruppo), null) : null), [g, gruppo, piccolo, caratteri]);
  const k = g && gruppo && !piccolo ? chiaveDi(g, gruppo) : '';
  let pronto = k ? pronti.get(k) : undefined;
  if (k && !pronto) {
    const tenuto = dalTelefono(g!, gruppo!);
    if (tenuto) { ricorda(k, gruppo!, tenuto); pronto = tenuto; }
  }
  useEffect(() => { if (k && g && gruppo) prepara(g, gruppo).catch(() => {}); }, [k]);
  // il disegno è sulla tela e non serve misurare niente: basta aspettare i caratteri della pagina
  const [pronta, setPronta] = useState(() => caricati);
  useEffect(() => {
    if (pronta) return;
    let vivo = true;
    Promise.resolve(document.fonts?.ready).then(() => { caricati = true; if (vivo) setPronta(true); });
    return () => { vivo = false; };
  }, [pronta]);
  if (!g || !gruppo) return { d: null, vecchio: false, avanza: 0 };
  if (piccolo) return { d: dPiccolo, vecchio: false, avanza: 1 };
  const avanza = avanzamento.get(gruppo[0]) ?? 0;
  if (!pronta) return { d: null, vecchio: false, avanza };
  if (pronto) return { d: pronto, vecchio: false, avanza: 1 };
  const prima = ultimo.get(gruppo[0]) ?? salvatoDi(gruppo);
  return { d: prima ? comeVecchio(g, prima) : null, vecchio: !!prima, avanza };
}
