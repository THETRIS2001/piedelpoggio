// Le azioni che i paesani possono fare sull'albero. Ognuna diventa UN pacchetto nello storico,
// annullabile da chiunque con un clic (e il proprio annullamento è a sua volta annullabile).

import type { Come } from './tipi';
import { CAMPI_PERSONA_MODIFICABILI, ETICHETTE_CAMPI } from './tipi';
import { Stato, registra, ErroreUtente, nuovoId, type Riga, type Meta } from './server';
import { valida, anno } from './date';
import { maiuscole } from './nomi';

export type Ctx = { db: D1Database; meta: Omit<Meta, 'azione' | 'riassunto' | 'flag'> };
export type Risposta = { uid: string | null; id?: string; riassunto: string; avvisi?: string[]; suggerisci?: { a: string; b: string; perche: string }[] };

const QUAL = ['', 'circa', 'prima', 'dopo'];

function pulisciPersona(d: any): Riga {
  const out: Riga = {};
  if (!d || typeof d !== 'object') return out;
  for (const f of CAMPI_PERSONA_MODIFICABILI) {
    if (!(f in d)) continue;
    let v = String(d[f] ?? '').replace(/\s+/g, f === 'note' || f === 'fonti' ? ' ' : ' ').trim();
    if (f === 'note' || f === 'fonti') v = String(d[f] ?? '').trim().slice(0, 4000);
    else v = v.slice(0, 120);
    if (f === 'nome' || f === 'cognome') v = maiuscole(v);
    if (f === 'nascita_luogo' || f === 'morte_luogo') v = maiuscole(v);
    if (f === 'sesso' && !['M', 'F', ''].includes(v)) v = '';
    if ((f === 'nascita' || f === 'morte') && !valida(v)) throw new ErroreUtente(`La data "${v}" non è valida.`);
    if (f.endsWith('_q') && !QUAL.includes(v)) v = '';
    if (f === 'vivo' && !['', 'si', 'no'].includes(v)) v = '';
    out[f] = v;
  }
  if (out.morte) out.vivo = 'no';
  return out;
}

/** "Aggiunto Mario" / "Aggiunta Maria" / "Aggiunta la scheda di ..." se non si sa il sesso. */
function participio(p: Riga | null | undefined, radice: string): string {
  return p?.sesso === 'M' ? `${radice}o` : p?.sesso === 'F' ? `${radice}a` : `${radice}a la scheda di`;
}

function nome(p: Riga | null | undefined): string {
  if (!p) return '?';
  const n = `${p.nome || ''} ${p.cognome || ''}`.replace(/\s+/g, ' ').trim() || 'senza nome';
  const a = anno(p.nascita);
  const q = p.nascita_q === 'circa' ? 'circa nel' : p.nascita_q === 'prima' ? 'prima del' : p.nascita_q === 'dopo' ? 'dopo il' : 'nel';
  return a ? `${n} (${p.sesso === 'F' ? 'nata' : 'nato'} ${q} ${a})` : n;
}

async function persona(st: Stato, id: string | null | undefined, cosa = 'persona'): Promise<Riga> {
  if (!id || typeof id !== 'string') throw new ErroreUtente(`Manca la ${cosa}.`);
  await st.carica('persone', [id]);
  const p = st.get('persone', id);
  if (!p || p.eliminato) throw new ErroreUtente(`La ${cosa} non esiste più (forse è stata unita o eliminata: ricarica la pagina).`, 404);
  return p;
}

/** true se `disc` discende da `antenato` (o è lui). */
async function discende(db: D1Database, disc: string, antenato: string): Promise<boolean> {
  const r = await db
    .prepare(
      `WITH RECURSIVE giu(id, n) AS (SELECT ?1, 0 UNION SELECT p.id, giu.n + 1 FROM albero_persone p JOIN giu ON (p.padre_id = giu.id OR p.madre_id = giu.id) WHERE p.eliminato = 0 AND giu.n < 60)
       SELECT 1 AS si FROM giu WHERE id = ?2 LIMIT 1`,
    )
    .bind(antenato, disc)
    .first<{ si: number }>();
  return !!r;
}

const RUOLO: Record<Come, (F: boolean) => string> = {
  padre: () => 'padre',
  madre: () => 'madre',
  figlio: (F) => (F ? 'figlia' : 'figlio'),
  coniuge: (F) => (F ? 'moglie' : 'marito'),
  fratello: (F) => (F ? 'sorella' : 'fratello'),
};

/** Collega la persona `id` a `diId` come suo padre/madre/figlio/coniuge/fratello. */
async function collega(ctx: Ctx, st: Stato, id: string, come: Come, diId: string, altroGenitore?: string | null): Promise<string> {
  if (id === diId) throw new ErroreUtente('Una persona non può essere parente di sé stessa.');
  const p = st.get('persone', id)!;
  const di = await persona(st, diId, 'persona a cui collegarla');
  const nuova = !st.prima.get(`persone:${id}`);
  if (come === 'padre' || come === 'madre') {
    const slot = come === 'padre' ? 'padre_id' : 'madre_id';
    if (di[slot] && di[slot] !== id) {
      const attuale = await persona(st, di[slot]);
      throw new ErroreUtente(`${nome(di)} ha già ${come === 'padre' ? 'un padre' : 'una madre'}: ${nome(attuale)}. Se è sbagliato, prima toglilo dalla sua scheda (oppure, se sono la stessa persona, uniscili).`);
    }
    if (!nuova && (await discende(ctx.db, id, diId))) throw new ErroreUtente(`${nome(p)} discende da ${nome(di)}: non può esserne ${come === 'padre' ? 'il padre' : 'la madre'}.`);
    if (p.sesso && p.sesso !== (come === 'padre' ? 'M' : 'F')) throw new ErroreUtente(`${nome(p)} risulta ${p.sesso === 'M' ? 'uomo' : 'donna'}: non può essere ${come === 'padre' ? 'il padre' : 'la madre'}.`);
    if (!p.sesso) st.scrivi('persone', id, { sesso: come === 'padre' ? 'M' : 'F' });
    st.scrivi('persone', diId, { [slot]: id });
    // se l'altro genitore c'è già, e non risultano sposati, si registra la coppia
    const altro = come === 'padre' ? di.madre_id : di.padre_id;
    if (altro) await coppiaSeManca(ctx, st, id, altro);
    return `come ${come} di ${nome(di)}`;
  }
  if (come === 'figlio') {
    if (!di.sesso) throw new ErroreUtente(`Prima indica se ${nome(di)} è uomo o donna (serve per sapere se è il padre o la madre).`);
    const slot = di.sesso === 'F' ? 'madre_id' : 'padre_id';
    if (p[slot] && p[slot] !== diId) {
      const attuale = await persona(st, p[slot]);
      throw new ErroreUtente(`${nome(p)} ha già ${slot === 'padre_id' ? 'un padre' : 'una madre'}: ${nome(attuale)}.`);
    }
    if (!nuova && (await discende(ctx.db, diId, id))) throw new ErroreUtente(`${nome(di)} discende da ${nome(p)}: non può esserne il genitore.`);
    const patch: Riga = { [slot]: diId };
    if (altroGenitore) {
      const ag = await persona(st, altroGenitore, 'altro genitore');
      const slot2 = slot === 'padre_id' ? 'madre_id' : 'padre_id';
      if (p[slot2] && p[slot2] !== ag.id) throw new ErroreUtente(`${nome(p)} ha già ${slot2 === 'padre_id' ? 'un padre' : 'una madre'}.`);
      patch[slot2] = ag.id;
    }
    st.scrivi('persone', id, patch);
    return `come ${RUOLO.figlio(p.sesso === 'F')} di ${nome(di)}`;
  }
  if (come === 'coniuge') {
    await coppiaSeManca(ctx, st, id, diId, true);
    return `come ${RUOLO.coniuge(p.sesso === 'F')} di ${nome(di)}`;
  }
  if (come === 'fratello') {
    if (!di.padre_id && !di.madre_id) throw new ErroreUtente(`Per aggiungere un fratello o una sorella di ${nome(di)} serve almeno uno dei genitori: aggiungi prima il padre o la madre (basta il nome).`);
    const patch: Riga = {};
    for (const slot of ['padre_id', 'madre_id']) {
      if (!di[slot]) continue;
      if (p[slot] && p[slot] !== di[slot]) throw new ErroreUtente(`${nome(p)} ha già ${slot === 'padre_id' ? 'un padre' : 'una madre'} diverso da quello di ${nome(di)}.`);
      patch[slot] = di[slot];
    }
    st.scrivi('persone', id, patch);
    return `come ${RUOLO.fratello(p.sesso === 'F')} di ${nome(di)}`;
  }
  throw new ErroreUtente('Tipo di parentela sconosciuto.');
}

async function coppiaSeManca(ctx: Ctx, st: Stato, a: string, b: string, errore = false, dati: Riga = {}) {
  const { results } = await ctx.db
    .prepare('SELECT * FROM albero_unioni WHERE eliminato = 0 AND ((a_id = ?1 AND b_id = ?2) OR (a_id = ?2 AND b_id = ?1))')
    .bind(a, b)
    .all<Riga>();
  if (results?.length) {
    if (errore) throw new ErroreUtente('Questi due risultano già sposati.');
    return;
  }
  // anche una coppia creata in questa stessa azione conta
  for (const [key, r] of st.dopo) if (key.startsWith('unioni:') && !r.eliminato && ((r.a_id === a && r.b_id === b) || (r.a_id === b && r.b_id === a))) return;
  st.scrivi('unioni', nuovoId(), { a_id: a, b_id: b, eliminato: 0, ...dati });
}

function pulisciUnione(d: any): Riga {
  const out: Riga = {};
  if (!d) return out;
  if ('data' in d) { const v = String(d.data || '').trim(); if (!valida(v)) throw new ErroreUtente('Data del matrimonio non valida.'); out.data = v; }
  if ('data_q' in d) out.data_q = QUAL.includes(d.data_q) ? d.data_q : '';
  if ('luogo' in d) out.luogo = maiuscole(String(d.luogo || '').slice(0, 120));
  if ('note' in d) out.note = String(d.note || '').slice(0, 2000);
  return out;
}

async function salva(ctx: Ctx, st: Stato, azione: string, riassunto: string, extra: Partial<Risposta> = {}): Promise<Risposta> {
  const r = await registra(ctx.db, { ...ctx.meta, azione, riassunto }, st);
  return { uid: r?.uid ?? null, riassunto: r ? riassunto : 'Nessuna modifica', ...extra };
}

export async function esegui(ctx: Ctx, b: any): Promise<Risposta> {
  const st = new Stato(ctx.db);
  switch (b?.tipo) {
    case 'persona.nuova': {
      const dati = pulisciPersona(b.dati);
      if (!dati.nome && !dati.cognome) throw new ErroreUtente('Scrivi almeno il nome o il cognome.');
      const id = nuovoId();
      st.scrivi('persone', id, { ...dati, eliminato: 0 });
      let dove = '';
      if (b.collega?.come && b.collega?.di) dove = ' ' + (await collega(ctx, st, id, b.collega.come, b.collega.di, b.collega.altro));
      return salva(ctx, st, 'aggiunta', `${participio(st.get('persone', id), 'Aggiunt')} ${nome(st.get('persone', id))}${dove}`, { id });
    }
    case 'persona.collega': {
      const p = await persona(st, b.id);
      const dove = await collega(ctx, st, p.id, b.come, b.di, b.altro);
      return salva(ctx, st, 'collegamento', `${participio(p, 'Collegat')} ${nome(p)} ${dove}`, { id: p.id });
    }
    case 'persona.modifica': {
      const p = await persona(st, b.id);
      const dati = pulisciPersona(b.dati);
      if ('nome' in dati && 'cognome' in dati && !dati.nome && !dati.cognome) throw new ErroreUtente('Nome e cognome non possono essere entrambi vuoti.');
      const cambiati = Object.keys(dati).filter((k) => String(p[k] ?? '') !== String(dati[k] ?? '') && !k.endsWith('_q'));
      st.scrivi('persone', p.id, dati);
      return salva(ctx, st, 'modifica', `Modificata la scheda di ${nome(p)}${cambiati.length ? ': ' + cambiati.map((k) => ETICHETTE_CAMPI[k]?.toLowerCase() || k).join(', ') : ''}`, { id: p.id });
    }
    case 'persona.elimina': {
      const p = await persona(st, b.id);
      st.scrivi('persone', p.id, { eliminato: 1 });
      return salva(ctx, st, 'eliminazione', `Eliminata la scheda di ${nome(p)}`, { id: p.id });
    }
    case 'genitore.togli': {
      const p = await persona(st, b.id);
      const slot = b.ruolo === 'madre' ? 'madre_id' : 'padre_id';
      if (!p[slot]) return { uid: null, riassunto: 'Nessuna modifica' };
      const g = await persona(st, p[slot]).catch(() => null);
      st.scrivi('persone', p.id, { [slot]: null });
      return salva(ctx, st, 'scollegamento', `Tolto ${b.ruolo === 'madre' ? 'la madre' : 'il padre'} (${nome(g)}) dalla scheda di ${nome(p)}`, { id: p.id });
    }
    case 'unione.nuova': {
      const a = await persona(st, b.a), c = await persona(st, b.b);
      if (a.id === c.id) throw new ErroreUtente('Una persona non può sposare sé stessa.');
      await coppiaSeManca(ctx, st, a.id, c.id, true, pulisciUnione(b.dati));
      return salva(ctx, st, 'matrimonio', `Registrato il matrimonio tra ${nome(a)} e ${nome(c)}`);
    }
    case 'unione.modifica': {
      await st.carica('unioni', [b.id]);
      const u = st.get('unioni', b.id);
      if (!u || u.eliminato) throw new ErroreUtente('Matrimonio non trovato.', 404);
      await st.carica('persone', [u.a_id, u.b_id]);
      st.scrivi('unioni', u.id, pulisciUnione(b.dati));
      return salva(ctx, st, 'matrimonio', `Modificati i dati del matrimonio tra ${nome(st.get('persone', u.a_id))} e ${nome(st.get('persone', u.b_id))}`);
    }
    case 'unione.elimina': {
      await st.carica('unioni', [b.id]);
      const u = st.get('unioni', b.id);
      if (!u || u.eliminato) throw new ErroreUtente('Matrimonio non trovato.', 404);
      await st.carica('persone', [u.a_id, u.b_id]);
      st.scrivi('unioni', u.id, { eliminato: 1 });
      return salva(ctx, st, 'matrimonio', `Tolto il matrimonio tra ${nome(st.get('persone', u.a_id))} e ${nome(st.get('persone', u.b_id))}`);
    }
    case 'persone.unisci':
      return unisci(ctx, st, b);
    case 'decisione.diverse': {
      const a = await persona(st, b.a), c = await persona(st, b.b);
      const id = a.id < c.id ? `${a.id}|${c.id}` : `${c.id}|${a.id}`;
      await st.carica('decisioni', [id]);
      st.scrivi('decisioni', id, { a_id: a.id, b_id: c.id, esito: 'diverse', nota: String(b.nota || '').slice(0, 500), eliminato: 0 });
      return salva(ctx, st, 'decisione', `Segnato che ${nome(a)} e ${nome(c)} sono persone diverse`);
    }
    case 'media.modifica': {
      await st.carica('media', [b.id]);
      const m = st.get('media', b.id);
      if (!m || m.eliminato) throw new ErroreUtente('Foto non trovata.', 404);
      const d: Riga = {};
      if ('titolo' in (b.dati || {})) d.titolo = String(b.dati.titolo || '').slice(0, 200);
      if ('descrizione' in (b.dati || {})) d.descrizione = String(b.dati.descrizione || '').slice(0, 3000);
      if ('data' in (b.dati || {})) d.data = String(b.dati.data || '').slice(0, 40);
      st.scrivi('media', m.id, d);
      return salva(ctx, st, 'foto', `Modificata la descrizione di ${m.tipo === 'documento' ? 'un documento' : 'una foto'}${m.titolo ? ` («${m.titolo}»)` : ''}`);
    }
    case 'media.elimina': {
      await st.carica('media', [b.id]);
      const m = st.get('media', b.id);
      if (!m || m.eliminato) throw new ErroreUtente('Foto non trovata.', 404);
      st.scrivi('media', m.id, { eliminato: 1 });
      return salva(ctx, st, 'foto', `Tolto ${m.tipo === 'documento' ? 'un documento' : 'una foto'}${m.titolo ? ` («${m.titolo}»)` : ''}`);
    }
    case 'media.persona': {
      // aggiunge o toglie una persona da una foto
      await st.carica('media', [b.media]);
      const m = st.get('media', b.media);
      if (!m || m.eliminato) throw new ErroreUtente('Foto non trovata.', 404);
      const p = await persona(st, b.persona);
      const id = `${m.id}:${p.id}`;
      await st.carica('tag', [id]);
      st.scrivi('tag', id, { media_id: m.id, persona_id: p.id, eliminato: b.togli ? 1 : 0 });
      if (b.togli && p.foto_id === m.id) st.scrivi('persone', p.id, { foto_id: null });
      return salva(ctx, st, 'foto', b.togli ? `Tolta ${nome(p)} da ${m.tipo === 'documento' ? 'un documento' : 'una foto'}` : `Indicata ${nome(p)} in ${m.tipo === 'documento' ? 'un documento' : 'una foto'}`);
    }
    case 'persona.ritratto': {
      const p = await persona(st, b.id);
      if (b.media) {
        await st.carica('media', [b.media]);
        const m = st.get('media', b.media);
        if (!m || m.eliminato || m.tipo !== 'foto') throw new ErroreUtente('Foto non trovata.', 404);
      }
      st.scrivi('persone', p.id, { foto_id: b.media || null });
      return salva(ctx, st, 'foto', b.media ? `Cambiata la foto principale di ${nome(p)}` : `Tolta la foto principale di ${nome(p)}`);
    }
  }
  throw new ErroreUtente('Azione sconosciuta.');
}

/**
 * Unisce due schede della stessa persona: "togli" confluisce in "tieni".
 * Figli, matrimoni e foto passano a "tieni"; "togli" resta nello storico con unito_in = tieni.
 */
async function unisci(ctx: Ctx, st: Stato, b: any): Promise<Risposta> {
  const tieni = await persona(st, b.tieni, 'prima scheda');
  const togli = await persona(st, b.togli, 'seconda scheda');
  if (tieni.id === togli.id) throw new ErroreUtente('È la stessa scheda.');
  if ((await discende(ctx.db, tieni.id, togli.id)) || (await discende(ctx.db, togli.id, tieni.id)))
    throw new ErroreUtente('Una delle due persone discende dall\'altra: non possono essere la stessa persona.');
  if (tieni.sesso && togli.sesso && tieni.sesso !== togli.sesso) throw new ErroreUtente('Una è un uomo e l\'altra una donna: non si possono unire.');
  const scelte: Record<string, string> = b.scelte && typeof b.scelte === 'object' ? b.scelte : {};
  const patch: Riga = {};
  const avvisi: string[] = [];
  const suggerisci: Risposta['suggerisci'] = [];
  for (const f of [...CAMPI_PERSONA_MODIFICABILI, 'padre_id', 'madre_id', 'foto_id']) {
    const a = tieni[f], c = togli[f];
    let v = a;
    if (scelte[f] === 'togli') v = c;
    else if (scelte[f] !== 'tieni' && (a === '' || a == null) && c !== '' && c != null) v = c;
    // note e fonti: si tengono entrambe se diverse
    if ((f === 'note' || f === 'fonti') && a && c && a !== c && !scelte[f]) v = `${a}\n${c}`;
    if (f.endsWith('_q')) continue; // la precisione segue la data scelta
    patch[f] = v;
    if (f === 'nascita' || f === 'morte') patch[f + '_q'] = v === c && v !== a ? togli[f + '_q'] : tieni[f + '_q'];
  }
  // genitori diversi: si tiene quello scelto, l'altro va forse unito a sua volta
  for (const slot of ['padre_id', 'madre_id'] as const) {
    if (tieni[slot] && togli[slot] && tieni[slot] !== togli[slot]) {
      const x = await persona(st, tieni[slot]).catch(() => null);
      const y = await persona(st, togli[slot]).catch(() => null);
      if (x && y) suggerisci.push({ a: x.id, b: y.id, perche: `${slot === 'padre_id' ? 'I padri' : 'Le madri'} delle due schede erano diversi: forse ${nome(x)} e ${nome(y)} sono la stessa persona.` });
    }
  }
  if (patch.padre_id && (await discende(ctx.db, patch.padre_id, tieni.id))) throw new ErroreUtente('Il padre scelto discende da questa persona: impossibile.');
  if (patch.madre_id && (await discende(ctx.db, patch.madre_id, tieni.id))) throw new ErroreUtente('La madre scelta discende da questa persona: impossibile.');
  st.scrivi('persone', tieni.id, patch);

  // figli
  const { results: figli } = await ctx.db
    .prepare('SELECT * FROM albero_persone WHERE eliminato = 0 AND (padre_id = ?1 OR madre_id = ?1)')
    .bind(togli.id)
    .all<Riga>();
  st.conosci('persone', figli || []);
  for (const f of figli || []) {
    const p: Riga = {};
    if (f.padre_id === togli.id) p.padre_id = tieni.id;
    if (f.madre_id === togli.id) p.madre_id = tieni.id;
    st.scrivi('persone', f.id, p);
  }
  // matrimoni
  const { results: unioni } = await ctx.db
    .prepare('SELECT * FROM albero_unioni WHERE eliminato = 0 AND (a_id = ?1 OR b_id = ?1 OR a_id = ?2 OR b_id = ?2)')
    .bind(togli.id, tieni.id)
    .all<Riga>();
  st.conosci('unioni', unioni || []);
  const partnerDiTieni = new Map<string, Riga>();
  for (const u of unioni || []) if (u.a_id === tieni.id || u.b_id === tieni.id) partnerDiTieni.set(u.a_id === tieni.id ? u.b_id : u.a_id, u);
  for (const u of unioni || []) {
    if (!(u.a_id === togli.id || u.b_id === togli.id)) continue;
    const partner = u.a_id === togli.id ? u.b_id : u.a_id;
    if (partner === tieni.id) { st.scrivi('unioni', u.id, { eliminato: 1 }); continue; }
    const esistente = partnerDiTieni.get(partner);
    if (esistente) {
      const fill: Riga = {};
      for (const c of ['data', 'data_q', 'luogo', 'note']) if (!esistente[c] && u[c]) fill[c] = u[c];
      if (Object.keys(fill).length) st.scrivi('unioni', esistente.id, fill);
      st.scrivi('unioni', u.id, { eliminato: 1 });
    } else {
      st.scrivi('unioni', u.id, u.a_id === togli.id ? { a_id: tieni.id } : { b_id: tieni.id });
    }
  }
  // foto
  const { results: tag } = await ctx.db
    .prepare('SELECT * FROM albero_media_persone WHERE eliminato = 0 AND persona_id IN (?1, ?2)')
    .bind(togli.id, tieni.id)
    .all<Riga>();
  st.conosci('tag', tag || []);
  const fotoDiTieni = new Set((tag || []).filter((t) => t.persona_id === tieni.id).map((t) => t.media_id));
  for (const t of tag || []) {
    if (t.persona_id !== togli.id) continue;
    st.scrivi('tag', t.id, { eliminato: 1 });
    if (!fotoDiTieni.has(t.media_id)) {
      const nid = `${t.media_id}:${tieni.id}`;
      await st.carica('tag', [nid]);
      st.scrivi('tag', nid, { media_id: t.media_id, persona_id: tieni.id, eliminato: 0 });
    }
  }
  // la scheda tolta resta, segnata come unita
  st.scrivi('persone', togli.id, { eliminato: 1, unito_in: tieni.id });
  // chi puntava alla scheda tolta come "unita" ora punta a quella tenuta
  const { results: giàUnite } = await ctx.db.prepare('SELECT * FROM albero_persone WHERE unito_in = ?').bind(togli.id).all<Riga>();
  st.conosci('persone', giàUnite || []);
  for (const x of giàUnite || []) st.scrivi('persone', x.id, { unito_in: tieni.id });

  if (figli?.length) avvisi.push(`${figli.length} ${figli.length === 1 ? 'figlio passato' : 'figli passati'} alla scheda unita.`);
  return salva(ctx, st, 'unione schede', `Unite le schede: ${nome(togli)} è la stessa persona di ${nome(tieni)}`, { id: tieni.id, avvisi, suggerisci });
}
