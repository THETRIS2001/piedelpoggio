// "Come siamo parenti?": due persone, la parentela in parole semplici e il percorso disegnato.

import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { Persona } from '../../lib/albero/tipi';
import { nomeCompleto, figlioDi, type Grafo } from '../../lib/albero/grafo';
import { parentela, type Relazione, type Pezzo } from '../../lib/albero/parentela';
import { useAlbero, vai, link, chiudi, useStatoPagina, useQuandoCambia } from './negozio';
import { CartaPersona, useMostraScelta, useAlberoLasciato, usePanZoom, ComandiZoom, CambiaForma, useForma, ALTO_FORMA, EsportaPdf, TastoCambia, Calcolo } from './ui';
import { cerchioDi } from './cerchio';
import { ScegliPersonaAvanzata } from './filtri';
import { pdfDaSvg, type RigaSopra } from './pdf';
import { scaricaGed } from './ged';
import { scegliPersone, percorsoDi, lineeTra, type DisegnoIntero } from './intero-disegno';
import { useDisegno } from './paese';
import { NodoSvg, useCaratteri, misuraNodi, vistaPersona, type Nodo } from './disegno';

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

/** La frase in testa al PDF, con gli stessi colori dei riquadri: senza, sul foglio non si capirebbe chi è colorato e perché.
 *  Con una persona scelta i riquadri non hanno i colori della frase, e allora non li ha neanche la frase. */
function frasePdf(r: Relazione, colori: Colori, conColori: boolean): RigaSopra[] {
  const pezzi = (q: Pezzo[] | undefined, testo: string) => (q || [{ t: testo }]).map((p) => {
    const c = conColori && p.id ? colori.get(p.id) : undefined;
    return { t: p.t, colore: c && c !== 'scuro' ? c : undefined, sotto: c === 'scuro' };
  });
  const punto = { t: '.' }, tipo = tipoDi(r), frase = [...pezzi(r.pezzi, r.frase), punto];
  return [
    ...(tipo ? [{ stile: 'tipo' as const, pezzi: [{ t: tipo.lungo }] }] : []),
    ...(r.breve ? [{ stile: 'frase' as const, pezzi: pezzi(r.pezziBreve, r.breve) }, { stile: 'nota' as const, pezzi: frase }] : [{ stile: 'frase' as const, pezzi: frase }]),
    ...(r.grado ? [{ stile: 'nota' as const, pezzi: [{ t: 'Parenti di ' }, { t: `${r.grado}° grado`, forte: true }, { t: ` (come si conta per legge)${oltreLegge(r.grado)}` }] }] : []),
  ];
}
const oltreLegge = (grado: number) => (grado > 6 ? ': oltre il 6° grado per la legge non si è più parenti, ma per il paese sì!' : '');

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
  const [strada, setStrada] = useStatoPagina('strada', 0);
  useQuandoCambia(() => setStrada(0), [a, b]);
  const alto = useRef<HTMLDivElement>(null);
  const mostra = (i: number) => { setStrada(i); alto.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  // la persona accesa col mouse (nella frase o nel disegno)
  const [acceso, accendi] = useState<string | null>(null);
  const cur = rel && rel.length ? rel[Math.min(strada, rel.length - 1)] : undefined;
  const colori = useMemo(() => (cur && A && B ? coloriDi(cur, A.id, B.id) : new Map() as Colori), [cur, A?.id, B?.id]);
  const F = (r: Relazione, breve = false) => <Frase pezzi={breve ? r.pezziBreve : r.pezzi} testo={breve ? r.breve! : r.frase} colori={colori} acceso={acceso} accendi={accendi} />;
  if (!g) return null;
  const scegli = (lato: 'a' | 'b', p: Persona) => chiudi(`parentela/${lato === 'a' ? p.id : a || '_'}/${lato === 'b' ? p.id : b || ''}`.replace(/\/$/, ''));
  // cambiando una persona di una coppia, quella coppia resta la pagina di prima
  const cambia = (h: string) => vai(h, !(A && B));
  return (
    <div>
      <h2 className="ab-h2">Come siamo parenti?</h2>
      <p className="ab-nota">Scegli due persone: il sito trova gli antenati in comune e ti dice la parentela, anche quando le strade sono più di una.</p>
      <div className={`ab-due parentela${A && B ? ' con-scambia' : ''}`}>
        <div className="ab-campo">
          <span className="ab-lab">Prima persona</span>
          {A ? <CartaPersona p={A} g={g} statica nomeHref={link(`p/${A.id}`)} accantoNome={<TastoCambia etichetta="Cambia la prima persona" onClick={() => cambia(`parentela/_/${b || ''}`)} />} />
            : <ScegliPersonaAvanzata onScegli={(p) => scegli('a', p)} escludi={B ? [B.id] : []} />}
        </div>
        {/* scambia le due persone: al centro, tra i due nomi */}
        {A && B && (
          <button type="button" className="ab-scambia" onClick={() => vai(`parentela/${B.id}/${A.id}`, true)} aria-label="Scambia le due persone" title="Scambia le due persone">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4" /></svg>
          </button>
        )}
        <div className="ab-campo">
          <span className="ab-lab">Seconda persona</span>
          {B ? <CartaPersona p={B} g={g} statica nomeHref={link(`p/${B.id}`)} accantoNome={<TastoCambia etichetta="Cambia la seconda persona" onClick={() => cambia(`parentela/${a || '_'}`)} />} />
            : <ScegliPersonaAvanzata onScegli={(p) => scegli('b', p)} escludi={A ? [A.id] : []} />}
        </div>
      </div>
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
              {cur.grado != null && cur.grado > 0 && <p className="ab-grado">Parenti di <b>{cur.grado}° grado</b> (come si conta per legge){oltreLegge(cur.grado)}</p>}
            </div>
            <div className="ab-par-albero">
              <AlberoStrada key={`${A!.id}-${B!.id}-${strada}`} g={g} r={cur} aId={A!.id} bId={B!.id} colori={colori} acceso={acceso} accendi={accendi} />
            </div>
            {rel.length > 1 && (
              <section className="ab-sez">
                <h3 className="ab-h3">Sono parenti anche per {rel.length === 2 ? "un'altra strada" : `altre ${rel.length - 1} strade`}</h3>
                {rel.map((r, i) => ({ r, i })).filter((x) => x.i !== strada).slice(0, 5).map(({ r, i }) => (
                  <div key={i} className="ab-strada">
                    <p className="ab-strada-t">{tipoDi(r) ? `${tipoDi(r)!.corto}: ` : ''}{r.frase}{r.grado ? ` — ${r.grado}° grado` : ''}</p>
                    <p><button className="ab-btn piccolo" onClick={() => mostra(i)}>Mostra nell'albero</button></p>
                  </div>
                ))}
              </section>
            )}
          </>
        )
      )}
    </div>
  );
}

const VUOTO: DisegnoIntero = { hr: 0, nodi: [], archi: [], coppie: [], minX: 0, maxX: 1, minY: 0, maxY: 1, quante: 0, lineaFiglio: {}, nozze: {}, coloreFiglio: {}, riga: {}, righeCoppie: {} } as unknown as DisegnoIntero;

/**
 * L'albero della parentela: tutti i discendenti dell'antenato in comune (o solo il ramo), con le due persone
 * in scuro, il ramo che le unisce in colore e il resto più chiaro.
 */
function AlberoStrada({ g, r, aId, bId, colori, acceso, accendi }: { g: Grafo; r: Relazione; aId: string; bId: string; colori: Colori; acceso: string | null; accendi: (id: string | null) => void }) {
  const caratteri = useCaratteri();
  const [chiesto, setTutto] = useStatoPagina('parentela-tutto', false);
  const [sel, setSel] = useState<string | null>(null);
  const riquadroScelto = useMostraScelta(sel);
  const ramo = useMemo(() => new Set([...r.percorso, ...r.comuni]), [r]);
  const conAlbero = r.comuni.length > 0;
  const [delRamo, diTutti] = useMemo(() => {
    const s = new Set<string>(ramo);
    // i coniugi di chi sta sul ramo: le coppie restano unite
    for (const x of ramo) for (const { coniuge } of g.coniugi(g.get(x)!)) s.add(coniuge.id);
    const t = new Set(s);
    for (const c of r.comuni) for (const x of scegliPersone(g, c, 0)) t.add(x);
    return [s, t];
  }, [g, ramo, r.comuni]);
  // se il ramo è già tutto l'albero (due fratelli senza altri parenti sotto) non c'è niente da scegliere
  const daScegliere = conAlbero && diTutti.size > delRamo.size, tutto = daScegliere && chiesto;
  const S = tutto ? diTutti : delRamo;
  // solo il ramo: tutto nell'ordine della strada, da sinistra (prima persona) a destra (seconda)
  const calcolo = useDisegno(g, S, aId, caratteri, tutto ? undefined : r.percorso);
  // mentre si calcola in sottofondo il disegno è vuoto: al suo posto si vede la barra
  const dRighe = calcolo.d ?? VUOTO;
  useMemo(() => misuraNodi(dRighe.nodi, g), [dRighe, g]);
  // a cerchio: l'antenato in comune al centro, i suoi discendenti sugli anelli
  const [forma] = useForma();
  const d = useMemo(() => (forma === 'cerchio' && dRighe !== VUOTO ? cerchioDi(g, dRighe) : dRighe), [g, dRighe, forma]);
  // chi si tocca va nel riquadro scuro con il suo ramo in evidenza, come negli altri alberi; se no si vede la strada tra le due persone
  const percorso = useMemo(() => (sel ? percorsoDi(g, d, sel) : null), [g, d, sel]);
  const nodi: Nodo[] = useMemo(() => d.nodi.map((n) => {
    if (percorso) return { ...n, centro: n.id === sel, ramo: n.id !== sel && percorso.has(n.id!), spento: !percorso.has(n.id!) };
    const centro = n.id === aId || n.id === bId;
    const c = n.id ? colori.get(n.id) : undefined;
    return { ...n, centro, ramo: !centro && ramo.has(n.id!), spento: !ramo.has(n.id!) && !c, colore: c && c !== 'scuro' ? c : undefined, acceso: !!n.id && n.id === acceso && !!c };
  }), [d, ramo, aId, bId, colori, acceso, percorso, sel]);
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
  const pz = usePanZoom(() => (d.tondo ? d : null));
  // si inquadra il ramo intero, non tutto l'albero
  const centra = (chi: string | null = sel) => {
    const el = pz.ref.current;
    if (!el) return;
    const nn = nodi.filter((n) => ramo.has(n.id!) || n.id === chi);
    if (!nn.length) return;
    // chi è scelto va nel mezzo, come negli altri alberi
    const f = chi ? nn.find((n) => n.id === chi) : null;
    if (f) { pz.setT(vistaPersona(f, nn, d.hr, el.clientWidth, el.clientHeight - ALTO_FORMA, ALTO_FORMA)); return; }
    if (d.tondo) {
      const inquadra = (w: number) => {
        const k = Math.min(1, (w - 12) / (d.maxX - d.minX), (el.clientHeight - ALTO_FORMA - 8) / (d.maxY - d.minY));
        return { k, x: w / 2 - ((d.minX + d.maxX) / 2) * k, y: (el.clientHeight + ALTO_FORMA) / 2 - ((d.minY + d.maxY) / 2) * k };
      };
      // se qualcuno del ramo finisse sotto i pulsanti dello zoom, il disegno si stringe per lasciarli liberi
      const v = inquadra(el.clientWidth);
      const coperto = nn.some((n) => (n.x + (n.w ?? 0) / 2) * v.k + v.x > el.clientWidth - 64 && (n.y - (n.h ?? d.hr) / 2) * v.k + v.y < 190);
      pz.setT(coperto ? inquadra(el.clientWidth - 64) : v);
      return;
    }
    const x0 = Math.min(...nn.map((n) => n.x - (n.w ?? 0) / 2)), x1 = Math.max(...nn.map((n) => n.x + (n.w ?? 0) / 2));
    const y0 = Math.min(...nn.map((n) => n.y - d.hr / 2)), y1 = Math.max(...nn.map((n) => n.y - d.hr / 2 + (n.h ?? d.hr)));
    const w = el.clientWidth, h = el.clientHeight - ALTO_FORMA;
    const k = Math.max(0.2, Math.min(1, (w - 48) / (x1 - x0 || 1), (h - 48) / (y1 - y0 || 1)));
    pz.setT({ k, x: w / 2 - ((x0 + x1) / 2) * k, y: ALTO_FORMA + h / 2 - ((y0 + y1) / 2) * k });
  };
  const vista = [aId, bId, r.frase, tutto].join('|'), vistaPrima = useRef('');
  const riprendi = useAlberoLasciato(pz, vista, forma, sel, setSel);
  useEffect(() => {
    // da rami a cerchio (e viceversa) chi si è scelto resta scelto
    const resta = vistaPrima.current === vista && d.nodi.some((n) => n.id === sel) ? sel : null;
    vistaPrima.current = vista;
    if (d === VUOTO) return;
    // all'apertura si vede per intero; chi era scelto (cambiando forma) resta inquadrato
    if (!riprendi(centra)) { if (resta) centra(resta); else pz.tutto(); setSel(resta); }
  }, [d]);
  const clic = (n: Nodo) => { if (!pz.mosso.current && n.id) setSel(n.id === sel ? null : n.id); };
  const scelta = sel ? g.get(sel) : null;
  return (
    <div className="ab-par-tela">
      {daScegliere && (
        <div className="ab-vista-t">
          <div className="ab-azioni ab-scelta-vista" role="group" aria-label="Cosa mostrare">
            <button className={`ab-btn piccolo${!tutto ? ' pieno' : ''}`} aria-pressed={!tutto} onClick={() => setTutto(false)}>Solo il ramo</button>
            <button className={`ab-btn piccolo${tutto ? ' pieno' : ''}`} aria-pressed={tutto} onClick={() => setTutto(true)}>Tutto l'albero</button>
          </div>
        </div>
      )}
      {!calcolo.d && <Calcolo testo={`Sto calcolando l'albero di ${S.size} persone`} avanza={calcolo.avanza} />}
      <div className="ab-tela" hidden={!calcolo.d} ref={pz.ref} onPointerOver={sopra} onPointerLeave={() => accendi(null)}>
        <svg width="100%" height="100%">
          <g transform={`translate(${pz.t.x},${pz.t.y}) scale(${pz.t.k})`}>
            {d.anelli && <g className="ab-archi">{d.anelli.map((a, i) => <path key={i} d={a} className="anello" />)}</g>}
            <g className="ab-archi spento">
              {d.archi.map((a, i) => <path key={'a' + i} d={a.d} className="fam" style={{ stroke: a.c }} />)}
              {d.coppie.map((a, i) => <path key={'c' + i} d={a} className="coppia" />)}
            </g>
            <g className="ab-archi">
              {percorso
                ? lineeTra(g, d, percorso).map((l, i) => <path key={'p' + i} d={l.d} className={l.c ? 'fam' : 'coppia'} style={l.c ? { stroke: l.c } : undefined} />)
                : linee.map((l, i) => <path key={'r' + i} d={l} className="ramo" />)}
            </g>
            {nodi.map((n) => <NodoSvg key={n.k} n={n} g={g} onClick={clic} />)}
          </g>
        </svg>
        <CambiaForma />
        {/* senza nessuno scelto, con il solo ramo, centrare e vedere tutto sarebbero la stessa cosa: resta un pulsante solo */}
        <ComandiZoom zoom={pz.zoom} centra={sel || (tutto && !d.tondo) ? () => centra() : undefined} tutto={pz.tutto} />
      </div>
      {scelta && (
        <div className="ab-selezione" ref={riquadroScelto}>
          <CartaPersona p={scelta} g={g} sotto={figlioDi(g, scelta)} />
          <div className="ab-azioni">
            <a className="ab-btn pieno" href={link(`p/${scelta.id}`)}>Apri la scheda</a>
            <a className="ab-btn" href={link(`intero/${scelta.id}`)}>La sua famiglia</a>
          </div>
        </div>
      )}
      <EsportaPdf scarica={() => pdfDaSvg(pz.ref.current!.querySelector('svg')!, `Come sono parenti ${nomeCompleto(g.get(aId)!)} e ${nomeCompleto(g.get(bId)!)}`, frasePdf(r, colori, !percorso))} ged={() => scaricaGed(g, nodi.map((n) => n.id), `Come sono parenti ${nomeCompleto(g.get(aId)!)} e ${nomeCompleto(g.get(bId)!)}`)} />
    </div>
  );
}
