// Motore dell'albero sul server (Cloudflare D1).
// Ogni scrittura è un PACCHETTO atomico: le righe nuove + lo stato completo prima/dopo di ognuna.
// Da qui: annullare un pacchetto (anche a cascata se dopo qualcuno ha toccato le stesse righe)
// e riportare tutto l'albero a un momento qualsiasi. Nulla viene mai cancellato davvero.

import type { NomeTabella } from './tipi';
import { COLONNE, TABELLA_SQL, NULLABILI, NUMERICHE } from './tipi';

type D1PreparedStatement = ReturnType<D1Database['prepare']>;

export type Riga = Record<string, any>;

export function envDi(locals: any): Record<string, any> {
  return locals?.runtime?.env || locals?.env || locals?.cloudflare?.env || {};
}
export function dbDi(locals: any): D1Database | null {
  const e = envDi(locals);
  return (e.ALBERO_DB || e.DB || null) as D1Database | null;
}
export function bucketDi(locals: any): any | null {
  return envDi(locals).MEDIA_BUCKET || null;
}
export function attendi(locals: any, p: Promise<any>) {
  const ctx = locals?.runtime?.ctx || locals?.ctx;
  if (ctx?.waitUntil) ctx.waitUntil(p.catch(() => {}));
}

export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

export class ErroreUtente extends Error {
  constructor(msg: string, public status = 400) { super(msg); }
}

export function nuovoId(): string {
  const b = new Uint8Array(8);
  crypto.getRandomValues(b);
  let s = '';
  for (const x of b) s += (x % 36).toString(36);
  return 'p' + s + Date.now().toString(36).slice(-3);
}

export async function impronta(s: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('albero-pdp|' + s)));
  return [...d.slice(0, 8)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

/** Tutte le colonne presenti, con i tipi giusti (così i confronti prima/dopo sono affidabili). */
export function normalizza(tab: NomeTabella, r: Riga): Riga {
  const o: Riga = {};
  for (const c of COLONNE[tab]) {
    const v = r[c];
    if (NULLABILI.has(c)) o[c] = v === undefined || v === null || v === '' ? null : String(v);
    else if (NUMERICHE.has(c)) o[c] = Number(v) || 0;
    else o[c] = v === undefined || v === null ? '' : String(v);
  }
  return o;
}

function uguali(tab: NomeTabella, a: Riga, b: Riga): boolean {
  for (const c of COLONNE[tab]) {
    if (c === 'modificato' || c === 'creato') continue;
    if (a[c] !== b[c]) return false;
  }
  return true;
}

const k = (tab: NomeTabella, id: string) => `${tab}:${id}`;
const sk = (key: string): [NomeTabella, string] => {
  const i = key.indexOf(':');
  return [key.slice(0, i) as NomeTabella, key.slice(i + 1)];
};

export async function leggi(db: D1Database, tab: NomeTabella, ids: string[]): Promise<Map<string, Riga>> {
  const out = new Map<string, Riga>();
  const uniq = [...new Set(ids.filter(Boolean))];
  for (let i = 0; i < uniq.length; i += 500) {
    const { results } = await db
      .prepare(`SELECT * FROM ${TABELLA_SQL[tab]} WHERE id IN (SELECT value FROM json_each(?))`)
      .bind(JSON.stringify(uniq.slice(i, i + 500)))
      .all<Riga>();
    for (const r of results || []) out.set(r.id, normalizza(tab, r));
  }
  return out;
}

/** Raccoglie le righe lette e quelle da scrivere per un'azione. */
export class Stato {
  prima = new Map<string, Riga | null>();
  dopo = new Map<string, Riga>();
  constructor(public db: D1Database) {}
  async carica(tab: NomeTabella, ids: (string | null | undefined)[]) {
    const mancano = ids.filter((id): id is string => !!id && !this.prima.has(k(tab, id)));
    if (!mancano.length) return;
    const m = await leggi(this.db, tab, mancano);
    for (const id of mancano) this.prima.set(k(tab, id), m.get(id) ?? null);
  }
  /** Mette in memoria righe già lette da una query (es. tutti i figli di qualcuno). */
  conosci(tab: NomeTabella, righe: Riga[]) {
    for (const r of righe) if (!this.prima.has(k(tab, r.id))) this.prima.set(k(tab, r.id), normalizza(tab, r));
  }
  get(tab: NomeTabella, id: string | null | undefined): Riga | null {
    if (!id) return null;
    return this.dopo.get(k(tab, id)) ?? this.prima.get(k(tab, id)) ?? null;
  }
  scrivi(tab: NomeTabella, id: string, patch: Riga) {
    const base = this.get(tab, id);
    this.dopo.set(k(tab, id), normalizza(tab, { ...(base || {}), ...patch, id }));
  }
  imposta(tab: NomeTabella, id: string, riga: Riga) {
    this.dopo.set(k(tab, id), normalizza(tab, { ...riga, id }));
  }
}

/**
 * flag: cambi dello stato "annullato" di altri pacchetti fatti da questo pacchetto, come [uid, prima, dopo]
 * ('@' = l'uid di questo pacchetto). Salvati nella colonna "annulla": servono per rifare l'inverso esatto.
 */
export type Flag = [string, string | null, string | null];
export type Meta = { autore: string; azione: string; riassunto: string; ip: string; dispositivo: string; contatto?: string; flag?: Flag[] };

function aPezzi<T>(arr: T[], maxByte = 700_000): T[][] {
  const out: T[][] = [];
  let cur: T[] = [], size = 0;
  for (const x of arr) {
    const s = JSON.stringify(x).length;
    if (cur.length && size + s > maxByte) { out.push(cur); cur = []; size = 0; }
    cur.push(x); size += s;
  }
  if (cur.length) out.push(cur);
  return out;
}

function upsert(db: D1Database, tab: NomeTabella, righe: Riga[]): D1PreparedStatement {
  const cols = COLONNE[tab];
  const sel = cols.map((c) => `json_extract(value, '$.${c}')`).join(', ');
  const set = cols.filter((c) => c !== 'id').map((c) => `${c} = excluded.${c}`).join(', ');
  return db
    .prepare(`INSERT INTO ${TABELLA_SQL[tab]} (${cols.join(', ')}) SELECT ${sel} FROM json_each(?) WHERE 1 ON CONFLICT(id) DO UPDATE SET ${set}`)
    .bind(JSON.stringify(righe));
}

/**
 * Scrive tutto in un colpo solo (transazione D1): il pacchetto, le righe, e lo storico prima/dopo.
 * Restituisce null se in realtà non cambiava niente.
 */
export async function registra(
  db: D1Database,
  meta: Meta,
  st: Stato,
): Promise<{ uid: string; righe: number } | null> {
  const uid = crypto.randomUUID();
  const flag = (meta.flag || []).map(([x, a, b]) => [x, a === '@' ? uid : a, b === '@' ? uid : b] as Flag);
  const quando = new Date().toISOString();
  const modifiche: { t: string; r: string; p: string | null; d: string }[] = [];
  const perTab = new Map<NomeTabella, Riga[]>();
  for (const [key, d0] of st.dopo) {
    const [tab, id] = sk(key);
    const prima = st.prima.get(key) ?? null;
    const dopo = normalizza(tab, { ...d0, creato: prima?.creato || d0.creato || quando, modificato: quando });
    if (prima && uguali(tab, prima, dopo)) continue;
    modifiche.push({ t: tab, r: id, p: prima ? JSON.stringify(prima) : null, d: JSON.stringify(dopo) });
    const l = perTab.get(tab) || [];
    l.push(dopo);
    perTab.set(tab, l);
  }
  if (!modifiche.length && !flag.length) return null;
  const stmts: D1PreparedStatement[] = [
    db
      .prepare('INSERT INTO albero_pacchetti (uid, quando, autore, azione, riassunto, ip, dispositivo, annulla) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(uid, quando, meta.autore.slice(0, 80), meta.azione, meta.riassunto.slice(0, 600), meta.ip, meta.dispositivo.slice(0, 80), flag.length ? JSON.stringify(flag) : null),
  ];
  // il recapito sta in una tabella a parte: lo leggono solo l'avviso alla Pro Loco e l'amministratore
  if (meta.contatto) stmts.push(db.prepare('INSERT INTO albero_contatti (pacchetto, contatto) VALUES (?, ?)').bind(uid, meta.contatto));
  for (const [tab, righe] of perTab) for (const pezzo of aPezzi(righe)) stmts.push(upsert(db, tab, pezzo));
  for (const pezzo of aPezzi(modifiche)) {
    stmts.push(
      db
        .prepare(
          "INSERT INTO albero_modifiche (pacchetto, tabella, riga, prima, dopo) SELECT ?, json_extract(value, '$.t'), json_extract(value, '$.r'), json_extract(value, '$.p'), json_extract(value, '$.d') FROM json_each(?)",
        )
        .bind(uid, JSON.stringify(pezzo)),
    );
  }
  if (flag.length) {
    stmts.push(
      db
        .prepare(
          `UPDATE albero_pacchetti SET annullato_da = (SELECT json_extract(value, '$[2]') FROM json_each(?1) WHERE json_extract(value, '$[0]') = albero_pacchetti.uid)
           WHERE uid IN (SELECT json_extract(value, '$[0]') FROM json_each(?1))`,
        )
        .bind(JSON.stringify(flag)),
    );
  }
  await db.batch(stmts);
  return { uid, righe: modifiche.length };
}

// ---------------------------------------------------------------- annullare

export type Pacchetto = { seq: number; uid: string; quando: string; autore: string; azione: string; riassunto: string; annullato_da: string | null; annulla: string | null };
type Mod = { id: number; pacchetto: string; tabella: NomeTabella; riga: string; prima: string | null; dopo: string };

async function pacchetti(db: D1Database, uids: string[]): Promise<Pacchetto[]> {
  if (!uids.length) return [];
  const { results } = await db
    .prepare('SELECT seq, uid, quando, autore, azione, riassunto, annullato_da, annulla FROM albero_pacchetti WHERE uid IN (SELECT value FROM json_each(?))')
    .bind(JSON.stringify(uids))
    .all<Pacchetto>();
  return results || [];
}

async function modificheDi(db: D1Database, uids: string[]): Promise<Mod[]> {
  const { results } = await db
    .prepare('SELECT id, pacchetto, tabella, riga, prima, dopo FROM albero_modifiche WHERE pacchetto IN (SELECT value FROM json_each(?)) ORDER BY id')
    .bind(JSON.stringify(uids))
    .all<Mod>();
  return results || [];
}

export type Piano = {
  pacchetti: Pacchetto[]; // da annullare, dal più recente
  stato: Stato;
  conflitti: string[]; // righe che non si riescono a riportare indietro senza perdere modifiche successive
};

/**
 * Prepara l'annullamento di un pacchetto. Lavora campo per campo: rimette il valore "prima" solo nei campi
 * che quel pacchetto aveva cambiato. Se dopo qualcuno ha cambiato gli stessi campi (o si è appoggiato a una
 * persona creata da quel pacchetto), anche quei pacchetti successivi entrano nell'annullamento, dal più recente.
 */
export async function pianoAnnulla(db: D1Database, uid: string): Promise<Piano> {
  const [target] = await pacchetti(db, [uid]);
  if (!target) throw new ErroreUtente('Modifica non trovata nello storico.', 404);
  if (target.annullato_da) throw new ErroreUtente('Questa modifica è già stata annullata.');
  const insieme = new Map<string, Pacchetto>([[target.uid, target]]);
  for (let giro = 0; giro < 12; giro++) {
    const lista = [...insieme.values()].sort((a, b) => b.seq - a.seq);
    const mods = await modificheDi(db, lista.map((p) => p.uid));
    const st = new Stato(db);
    const perTab = new Map<NomeTabella, string[]>();
    for (const m of mods) perTab.set(m.tabella, [...(perTab.get(m.tabella) || []), m.riga]);
    for (const [tab, ids] of perTab) await st.carica(tab, ids);
    const conflitti = new Set<string>();
    const nuovePersone: string[] = [];
    const perPacchetto = new Map<string, Mod[]>();
    for (const m of mods) perPacchetto.set(m.pacchetto, [...(perPacchetto.get(m.pacchetto) || []), m]);
    for (const p of lista) {
      const ms = (perPacchetto.get(p.uid) || []).slice().reverse();
      for (const m of ms) {
        const tab = m.tabella;
        const cur = st.get(tab, m.riga);
        const dopo = normalizza(tab, JSON.parse(m.dopo));
        if (!cur) { conflitti.add(k(tab, m.riga)); continue; }
        if (m.prima == null) {
          // riga creata da questo pacchetto: si "elimina" (resta nello storico)
          if (!uguali(tab, cur, dopo)) conflitti.add(k(tab, m.riga));
          st.scrivi(tab, m.riga, { eliminato: 1 });
          if (tab === 'persone') nuovePersone.push(m.riga);
        } else {
          const prima = normalizza(tab, JSON.parse(m.prima));
          const patch: Riga = {};
          for (const c of COLONNE[tab]) {
            if (c === 'creato' || c === 'modificato' || prima[c] === dopo[c]) continue;
            if (cur[c] !== dopo[c]) conflitti.add(k(tab, m.riga));
            patch[c] = prima[c];
          }
          st.scrivi(tab, m.riga, patch);
        }
      }
    }
    const minSeq = Math.min(...lista.map((p) => p.seq));
    const esclusi = JSON.stringify(lista.map((p) => p.uid));
    const nuovi = new Set<string>();
    if (conflitti.size) {
      const { results } = await db
        .prepare(
          `SELECT DISTINCT p.uid FROM albero_modifiche m JOIN albero_pacchetti p ON p.uid = m.pacchetto
           WHERE p.seq > ? AND p.annullato_da IS NULL AND p.uid NOT IN (SELECT value FROM json_each(?))
           AND (m.tabella || ':' || m.riga) IN (SELECT value FROM json_each(?))`,
        )
        .bind(minSeq, esclusi, JSON.stringify([...conflitti]))
        .all<{ uid: string }>();
      for (const r of results || []) nuovi.add(r.uid);
    }
    // chi, dopo, ha collegato qualcuno alle persone che questo annullamento fa sparire
    for (let i = 0; i < nuovePersone.length; i += 20) {
      const pezzo = nuovePersone.slice(i, i + 20);
      // solo chi ha CREATO un collegamento a quella persona (non chi ha toccato righe che già la nominavano)
      const cond = pezzo.map(() => '(m.dopo LIKE ? AND (m.prima IS NULL OR m.prima NOT LIKE ?))').join(' OR ');
      const { results } = await db
        .prepare(
          `SELECT DISTINCT p.uid FROM albero_modifiche m JOIN albero_pacchetti p ON p.uid = m.pacchetto
           WHERE p.seq > ? AND p.annullato_da IS NULL AND p.uid NOT IN (SELECT value FROM json_each(?)) AND (${cond})`,
        )
        .bind(minSeq, esclusi, ...pezzo.flatMap((id) => [`%"${id}"%`, `%"${id}"%`]))
        .all<{ uid: string }>();
      for (const r of results || []) nuovi.add(r.uid);
    }
    if (!nuovi.size) return { pacchetti: lista, stato: st, conflitti: [...conflitti] };
    // se una modifica è stata annullata e poi "rifatta", il suo effetto attuale sta nel rifacimento:
    // si annulla solo quello (annullarle entrambe vorrebbe dire tornare indietro due volte)
    const candidati = await pacchetti(db, [...nuovi]);
    const rifatte = new Set<string>();
    for (const p of [...candidati, ...lista]) for (const [x, , dopo] of leggiFlag(p)) if (dopo === null) rifatte.add(x);
    let cambiato = false;
    for (const x of rifatte) if (x !== target.uid && insieme.delete(x)) cambiato = true;
    for (const p of candidati) if (!rifatte.has(p.uid) && !insieme.has(p.uid)) { insieme.set(p.uid, p); cambiato = true; }
    if (!cambiato) return { pacchetti: lista, stato: st, conflitti: [...conflitti] };
  }
  throw new ErroreUtente('Annullamento troppo intrecciato con altre modifiche: usa "Riporta tutto a questo momento" dal pannello di gestione.');
}

function leggiFlag(p: Pacchetto): Flag[] {
  try {
    const f = JSON.parse(p.annulla || '[]');
    return Array.isArray(f) ? f.filter((x) => Array.isArray(x) && x.length === 3) : [];
  } catch {
    return [];
  }
}

export async function eseguiAnnulla(db: D1Database, piano: Piano, meta: Omit<Meta, 'azione' | 'riassunto' | 'flag'>, forza = false) {
  if (piano.conflitti.length && !forza) throw new ErroreUtente('Non si può annullare senza perdere modifiche successive.', 409);
  const [primo] = piano.pacchetti.slice().sort((a, b) => a.seq - b.seq);
  const altri = piano.pacchetti.length - 1;
  const interno = /^Annullata: «(.*)»$/.exec(primo.riassunto);
  const riassunto = interno && primo.azione === 'annulla' ? `Rifatta: «${interno[1]}»` : `Annullata: «${primo.riassunto}»${altri ? ` e ${altri} modific${altri === 1 ? 'a successiva collegata' : 'he successive collegate'}` : ''}`;
  const nelSet = new Set(piano.pacchetti.map((p) => p.uid));
  const flag: Flag[] = piano.pacchetti.map((p) => [p.uid, null, '@'] as Flag);
  // se tra i pacchetti annullati c'erano annullamenti o ripristini, i loro effetti sugli altri si rovesciano
  for (const p of piano.pacchetti) for (const [x, prima, dopo] of leggiFlag(p)) if (!nelSet.has(x)) flag.push([x, dopo, prima]);
  return registra(db, { ...meta, azione: 'annulla', riassunto, flag }, piano.stato);
}

/**
 * Riporta l'albero com'era subito dopo il pacchetto numero `seq` (0 = albero vuoto).
 * Per ogni riga toccata dopo, si prende lo stato "prima" della sua prima modifica successiva.
 */
export async function pianoRipristino(db: D1Database, seq: number) {
  const { results } = await db
    .prepare(
      `SELECT m.tabella, m.riga, m.prima, m.dopo FROM albero_modifiche m WHERE m.id IN (
         SELECT MIN(m2.id) FROM albero_modifiche m2 JOIN albero_pacchetti p2 ON p2.uid = m2.pacchetto WHERE p2.seq > ? GROUP BY m2.tabella, m2.riga)`,
    )
    .bind(seq)
    .all<Mod>();
  const st = new Stato(db);
  const perTab = new Map<NomeTabella, Mod[]>();
  for (const m of results || []) perTab.set(m.tabella, [...(perTab.get(m.tabella) || []), m]);
  for (const [tab, ms] of perTab) {
    await st.carica(tab, ms.map((m) => m.riga));
    for (const m of ms) {
      const obiettivo = m.prima ? JSON.parse(m.prima) : { ...JSON.parse(m.dopo), eliminato: 1 };
      st.imposta(tab, m.riga, obiettivo);
    }
  }
  const { results: dopo } = await db
    .prepare('SELECT seq, uid, quando, autore, azione, riassunto, annullato_da, annulla FROM albero_pacchetti WHERE seq > ? AND annullato_da IS NULL ORDER BY seq DESC')
    .bind(seq)
    .all<Pacchetto>();
  return { stato: st, pacchetti: dopo || [] };
}

export async function eseguiRipristino(db: D1Database, seq: number, meta: Omit<Meta, 'azione' | 'riassunto' | 'flag'>) {
  const { stato, pacchetti: lista } = await pianoRipristino(db, seq);
  const rif = seq > 0 ? (await db.prepare('SELECT quando FROM albero_pacchetti WHERE seq = ?').bind(seq).first<{ quando: string }>())?.quando : null;
  const quando = rif ? 'il ' + new Date(rif).toLocaleString('it-IT', { timeZone: 'Europe/Rome' }) : "all'inizio (vuoto)";
  const flag: Flag[] = lista.map((p) => [p.uid, null, '@'] as Flag);
  // pacchetti fino a quel momento che erano stati annullati DOPO: in quel momento erano validi, tornano validi
  const { results } = await db
    .prepare('SELECT a.uid, a.annullato_da FROM albero_pacchetti a JOIN albero_pacchetti b ON b.uid = a.annullato_da WHERE a.seq <= ? AND b.seq > ?')
    .bind(seq, seq)
    .all<{ uid: string; annullato_da: string }>();
  for (const r of results || []) flag.push([r.uid, r.annullato_da, null]);
  return registra(db, { ...meta, azione: 'ripristino', riassunto: `Albero riportato a com'era ${quando} (annullate ${lista.length} modifiche)`, flag }, stato);
}

// ---------------------------------------------------------------- lettura dati

const SEL = (tab: NomeTabella, dove: string) =>
  `(SELECT COALESCE(json_group_array(json_array(${COLONNE[tab].join(', ')})), '[]') FROM ${TABELLA_SQL[tab]} ${dove})`;

/** Tutto l'albero in una riga sola: il JSON lo compone SQLite, il server lo passa così com'è. */
export async function datiCompleti(db: D1Database): Promise<string> {
  const r = await db
    .prepare(
      `SELECT (SELECT COALESCE(MAX(seq), 0) FROM albero_pacchetti) AS v,
        ${SEL('persone', 'WHERE eliminato = 0')} AS p,
        ${SEL('unioni', 'WHERE eliminato = 0')} AS u,
        ${SEL('media', 'WHERE eliminato = 0')} AS m,
        ${SEL('tag', 'WHERE eliminato = 0')} AS t,
        ${SEL('decisioni', 'WHERE eliminato = 0')} AS d,
        (SELECT COALESCE(json_group_object(id, unito_in), '{}') FROM albero_persone WHERE unito_in IS NOT NULL) AS x`,
    )
    .first<{ v: number; p: string; u: string; m: string; t: string; d: string; x: string }>();
  if (!r) return '{"v":0,"p":[],"u":[],"m":[],"t":[],"d":[],"x":{}}';
  return `{"v":${Number(r.v) || 0},"p":${r.p},"u":${r.u},"m":${r.m},"t":${r.t},"d":${r.d},"x":${r.x}}`;
}

export async function versione(db: D1Database): Promise<number> {
  const r = await db.prepare('SELECT COALESCE(MAX(seq), 0) AS v FROM albero_pacchetti').first<{ v: number }>();
  return Number(r?.v) || 0;
}

/** Copia di sicurezza completa (righe eliminate comprese) su R2, una al giorno, alla prima scrittura del giorno. */
export async function copiaGiornaliera(db: D1Database, bucket: any) {
  if (!bucket) return;
  const giorno = new Date().toISOString().slice(0, 10);
  const chiave = `albero/backup/${giorno}.json`;
  if (await bucket.head(chiave)) return;
  const r = await db
    .prepare(
      `SELECT ${SEL('persone', '')} AS p, ${SEL('unioni', '')} AS u, ${SEL('media', '')} AS m, ${SEL('tag', '')} AS t, ${SEL('decisioni', '')} AS d,
       (SELECT COALESCE(MAX(seq), 0) FROM albero_pacchetti) AS v`,
    )
    .first<any>();
  const testo = `{"creato":"${new Date().toISOString()}","v":${Number(r?.v) || 0},"colonne":${JSON.stringify(COLONNE)},"persone":${r.p},"unioni":${r.u},"media":${r.m},"tag":${r.t},"decisioni":${r.d}}`;
  await bucket.put(chiave, testo, { httpMetadata: { contentType: 'application/json' } });
}
