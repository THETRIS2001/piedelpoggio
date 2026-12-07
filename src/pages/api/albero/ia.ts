import type { APIRoute } from 'astro';
import { dbDi, envDi, json, impronta, ErroreUtente } from '../../../lib/albero/server';
import { Grafo } from '../../../lib/albero/grafo';
import { confronta, ipotesiDa, descriviPerIA } from '../../../lib/albero/riconosci';
import { errore, corpo } from '../../../lib/albero/api';
import type { Persona, Unione } from '../../../lib/albero/tipi';

export const prerender = false;

const MODELLO = 'anthropic/claude-sonnet-5.5';
const MAX_AL_GIORNO = 300;

const SISTEMA = `Sei un esperto di genealogia dell'Italia centrale (zona di Leonessa e Piedelpoggio, provincia di Rieti), abituato ai registri parrocchiali dal 1600 in poi, spesso in latino.
Ti vengono date due schede di un albero genealogico che tutto il paese compila insieme. Devi dire se descrivono LA STESSA PERSONA (inserita due volte) oppure due persone diverse.
Tieni conto delle usanze di paese:
- ai figli si davano i nomi dei nonni (il primo maschio come il nonno paterno, la prima femmina come la nonna paterna): nonni e nipoti omonimi sono normali e NON sono la stessa persona;
- se un bambino moriva piccolo, il fratello nato dopo riceveva spesso lo stesso nome: stessi genitori, stesso nome, anni diversi = di solito due fratelli;
- i nomi hanno varianti latine, dialettali e abbreviate (Joannes = Giovanni, Gio. Batta = Giovanni Battista, Josephus = Giuseppe);
- le date sono spesso approssimative o di battesimo invece che di nascita; le donne sono registrate col cognome da nubile;
- vite incompatibili (morto prima che l'altro nascesse, figli impossibili per età) escludono che sia la stessa persona.
Rispondi SOLO con un oggetto JSON, senza altro testo:
{"verdetto":"stessa"|"diverse"|"incerto","probabilita":numero 0-100 (probabilità che siano la stessa persona),"spiegazione":"2-4 frasi semplici in italiano, comprensibili anche a una persona anziana","da_verificare":"una frase: cosa controllare (registri, parenti) per esserne sicuri"}`;

async function contesto(db: D1Database, ids: string[], nuova?: Persona, posto?: { come: string; di: string } | null): Promise<Grafo> {
  const persone = new Map<string, Persona>();
  const unioni = new Map<string, Unione>();
  const prendi = async (sql: string, arg: string[]) => {
    if (!arg.length) return [];
    const { results } = await db.prepare(sql).bind(JSON.stringify([...new Set(arg)])).all<Persona>();
    for (const p of results || []) persone.set(p.id, p);
    return results || [];
  };
  const base = await prendi('SELECT * FROM albero_persone WHERE eliminato = 0 AND id IN (SELECT value FROM json_each(?))', ids);
  const genitori = base.flatMap((p) => [p.padre_id, p.madre_id]).filter(Boolean) as string[];
  const g1 = await prendi('SELECT * FROM albero_persone WHERE eliminato = 0 AND id IN (SELECT value FROM json_each(?))', genitori);
  await prendi('SELECT * FROM albero_persone WHERE eliminato = 0 AND id IN (SELECT value FROM json_each(?))', g1.flatMap((p) => [p.padre_id, p.madre_id]).filter(Boolean) as string[]);
  await prendi('SELECT * FROM albero_persone WHERE eliminato = 0 AND (padre_id IN (SELECT value FROM json_each(?1)) OR madre_id IN (SELECT value FROM json_each(?1)))', [...ids, ...genitori]);
  const { results: un } = await db
    .prepare('SELECT * FROM albero_unioni WHERE eliminato = 0 AND (a_id IN (SELECT value FROM json_each(?1)) OR b_id IN (SELECT value FROM json_each(?1)))')
    .bind(JSON.stringify([...persone.keys()]))
    .all<Unione>();
  for (const u of un || []) unioni.set(u.id, u);
  await prendi('SELECT * FROM albero_persone WHERE eliminato = 0 AND id IN (SELECT value FROM json_each(?))', (un || []).flatMap((u) => [u.a_id, u.b_id]).filter(Boolean) as string[]);
  // persona non ancora salvata: la si mette nel grafo al posto che andrebbe a occupare
  if (nuova) {
    persone.set(nuova.id, nuova);
    const di = posto ? persone.get(posto.di) : undefined;
    if (di && posto) {
      if (posto.come === 'padre') persone.set(di.id, { ...di, padre_id: nuova.id });
      else if (posto.come === 'madre') persone.set(di.id, { ...di, madre_id: nuova.id });
      else if (posto.come === 'figlio') persone.set(nuova.id, { ...nuova, [di.sesso === 'F' ? 'madre_id' : 'padre_id']: di.id });
      else if (posto.come === 'fratello') persone.set(nuova.id, { ...nuova, padre_id: di.padre_id, madre_id: di.madre_id });
      else if (posto.come === 'coniuge') unioni.set('nuova-u', { id: 'nuova-u', a_id: di.id, b_id: nuova.id, data: '', data_q: '', luogo: '', note: '', eliminato: 0, creato: '', modificato: '' });
    }
  }
  return new Grafo({ persone: [...persone.values()], unioni: [...unioni.values()] });
}

function personaDaIpotesi(x: any): Persona {
  const t = (v: any, n = 120) => String(v ?? '').slice(0, n);
  return {
    id: 'nuova', nome: t(x.nome), cognome: t(x.cognome), sesso: x.sesso === 'M' || x.sesso === 'F' ? x.sesso : '',
    nascita: t(x.nascita, 10), nascita_q: t(x.nascita_q, 10), nascita_luogo: t(x.nascita_luogo), morte: t(x.morte, 10), morte_q: t(x.morte_q, 10),
    morte_luogo: t(x.morte_luogo), vivo: '', padre_id: null, madre_id: null, mestiere: t(x.mestiere), note: t(x.note, 400), fonti: '', foto_id: null,
    unito_in: null, eliminato: 0, creato: '', modificato: '',
  };
}

export const POST: APIRoute = async ({ request, locals }) => {
  try {
    const db = dbDi(locals);
    if (!db) throw new ErroreUtente('Database non disponibile.', 503);
    const b = await corpo(request);
    const nuova = b.ipotesi && typeof b.ipotesi === 'object' ? personaDaIpotesi(b.ipotesi) : undefined;
    const posto = nuova && b.posto && typeof b.posto.di === 'string' ? { come: String(b.posto.come), di: String(b.posto.di) } : null;
    const a = nuova ? 'nuova' : String(b.a || ''), c = String(b.b || '');
    if (!a || !c || a === c) throw new ErroreUtente('Servono due persone diverse.');
    const g = await contesto(db, nuova ? [c, ...(posto ? [posto.di] : [])] : [a, c], nuova, posto);
    const pa = g.get(a), pc = g.get(c);
    if (!pa || !pc) throw new ErroreUtente('Una delle due schede non esiste più: ricarica la pagina.', 404);
    const esito = confronta(g, nuova ? { ...ipotesiDa(pa), id: undefined } : ipotesiDa(pa), pc, nuova && posto ? (posto as any) : null);
    const testo = `SCHEDA A${nuova ? ' (persona che qualcuno sta aggiungendo adesso)' : ''}\n${descriviPerIA(g, pa)}\n\nSCHEDA B\n${descriviPerIA(g, pc)}\n\nIl calcolo automatico del sito dà ${esito ? esito.punteggio : 0}/100.${esito?.pro.length ? `\nA favore: ${esito.pro.join('; ')}.` : ''}${esito?.contro.length ? `\nContro: ${esito.contro.join('; ')}.` : ''}${!esito ? '\nIl calcolo automatico le considera incompatibili.' : ''}`;
    const firma = await impronta(testo);
    const coppia = nuova ? `nuova|${firma}` : a < c ? `${a}|${c}` : `${c}|${a}`;
    const giàFatta = await db.prepare('SELECT firma, risposta FROM albero_ia WHERE coppia = ?').bind(coppia).first<{ firma: string; risposta: string }>();
    if (giàFatta && giàFatta.firma === firma) return json({ ...JSON.parse(giàFatta.risposta), dallaMemoria: true });

    const chiaveApi = envDi(locals).OPENROUTER_API_KEY;
    if (!chiaveApi) throw new ErroreUtente("L'aiuto dell'intelligenza artificiale non è ancora attivo sul sito.", 503);
    const oggi = new Date().toISOString().slice(0, 10);
    const n = await db.prepare('SELECT COUNT(*) AS n FROM albero_ia WHERE quando >= ?').bind(oggi).first<{ n: number }>();
    if ((n?.n || 0) >= MAX_AL_GIORNO) throw new ErroreUtente("Per oggi sono state fatte troppe domande all'intelligenza artificiale: riprova domani.", 429);

    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${chiaveApi}`, 'Content-Type': 'application/json', 'HTTP-Referer': 'https://piedelpoggio.org', 'X-Title': 'Albero genealogico Piedelpoggio' },
      body: JSON.stringify({
        model: MODELLO,
        max_tokens: 700,
        temperature: 0.2,
        messages: [
          { role: 'system', content: SISTEMA },
          { role: 'user', content: testo },
        ],
      }),
    });
    if (!res.ok) {
      console.error('albero ia:', res.status, (await res.text()).slice(0, 300));
      throw new ErroreUtente("L'intelligenza artificiale non risponde in questo momento: riprova tra poco.", 502);
    }
    const out: any = await res.json();
    const contenuto = String(out?.choices?.[0]?.message?.content || '');
    const m = /\{[\s\S]*\}/.exec(contenuto);
    let r: any;
    try { r = JSON.parse(m ? m[0] : contenuto); } catch { throw new ErroreUtente("Risposta dell'intelligenza artificiale non comprensibile: riprova.", 502); }
    const risposta = {
      verdetto: ['stessa', 'diverse', 'incerto'].includes(r.verdetto) ? r.verdetto : 'incerto',
      probabilita: Math.max(0, Math.min(100, Math.round(Number(r.probabilita) || 0))),
      spiegazione: String(r.spiegazione || '').slice(0, 1200),
      da_verificare: String(r.da_verificare || '').slice(0, 400),
    };
    await db
      .prepare('INSERT INTO albero_ia (coppia, firma, risposta, quando) VALUES (?, ?, ?, ?) ON CONFLICT(coppia) DO UPDATE SET firma = excluded.firma, risposta = excluded.risposta, quando = excluded.quando')
      .bind(coppia, firma, JSON.stringify(risposta), new Date().toISOString())
      .run();
    return json(risposta);
  } catch (e) {
    return errore(e);
  }
};
