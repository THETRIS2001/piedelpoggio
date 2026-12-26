// Riconoscimento delle persone già presenti: "questa scheda è la stessa persona di quella?".
// In un paese con pochi cognomi e nomi che si ripetono di nonno in nipote, nome e cognome uguali NON bastano:
// si guardano anni, genitori, coniugi, figli, luoghi, e soprattutto le cose che rendono IMPOSSIBILE
// che siano la stessa persona (padri diversi, vite che non si sovrappongono, uno antenato dell'altro).
// Ogni punteggio arriva con le ragioni scritte in italiano, così chi decide capisce perché.

import type { Persona, Come } from './tipi';
import { Grafo, coppia, nomeCompleto } from './grafo';
import { anno, annoBreve, tolleranza, èLimite, estremi, distanzaAnni } from './date';
import { somiglianzaNome, somiglianzaCognome, formeNome, chiaveCognome } from './nomi';
import { diverseDiSicuro } from './diverse';

/** Dati di una persona che può anche non essere ancora salvata (modulo "aggiungi"). */
export type Ipotesi = {
  id?: string;
  nome: string;
  cognome: string;
  sesso: string;
  nascita: string;
  nascita_q?: string;
  morte?: string;
  morte_q?: string;
  nascita_luogo?: string;
  padre_id?: string | null;
  madre_id?: string | null;
};

/** Il posto nell'albero che la persona nuova andrebbe a occupare (es. "padre di Mario"). */
export type Posto = { come: Come; di: string } | null;

export type Esito = {
  punteggio: number; // 0..100
  livello: 'alta' | 'media' | 'bassa';
  pro: string[];
  contro: string[];
};

const LIVELLO = (s: number): Esito['livello'] => (s >= 75 ? 'alta' : s >= 55 ? 'media' : 'bassa');

/** Soglie: sotto MINIMO non si mostra; tra DUBBIO_DA e DUBBIO_A conviene chiedere all'IA. */
export const MINIMO = 45;
export const DUBBIO_DA = 45;
export const DUBBIO_A = 82;

function chi(p: Persona | null | undefined): string {
  return p ? nomeCompleto(p) : '';
}

/** Solo per il punteggio, mai per scartare: se una data è «prima» o «dopo», due anni scritti contano come vicini entro 15 anni per ogni limite. */
function vicine(a: number, qa: string | undefined, b: number, qb: string | undefined, entro: number): boolean {
  const largo = (q?: string) => (èLimite(q) ? 15 : tolleranza(q));
  return Math.abs(a - b) <= entro + largo(qa) + largo(qb);
}

/** Confronta due nomi di persone imparentate (es. i padri) quando le schede sono diverse. */
function stessaPersonaProbabile(a: Persona | undefined, b: Persona | undefined): number {
  if (!a || !b) return 0;
  if (a.id === b.id) return 1;
  const n = somiglianzaNome(a.nome, b.nome), c = somiglianzaCognome(a.cognome, b.cognome);
  if (!n || !c) return 0;
  const ya = anno(a.nascita), yb = anno(b.nascita);
  if (ya != null && yb != null && distanzaAnni(ya, a.nascita_q, yb, b.nascita_q) > 8 + tolleranza(a.nascita_q) + tolleranza(b.nascita_q)) return 0;
  return Math.min(n, c);
}

/**
 * Confronta un'ipotesi (persona nuova o esistente) con una persona esistente.
 * Restituisce null se è da escludere del tutto.
 */
export function confronta(g: Grafo, a: Ipotesi, b: Persona, posto: Posto = null): Esito | null {
  if (a.id && a.id === b.id) return null;
  if (a.id && g.decisioni.has(coppia(a.id, b.id))) return null;
  const pro: string[] = [], contro: string[] = [];

  // --- sesso
  if (a.sesso && b.sesso && a.sesso !== b.sesso) return null;

  // --- nome
  const sn = somiglianzaNome(a.nome, b.nome);
  if (sn === 0) return null;
  if (sn === 1) pro.push(a.nome.trim().toLowerCase() !== b.nome.trim().toLowerCase() ? `"${a.nome}" e "${b.nome}" sono lo stesso nome scritto in modo diverso` : 'stesso nome');
  else if (sn >= 0.85) pro.push('stesso primo nome');
  else if (sn >= 0.7) pro.push(`uno dei nomi coincide ("${a.nome}" / "${b.nome}")`);
  else contro.push(`nomi solo simili ("${a.nome}" / "${b.nome}")`);

  // --- cognome (per le donne: forse scritta col cognome del marito)
  let sc = somiglianzaCognome(a.cognome, b.cognome);
  let cognomeDelMarito = false;
  if (sc === 0) {
    const sesso = a.sesso || b.sesso;
    if (sesso === 'F') {
      const mariti = g.coniugi(b).map((c) => c.coniuge);
      if (mariti.some((m) => somiglianzaCognome(a.cognome, m.cognome) >= 0.8)) { sc = 0.6; cognomeDelMarito = true; }
    }
    if (sc === 0 && a.cognome && b.cognome) return null;
  }
  if (!a.cognome || !b.cognome) { sc = 0.5; contro.push('cognome mancante in una delle due schede'); }
  else if (cognomeDelMarito) pro.push(`forse scritta con il cognome del marito (${a.cognome})`);
  else if (sc === 1) pro.push(a.cognome.trim().toLowerCase() === b.cognome.trim().toLowerCase() ? 'stesso cognome' : `"${a.cognome}" e "${b.cognome}" sono varianti dello stesso cognome`);
  else contro.push(`cognomi solo simili ("${a.cognome}" / "${b.cognome}")`);

  // due schede già in albero che per date o parentele non possono essere la stessa persona
  // (dopo nome e cognome, che scartano quasi tutti; se nel modulo le date sono cambiate si usano quelle nuove)
  const salvata = g.get(a.id);
  if (salvata) {
    const date = { nascita: a.nascita, nascita_q: a.nascita_q || '', morte: a.morte || '', morte_q: a.morte_q || '', sesso: a.sesso as Persona['sesso'] };
    const uguali = (Object.keys(date) as (keyof typeof date)[]).every((k) => (salvata[k] || '') === date[k]);
    if (diverseDiSicuro(g, uguali ? salvata : { ...salvata, ...date }, b)) return null;
  }

  let s = 30 * sn + 25 * sc;

  // --- anni di nascita e morte
  const na = anno(a.nascita), nb = anno(b.nascita);
  const ma = anno(a.morte), mb = anno(b.morte);
  const tol = tolleranza(a.nascita_q) + tolleranza(b.nascita_q);
  if (na != null && nb != null) {
    // con «prima» o «dopo» conta solo di quanto si supera il limite
    const d = distanzaAnni(na, a.nascita_q, nb, b.nascita_q);
    const limite = èLimite(a.nascita_q) || èLimite(b.nascita_q);
    const date = limite ? `${annoBreve(a.nascita, a.nascita_q)} / ${annoBreve(b.nascita, b.nascita_q)}` : `${na} / ${nb}`;
    if (limite && d === 0) {
      s += vicine(na, a.nascita_q, nb, b.nascita_q, 1) ? 16 : vicine(na, a.nascita_q, nb, b.nascita_q, 4) ? 4 : 0;
      pro.push(`le date di nascita non si contraddicono (${date})`);
    } else if (d === 0) { s += 22; pro.push(`nati entrambi nel ${na}`); }
    else if (d <= 1 + tol) { s += 16; pro.push(`nati a ${d} ${d === 1 ? 'anno' : 'anni'} di distanza (${date}), compatibile con date incerte`); }
    else if (d <= 4 + tol) { s += 4; contro.push(`anni di nascita un po' diversi (${date})`); }
    else if (d <= 10 + tol) { s -= 18; contro.push(`nati ${limite ? 'ad almeno' : 'a'} ${d} anni di distanza (${date})`); }
    else return null;
  } else if (na == null && nb == null) {
    contro.push('manca l\'anno di nascita in entrambe');
  } else {
    // uno solo ha l'anno: si stima l'altro dalle parentele
    const st = na == null ? (a.id ? g.annoNascita(g.get(a.id)!, true) : null) : g.annoNascita(b, true);
    const noto = na ?? nb!;
    const notoQ = na != null ? a.nascita_q : b.nascita_q;
    if (st != null && distanzaAnni(st, '', noto, notoQ) > 25) { s -= 15; contro.push(`dalle parentele l'età non torna (circa ${st} contro ${noto})`); }
    else contro.push('l\'anno di nascita c\'è solo in una delle due');
  }
  if (ma != null && mb != null) {
    const d = distanzaAnni(ma, a.morte_q, mb, b.morte_q);
    const tm = tolleranza(a.morte_q) + tolleranza(b.morte_q);
    if (d > 3 + tm) return null;
    if (èLimite(a.morte_q) || èLimite(b.morte_q)) {
      if (d === 0 && vicine(ma, a.morte_q, mb, b.morte_q, 1)) { s += 10; pro.push(`le date di morte non si contraddicono (${annoBreve(a.morte, a.morte_q)} / ${annoBreve(b.morte, b.morte_q)})`); }
    } else if (d <= 1 + tm) { s += 10; pro.push(`morti nello stesso periodo (${ma} / ${mb})`); }
  }
  // vite che non si sovrappongono: morta di sicuro prima che l'altra potesse nascere
  if (ma != null && nb != null && estremi(ma, a.morte_q)[1] < estremi(nb, b.nascita_q)[0] - tolleranza(a.morte_q)) return null;
  if (mb != null && na != null && estremi(mb, b.morte_q)[1] < estremi(na, a.nascita_q)[0] - tolleranza(b.morte_q)) return null;

  // --- luogo
  if (a.nascita_luogo && b.nascita_luogo) {
    if (chiaveCognome(a.nascita_luogo) === chiaveCognome(b.nascita_luogo)) { s += 3; }
    else { s -= 6; contro.push(`luoghi di nascita diversi (${a.nascita_luogo} / ${b.nascita_luogo})`); }
  }

  // --- genitori
  const pa = g.get(a.padre_id), pb = g.padre(b);
  const mA = g.get(a.madre_id), mB = g.madre(b);
  const confrontaGenitore = (x: Persona | undefined, y: Persona | undefined, ruolo: 'padre' | 'madre') => {
    if (!x || !y) return 0;
    if (x.id === y.id) return 2;
    const k = stessaPersonaProbabile(x, y);
    if (k >= 0.7) { pro.push(`${ruolo === 'padre' ? 'i padri' : 'le madri'} hanno lo stesso nome (${chi(x)} / ${chi(y)}): forse anche loro sono la stessa persona`); return 1; }
    contro.push(`${ruolo === 'padre' ? 'padri' : 'madri'} diversi (${chi(x)} / ${chi(y)})`);
    return -2;
  };
  const gp = confrontaGenitore(pa, pb, 'padre');
  const gm = confrontaGenitore(mA, mB, 'madre');
  if (gp === -2 || gm === -2) {
    // genitori diversi: quasi certamente persone diverse
    s -= 45;
  }
  const stessiGenitori = (gp === 2 || gp === 0) && (gm === 2 || gm === 0) && (gp === 2 || gm === 2);
  if (stessiGenitori) {
    if (na != null && nb != null && distanzaAnni(na, a.nascita_q, nb, b.nascita_q) > 1 + tol) {
      // tradizione: al figlio nato dopo la morte di un fratello si dava lo stesso nome
      s -= 30;
      contro.push('stessi genitori ma anni diversi: probabilmente due fratelli con lo stesso nome (si dava al figlio nato dopo la morte di un fratellino)');
    } else {
      s += 25;
      pro.push(gp === 2 && gm === 2 ? 'stessi padre e madre' : gp === 2 ? 'stesso padre' : 'stessa madre');
    }
  }
  if (gp === 1) s += 10;
  if (gm === 1) s += 8;

  // --- uno antenato o discendente dell'altro: impossibile
  if (a.id) {
    if (g.èAntenato(a.id, b.id) || g.èAntenato(b.id, a.id)) return null;
    // fratelli già collegati ma con nomi uguali → di solito fratelli omonimi, non doppioni
  }

  // --- coniugi e figli in comune (solo se la persona esiste già)
  if (a.id) {
    const pa2 = g.get(a.id)!;
    const ca = g.coniugi(pa2).map((x) => x.coniuge), cb = g.coniugi(b).map((x) => x.coniuge);
    if (ca.length && cb.length) {
      const comune = ca.find((x) => cb.some((y) => stessaPersonaProbabile(x, y) >= 0.7));
      if (comune) { s += 18; pro.push(`stesso coniuge (${chi(comune)})`); }
      else { s -= 6; contro.push('coniugi diversi (ma ci si poteva risposare)'); }
    }
    const fa = g.figli(pa2), fb = g.figli(b);
    if (fa.length && fb.length) {
      const comuni = fa.filter((x) => fb.some((y) => stessaPersonaProbabile(x, y) >= 0.7));
      if (comuni.length) { s += Math.min(20, 10 * comuni.length); pro.push(`figli con gli stessi nomi (${comuni.map((x) => x.nome).join(', ')})`); }
    }
  }

  // --- il posto dove andrebbe la persona nuova (es. "padre di Mario")
  if (posto) {
    const di = g.get(posto.di);
    if (di) {
      const yDi = g.annoNascita(di, true);
      // gli anni tra le due nascite, dal meno al più possibile (aperti da un lato se una data è «prima» o «dopo»)
      const scartoEta = (): [number, number] => {
        const [d1, d2] = estremi(yDi!, anno(di.nascita) != null ? di.nascita_q : ''), [b1, b2] = estremi(nb!, b.nascita_q);
        return [d1 - b2, d2 - b1];
      };
      if (posto.come === 'padre' || posto.come === 'madre') {
        if (b.id === di.id || g.èAntenato(di.id, b.id)) return null; // non può essere genitore di un suo antenato
        if (yDi != null && nb != null) {
          const [meno, più] = scartoEta();
          if (più < 14 || meno > (posto.come === 'madre' ? 50 : 70)) { s -= 25; contro.push(`età non adatta per essere ${posto.come} di ${di.nome} (${nb} / ${yDi})`); }
          else { s += 6; pro.push(`età giusta per essere ${posto.come} di ${di.nome}`); }
        }
        // ha già figli con lo stesso nome della persona di cui sarebbe genitore?
        const fratelliOmonimi = g.figli(b).filter((f) => f.id !== di.id && somiglianzaNome(f.nome, di.nome) >= 0.85);
        if (fratelliOmonimi.length) { s += 12; pro.push(`ha già un figlio chiamato ${fratelliOmonimi[0].nome}: forse è lo stesso ${di.nome}`); }
        // ha già figli fratelli plausibili (stessa famiglia)
        const giàGenitore = posto.come === 'padre' ? g.get(di.madre_id) : g.get(di.padre_id);
        if (giàGenitore && g.coniugi(b).some((c) => c.coniuge.id === giàGenitore.id)) { s += 25; pro.push(`è già sposat${b.sesso === 'F' ? 'a' : 'o'} con ${chi(giàGenitore)}, ${posto.come === 'padre' ? 'la madre' : 'il padre'} di ${di.nome}`); }
      } else if (posto.come === 'figlio') {
        if (g.èAntenato(b.id, di.id)) return null;
        if (yDi != null && nb != null) {
          const [meno, più] = scartoEta();
          if (-meno < 14 || -più > 60) { s -= 25; contro.push(`età non adatta per essere figlio di ${di.nome}`); }
        }
        if (b.padre_id === di.id || b.madre_id === di.id) return null; // è già suo figlio
      } else if (posto.come === 'coniuge') {
        if (yDi != null && nb != null && (scartoEta()[0] > 30 || scartoEta()[1] < -30)) { s -= 20; contro.push(`troppa differenza d'età con ${di.nome}`); }
        if (g.coniugi(di).some((c) => c.coniuge.id === b.id)) return null;
      }
    }
  }

  s = Math.max(0, Math.min(99, Math.round(s)));
  return { punteggio: s, livello: LIVELLO(s), pro, contro };
}

/** Persone già presenti che potrebbero essere quella che si sta aggiungendo. */
export function candidati(g: Grafo, a: Ipotesi, posto: Posto = null, limite = 6): { persona: Persona; esito: Esito }[] {
  if (!a.nome.trim() || (!a.cognome.trim() && !posto)) return [];
  const out: { persona: Persona; esito: Esito }[] = [];
  for (const b of g.persone.values()) {
    const e = confronta(g, a, b, posto);
    if (e && e.punteggio >= MINIMO) out.push({ persona: b, esito: e });
  }
  out.sort((x, y) => y.esito.punteggio - x.esito.punteggio);
  return out.slice(0, limite);
}

export function ipotesiDa(p: Persona): Ipotesi {
  return {
    id: p.id, nome: p.nome, cognome: p.cognome, sesso: p.sesso, nascita: p.nascita, nascita_q: p.nascita_q,
    morte: p.morte, morte_q: p.morte_q, nascita_luogo: p.nascita_luogo, padre_id: p.padre_id, madre_id: p.madre_id,
  };
}

export type Coppia = { a: Persona; b: Persona; esito: Esito };

/**
 * Tutti i possibili doppioni dell'albero. Per non confrontare tutti con tutti, si raggruppa per
 * (cognome ridotto, primo nome) e si confronta solo dentro ogni gruppo.
 */
export function tuttiIDoppioni(g: Grafo, soglia = MINIMO): Coppia[] {
  const gruppi = new Map<string, Persona[]>();
  for (const p of g.persone.values()) {
    const n = formeNome(p.nome)[0];
    if (!n) continue;
    const chiavi = new Set<string>();
    const c = chiaveCognome(p.cognome);
    chiavi.add(`${c}|${n}`);
    // le donne anche col cognome dei mariti
    if (p.sesso !== 'M') for (const { coniuge } of g.coniugi(p)) chiavi.add(`${chiaveCognome(coniuge.cognome)}|${n}`);
    for (const k of chiavi) {
      const l = gruppi.get(k) || [];
      l.push(p);
      gruppi.set(k, l);
    }
  }
  const viste = new Set<string>();
  const out: Coppia[] = [];
  for (const l of gruppi.values()) {
    if (l.length < 2) continue;
    for (let i = 0; i < l.length; i++) {
      for (let j = i + 1; j < l.length; j++) {
        const k = coppia(l[i].id, l[j].id);
        if (viste.has(k)) continue;
        viste.add(k);
        if (g.decisioni.has(k)) continue;
        const e = confronta(g, ipotesiDa(l[i]), l[j]);
        if (e && e.punteggio >= soglia) out.push({ a: l[i], b: l[j], esito: e });
      }
    }
  }
  out.sort((x, y) => y.esito.punteggio - x.esito.punteggio);
  return out;
}

/** Testo che descrive una persona e i suoi parenti stretti: lo legge l'IA. */
export function descriviPerIA(g: Grafo, p: Persona): string {
  const r: string[] = [];
  const d = (x: Persona) => `${nomeCompleto(x)}${x.sesso ? ` (${x.sesso})` : ''}${x.nascita ? `, nato/a ${x.nascita_q ? x.nascita_q + ' ' : ''}${x.nascita}` : ''}${x.nascita_luogo ? ` a ${x.nascita_luogo}` : ''}${x.morte ? `, morto/a ${x.morte_q ? x.morte_q + ' ' : ''}${x.morte}` : ''}${x.morte_luogo ? ` a ${x.morte_luogo}` : ''}${x.mestiere ? `, ${x.mestiere}` : ''}`;
  r.push(`Persona: ${d(p)}`);
  if (p.note) r.push(`Note: ${p.note.slice(0, 400)}`);
  if (p.fonti) r.push(`Fonti: ${p.fonti.slice(0, 300)}`);
  const pa = g.padre(p), ma = g.madre(p);
  if (pa) r.push(`Padre: ${d(pa)}${g.padre(pa) ? ` (figlio di ${nomeCompleto(g.padre(pa))})` : ''}`);
  if (ma) r.push(`Madre: ${d(ma)}`);
  for (const { coniuge, unione } of g.coniugi(p)) r.push(`Coniuge: ${d(coniuge)}${unione.data ? `, sposati ${unione.data}` : ''}`);
  const f = g.figli(p);
  if (f.length) r.push(`Figli: ${f.map(d).join('; ')}`);
  const fr = g.fratelli(p);
  if (fr.pieni.length || fr.mezzi.length) r.push(`Fratelli/sorelle: ${[...fr.pieni, ...fr.mezzi].map(d).join('; ')}`);
  return r.join('\n');
}
