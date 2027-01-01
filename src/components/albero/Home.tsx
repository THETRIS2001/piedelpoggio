// Pagina iniziale: una grande casella "cerca una persona", e sotto le strade principali.

import { useEffect, useMemo, useRef } from 'react';
import { useAlbero, link, useStatoPagina, useQuandoCambia } from './negozio';
import { CartaPersona, Indice } from './ui';
import { PER_VOLTA, PannelloFiltri, useFiltriAvanzati } from './filtri';
import { figlioDi } from '../../lib/albero/grafo';
import { anno } from '../../lib/albero/date';
import { chiaveCognome } from '../../lib/albero/nomi';

export default function Home() {
  const { grafo: g } = useAlbero();
  const [q, setQ] = useStatoPagina('cerca', '');
  // la ricerca avanzata (anni, padre, madre, coniuge): la stessa di «Come siamo parenti?»
  const fa = useFiltriAvanzati('cerca');
  const { filtri, conFiltri } = fa;
  const nome = q.trim().length >= 2 ? q : '';
  const cerco = !!nome || conFiltri;
  const ris = useMemo(() => (g && cerco ? g.trova(nome, filtri) : []), [g, nome, filtri, cerco]);
  const [mostrate, setMostrate] = useStatoPagina('mostrate', PER_VOLTA);
  useQuandoCambia(() => setMostrate(PER_VOLTA), [nome, filtri]);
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
          <div>
          <Indice etichetta="Indice" voci={[
            { testo: 'Le famiglie del paese', icona: 'famiglie', href: link('famiglie'), dopo: stat ? `${stat.cognomi} cognomi` : undefined },
            { testo: "L'albero di tutto il paese", icona: 'albero', href: link('intero') },
            { testo: 'Come si sono unite le famiglie', icona: 'unione', href: link('mappa') },
            { testo: 'Come siamo parenti?', icona: 'parenti', href: link('parentela') },
          ]} />
          {/* le due cose da fare, staccate dall'indice e più in basso */}
          <div className="ab-indice-fare">
            <Indice etichetta="Da fare" voci={[
              { testo: 'Aggiungi una persona', icona: 'aggiungi', href: link('nuova'), dopo: '+', evidente: true },
            ]} />
          </div>
          </div>
          <ScenaParenti />
        </div>
      )}
      {!cerco && <InfoDate />}
    </div>
  );
}

// In fondo: come si leggono le date che non vengono da un documento. Le regole sono quelle di
// lib/albero/diverse.ts (limiti e stima): se cambiano lì, vanno aggiornate anche qui.
function InfoDate() {
  return (
    <details className="ab-altre ab-info">
      <summary>Info · Come leggere le date</summary>
      <p>Non di tutti sappiamo quando sono nati o morti. Quando il giorno o l'anno non c'è, il sito dice quello che si può capire, e lo scrive in modo diverso per non confonderlo con una data vera.</p>

      <h3 className="ab-h3">Data senza niente davanti</h3>
      <p>Per esempio «12 marzo 1887» o «1887»: è la data scritta in un atto, su una lapide o comunicata dalla famiglia.</p>

      <h3 className="ab-h3">«circa», «verso il»</h3>
      <p>La data non è esatta. Di solito è calcolata dall'età scritta in un atto: chi nel 1841 ha «30 anni» è nato circa nel 1811. Nei vecchi atti le età sbagliano spesso di qualche anno, a volte anche di dieci.</p>

      <h3 className="ab-h3">«prima del», «dopo il» su una data di morte o di nascita</h3>
      <p>Non sappiamo quando, ma un documento fissa un limite. «Morto prima del 1938» vuol dire che in un atto del 1938 risulta già morto: per esempio la vedova si risposa, oppure un figlio si sposa ed è detto figlio «del fu». Può essere morto anche nei primi mesi di quell'anno.</p>

      <h3 className="ab-h3">«si ricava dalle altre date»</h3>
      <p>La data di nascita non è scritta: il sito la restringe guardando genitori, figli, fratelli, nozze e morte. Usa queste regole, tenute larghe apposta (e quando la data di un parente è «circa» si tiene largo di altri 10 anni):</p>
      <ul>
        <li>nessuno si sposa prima dei 13 anni;</li>
        <li>un padre ha figli da 16 a 80 anni, una madre da 15 a 55;</li>
        <li>un figlio può nascere fino a 10 mesi dopo la morte del padre;</li>
        <li>tra due fratelli passano al massimo 30 anni se hanno la stessa madre, 35 se hanno lo stesso padre;</li>
        <li>una madre non può avere figli dopo la sua morte, e nessuno vive più di 110 anni.</li>
      </ul>
      <p>Per esempio «nato tra il 1737 e il 1790». I limiti passano da un parente all'altro: quello di un nonno stringe quello del nipote, e quello di un nipote il nonno. Si ricalcolano da soli ogni volta che si aggiunge qualcosa, e servono anche a non proporre, quando si aggiunge qualcuno, chi per date non può esserlo. Una data scritta vale sempre più del calcolo, e i limiti valgono se le parentele inserite sono giuste.</p>

      <h3 className="ab-h3">«intorno al»</h3>
      <p>È una stima del sito per chi non ha la data, diversa da «circa» che viene da un atto. È la media di tutti gli indizi che ci sono, dove pesa di più quello che di solito sbaglia di meno, e resta sempre dentro i limiti:</p>
      <ul>
        <li>le nozze: 28 anni prima se è un uomo, 24 se è una donna;</li>
        <li>il primo figlio: 31 anni prima per il padre, 27 per la madre; l'ultimo: 42 e 37;</li>
        <li>i fratelli: più o meno l'anno in cui sono nati loro;</li>
        <li>i genitori: 31 anni dopo la madre, 35 dopo il padre, 6 dopo le loro nozze;</li>
        <li>il coniuge: il marito ha di solito 4 anni più della moglie;</li>
        <li>se non c'è niente di tutto questo, la stima fatta per i figli (qui si sbaglia di più).</li>
      </ul>
      <p>L'abbiamo provata su chi ha la data vera, nascondendola, e su 738 persone di cui l'età è poi saltata fuori in un atto: di solito sbaglia di 3 o 4 anni, e 9 volte su 10 di meno di 10. Chi è molto lontano dalla stima il sito non lo propone da solo, ma cercandolo si trova e si può scegliere.</p>
      <p>La stessa stima serve a mettere le persone nel secolo giusto nelle pagine delle famiglie; se manca anche quella, lì si guarda l'anno di morte.</p>

      <h3 className="ab-h3">Le altre scritte nelle schede e nei riquadri</h3>
      <ul>
        <li>«Ancora in vita nel 1816»: lo dice un matrimonio o la nascita di un figlio. Per il padre si contano 10 mesi prima della nascita, e con una data «circa» si torna indietro di 10 anni, per stare sicuri.</li>
        <li>«Morto prima del 1905 (calcolato)»: più di 110 anni non si vive (se la nascita è «circa» o stimata si contano altri 10 anni). Vale anche al posto di un «prima del» più largo scritto negli atti.</li>
        <li>Nei riquadri e negli elenchi, se le date sono scritte tutte e due: «1793 – 1823». Altrimenti due righe, prima la nascita e poi la morte.</li>
        <li>«nato intorno al 1775 (1737–1790)»: la stima e, tra parentesi, gli estremi certi: non prima del 1737 e non dopo il 1790.</li>
        <li>«morto tra il 1816 e il 1895»: non può essere morto prima del 1816, perché in quell'anno si è sposato o aspettava un figlio, e dopo il 1895 non può più essere vivo. Se la data del figlio è «circa», il primo anno torna indietro di 10 per stare sicuri. Il secondo viene da un atto in cui risulta già morto o dai 110 anni.</li>
        <li>«morta prima del 1972»: non c'è nessun fatto che dica fino a quando è vissuta, resta solo il secondo estremo.</li>
        <li>«deceduto»: è segnato così da chi l'ha inserito, ma non si sa altro e i 110 anni non sono ancora passati di sicuro.</li>
        <li>Solo la nascita: è vivo, oppure non sappiamo se è morto.</li>
        <li>Nel ventaglio e negli alberi a cerchio più grandi, dove lo spazio è poco, si legge tutto su una riga: «intorno al 1775 – dopo il 1816», «~1775» o «1930 – ?».</li>
      </ul>

      <p>Conosci una data vera? Apri la scheda della persona e scrivila: prende il posto di limiti e stime.</p>
    </details>
  );
}

// Accanto all'indice: la stessa animazione della pagina iniziale. Nessun nome: le persone sono archi,
// due si accendono e la strada sale fino all'antenato in comune e scende all'altra.
function ScenaParenti() {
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
  return (
    <aside className="ab-par" aria-label="Come siamo parenti?">
      <div className="ab-par-scena" ref={box} role="img" aria-label="Animazione: due persone dell'albero si accendono, una linea sale fino all'antenato in comune e scende all'altra persona, poi compare il nome della parentela" />
      <div className="ab-par-esito"><b ref={tit}>Cugini di secondo grado</b><span ref={sot}>Di sangue · bisnonni in comune · 6° grado</span></div>
      <ol className="ab-par-passi" ref={passi}>
        <li>Scegli due persone</li>
        <li>L'albero trova l'antenato in comune</li>
        <li>Ti dice la parentela</li>
      </ol>
    </aside>
  );
}
