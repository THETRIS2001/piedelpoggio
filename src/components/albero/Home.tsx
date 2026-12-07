// Pagina iniziale: una grande casella "cerca una persona", e sotto le strade principali.

import { useMemo, useState } from 'react';
import { useAlbero, link } from './negozio';
import { CartaPersona } from './ui';
import { figlioDi, perNascita } from '../../lib/albero/grafo';
import { anno } from '../../lib/albero/date';
import { chiaveCognome } from '../../lib/albero/nomi';

export default function Home() {
  const { grafo: g } = useAlbero();
  const [q, setQ] = useState('');
  const ris = useMemo(() => (g && q.trim().length >= 2 ? g.cerca(q, 60) : []), [g, q]);
  const stat = useMemo(() => {
    if (!g) return null;
    const anni = [...g.persone.values()].map((p) => anno(p.nascita)).filter((x): x is number => x != null);
    const cognomi = new Set([...g.persone.values()].map((p) => chiaveCognome(p.cognome)).filter(Boolean));
    return { n: g.persone.size, cognomi: cognomi.size, dal: anni.length ? Math.min(...anni) : null, foto: g.media.size };
  }, [g]);
  const ultime = useMemo(() => (g ? [...g.persone.values()].sort((a, b) => b.creato.localeCompare(a.creato)).slice(0, 8) : []), [g]);
  const piùVecchi = useMemo(() => (g ? [...g.persone.values()].filter((p) => anno(p.nascita) != null).sort(perNascita).slice(0, 4) : []), [g]);
  if (!g) return null;
  const vuoto = g.persone.size === 0;

  return (
    <div className="ab-home">
      <div className="ab-cerca">
        <label htmlFor="ab-q" className="ab-cerca-t">Cerca una persona</label>
        <input id="ab-q" className="ab-input enorme" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome o cognome, es. Rossi 1850" autoComplete="off" />
      </div>

      {q.trim().length >= 2 ? (
        <section className="ab-sez prima">
          <h2 className="ab-h3">{ris.length ? `${ris.length === 60 ? 'Più di 60' : ris.length} ${ris.length === 1 ? 'persona trovata' : 'persone trovate'}` : 'Nessuno trovato'}</h2>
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
          <div className="ab-strade">
            <a href={link('famiglie')}><b>Le famiglie</b><span>Tutti i cognomi del paese, dal più antico</span><i aria-hidden="true" /></a>
            <a href={link('parentela')}><b>Come siamo parenti?</b><span>Scegli due persone e scopri il legame</span><i aria-hidden="true" /></a>
            <a href={link('nuova')}><b>Aggiungi una persona</b><span>Un parente, un antenato, te stesso</span><i aria-hidden="true" /></a>
            <a href={link('doppioni')}><b>Doppioni</b><span>Persone forse inserite due volte</span><i aria-hidden="true" /></a>
          </div>
          {piùVecchi.length > 0 && (
            <section className="ab-sez">
              <h2 className="ab-h3">I più antichi conosciuti</h2>
              <div className="ab-griglia">{piùVecchi.map((p) => <CartaPersona key={p.id} p={p} g={g} sotto={figlioDi(g, p)} />)}</div>
            </section>
          )}
          <section className="ab-sez">
            <h2 className="ab-h3">Aggiunti di recente</h2>
            <div className="ab-griglia">{ultime.map((p) => <CartaPersona key={p.id} p={p} g={g} sotto={figlioDi(g, p)} />)}</div>
          </section>
        </>
      )}
      <details className="ab-aiuto">
        <summary>Come funziona? (leggi qui)</summary>
        <ul>
          <li><b>Chiunque può aggiungere e correggere.</b> Ogni modifica viene registrata con il nome di chi la fa e si può annullare in qualsiasi momento dallo «Storico».</li>
          <li><b>Le date incerte vanno bene:</b> scrivi solo l'anno, o scegli «più o meno».</li>
          <li><b>Le donne</b> si inseriscono con il cognome da nubile (quello del padre).</li>
          <li><b>Stesso nome e cognome?</b> In paese capita spesso (i nipoti prendevano il nome dei nonni). Il sito confronta anni, genitori, coniugi e figli e ti dice se probabilmente è la stessa persona o no.</li>
          <li><b>Le foto</b> si caricano dalla scheda di una persona: anche vecchie foto di gruppo e atti di nascita o di matrimonio.</li>
        </ul>
      </details>
    </div>
  );
}
