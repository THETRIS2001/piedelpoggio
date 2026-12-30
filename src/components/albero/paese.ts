// L'albero di tutto il paese: con migliaia di persone il disegno richiede qualche secondo di calcolo.
// Si calcola sempre sul dispositivo, con le persone di adesso: in sottofondo (in un worker), con la barra per chi
// aspetta. Quello fatto si tiene in memoria e anche sul telefono, così riaprirlo è immediato finché i dati non cambiano.
// Gli alberi piccoli si disegnano subito, sul posto.

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { alberiSeparati, type Grafo } from '../../lib/albero/grafo';
import { cella, misuraPersone, misureNote, firmaCaratteri } from './disegno';
import { disponiIntero, disponiInteroMemo, chiaveDisegno, disegnoFatto, tieniDisegno, meglioCosto, TUTTI_I_MODI, type DisegnoIntero, type ModoFratelli } from './intero-disegno';
import { testoDati, grafo as grafoAttuale } from './negozio';

/** Da quante persone in su il disegno si prepara in sottofondo. */
const GRANDE = 150;
/** Fino a tante persone il disegno si prepara in anticipo. */
const ANTICIPO = 3000;
/** Dove si tiene il disegno sul telefono: nella memoria delle pagine, che a differenza di localStorage (5 MB su iPhone,
 *  quasi tutti presi dai dati) ha posto. La voce in localStorage è quella di prima, letta finché c'è. */
const DEPOSITO = 'albero-pdp-disegno';
const VOCE = '/albero-disegno-paese';
const SUL_TELEFONO = 'albero-pdp-paese-v1';

const pronti = new Map<string, DisegnoIntero>();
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

function ricorda(k: string, d: DisegnoIntero) {
  pronti.set(k, d);
  while (pronti.size > 8) pronti.delete(pronti.keys().next().value!);
}

// ---------------------------------------------------------------- sul telefono (un solo disegno: il più recente)

/** Cambia quando cambia il modo di disporre le persone: i disegni tenuti con il modo di prima non servono più. */
const METODO = 2;
type Salvato = { m: number; v: number; n: number; primo: string; firma: string; d: DisegnoIntero };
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
    cambiato();
  })());
}

async function salva(g: Grafo, gruppo: string[], firma: string, d: DisegnoIntero) {
  salvato = { m: METODO, v: g.v, n: gruppo.length, primo: gruppo[0], firma, d: { ...d, nodi: d.nodi.map(({ p, ...x }) => x) } };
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
  if (!s || s.m !== METODO || s.v !== g.v || s.n !== gruppo.length || s.primo !== gruppo[0] || !stessiCaratteri(s.firma, firmaCaratteri())) return null;
  return conPersone(g, s.d);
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
      lavoro = nelWorker(g, gruppo, (f) => {
        const prima = Math.round((avanzamento.get(gruppo[0]) ?? 0) * 100);
        avanzamento.set(gruppo[0], f);
        if (Math.round(f * 100) !== prima) cambiato();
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
      ricorda(k, d);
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
    // quello enorme non si prepara in anticipo: terrebbe occupato il telefono anche di chi non lo apre
    if (gr && gr.length >= GRANDE && gr.length <= ANTICIPO) prepara(g, gr).catch(() => {});
  };
  const quandoLibero = () => ('requestIdleCallback' in window ? (window as any).requestIdleCallback(via, { timeout: 3000 }) : setTimeout(via, 800));
  if (typeof document !== 'undefined' && document.fonts) document.fonts.ready.then(quandoLibero);
  else quandoLibero();
}

/** I caratteri della pagina sono già pronti (servono per riconoscere il disegno salvato). */
let caricati = false;

/** Il disegno dell'albero `gruppo` di tutto il paese, con le persone di adesso: null finché si calcola. */
export function usePaese(g: Grafo | null, gruppo: string[] | undefined, caratteri: number): { d: DisegnoIntero | null; avanza: number } {
  useSyncExternalStore((f) => { ascolta.add(f); return () => { ascolta.delete(f); }; }, () => versione, () => versione);
  const piccolo = !!gruppo && gruppo.length < GRANDE;
  const dPiccolo = useMemo(() => (g && gruppo && piccolo ? disponiInteroMemo(g, new Set(gruppo), null) : null), [g, gruppo, piccolo, caratteri]);
  const k = g && gruppo && !piccolo ? chiaveDi(g, gruppo) : '';
  let pronto = k ? pronti.get(k) : undefined;
  if (k && !pronto) {
    const tenuto = dalTelefono(g!, gruppo!);
    if (tenuto) { ricorda(k, tenuto); pronto = tenuto; }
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
  if (!g || !gruppo) return { d: null, avanza: 0 };
  if (piccolo) return { d: dPiccolo, avanza: 1 };
  if (pronta && pronto) return { d: pronto, avanza: 1 };
  return { d: null, avanza: avanzamento.get(gruppo[0]) ?? 0 };
}
