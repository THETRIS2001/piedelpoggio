// Pagina iniziale: una grande casella "cerca una persona", e sotto le strade principali.

import { useEffect, useMemo, useState } from 'react';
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
        <>
          {stat && (
            <p className="ab-stat">
              <b>{stat.n.toLocaleString('it-IT')}</b> persone · <b>{stat.cognomi}</b> famiglie{stat.dal ? <> · dal <b>{stat.dal}</b></> : null}{stat.foto ? <> · <b>{stat.foto}</b> foto e documenti</> : null}
            </p>
          )}
          <Indice etichetta="Indice" voci={[
            { testo: 'Le famiglie del paese', icona: 'famiglie', href: link('famiglie'), dopo: stat ? `${stat.cognomi} cognomi` : undefined },
            { testo: "L'albero di tutto il paese", icona: 'albero', href: link('intero') },
            { testo: 'Come si sono unite le famiglie', icona: 'unione', href: link('mappa') },
            { testo: 'Come siamo parenti?', icona: 'parenti', href: link('parentela') },
            { testo: 'Aggiungi una persona', icona: 'aggiungi', href: link('nuova'), dopo: '+', evidente: true },
            ...(nDoppioni ? [{ testo: 'Doppioni da controllare', icona: 'doppioni' as const, href: link('doppioni'), dopo: String(nDoppioni) }] : []),
          ]} />
        </>
      )}
      <details className="ab-aiuto">
        <summary>Come funziona? (leggi qui)</summary>
        <ul>
          <li><b>Chiunque può aggiungere e correggere.</b> Ogni modifica viene registrata con il nome di chi la fa: subito dopo compare «Annulla», e in ogni caso l'amministratore può sempre rimettere le cose come prima.</li>
          <li><b>Le date incerte vanno bene:</b> scrivi solo l'anno, o scegli «più o meno».</li>
          <li><b>Le donne</b> si inseriscono con il cognome da nubile (quello del padre).</li>
          <li><b>Stesso nome e cognome?</b> In paese capita spesso (i nipoti prendevano il nome dei nonni). Il sito confronta anni, genitori, coniugi e figli e ti dice se probabilmente è la stessa persona o no.</li>
          <li><b>Le foto</b> si caricano dalla scheda di una persona: anche vecchie foto di gruppo e atti di nascita o di matrimonio.</li>
        </ul>
      </details>
    </div>
  );
}
