import type { APIRoute } from 'astro';
import { json, bucketDi, Stato, registra, nuovoId, versione, ErroreUtente } from '../../../lib/albero/server';
import { contesto, limita, errore, dopoScrittura, èAdmin } from '../../../lib/albero/api';

export const prerender = false;

const TIPI: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' };
const MAX = 15 * 1024 * 1024;

// Carica una foto o la scansione di un atto. Il browser la rimpicciolisce prima di mandarla e prepara la miniatura.
// I file su R2 non si cancellano mai: "eliminare" una foto la nasconde soltanto (si può sempre ripristinare).
export const POST: APIRoute = async ({ request, locals }) => {
  try {
    const bucket = bucketDi(locals);
    if (!bucket) throw new ErroreUtente('Archivio foto non disponibile.', 503);
    const fd = await request.formData();
    const ctx = await contesto(request, locals, fd.get('autore'));
    if (!(await èAdmin(request, locals))) {
      await limita(ctx.db, ctx.meta.ip);
      const da = new Date(Date.now() - 3600_000).toISOString();
      const r = await ctx.db.prepare("SELECT COUNT(*) AS n FROM albero_pacchetti WHERE ip = ? AND azione = 'caricamento' AND quando > ?").bind(ctx.meta.ip, da).first<{ n: number }>();
      if ((r?.n || 0) >= 80) throw new ErroreUtente('Troppe foto caricate in poco tempo: riprova più tardi.', 429);
    }
    const file = fd.get('file');
    if (!(file instanceof File) || !file.size) throw new ErroreUtente('Nessun file ricevuto.');
    const ext = TIPI[file.type];
    if (!ext) throw new ErroreUtente('Si possono caricare solo foto (JPG, PNG, WebP) o PDF.');
    if (file.size > MAX) throw new ErroreUtente('Il file è troppo grande (massimo 15 MB).');
    const tipo = fd.get('tipo') === 'documento' ? 'documento' : 'foto';
    let persone: string[] = [];
    try { persone = JSON.parse(String(fd.get('persone') || '[]')).filter((x: any) => typeof x === 'string').slice(0, 50); } catch {}

    const st = new Stato(ctx.db);
    await st.carica('persone', persone);
    persone = persone.filter((id) => { const p = st.get('persone', id); return p && !p.eliminato; });

    const id = nuovoId();
    const chiave = `albero/media/${id}.${ext}`;
    await bucket.put(chiave, await file.arrayBuffer(), { httpMetadata: { contentType: file.type, cacheControl: 'public, max-age=31536000, immutable' } });
    let miniatura = '';
    const mini = fd.get('miniatura');
    if (mini instanceof File && mini.size && mini.size < 600_000 && mini.type === 'image/jpeg') {
      miniatura = `albero/media/${id}-mini.jpg`;
      await bucket.put(miniatura, await mini.arrayBuffer(), { httpMetadata: { contentType: 'image/jpeg', cacheControl: 'public, max-age=31536000, immutable' } });
    }
    const titolo = String(fd.get('titolo') || '').trim().slice(0, 200);
    st.scrivi('media', id, {
      chiave, miniatura, tipo, mime: file.type, peso: file.size,
      larghezza: Number(fd.get('larghezza')) || 0, altezza: Number(fd.get('altezza')) || 0,
      titolo, descrizione: String(fd.get('descrizione') || '').slice(0, 3000), data: String(fd.get('data') || '').slice(0, 40), eliminato: 0,
    });
    for (const pid of persone) st.scrivi('tag', `${id}:${pid}`, { media_id: id, persona_id: pid, eliminato: 0 });
    const primo = persone[0] ? st.get('persone', persone[0]) : null;
    if (primo && tipo === 'foto' && (fd.get('ritratto') === '1' || !primo.foto_id)) st.scrivi('persone', primo.id, { foto_id: id });
    const chi = persone.map((pid) => { const p = st.get('persone', pid)!; return `${p.nome} ${p.cognome}`.trim(); });
    const riassunto = `Caricat${tipo === 'foto' ? 'a una foto' : 'o un documento'}${titolo ? ` «${titolo}»` : ''}${chi.length ? ` di ${chi.slice(0, 4).join(', ')}${chi.length > 4 ? ` e altri ${chi.length - 4}` : ''}` : ''}`;
    const r = await registra(ctx.db, { ...ctx.meta, azione: 'caricamento', riassunto }, st);
    dopoScrittura(locals, request, r?.uid);
    return json({ ok: true, id, uid: r?.uid ?? null, riassunto, v: await versione(ctx.db) });
  } catch (e) {
    return errore(e);
  }
};
