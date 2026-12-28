import type { APIRoute } from 'astro';
import { dbDi, json, pianoRipristino, eseguiRipristino, versione, ErroreUtente } from '../../../lib/albero/server';
import { COLONNE, TABELLA_SQL } from '../../../lib/albero/tipi';
import { contesto, errore, dopoScrittura, corpo, èAdmin } from '../../../lib/albero/api';

export const prerender = false;

// Pannello di gestione (password ADMIN_PASSWORD del sito): riportare tutto l'albero a un momento passato,
// scaricare la copia completa (con tutto lo storico).
export const POST: APIRoute = async ({ request, locals }) => {
  try {
    if (!(await èAdmin(request, locals))) throw new ErroreUtente('Password di gestione non corretta.', 401);
    const b = await corpo(request);
    const db = dbDi(locals)!;
    if (b.azione === 'verifica') return json({ ok: true });
    const seq = Number(b.seq);
    if (!Number.isInteger(seq) || seq < 0) throw new ErroreUtente('Momento non valido.');
    if (b.azione === 'anteprima-ripristino') {
      const p = await pianoRipristino(db, seq);
      return json({ pacchetti: p.pacchetti.length, righe: p.stato.dopo.size, primi: p.pacchetti.slice(0, 30).map((x) => ({ quando: x.quando, autore: x.autore, riassunto: x.riassunto })) });
    }
    if (b.azione === 'ripristina') {
      const ctx = await contesto(request, locals, b.autore || 'Amministratore');
      const r = await eseguiRipristino(db, seq, ctx.meta);
      if (r) dopoScrittura(locals, request, r.uid);
      return json({ ok: true, uid: r?.uid ?? null, v: await versione(db) });
    }
    throw new ErroreUtente('Azione sconosciuta.');
  } catch (e) {
    return errore(e);
  }
};

export const GET: APIRoute = async ({ request, locals }) => {
  try {
    if (!(await èAdmin(request, locals))) throw new ErroreUtente('Password di gestione non corretta.', 401);
    const db = dbDi(locals)!;
    const parti: string[] = [];
    for (const [tab, sql] of Object.entries(TABELLA_SQL)) {
      const cols = COLONNE[tab as keyof typeof COLONNE];
      const r = await db.prepare(`SELECT COALESCE(json_group_array(json_array(${cols.join(', ')})), '[]') AS j FROM ${sql}`).first<{ j: string }>();
      parti.push(`"${tab}":${r?.j || '[]'}`);
    }
    const p = await db
      .prepare("SELECT COALESCE(json_group_array(json_array(seq, uid, quando, autore, azione, riassunto, ip, dispositivo, annullato_da, annulla)), '[]') AS j FROM albero_pacchetti")
      .first<{ j: string }>();
    const m = await db
      .prepare("SELECT COALESCE(json_group_array(json_array(id, pacchetto, tabella, riga, prima, dopo)), '[]') AS j FROM albero_modifiche")
      .first<{ j: string }>();
    const testo = `{"creato":"${new Date().toISOString()}","colonne":${JSON.stringify(COLONNE)},${parti.join(',')},"pacchetti":${p?.j || '[]'},"modifiche":${m?.j || '[]'}}`;
    const giorno = new Date().toISOString().slice(0, 10);
    return new Response(testo, {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="albero-piedelpoggio-${giorno}.json"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (e) {
    return errore(e);
  }
};
