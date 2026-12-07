import type { APIRoute } from 'astro';
import { dbDi, json } from '../../../lib/albero/server';
import { errore, èAdmin } from '../../../lib/albero/api';

export const prerender = false;

// Lo storico: l'elenco dei pacchetti (dal più recente) o il dettaglio di uno, con ogni riga prima e dopo.
export const GET: APIRoute = async ({ request, locals }) => {
  try {
    const db = dbDi(locals);
    if (!db) return json({ error: 'Database non disponibile.' }, 503);
    const u = new URL(request.url);
    const admin = await èAdmin(request, locals);
    // lo storico non si mostra sul sito: solo all'amministratore (terminale / database)
    if (!admin) return json({ error: 'Lo storico è riservato all\'amministratore.' }, 403);
    const uid = u.searchParams.get('uid');
    if (uid) {
      const p = await db.prepare('SELECT * FROM albero_pacchetti WHERE uid = ?').bind(uid).first<any>();
      if (!p) return json({ error: 'Non trovato.' }, 404);
      if (!admin) delete p.ip;
      const { results } = await db.prepare('SELECT tabella, riga, prima, dopo FROM albero_modifiche WHERE pacchetto = ? ORDER BY id').bind(uid).all<any>();
      return json({
        pacchetto: p,
        modifiche: (results || []).map((m) => ({ tabella: m.tabella, riga: m.riga, prima: m.prima ? JSON.parse(m.prima) : null, dopo: JSON.parse(m.dopo) })),
      });
    }
    const n = Math.min(200, Math.max(10, Number(u.searchParams.get('n') || '60')));
    const prima = Number(u.searchParams.get('prima') || '0');
    const persona = (u.searchParams.get('persona') || '').replace(/[^a-z0-9]/gi, '');
    const autore = (u.searchParams.get('autore') || '').slice(0, 80);
    const dove: string[] = [];
    const arg: any[] = [];
    if (prima > 0) { dove.push('p.seq < ?'); arg.push(prima); }
    if (autore) { dove.push('p.autore = ?'); arg.push(autore); }
    if (persona) { dove.push('p.uid IN (SELECT pacchetto FROM albero_modifiche WHERE riga = ? OR dopo LIKE ?)'); arg.push(persona, `%"${persona}"%`); }
    const { results } = await db
      .prepare(
        `SELECT p.seq, p.uid, p.quando, p.autore, p.azione, p.riassunto, p.annullato_da, p.dispositivo${admin ? ', p.ip' : ''},
          (SELECT COUNT(*) FROM albero_modifiche m WHERE m.pacchetto = p.uid) AS righe
         FROM albero_pacchetti p ${dove.length ? 'WHERE ' + dove.join(' AND ') : ''} ORDER BY p.seq DESC LIMIT ?`,
      )
      .bind(...arg, n + 1)
      .all<any>();
    const lista = results || [];
    return json({ pacchetti: lista.slice(0, n), altri: lista.length > n });
  } catch (e) {
    return errore(e);
  }
};
