import type { APIRoute } from 'astro';
import { json, pianoAnnulla, eseguiAnnulla, versione, ErroreUtente } from '../../../lib/albero/server';
import { contesto, limita, errore, dopoScrittura, corpo, èAdmin } from '../../../lib/albero/api';

export const prerender = false;

// Annulla un pacchetto dello storico. Senza "conferma" mostra prima cosa succederebbe
// (quali altre modifiche successive verrebbero annullate insieme, perché toccano le stesse cose).
export const POST: APIRoute = async ({ request, locals }) => {
  try {
    const b = await corpo(request);
    const admin = await èAdmin(request, locals);
    const ctx = await contesto(request, locals, b.autore || (admin ? 'Amministratore' : ''));
    if (!admin) await limita(ctx.db, ctx.meta.ip);
    const piano = await pianoAnnulla(ctx.db, String(b.uid || ''));
    const elenco = piano.pacchetti.map((p) => ({ uid: p.uid, seq: p.seq, quando: p.quando, autore: p.autore, riassunto: p.riassunto }));
    if (!b.conferma) return json({ anteprima: true, pacchetti: elenco, conflitti: piano.conflitti.length, righe: piano.stato.dopo.size });
    if (b.forza && !admin) throw new ErroreUtente('Solo l\'amministratore può forzare un annullamento.', 403);
    const r = await eseguiAnnulla(ctx.db, piano, ctx.meta, !!b.forza);
    if (r) dopoScrittura(locals, request, r.uid);
    return json({ ok: true, uid: r?.uid ?? null, annullati: elenco.length, v: await versione(ctx.db) });
  } catch (e) {
    return errore(e);
  }
};
