// Stato condiviso dell'app dell'albero nel browser: dati, chiamate al server, navigazione, avvisi.

import { useSyncExternalStore, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { Grafo } from '../../lib/albero/grafo';
import { daArray, type Dataset, type Media } from '../../lib/albero/tipi';
import { contraddizioni } from '../../lib/albero/contraddizioni';

// ------------------------------------------------------------------ dati

type Stato = { grafo: Grafo | null; errore: string | null; caricando: boolean };
let stato: Stato = { grafo: null, errore: null, caricando: true };
const ascolta = new Set<() => void>();
function cambia(s: Partial<Stato>) {
  stato = { ...stato, ...s };
  ascolta.forEach((f) => f());
}
export function useAlbero(): Stato {
  return useSyncExternalStore(
    (f) => { ascolta.add(f); return () => ascolta.delete(f); },
    () => stato,
    () => stato,
  );
}
export function grafo(): Grafo | null {
  return stato.grafo;
}

const CACHE = 'albero-pdp-dati-v1';

/** Il testo dei dati da cui è fatto il grafo attuale (serve al worker che prepara il disegno di tutto il paese). */
let testoAttuale: string | null = null;
export function testoDati(): string | null {
  return testoAttuale;
}

function costruisci(testo: string): Grafo {
  const j = JSON.parse(testo);
  testoAttuale = testo;
  const d: Dataset = {
    v: j.v,
    persone: daArray('persone', j.p),
    unioni: daArray('unioni', j.u),
    media: daArray('media', j.m),
    tag: daArray('tag', j.t),
    decisioni: daArray('decisioni', j.d),
    unite: j.x || {},
  };
  return new Grafo(d);
}

let inCorso: Promise<void> | null = null;
export function aggiorna(): Promise<void> {
  if (inCorso) return inCorso;
  inCorso = (async () => {
    try {
      if (!stato.grafo) {
        try {
          const c = localStorage.getItem(CACHE);
          if (c) cambia({ grafo: costruisci(c), caricando: false });
        } catch {}
      }
      const v = stato.grafo?.v ?? -1;
      const r = await fetch(`/api/albero/dati${v >= 0 ? `?v=${v}` : ''}`, { cache: 'no-store' });
      const testo = await r.text();
      if (!r.ok) {
        let msg = 'Non riesco a caricare l\'albero.';
        try { msg = JSON.parse(testo).error || msg; } catch {}
        throw new Error(msg);
      }
      if (testo.startsWith('{"stesso"')) { cambia({ caricando: false, errore: null }); return; }
      const g = costruisci(testo);
      cambia({ grafo: g, caricando: false, errore: null });
      try { localStorage.setItem(CACHE, testo); } catch {}
    } catch (e: any) {
      cambia({ caricando: false, errore: stato.grafo ? null : e?.message || 'Errore di rete' });
    } finally {
      inCorso = null;
    }
  })();
  return inCorso;
}

/** Ricarica quando si torna sulla pagina e ogni minuto, così si vedono le aggiunte degli altri. */
export function useAggiornamentoPeriodico() {
  useEffect(() => {
    aggiorna();
    const t = setInterval(() => { if (document.visibilityState === 'visible') aggiorna(); }, 60_000);
    const f = () => { if (document.visibilityState === 'visible') aggiorna(); };
    document.addEventListener('visibilitychange', f);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', f); };
  }, []);
}

// ------------------------------------------------------------------ chi scrive

const AUTORE = 'albero-pdp-autore';
export function autore(): string {
  try { return localStorage.getItem(AUTORE) || ''; } catch { return ''; }
}
export function impostaAutore(n: string) {
  try { localStorage.setItem(AUTORE, n.trim()); } catch {}
}
// recapito facoltativo per chiarire i dubbi; null = su questo dispositivo non è mai stato chiesto
const CONTATTO = 'albero-pdp-contatto';
export function contatto(): string | null {
  try { return localStorage.getItem(CONTATTO); } catch { return ''; }
}
export function impostaContatto(c: string) {
  try { localStorage.setItem(CONTATTO, c.trim().slice(0, 120)); } catch {}
}
let richiestaNome: ((motivo?: string) => Promise<string | null>) | null = null;
export function registraRichiestaNome(f: typeof richiestaNome) { richiestaNome = f; }
async function nomeAutore(): Promise<string> {
  const a = autore();
  if (a && contatto() !== null) return a;
  const n = richiestaNome ? await richiestaNome() : null;
  if (!n) throw new Error('Serve il tuo nome per salvare.');
  impostaAutore(n);
  return n;
}

// ------------------------------------------------------------------ amministratore

const ADMIN = 'albero-pdp-admin';
export function chiaveAdmin(): string {
  try { return sessionStorage.getItem(ADMIN) || ''; } catch { return ''; }
}
export function impostaAdmin(k: string) {
  try { k ? sessionStorage.setItem(ADMIN, k) : sessionStorage.removeItem(ADMIN); } catch {}
}
function intestazioni(extra: Record<string, string> = {}): Record<string, string> {
  const h: Record<string, string> = { ...extra };
  const k = chiaveAdmin();
  if (k) h['X-Admin-Key'] = k;
  const c = contatto();
  if (c) h['X-Albero-Contatto'] = encodeURIComponent(c);
  return h;
}

// ------------------------------------------------------------------ chiamate

export type Risposta = { ok?: boolean; uid?: string | null; id?: string; riassunto?: string; avvisi?: string[]; suggerisci?: { a: string; b: string; perche: string }[]; v?: number; error?: string };

async function leggiRisposta(r: Response): Promise<any> {
  let j: any = {};
  try { j = await r.json(); } catch {}
  if (!r.ok) throw new Error(j.error || `Errore ${r.status}`);
  return j;
}

let confermaDate: ((cosa: string[]) => Promise<boolean>) | null = null;
export function registraConfermaDate(f: typeof confermaDate) { confermaDate = f; }

/** Esegue un'azione sull'albero; dopo il salvataggio ricarica i dati e mostra "Annulla". */
export async function azione(corpo: Record<string, any>, opz: { silenzioso?: boolean } = {}): Promise<Risposta> {
  // se le date non tornano lo si dice prima di salvare, e si può salvare lo stesso
  const strano = stato.grafo && confermaDate ? contraddizioni(stato.grafo, corpo) : [];
  if (strano.length && !(await confermaDate!(strano))) throw Object.assign(new Error('Non salvato.'), { voluto: true });
  const a = await nomeAutore();
  const r = await fetch('/api/albero/azione', {
    method: 'POST',
    headers: intestazioni({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ ...corpo, autore: a }),
  });
  const j: Risposta = await leggiRisposta(r);
  await aggiorna();
  if (!opz.silenzioso && j.uid) avvisa({ testo: j.riassunto || 'Salvato', annulla: j.uid });
  return j;
}

export async function carica(fd: FormData): Promise<Risposta> {
  fd.set('autore', await nomeAutore());
  const r = await fetch('/api/albero/carica', { method: 'POST', headers: intestazioni(), body: fd });
  const j = await leggiRisposta(r);
  await aggiorna();
  return j;
}

export async function anteprimaAnnulla(uid: string) {
  const a = await nomeAutore();
  const r = await fetch('/api/albero/annulla', { method: 'POST', headers: intestazioni({ 'Content-Type': 'application/json' }), body: JSON.stringify({ uid, autore: a }) });
  return leggiRisposta(r) as Promise<{ pacchetti: { uid: string; quando: string; autore: string; riassunto: string }[]; conflitti: number; righe: number }>;
}

export async function annulla(uid: string, forza = false) {
  const a = await nomeAutore();
  const r = await fetch('/api/albero/annulla', { method: 'POST', headers: intestazioni({ 'Content-Type': 'application/json' }), body: JSON.stringify({ uid, autore: a, conferma: true, forza }) });
  const j = await leggiRisposta(r);
  await aggiorna();
  return j as { uid: string | null; annullati: number };
}

export async function storia(param: Record<string, string | number>) {
  const q = new URLSearchParams(Object.entries(param).map(([k, v]) => [k, String(v)]));
  const r = await fetch(`/api/albero/storia?${q}`, { headers: intestazioni(), cache: 'no-store' });
  return leggiRisposta(r);
}

export async function gestione(corpo: Record<string, any>) {
  const r = await fetch('/api/albero/gestione', { method: 'POST', headers: intestazioni({ 'Content-Type': 'application/json' }), body: JSON.stringify({ ...corpo, autore: autore() || 'Amministratore' }) });
  const j = await leggiRisposta(r);
  if (corpo.azione === 'ripristina') await aggiorna();
  return j;
}

export async function scaricaBackup() {
  const r = await fetch('/api/albero/gestione', { headers: intestazioni(), cache: 'no-store' });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Errore');
  const b = await r.blob();
  const u = URL.createObjectURL(b);
  const a = document.createElement('a');
  a.href = u;
  a.download = `albero-piedelpoggio-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(u), 5000);
}

export function urlFile(m: Media, mini = false): string {
  const k = mini && m.miniatura ? m.miniatura : m.chiave;
  return `/api/albero/file/${k.split('/').pop()}`;
}

// ------------------------------------------------------------------ avvisi in basso ("Salvato — Annulla")

export type Avviso = { id: number; testo: string; annulla?: string; errore?: boolean };
let avvisi: Avviso[] = [];
const ascoltaAvvisi = new Set<() => void>();
let nAvv = 0;
export function avvisa(a: Omit<Avviso, 'id'>) {
  const id = ++nAvv;
  avvisi = [...avvisi.slice(-2), { ...a, id }];
  ascoltaAvvisi.forEach((f) => f());
  setTimeout(() => togliAvviso(id), a.annulla ? 14000 : 6000);
}
export function togliAvviso(id: number) {
  avvisi = avvisi.filter((x) => x.id !== id);
  ascoltaAvvisi.forEach((f) => f());
}
export function useAvvisi(): Avviso[] {
  return useSyncExternalStore((f) => { ascoltaAvvisi.add(f); return () => ascoltaAvvisi.delete(f); }, () => avvisi, () => avvisi);
}
export function erroreAvviso(e: any) {
  if (e?.voluto) return; // ha scelto di tornare a correggere
  avvisa({ testo: e?.message || String(e), errore: true });
}

// ------------------------------------------------------------------ navigazione (#/p/ID, #/albero/ID?su=3...)

export type Rotta = {
  parti: string[]; q: URLSearchParams;
  /** la voce della cronologia, la pagina da cui ci si è arrivati (null: da fuori) e, tornando, il punto in cui la si era lasciata */
  n: string; da: string | null; y: number | null;
};
const pulito = (h: string) => h.replace(/^#?\/*/, '').replace(/\?$/, '');
export function leggiPercorso(h: string): Pick<Rotta, 'parti' | 'q'> {
  const [percorso, query] = pulito(h).split('?');
  return { parti: percorso.split('/').filter(Boolean).map(decodeURIComponent), q: new URLSearchParams(query || '') };
}

// Ogni pagina aperta è una voce della cronologia del browser. Di ognuna si segna da quale pagina ci si è arrivati (per «←»)
// e com'era quando la si è lasciata: ricerca scritta, punto della pagina, zoom e persona scelta. Così «indietro», dal link
// o dal telefono, riporta sempre alla pagina che si stava guardando, e la si ritrova uguale.
type Voce = { n: string; da: string | null };
type Ricordo = { y: number; [nome: string]: unknown };
const PAGINE = 'albero-pdp-pagine', QUANTE_PAGINE = 40;
const inPagina = typeof window !== 'undefined' && typeof history !== 'undefined';
const segnata = (): Voce | undefined => (history.state as { albero?: Voce } | null)?.albero;
const nuovaVoce = (da: string | null): Voce => ({ n: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), da });
const ricordi = new Map<string, Ricordo>((() => { try { return JSON.parse(sessionStorage.getItem(PAGINE) || '[]'); } catch { return []; } })());
const salvatori = new Map<string, () => unknown>();
let voce: Voce = (inPagina && segnata()) || nuovaVoce(null);
let qui = inPagina ? pulito(location.hash) : '';
let ripresa: Ricordo | null = ricordi.get(voce.n) ?? null;
let tornando = !!ripresa;
let salgo = false;
const segna = () => history.replaceState({ ...(history.state || {}), albero: voce }, '');
function ricorda() {
  const r: Ricordo = { y: window.scrollY };
  for (const [nome, valore] of salvatori) r[nome] = valore();
  ricordi.delete(voce.n);
  ricordi.set(voce.n, r);
  for (const n of ricordi.keys()) { if (ricordi.size <= QUANTE_PAGINE) break; ricordi.delete(n); }
}
/** L'indirizzo è cambiato: si mette da parte la pagina che si lascia e si riprende quella in cui si torna. */
function cambiaPagina() {
  const s = segnata();
  if (s?.n === voce.n) ripresa = null;   // stessa voce, cambiata sul posto (vai con sostituisci)
  else {
    ricorda();
    voce = s ?? nuovaVoce(salgo ? null : qui);
    if (!s) segna();
    ripresa = s ? ricordi.get(s.n) ?? null : null;
    tornando = !!ripresa;
  }
  salgo = false;
  qui = pulito(location.hash);
}
if (inPagina) {
  // il punto della pagina lo rimette l'app: il browser lo farebbe prima che la pagina di prima sia ridisegnata
  history.scrollRestoration = 'manual';
  segna();
  window.addEventListener('pagehide', () => {
    ricorda();
    try { sessionStorage.setItem(PAGINE, JSON.stringify([...ricordi])); } catch { /* memoria piena o vietata: si perde solo il ricordo */ }
  });
}
/** Si sta tornando a una pagina già vista: niente scorrimenti da soli, la si rimette com'era. */
export const staTornando = () => tornando;
export const haFinitoDiTornare = () => { tornando = false; };
/** Quello che la pagina aveva messo da parte con questo nome, se ci si sta tornando (`vale`: solo se va ancora bene, e una volta sola). */
export function ripreso<T>(nome: string, vale?: (x: T) => boolean): T | undefined {
  const x = ripresa?.[nome] as T | undefined;
  if (x === undefined || (vale && !vale(x))) return undefined;
  if (vale) delete ripresa![nome];
  return x;
}
/** Mette da parte un valore quando si lascia la pagina. */
export function useMettiDaParte(nome: string | null, valore: () => unknown) {
  const ultimo = useRef(valore);
  ultimo.current = valore;
  useEffect(() => {
    if (!nome) return;
    const f = () => ultimo.current();
    salvatori.set(nome, f);
    return () => { if (salvatori.get(nome) === f) salvatori.delete(nome); };
  }, [nome]);
}
/** Come useState, ma tornando a questa pagina si ritrova il valore lasciato (senza nome: useState e basta). */
export function useStatoPagina<T>(nome: string | null, iniziale: T): [T, Dispatch<SetStateAction<T>>] {
  const stato = useState<T>(() => (nome ? ripreso<T>(nome) : undefined) ?? iniziale);
  useMettiDaParte(nome, () => stato[0]);
  return stato;
}
/** Come useEffect, ma solo quando qualcosa cambia davvero: non appena si apre la pagina. */
export function useQuandoCambia(f: () => void, cose: unknown[]) {
  const primo = useRef(true);
  useEffect(() => { if (primo.current) primo.current = false; else f(); }, cose);
}

const leggiRotta = (): Rotta => ({ ...leggiPercorso(inPagina ? location.hash : ''), n: voce.n, da: voce.da, y: ripresa?.y ?? null });
export function useRotta(): Rotta {
  const [r, setR] = useState<Rotta>(leggiRotta);
  useEffect(() => {
    const f = () => { cambiaPagina(); setR(leggiRotta()); };
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);
  return r;
}
export function vai(percorso: string, sostituisci = false) {
  const h = '#/' + pulito(percorso);
  if (sostituisci) {
    history.replaceState(history.state, '', h);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else location.hash = h;
}
/** «←»: la pagina da cui si è arrivati; se si è entrati qui da fuori, il livello sopra. */
export function indietro(sopra: string) {
  if (voce.da != null) { history.back(); return; }
  salgo = pulito(location.hash) !== pulito(sopra);
  vai(sopra);
}
/** La pagina ha finito il suo compito (salvato, unito, scelto): si passa a `percorso` senza lasciarla nella cronologia. */
export function chiudi(percorso: string) {
  if (voce.da === pulito(percorso)) history.back();
  else vai(percorso, true);
}
/** Si rinuncia: di nuovo alla pagina di prima, o a `altrimenti` se si è entrati da fuori. */
export function annullaPagina(altrimenti: string) {
  if (voce.da != null) history.back();
  else vai(altrimenti, true);
}
/** Un'altra vista della stessa cosa: resta nella cronologia, ma ripassare a quella di prima è tornare indietro. */
export function cambiaVista(percorso: string) {
  if (voce.da === pulito(percorso)) history.back();
  else vai(percorso);
}
export const link = (percorso: string) => '#/' + percorso.replace(/^\/+/, '');
/** L'indirizzo dell'albero di una persona: a rami, a cerchio e a ventaglio hanno le stesse scelte, così si passa dall'uno all'altro senza perderle. */
export const indirizzoAlbero = (id: string, { ventaglio, su, giu, tutto, completo }: { ventaglio?: boolean; su?: number | null; giu?: number | null; tutto?: boolean; completo?: boolean }) =>
  `${ventaglio ? 'ventaglio' : 'intero'}/${id}?${[su != null ? `su=${su}` : '', giu != null ? `giu=${giu}` : '', tutto ? 'tutto=1' : '', completo ? 'completo=1' : ''].filter(Boolean).join('&')}`;
