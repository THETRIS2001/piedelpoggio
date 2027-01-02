// Il grafo delle parentele, costruito dai dati: chi è figlio di chi, chi è sposato con chi.
// Usato nel browser per tutte le viste e sul server per il riepilogo.

import { limitiAnni, annoProbabile, mortoPrima, vivoNoto } from './diverse';
import type { Persona, Unione, Media, Tag, Decisione, Dataset } from './tipi';
import { anno, ANNO_OGGI, leggiData, scriviData, MESI } from './date';
import { testoRicerca } from './nomi';

export class Grafo {
  persone = new Map<string, Persona>();
  unioniDi = new Map<string, Unione[]>();
  figliDi = new Map<string, Persona[]>();
  unioni: Unione[] = [];
  media = new Map<string, Media>();
  mediaDi = new Map<string, Media[]>();
  personeInMedia = new Map<string, string[]>();
  decisioni = new Set<string>();
  unite: Record<string, string> = {};
  ricerca = new Map<string, string>();
  v = 0;

  constructor(d: Partial<Dataset>) {
    this.v = d.v || 0;
    this.unite = d.unite || {};
    for (const p of d.persone || []) if (!p.eliminato) this.persone.set(p.id, p);
    for (const p of this.persone.values()) {
      for (const gid of [p.padre_id, p.madre_id]) {
        if (gid && this.persone.has(gid)) {
          const l = this.figliDi.get(gid) || [];
          l.push(p);
          this.figliDi.set(gid, l);
        }
      }
      this.ricerca.set(p.id, testoRicerca(p.nome, p.cognome));
    }
    for (const l of this.figliDi.values()) l.sort(perNascita);
    for (const u of d.unioni || []) {
      if (u.eliminato) continue;
      if (!u.a_id || !u.b_id || !this.persone.has(u.a_id) || !this.persone.has(u.b_id)) continue;
      this.unioni.push(u);
      for (const id of [u.a_id, u.b_id]) {
        const l = this.unioniDi.get(id) || [];
        l.push(u);
        this.unioniDi.set(id, l);
      }
    }
    for (const l of this.unioniDi.values()) l.sort((x, y) => (anno(x.data) ?? 9999) - (anno(y.data) ?? 9999));
    for (const m of d.media || []) if (!m.eliminato) this.media.set(m.id, m);
    for (const t of (d.tag || []) as Tag[]) {
      if (t.eliminato) continue;
      const m = this.media.get(t.media_id);
      if (!m || !this.persone.has(t.persona_id)) continue;
      const l = this.mediaDi.get(t.persona_id) || [];
      l.push(m);
      this.mediaDi.set(t.persona_id, l);
      const lp = this.personeInMedia.get(t.media_id) || [];
      lp.push(t.persona_id);
      this.personeInMedia.set(t.media_id, lp);
    }
    for (const x of (d.decisioni || []) as Decisione[]) if (!x.eliminato) this.decisioni.add(coppia(x.a_id, x.b_id));
  }

  get(id: string | null | undefined): Persona | undefined {
    if (!id) return undefined;
    return this.persone.get(id);
  }
  padre(p: Persona) { return this.get(p.padre_id); }
  madre(p: Persona) { return this.get(p.madre_id); }
  genitori(p: Persona): Persona[] { return [this.padre(p), this.madre(p)].filter(Boolean) as Persona[]; }
  figli(p: Persona): Persona[] { return this.figliDi.get(p.id) || []; }
  /** Dal più grande al più piccolo secondo l'anno che si legge (anche «intorno al»); in fondo chi non ha nemmeno la stima. */
  inOrdine(l: Persona[]): Persona[] {
    const k = new Map(l.map((p) => [p.id, this.annoMostrato(p) ?? 9999]));
    return [...l].sort((a, b) => k.get(a.id)! - k.get(b.id)! || perNascita(a, b));
  }
  coniugi(p: Persona): { coniuge: Persona; unione: Unione }[] {
    return (this.unioniDi.get(p.id) || []).map((u) => ({ coniuge: this.get(u.a_id === p.id ? u.b_id : u.a_id)!, unione: u }));
  }
  /** Fratelli pieni (stessi due genitori) e per parte di un solo genitore. */
  fratelli(p: Persona): { pieni: Persona[]; mezzi: Persona[] } {
    const visti = new Set<string>([p.id]);
    const pieni: Persona[] = [], mezzi: Persona[] = [];
    for (const g of this.genitori(p)) {
      for (const f of this.figli(g)) {
        if (visti.has(f.id)) continue;
        visti.add(f.id);
        const stessoPadre = !!p.padre_id && f.padre_id === p.padre_id;
        const stessaMadre = !!p.madre_id && f.madre_id === p.madre_id;
        const entrambi = (!p.padre_id || stessoPadre) && (!p.madre_id || stessaMadre) && (stessoPadre || stessaMadre);
        const altroGenitoreDiverso = (p.padre_id && f.padre_id && f.padre_id !== p.padre_id) || (p.madre_id && f.madre_id && f.madre_id !== p.madre_id);
        (entrambi && !altroGenitoreDiverso ? pieni : mezzi).push(f);
      }
    }
    return { pieni: this.inOrdine(pieni), mezzi: this.inOrdine(mezzi) };
  }
  /** Figli raggruppati per l'altro genitore (le famiglie di una persona). */
  famiglie(p: Persona): { altro: Persona | null; unione: Unione | null; figli: Persona[] }[] {
    const out = new Map<string, { altro: Persona | null; unione: Unione | null; figli: Persona[] }>();
    for (const { coniuge, unione } of this.coniugi(p)) out.set(coniuge.id, { altro: coniuge, unione, figli: [] });
    for (const f of this.inOrdine(this.figli(p))) {
      const altroId = f.padre_id === p.id ? f.madre_id : f.padre_id;
      const altro = this.get(altroId) || null;
      const k = altro ? altro.id : '';
      if (!out.has(k)) out.set(k, { altro, unione: null, figli: [] });
      out.get(k)!.figli.push(f);
    }
    return [...out.values()];
  }
  /** Antenati con la distanza minima (1 = genitore). */
  antenati(id: string, maxGen = 99): Map<string, number> {
    const dist = new Map<string, number>();
    let livello = [id];
    for (let g = 1; g <= maxGen && livello.length; g++) {
      const prossimo: string[] = [];
      for (const x of livello) {
        const p = this.get(x);
        if (!p) continue;
        for (const gid of [p.padre_id, p.madre_id]) {
          if (gid && this.persone.has(gid) && !dist.has(gid) && gid !== id) {
            dist.set(gid, g);
            prossimo.push(gid);
          }
        }
      }
      livello = prossimo;
    }
    return dist;
  }
  discendenti(id: string, maxGen = 99): Map<string, number> {
    const dist = new Map<string, number>();
    let livello = [id];
    for (let g = 1; g <= maxGen && livello.length; g++) {
      const prossimo: string[] = [];
      for (const x of livello) {
        for (const f of this.figliDi.get(x) || []) {
          if (!dist.has(f.id) && f.id !== id) { dist.set(f.id, g); prossimo.push(f.id); }
        }
      }
      livello = prossimo;
    }
    return dist;
  }
  èAntenato(a: string, di: string): boolean {
    return this.antenati(di).has(a);
  }

  /** Anno di nascita: quello scritto, oppure (stimato=true) dedotto da genitori, figli, coniugi o morte. */
  annoNascita(p: Persona, stimato = false): number | null {
    const a = anno(p.nascita);
    if (a != null || !stimato) return a;
    return this.stima(p);
  }
  /** L'anno di nascita che si legge nei riquadri: quello scritto o la stima «intorno al». */
  annoMostrato(p: Persona): number | null {
    return anno(p.nascita) ?? annoProbabile(this, p);
  }
  private stime = new Map<string, number | null>();
  stima(p: Persona): number | null {
    if (this.stime.has(p.id)) return this.stime.get(p.id)!;
    // la stessa stima che si legge nella scheda; se non c'è, dai genitori, dal coniuge o dalla morte. Sempre dentro i limiti certi
    let r = annoProbabile(this, p);
    if (r == null) {
      const genitori = this.genitori(p).map((g) => anno(g.nascita)).filter((x): x is number => x != null);
      const coniugi = this.coniugi(p).map((c) => anno(c.coniuge.nascita)).filter((x): x is number => x != null);
      if (genitori.length) r = Math.max(...genitori) + 28;
      else if (coniugi.length) r = coniugi[0];
      else if (anno(p.morte) != null) r = anno(p.morte)! - 60;
    }
    if (r != null) {
      const l = limitiAnni(this, p);
      if (l.natoDopo != null && r <= l.natoDopo) r = l.natoDopo + 1;
      if (l.natoPrima != null && r >= l.natoPrima) r = l.natoPrima - 1;
    }
    this.stime.set(p.id, r);
    return r;
  }

  /** true vivo, false morto, null non si sa. */
  vivo(p: Persona): boolean | null {
    if (p.morte || p.vivo === 'no') return false;
    if (p.vivo === 'si') return true;
    const a = this.annoNascita(p, true);
    if (a != null && a < ANNO_OGGI - 105) return false;
    return null;
  }

  /**
   * Cerca per nome e cognome. Un numero di 2-4 cifre è un anno: vale se è l'anno di nascita o di morte (conta solo
   * l'anno, mai il giorno o il mese; basta l'inizio, 200 trova il 2001). I filtri della ricerca avanzata (anni di nascita e di morte, padre, madre, coniuge)
   * tengono solo chi li rispetta; con i soli filtri si elencano le persone che li rispettano.
   */
  cerca(q: string, limite = 50, filtri?: FiltriRicerca): Persona[] {
    return this.trova(q, filtri).slice(0, limite);
  }

  /** Tutte le persone che rispettano la ricerca (senza limite), le migliori per prime. */
  trova(q: string, filtri?: FiltriRicerca, tuttiSeVuoto = false): Persona[] {
    const k = leggiQ(q);
    if (!k.t.length && !k.anni.length && !filtriAttivi(filtri) && !tuttiSeVuoto) return [];
    const fp = filtri ? preparaFiltri(filtri) : null;
    const out: { p: Persona; s: number }[] = [];
    for (const p of this.persone.values()) {
      if (filtri && !this.rispetta(p, filtri, fp!)) continue;
      const s = this.punti(p, k);
      if (s >= 0) out.push({ p, s });
    }
    const posto = new Map(this.inOrdine(out.map((x) => x.p)).map((p, i) => [p.id, i]));
    return out.sort((a, b) => b.s - a.s || posto.get(a.p.id)! - posto.get(b.p.id)!).map((x) => x.p);
  }

  /** Quanto la persona corrisponde a quanto scritto (parole che cominciano così, anni di nascita o morte che cominciano così); −1 se non corrisponde. */
  private punti(p: Persona, k: QLetta): number {
    const parole = (this.ricerca.get(p.id) || '').split(' ');
    let s = 0;
    for (const w of k.t) {
      const i = parole.findIndex((pw) => pw.startsWith(w));
      if (i < 0) return -1;
      s += parole[i] === w ? 2 : 1;
    }
    // ogni anno cercato deve essere l'anno di nascita o di morte, anche solo l'inizio (200 trova il 2001), come per i nomi
    for (const n of k.anni) {
      if (String(anno(p.nascita) ?? '').startsWith(n) || String(anno(p.morte) ?? '').startsWith(n)) s += 1;
      else if (!p.nascita && String(this.annoMostrato(p) ?? '').startsWith(n)) s += 0.5; // si legge «intorno al»: dopo chi ha la data scritta
      else return -1;
    }
    return s;
  }

  /** Vero se la persona corrisponde a quanto scritto (come nella ricerca per nome); con un testo vuoto, sempre. */
  combacia(p: Persona, q: string): boolean {
    const k = leggiQ(q);
    return (!k.t.length && !k.anni.length) || this.punti(p, k) >= 0;
  }

  /** Vero se la persona rispetta i filtri. Per la nascita vale l'anno che si legge, anche «intorno al»; chi non ha l'anno, se c'è un limite su quella data, non passa. */
  private rispetta(p: Persona, f: FiltriRicerca, fp: FiltriPronti): boolean {
    if (!negliAnni(p.nascita || String((f.nascitaDa ?? f.nascitaA) != null ? this.annoMostrato(p) ?? '' : ''), f.nascitaDa, f.nascitaA) || !negliAnni(p.morte, f.morteDa, f.morteA)) return false;
    if (f.padre && p.padre_id !== f.padre) return false;
    if (f.madre && p.madre_id !== f.madre) return false;
    if (f.coniuge && !this.coniugi(p).some((x) => x.coniuge.id === f.coniuge)) return false;
    // scritto ma non scelto: il padre, la madre o un coniuge deve corrispondere a quanto scritto
    if (fp.padre) { const x = p.padre_id ? this.persone.get(p.padre_id) : null; if (!x || this.punti(x, fp.padre) < 0) return false; }
    if (fp.madre) { const x = p.madre_id ? this.persone.get(p.madre_id) : null; if (!x || this.punti(x, fp.madre) < 0) return false; }
    if (fp.coniuge && !this.coniugi(p).some((x) => this.punti(x.coniuge, fp.coniuge!) >= 0)) return false;
    return true;
  }

  /**
   * Chi si può scegliere come padre, madre o coniuge nella ricerca avanzata: solo chi lo è di qualcuno che rispetta già
   * il nome scritto e tutti gli altri filtri (quello che si sta scegliendo non conta, così si può cambiare). Con quante
   * persone trovate ha ognuno. Mette sempre anche la scelta già fatta.
   */
  opzioni(campo: 'padre' | 'madre' | 'coniuge', q: string, filtri: FiltriRicerca): { p: Persona; n: number }[] {
    const altri: FiltriRicerca = { ...filtri, [campo]: null, [campo + 'Testo']: null };
    const conta = new Map<string, number>();
    for (const p of this.trova(q, altri, true)) {
      const ids = campo === 'coniuge' ? this.coniugi(p).map((x) => x.coniuge.id) : [campo === 'padre' ? p.padre_id : p.madre_id];
      for (const id of ids) if (id && this.persone.has(id)) conta.set(id, (conta.get(id) || 0) + 1);
    }
    const scelta = filtri[campo];
    if (scelta && this.persone.has(scelta) && !conta.has(scelta)) conta.set(scelta, 0);
    return [...conta].map(([id, n]) => ({ p: this.persone.get(id)!, n }))
      .sort((x, y) => Number(!x.p.cognome) - Number(!y.p.cognome) || (x.p.cognome || '').localeCompare(y.p.cognome || '', 'it') || (x.p.nome || '').localeCompare(y.p.nome || '', 'it') || perNascita(x.p, y.p));
  }
}

/** I filtri della ricerca avanzata: gli anni (compresi) tra cui deve cadere la nascita e la morte, e i parenti stretti (id). Vuoto = nessun limite. */
export type FiltriRicerca = {
  nascitaDa?: number | null; nascitaA?: number | null; morteDa?: number | null; morteA?: number | null;
  padre?: string | null; madre?: string | null; coniuge?: string | null;
  /** quello che è scritto nelle caselle senza aver scelto nessuno: vale come la ricerca per nome (e anni) */
  padreTesto?: string | null; madreTesto?: string | null; coniugeTesto?: string | null;
};

type QLetta = { t: string[]; anni: string[] };
type FiltriPronti = { padre: QLetta | null; madre: QLetta | null; coniuge: QLetta | null };

/** Quanto scritto in una ricerca: le parole (senza accenti e maiuscole) e gli anni (2-4 cifre; una data intera vale solo per l'anno). */
function leggiQ(q: string): QLetta {
  const testo0 = String(q || '').replace(/\d{1,2}[/.-]\d{1,2}[/.-](\d{3,4})/g, ' $1 ');
  const anni = (testo0.match(/\d+/g) || []).filter((x) => x.length >= 2 && x.length <= 4);
  const t = testoRicerca(testo0.replace(/\d+/g, ' '), '').split(' ').filter(Boolean);
  return { t, anni };
}

/** Vero se nel testo c'è qualcosa che la ricerca può usare (una parola o un anno). */
export function testoUtile(q: string | null | undefined): boolean {
  const k = leggiQ(q || '');
  return k.t.length > 0 || k.anni.length > 0;
}

function preparaFiltri(f: FiltriRicerca): FiltriPronti {
  const l = (t?: string | null) => (testoUtile(t) ? leggiQ(t!) : null);
  return { padre: l(f.padreTesto), madre: l(f.madreTesto), coniuge: l(f.coniugeTesto) };
}

export function filtriAttivi(f?: FiltriRicerca): boolean {
  return !!f && [f.nascitaDa, f.nascitaA, f.morteDa, f.morteA, f.padre, f.madre, f.coniuge].some((x) => x != null && x !== '')
    || !!f && [f.padreTesto, f.madreTesto, f.coniugeTesto].some((x) => testoUtile(x));
}

function negliAnni(data: string, da?: number | null, a?: number | null): boolean {
  if (da == null && a == null) return true;
  const y = anno(data);
  return y != null && (da == null || y >= da) && (a == null || y <= a);
}

export function coppia(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

export function perNascita(a: Persona, b: Persona): number {
  const x = anno(a.nascita), y = anno(b.nascita);
  if (x == null && y == null) return (a.nome || '').localeCompare(b.nome || '');
  if (x == null) return 1;
  if (y == null) return -1;
  return x - y || String(a.nascita).localeCompare(String(b.nascita));
}

export function nomeCompleto(p: Persona | null | undefined): string {
  if (!p) return '';
  return `${p.nome || ''} ${p.cognome || ''}`.replace(/\s+/g, ' ').trim() || 'Senza nome';
}

/** Nome e cognome per i disegni dell'albero: la parte che non si conosce è un trattino («– Rossi», «Lucia –»). */
export function partiNome(p: Persona): string[] {
  const n = (p.nome || '').trim(), c = (p.cognome || '').trim();
  return n || c ? [n || '–', c || '–'] : ['Senza nome'];
}

export function nomeAlbero(p: Persona): string {
  return partiNome(p).join(' ');
}

/** "1823 – 1890", "nato nel 1823", "morta nel 1890", con "circa" se incerte. Mai abbreviazioni. */
export function anni(p: Persona, g?: Grafo): string {
  const n = anno(p.nascita), m = anno(p.morte);
  const q = (x?: string | null) => (x === 'circa' ? 'circa ' : x === 'prima' ? 'prima del ' : x === 'dopo' ? 'dopo il ' : '');
  const F = p.sesso === 'F';
  // morte: quella scritta; se manca (o è un «prima del» molto largo) l'ultimo anno in cui era ancora vivo, altrimenti il limite
  // dei 110 anni; «?» a chi non ha nemmeno quello, tranne chi si sa che è vivo
  const entro = g ? mortoPrima(g, p) : null;
  let morte = m != null ? q(p.morte_q) + m : '';
  if (g && (entro != null || (m == null && p.vivo === 'no'))) {
    const dopo = vivoNoto(g, p);
    morte = dopo != null ? `dopo il ${dopo}` : entro != null ? `prima del ${entro}` : '?';
  } else if (g && m == null && g.vivo(p) !== true) morte = '?';
  // nascita: quella scritta; se manca, la stima («intorno al», mai «circa» che viene da un atto), altrimenti il limite certo
  let nascita = n != null ? q(p.nascita_q) + n : '';
  const stima = n == null && g ? annoProbabile(g, p) : null;
  if (stima != null) nascita = `intorno al ${stima}`;
  else if (n == null && g) {
    const l = limitiAnni(g, p), fine = entro ?? m;
    if (l.natoPrima != null && (fine == null || l.natoPrima < fine)) nascita = `prima del ${l.natoPrima}`;
    else if (l.natoDopo != null) nascita = `dopo il ${l.natoDopo}`;
  }
  // sempre tutte e due quando si sanno: prima la nascita, poi la morte
  if (nascita && morte) return `${nascita} – ${morte}`;
  if (nascita) return `${F ? 'nata' : 'nato'} ${/^\d/.test(nascita) ? 'nel ' : ''}${nascita}`;
  if (morte && morte !== '?') return `${F ? 'morta' : 'morto'} ${/^\d/.test(morte) ? 'nel ' : ''}${morte}`;
  return '';
}

/**
 * Le date nei riquadri e negli elenchi. Una riga se sono scritte tutte e due («1850 – 1921»), altrimenti due righe a parole:
 * la nascita con la stima e gli estremi certi («nato intorno al 1775 (1737–1790)»), la morte tra l'ultimo anno in cui era
 * ancora in vita e quello oltre il quale non può essere («morto tra il 1816 e il 1895»). La morte c'è sempre: se non si sa è
 * un «?» («1930 – ?», o «morte: ?» nella seconda riga), se no gli estremi tra parentesi sembrano nascita e morte; per
 * lo stesso motivo a chi è vivo si scrive «vivente».
 */
export function righeDate(p: Persona, g: Grafo): string[] {
  const n = anno(p.nascita), m = anno(p.morte), o = p.sesso === 'F' ? 'a' : 'o';
  const esatta = (a: number, q?: string | null) => (q === 'circa' ? `circa ${a}` : q === 'prima' ? `prima del ${a}` : q === 'dopo' ? `dopo il ${a}` : `nel ${a}`);
  const tra = (da: number, a: number) => (da === a ? `nel ${a}` : `tra il ${da} e il ${a}`);
  if (n != null && m != null && p.morte_q !== 'prima') return [anni(p, g)];
  const righe: string[] = [];
  if (n != null) righe.push(`nat${o} ${esatta(n, p.nascita_q)}`);
  else {
    const { natoDopo, natoPrima } = limitiAnni(g, p), stima = annoProbabile(g, p);
    const da = natoDopo != null ? natoDopo + 1 : null, a = natoPrima != null ? natoPrima - 1 : null;
    if (da != null && a != null) righe.push(`nat${o} ${stima == null || da === a ? tra(da, a) : `intorno al ${stima} (${da}–${a})`}`);
    else {
      const estremo = natoDopo != null ? `dopo il ${natoDopo}` : natoPrima != null ? `prima del ${natoPrima}` : '';
      if (stima != null) righe.push(`nat${o} intorno al ${stima}${estremo && ` (${estremo})`}`);
      else if (estremo) righe.push(`nat${o} ${estremo}`);
    }
  }
  if (m != null && p.morte_q !== 'prima') righe.push(`mort${o} ${esatta(m, p.morte_q)}`);
  else {
    const entro = mortoPrima(g, p), da = m != null || p.vivo === 'no' || g.vivo(p) === false ? vivoNoto(g, p) : null;
    const a = entro != null ? entro - 1 : m; // «prima del» scritto in un atto di quell'anno: può essere morto anche nei primi mesi
    if (da != null && a != null && da <= a) righe.push(`mort${o} ${tra(da, a)}`);
    else if (a != null) righe.push(n != null && a <= n ? `mort${o} entro il ${a}` : `mort${o} prima del ${entro ?? m}`);
    else if (da != null && p.vivo === 'no') righe.push(`mort${o} dopo il ${da}`);
    else if (p.vivo === 'no') righe.push(`decedut${o}`);
    else if (g.vivo(p) === true) righe.push('vivente');
    else if (n != null) return [anni(p, g)];
    else if (righe.length) righe.push('morte: ?');
  }
  return righe;
}

/** "nel 1850", "il 12 aprile 1850", "verso il 1850": la data come la si direbbe a voce. */
function quando(s: string, q: string): string {
  const d = leggiData(s);
  if (d.anno == null) return '';
  if (q === 'circa') return `verso il ${d.anno}`;
  if (q === 'prima' || q === 'dopo') return scriviData(s, q);
  if (d.giorno && d.mese) return `${d.giorno === 8 || d.giorno === 11 ? "l'" : 'il '}${d.giorno}${d.giorno === 1 ? '°' : ''} ${MESI[d.mese - 1]} ${d.anno}`;
  if (d.mese) return `nel ${MESI[d.mese - 1]} ${d.anno}`;
  return `nel ${d.anno}`;
}

/** Le frasi sulla nascita e sulla morte in cima alla scheda. */
export function frasiVita(p: Persona, g: Grafo): string[] {
  const F = p.sesso === 'F', vivo = g.vivo(p);
  const limiti = limitiAnni(g, p);
  // senza data di nascita si scrive il limite certo che danno i parenti
  const { natoDopo, natoPrima } = limiti;
  const dedotta = natoDopo != null && natoPrima != null ? (natoPrima - natoDopo === 2 ? `nel ${natoDopo + 1}` : `tra il ${natoDopo + 1} e il ${natoPrima - 1}`)
    : natoDopo != null ? `dopo il ${natoDopo}` : natoPrima != null ? `prima del ${natoPrima}` : '';
  const probabile = annoProbabile(g, p);
  const nasc = quando(p.nascita, p.nascita_q) || (dedotta && `${dedotta}${probabile ? `, probabilmente intorno al ${probabile}` : ''} (si ricava dalle altre date)`);
  const mort = quando(p.morte, p.morte_q);
  const frasi: string[] = [];
  if (nasc || p.nascita_luogo) frasi.push(`${F ? 'Nata' : 'Nato'}${p.nascita_luogo ? ` a ${p.nascita_luogo}` : ''}${nasc ? ' ' + nasc : ''}.`);
  // il primo anno in cui può essere morto: le ultime nozze o l'ultimo figlio (per chi è morto, e non si sa bene quando)
  const da = vivo === false ? vivoNoto(g, p) : null;
  // senza data di morte, o con un «prima del» più largo: oltre i 110 anni non si arriva
  const entro = mortoPrima(g, p);
  // «ancora in vita» solo se quell'anno era nato di sicuro; se no è soltanto il primo anno possibile della morte
  const eraNato = !!p.nascita || (natoPrima != null && da != null && natoPrima - 1 <= da);
  if (da != null && entro == null && eraNato) frasi.push(`Ancora in vita nel ${da}.`);
  const morto = entro != null ? (da != null && da < entro - 1 ? `tra il ${da} e il ${entro - 1} (si ricava dalle altre date e dal limite dei 110 anni)` : `prima del ${entro} (calcolato: oltre i 110 anni non si arriva)`)
    : da != null && !eraNato ? (mort ? `${mort}, ma non prima del ${da}` : `dopo il ${da}`) : mort;
  if (morto || p.morte_luogo) frasi.push(`${F ? 'Morta' : 'Morto'}${p.morte_luogo ? ` a ${p.morte_luogo}` : ''}${morto ? ' ' + morto : ''}.`);
  else if (vivo === true) frasi.push('Vivente.');
  else if (p.vivo === 'no') frasi.push(`${F ? 'Deceduta' : 'Deceduto'}, non si sa quando.`);
  else if (frasi.length) frasi.push('Morte: ?');
  return frasi;
}

/** Quante generazioni di antenati ci sono davvero sopra una persona (0 se nessuno). */
export function generazioniSopra(g: Grafo, id: string): number {
  let m = 0;
  for (const d of g.antenati(id).values()) m = Math.max(m, d);
  return m;
}
/** Quante generazioni di discendenti ci sono davvero sotto una persona (0 se nessuno). */
export function generazioniSotto(g: Grafo, id: string): number {
  let m = 0;
  for (const d of g.discendenti(id).values()) m = Math.max(m, d);
  return m;
}

/** "figlio di Pietro e Maria" / "figlia di Pietro". */
export function figlioDi(g: Grafo, p: Persona): string {
  const pa = g.padre(p), ma = g.madre(p);
  if (!pa && !ma) return '';
  const f = p.sesso === 'F' ? 'figlia' : 'figlio';
  if (pa && ma) return `${f} di ${pa.nome || '?'} e ${ma.nome || '?'} ${ma.cognome || ''}`.trim();
  return `${f} di ${nomeCompleto(pa || ma)}`;
}

/** Gli alberi separati: gruppi di persone legate tra loro da genitori, figli o matrimoni, senza nessun legame con gli altri gruppi. Dal più grande. */
export function alberiSeparati(g: Grafo): string[][] {
  const visti = new Set<string>();
  const gruppi: string[][] = [];
  for (const id of g.persone.keys()) {
    if (visti.has(id)) continue;
    const gruppo: string[] = [];
    const coda = [id];
    visti.add(id);
    while (coda.length) {
      const x = coda.pop()!;
      gruppo.push(x);
      const p = g.get(x)!;
      const vicini = [p.padre_id, p.madre_id, ...g.figli(p).map((f) => f.id), ...g.coniugi(p).map((c) => c.coniuge.id)];
      for (const y of vicini) if (y && g.persone.has(y) && !visti.has(y)) { visti.add(y); coda.push(y); }
    }
    gruppi.push(gruppo);
  }
  return gruppi.sort((a, b) => b.length - a.length);
}
