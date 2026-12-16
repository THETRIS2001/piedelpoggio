// Pagina iniziale: una grande casella "cerca una persona", e sotto le strade principali.

import { useEffect, useMemo, useState } from 'react';
import type { Grafo } from '../../lib/albero/grafo';
import { useAlbero, link } from './negozio';
import { CartaPersona, Indice } from './ui';
import { useNumeroDoppioni } from './Doppioni';
import { figlioDi, filtriAttivi, nomeCompleto, testoUtile, type FiltriRicerca } from '../../lib/albero/grafo';
import { anno, annoBreve } from '../../lib/albero/date';
import { chiaveCognome } from '../../lib/albero/nomi';
import type { Persona } from '../../lib/albero/tipi';

/** Quante persone si mostrano per volta: il numero trovato è sempre quello esatto, le altre si aprono con «Mostra altre». */
const PER_VOLTA = 120;
const FILTRI_VUOTI = { nascitaDa: '', nascitaA: '', morteDa: '', morteA: '', padre: '', madre: '', coniuge: '' };
const PARENTI = [['padre', 'Padre'], ['madre', 'Madre'], ['coniuge', 'Coniuge']] as const;

/**
 * Padre, madre o coniuge nella ricerca avanzata: si scrive e sotto compaiono i suggerimenti, solo tra chi va bene con il
 * nome e con gli altri filtri già messi (`opzioni`). Scelto uno, resta scritto con il pulsante per toglierlo.
 */
function CampoParente({ g, titolo, valore, testo, onTesto, opzioni, onScegli }: { g: Grafo; titolo: string; valore: string; testo: string; onTesto: (t: string) => void; opzioni: { p: Persona; n: number }[]; onScegli: (id: string) => void }) {
  const [aperto, setAperto] = useState(false);
  const scelto = valore ? g.get(valore) : null;
  const trovati = useMemo(() => opzioni.filter(({ p }) => g.combacia(p, testo)), [opzioni, testo, g]);
  const DI_PIU = 8;
  if (scelto) {
    const date = scelto.nascita || scelto.morte ? `${annoBreve(scelto.nascita) || '?'}–${annoBreve(scelto.morte)}` : '';
    const di = figlioDi(g, scelto);
    return (
      <div className="ab-filtri-p">
        <span>{titolo}</span>
        <div className="ab-filtri-sel">
          <div className="ab-filtri-sel-t">
            <span><b>{nomeCompleto(scelto)}</b>{date && <> <span className="ab-tenue">{date}</span></>}</span>
            {di && <i>{di}</i>}
          </div>
          <button type="button" className="ab-togli" onClick={() => { onScegli(''); onTesto(''); }} aria-label={`Togli ${titolo.toLowerCase()}`}>Togli</button>
        </div>
      </div>
    );
  }
  return (
    <div className="ab-filtri-p">
      <label>
        <span>{titolo}</span>
        <input className="ab-input" type="search" value={testo} autoComplete="off" placeholder={`Scrivi il nome ${titolo === 'Madre' ? 'della madre' : `del ${titolo.toLowerCase()}`}…`}
          onChange={(e) => { onTesto(e.target.value); setAperto(true); }} onFocus={() => setAperto(true)} onBlur={() => setAperto(false)} />
      </label>
      {aperto && (
        // mousedown non toglie il fuoco dalla casella: così il tocco su un suggerimento arriva prima che l'elenco si chiuda
        <div className="ab-scegli-lista" onMouseDown={(e) => e.preventDefault()}>
          {trovati.slice(0, DI_PIU * 4).map(({ p, n }) => (
            <CartaPersona key={p.id} p={p} g={g} piccola sotto={[figlioDi(g, p), `${n} ${n === 1 ? 'persona trovata' : 'persone trovate'}`].filter(Boolean).join(' · ')}
              onClick={() => { onScegli(p.id); onTesto(''); setAperto(false); }} />
          ))}
          {trovati.length > DI_PIU * 4 && <p className="ab-nota">Altri {trovati.length - DI_PIU * 4}: scrivi per restringere.</p>}
          {!trovati.length && <p className="ab-nota">{opzioni.length ? `Nessun ${titolo.toLowerCase()} con «${testo}» va bene con i filtri messi.` : 'Nessuno va bene con i filtri messi.'}</p>}
        </div>
      )}
    </div>
  );
}

export default function Home() {
  const { grafo: g } = useAlbero();
  const nDoppioni = useNumeroDoppioni();
  const [q, setQ] = useState('');
  // la ricerca avanzata: gli anni come scritti nelle caselle (contano solo se di 3 o 4 cifre) e padre, madre, coniuge (id)
  const [fl, setFl] = useState(FILTRI_VUOTI);
  // quello che è scritto in padre, madre e coniuge anche senza aver scelto nessuno dei suggerimenti: filtra lo stesso
  const [testi, setTesti] = useState({ padre: '', madre: '', coniuge: '' });
  const filtri = useMemo<FiltriRicerca>(() => {
    const n = (s: string) => (/^\d{3,4}$/.test(s.trim()) ? Number(s) : null);
    return { nascitaDa: n(fl.nascitaDa), nascitaA: n(fl.nascitaA), morteDa: n(fl.morteDa), morteA: n(fl.morteA), padre: fl.padre || null, madre: fl.madre || null, coniuge: fl.coniuge || null,
      padreTesto: !fl.padre && testoUtile(testi.padre) ? testi.padre : null, madreTesto: !fl.madre && testoUtile(testi.madre) ? testi.madre : null, coniugeTesto: !fl.coniuge && testoUtile(testi.coniuge) ? testi.coniuge : null };
  }, [fl, testi]);
  const conFiltri = filtriAttivi(filtri);
  const nome = q.trim().length >= 2 ? q : '';
  const cerco = !!nome || conFiltri;
  const ris = useMemo(() => (g && cerco ? g.trova(nome, filtri) : []), [g, nome, filtri, cerco]);
  const [mostrate, setMostrate] = useState(PER_VOLTA);
  useEffect(() => setMostrate(PER_VOLTA), [nome, filtri]);
  // padre, madre e coniuge tra cui scegliere: solo chi lo è di qualcuno che rispetta già il nome e gli altri filtri messi
  const [avanzata, setAvanzata] = useState(false);
  const opzioni = useMemo(() => (g && avanzata ? Object.fromEntries(PARENTI.map(([k]) => [k, g.opzioni(k, nome, filtri)])) as Record<'padre' | 'madre' | 'coniuge', { p: Persona; n: number }[]> : null), [g, avanzata, nome, filtri]);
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
        <details className="ab-altre ab-filtri" open={avanzata} onToggle={(e) => setAvanzata((e.currentTarget as HTMLDetailsElement).open)}>
          <summary>Ricerca avanzata{conFiltri ? ' (filtri attivi)' : ''}</summary>
          <p className="ab-nota">Ogni filtro restringe quelli dopo: in padre, madre e coniuge compaiono solo le persone che vanno bene con il nome e con i filtri già messi. Delle date contano solo gli anni; chi non ha la data indicata non compare se c'è un limite su quella data.</p>
          {([['nascita', 'Nati', 'nascitaDa', 'nascitaA'], ['morte', 'Morti', 'morteDa', 'morteA']] as const).map(([k, titolo, da, a]) => (
            <fieldset className="ab-filtri-r" key={k}>
              <legend>{titolo}</legend>
              <label><span>dall'anno</span><input className="ab-input" inputMode="numeric" maxLength={4} value={fl[da]} onChange={(e) => setFl({ ...fl, [da]: e.target.value.replace(/\D/g, '') })} placeholder="es. 1850" aria-label={`${titolo}: dall'anno`} /></label>
              <label><span>all'anno</span><input className="ab-input" inputMode="numeric" maxLength={4} value={fl[a]} onChange={(e) => setFl({ ...fl, [a]: e.target.value.replace(/\D/g, '') })} placeholder="es. 1900" aria-label={`${titolo}: all'anno`} /></label>
            </fieldset>
          ))}
          <div className="ab-filtri-g">
            {PARENTI.map(([k, titolo]) => (
              <CampoParente key={k} g={g} titolo={titolo} valore={fl[k]} testo={testi[k]} onTesto={(t) => setTesti({ ...testi, [k]: t })} opzioni={opzioni?.[k] ?? []} onScegli={(id) => setFl({ ...fl, [k]: id })} />
            ))}
          </div>
          {conFiltri && <button type="button" className="ab-btn piccolo" onClick={() => { setFl(FILTRI_VUOTI); setTesti({ padre: '', madre: '', coniuge: '' }); }}>Togli i filtri</button>}
        </details>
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
