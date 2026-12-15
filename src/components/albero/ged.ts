// File GEDCOM 7.0 (.ged) per aprire l'albero in altri programmi di genealogia (Gramps, Geneanet, MyHeritage, Ancestry…).
// Si prepara nel browser, a partire dalle stesse persone che si vedono nella pagina: ogni persona con nome, sesso,
// nascita e morte (data e luogo, con «circa», «prima», «dopo»), mestiere, tutte le note in un'unica nota, le fonti,
// le foto; ogni famiglia con marito, moglie, figli e matrimonio. I collegamenti puntano solo a record presenti nel file.

import type { Grafo } from '../../lib/albero/grafo';
import { nomeCompleto } from '../../lib/albero/grafo';
import type { Media, Persona, Unione } from '../../lib/albero/tipi';
import { leggiData } from '../../lib/albero/date';
import { urlFile } from './negozio';

const MESI3 = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/** Una data del sito nel formato GEDCOM: «12 JUN 1823», «JUN 1823», «1823», con ABT / BEF / AFT davanti. */
export function dataGed(s: string | null | undefined, q?: string | null): string {
  const d = leggiData(s);
  if (d.anno == null) return '';
  let t = String(d.anno);
  if (d.mese) t = `${MESI3[d.mese - 1]} ${t}`;
  if (d.giorno) t = `${d.giorno} ${t}`;
  return (q === 'circa' ? 'ABT ' : q === 'prima' ? 'BEF ' : q === 'dopo' ? 'AFT ' : '') + t;
}

/** Data e ora di oggi (o di una modifica, in ISO) come DATE e TIME di GEDCOM. */
function dataOra(iso?: string): { data: string; ora: string } {
  const d = iso ? new Date(iso) : new Date();
  if (isNaN(d.getTime())) return dataOra();
  const p = (n: number) => String(n).padStart(2, '0');
  return { data: `${d.getUTCDate()} ${MESI3[d.getUTCMonth()]} ${d.getUTCFullYear()}`, ora: `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}Z` };
}

class Scrittore {
  righe: string[] = [];
  /** Una riga; il testo su più righe va in CONT, e una @ all'inizio si raddoppia. */
  r(livello: number, tag: string, valore?: string | null, xref?: string) {
    const testo = valore == null ? '' : String(valore).replace(/\r\n?/g, '\n');
    const parti = testo.split('\n');
    const esc = (t: string) => (t.startsWith('@') ? '@' + t : t);
    this.righe.push(`${livello}${xref ? ` @${xref}@` : ''} ${tag}${parti[0] !== '' ? ' ' + esc(parti[0]) : ''}`);
    for (const x of parti.slice(1)) this.righe.push(`${livello + 1} CONT${x !== '' ? ' ' + esc(x) : ''}`);
  }
  /** Una riga che rimanda a un altro record (@I1@, @F1@…). */
  p(livello: number, tag: string, xref: string) {
    this.righe.push(`${livello} ${tag} @${xref}@`);
  }
  data(livello: number, quando: string) {
    if (quando) this.r(livello, 'DATE', quando);
  }
  cambiata(livello: number, iso?: string) {
    if (!iso) return;
    const { data, ora } = dataOra(iso);
    this.r(livello, 'CHAN');
    this.r(livello + 1, 'DATE', data);
    this.r(livello + 2, 'TIME', ora);
  }
}

const pulito = (t: string) => String(t || '').replace(/\//g, ' ').replace(/\s+/g, ' ').trim();

type Famiglia = { x: string; marito: string | null; moglie: string | null; figli: string[]; unioni: Unione[] };

/**
 * Il testo del file GEDCOM 7.0 con le persone indicate (e solo quelle): le famiglie e i legami che le uniscono
 * restano, quelli verso chi non è nel file si lasciano fuori, così ogni puntatore trova il suo record.
 */
export function gedcom(g: Grafo, ids: Iterable<string>, titolo: string, nomeFile: string, origine: string): string {
  const S = new Set<string>();
  for (const id of ids) if (id && g.get(id)) S.add(id);
  const persone = [...S].map((id) => g.get(id)!).sort((a, b) => Number(!a.cognome) - Number(!b.cognome) || (a.cognome || '').localeCompare(b.cognome || '', 'it') || (a.nome || '').localeCompare(b.nome || '', 'it') || (a.nascita || '9').localeCompare(b.nascita || '9') || a.id.localeCompare(b.id));
  const xI = new Map<string, string>(persone.map((p, i) => [p.id, `I${i + 1}`]));

  // famiglie: una per coppia di genitori (con o senza matrimonio registrato) e una per ogni genitore solo
  const chiave = (...v: (string | null | undefined)[]) => v.filter(Boolean).sort().join('|');
  const sesso = (id: string) => g.get(id)?.sesso || '';
  const ruoli = (a: string | null, b: string | null): { marito: string | null; moglie: string | null } => {
    if (a && b) return (sesso(a) === 'F' && sesso(b) !== 'F') || (sesso(b) === 'M' && sesso(a) !== 'M') ? { marito: b, moglie: a } : { marito: a, moglie: b };
    const u = a || b;
    return u && sesso(u) === 'F' ? { marito: null, moglie: u } : { marito: u, moglie: null };
  };
  const fam = new Map<string, { genitori: string[]; figli: string[]; unioni: Unione[] }>();
  const dellaCoppia = (k: string, genitori: string[]) => {
    let f = fam.get(k);
    if (!f) fam.set(k, (f = { genitori, figli: [], unioni: [] }));
    return f;
  };
  for (const u of g.unioni) {
    if (!u.a_id || !u.b_id || !S.has(u.a_id) || !S.has(u.b_id)) continue;
    dellaCoppia(chiave(u.a_id, u.b_id), [u.a_id, u.b_id]).unioni.push(u);
  }
  for (const p of persone) {
    const gen = [p.padre_id, p.madre_id].filter((x): x is string => !!x && !!g.get(x));
    if (!gen.length) continue;
    // la famiglia si riconosce da tutti e due i genitori, anche se uno non è nel file
    dellaCoppia(chiave(...gen), gen).figli.push(p.id);
  }
  const famiglie: Famiglia[] = [];
  for (const f of fam.values()) {
    const dentro = f.genitori.filter((x) => S.has(x));
    const figli = f.figli.filter((x) => S.has(x));
    // una famiglia con un solo membro nel file non lega nessuno
    if (dentro.length + figli.length < 2 || (!dentro.length)) continue;
    const { marito, moglie } = ruoli(dentro[0] ?? null, dentro[1] ?? null);
    famiglie.push({ x: '', marito, moglie, figli, unioni: f.unioni });
  }
  const nomeDi = (id: string | null) => (id ? nomeCompleto(g.get(id)!) : '');
  famiglie.sort((a, b) => nomeDi(a.marito || a.moglie).localeCompare(nomeDi(b.marito || b.moglie), 'it') || (a.unioni[0]?.data || '9').localeCompare(b.unioni[0]?.data || '9'));
  famiglie.forEach((f, i) => (f.x = `F${i + 1}`));
  const famDa = new Map<string, string[]>();   // persona → famiglie in cui è genitore (FAMS)
  const famDi = new Map<string, string>();      // persona → famiglia in cui è figlio (FAMC)
  for (const f of famiglie) {
    for (const s of [f.marito, f.moglie]) if (s) famDa.set(s, [...(famDa.get(s) || []), f.x]);
    for (const c of f.figli) famDi.set(c, f.x);
  }

  // fonti: ogni riga del campo «fonti» è una fonte, la stessa riga scritta da più persone è un solo record
  const fonti = new Map<string, string>();
  const righeFonti = (p: Persona) => [...new Set(String(p.fonti || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean))];
  for (const p of persone) for (const t of righeFonti(p)) if (!fonti.has(t)) fonti.set(t, `S${fonti.size + 1}`);

  // foto e documenti: quelli in cui compare qualcuno del file, la foto principale per prima
  const media = new Map<string, string>();
  const mediaDi = (p: Persona): Media[] => {
    const l: Media[] = [];
    const prima = p.foto_id ? g.media.get(p.foto_id) : undefined;
    if (prima) l.push(prima);
    for (const m of g.mediaDi.get(p.id) || []) if (!l.includes(m)) l.push(m);
    return l;
  };
  for (const p of persone) for (const m of mediaDi(p)) if (!media.has(m.id)) media.set(m.id, `M${media.size + 1}`);

  const w = new Scrittore();
  const ora = dataOra();
  w.r(0, 'HEAD');
  w.r(1, 'GEDC');
  w.r(2, 'VERS', '7.0');
  w.r(1, 'SOUR', 'https://piedelpoggio.org/info/albero');
  w.r(2, 'NAME', 'Albero genealogico di Piedelpoggio');
  w.r(2, 'CORP', 'Piedelpoggio');
  w.r(3, 'WWW', 'https://piedelpoggio.org');
  w.r(1, 'DATE', ora.data);
  w.r(2, 'TIME', ora.ora);
  w.r(1, 'FILE', nomeFile);
  w.r(1, 'LANG', 'it');
  w.p(1, 'SUBM', 'U1');
  w.r(1, 'NOTE', `${titolo}. Esportato da piedelpoggio.org il ${ora.data}: ${persone.length} persone e ${famiglie.length} famiglie. Le persone che risultano in vita hanno la riservatezza attiva (RESN PRIVACY). Le date precedute da ABT, BEF o AFT sono incerte (circa, prima del, dopo il).`);

  w.r(0, 'SUBM', null, 'U1');
  w.r(1, 'NAME', 'Albero genealogico di Piedelpoggio');
  w.r(1, 'WWW', 'https://piedelpoggio.org/info/albero');

  for (const p of persone) {
    w.r(0, 'INDI', null, xI.get(p.id));
    if (g.vivo(p) === true) w.r(1, 'RESN', 'PRIVACY');
    const nome = pulito(p.nome), cognome = pulito(p.cognome);
    if (nome || cognome) {
      w.r(1, 'NAME', `${nome}${cognome ? ` /${cognome}/` : ''}`.trim());
      if (nome) w.r(2, 'GIVN', nome);
      if (cognome) w.r(2, 'SURN', cognome);
    }
    w.r(1, 'SEX', p.sesso === 'M' || p.sesso === 'F' ? p.sesso : 'U');
    const nascita = dataGed(p.nascita, p.nascita_q);
    if (nascita || p.nascita_luogo) {
      w.r(1, 'BIRT');
      w.data(2, nascita);
      if (p.nascita_luogo) w.r(2, 'PLAC', p.nascita_luogo);
    }
    const morte = dataGed(p.morte, p.morte_q);
    if (morte || p.morte_luogo) {
      w.r(1, 'DEAT');
      w.data(2, morte);
      if (p.morte_luogo) w.r(2, 'PLAC', p.morte_luogo);
    } else if (p.vivo === 'no') w.r(1, 'DEAT', 'Y');
    if (p.mestiere) w.r(1, 'OCCU', p.mestiere);
    // tutte le note della persona in un'unica nota
    const note = String(p.note || '').trim();
    if (note) w.r(1, 'NOTE', note);
    for (const t of righeFonti(p)) w.p(1, 'SOUR', fonti.get(t)!);
    for (const m of mediaDi(p)) w.p(1, 'OBJE', media.get(m.id)!);
    if (famDi.has(p.id)) w.p(1, 'FAMC', famDi.get(p.id)!);
    for (const x of famDa.get(p.id) || []) w.p(1, 'FAMS', x);
    w.r(1, 'REFN', p.id);
    w.r(2, 'TYPE', 'piedelpoggio.org');
    w.cambiata(1, p.modificato);
  }

  for (const f of famiglie) {
    w.r(0, 'FAM', null, f.x);
    if (f.marito) w.p(1, 'HUSB', xI.get(f.marito)!);
    if (f.moglie) w.p(1, 'WIFE', xI.get(f.moglie)!);
    // i figli dal più grande al più piccolo
    const figli = f.figli.map((c) => g.get(c)!).sort((a, b) => (a.nascita || '9').localeCompare(b.nascita || '9') || a.id.localeCompare(b.id));
    for (const c of figli) w.p(1, 'CHIL', xI.get(c.id)!);
    for (const u of f.unioni) {
      const d = dataGed(u.data, u.data_q);
      if (d || u.luogo) {
        w.r(1, 'MARR');
        w.data(2, d);
        if (u.luogo) w.r(2, 'PLAC', u.luogo);
      }
    }
    const note = f.unioni.map((u) => String(u.note || '').trim()).filter(Boolean).join('\n\n');
    if (note) w.r(1, 'NOTE', note);
    if (f.unioni[0]) {
      w.r(1, 'REFN', f.unioni[0].id);
      w.r(2, 'TYPE', 'piedelpoggio.org');
    }
  }

  for (const [id, x] of media) {
    const m = g.media.get(id)!;
    w.r(0, 'OBJE', null, x);
    w.r(1, 'FILE', origine + urlFile(m));
    w.r(2, 'FORM', m.mime || 'image/jpeg');
    w.r(3, 'MEDI', m.tipo === 'foto' ? 'PHOTO' : 'ELECTRONIC');
    if (m.titolo) w.r(2, 'TITL', m.titolo);
    const testo = [m.descrizione, m.data ? `Data: ${m.data}` : ''].map((t) => String(t || '').trim()).filter(Boolean).join('\n');
    if (testo) w.r(1, 'NOTE', testo);
    w.cambiata(1, m.modificato);
  }

  for (const [testo, x] of fonti) {
    w.r(0, 'SOUR', null, x);
    w.r(1, 'TITL', testo);
  }
  w.r(0, 'TRLR');
  return w.righe.join('\r\n') + '\r\n';
}

function nomeFileGed(titolo: string) {
  const base = titolo.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${base || 'albero'}-${new Date().toISOString().slice(0, 10)}.ged`;
}

/** Prepara il file GEDCOM e lo fa scaricare. */
export async function scaricaGed(g: Grafo, ids: Iterable<string | null | undefined>, titolo: string) {
  const nome = nomeFileGed(titolo);
  const testo = gedcom(g, [...ids].filter((x): x is string => !!x), titolo, nome, location.origin);
  const u = URL.createObjectURL(new Blob([testo], { type: 'text/vnd.familysearch.gedcom;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = u;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 5000);
}
