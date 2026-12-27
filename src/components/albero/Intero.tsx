// L'albero intero: tutta la famiglia (o tutto il paese) per generazioni, con le coppie affiancate.
// Ogni persona compare una volta sola, anche quando due famiglie si uniscono con un matrimonio.
// Il disegno si calcola in intero-disegno.ts; quello di tutto il paese si prepara in sottofondo (paese.ts).

import { useDeferredValue, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { nomeCompleto, figlioDi, generazioniSopra, alberiSeparati } from '../../lib/albero/grafo';
import { useAlbero, link, vai } from './negozio';
import { CartaPersona, useMostraScelta, usePanZoom, ComandiZoom, CambiaForma, useForma, ALTO_FORMA, Contatore, EsportaPdf, Scelte } from './ui';
import { pdfDaForme, scalaFoglio } from './pdf';
import { scaricaGed } from './ged';
import { useCaratteri, type Nodo } from './disegno';
import { disponiInteroMemo, scegliPersone, ramoDi, fasciaDi, visibili, famigliaDi, nomeAlbero, percorsoDi, lineeTra, type DisegnoIntero } from './intero-disegno';
import { cerchioDi, strisciaDi } from './cerchio';
import { usePaese } from './paese';
import { useTela } from './tela';

export { INCHIOSTRI, livelli, scegliPersone, ramoDi, nomeAlbero, disponiIntero, disponiInteroMemo, visibili, famigliaDi, type DisegnoIntero, type ModoFratelli } from './intero-disegno';

export default function Intero({ id, su, giu, albero, vedi, tutto = false, completo: completoChiesto = false }: { id: string | null; su: number | null; giu: number | null; albero: string | null; vedi?: string | null; tutto?: boolean; completo?: boolean }) {
  const { grafo: g } = useAlbero();
  const [sel, setSel] = useState<string | null>(null);
  const riquadroScelto = useMostraScelta(sel);
  const p = id ? g?.get(id) : undefined;
  // all'inizio si vede il ramo diretto con tutte le generazioni sopra e sotto; poi si può ridurre o passare a «Tutto l'albero»
  // «Mostra X nell'albero completo»: resta in questa pagina, con gli stessi pulsanti e contatori, ma si vede l'albero di tutto il paese
  // (quello in cui sta X) con la famiglia di X in evidenza
  const completo = completoChiesto && !!p;
  const gruppi = useMemo(() => (g && (!id || completo) ? alberiSeparati(g) : []), [g, id, completo]);
  // tutto il paese: l'albero scelto, o quello della persona da mostrare (?vedi=), o il più grande
  const gruppo = !id ? gruppi.find((x) => albero && x.includes(albero)) || gruppi.find((x) => vedi && x.includes(vedi)) || gruppi[0] : completo ? gruppi.find((x) => x.includes(id)) : undefined;
  const mostrata = completo ? p : !id && vedi && gruppo?.includes(vedi) ? g?.get(vedi) : undefined;
  const caratteri = useCaratteri();
  // l'albero intero della famiglia (tutti gli antenati e tutti i loro discendenti), disegnato una volta sola;
  // quello di tutto il paese è preparato in sottofondo e tenuto pronto (paese.ts)
  const paese = usePaese(g, gruppo, caratteri);
  // «Solo il ramo» (la vista di partenza): solo antenati e discendenti diretti; «Tutto l'albero» (?tutto=1): antenati e tutti i loro discendenti (fratelli, zii, cugini…)
  const insiemi = useMemo(() => (g && p ? { tutti: scegliPersone(g, p.id, generazioniSopra(g, p.id), 99), ramo: ramoDi(g, p.id) } : null), [g, p?.id]);
  const soloRamo = !tutto && !!insiemi && insiemi.ramo.size < insiemi.tutti.size;
  const pienoPersona = useMemo(() => {
    if (!g || !p || !insiemi) return null;
    const S = soloRamo ? insiemi.ramo : insiemi.tutti;
    return S.size ? disponiInteroMemo(g, S, p.id) : null;
  }, [g, p?.id, insiemi, soloRamo, caratteri]);
  const pieno = p ? pienoPersona : paese.d;
  // Ogni contatore arriva fin dove c'è ancora qualcuno collegato alla persona: quante generazioni sotto si possono
  // vedere dipende da quante se ne vedono sopra (senza i genitori, i nipoti dei fratelli non sono collegati) e viceversa.
  // Si parte dalla scelta e si scende finché i due limiti vanno d'accordo (bastano pochi giri).
  const fascia = useMemo(() => {
    if (!g || !pieno || !p) return { S: 0, G: 0, maxSu: 0, maxGiu: 0, tutteSu: 0, tutteGiu: 0 };
    return fasciaDi(g, pieno, p.id, su, giu);
  }, [g, pieno, p?.id, su, giu]);
  const { S: S_, G: G_, maxSu, maxGiu } = fascia;
  // con meno generazioni si ridisegna solo chi resta collegato: l'albero si stringe attorno alla persona
  const dPersona = useMemo(() => {
    if (!g || !pieno || !p) return pieno;
    const vis = visibili(g, pieno, p.id, S_, G_);
    return vis.size === pieno.quante ? pieno : disponiInteroMemo(g, vis, p.id);
  }, [pieno, p?.id, S_, G_]);
  // nella vista «albero completo» si disegna tutto il paese; gli altri pulsanti e i contatori restano quelli della persona
  // Migliaia di persone si mettono nella pagina un po' alla volta (useDeferredValue): intanto la pagina risponde.
  // Disegno, «è di prima» e che cosa si sta guardando viaggiano insieme, così non si ricentra a metà del cambio.
  const dRighe = completo ? paese.d : dPersona;
  // a cerchio: le stesse persone, con le righe chiuse ad anelli; nel solo ramo di una persona al centro sta lei
  const [forma] = useForma();
  const alCentro = p && !completo && insiemi && (soloRamo || insiemi.ramo.size >= insiemi.tutti.size) ? p.id : null;
  const dOra = useMemo(() => (g && dRighe && forma === 'cerchio' ? cerchioDi(g, dRighe, alCentro) : dRighe), [g, dRighe, forma, alCentro]);
  const vecchioOra = (!p || completo) && paese.vecchio;
  const chiaveVista = [id, completo, S_, G_, gruppo?.[0], mostrata?.id, forma].join('|');
  const adesso = useMemo(() => ({ d: dOra, vecchio: vecchioOra, vista: chiaveVista }), [dOra, vecchioOra, chiaveVista]);
  const { d, vecchio, vista } = useDeferredValue(adesso);
  // in tutto il paese, la famiglia della persona mostrata (chi si vede nel suo «L'albero di …») resta in evidenza
  const evidMostrata = useMemo(() => {
    if (!g) return null;
    if (completo && pienoPersona && p) return visibili(g, pienoPersona, p.id, S_, G_);
    return mostrata ? famigliaDi(g, mostrata.id, su, giu, !tutto) : null;
  }, [g, completo, pienoPersona, p?.id, S_, G_, mostrata?.id, su, giu, tutto]);
  // chi si tocca, in qualunque albero, si vede allo stesso modo: riquadro scuro, il suo ramo in evidenza, più chiari gli altri
  const toccato = sel && sel !== mostrata?.id ? sel : null;
  const evidToccato = useMemo(() => (g && d && toccato ? percorsoDi(g, d, toccato) : null), [g, d, toccato]);
  const evid = evidToccato ?? evidMostrata, scuro = toccato ?? mostrata?.id;
  const nodiDi = (q: DisegnoIntero): Nodo[] => (scuro ? q.nodi.map((n) => {
    if (n.id === scuro) return { ...n, centro: true };
    return evid && n.id ? { ...n, centro: false, ramo: evid.has(n.id), spento: !evid.has(n.id) } : n;
  }) : q.nodi);
  const evidDi = (q: DisegnoIntero) => (g && evid ? lineeTra(g, q, evid) : []);
  const nodi = useMemo(() => (d ? nodiDi(d) : []), [d, evid, scuro]);
  const lineeEvid = useMemo(() => (d ? evidDi(d) : []), [d, evid, g]);
  const pz = usePanZoom(() => d);
  /** Inquadra chi si è toccato; senza, la vista di partenza: la persona dell'albero, o tutto il paese intero. */
  const centra = (scelto: string | null = toccato) => {
    const el = pz.ref.current;
    if (!el || !d) return;
    // si inquadra nello spazio sotto il pulsante «Rami / Cerchio»
    const w = el.clientWidth, h = el.clientHeight - ALTO_FORMA, meta = ALTO_FORMA + h / 2;
    const fuoco = (scelto && g?.get(scelto)) || p || mostrata, inEvidenza = scelto ? evidToccato : evidMostrata;
    const f = fuoco ? d.nodi.find((n) => n.id === fuoco.id) : null;
    // la famiglia evidenziata si vede tutta, se ci sta abbastanza grande da leggere i nomi; se no si parte dalla persona
    const nn = inEvidenza ? d.nodi.filter((n) => n.id && inEvidenza.has(n.id)) : [];
    if (nn.length > 1) {
      const x0 = Math.min(...nn.map((n) => n.x - (n.w ?? 0) / 2)), x1 = Math.max(...nn.map((n) => n.x + (n.w ?? 0) / 2));
      const y0 = Math.min(...nn.map((n) => n.y - d.hr / 2)), y1 = Math.max(...nn.map((n) => n.y - d.hr / 2 + (n.h ?? d.hr)));
      const k = Math.min(0.8, (w - 48) / (x1 - x0 || 1), (h - 48) / (y1 - y0 || 1));
      if (k >= 0.35) { pz.setT({ k, x: w / 2 - ((x0 + x1) / 2) * k, y: meta - ((y0 + y1) / 2) * k }); return; }
      // troppo grande: si mostra quanta più famiglia possibile, tenendo la persona dentro lo schermo
      if (f) {
        const k2 = 0.45, mx = (w / 2 - 90) / k2, my = (h / 2 - 50) / k2;
        const cx = Math.max(f.x - mx, Math.min(f.x + mx, (x0 + x1) / 2)), cy = Math.max(f.y - my, Math.min(f.y + my, (y0 + y1) / 2));
        pz.setT({ k: k2, x: w / 2 - cx * k2, y: meta - cy * k2 });
        return;
      }
    }
    // tutto il paese, e il cerchio, si vedono interi, se non c'è qualcuno da mostrare
    if (!f || (d.tondo && !mostrata)) {
      const kt = Math.min(1, (w - 12) / (d.maxX - d.minX), (h - 12) / (d.maxY - d.minY));
      // nell'albero di una persona si parte da vicino, con i nomi leggibili e lei nel mezzo
      const leggo = f?.tondo ? 0.6 : 0.42, n0 = f && kt < leggo ? f : null, k0 = n0 ? leggo : kt;
      // tutto intero sta al centro della tela, da dove «+» ingrandisce, o appena più giù se finirebbe sotto il pulsante
      const y = n0 ? meta : Math.max(el.clientHeight / 2, ALTO_FORMA + 6 + ((d.maxY - d.minY) / 2) * k0);
      pz.setT({ k: k0, x: w / 2 - (n0 ? n0.x : (d.minX + d.maxX) / 2) * k0, y: y - (n0 ? n0.y : (d.minY + d.maxY) / 2) * k0 });
      return;
    }
    // la persona mostrata in tutto il paese si vede abbastanza grande da leggerne il nome
    const k = mostrata ? 0.8 : Math.max(0.3, Math.min(1, w / (d.maxX - d.minX), h / (d.maxY - d.minY)));
    pz.setT({ k, x: w / 2 - f.x * k, y: meta - f.y * k });
  };
  // quando il disegno nuovo prende il posto di quello di prima, chi si stava guardando resta fermo sullo schermo
  const resta = (da: DisegnoIntero, a: DisegnoIntero) => {
    const el = pz.ref.current;
    if (!el) return false;
    const { x, y, k } = pz.t, cx = (el.clientWidth / 2 - x) / k, cy = (el.clientHeight / 2 - y) / k;
    const nuovi = new Map(a.nodi.map((n) => [n.id, n]));
    let vicino: Nodo | null = null, dist = Infinity;
    for (const n of da.nodi) {
      const q = (n.x - cx) ** 2 + (n.y - cy) ** 2;
      if (q < dist && nuovi.has(n.id)) { dist = q; vicino = n; }
    }
    if (!vicino) return false;
    const ora = nuovi.get(vicino.id)!;
    pz.setT({ k, x: x + (vicino.x - ora.x) * k, y: y + (vicino.y - ora.y) * k });
    return true;
  };
  const inVista = useRef<{ vista: string; d: DisegnoIntero; vecchio: boolean } | null>(null);
  useLayoutEffect(() => {
    const prima = inVista.current;
    inVista.current = d ? { vista, d, vecchio } : null;
    if (!d) return;
    if (prima && prima.vista === vista) {
      if ((prima.vecchio || vecchio) && resta(prima.d, d)) return;
      if (prima.d.nodi.length === d.nodi.length) return;
    }
    centra(null); setSel(null);
  }, [vista, d, vecchio]);
  // il disegno è su una tela (tela.ts): da vicino e da lontano scorre allo stesso modo
  const sullaTela = (q: DisegnoIntero, chi: Nodo[], linee: { d: string; c?: string }[]) => ({ g: g!, hr: q.hr, nodi: chi, spente: !!evid, archi: [...(q.anelli ?? []).map((a) => ({ d: a, classe: 'anello' })), ...q.archi.map((a) => ({ d: a.d, classe: 'fam', colore: a.c })), ...q.coppie.map((c) => ({ d: c, classe: 'coppia' }))], evid: linee.map((l) => ({ d: l.d, classe: l.c ? 'fam' : 'coppia', colore: l.c })) });
  const tela = useTela(pz, d && g ? sullaTela(d, nodi, lineeEvid) : null, [d, nodi, lineeEvid, g]);
  // il PDF è un foglio solo, da vedere tutto anche sul telefono: se i riquadri verrebbero più piccoli di un terzo
  // (nomi sotto i 5 punti), l'albero a righe si scrive con i nomi in verticale, che occupa molto meno in larghezza
  const formePdf = () => {
    if (!d || !g || d.tondo || scalaFoglio(d.maxX - d.minX, d.maxY - d.minY) >= 0.1) return tela.forme();
    const q = strisciaDi(g, d);
    return tela.forme(sullaTela(q, nodiDi(q), evidDi(q)));
  };
  if (!g) return null;
  if (id && !p) return <p className="ab-vuoto">Persona non trovata.</p>;
  const vaiA = (s: number | null, gg: number | null, t: boolean = tutto, c: boolean = completo) => vai(`intero/${p!.id}?${[s != null ? `su=${s}` : '', gg != null ? `giu=${gg}` : '', t ? 'tutto=1' : '', c ? 'completo=1' : ''].filter(Boolean).join('&')}`, true);
  // pulsanti sopra l'albero: solo il ramo, tutta la famiglia, e la persona nell'albero di tutto il paese.
  // Se il ramo è uguale a tutta la famiglia i primi due sarebbero uguali: c'è un solo pulsante «L'albero di …», così dall'albero completo si torna sempre indietro.
  const nomeBreve = p ? (p.nome || nomeCompleto(p)) : '';
  const sceltaRamo = p && insiemi && (
    <div className="ab-azioni ab-scelta-vista" role="group" aria-label="Cosa mostrare">
      {insiemi.ramo.size < insiemi.tutti.size ? <>
        <button className={`ab-btn piccolo${soloRamo && !completo ? ' pieno' : ''}`} aria-pressed={soloRamo && !completo} onClick={() => vaiA(su, giu, false, false)}>Solo il ramo</button>
        <button className={`ab-btn piccolo${!soloRamo && !completo ? ' pieno' : ''}`} aria-pressed={!soloRamo && !completo} onClick={() => vaiA(su, giu, true, false)}>Tutto l'albero di {nomeBreve}</button>
      </> : (
        // ramo e famiglia sono la stessa cosa: un solo pulsante per tornare all'albero della persona (anche dall'albero completo)
        <button className={`ab-btn piccolo${!completo ? ' pieno' : ''}`} aria-pressed={!completo} onClick={() => vaiA(su, giu, tutto, false)}>L'albero di {nomeBreve}</button>
      )}
      <button className={`ab-btn piccolo${completo ? ' pieno' : ''}`} aria-pressed={completo} onClick={() => vaiA(su, giu, tutto, true)}>Mostra {nomeBreve} nell'albero completo</button>
    </div>
  );
  const contatori = p && (fascia.tutteSu > 0 || fascia.tutteGiu > 0) && (
    <div className="ab-strumenti">
      {fascia.tutteSu > 0 && <Contatore etichetta="Generazioni sopra" valore={S_} min={0} max={maxSu} onChange={(v) => vaiA(v, giu)} />}
      {fascia.tutteGiu > 0 && <Contatore etichetta="Generazioni sotto" valore={G_} min={0} max={maxGiu} onChange={(v) => vaiA(S_, v)} />}
    </div>
  );
  // tutto il paese non ancora pronto: si vede già la scelta degli alberi, e un avviso al posto del disegno
  const sceltaAlbero = !p && gruppi.length > 1 && gruppo && (
    gruppi.length <= 5
      ? <Scelte etichetta="Quale albero" valore={gruppo[0]} opzioni={gruppi.map((x) => [x[0], nomeAlbero(g, x)] as [string, string])} onChange={(v) => vai(`intero?albero=${v}`, true)} />
      : (
        <label className="ab-campo"><span className="ab-lab">Quale albero</span>
          <select className="ab-input" value={gruppo[0]} onChange={(e) => vai(`intero?albero=${e.target.value}`, true)}>
            {gruppi.map((x) => <option key={x[0]} value={x[0]}>{nomeAlbero(g, x)}</option>)}
          </select>
        </label>
      )
  );
  if (!d && gruppo && (!p || completo)) return (
    <div className="ab-vista">
      <div className="ab-vista-t">
        <h2 className="ab-h2">{p ? <>L'albero di <a href={link(`p/${p.id}`)}>{nomeCompleto(p)}</a></> : 'Tutto il paese'}</h2>
        {sceltaRamo}
        {contatori}
      </div>
      {sceltaAlbero}
      <p className="ab-carica">Sto disegnando l'albero di {gruppo.length} persone…</p>
      <div className="ab-barra" role="progressbar" aria-label="Avanzamento del disegno" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(paese.avanza * 100)}>
        <div className="ab-barra-p" style={{ width: `${Math.round(paese.avanza * 100)}%` }} />
      </div>
      <p className="ab-nota">{Math.round(paese.avanza * 100)}%</p>
    </div>
  );
  if (!d) return <p className="ab-vuoto">Nell'albero non c'è ancora nessuno.</p>;
  // il tocco (non il trascinamento) sul riquadro di una persona
  const tocca = (e: React.MouseEvent<HTMLDivElement>) => {
    if (pz.mosso.current || (e.target as Element).tagName !== 'CANVAS') return;
    const id = tela.personaIn(e.clientX, e.clientY);
    if (id) setSel(id === sel ? null : id);
  };
  const sopra = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && !e.buttons) e.currentTarget.style.cursor = tela.personaIn(e.clientX, e.clientY) ? 'pointer' : '';
    else e.currentTarget.style.cursor = '';
  };
  const generazioni = d.tondo ? 'una generazione per anello, al centro i più vecchi' : 'una generazione per riga';
  const titoloPdf = p && !completo ? `L'albero di ${nomeCompleto(p)}` : 'Le famiglie di Piedelpoggio';
  const scelta = sel ? g.get(sel) : null;
  return (
    <div className="ab-vista">
      <div className="ab-vista-t">
        <h2 className="ab-h2">{p ? <>L'albero di <a href={link(`p/${p.id}`)}>{nomeCompleto(p)}</a></> : 'Tutto il paese'}</h2>
        {sceltaRamo}
        {contatori}
      </div>
      {sceltaAlbero}
      <p className="ab-nota">
        {completo && p
          ? <>{nomeCompleto(p)} è nel riquadro scuro; con il bordo colorato {soloRamo ? <>il suo ramo (antenati e discendenti, con mariti e mogli)</> : <>tutta la sua famiglia (antenati, fratelli, zii, cugini, figli, nipoti)</>}, più chiari gli altri. Questo è l'albero di tutto il paese in cui sta {nomeCompleto(p)}: {d.quante} persone, {generazioni}. Con «−» e «+» si cambiano le generazioni evidenziate sopra e sotto. </>
          : p
          ? <>{nomeCompleto(p)} è nel riquadro scuro, {soloRamo ? <>solo con il suo ramo: i suoi antenati e i suoi discendenti, con mariti e mogli; senza fratelli, zii e cugini.</> : <>con tutta la sua famiglia: antenati, genitori, fratelli, zii, cugini, figli, nipoti.</>} {pieno && d.quante < pieno.quante ? <>Generazioni mostrate: {S_} sopra e {G_} sotto, solo chi è collegato a {nomeCompleto(p)} da una linea. </> : null}{d.tondo && <>{alCentro ? <>Al centro c'è {nomeCompleto(p)}: gli antenati si aprono verso l'alto, i discendenti verso il basso. </> : <>Ogni anello è una generazione: al centro i più vecchi, verso il bordo i più giovani. </>}</>}Con «−» e «+» si tolgono o si aggiungono generazioni sopra e sotto, una scelta non cambia l'altra. </>
          : gruppi.length > 1
            ? <>{mostrata && <>{nomeCompleto(mostrata)} è nel riquadro scuro{evid && evid.size > 1 ? <>; con il bordo colorato chi si vede nel suo albero, più chiari gli altri</> : null}. </>}Nell'albero ci sono {gruppi.length} famiglie che non hanno ancora nessun legame tra loro: ognuna ha il suo albero. Questo ha {d.quante} persone, {generazioni}. </>
            : <>{mostrata && <>{nomeCompleto(mostrata)} è nel riquadro scuro{evid && evid.size > 1 ? <>; con il bordo colorato chi si vede nel suo albero, più chiari gli altri</> : null}. </>}Tutte le {d.quante} persone, {generazioni}. </>}
        Ogni coppia raccoglie i suoi figli con una linea del suo colore; chi si è sposato in un'altra famiglia sta accanto al coniuge, collegato ai suoi genitori. Tocca una persona: va lei nel riquadro scuro, con il suo ramo in evidenza (antenati e discendenti, con mariti e mogli). Toccala di nuovo per tornare come prima.
      </p>
      <div className="ab-tela alta" ref={pz.ref} onClick={tocca} onPointerMove={sopra}>
        <canvas className="ab-disegno" role="img" aria-label={`Albero di ${d.quante} persone: tocca una persona per vederla`} />
        <CambiaForma />
        <ComandiZoom zoom={pz.zoom} centra={() => centra()} />
      </div>
      {scelta && (
        <div className="ab-selezione" ref={riquadroScelto}>
          <CartaPersona p={scelta} g={g} sotto={figlioDi(g, scelta)} />
          <div className="ab-azioni">
            <a className="ab-btn pieno" href={link(`p/${scelta.id}`)}>Apri la scheda</a>
            {scelta.id !== id && <a className="ab-btn" href={link(`intero/${scelta.id}`)}>Albero di {nomeCompleto(scelta)}</a>}
          </div>
        </div>
      )}
      <EsportaPdf scarica={() => { const f = formePdf(); return pdfDaForme(f.forme, titoloPdf, f.vx, f.vy, f.vw, f.vh); }} ged={() => scaricaGed(g!, nodi.map((n) => n.id), titoloPdf)} />
    </div>
  );
}
