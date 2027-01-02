// Pezzi d'interfaccia comuni: grandi, chiari, con parole al posto delle icone (pensati anche per i più anziani).

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { Persona } from '../../lib/albero/tipi';
import { righeDate, figlioDi, nomeCompleto, type Grafo } from '../../lib/albero/grafo';
import { iniziali } from '../../lib/albero/nomi';
import { MESI, leggiData, componiData } from '../../lib/albero/date';
import { link, urlFile, useAlbero, erroreAvviso, ripreso, staTornando, useMettiDaParte } from './negozio';
import { preparaPdf, type PdfPronto } from './pdf';

/** Colore stabile per un cognome (stessa famiglia = stesso colore in tutte le viste). */
export function coloreCognome(c: string): string {
  const s = (c || '').toLowerCase().normalize('NFD').replace(/[^a-z]/g, '');
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  const tinte = [12, 32, 48, 95, 140, 168, 195, 215, 250, 285, 320, 345];
  return `hsl(${tinte[h % tinte.length]} 52% ${s ? 44 : 60}%)`;
}

/** Ritratto come una vecchia stampa (bordo di carta). Senza foto: il monogramma, come inciso. */
export function Ritratto({ p, g, grande = false }: { p: Persona; g: Grafo; grande?: boolean }) {
  const m = p.foto_id ? g.media.get(p.foto_id) : undefined;
  const cls = `ab-rit${grande ? ' grande' : ''}${m ? '' : ' vuoto'}`;
  if (m) return <span className={cls}><img src={urlFile(m, !grande)} alt="" loading="lazy" /></span>;
  return <span className={cls} aria-hidden="true"><span>{iniziali(p.nome, p.cognome)}</span></span>;
}

export function CartaPersona({ p, g, etichetta, sotto, onClick, href, nomeHref, piccola = false, evidenzia = false, statica = false, accantoNome, children }: {
  p: Persona; g: Grafo; etichetta?: string; sotto?: ReactNode; onClick?: () => void; href?: string; nomeHref?: string; piccola?: boolean; evidenzia?: boolean; statica?: boolean;
  /** un piccolo pulsante subito dopo il nome (es. «cambia persona»); solo con `statica`, perché dentro un collegamento non si può mettere un pulsante */
  accantoNome?: ReactNode; children?: ReactNode;
}) {
  // una riga di registro: a margine la parentela, poi il nome, a destra le date
  const date = righeDate(p, g);
  if (date.length > 1 && date[date.length - 1] === 'vivente') date.splice(-2, 2, `${date[date.length - 2]} · vivente`);
  const corpo = (
    <>
      <Ritratto p={p} g={g} />
      <span className="ab-carta-t">
        {etichetta && <i className="ab-ruolo">{etichetta}</i>}
        {accantoNome ? (
          <span className="ab-carta-riga"><b>{nomeHref ? <a className="ab-carta-nome" href={nomeHref}>{nomeCompleto(p)}</a> : nomeCompleto(p)}</b>{accantoNome}</span>
        ) : <b>{nomeHref ? <a className="ab-carta-nome" href={nomeHref}>{nomeCompleto(p)}</a> : nomeCompleto(p)}</b>}
        {sotto && <span className="ab-sotto">{sotto}</span>}
      </span>
      <span className="ab-anni">{date.map((t, i) => <span key={i}>{t.replace(/( · )?vivente$/, '').replace(/ – \?$/, '\u00a0–\u00a0?').replace(/–/g, '\u2060–\u2060')}{/vivente$/.test(t) ? <small>{t.match(/( · )?vivente$/)![0]}</small> : null}</span>)}</span>
      {children}
    </>
  );
  const cls = `ab-carta${piccola ? ' piccola' : ''}${evidenzia ? ' evid' : ''}`;
  if (statica) return <div className={`${cls} statica`}>{corpo}</div>;
  if (onClick) return <button type="button" className={cls} onClick={onClick}>{corpo}</button>;
  return <a className={cls} href={href ?? link(`p/${p.id}`)}>{corpo}</a>;
}

/** Chi si tocca nell'albero compare sotto il disegno: se non si vede già tutto, la pagina scorre fino a lui. Torna il riferimento da mettere sul suo riquadro. */
export function useMostraScelta(scelto: string | null) {
  const ref = useRef<HTMLDivElement>(null), primo = useRef(true);
  useEffect(() => {
    // chi era già scelto quando la vista si apre (passando da una forma all'altra) non fa scorrere la pagina
    const el = scelto && !primo.current ? ref.current : null;
    primo.current = false;
    if (!el || staTornando()) return;
    const r = el.getBoundingClientRect();
    // in basso c'è la barra del sito, che copre l'ultimo pezzo di schermo
    if (r.top >= 90 && r.bottom <= window.innerHeight - 90) return;
    el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
  }, [scelto]);
  return ref;
}

export function CartaAggiungi({ testo, href, onClick }: { testo: string; href?: string; onClick?: () => void }) {
  const corpo = <><span className="ab-piu" aria-hidden="true">+</span><span>{testo}</span></>;
  if (onClick) return <button type="button" className="ab-carta ab-agg" onClick={onClick}>{corpo}</button>;
  return <a className="ab-carta ab-agg" href={href}>{corpo}</a>;
}

export function Modale({ titolo, onChiudi, children, larga = false }: { titolo: string; onChiudi: () => void; children: ReactNode; larga?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onChiudi(); };
    document.addEventListener('keydown', k);
    const prima = document.activeElement as HTMLElement | null;
    // il cursore va nella prima casella da compilare (non sul pulsante "Chiudi")
    (ref.current?.querySelector<HTMLElement>('.ab-modale-c input, .ab-modale-c textarea, .ab-modale-c select') || ref.current?.querySelector<HTMLElement>('.ab-modale-c button'))?.focus();
    document.documentElement.classList.add('ab-bloccato');
    return () => { document.removeEventListener('keydown', k); prima?.focus?.(); document.documentElement.classList.remove('ab-bloccato'); };
  }, []);
  return (
    <div className="ab-velo" onMouseDown={(e) => { if (e.target === e.currentTarget) onChiudi(); }}>
      <div className={`ab-modale${larga ? ' larga' : ''}`} role="dialog" aria-modal="true" aria-label={titolo} ref={ref}>
        <div className="ab-modale-t">
          <h3>{titolo}</h3>
          <button type="button" className="ab-x" onClick={onChiudi}>Chiudi</button>
        </div>
        <div className="ab-modale-c">{children}</div>
      </div>
    </div>
  );
}

/** Campo di ricerca che propone persone mentre si scrive. */
export function ScegliPersona({ onScegli, escludi = [], segnaposto = 'Scrivi nome e cognome…', autofocus = false, scarta, perche }: {
  onScegli: (p: Persona) => void; escludi?: string[]; segnaposto?: string; autofocus?: boolean; scarta?: (p: Persona) => boolean;
  /** perché una persona scartata non viene proposta */
  perche?: (p: Persona) => string;
}) {
  const { grafo: g } = useAlbero();
  const [q, setQ] = useState('');
  const [ris, fuori] = useMemo(() => {
    const tutti = g && q.trim().length >= 2 ? g.trova(q).filter((p) => !escludi.includes(p.id)) : [], no = new Set(scarta ? tutti.filter(scarta) : []);
    return [tutti.filter((p) => !no.has(p)).slice(0, 12), [...no]];
  }, [g, q, escludi.join(',')]);
  if (!g) return null;
  return (
    <div className="ab-scegli">
      <input className="ab-input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={segnaposto} autoFocus={autofocus} aria-label={segnaposto} />
      {ris.length > 0 && (
        <div className="ab-scegli-lista">
          {ris.map((p) => (
            <CartaPersona key={p.id} p={p} g={g} piccola sotto={figlioDi(g, p)} onClick={() => { onScegli(p); setQ(''); }} />
          ))}
        </div>
      )}
      {q.trim().length >= 2 && !ris.length && !fuori.length && <p className="ab-nota">Nessuno trovato con «{q}».</p>}
      {perche && fuori.length > 0 && (ris.length < 4 || fuori.length < 4) && (
        <div className="ab-nota ab-fuori">
          <p><b>{fuori.length === 1 ? '1 persona non si può scegliere' : `${fuori.length} persone non si possono scegliere`}: le date non tornano.</b></p>
          {fuori.slice(0, 3).map((p) => <p key={p.id}>{perche(p)}</p>)}
          {fuori.length > 3 && <p>…</p>}
        </div>
      )}
    </div>
  );
}

/** Data a tre caselle (giorno, mese, anno) + "è una data approssimativa". */
export function CampoData({ etichetta, valore, q, onChange }: { etichetta: string; valore: string; q: string; onChange: (v: string, q: string, valida: boolean) => void }) {
  const d0 = leggiData(valore);
  const [g, setG] = useState(d0.giorno ? String(d0.giorno) : '');
  const [m, setM] = useState(d0.mese ? String(d0.mese) : '');
  const [a, setA] = useState(d0.anno ? String(d0.anno) : '');
  const [qq, setQq] = useState(q || '');
  const aggiorna = (ng: string, nm: string, na: string, nq: string) => {
    setG(ng); setM(nm); setA(na); setQq(nq);
    const v = componiData(ng, nm, na);
    onChange(v ?? '', nq, v !== null);
  };
  const errore = componiData(g, m, a) === null;
  return (
    <fieldset className="ab-data">
      <legend>{etichetta}</legend>
      <div className="ab-data-r">
        <label><span>Giorno</span><input className="ab-input" inputMode="numeric" maxLength={2} value={g} onChange={(e) => aggiorna(e.target.value.replace(/\D/g, ''), m, a, qq)} placeholder="gg" /></label>
        <label><span>Mese</span>
          <select className="ab-input" value={m} onChange={(e) => aggiorna(g, e.target.value, a, qq)}>
            <option value="">—</option>
            {MESI.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}
          </select>
        </label>
        <label className="anno"><span>Anno</span><input className="ab-input" inputMode="numeric" maxLength={4} value={a} onChange={(e) => aggiorna(g, m, e.target.value.replace(/\D/g, ''), qq)} placeholder="es. 1850" /></label>
      </div>
      <div className="ab-scelte piccole">
        {[['', 'Data sicura'], ['circa', 'Più o meno'], ['prima', 'Prima di'], ['dopo', 'Dopo il']].map(([v, t]) => (
          <button type="button" key={v} className={qq === v ? 'on' : ''} aria-pressed={qq === v} onClick={() => aggiorna(g, m, a, v)}>{t}</button>
        ))}
      </div>
      {errore && <p className="ab-err">Controlla la data: scrivi almeno l'anno (4 cifre). Se non la sai, lascia tutto vuoto.</p>}
    </fieldset>
  );
}

export function Scelte<T extends string>({ valore, opzioni, onChange, etichetta }: { valore: T; opzioni: [T, string][]; onChange: (v: T) => void; etichetta: string }) {
  return (
    <div className="ab-campo">
      <span className="ab-lab">{etichetta}</span>
      <div className="ab-scelte" role="group" aria-label={etichetta}>
        {opzioni.map(([v, t]) => (
          <button type="button" key={v} className={valore === v ? 'on' : ''} aria-pressed={valore === v} onClick={() => onChange(v)}>{t}</button>
        ))}
      </div>
    </div>
  );
}

export function Barra({ punteggio }: { punteggio: number }) {
  const liv = punteggio >= 75 ? 'alta' : punteggio >= 55 ? 'media' : 'bassa';
  const t = liv === 'alta' ? 'Molto probabile' : liv === 'media' ? 'Possibile' : 'Poco probabile';
  return (
    <span className={`ab-prob ${liv}`}>
      <span className="ab-prob-b"><i style={{ width: `${punteggio}%` }} /></span>
      <span>{t} ({punteggio}%)</span>
    </span>
  );
}

export function quandoBreve(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString('it-IT', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' });
}

export type Vista = { x: number; y: number; k: number };
type Riquadro = { minX: number; maxX: number; minY: number; maxY: number; /** l'albero a cerchio: al minimo ci sta tutto anche in altezza */ tondo?: boolean };
export type PanZoom = ReturnType<typeof usePanZoom>;

/** Spostamento e zoom con dito, mouse e rotellina; più i pulsanti + e − per chi non sa fare il "pizzico".
 *  Lo spostamento si scrive direttamente sul disegno, senza ridisegnare la pagina a ogni movimento.
 *  `riquadro` dice quanto è grande il disegno (se non c'è si misura): si può rimpicciolire finché ci sta tutto in larghezza. */
export function usePanZoom(riquadro?: () => Riquadro | null) {
  // la tela può comparire dopo (quando arrivano i dati) o cambiare: i comandi si attaccano ogni volta che c'è
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const ref = useMemo(() => {
    const r = ((n: HTMLDivElement | null) => { r.current = n; setEl(n); }) as ((n: HTMLDivElement | null) => void) & { current: HTMLDivElement | null };
    r.current = null;
    return r;
  }, []);
  const tRef = useRef<Vista>({ x: 0, y: 0, k: 1 });
  const fotogramma = useRef(0);
  // chi vuole sapere di ogni spostamento; se risponde true il disegno sotto non serve aggiornarlo (è nascosto)
  const ascolti = useRef(new Set<(t: Vista) => boolean>());
  const ascolta = useMemo(() => (f: (t: Vista) => boolean) => { ascolti.current.add(f); return () => { ascolti.current.delete(f); }; }, []);
  const scrivi = () => {
    fotogramma.current = 0;
    const n = ref.current, t = tRef.current;
    if (!n) return;
    let nascosto = false;
    for (const f of ascolti.current) nascosto = f(t) || nascosto;
    if (!nascosto) n.querySelector(':scope > svg > g')?.setAttribute('transform', `translate(${t.x},${t.y}) scale(${t.k})`);
  };
  // una sola scrittura per fotogramma, per quanti movimenti arrivino
  const sposta = (v: Vista | ((o: Vista) => Vista)) => {
    tRef.current = typeof v === 'function' ? v(tRef.current) : v;
    if (!fotogramma.current) fotogramma.current = requestAnimationFrame(scrivi);
  };
  /** Si sta guardando tutto il disegno per intero (dopo `tutto`, finché non si sposta o ingrandisce). */
  const interoRef = useRef(false);
  const setT = (v: Vista | ((o: Vista) => Vista)) => { interoRef.current = false; sposta(v); };
  const rifai = useRef(() => {});
  const misura = useRef(riquadro);
  misura.current = riquadro;
  /** Ingrandisce fino a `k` tenendo fermo il punto (cx, cy) dello schermo, a partire dalla vista `da`. */
  const ingrandisci = (da: Vista, k: number, cx: number, cy: number): Vista => {
    const el = ref.current;
    let r = misura.current?.() ?? null;
    if (!r) {
      const b = el?.querySelector<SVGGElement>(':scope > svg > g')?.getBBox();
      if (b?.width) r = { minX: b.x, maxX: b.x + b.width, minY: b.y, maxY: b.y + b.height };
    }
    const w = el?.clientWidth || 600, h = el?.clientHeight || 400;
    const tutto = r ? Math.min((w - 8) / (r.maxX - r.minX || 1), r.tondo ? (h - 8) / (r.maxY - r.minY || 1) : Infinity) : 1;
    k = Math.min(3, Math.max(Math.min(0.15, tutto), k));
    // al minimo il disegno si vede tutto: si mette al centro dello schermo
    if (r && tutto < 0.15 && k <= tutto * 1.001) return { k, x: w / 2 - ((r.minX + r.maxX) / 2) * k, y: h / 2 - ((r.minY + r.maxY) / 2) * k };
    const s = k / da.k;
    return { k, x: cx - (cx - da.x) * s, y: cy - (cy - da.y) * s };
  };
  const mosso = useRef(false);
  useEffect(() => {
    if (!el) return;
    // lo scorrimento morbido del sito (Lenis) ascolta la rotellina su tutta la pagina e farebbe scorrere anche
    // mentre si ingrandisce: con questo segno lascia stare la tela, come fa con il menu e le foto ingrandite
    el.setAttribute('data-lenis-prevent', '');
    // se il riquadro cambia misura (finestra allargata, schermo girato) e si vedeva tutto, si rifà l'inquadratura
    const misure = new ResizeObserver(() => (interoRef.current ? rifai.current() : sposta((o) => ({ ...o }))));
    misure.observe(el);
    const punti = new Map<number, { x: number; y: number }>();
    let inizio: { d: number; k: number; cx: number; cy: number; t: Vista } | null = null;
    let ultimo: { x: number; y: number } | null = null;
    let totale = 0;
    const giu = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest('button, a, input, select')) return;
      // niente "cattura" del puntatore qui: col mouse il clic andrebbe alla tela invece che alla persona toccata
      // il primo dito (o il mouse) che si appoggia: non ce ne sono altri giù, quelli rimasti in elenco si tolgono
      if (e.isPrimary) { punti.clear(); inizio = null; }
      punti.set(e.pointerId, { x: e.clientX, y: e.clientY });
      ultimo = { x: e.clientX, y: e.clientY };
      totale = 0;
      mosso.current = false;
      if (punti.size === 2) {
        const [a, b] = [...punti.values()];
        const r = el.getBoundingClientRect();
        for (const id of punti.keys()) { try { el.setPointerCapture(id); } catch { /* già rilasciato */ } }
        inizio = { d: Math.hypot(a.x - b.x, a.y - b.y), k: tRef.current.k, cx: (a.x + b.x) / 2 - r.left, cy: (a.y + b.y) / 2 - r.top, t: tRef.current };
      }
    };
    const muovi = (e: PointerEvent) => {
      if (!punti.has(e.pointerId)) return;
      if (e.pointerType === 'mouse' && !e.buttons) { su(e); return; }
      punti.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (punti.size === 2 && inizio) {
        const [a, b] = [...punti.values()];
        setT(ingrandisci(inizio.t, inizio.k * (Math.hypot(a.x - b.x, a.y - b.y) / inizio.d), inizio.cx, inizio.cy));
        mosso.current = true;
        return;
      }
      if (ultimo) {
        const dx = e.clientX - ultimo.x, dy = e.clientY - ultimo.y;
        totale += Math.abs(dx) + Math.abs(dy);
        // si sta trascinando davvero: ora sì, la tela segue il puntatore anche se esce dal riquadro
        if (totale > 6 && !mosso.current) { mosso.current = true; try { el.setPointerCapture(e.pointerId); } catch { /* già rilasciato */ } }
        ultimo = { x: e.clientX, y: e.clientY };
        setT((o) => ({ ...o, x: o.x + dx, y: o.y + dy }));
      }
    };
    const su = (e: PointerEvent) => { punti.delete(e.pointerId); if (punti.size < 2) inizio = null; if (!punti.size) ultimo = null; else ultimo = [...punti.values()][0]; };
    const rotella = (e: WheelEvent) => {
      // se la pagina stava già scorrendo, il browser non la lascia fermare: allora scorre e basta, senza ingrandire;
      // altrimenti si ingrandisce e la pagina resta ferma. Mai le due cose insieme.
      if (!e.cancelable) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const cx = e.clientX - r.left, cy = e.clientY - r.top;
      setT((o) => ingrandisci(o, o.k * Math.exp(-e.deltaY * 0.0015), cx, cy));
    };
    el.addEventListener('pointerdown', giu);
    el.addEventListener('pointermove', muovi);
    // il rilascio si ascolta su tutta la finestra: la cosa toccata può sparire sotto il dito
    window.addEventListener('pointerup', su);
    window.addEventListener('pointercancel', su);
    el.addEventListener('wheel', rotella, { passive: false });
    return () => {
      misure.disconnect();
      cancelAnimationFrame(fotogramma.current);
      fotogramma.current = 0;
      el.removeEventListener('pointerdown', giu);
      el.removeEventListener('pointermove', muovi);
      window.removeEventListener('pointerup', su);
      window.removeEventListener('pointercancel', su);
      el.removeEventListener('wheel', rotella);
    };
  }, [el]);
  const zoom = (f: number) => {
    const el = ref.current;
    const w = el?.clientWidth || 600, h = el?.clientHeight || 400;
    setT((o) => ingrandisci(o, o.k * f, w / 2, h / 2));
  };
  /** Tutto il disegno dentro lo schermo, per largo e per alto, sotto il pulsante «Rami / Cerchio». */
  const tutto = () => {
    const el = ref.current;
    let r = misura.current?.() ?? null;
    if (!r) {
      const b = el?.querySelector<SVGGElement>(':scope > svg > g')?.getBBox();
      if (b?.width) r = { minX: b.x, maxX: b.x + b.width, minY: b.y, maxY: b.y + b.height };
    }
    if (!el || !r) return;
    const h = el.clientHeight - ALTO_FORMA, q = r;
    const inquadra = (w: number) => {
      const k = Math.min(1, (w - 24) / (q.maxX - q.minX || 1), (h - 24) / (q.maxY - q.minY || 1));
      return { k, x: w / 2 - ((q.minX + q.maxX) / 2) * k, y: ALTO_FORMA + h / 2 - ((q.minY + q.maxY) / 2) * k };
    };
    // se l'angolo in alto a destra finisse sotto i pulsanti, il disegno si stringe per lasciarli liberi
    const v = inquadra(el.clientWidth);
    const coperto = q.maxX * v.k + v.x > el.clientWidth - 64 && q.minY * v.k + v.y < 190;
    sposta(coperto ? inquadra(el.clientWidth - 64) : v);
    interoRef.current = true;
  };
  rifai.current = tutto;
  /** Quanto è grande il disegno, per sapere se è ancora quello di quando si è lasciata la pagina. */
  const misure = () => { const r = misura.current?.(); return r ? `${Math.round(r.maxX - r.minX)}x${Math.round(r.maxY - r.minY)}` : ''; };
  // `t` si legge sempre aggiornato, anche se la pagina non si è ridisegnata
  return { ref, get t() { return tRef.current; }, get intero() { return interoRef.current; }, setT, zoom, tutto, mosso, ascolta, misure };
}

/** Tornando a un albero già visto lo si ritrova com'era: stesso punto, stesso ingrandimento, stessa persona scelta. */
export function useAlberoLasciato(pz: ReturnType<typeof usePanZoom>, vista: string, forma: Forma | null, sel: string | null, setSel: (id: string | null) => void) {
  useMettiDaParte('tela', () => ({ vista, forma, sel, t: { ...pz.t }, w: pz.ref.current?.clientWidth, intero: pz.intero, misure: pz.misure() }));
  /** Al posto dell'inquadratura di partenza; false se non c'è niente da riprendere. */
  return (centra: (chi: string | null) => void): boolean => {
    const r = ripreso<{ vista: string; forma: Forma | null; sel: string | null; t: Vista; w?: number; intero?: boolean; misure?: string }>('tela', (x) => x.vista === vista);
    if (!r) return false;
    // chi vedeva tutto intero lo rivede intero. Se intanto lo schermo è girato, si è passati da rami a cerchio o il
    // disegno è cambiato, il punto di prima non è più quello: resta la persona scelta
    if (r.intero) pz.tutto();
    else if (r.w === pz.ref.current?.clientWidth && r.forma === forma && r.misure === pz.misure()) pz.setT(r.t);
    else if (r.sel) centra(r.sel);
    else pz.tutto();
    setSel(r.sel);
    return true;
  };
}

// ---------------------------------------------------------------- a rami o a cerchio

export type Forma = 'rami' | 'cerchio';
const VOCE_FORMA = 'albero-pdp-forma';
const ascoltaForma = new Set<() => void>();
let forma: Forma | null = null;
const leggiForma = (): Forma => (forma ??= (() => { try { return localStorage.getItem(VOCE_FORMA) === 'cerchio' ? 'cerchio' : 'rami'; } catch { return 'rami'; } })());
/** Come si guardano gli alberi, a rami o a cerchio: una scelta sola per tutte le pagine, ricordata sul dispositivo. */
export function useForma(): [Forma, (f: Forma) => void] {
  const f = useSyncExternalStore((x) => { ascoltaForma.add(x); return () => { ascoltaForma.delete(x); }; }, leggiForma, () => 'rami' as Forma);
  return [f, (n) => { forma = n; try { localStorage.setItem(VOCE_FORMA, n); } catch {} ascoltaForma.forEach((x) => x()); }];
}

/** Quanto spazio prende in alto quel pulsante: il disegno si inquadra sotto. */
export const ALTO_FORMA = 60;
/** Il pulsante sopra ogni albero per passare dai rami al cerchio; nell'albero di una persona (`apriVentaglio`) anche al ventaglio dei suoi antenati. */
export function CambiaForma({ ventaglio = false, apriVentaglio }: { ventaglio?: boolean; apriVentaglio?: (si: boolean) => void }) {
  const [scelta, cambia] = useForma(), f = ventaglio ? 'ventaglio' : scelta;
  const passa = (n: Forma) => { cambia(n); if (ventaglio) apriVentaglio?.(false); };
  return (
    <div className="ab-azioni ab-scelta-vista ab-forma" role="group" aria-label="Forma dell'albero">
      <button type="button" className={`ab-btn piccolo${f === 'rami' ? ' pieno' : ''}`} aria-pressed={f === 'rami'} onClick={() => passa('rami')}>Rami</button>
      <button type="button" className={`ab-btn piccolo${f === 'cerchio' ? ' pieno' : ''}`} aria-pressed={f === 'cerchio'} onClick={() => passa('cerchio')}>Cerchio</button>
      {apriVentaglio && <button type="button" className={`ab-btn piccolo${ventaglio ? ' pieno' : ''}`} aria-pressed={ventaglio} onClick={() => { if (!ventaglio) apriVentaglio(true); }}>Ventaglio</button>}
    </div>
  );
}

/** Il posto del disegno mentre si calcola: percentuale grande e barra in movimento. */
export function Calcolo({ testo, avanza }: { testo: string; avanza: number }) {
  const n = Math.round(avanza * 100);
  return (
    <div className="ab-calcolo" role="status">
      <p className="ab-carica">{testo}…</p>
      <p className="ab-perc">{n}%</p>
      <div className="ab-barra" role="progressbar" aria-label="Avanzamento del calcolo" aria-valuemin={0} aria-valuemax={100} aria-valuenow={n}>
        <div className="ab-barra-p" style={{ width: `${Math.max(6, n)}%` }} />
      </div>
      <p className="ab-nota">Sta calcolando: su un telefono può volerci anche un minuto.</p>
    </div>
  );
}

export function ComandiZoom({ zoom, centra, tutto }: { zoom: (f: number) => void; centra?: () => void; tutto: () => void }) {
  return (
    <div className="ab-zoom" role="group" aria-label="Ingrandimento">
      <button type="button" onClick={() => zoom(1.3)} aria-label="Ingrandisci" title="Ingrandisci">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
      </button>
      <button type="button" onClick={() => zoom(1 / 1.3)} aria-label="Rimpicciolisci" title="Rimpicciolisci">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14" /></svg>
      </button>
      {centra && (
        <button type="button" onClick={centra} aria-label="Rimetti al centro" title="Rimetti al centro">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="6.5" /><path d="M12 2v4M12 18v4M2 12h4M18 12h4" /></svg>
        </button>
      )}
      <button type="button" onClick={tutto} aria-label="Vedi tutto l'albero" title="Vedi tutto l'albero">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8V3h5M16 3h5v5M21 16v5h-5M8 21H3v-5" /><path d="M8 9h8v6H8z" /></svg>
      </button>
    </div>
  );
}

/** Scarica il PDF (sempre un foglio unico con tutto dentro) e, se c'è `ged`, anche il file GEDCOM per altri programmi di genealogia.
 *  Premendo il pulsante il file si scarica subito, senza passare da altre finestre. */
export function EsportaPdf({ scarica, ged }: { scarica: () => Promise<PdfPronto>; ged?: () => Promise<void> }) {
  const [occupato, setOccupato] = useState<'' | 'pdf' | 'ged'>('');
  const esegui = (cosa: 'pdf' | 'ged', fai: () => Promise<void>) => async () => { setOccupato(cosa); try { await fai(); } catch (e) { erroreAvviso(e); } finally { setOccupato(''); } };
  // libreria e caratteri si prendono prima, con calma
  useEffect(() => { const t = window.setTimeout(preparaPdf, 2500); return () => window.clearTimeout(t); }, []);
  const pdf = async () => {
    const f = await scarica();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(f.pdf);
    a.download = f.nome;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  };
  return (
    <div className="ab-esporta">
      <TastoScarica formato="PDF" spiega="Un foglio unico, da stampare" occupato={occupato === 'pdf'} spento={!!occupato} onClick={esegui('pdf', pdf)} />
      {ged && (
        <TastoScarica formato="GED" spiega="Per altri programmi di genealogia" occupato={occupato === 'ged'} spento={!!occupato} onClick={esegui('ged', ged)}
          title="File GEDCOM 7.0 con persone, famiglie, note, fonti e foto, per aprirlo in altri programmi di genealogia" />
      )}
    </div>
  );
}

/** Una scheda per scaricare: il formato scritto grande, sotto cosa serve, a destra il quadrato verde con la freccia. */
function TastoScarica({ formato, spiega, occupato, spento, onClick, title }: { formato: string; spiega: string; occupato: boolean; spento: boolean; onClick: () => void; title?: string }) {
  return (
    <button type="button" className="ab-scarica" disabled={spento} onClick={onClick} title={title} aria-label={`Scarica ${formato}: ${spiega}`}>
      <span className="ab-scarica-t"><b>{formato}</b><small>{occupato ? `Preparo il file ${formato}…` : spiega}</small></span>
      <span className="ab-scarica-i" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 4v11M7 10.5l5 5 5-5M5 19.5h14" /></svg></span>
    </button>
  );
}

/** Pulsante quadrato con le due frecce che girano: «scegli un'altra persona al posto di questa». */
export function TastoCambia({ onClick, etichetta }: { onClick: () => void; etichetta: string }) {
  return (
    <button type="button" className="ab-cambia" onClick={onClick} aria-label={etichetta} title={etichetta}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 9.5a8 8 0 0 1 14.2-3.2M19.5 14.5a8 8 0 0 1-14.2 3.2" /><path d="M19 3v4h-4M5 21v-4h4" /></svg>
    </button>
  );
}

/** Icone delle voci degli indici: tratto semplice, come disegnate a penna (24×24). */
const ICONE = {
  famiglie: <><circle cx="9" cy="7.5" r="3.5" /><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" /><path d="M16 4.2a3.5 3.5 0 0 1 0 6.6" /><path d="M18 14.3c2.1.7 3.5 2.6 3.5 5.7" /></>,
  albero: <><rect x="9" y="3" width="6" height="4.5" rx="1" /><rect x="2.5" y="16.5" width="6" height="4.5" rx="1" /><rect x="15.5" y="16.5" width="6" height="4.5" rx="1" /><path d="M12 7.5V12M5.5 16.5V12h13v4.5" /></>,
  unione: <><circle cx="9" cy="12" r="5.5" /><circle cx="15" cy="12" r="5.5" /></>,
  parenti: <><circle cx="6" cy="10" r="2.5" /><circle cx="18" cy="10" r="2.5" /><path d="M2 20c0-2.8 1.8-4.5 4-4.5s4 1.7 4 4.5M14 20c0-2.8 1.8-4.5 4-4.5s4 1.7 4 4.5" /><path d="M6 6.2C8.5 2.6 15.5 2.6 18 6.2" /></>,
  aggiungi: <><circle cx="9" cy="7.5" r="3.5" /><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" /><path d="M19 7v6M16 10h6" /></>,
  doppioni: <><rect x="8" y="8" width="12.5" height="12.5" rx="1.5" /><path d="M16 8V5A1.5 1.5 0 0 0 14.5 3.5h-9A1.5 1.5 0 0 0 4 5v9.5A1.5 1.5 0 0 0 5.5 16H8" /></>,};
export type Icona = keyof typeof ICONE;

export type Voce = { testo: string; icona?: Icona; href?: string; onClick?: () => void; dopo?: string; evidente?: boolean };

/** Un indice: la voce a sinistra, a destra un numero o la freccia. */
export function Indice({ voci, etichetta }: { voci: Voce[]; etichetta: string }) {
  return (
    <nav className="ab-indice" aria-label={etichetta}>
      {voci.map((v) => {
        const dentro = <>{v.icona && <svg className="ab-voce-i" viewBox="0 0 24 24" aria-hidden="true">{ICONE[v.icona]}</svg>}<span className="ab-voce-t">{v.testo}</span><span className="ab-voce-d">{v.dopo ?? '→'}</span></>;
        const cls = `ab-voce${v.evidente ? ' evidente' : ''}`;
        return v.onClick
          ? <button key={v.testo} type="button" className={cls} onClick={v.onClick}>{dentro}</button>
          : <a key={v.testo} className={cls} href={v.href}>{dentro}</a>;
      })}
    </nav>
  );
}

/** Un numero da aumentare o diminuire, con l'etichetta sopra: [ − | 3 | + ]. */
export function Contatore({ etichetta, valore, min = 0, max = 99, onChange }: { etichetta: string; valore: number; min?: number; max?: number; onChange: (v: number) => void }) {
  return (
    <div className="ab-contatore">
      <span className="ab-lab">{etichetta}</span>
      <div className="ab-contatore-r" role="group" aria-label={etichetta}>
        <button type="button" disabled={valore <= min} onClick={() => onChange(valore - 1)} aria-label={`${etichetta}: una in meno`}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14" /></svg>
        </button>
        <output aria-live="polite">{valore}</output>
        <button type="button" disabled={valore >= max} onClick={() => onChange(valore + 1)} aria-label={`${etichetta}: una in più`}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
        </button>
      </div>
    </div>
  );
}

/** Testo con gli indirizzi web al posto giusto: al posto dell'indirizzo lungo (che uscirebbe dallo schermo) un collegamento breve. */
export function TestoConLink({ testo }: { testo: string }) {
  const parti = testo.split(/(https?:\/\/[^\s<>"]+[^\s<>".,;:)\]])/g);
  return <>{parti.map((x, i) => (i % 2 ? <a key={i} className="ab-link" href={x} target="_blank" rel="noopener noreferrer">{nomeLink(x)}</a> : x))}</>;
}

function nomeLink(u: string): string {
  let h = '';
  try { h = new URL(u).hostname.replace(/^www\./, ''); } catch { return 'apri il collegamento'; }
  if (h.includes('antenati')) return "vedi l'atto";
  if (h.includes('familysearch')) return 'vedi su FamilySearch';
  return h;
}
