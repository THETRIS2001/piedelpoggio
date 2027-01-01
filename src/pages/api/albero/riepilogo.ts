import type { APIRoute } from 'astro';
import { dbDi, versione } from '../../../lib/albero/server';
import { errore } from '../../../lib/albero/api';
import { calcolaRiepilogo, type RigaRiepilogo, type UnioneRiepilogo } from '../../../lib/albero/riepilogo';

export const prerender = false;

// I numeri dell'albero per la pagina iniziale (persone, famiglie, generazioni, il ventaglio più completo).
// Il calcolo si rifà solo quando l'albero cambia: il risultato resta in cache con il numero di versione.
const risposta = (testo: string) =>
  new Response(testo, { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=60' } });

export const GET: APIRoute = async ({ request, locals }) => {
  try {
    const db = dbDi(locals);
    if (!db) return new Response('{"error":"Database non disponibile."}', { status: 503, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
    const v = await versione(db);
    const cache = (globalThis as any).caches?.default as Cache | undefined;
    const chiave = new Request(new URL(`/api/albero/riepilogo?versione=${v}&calcolo=4`, request.url).toString());
    if (cache) {
      const c = await cache.match(chiave).catch(() => undefined);
      if (c) return risposta(await c.text());
    }
    const [p, u, x] = await db.batch([
      db.prepare(`SELECT id, nome, cognome, padre_id AS p, madre_id AS m, nascita AS a, morte AS d, nascita_q AS q, morte_q AS dq, sesso AS s FROM albero_persone WHERE eliminato = 0`),
      db.prepare(`SELECT id, a_id, b_id, data, data_q FROM albero_unioni WHERE eliminato = 0`),
      db.prepare(`SELECT id, unito_in FROM albero_persone WHERE unito_in IS NOT NULL`),
    ]);
    const righe = (p.results || []) as RigaRiepilogo[];
    const unite = new Map(((x.results || []) as { id: string; unito_in: string }[]).map((r) => [r.id, r.unito_in]));
    const unioni = (u.results || []) as UnioneRiepilogo[];
    const testo = JSON.stringify({ v, ...calcolaRiepilogo(righe, unite, unioni) });
    if (cache) {
      const salva = cache.put(chiave, new Response(testo, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=604800' } })).catch(() => {});
      const ctx = (locals as any)?.runtime?.ctx;
      if (ctx?.waitUntil) ctx.waitUntil(salva);
      else await salva;
    }
    return risposta(testo);
  } catch (e) {
    return errore(e);
  }
};
