// Date parziali dei registri: spesso si sa solo l'anno, a volte nemmeno quello con certezza.
// Formato salvato: 'AAAA' | 'AAAA-MM' | 'AAAA-MM-GG' ('' = non si sa), più una precisione a parte.

export const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

export type DataParziale = { anno: number | null; mese: number | null; giorno: number | null };

export function leggiData(s: string | null | undefined): DataParziale {
  const m = /^(\d{3,4})(?:-(\d{1,2}))?(?:-(\d{1,2}))?$/.exec(String(s || '').trim());
  if (!m) return { anno: null, mese: null, giorno: null };
  return { anno: Number(m[1]), mese: m[2] ? Number(m[2]) : null, giorno: m[3] ? Number(m[3]) : null };
}

export function anno(s: string | null | undefined): number | null {
  return leggiData(s).anno;
}

/** Costruisce la data salvata da giorno/mese/anno scritti nel modulo. Restituisce null se non valida. */
export function componiData(giorno: string, mese: string, annoS: string): string | null {
  const a = String(annoS || '').trim();
  const me = String(mese || '').trim();
  const g = String(giorno || '').trim();
  if (!a && !me && !g) return '';
  if (!/^\d{3,4}$/.test(a)) return null;
  const an = Number(a);
  if (an < 1000 || an > new Date().getFullYear() + 1) return null;
  if (!me) return g ? null : String(an);
  const mn = Number(me);
  if (!(mn >= 1 && mn <= 12)) return null;
  if (!g) return `${an}-${String(mn).padStart(2, '0')}`;
  const gn = Number(g);
  const maxG = new Date(an, mn, 0).getDate();
  if (!(gn >= 1 && gn <= maxG)) return null;
  return `${an}-${String(mn).padStart(2, '0')}-${String(gn).padStart(2, '0')}`;
}

export function valida(s: string): boolean {
  if (!s) return true;
  const d = leggiData(s);
  if (d.anno == null) return false;
  return componiData(d.giorno ? String(d.giorno) : '', d.mese ? String(d.mese) : '', String(d.anno)) === s;
}

/** "12 aprile 1823", "aprile 1823", "1823", con la precisione davanti ("circa 1823", "prima del 1823"). */
export function scriviData(s: string | null | undefined, q?: string | null): string {
  const d = leggiData(s);
  if (d.anno == null) return '';
  let t = String(d.anno);
  if (d.mese) t = `${MESI[d.mese - 1]} ${t}`;
  if (d.giorno) t = `${d.giorno} ${t}`;
  if (q === 'circa') return `circa ${t}`;
  if (q === 'prima') return `prima ${d.mese && !d.giorno ? 'di' : d.giorno === 8 || d.giorno === 11 ? "dell'" : 'del'}${d.giorno === 8 || d.giorno === 11 ? '' : ' '}${t}`;
  if (q === 'dopo') return `dopo ${d.mese && !d.giorno ? '' : d.giorno === 8 || d.giorno === 11 ? "l'" : 'il '}${t}`;
  return t;
}

/** Solo l'anno, con "circa" se incerto: per le etichette piccole. */
export function annoBreve(s: string | null | undefined, q?: string | null): string {
  const a = anno(s);
  if (a == null) return '';
  if (q === 'circa') return `circa ${a}`;
  if (q === 'prima') return `prima del ${a}`;
  if (q === 'dopo') return `dopo il ${a}`;
  return String(a);
}

/** Tolleranza in anni da usare nei confronti: solo «circa» è incerta ai due lati («prima» e «dopo» sono limiti: vedi estremi). */
export function tolleranza(q?: string | null): number {
  return q === 'circa' ? 5 : 0;
}

export function èLimite(q?: string | null): boolean {
  return q === 'prima' || q === 'dopo';
}

/** Gli anni che una data può indicare: «prima» è solo il limite più tardo, «dopo» solo il più presto. */
export function estremi(a: number, q?: string | null): [number, number] {
  return [q === 'prima' ? -Infinity : a, q === 'dopo' ? Infinity : a];
}

/** Di quanti anni due date sono lontane di sicuro (0 se possono coincidere). Senza «prima» e «dopo» è la loro differenza. */
export function distanzaAnni(a: number, qa: string | null | undefined, b: number, qb: string | null | undefined): number {
  const [a1, a2] = estremi(a, qa), [b1, b2] = estremi(b, qb);
  return Math.max(0, a1 - b2, b1 - a2);
}

export const ANNO_OGGI = new Date().getFullYear();
