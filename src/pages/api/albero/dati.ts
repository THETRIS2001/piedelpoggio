import type { APIRoute } from 'astro';
import { dbDi, datiCompleti, versione, json } from '../../../lib/albero/server';
import { errore } from '../../../lib/albero/api';

export const prerender = false;

// Tutto l'albero in un colpo solo (il browser fa ricerche, viste e confronti da sé).
// Con ?v=N: se l'albero è ancora alla versione N risponde solo {stesso:true}, senza rimandare tutto.
export const GET: APIRoute = async ({ request, locals }) => {
  try {
    const db = dbDi(locals);
    if (!db) return json({ error: 'Database non disponibile.' }, 503);
    const u = new URL(request.url);
    const chiesta = Number(u.searchParams.get('v') || '-1');
    if (chiesta >= 0) {
      const v = await versione(db);
      if (v === chiesta) return json({ stesso: true, v });
    }
    const testo = await datiCompleti(db);
    return new Response(testo, { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
  } catch (e) {
    return errore(e);
  }
};
