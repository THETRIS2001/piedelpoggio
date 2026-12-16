// "Come siamo parenti?": due persone, la parentela in parole semplici e il percorso disegnato.

import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { Persona } from '../../lib/albero/tipi';
import { nomeCompleto, figlioDi, type Grafo } from '../../lib/albero/grafo';
import { parentela, type Relazione, type Pezzo } from '../../lib/albero/parentela';
import { useAlbero, vai, link } from './negozio';
import { CartaPersona, usePanZoom, ComandiZoom, EsportaPdf } from './ui';
import { ScegliPersonaAvanzata } from './filtri';
import { pdfDaSvg } from './pdf';
import { scaricaGed } from './ged';
import { disponiInteroMemo, scegliPersone } from './intero-disegno';
import { NodoSvg, useCaratteri, misuraNodi, type Nodo } from './disegno';

/** I colori delle persone nominate nella frase (le due persone scelte restano scure, come nel disegno). */
const TINTE = ['#b0472c', '#2d5a8c', '#97701b', '#7a3d6e', '#1f7a7a', '#5c4a8a', '#8a3b3b'];
type Colori = Map<string, string>;
/** Chi è nominato nella frase della strada mostrata (anche con parole come «bisnonno»): un colore per persona,
 *  nell'ordine in cui si legge. Scelta di Marco del 14/12/2026: colorati i nomi e le parole di parentela. */
function coloriDi(r: Relazione | undefined, aId: string, bId: string): Colori {
  const m: Colori = new Map();
  let i = 0;
  for (const p of [...(r?.pezziBreve || []), ...(r?.breve ? [] : r?.pezzi || [])]) {
    if (!p.id || m.has(p.id)) continue;
    m.set(p.id, p.id === aId || p.id === bId ? 'scuro' : TINTE[i++ % TINTE.length]);
  }
  return m;
}

/** Una frase con le persone colorate come i loro riquadri; col mouse sopra si accende anche il riquadro. */
function Frase({ pezzi, testo, colori, acceso, accendi }: { pezzi?: Pezzo[]; testo: string; colori: Colori; acceso: string | null; accendi: (id: string | null) => void }) {
  if (!pezzi) return <>{testo}</>;
  return (
    <>
      {pezzi.map((p, i) => {
        const c = p.id ? colori.get(p.id) : undefined;
        if (!c) return <Fragment key={i}>{p.t}</Fragment>;
        return (
          <span key={i} className={`ab-nom${c === 'scuro' ? ' scuro' : ''}${acceso === p.id ? ' acceso' : ''}`} style={c === 'scuro' ? undefined : ({ '--col': c } as CSSProperties)}
            onPointerEnter={(e) => e.pointerType === 'mouse' && accendi(p.id!)} onPointerLeave={(e) => e.pointerType === 'mouse' && accendi(null)}>{p.t}</span>
        );
      })}
    </>
  );
}

/** Di che parentela si tratta: di sangue (antenati in comune) o no (per matrimonio). */
function tipoDi(r: Relazione): { corto: string; lungo: string } | null {
  if (r.tipo === 'sangue') return { corto: 'Di sangue', lungo: 'Parentela di sangue' };
  if (r.tipo === 'acquisita') return { corto: 'Per matrimonio', lungo: 'Parentela per matrimonio (non di sangue)' };
  if (r.tipo === 'collegamento') return { corto: 'Per matrimoni', lungo: 'Collegamento per matrimoni (non di sangue)' };
  return null;
}

/** La riga piccola sotto la frase grande quando si guarda una strada diversa dalla prima: cos'è, e come tornare alla prima. */
function rigaAltra(cur: Relazione, prima: Relazione): { testo: string; torna: string } {
  if (prima.tipo === 'sangue' && cur.tipo !== 'sangue') return { testo: 'Questa è una parentela per matrimonio, non di sangue.', torna: 'Torna alla parentela di sangue' };
  if (prima.tipo === 'sangue' && cur.tipo === 'sangue') return { testo: "Questa è un'altra strada di sangue.", torna: 'Torna alla strada di sangue più stretta' };
  return { testo: "Questa è un'altra strada.", torna: 'Torna alla prima strada' };
}

export default function Parentela({ a, b }: { a?: string; b?: string }) {
  const { grafo: g } = useAlbero();
  const A = a ? g?.get(a) : undefined, B = b ? g?.get(b) : undefined;
  const rel = useMemo(() => (g && A && B ? parentela(g, A.id, B.id) : null), [g, A?.id, B?.id]);
  // la strada mostrata (la scritta grande, l'albero, il passo per passo): la più breve, o quella scelta tra le altre
  const [strada, setStrada] = useState(0);
  useEffect(() => setStrada(0), [A?.id, B?.id]);
  const alto = useRef<HTMLDivElement>(null);
  const mostra = (i: number) => { setStrada(i); alto.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  // la persona accesa col mouse (nella frase o nel disegno)
  const [acceso, accendi] = useState<string | null>(null);
  const cur = rel && rel.length ? rel[Math.min(strada, rel.length - 1)] : undefined;
  const colori = useMemo(() => (cur && A && B ? coloriDi(cur, A.id, B.id) : new Map() as Colori), [cur, A?.id, B?.id]);
  const F = (r: Relazione, breve = false) => <Frase pezzi={breve ? r.pezziBreve : r.pezzi} testo={breve ? r.breve! : r.frase} colori={colori} acceso={acceso} accendi={accendi} />;
  if (!g) return null;
  const scegli = (lato: 'a' | 'b', p: Persona) => vai(`parentela/${lato === 'a' ? p.id : a || '_'}/${lato === 'b' ? p.id : b || ''}`.replace(/\/$/, ''), true);
  return (
    <div>
      <h2 className="ab-h2">Come siamo parenti?</h2>
      <p className="ab-nota">Scegli due persone: il sito trova gli antenati in comune e ti dice la parentela, anche quando le strade sono più di una.</p>
      <div className="ab-due parentela">
        <div className="ab-campo">
          <span className="ab-lab">Prima persona</span>
          {A ? <div className="ab-cella con-mini"><CartaPersona p={A} g={g} /><button type="button" className="ab-mini no-min-h" onClick={() => vai(`parentela/_/${b || ''}`, true)}>Cambia</button></div>
            : <ScegliPersonaAvanzata onScegli={(p) => scegli('a', p)} escludi={B ? [B.id] : []} />}
        </div>
        <div className="ab-campo">
          <span className="ab-lab">Seconda persona</span>
          {B ? <div className="ab-cella con-mini"><CartaPersona p={B} g={g} /><button type="button" className="ab-mini no-min-h" onClick={() => vai(`parentela/${a || '_'}`, true)}>Cambia</button></div>
            : <ScegliPersonaAvanzata onScegli={(p) => scegli('b', p)} escludi={A ? [A.id] : []} />}
        </div>
      </div>
      {A && B && (
        <p><button className="ab-btn piccolo" onClick={() => vai(`parentela/${B.id}/${A.id}`, true)}>⇄ Scambia</button></p>
      )}
      {rel && (
        rel.length === 0 || !cur ? (
          <div className="ab-risultato"><p className="ab-frase">Nell'albero non c'è (ancora) nessun legame tra {nomeCompleto(A)} e {nomeCompleto(B)}.</p><p className="ab-nota">Forse mancano dei genitori o dei nonni: completando l'albero il legame potrebbe comparire.</p></div>
        ) : (
          <>
            <div className="ab-risultato" ref={alto}>
              {tipoDi(cur) && <p className="ab-tipo-par">{tipoDi(cur)!.lungo}</p>}
              {cur.breve ? (
                <>
                  <p className="ab-frase">{F(cur, true)}</p>
                  <p className="ab-nota">{F(cur)}.</p>
                </>
              ) : <p className="ab-frase">{F(cur)}.</p>}
              {strada > 0 && <p className="ab-nota ab-altra-strada">{rigaAltra(cur, rel[0]).testo} <button className="ab-mini" onClick={() => mostra(0)}>{rigaAltra(cur, rel[0]).torna}</button></p>}
              {cur.grado != null && cur.grado > 0 && <p className="ab-grado">Parenti di <b>{cur.grado}° grado</b> (come si conta per legge){cur.grado > 6 ? ': oltre il 6° grado per la legge non si è più parenti, ma per il paese sì!' : ''}</p>}
            </div>
            <div className="ab-par-albero">
              <AlberoStrada key={`${A!.id}-${B!.id}-${strada}`} g={g} r={cur} aId={A!.id} bId={B!.id} colori={colori} acceso={acceso} accendi={accendi} />
            </div>
            <details className="ab-strada">
              <summary>Il percorso passo per passo</summary>
              <Percorso g={g} r={cur} />
            </details>
            {rel.length > 1 && (
              <section className="ab-sez">
                <h3 className="ab-h3">Sono parenti anche per {rel.length === 2 ? "un'altra strada" : `altre ${rel.length - 1} strade`}</h3>
                {rel.map((r, i) => ({ r, i })).filter((x) => x.i !== strada).slice(0, 5).map(({ r, i }) => (
                  <details key={i} className="ab-strada">
                    <summary>{tipoDi(r) ? `${tipoDi(r)!.corto}: ` : ''}{r.frase}{r.grado ? ` — ${r.grado}° grado` : ''}</summary>
                    <p><button className="ab-btn piccolo" onClick={() => mostra(i)}>Mostra nell'albero</button></p>
                    <Percorso g={g} r={r} />
                  </details>
                ))}
              </section>
            )}
          </>
        )
      )}
    </div>
  );
}

/** Chi è `p` per la persona del passo prima, da leggere di seguito al suo nome: «il padre è:», «la figlia è:», «la moglie è:». */
function legame(g: Grafo, prima: Persona, p: Persona): string {
  const F = p.sesso === 'F', M = p.sesso === 'M';
  if (prima.padre_id === p.id || prima.madre_id === p.id) return F ? 'la madre è:' : M ? 'il padre è:' : 'il genitore è:';
  if (p.padre_id === prima.id || p.madre_id === prima.id) return F ? 'la figlia è:' : 'il figlio è:';
  if (g.coniugi(p).some((c) => c.coniuge.id === prima.id)) return F ? 'la moglie è:' : M ? 'il marito è:' : 'il coniuge è:';
  if (g.figli(prima).some((f) => f.padre_id === p.id || f.madre_id === p.id)) return 'ha avuto figli con:';
  return '';
}

/** La freccia tra due passi, con scritto chi è la persona che segue. */
function Freccia({ g, prima, p }: { g: Grafo; prima: Persona; p: Persona }) {
  const t = legame(g, prima, p);
  return <div className="ab-perc-freccia"><span aria-hidden="true">↓</span>{t && <small>{t}</small>}</div>;
}

function Percorso({ g, r }: { g: NonNullable<ReturnType<typeof useAlbero>['grafo']>; r: Relazione }) {
  const ps = r.percorso.map((id) => g.get(id)).filter(Boolean) as Persona[];
  if (r.tipo === 'sangue' && r.su > 0 && r.giu > 0) {
    const comune = ps[r.su];
    const sinistra = ps.slice(0, r.su).reverse(); // dall'antenato giù verso A
    const destra = ps.slice(r.su + 1); // dall'antenato giù verso B
    const altri = r.comuni.filter((x) => x !== comune.id).map((x) => g.get(x)).filter(Boolean) as Persona[];
    return (
      <div className="ab-percorso">
        <div className="ab-perc-cima">
          <small>{altri.length ? 'Antenati in comune' : 'Antenato in comune'}</small>
          <div className="ab-perc-coppia">
            <CartaPersona p={comune} g={g} piccola evidenzia />
            {altri.map((x) => <CartaPersona key={x.id} p={x} g={g} piccola evidenzia />)}
          </div>
        </div>
        <div className="ab-perc-rami">
          <div>{sinistra.map((p, i) => <div key={p.id} className="ab-perc-passo"><Freccia g={g} prima={i ? sinistra[i - 1] : comune} p={p} /><CartaPersona p={p} g={g} piccola evidenzia={i === sinistra.length - 1} /></div>)}</div>
          <div>{destra.map((p, i) => <div key={p.id} className="ab-perc-passo"><Freccia g={g} prima={i ? destra[i - 1] : comune} p={p} /><CartaPersona p={p} g={g} piccola evidenzia={i === destra.length - 1} /></div>)}</div>
        </div>
      </div>
    );
  }
  return (
    <div className="ab-percorso lineare">
      {ps.map((p, i) => (
        <div key={p.id + i} className="ab-perc-passo">
          {i > 0 && <Freccia g={g} prima={ps[i - 1]} p={p} />}
          <CartaPersona p={p} g={g} piccola evidenzia={i === 0 || i === ps.length - 1} />
        </div>
      ))}
    </div>
  );
}

/**
 * L'albero della parentela: tutti i discendenti dell'antenato in comune (o solo il ramo), con le due persone
 * in scuro, il ramo che le unisce in colore e il resto più chiaro.
 */
function AlberoStrada({ g, r, aId, bId, colori, acceso, accendi }: { g: Grafo; r: Relazione; aId: string; bId: string; colori: Colori; acceso: string | null; accendi: (id: string | null) => void }) {
  const caratteri = useCaratteri();
  const [tutto, setTutto] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const ramo = useMemo(() => new Set([...r.percorso, ...r.comuni]), [r]);
  const conAlbero = r.comuni.length > 0;
  const S = useMemo(() => {
    const s = new Set<string>(ramo);
    // i coniugi di chi sta sul ramo: le coppie restano unite
    for (const x of ramo) for (const { coniuge } of g.coniugi(g.get(x)!)) s.add(coniuge.id);
    if (tutto && conAlbero) for (const c of r.comuni) for (const x of scegliPersone(g, c, 0)) s.add(x);
    return s;
  }, [g, ramo, tutto, conAlbero, r.comuni]);
  // solo il ramo: tutto nell'ordine della strada, da sinistra (prima persona) a destra (seconda)
  const d = useMemo(() => disponiInteroMemo(g, S, aId, undefined, tutto && conAlbero ? undefined : r.percorso), [g, S, aId, caratteri, r, tutto, conAlbero]);
  useMemo(() => misuraNodi(d.nodi, g), [d, g]);
  const nodi: Nodo[] = useMemo(() => d.nodi.map((n) => {
    const centro = n.id === aId || n.id === bId;
    const c = n.id ? colori.get(n.id) : undefined;
    return { ...n, centro, ramo: !centro && ramo.has(n.id!), spento: !ramo.has(n.id!) && !c, colore: c && c !== 'scuro' ? c : undefined, acceso: !!n.id && n.id === acceso && !!c };
  }), [d, ramo, aId, bId, colori, acceso]);
  // col mouse su un riquadro di chi è nella frase, si accende anche il suo nome
  const sopra = (e: { pointerType: string; target: EventTarget }) => {
    if (e.pointerType !== 'mouse') return;
    const id = (e.target as Element).closest('[data-id]')?.getAttribute('data-id') || null;
    accendi(id && colori.has(id) ? id : null);
  };
  // le linee del ramo: genitore → figlio e marito – moglie, nell'ordine del percorso
  const linee = useMemo(() => {
    const out: string[] = [];
    const ps = r.percorso;
    for (let i = 1; i < ps.length; i++) {
      const x = g.get(ps[i - 1]), y = g.get(ps[i]);
      if (!x || !y) continue;
      // il legame con l'altro genitore si vede: anche la linea del suo matrimonio è in colore
      const conAltro = (f: { padre_id?: string | null; madre_id?: string | null }, gid: string) => {
        const altro = f.padre_id === gid ? f.madre_id : f.padre_id;
        if (altro) out.push(d.nozze[[gid, altro].sort().join('|')]);
      };
      if (y.padre_id === x.id || y.madre_id === x.id) { out.push(d.lineaFiglio[y.id]); conAltro(y, x.id); }
      else if (x.padre_id === y.id || x.madre_id === y.id) { out.push(d.lineaFiglio[x.id]); conAltro(x, y.id); }
      else out.push(d.nozze[[x.id, y.id].sort().join('|')]);
    }
    if (r.comuni.length === 2) out.push(d.nozze[[...r.comuni].sort().join('|')]);
    return out.filter(Boolean);
  }, [d, r, g]);
  const pz = usePanZoom();
  // si inquadra il ramo intero, non tutto l'albero
  const centra = () => {
    const el = pz.ref.current;
    if (!el) return;
    const nn = nodi.filter((n) => ramo.has(n.id!));
    if (!nn.length) return;
    const x0 = Math.min(...nn.map((n) => n.x - (n.w ?? 0) / 2)), x1 = Math.max(...nn.map((n) => n.x + (n.w ?? 0) / 2));
    const y0 = Math.min(...nn.map((n) => n.y - d.hr / 2)), y1 = Math.max(...nn.map((n) => n.y - d.hr / 2 + (n.h ?? d.hr)));
    const w = el.clientWidth, h = el.clientHeight;
    const k = Math.max(0.2, Math.min(1, (w - 48) / (x1 - x0 || 1), (h - 48) / (y1 - y0 || 1)));
    pz.setT({ k, x: w / 2 - ((x0 + x1) / 2) * k, y: h / 2 - ((y0 + y1) / 2) * k });
  };
  useEffect(() => { centra(); setSel(null); }, [d]);
  const clic = (n: Nodo) => { if (!pz.mosso.current && n.id) setSel(n.id === sel ? null : n.id); };
  const scelta = sel ? g.get(sel) : null;
  return (
    <div className="ab-par-tela">
      <div className="ab-vista-t">
        <p className="ab-nota">In scuro le due persone, in verde il ramo che le unisce{conAlbero && tutto ? '; più chiari gli altri discendenti degli antenati in comune' : ''}. Chi è nominato nella frase ha lo stesso colore qui. Tocca una persona per vederla.</p>
        {conAlbero && (
          <div className="ab-azioni ab-scelta-vista" role="group" aria-label="Cosa mostrare">
            <button className={`ab-btn piccolo${!tutto ? ' pieno' : ''}`} aria-pressed={!tutto} onClick={() => setTutto(false)}>Solo il ramo</button>
            <button className={`ab-btn piccolo${tutto ? ' pieno' : ''}`} aria-pressed={tutto} onClick={() => setTutto(true)}>Tutto l'albero</button>
          </div>
        )}
      </div>
      <div className="ab-tela" ref={pz.ref} onPointerOver={sopra} onPointerLeave={() => accendi(null)}>
        <svg width="100%" height="100%">
          <g transform={`translate(${pz.t.x},${pz.t.y}) scale(${pz.t.k})`}>
            <g className="ab-archi spento">
              {d.archi.map((a, i) => <path key={'a' + i} d={a.d} className="fam" style={{ stroke: a.c }} />)}
              {d.coppie.map((a, i) => <path key={'c' + i} d={a} className="coppia" />)}
            </g>
            <g className="ab-archi">
              {linee.map((l, i) => <path key={'r' + i} d={l} className="ramo" />)}
            </g>
            {nodi.map((n) => <NodoSvg key={n.k} n={n} g={g} sel={sel === n.id && !n.centro} onClick={clic} />)}
          </g>
        </svg>
        <ComandiZoom zoom={pz.zoom} centra={centra} />
      </div>
      <EsportaPdf scarica={() => pdfDaSvg(pz.ref.current!.querySelector('svg')!, `Come sono parenti ${nomeCompleto(g.get(aId)!)} e ${nomeCompleto(g.get(bId)!)}`)} ged={() => scaricaGed(g, nodi.map((n) => n.id), `Come sono parenti ${nomeCompleto(g.get(aId)!)} e ${nomeCompleto(g.get(bId)!)}`)} />
      {scelta && (
        <div className="ab-selezione">
          <CartaPersona p={scelta} g={g} sotto={figlioDi(g, scelta)} />
          <div className="ab-azioni">
            <a className="ab-btn pieno" href={link(`p/${scelta.id}`)}>Apri la scheda</a>
            <a className="ab-btn" href={link(`intero/${scelta.id}`)}>La sua famiglia</a>
          </div>
        </div>
      )}
    </div>
  );
}
