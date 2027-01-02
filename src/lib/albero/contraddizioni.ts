// «Le date tornano?»: prima di salvare si guarda se quello che si sta scrivendo è impossibile, da solo o rispetto ai parenti
// già nell'albero (un padre morto prima che nascesse il figlio, nozze dopo la morte…). È un avviso, non un divieto: a volte
// la data sbagliata è quella già scritta. I limiti sono gli stessi di diverse.ts.

import type { Persona } from './tipi';
import { Grafo, nomeCompleto } from './grafo';
import { leggiData, scriviData } from './date';
import { ANNO, MESE, DOPO_IL_PADRE, ETA_GENITORE, ETA_FIGLI, ANNI_MASSIMI, annoDi, giorni, vita, type Vita } from './diverse';

const VITA = ANNI_MASSIMI * ANNO;
const oggi = () => Date.now() / 864e5;
const o = (p: Persona) => (p.sesso === 'F' ? 'a' : 'o');

/** «nel 1903», «l'8 agosto 1903», «ad aprile 1823», «intorno al 1868», «prima del 1938». */
function quando(data: string, q?: string | null): string {
  const { anno, mese, giorno } = leggiData(data);
  if (q === 'circa') return `intorno al ${anno}`;
  if (q === 'prima' || q === 'dopo') return scriviData(data, q);
  const t = scriviData(data);
  if (giorno) return (giorno === 8 || giorno === 11 ? 'l\'' : 'il ') + t;
  return mese ? (/^[aeiou]/.test(t) ? 'ad ' : 'a ') + t : `nel ${anno}`;
}
/** La data come è scritta; se manca (o è «prima del», «dopo il») il limite che si ricava dai parenti. */
function detta(data: string, q: string | null, limite: number, verso: 'entro' | 'da'): string {
  if (data && q !== 'prima' && q !== 'dopo') return quando(data, q);
  return verso === 'entro' ? `entro il ${annoDi(limite)}` : `non prima del ${annoDi(limite)}`;
}
const nato = (p: Persona, v: Vita, verso: 'entro' | 'da') => detta(p.nascita, p.nascita_q, verso === 'entro' ? v.natoEntro : v.natoDa, verso);
const morto = (p: Persona, v: Vita) => detta(p.morte, p.morte_q, v.mortoEntro, 'entro');
const precisa = (p: Persona) => !p.nascita_q && !!leggiData(p.nascita).giorno;
const eta = (n: number) => { const a = Math.floor(n / ANNO); return a === 1 ? '1 anno' : `${a} anni`; };

type Chi = { p: Persona; v: Vita };

/** Una scheda con le sole date che si stanno scrivendo. */
function sola(p: Persona): Vita {
  const n = giorni(p.nascita, p.nascita_q), m = giorni(p.morte, p.morte_q);
  const natoDa = Math.max(n?.[0] ?? -Infinity, (m?.[0] ?? -Infinity) - VITA), natoEntro = Math.min(n?.[1] ?? Infinity, m?.[1] ?? Infinity, oggi());
  return { natoDa, natoEntro, vivoFino: Math.max(natoDa, m?.[0] ?? -Infinity), mortoEntro: Math.min(m?.[1] ?? Infinity, natoEntro + VITA) };
}

/** Le date di una persona, tra loro. */
function daSola({ p }: Chi): string[] {
  const n = giorni(p.nascita, p.nascita_q), m = giorni(p.morte, p.morte_q), N = nomeCompleto(p), out: string[] = [];
  if (n && n[0] > oggi()) return [`La data di nascita di ${N} è nel futuro.`];
  if (m && m[0] > oggi()) return [`La data di morte di ${N} è nel futuro.`];
  if (n && m && n[0] > m[1]) out.push(`${N} risulta mort${o(p)} ${quando(p.morte, p.morte_q)}, prima di nascere (${scriviData(p.nascita, p.nascita_q)}).`);
  else if (n && m && m[0] - n[1] > VITA) out.push(`${N} avrebbe vissuto almeno ${eta(m[0] - n[1])}: nat${o(p)} ${quando(p.nascita, p.nascita_q)}, mort${o(p)} ${quando(p.morte, p.morte_q)}.`);
  if (p.vivo === 'si' && n && oggi() - n[1] > VITA) out.push(`${N} è segnat${o(p)} in vita, ma avrebbe ${eta(oggi() - n[1])}.`);
  return out;
}

/** Un genitore e suo figlio. */
function genitore(G: Chi, F: Chi, ruolo: 'M' | 'F'): string[] {
  const g = nomeCompleto(G.p), f = nomeCompleto(F.p), { min, max } = ETA_FIGLI[ruolo], chi = ruolo === 'F' ? 'La madre' : 'Il padre', a = ruolo === 'F' ? 'a' : 'o';
  const nascite = (x: 'entro' | 'da', y: 'entro' | 'da') => `${g} è nat${a} ${nato(G.p, G.v, x)}, ${f} ${nato(F.p, F.v, y)}`;
  if (F.v.natoEntro < G.v.natoDa) return [`${chi} sarebbe nat${a} dopo ${F.p.sesso === 'F' ? 'la figlia' : 'il figlio'}: ${nascite('da', 'entro')}.`];
  const esatta = precisa(G.p) && precisa(F.p);
  if (F.v.natoEntro - G.v.natoDa < min * ANNO - MESE) return [`${chi} avrebbe avuto ${esatta ? 'solo' : 'al massimo'} ${eta(F.v.natoEntro - G.v.natoDa)}: ${nascite('da', 'entro')}.`];
  if (F.v.natoDa > G.v.mortoEntro + (ruolo === 'M' ? DOPO_IL_PADRE : 0) + MESE) return [`${chi}, ${g}, risulta mort${a} ${morto(G.p, G.v)}, ma ${f} è nat${o(F.p)} ${nato(F.p, F.v, 'da')}.`];
  if (F.v.natoDa - G.v.natoEntro > max * ANNO + MESE) return [`${chi} avrebbe avuto ${esatta ? '' : 'almeno '}${eta(F.v.natoDa - G.v.natoEntro)}: ${nascite('entro', 'da')}.`];
  return [];
}

/** Marito e moglie, con la data delle nozze se c'è. */
function sposi(A: Chi, B: Chi, data = '', q = ''): string[] {
  const u = giorni(data, q), out: string[] = [];
  if (u && u[0] > oggi()) return ['La data del matrimonio è nel futuro.'];
  for (const [x, y] of [[A, B], [B, A]]) {
    const n = nomeCompleto(x.p);
    if (u) {
      if (u[1] < x.v.natoDa) out.push(`Il matrimonio (${scriviData(data, q)}) viene prima della nascita di ${n}, nat${o(x.p)} ${nato(x.p, x.v, 'da')}.`);
      else if (u[1] < x.v.natoDa + ETA_GENITORE - MESE) out.push(`Al matrimonio (${scriviData(data, q)}) ${n} avrebbe avuto al massimo ${eta(u[1] - x.v.natoDa)}: è nat${o(x.p)} ${nato(x.p, x.v, 'da')}.`);
      if (u[0] > x.v.mortoEntro + MESE) out.push(`Il matrimonio (${scriviData(data, q)}) viene dopo la morte di ${n}, mort${o(x.p)} ${morto(x.p, x.v)}.`);
    } else if (x.v.natoDa + ETA_GENITORE > y.v.mortoEntro + MESE) {
      out.push(`${nomeCompleto(y.p)} risulta mort${o(y.p)} ${morto(y.p, y.v)}, ma ${n} è nat${o(x.p)} ${nato(x.p, x.v, 'da')}: non possono essersi sposati.`);
    }
  }
  return out;
}

const CAMPI = ['nascita', 'nascita_q', 'morte', 'morte_q', 'vivo'] as const;

/** Che cosa non torna se si salva questa azione (le stesse di azioni.ts). Lista vuota: niente da segnalare. */
export function contraddizioni(g: Grafo, a: Record<string, any>): string[] {
  const chi = (p: Persona): Chi => ({ p, v: vita(g, p) });
  if (a.tipo === 'persona.nuova' || a.tipo === 'persona.collega') {
    const c = a.tipo === 'persona.nuova' ? a.collega : a, p = a.tipo === 'persona.collega' ? g.get(a.id) : ({ id: '', padre_id: null, madre_id: null, ...a.dati } as Persona);
    if (!p) return [];
    const X: Chi = a.tipo === 'persona.nuova' ? { p, v: sola(p) } : chi(p), out = a.tipo === 'persona.nuova' ? daSola(X) : [];
    const di = g.get(c?.di), altro = g.get(c?.altro);
    if (out.length || !di) return out;
    if (c.come === 'padre' || c.come === 'madre') {
      out.push(...genitore(X, chi(di), c.come === 'madre' ? 'F' : 'M'));
      const con = c.come === 'padre' ? g.madre(di) : g.padre(di);
      if (con && con.id !== p.id) out.push(...sposi(X, chi(con)));
    } else if (c.come === 'figlio') {
      for (const x of [di, altro]) if (x) out.push(...genitore(chi(x), X, x.sesso === 'F' ? 'F' : 'M'));
    } else if (c.come === 'coniuge') out.push(...sposi(X, chi(di)));
    else if (c.come === 'fratello') for (const x of g.genitori(di)) out.push(...genitore(chi(x), X, x.id === di.madre_id ? 'F' : 'M'));
    return [...new Set(out)];
  }
  if (a.tipo === 'persona.modifica') {
    const p = g.get(a.id);
    if (!p || CAMPI.every((k) => !(k in (a.dati ?? {})) || (a.dati[k] ?? '') === (p[k] ?? ''))) return [];
    // i parenti si guardano come se di questa persona non si sapesse niente: se no la data vecchia, che si sta correggendo, conterebbe ancora
    const vuota = { ...p, nascita: '', nascita_q: '', morte: '', morte_q: '' };
    const g0 = new Grafo({ persone: [...g.persone.values()].map((x) => (x.id === p.id ? vuota : x)), unioni: g.unioni });
    const cerca = (q: Persona) => {
      const X: Chi = { p: q, v: sola(q) }, di = (x: Persona): Chi => ({ p: x, v: vita(g0, x) }), out = daSola(X);
      if (out.length) return out;
      for (const x of g0.genitori(p)) out.push(...genitore(di(x), X, x.id === p.madre_id ? 'F' : 'M'));
      for (const x of g0.figli(p)) out.push(...genitore(X, di(x), x.madre_id === p.id ? 'F' : 'M'));
      for (const { coniuge, unione } of g0.coniugi(p)) out.push(...sposi(X, di(coniuge), unione.data, unione.data_q));
      return out;
    };
    const prima = new Set(cerca(p)); // quello che non tornava già non si ripete a ogni correzione
    return [...new Set(cerca({ ...p, ...a.dati }))].filter((x) => !prima.has(x));
  }
  if (a.tipo === 'unione.nuova') {
    const x = g.get(a.a), y = g.get(a.b);
    return x && y ? [...new Set(sposi(chi(x), chi(y), a.dati?.data, a.dati?.data_q))] : [];
  }
  if (a.tipo === 'unione.modifica') {
    const u = g.unioni.find((x) => x.id === a.id), x = g.get(u?.a_id), y = g.get(u?.b_id);
    if (!u || !x || !y || !a.dati?.data || (a.dati.data === u.data && (a.dati.data_q ?? '') === u.data_q)) return [];
    const g0 = new Grafo({ persone: [...g.persone.values()], unioni: g.unioni.map((k) => (k === u ? { ...u, data: '', data_q: '' } : k)) });
    return [...new Set(sposi({ p: x, v: vita(g0, x) }, { p: y, v: vita(g0, y) }, a.dati.data, a.dati.data_q))];
  }
  return [];
}
