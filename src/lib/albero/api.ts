// Pezzi comuni alle API dell'albero: chi scrive, limiti anti-abuso, errori leggibili.

import { dbDi, json, impronta, ErroreUtente, bucketDi, attendi, copiaGiornaliera } from './server';
import { richiediAdmin } from '../admin';
import { avvisaModifica } from './avviso';

export function dispositivo(req: Request): string {
  const ua = req.headers.get('user-agent') || '';
  const so = /iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'altro';
  const br = /Edg\//.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '';
  return `${so}${br ? ' · ' + br : ''}`;
}

export async function contesto(req: Request, locals: any, autore: unknown) {
  const db = dbDi(locals);
  if (!db) throw new ErroreUtente('Database non disponibile.', 503);
  const ip = await impronta(req.headers.get('cf-connecting-ip') || req.headers.get('x-forwarded-for') || 'locale');
  const nomeAutore = String(autore || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (nomeAutore.length < 2) throw new ErroreUtente('Scrivi il tuo nome prima di modificare (serve per lo storico).');
  let contatto = '';
  try { contatto = decodeURIComponent(req.headers.get('x-albero-contatto') || '').replace(/\s+/g, ' ').trim().slice(0, 120); } catch {}
  return { db, meta: { autore: nomeAutore, ip, dispositivo: dispositivo(req), contatto } };
}

/** Al massimo `max` pacchetti in `minuti` minuti dallo stesso indirizzo: frena vandali e programmi automatici. */
export async function limita(db: D1Database, ip: string, max = 150, minuti = 10) {
  const da = new Date(Date.now() - minuti * 60_000).toISOString();
  const r = await db.prepare('SELECT COUNT(*) AS n FROM albero_pacchetti WHERE ip = ? AND quando > ?').bind(ip, da).first<{ n: number }>();
  if ((r?.n || 0) >= max) throw new ErroreUtente('Troppe modifiche in poco tempo da questo dispositivo: riprova tra qualche minuto.', 429);
}

export async function èAdmin(req: Request, locals: any): Promise<boolean> {
  if (!req.headers.get('x-admin-key')) return false;
  return (await richiediAdmin(req, locals)) === null;
}

export function errore(e: any): Response {
  if (e instanceof ErroreUtente) return json({ error: e.message }, e.status);
  const msg = String(e?.message || e);
  if (/no such table/i.test(msg)) return json({ error: "L'albero non è ancora stato attivato sul database (manca db/albero.sql)." }, 503);
  console.error('albero:', e);
  return json({ error: 'Errore del server: riprova tra poco.' }, 500);
}

export function dopoScrittura(locals: any, req: Request, uid: string | null | undefined) {
  const db = dbDi(locals);
  if (!db) return;
  attendi(locals, copiaGiornaliera(db, bucketDi(locals)));
  if (uid) attendi(locals, avvisaModifica(db, locals, req, uid));
}

export async function corpo(req: Request): Promise<any> {
  try {
    return await req.json();
  } catch {
    throw new ErroreUtente('Richiesta non valida.');
  }
}
