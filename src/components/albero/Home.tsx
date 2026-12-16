// Pagina iniziale: una grande casella "cerca una persona", e sotto le strade principali.

import { useMemo, useState } from 'react';
import { useAlbero, link } from './negozio';
import { CartaPersona, Indice } from './ui';
import { useNumeroDoppioni } from './Doppioni';
import { figlioDi, filtriAttivi, type FiltriRicerca } from '../../lib/albero/grafo';
import { anno } from '../../lib/albero/date';
import { chiaveCognome } from '../../lib/albero/nomi';

const LIMITE = 120;

export default function Home() {
  const { grafo: g } = useAlbero();
  const nDoppioni = useNumeroDoppioni();
  const [q, setQ] = useState('');
  // gli anni dei filtri come scritti nelle caselle; contano solo se sono anni di 3 o 4 cifre
  const [fl, setFl] = useState({ nascitaDa: '', nascitaA: '', morteDa: '', morteA: '' });
  const filtri = useMemo<FiltriRicerca>(() => {
    const n = (s: string) => (/^\d{3,4}$/.test(s.trim()) ? Number(s) : null);
    return { nascitaDa: n(fl.nascitaDa), nascitaA: n(fl.nascitaA), morteDa: n(fl.morteDa), morteA: n(fl.morteA) };
  }, [fl]);
  const conFiltri = filtriAttivi(filtri);
  const cerco = q.trim().length >= 2 || conFiltri;
  const ris = useMemo(() => (g && cerco ? g.cerca(q.trim().length >= 2 ? q : '', LIMITE, filtri) : []), [g, q, filtri, cerco]);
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
        <details className="ab-altre ab-filtri" open={conFiltri || undefined}>
          <summary>Filtri{conFiltri ? ' (attivi)' : ''}</summary>
          <p className="ab-nota">Solo gli anni contano, non il giorno o il mese. Chi non ha la data indicata non compare quando si imposta un limite.</p>
          {([['nascita', 'Nati', 'nascitaDa', 'nascitaA'], ['morte', 'Morti', 'morteDa', 'morteA']] as const).map(([k, titolo, da, a]) => (
            <fieldset className="ab-filtri-r" key={k}>
              <legend>{titolo}</legend>
              <label><span>dall'anno</span><input className="ab-input" inputMode="numeric" maxLength={4} value={fl[da]} onChange={(e) => setFl({ ...fl, [da]: e.target.value.replace(/\D/g, '') })} placeholder="es. 1850" aria-label={`${titolo}: dall'anno`} /></label>
              <label><span>all'anno</span><input className="ab-input" inputMode="numeric" maxLength={4} value={fl[a]} onChange={(e) => setFl({ ...fl, [a]: e.target.value.replace(/\D/g, '') })} placeholder="es. 1900" aria-label={`${titolo}: all'anno`} /></label>
            </fieldset>
          ))}
          {(fl.nascitaDa || fl.nascitaA || fl.morteDa || fl.morteA) && (
            <button type="button" className="ab-btn piccolo" onClick={() => setFl({ nascitaDa: '', nascitaA: '', morteDa: '', morteA: '' })}>Togli i filtri</button>
          )}
        </details>
      </div>

      {cerco ? (
        <section className="ab-sez prima">
          <h2 className="ab-h3">{ris.length ? `${ris.length === LIMITE ? `Più di ${LIMITE}` : ris.length} ${ris.length === 1 ? 'persona trovata' : 'persone trovate'}` : 'Nessuno trovato'}</h2>
          {ris.length === LIMITE && <p className="ab-nota">Restringi la ricerca con il nome o con i filtri.</p>}
          <div className="ab-griglia">
            {ris.map((p) => <CartaPersona key={p.id} p={p} g={g} sotto={figlioDi(g, p)} />)}
          </div>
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
