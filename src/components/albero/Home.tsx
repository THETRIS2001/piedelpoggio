// Pagina iniziale: una grande casella "cerca una persona", e sotto le strade principali.

import { useEffect, useMemo, useRef, useState } from 'react';
import { useAlbero, link } from './negozio';
import { CartaPersona, Indice } from './ui';
import { useNumeroDoppioni } from './Doppioni';
import { PER_VOLTA, PannelloFiltri, useFiltriAvanzati } from './filtri';
import { figlioDi } from '../../lib/albero/grafo';
import { anno } from '../../lib/albero/date';
import { chiaveCognome } from '../../lib/albero/nomi';

export default function Home() {
  const { grafo: g } = useAlbero();
  const nDoppioni = useNumeroDoppioni();
  const [q, setQ] = useState('');
  // la ricerca avanzata (anni, padre, madre, coniuge): la stessa di «Come siamo parenti?»
  const fa = useFiltriAvanzati();
  const { filtri, conFiltri } = fa;
  const nome = q.trim().length >= 2 ? q : '';
  const cerco = !!nome || conFiltri;
  const ris = useMemo(() => (g && cerco ? g.trova(nome, filtri) : []), [g, nome, filtri, cerco]);
  const [mostrate, setMostrate] = useState(PER_VOLTA);
  useEffect(() => setMostrate(PER_VOLTA), [nome, filtri]);
  const stat = useMemo(() => {
    if (!g) return null;
    const anni = [...g.persone.values()].map((p) => anno(p.nascita)).filter((x): x is number => x != null);
    const cognomi = new Set([...g.persone.values()].map((p) => chiaveCognome(p.cognome)).filter(Boolean));
    return { n: g.persone.size, cognomi: cognomi.size, dal: anni.length ? Math.min(...anni) : null, foto: g.media.size };
  }, [g]);
  if (!g) return null;
  const vuoto = g.persone.size === 0;

  return (
    <div className="ab-home">
      <div className="ab-cerca">
        <label htmlFor="ab-q" className="ab-cerca-t">Cerca una persona</label>
        <input id="ab-q" className="ab-input enorme" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome o cognome, es. Rossi 1850" autoComplete="off" />
        <PannelloFiltri g={g} nome={nome} s={fa} />
      </div>

      {cerco ? (
        <section className="ab-sez prima">
          <h2 className="ab-h3">{ris.length ? `${ris.length.toLocaleString('it-IT')} ${ris.length === 1 ? 'persona trovata' : 'persone trovate'}` : 'Nessuno trovato'}</h2>
          <div className="ab-griglia">
            {ris.slice(0, mostrate).map((p) => <CartaPersona key={p.id} p={p} g={g} sotto={figlioDi(g, p)} />)}
          </div>
          {ris.length > mostrate && (
            <p className="ab-nota">
              Ne vedi {mostrate.toLocaleString('it-IT')} su {ris.length.toLocaleString('it-IT')}. <button type="button" className="ab-btn piccolo" onClick={() => setMostrate(mostrate + PER_VOLTA)}>Mostra altre {Math.min(PER_VOLTA, ris.length - mostrate)}</button>
            </p>
          )}
          <p className="ab-nota">Non c'è? <a href={link('nuova')}>Aggiungila all'albero</a>.</p>
        </section>
      ) : vuoto ? (
        <section className="ab-benvenuto">
          <img src="/albero/nonni.webp" alt="Due anziani del paese in una vecchia foto" width="283" height="373" />
          <div>
            <h2 className="ab-h2">L'albero è ancora vuoto: cominciamo!</h2>
            <ol className="ab-passi">
              <li><b>Aggiungi te stesso</b> (o la persona più anziana che ricordi).</li>
              <li>Dalla sua scheda premi <b>«Aggiungi padre»</b>, <b>«Aggiungi madre»</b>, poi i nonni… andando indietro finché si sa.</li>
              <li>Se qualcuno è già stato inserito da altri, il sito <b>te lo propone</b>: basta dire «sì, è lui».</li>
              <li>Ogni cosa che fai si può <b>annullare</b>: niente si perde mai.</li>
            </ol>
            <a className="ab-btn pieno grande" href={link('nuova')}>+ Aggiungi la prima persona</a>
          </div>
        </section>
      ) : (
        <div className="ab-home-g">
          <Indice etichetta="Indice" voci={[
            { testo: 'Le famiglie del paese', icona: 'famiglie', href: link('famiglie'), dopo: stat ? `${stat.cognomi} cognomi` : undefined },
            { testo: "L'albero di tutto il paese", icona: 'albero', href: link('intero') },
            { testo: 'Come si sono unite le famiglie', icona: 'unione', href: link('mappa') },
            { testo: 'Come siamo parenti?', icona: 'parenti', href: link('parentela') },
            { testo: 'Aggiungi una persona', icona: 'aggiungi', href: link('nuova'), dopo: '+', evidente: true },
            ...(nDoppioni ? [{ testo: 'Doppioni da controllare', icona: 'doppioni' as const, href: link('doppioni'), dopo: String(nDoppioni) }] : []),
          ]} />
          <ScenaParenti n={stat?.n ?? 0} />
        </div>
      )}
    </div>
  );
}

// Accanto all'indice: la stessa animazione della pagina iniziale. Nessun nome: le persone sono archi,
// due si accendono e la strada sale fino all'antenato in comune e scende all'altra.
function ScenaParenti({ n }: { n: number }) {
  const box = useRef<HTMLDivElement>(null);
  const tit = useRef<HTMLElement>(null);
  const sot = useRef<HTMLSpanElement>(null);
  const passi = useRef<HTMLOListElement>(null);
  useEffect(() => {
    let ferma: (() => void) | undefined;
    let via = false;
    import('../../scripts/albero-scene').then(({ scenaParentela }) => {
      if (via || !box.current || !tit.current || !sot.current || !passi.current) return;
      ferma = scenaParentela(box.current, tit.current, sot.current, Array.from(passi.current.children) as HTMLElement[]).ferma;
    });
    const el = box.current;
    return () => { via = true; ferma?.(); el?.replaceChildren(); };
  }, []);
  const coppie = (n * (n - 1)) / 2;
  const quante = coppie >= 1e6 ? `${(Math.floor(coppie / 1e5) / 10).toLocaleString('it-IT')} milioni` : Math.floor(coppie).toLocaleString('it-IT');
  return (
    <aside className="ab-par" aria-label="Come siamo parenti?">
      <h2 className="ab-par-t">Come siamo parenti?</h2>
      {n > 1 && <p className="ab-par-p">Le coppie di persone che si possono confrontare sono più di <b>{quante}</b>: per ognuna, la strada che le unisce.</p>}
      <div className="ab-par-scena" ref={box} role="img" aria-label="Animazione: due persone dell'albero si accendono, una linea sale fino all'antenato in comune e scende all'altra persona, poi compare il nome della parentela" />
      <div className="ab-par-esito"><b ref={tit}>Cugini di secondo grado</b><span ref={sot}>Di sangue · bisnonni in comune · 6° grado</span></div>
      <ol className="ab-par-passi" ref={passi}>
        <li>Scegli due persone</li>
        <li>L'albero trova l'antenato in comune</li>
        <li>Ti dice la parentela</li>
      </ol>
      <a className="ab-par-vai" href={link('parentela')}>Scopri come siete parenti <span aria-hidden="true">→</span></a>
    </aside>
  );
}
