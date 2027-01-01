import type { APIRoute } from 'astro';
import { json, versione } from '../../../lib/albero/server';
import { esegui } from '../../../lib/albero/azioni';
import { contesto, limita, errore, dopoScrittura, corpo, èAdmin } from '../../../lib/albero/api';
import { daClaude } from '../../../lib/albero/avviso';

export const prerender = false;

// Ogni modifica all'albero passa da qui e diventa un pacchetto nello storico.
export const POST: APIRoute = async ({ request, locals }) => {
  try {
    const b = await corpo(request);
    const ctx = await contesto(request, locals, b.autore);
    if (!(await daClaude(request)) && !(await èAdmin(request, locals))) await limita(ctx.db, ctx.meta.ip);
    const r = await esegui(ctx, b);
    if (r.uid) dopoScrittura(locals, request, r.uid);
    return json({ ok: true, ...r, v: await versione(ctx.db) });
  } catch (e) {
    return errore(e);
  }
};
