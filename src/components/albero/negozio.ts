// Stato condiviso dell'app dell'albero nel browser: dati, chiamate al server, navigazione, avvisi.

import { useSyncExternalStore, useEffect, useState } from 'react';
import { Grafo } from '../../lib/albero/grafo';
import { daArray, type Dataset, type Media } from '../../lib/albero/tipi';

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
let richiestaNome: ((motivo?: string) => Promise<string | null>) | null = null;
export function registraRichiestaNome(f: typeof richiestaNome) { richiestaNome = f; }
async function nomeAutore(): Promise<string> {
  const a = autore();
  if (a) return a;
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

/** Esegue un'azione sull'albero; dopo il salvataggio ricarica i dati e mostra "Annulla". */
export async function azione(corpo: Record<string, any>, opz: { silenzioso?: boolean } = {}): Promise<Risposta> {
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

/** a = id di una scheda esistente, oppure i dati di una persona non ancora salvata (con il posto dove andrebbe). */
export async function chiediIA(a: string | { ipotesi: any; posto: any }, b: string) {
  const corpo = typeof a === 'string' ? { a, b } : { ...a, b };
  const r = await fetch('/api/albero/ia', { method: 'POST', headers: intestazioni({ 'Content-Type': 'application/json' }), body: JSON.stringify(corpo) });
  return leggiRisposta(r) as Promise<{ verdetto: 'stessa' | 'diverse' | 'incerto'; probabilita: number; spiegazione: string; da_verificare: string }>;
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
  avvisa({ testo: e?.message || String(e), errore: true });
}

// ------------------------------------------------------------------ navigazione (#/p/ID, #/albero/ID?su=3...)

export type Rotta = { parti: string[]; q: URLSearchParams };
function leggiRotta(): Rotta {
  const h = (typeof location !== 'undefined' ? location.hash : '').replace(/^#\/?/, '');
  const [percorso, query] = h.split('?');
  return { parti: percorso.split('/').filter(Boolean).map(decodeURIComponent), q: new URLSearchParams(query || '') };
}
export function useRotta(): Rotta {
  const [r, setR] = useState<Rotta>(leggiRotta);
  useEffect(() => {
    const f = () => setR(leggiRotta());
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);
  return r;
}
export function vai(percorso: string, sostituisci = false) {
  const h = '#/' + percorso.replace(/^\/+/, '');
  if (sostituisci) history.replaceState(null, '', h);
  else location.hash = h;
  if (sostituisci) window.dispatchEvent(new HashChangeEvent('hashchange'));
}
export const link = (percorso: string) => '#/' + percorso.replace(/^\/+/, '');
