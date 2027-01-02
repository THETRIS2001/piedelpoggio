// L'albero a cerchio: lo stesso disegno a righe di intero-disegno.ts, con ogni riga chiusa ad anello.
// Al centro i più vecchi, verso il bordo i più giovani, come gli anelli di un tronco. Nel ramo di una sola persona al centro
// sta lei: gli antenati si aprono sopra, i discendenti sotto.
// Persone, ordine da sinistra a destra, colori delle famiglie e generazioni sono quelli del disegno a righe: qui cambia
// solo la posizione, quindi si fa in un attimo anche per tutto il paese.
// Pochi parenti: gli stessi riquadri dell'altro albero. Molti: un punto per persona, con il nome scritto lungo il raggio.

import { partiNome, anni, type Grafo } from '../../lib/albero/grafo';
import { larghezza, cella, PAD, type Curva, type Nodo, type Tondo } from './disegno';
import { INCHIOSTRI, scartiNozze, type DisegnoIntero } from './intero-disegno';

const TAU = Math.PI * 2;
/** Da quante persone in su ogni nome sta su una riga sola (se no il cerchio diventa enorme). */
const TANTI = 400;
/** Fino a quante persone si prova anche con i riquadri. */
const POCHI = 160;

/** Un posto su un anello: una persona, oppure il passaggio di una linea che scavalca una generazione. */
type Posto = { id: string | null; x: number; w: number; h: number; a: number; fam: string };
type Fam = { par: string[]; figli: string[]; c: string; corsia: number };
/** Una linea che cambia direzione tra due anelli: da `sx` a `dx`, sulla corsia assegnata. */
type Voce = { sx: number; dx: number; corsia: number };
type Etichetta = { righe: Tondo['righe']; lungo: number; alto: number };

const fatti = new WeakMap<DisegnoIntero, { g: Grafo; k: string; d: DisegnoIntero }[]>();

/** Il disegno `d` a cerchio. `persona`: chi sta al centro (solo per il suo ramo: antenati e discendenti diretti). */
export function cerchioDi(g: Grafo, d: DisegnoIntero, persona: string | null = null): DisegnoIntero {
  const k = persona ?? '', gia = fatti.get(d) ?? [];
  const c = gia.find((x) => x.g === g && x.k === k);
  if (c) return c.d;
  const scritte = disponi(g, d, persona, false);
  let out = scritte.d;
  if (d.nodi.length <= POCHI) {
    // vince il modo che si legge meglio quando il cerchio è tutto nello schermo
    const riquadri = disponi(g, d, persona, true);
    if (17 / riquadri.raggio > (15 / scritte.raggio) * 0.92) out = riquadri.d;
  }
  fatti.set(d, [...gia.filter((x) => x.g === g), { g, k, d: out }]);
  return out;
}

/**
 * Il disegno a righe di un albero enorme, stretto quanto si può per stare su un foglio solo: una generazione per riga, i più
 * vecchi in alto, un punto per persona con il nome in verticale. È il cerchio di sopra, aperto e steso.
 */
export function strisciaDi(g: Grafo, d: DisegnoIntero): DisegnoIntero {
  return disponi(g, d, null, false, true).d;
}

type RigaCella = ReturnType<typeof cella>['righe'][number];
/** Quanto è larga ogni lettera di una scritta (la somma è la larghezza vera della scritta). */
function lettereDi(r: RigaCella): { t: string; w: number }[] {
  const l = [...(r.cls === 'nm' ? r.t.toUpperCase() : r.t)].map((t) => ({ t, w: t === ' ' ? larghezza('n n', r.cls) - larghezza('nn', r.cls) : larghezza(t, r.cls) - 1 }));
  const k = (larghezza(r.t, r.cls) - 1) / (l.reduce((s, x) => s + x.w, 0) || 1);
  return l.map((x) => ({ t: x.t, w: x.w * k }));
}
/** Il riquadro di una persona piegato lungo l'anello: `t` l'angolo, `r` il raggio, `w` quanto è lungo sull'anello, `h` quanto è alto, `gira` se si legge dall'altra parte. */
function piega(righe: RigaCella[], t: number, r: number, w: number, h: number, gira: boolean): Curva {
  const P = (a: number, q: number) => `${num(q * Math.cos(a))},${num(q * Math.sin(a))}`;
  const m = w / 2 / r, fuori = r + h / 2, dentro = r - h / 2;
  const verso = gira ? -1 : 1;
  const lettere: Curva['lettere'] = [];
  for (const riga of righe) {
    const q = gira ? dentro + riga.y : fuori - riga.y;
    let lungo = 0;
    for (const l of lettereDi(riga)) {
      const a = t - verso * ((w / 2 - PAD) / r - (lungo + l.w / 2) / q), ang = a + (verso * Math.PI) / 2;
      lettere.push({ t: l.t, cls: riga.cls, x: q * Math.cos(a) - (l.w / 2) * Math.cos(ang), y: q * Math.sin(a) - (l.w / 2) * Math.sin(ang), ang, w: l.w });
      lungo += l.w;
    }
  }
  return { d: `M${P(t - m, fuori)}A${num(fuori)} ${num(fuori)} 0 0 1 ${P(t + m, fuori)}L${P(t + m, dentro)}A${num(dentro)} ${num(dentro)} 0 0 0 ${P(t - m, dentro)}Z`, lettere };
}

/** Le posizioni più vicine possibile a quelle volute, con almeno `min[i]` tra una e la seguente, dentro 0…`span`. */
function distanzia(vuole: number[], min: number[], span: number): number[] {
  const n = vuole.length, prima = [0];
  for (let i = 1; i < n; i++) prima.push(prima[i - 1] + min[i - 1]);
  // regressione isotona: gruppi di vicini che si toccano si spostano insieme
  const val: number[] = [], quanti: number[] = [];
  for (let i = 0; i < n; i++) {
    let v = vuole[i] - prima[i], q = 1;
    while (val.length && val[val.length - 1] > v) { const w = quanti.pop()!; v = (v * q + val.pop()! * w) / (q + w); q += w; }
    val.push(v); quanti.push(q);
  }
  const alto = Math.max(0, span - (prima[n - 1] ?? 0));
  const out: number[] = [];
  val.forEach((v, j) => { for (let q = 0; q < quanti[j]; q++) out.push(Math.max(0, Math.min(alto, v)) + prima[out.length]); });
  return out;
}

const num = (x: number) => String(Math.round(x * 10) / 10);

function disponi(g: Grafo, d: DisegnoIntero, persona: string | null, celle: boolean, steso = false): { d: DisegnoIntero; raggio: number } {
  const una = steso || d.nodi.length > TANTI;          // una riga sola per persona
  const PASSO = una ? 17 : 34;                // spazio tra due nomi vicini
  const PUNTO = una ? 5 : 6.5;                // raggio del punto
  const CORSIA = celle ? 11 : una ? 5 : 8;    // tra due linee parallele
  const nodi = d.nodi.filter((n): n is Nodo & { id: string } => !!n.id && !!n.p && n.id in d.riga);
  const nodo = new Map(nodi.map((n) => [n.id, n]));
  const W = (n: Nodo) => n.w ?? 120, H = (n: Nodo) => n.h ?? 60;
  const sposati = new Map<string, Set<string>>();
  for (const n of nodi) sposati.set(n.id, new Set(g.coniugi(n.p!).map((c) => c.coniuge.id).filter((x) => nodo.has(x))));

  // ------------------------------------------------------------ al centro
  const cima = Math.min(...nodi.map((n) => d.riga[n.id]));
  const base = persona && nodo.has(persona) ? d.riga[persona] : cima;
  const primi = nodi.filter((n) => d.riga[n.id] === base).sort((a, b) => a.x - b.x);
  // i capostipiti stanno al centro se sono una sola famiglia (una persona, una coppia, chi si è risposato)
  const centrale = !steso && (!!persona || (primi.length <= 3 && primi.every((n, i) => !i || primi.slice(0, i).some((m) => sposati.get(n.id)!.has(m.id)))));
  const mezzo = new Map<string, number>();    // la x di chi sta al centro
  /** Al centro, di quanto è sfalsata la linea di un matrimonio (chi ne ha due accanto). */
  const scartiCentro = scartiNozze(primi.map((n) => n.id), (a, b) => sposati.get(a)!.has(b), (x) => H(nodo.get(x)!));
  let raggioCentro = 0;                       // il cerchio che li contiene
  if (centrale) {
    const io = primi.findIndex((n) => n.id === persona);
    let x = 0;
    primi.forEach((n, i) => { if (i) x += 18; mezzo.set(n.id, x + W(n) / 2); x += W(n); });
    // nel punto esatto sta la persona scelta, o il trattino della coppia
    const sposta = io >= 0 ? mezzo.get(persona!)! : primi.length === 2 ? W(primi[0]) + 9 : x / 2;
    for (const [k, v] of mezzo) mezzo.set(k, v - sposta);
    for (const n of primi) raggioCentro = Math.max(raggioCentro, Math.hypot(Math.abs(mezzo.get(n.id)!) + W(n) / 2, H(n) / 2));
  }
  /** L'anello di una persona: 0 al centro, negativo dalla parte degli antenati. */
  const anello = (id: string) => d.riga[id] - base + (centrale ? 0 : 1);

  // ------------------------------------------------------------ le scritte
  const eti = new Map<string, Etichetta>();
  if (!celle) for (const n of nodi) {
    const nome = partiNome(n.p!), a = anni(n.p!, g), inizio = PUNTO + 5;
    const cn = una ? 13 : 15, ca = una ? 10.5 : 12;
    const ln = (nome.reduce((s, t) => s + larghezza(t, 'nm'), 0) + (nome.length - 1) * 3.6) * (cn / 17), la = a ? larghezza(a, 'an') * (ca / 13) : 0;
    const lungo = una ? ln + (a ? la + 5 : 0) : Math.max(ln, la);
    eti.set(n.id, {
      lungo: inizio + lungo, alto: PASSO - 2,
      righe: una
        ? [{ t: nome.join(' '), cls: 'nm', corpo: cn, x: inizio, y: 4.6, w: ln }, ...(a ? [{ t: a, cls: 'an' as const, corpo: ca, x: inizio + ln + 5, y: 4.2, w: la }] : [])]
        : [{ t: nome.join(' '), cls: 'nm', corpo: cn, x: inizio, y: a ? -1.5 : 5.2, w: ln }, ...(a ? [{ t: a, cls: 'an' as const, corpo: ca, x: inizio, y: 12.5, w: la }] : [])],
    });
  }

  // ------------------------------------------------------------ le famiglie
  const fams = new Map<string, Fam>();
  for (const n of nodi) {
    const par = [n.p!.padre_id, n.p!.madre_id].filter((x): x is string => !!x && nodo.has(x));
    if (!par.length) continue;
    // se i due genitori fossero su righe diverse conta il più vicino al figlio
    const r = Math.max(...par.map((x) => d.riga[x])), veri = par.filter((x) => d.riga[x] === r);
    if (d.riga[n.id] <= r) continue;
    const k = veri.join('|');
    let f = fams.get(k);
    if (!f) fams.set(k, (f = { par: veri, figli: [], c: d.coloreFiglio[n.id] ?? INCHIOSTRI[fams.size % INCHIOSTRI.length], corsia: 0 }));
    f.figli.push(n.id);
  }

  const conGenitori = new Set([...fams.values()].flatMap((f) => f.figli));
  const dove = new Map<string, { t: number; r: number; w: number; gira: boolean }>(); // l'angolo vero, il raggio, la larghezza e il verso della scritta
  const righeDi = new Map(celle ? nodi.map((n) => [n.id, cella(n.p!, g, n.coniuge).righe]) : []);
  const archi: DisegnoIntero['archi'] = [];
  const lineaFiglio: Record<string, string> = {}, coloreFiglio: Record<string, string> = {}, nozze: Record<string, string> = {};
  const anelliGuida: string[] = [];
  let raggio = 0;

  const famiglieDi = new Map<string, Fam[]>();
  for (const f of fams.values()) for (const p of f.par) famiglieDi.set(p, [...(famiglieDi.get(p) ?? []), f]);
  /**
   * Se da una parte ci sono solo i discendenti di chi sta al centro con i loro coniugi (o solo i suoi antenati), ogni ramo ha
   * il suo spicchio: i genitori stanno in mezzo ai figli e nessuna linea ne incrocia un'altra. Se no torna null e vale l'ordine
   * del disegno a righe.
   */
  const spicchi = (su: boolean, miei: Nodo[]): { x: Map<string, number>; quanti: number } | null => {
    if (!centrale || d.nodi.length > TANTI) return null;
    const x = new Map<string, number>(), visti = new Set<string>(mezzo.keys());
    let quanti = 0;
    /** Genitori (o figli) non ancora sistemati, da sinistra a destra. */
    const prossimi = (di: string[]) => {
      const l = su ? di.flatMap((k) => [nodo.get(k)!.p!.padre_id, nodo.get(k)!.p!.madre_id])
        // chi si è risposato: prima tutti i figli di un matrimonio, poi quelli dell'altro
        : [...new Set(di.flatMap((k) => famiglieDi.get(k) ?? []))].map((f) => f.figli.slice().sort((a, b) => nodo.get(a)!.x - nodo.get(b)!.x))
          .sort((a, b) => nodo.get(a[0])!.x - nodo.get(b[0])!.x).flat();
      return l.filter((k): k is string => !!k && nodo.has(k) && !visti.has(k));
    };
    const giro = (id: string): number => {
      const nuovi = prossimi([id]);
      nuovi.forEach((k) => visti.add(k));
      const xs = nuovi.map(giro), v = xs.length ? (xs[0] + xs[xs.length - 1]) / 2 : quanti++;
      x.set(id, v);
      if (!su) {
        // i coniugi, e i coniugi dei coniugi, nell'ordine in cui stanno nel disegno a righe
        const catena = [id];
        for (const y of catena) for (const k of sposati.get(y)!) if (!visti.has(k) && !conGenitori.has(k)) { visti.add(k); catena.push(k); }
        const mio = nodo.get(id)!.x, altri = catena.slice(1).map((k) => nodo.get(k)!);
        for (const n of altri) {
          const prima = n.x < mio, tra = altri.filter((m) => (prima ? m.x >= n.x && m.x < mio : m.x <= n.x && m.x > mio)).length;
          x.set(n.id, v + (prima ? -1 : 1) * 0.001 * tra);
          // i figli avuti solo da questo coniuge
          for (const c of prossimi([n.id])) { visti.add(c); giro(c); }
        }
      }
      return v;
    };
    const partenza = prossimi(su && persona ? [persona] : [...mezzo.keys()]);
    partenza.forEach((k) => visti.add(k));
    partenza.forEach((k) => giro(k));
    return miei.every((n) => x.has(n.id!)) ? { x, quanti } : null;
  };

  /**
   * Tutto quello che sta da una parte: gli anelli dei discendenti, o quelli degli antenati (`su`).
   * `sporto`: di quanti radianti il primo e l'ultimo riquadro possono uscire da `span` senza toccare chi sta oltre (dove il cerchio si chiude).
   */
  const lato = (su: boolean, a0: number, segno: 1 | -1, span: number, sporto: number) => {
    const j = (id: string) => (su ? -anello(id) : anello(id));
    const miei = nodi.filter((n) => j(n.id) > 0);
    if (!miei.length) return;
    const J = Math.max(...miei.map((n) => j(n.id)));
    const anelli: Posto[][] = Array.from({ length: J + 1 }, () => []);
    const posto = new Map<string, Posto>();
    const sp = spicchi(su, miei), X = (id: string) => sp?.x.get(id) ?? nodo.get(id)!.x;
    for (const n of miei) {
      const p: Posto = { id: n.id, x: X(n.id), w: W(n), h: H(n), a: 0, fam: `${n.p!.padre_id}|${n.p!.madre_id}` };
      posto.set(n.id, p); anelli[j(n.id)].push(p);
    }
    const mie = [...fams.values()].filter((f) => (su ? j(f.par[0]) > 0 && j(f.figli[0]) >= 0 : j(f.par[0]) >= 0 && j(f.figli[0]) > 0));
    // le linee che scavalcano una generazione hanno il loro posto anche sugli anelli in mezzo
    const passa = new Map<string, Posto[]>();
    for (const f of mie) for (const c of f.figli) {
      const da = su ? j(c) : j(f.par[0]), a = su ? j(f.par[0]) : j(c);
      const x = su ? f.par.reduce((s, q) => s + X(q), 0) / f.par.length : X(c);
      const l: Posto[] = [];
      for (let r = da + 1; r < a; r++) { const p: Posto = { id: null, x, w: 0, h: 0, a: 0, fam: '' }; anelli[r].push(p); l.push(p); }
      passa.set(c, l);
    }
    anelli.forEach((l) => l.sort((p, q) => p.x - q.x));

    // da sinistra a destra → lungo il cerchio: un po' in proporzione, un po' secondo quanta gente c'è
    const xs = miei.map((n) => n.x).sort((p, q) => p - q), x0 = xs[0], x1 = xs[xs.length - 1];
    const minori = (x: number, anche: boolean) => { let lo = 0, hi = xs.length; while (lo < hi) { const m = (lo + hi) >> 1; if (xs[m] < x || (anche && xs[m] === x)) lo = m + 1; else hi = m; } return lo; };
    /** Quanto il primo e l'ultimo di un anello devono stare dentro gli estremi. */
    const mezzaRiga = (p: Posto) => (p.id ? (celle ? p.w / 2 + 12 : PASSO * 0.7) : 8);
    const lungo = (x: number) => (sp ? ((x + 0.5) / sp.quanti) * span : (x1 > x0 ? 0.35 * Math.max(0, Math.min(1, (x - x0) / (x1 - x0))) + 0.65 * ((minori(x, false) + minori(x, true)) / 2 / xs.length) : 0.5) * span);
    for (const l of anelli) for (const p of l) p.a = lungo(p.x);
    const vero = (a: number) => a0 + segno * a;
    /** Quante unità del disegno vale un angolo di 1 al raggio `r`: steso, gli angoli sono già misure lungo la riga. */
    const scala = (r: number) => (steso ? 1 : r);

    /** Lo spazio che serve tra due vicini di anello. */
    const tra = (p: Posto, q: Posto): number => {
      const coppia = !!p.id && !!q.id && sposati.get(p.id)!.has(q.id), fratelli = !!p.id && !!q.id && p.fam === q.fam && p.fam !== 'null|null';
      if (!celle) return !p.id || !q.id ? PASSO / 2 + 4 : coppia || fratelli ? PASSO : PASSO * 1.35;
      return (p.w + q.w) / 2 + (!p.id || !q.id ? 14 : coppia ? 18 : fratelli ? 20 : 38);
    };
    /** Quanto spazio prende un anello verso l'interno e verso l'esterno. */
    const dentro = (r: number) => (celle ? Math.max(0, ...anelli[r].map((p) => p.h / 2)) : PUNTO + 3);
    const fuori = (r: number) => (!r ? raggioCentro : celle ? dentro(r) : Math.max(0, ...anelli[r].map((p) => (p.id ? eti.get(p.id)!.lungo : 0))) + 8);

    const R = new Array<number>(J + 1).fill(0), corsie = new Array<number>(J + 1).fill(1);
    const salti = new Map<Posto, Voce>(), corsiaSu = new Map<string, Voce>();
    const vicini = (f: Fam) => f.par.length === 2 && j(f.par[0]) > 0 && Math.abs(anelli[j(f.par[0])].indexOf(posto.get(f.par[0])!) - anelli[j(f.par[0])].indexOf(posto.get(f.par[1])!)) === 1;
    const attigui = new Map<Fam, boolean>(mie.map((f) => [f, vicini(f)]));
    /** Chi dei due porta la linea dei figli, se marito e moglie non sono accanto: quello con un solo matrimonio. */
    const porta = (f: Fam) => (f.par.length === 2 && sposati.get(f.par[0])!.size <= sposati.get(f.par[1])!.size ? f.par[0] : f.par[f.par.length - 1]);
    /** Quanto il trattino di una coppia è spostato rispetto a metà strada tra i due centri: i riquadri possono essere di larghezza diversa. */
    const scarto = (p: Posto, q: Posto, r: number) => (celle ? (p.w - q.w) / 4 / R[r] : 0);
    const angoloPar = (f: Fam) => {
      if (!attigui.get(f)) return posto.get(porta(f))!.a;
      const [p, q] = f.par.map((x) => posto.get(x)!).sort((m, n) => m.a - n.a);
      return (p.a + q.a) / 2 + scarto(p, q, j(p.id!));
    };
    const corsiaR = (r: number, c: number) => R[r] + fuori(r) + 8 + c * CORSIA;
    // dal centro la linea parte dritta, verso l'alto o verso il basso, e arriva sulla corsia in questo punto
    const versoAlto = su || !persona;
    const xCentro = (f: Fam, c: string) => {
      if (su) return mezzo.get(c)!;
      if (f.par.length < 2) return mezzo.get(f.par[0])!;
      const [p, q] = f.par.map((x) => primi.findIndex((n) => n.id === x)).sort((m, n) => m - n);
      if (q - p !== 1) return mezzo.get(porta(f))!;
      return (mezzo.get(primi[p].id)! + W(primi[p]) / 2 + mezzo.get(primi[q].id)! - W(primi[q]) / 2) / 2;
    };
    const angoloCentro = (x: number, r: number) => {
      const y = Math.sqrt(Math.max(1, r * r - x * x)) * (versoAlto ? -1 : 1);
      let a = ((Math.atan2(y, x) - a0) * segno) % TAU;
      if (a < 0) a += TAU;
      return a > span ? (a - span < TAU - a ? span : 0) : a;
    };

    /** Dove la linea tocca il riquadro di un figlio: dritta, se così ci arriva comunque; se no nel mezzo, con un gradino. */
    const attacco = (f: Fam, c: string) => {
      const p = posto.get(c)!, l = passa.get(c)!;
      if (!celle) return p.a;
      const verso = su ? l[0]?.a ?? angoloPar(f) : l.length ? l[l.length - 1].a : j(f.par[0]) ? angoloPar(f) : angoloCentro(xCentro(f, ''), corsiaR(0, f.corsia));
      return Math.abs(verso - p.a) * R[j(c)] <= (su || l.length || f.figli.length === 1 ? p.w / 2 - 14 : 24) ? verso : p.a;
    };

    for (let giro = 0; giro < 4; giro++) {
      // le righe verso il centro hanno meno posto: vicino al centro i riquadri si allungano un poco
      if (celle) for (const p of posto.values()) {
        const r = R[j(p.id!)] || 220;
        p.w = 2 * PAD + Math.max(30, ...righeDi.get(p.id!)!.map((q) => (larghezza(q.t, q.cls) * r) / (r - Math.abs(p.h / 2 - q.y))));
      }
      const min = anelli.map((l) => l.slice(1).map((q, i) => tra(l[i], q)));
      const serve = min.map((m, r) => (anelli[r].length ? m.reduce((s, x) => s + x, 0) + PASSO : 0));
      if (steso) span = Math.max(...serve) / 0.86;
      for (let r = 1; r <= J; r++) {
        const prima = r === 1 && !centrale ? (celle ? 110 + dentro(r) : 36) : R[r - 1] + fuori(r - 1) + 8 + corsie[r - 1] * CORSIA + 8 + dentro(r);
        if (steso) { R[r] = prima; continue; }
        // tutto l'anello, compreso lo spazio tra l'ultimo e il primo dove il cerchio si chiude
        const l = anelli[r], giroIntero = l.length ? (min[r].reduce((s, x) => s + x, 0) + mezzaRiga(l[0]) + mezzaRiga(l[l.length - 1])) / (span + 2 * sporto) : 0;
        // un riquadro largo su un anello piccolo girerebbe troppo: al massimo una cinquantina di gradi
        const piegato = celle ? Math.max(0, ...l.map((p) => p.w)) / 0.9 : 0;
        R[r] = Math.max(giro === 3 ? R[r] : 0, prima, serve[r] / (span * (una ? 0.86 : 0.94)), giroIntero * 1.01, piegato);
      }
      // si comincia dall'anello più pieno; gli altri, uno dopo l'altro, si mettono di fronte a quello già sistemato
      let pieno = 1;
      for (let r = 1; r <= J; r++) if (serve[r] / scala(R[r]) > serve[pieno] / scala(R[pieno])) pieno = r;
      const sistema = (r: number, da: Posto[] | null, fuoriDa = false) => {
        const l = anelli[r];
        if (!l.length) return;
        const vuole = l.map((p) => {
          if (sp || !da?.length) return lungo(p.x);
          let i = 0, k = da.length;
          while (i < k) { const m = (i + k) >> 1; if (da[m].x < p.x) i = m + 1; else k = m; }
          if (i === 0 || i === da.length) { const q = da[i ? da.length - 1 : 0]; return q.a + lungo(p.x) - lungo(q.x); }
          const u = da[i - 1], v = da[i];
          return v.x === u.x ? v.a : u.a + ((v.a - u.a) * (p.x - u.x)) / (v.x - u.x);
        });
        // marito e moglie stanno accanto: chi non ha i genitori nel disegno si accosta all'altro, se no si avvicinano tutti e due
        for (let i = 1; i < l.length; i++) {
          const p = l[i - 1], q = l[i], m = min[r][i - 1] / scala(R[r]);
          if (!p.id || !q.id || !sposati.get(p.id)!.has(q.id)) continue;
          const fp = conGenitori.has(p.id), fq = conGenitori.has(q.id);
          if (vuole[i] - vuole[i - 1] <= m && !(celle && su)) continue;
          if (fuoriDa && fp !== fq) { if (fp) vuole[i] = vuole[i - 1] + m; else vuole[i - 1] = vuole[i] - m; }
          // il trattino, non il centro dei riquadri, sta di fronte al figlio
          else { const c = (vuole[i] + vuole[i - 1]) / 2 - scarto(p, q, r); vuole[i - 1] = c - m / 2; vuole[i] = c + m / 2; }
        }
        const da0 = Math.max(0, mezzaRiga(l[0]) / scala(R[r]) - sporto), fine = Math.max(0, mezzaRiga(l[l.length - 1]) / scala(R[r]) - sporto);
        distanzia(vuole.map((a) => a - da0), min[r].map((m) => m / scala(R[r])), span - da0 - fine).forEach((a, i) => { l[i].a = a + da0; });
      };
      sistema(pieno, null);
      for (let r = pieno - 1; r >= 1; r--) sistema(r, anelli[r + 1].length ? anelli[r + 1] : null);
      for (let r = pieno + 1; r <= J; r++) sistema(r, anelli[r - 1].length ? anelli[r - 1] : null, !su);
      // tutto il ventaglio ruota quel tanto che basta perché la linea che parte dal centro sia dritta
      const dalCentro = una ? [] : mie.filter((f) => (su ? f.figli.some((c) => !j(c)) : !j(f.par[0])));
      if (dalCentro.length === 1 && (su || dalCentro[0].figli.length === 1)) {
        const f = dalCentro[0], c = f.figli.find((k) => !su || !j(k))!, l0 = passa.get(c)![0];
        let ruota = angoloCentro(xCentro(f, c), corsiaR(0, 0)) - (l0 ? l0.a : su ? angoloPar(f) : posto.get(c)!.a);
        for (let r = 1; r <= J; r++) {
          const l = anelli[r];
          if (!l.length) continue;
          const indietro = l[0].a - mezzaRiga(l[0]) / R[r] + sporto, avanti = span + sporto - l[l.length - 1].a - mezzaRiga(l[l.length - 1]) / R[r];
          ruota = Math.max(-Math.max(0, indietro), Math.min(Math.max(0, avanti), ruota));
        }
        for (const l of anelli) for (const p of l) p.a += ruota;
      }

      // le corsie tra un anello e l'altro: linee che si sovrapporrebbero stanno a distanze diverse dal centro
      const voci: Voce[][] = Array.from({ length: J + 1 }, () => []);
      salti.clear(); corsiaSu.clear();
      const segna = (r: number, angoli: number[]): Voce => { const v = { sx: Math.min(...angoli), dx: Math.max(...angoli), corsia: 0 }; voci[r].push(v); return v; };
      const perFam: [Fam, Voce][] = [];
      for (const f of mie) {
        const arrivo = (c: string) => (su ? angoloPar(f) : attacco(f, c));
        for (const c of f.figli) {
          const l = passa.get(c)!;
          l.forEach((p, i) => salti.set(p, segna((su ? j(c) : j(f.par[0])) + 1 + i, [p.a, l[i + 1]?.a ?? arrivo(c)])));
          if (su) { const r = j(c); corsiaSu.set(c, segna(r, [r ? attacco(f, c) : angoloCentro(xCentro(f, c), corsiaR(0, 0)), l[0]?.a ?? arrivo(c)])); }
        }
        if (!su) { const r = j(f.par[0]); perFam.push([f, segna(r, [r ? angoloPar(f) : angoloCentro(xCentro(f, ''), corsiaR(0, 0)), ...f.figli.map((c) => passa.get(c)![0]?.a ?? attacco(f, c))])]); }
      }
      for (let r = 0; r <= J; r++) {
        const fine: number[] = [], aria = 16 / scala(Math.max(60, R[r] + fuori(r)));
        for (const v of voci[r].sort((p, q) => p.sx - q.sx || p.dx - q.dx)) {
          if ((v.dx - v.sx) * scala(R[r] + fuori(r)) < 1.5) continue;
          let i = fine.findIndex((e) => e + aria < v.sx);
          if (i < 0) { i = fine.length; fine.push(0); }
          fine[i] = v.dx; v.corsia = i;
        }
        corsie[r] = Math.max(1, fine.length);
      }
      for (const [f, v] of perFam) f.corsia = v.corsia;
    }
    // gli angoli ora sono fermi: i raggi possono solo crescere, per le corsie dell'ultimo giro
    for (let r = 1; r <= J; r++) R[r] = Math.max(R[r], r === 1 && !centrale ? 36 : R[r - 1] + fuori(r - 1) + 8 + corsie[r - 1] * CORSIA + 8 + dentro(r));
    for (const l of anelli) for (let i = 0; i < l.length;) {
      // nella metà di sotto le scritte si girano, così non sono mai a testa in giù; marito e moglie nello stesso verso,
      // a meno che uno dei due si ritrovi capovolto
      let k = i + 1;
      while (l[i].id && k < l.length && l[k].id && sposati.get(l[k - 1].id!)!.has(l[k].id!)) k++;
      const gira = Math.sin(vero((l[i].a + l[k - 1].a) / 2)) > 0.05;
      for (; i < k; i++) if (l[i].id) { const t = vero(l[i].a), giu = Math.sin(t); dove.set(l[i].id!, { t, r: R[j(l[i].id!)], w: l[i].w, gira: Math.abs(giu) > 0.25 ? giu > 0 : gira }); }
    }
    raggio = Math.max(raggio, R[J] + fuori(J));

    // ---------------------------------------------------------- le linee
    const P = (a: number, r: number) => (steso ? `${num(a)},${num(r)}` : `${num(r * Math.cos(vero(a)))},${num(r * Math.sin(vero(a)))}`);
    const giraA = (da: number, a: number, r: number) => {
      if (steso) return `L${P(a, r)}`;
      const x = a - da;
      return Math.abs(x) * r < 0.6 ? `L${P(a, r)}` : `A${num(r)} ${num(r)} 0 ${Math.abs(x) > Math.PI ? 1 : 0} ${x * segno > 0 ? 1 : 0} ${P(a, r)}`;
    };
    const bordo = (id: string, verso: 1 | -1) => { const p = posto.get(id)!, r = R[j(id)]; return celle ? r + (verso * p.h) / 2 : verso > 0 ? r + eti.get(id)!.lungo + 4 : r - PUNTO; };
    /** Dall'angolo `a` (già sulla corsia) attraverso gli anelli saltati, fino all'angolo di arrivo. */
    const attraversa = (l: Posto[], r: number, arrivo: number) => {
      let s = '';
      l.forEach((p, i) => { const q = corsiaR(r + 1 + i, salti.get(p)!.corsia); s += `L${P(p.a, q)}${giraA(p.a, l[i + 1]?.a ?? arrivo, q)}`; });
      return s;
    };
    /** Da un anello al successivo: dritto lungo il raggio, ad angolo retto sulla corsia `rl`, poi di nuovo lungo il raggio. */
    const scalino = (a: number, rl: number, b: number, r1: number) => (Math.abs(b - a) * rl < 0.6 ? '' : `L${P(a, rl)}${giraA(a, b, rl)}`) + `L${P(b, r1)}`;
    /** Dall'angolo `a` sull'anello `r` fino all'angolo `b` al raggio `fine`, attraverso gli anelli saltati. */
    const strada = (r: number, a: number, corsia: number, l: Posto[], b: number, fine: number) => {
      const angoli = [a, ...l.map((p) => p.a), b];
      let s = '';
      for (let i = 0; i <= l.length; i++) s += scalino(angoli[i], corsiaR(r + i, i ? salti.get(l[i - 1])!.corsia : corsia), angoli[i + 1], i === l.length ? fine : R[r + i + 1] - dentro(r + i + 1));
      return s;
    };
    // un anello leggero per ogni generazione, largo quanto tutto il disegno
    if (!una) {
      const tutti = [...posto.values()].map((p) => p.a), aria = 0.1;
      const lo = Math.max(-sporto, Math.min(...tutti) - aria), hi = Math.min(span + sporto, Math.max(...tutti) + aria);
      for (let r = 1; r <= J; r++) if (hi - lo > 0.3) {
        const m = (lo + hi) / 2; // in due archi: uno solo di quasi un giro intero verrebbe disegnato male
        anelliGuida.push(`M${P(lo, R[r])}${giraA(lo, m, R[r])}${giraA(m, hi, R[r])}`);
      }
    }
    // chi ha due matrimoni accanto: ogni linea alla sua altezza, come nel disegno a righe (solo coi riquadri: i punti sono troppo piccoli)
    const scarti = new Map<string, number>();
    if (celle) for (const l of anelli) scartiNozze(l.map((p) => p.id ?? ''), (a, b) => sposati.get(a)!.has(b), (x) => posto.get(x)!.h, scarti);
    const fuoriMezzo = (a: string, b: string) => scarti.get([a, b].sort().join('|')) ?? 0;
    for (const f of mie) {
      const rp = j(f.par[0]), acc = attigui.get(f)!, rn = R[rp] + (acc ? fuoriMezzo(f.par[0], f.par[1]) : 0);
      const [pa, pb] = f.par.map((x) => posto.get(x));
      if (su) {
        // ogni figlio sale verso la coppia dei suoi genitori
        for (const c of f.figli) {
          const r = j(c), l = passa.get(c)!, am = angoloPar(f), primo = l[0]?.a ?? am, rl = corsiaR(r, corsiaSu.get(c)!.corsia);
          let s: string, a: number, dritta = false;
          if (!r) {
            const x = mezzo.get(c)!, su0 = H(nodo.get(c)!) / 2;
            a = angoloCentro(x, rl);
            // se il ventaglio non può ruotare abbastanza la linea sale lo stesso in verticale, da un punto un po' a lato del centro
            const fine = acc ? rn : bordo(porta(f), -1), xa = fine * Math.cos(vero(am));
            // solo se in verticale passa davvero nello spazio tra i due genitori
            const passaTra = !acc || Math.abs(Math.cos(vero(am))) * dentro(rp) < 6;
            dritta = celle && !l.length && passaTra && Math.sin(vero(am)) < 0 && Math.abs(xa - x) < W(nodo.get(c)!) / 2 - 10;
            s = dritta ? `M${num(xa)},${num(-su0)}L${num(xa)},${num(fine * Math.sin(vero(am)))}` : `M${num(x)},${num(-su0)}L${P(a, rl)}`;
          }
          else { a = attacco(f, c); s = `M${P(a, bordo(c, 1))}L${P(a, rl)}`; }
          if (dritta) { /* già arrivata */ }
          else if (una) s += giraA(a, primo, rl) + attraversa(l, r, am) + `L${P(am, acc ? rn : bordo(porta(f), -1))}`;
          else s = `${s.slice(0, s.indexOf('L'))}${strada(r, a, corsiaSu.get(c)!.corsia, l, am, acc ? R[rp] - dentro(rp) : bordo(porta(f), -1))}${acc ? `L${P(am, rn)}` : ''}`;
          lineaFiglio[c] = s; coloreFiglio[c] = f.c;
          archi.push({ d: s, c: f.c, da: d.riga[f.par[0]], a: d.riga[c] });
        }
        continue;
      }
      const rl = corsiaR(rp, f.corsia);
      let inizio: string, am: number;
      if (!rp) {
        const x = xCentro(f, ''), uno = primi.some((n) => Math.abs(x - mezzo.get(n.id)!) <= W(n) / 2);
        am = angoloCentro(x, rl);
        inizio = `M${num(x)},${num(uno ? ((versoAlto ? -1 : 1) * H(nodo.get(porta(f))!)) / 2 : scartiCentro.get([...f.par].sort().join('|')) ?? 0)}L${P(am, rl)}`;
      } else {
        am = angoloPar(f);
        if (acc && !celle) {
          // i due nomi si uniscono in una graffa: da lì parte la linea dei figli
          const rb = R[rp] + Math.max(...f.par.map((x) => eti.get(x)!.lungo)) + 8;
          inizio = `M${P(pa!.a, bordo(f.par[0], 1))}L${P(pa!.a, rb)}${giraA(pa!.a, pb!.a, rb)}L${P(pb!.a, bordo(f.par[1], 1))}M${P(am, rb)}L${P(am, rl)}`;
        } else inizio = `M${P(am, acc ? rn : bordo(porta(f), 1))}L${P(am, rl)}`;
      }
      if (!una) {
        // una linea per ogni figlio, tutte dallo stesso punto
        const via = rp ? inizio.slice(0, inizio.lastIndexOf('L')) : inizio;
        for (const c of f.figli) { lineaFiglio[c] = via + strada(rp, am, f.corsia, passa.get(c)!, attacco(f, c), bordo(c, -1)); coloreFiglio[c] = f.c; }
        archi.push({ d: f.figli.map((c) => lineaFiglio[c]).join(''), c: f.c, da: d.riga[f.par[0]], a: Math.max(...f.figli.map((c) => d.riga[c])) });
        continue;
      }
      const passi = f.figli.map((c) => passa.get(c)![0]?.a ?? posto.get(c)!.a);
      const lo = Math.min(am, ...passi), hi = Math.max(am, ...passi);
      let tutto = inizio + (hi - lo > 1e-6 ? `M${P(lo, rl)}${giraA(lo, hi, rl)}` : '');
      f.figli.forEach((c, i) => {
        const ac = posto.get(c)!.a, resto = attraversa(passa.get(c)!, rp, ac) + `L${P(ac, bordo(c, -1))}`;
        tutto += `M${P(passi[i], rl)}${resto}`;
        lineaFiglio[c] = `${inizio}${giraA(am, passi[i], rl)}${resto}`; coloreFiglio[c] = f.c;
      });
      archi.push({ d: tutto, c: f.c, da: d.riga[f.par[0]], a: Math.max(...f.figli.map((c) => d.riga[c])) });
    }
    // i matrimoni
    for (const l of anelli) l.forEach((p, i) => {
      if (!p.id) return;
      for (const q of sposati.get(p.id)!) {
        const o = posto.get(q), k = o ? l.indexOf(o) : -1;
        if (k <= i) continue;
        const r = R[j(p.id)], chiave = [p.id, q].sort().join('|');
        if (k === i + 1) {
          if (!celle) { nozze[chiave] = `M${P(p.a, r)}${giraA(p.a, o!.a, r)}`; continue; }
          // lungo l'anello, dal bordo di un riquadro al bordo dell'altro
          const u = p.a + p.w / 2 / r, v = o!.a - o!.w / 2 / r, rn = r + fuoriMezzo(p.id, q);
          nozze[chiave] = `M${P(u, rn)}${giraA(u, v, rn)}`;
        } else {
          const rb = Math.min(bordo(p.id, -1), bordo(q, -1)) - (celle ? 10 : 4);
          nozze[chiave] = `M${P(p.a, bordo(p.id, -1))}L${P(p.a, rb)}${giraA(p.a, o!.a, rb)}L${P(o!.a, bordo(q, -1))}`;
        }
      }
    });
  };

  if (steso) lato(false, 0, 1, 1, 0);
  else if (persona) {
    // antenati e discendenti si dividono il giro secondo quanti sono sull'anello più pieno
    const pieno = (su: boolean) => {
      const c = new Map<number, number>();
      for (const n of nodi) { const a = anello(n.id); if (su ? a < 0 : a > 0) c.set(a, (c.get(a) ?? 0) + 1); }
      return Math.max(0, ...[...c].map(([a, q]) => q / Math.abs(a)));
    };
    const s = pieno(true), q = pieno(false), GIRO = TAU - 0.5;
    const parte = s && q ? Math.max(0.34, Math.min(0.66, s / (s + q))) : 1;
    const uSu = s ? (q ? GIRO * parte : Math.min(GIRO, Math.PI * 1.25)) : 0, uGiu = q ? (s ? GIRO - uSu : Math.min(GIRO, Math.PI * 1.25)) : 0;
    // da una parte sola il cerchio resta aperto: non c'è niente da toccare
    if (s) lato(true, 1.5 * Math.PI - uSu / 2, 1, uSu, q ? 0.125 : (TAU - uSu) / 2);
    if (q) lato(false, Math.PI / 2 + uGiu / 2, -1, uGiu, s ? 0.125 : (TAU - uGiu) / 2);
  } else {
    // pochi per anello (es. i due rami di una parentela): basta un semicerchio, con i più vecchi in basso al centro
    const c = new Map<number, number>();
    for (const n of nodi) { const a = anello(n.id); if (a > 0) c.set(a, (c.get(a) ?? 0) + 1); }
    const pieno = Math.max(0, ...[...c].map(([a, q]) => q / a));
    const giro = d.nodi.length > TANTI ? TAU - 0.02 : !centrale || pieno > 7 ? TAU - 0.35 : pieno > 4 ? 1.5 * Math.PI : 0.8 * Math.PI;
    lato(false, 1.5 * Math.PI - giro / 2, 1, giro, (TAU - giro) / 2);
  }
  // le coppie al centro
  primi.forEach((n, i) => {
    if (!centrale) return;
    primi.forEach((m, k) => {
      if (k <= i || !sposati.get(n.id)!.has(m.id)) return;
      const xa = mezzo.get(n.id)!, xb = mezzo.get(m.id)!, y = -Math.max(H(n), H(m)) / 2, yn = num(scartiCentro.get([n.id, m.id].sort().join('|')) ?? 0);
      nozze[[n.id, m.id].sort().join('|')] = k === i + 1 ? `M${num(xa + W(n) / 2)},${yn}L${num(xb - W(m) / 2)},${yn}` : `M${num(xa)},${num(-H(n) / 2)}L${num(xa)},${num(y - 12)}L${num(xb)},${num(y - 12)}L${num(xb)},${num(-H(m) / 2)}`;
    });
  });

  // ------------------------------------------------------------ le persone
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  const tieni = (x: number, y: number, m: number) => { minX = Math.min(minX, x - m); maxX = Math.max(maxX, x + m); minY = Math.min(minY, y - m); maxY = Math.max(maxY, y + m); };
  const messi: Nodo[] = nodi.map((n) => {
    const w = W(n), h = H(n);
    if (mezzo.has(n.id)) { const x = mezzo.get(n.id)!; tieni(x - w / 2, -h / 2, 0); tieni(x + w / 2, h / 2, 0); return { ...n, x, y: 0, w, h, hr: h }; }
    const { t, r, w: lungo, gira: sotto } = dove.get(n.id)!, x = steso ? t : r * Math.cos(t), y = steso ? r : r * Math.sin(t);
    if (celle) {
      const xs: number[] = [], ys: number[] = [];
      for (const m of [-1, -0.5, 0, 0.5, 1]) for (const q of [r - h / 2, r + h / 2]) { const a = t + (m * lungo) / 2 / r; xs.push(q * Math.cos(a)); ys.push(q * Math.sin(a)); tieni(q * Math.cos(a), q * Math.sin(a), 0); }
      return { ...n, x, y, w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), hr: h, curva: piega(righeDi.get(n.id)!, t, r, lungo, h, sotto) };
    }
    const e = eti.get(n.id)!;
    const ang = steso ? Math.PI / 2 : t;
    tieni(x, y, PUNTO); tieni(x + e.lungo * Math.cos(ang), y + e.lungo * Math.sin(ang), 8);
    // a sinistra le scritte si girano, così non sono mai a testa in giù
    const gira = steso || Math.cos(t) < 0;
    const righe = gira ? e.righe.map((q) => ({ ...q, x: una ? -(e.lungo + e.righe[0].x - q.x) : -(q.x + q.w) })) : e.righe;
    return { ...n, x, y, w: 2 * PUNTO, h: 2 * PUNTO, hr: 2 * PUNTO, tondo: { ang: ang + (gira ? Math.PI : 0), da: gira ? -e.lungo : 0, a: gira ? 0 : e.lungo, alto: e.alto, r: PUNTO, c: coloreFiglio[n.id] ?? null, righe } };
  });
  return {
    raggio: Math.max(raggio, raggioCentro, 1),
    d: { ...d, hr: celle ? d.hr : 2 * PUNTO, nodi: messi, archi, coppie: Object.values(nozze), righeCoppie: [], minX: minX - 24, maxX: maxX + 24, minY: minY - 24, maxY: maxY + 24, lineaFiglio, coloreFiglio, nozze, tondo: true, anelli: anelliGuida },
  };
}
