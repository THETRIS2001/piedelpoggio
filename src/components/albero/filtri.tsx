// La ricerca avanzata (anni di nascita e di morte, padre, madre, coniuge), uguale dove serve: nella pagina iniziale e
// quando si sceglie una persona (es. «Come siamo parenti?»). Ogni filtro restringe quelli dopo.

import { useEffect, useMemo, useState } from 'react';
import type { Persona } from '../../lib/albero/tipi';
import { figlioDi, filtriAttivi, nomeCompleto, testoUtile, type FiltriRicerca, type Grafo } from '../../lib/albero/grafo';
import { annoBreve } from '../../lib/albero/date';
import { useAlbero, useStatoPagina } from './negozio';
import { CartaPersona } from './ui';

/** Quante persone si mostrano per volta: il numero trovato è sempre quello esatto, le altre si aprono con «Mostra altre». */
export const PER_VOLTA = 120;
const FILTRI_VUOTI = { nascitaDa: '', nascitaA: '', morteDa: '', morteA: '', padre: '', madre: '', coniuge: '' };
const TESTI_VUOTI = { padre: '', madre: '', coniuge: '' };
const PARENTI = [['padre', 'Padre'], ['madre', 'Madre'], ['coniuge', 'Coniuge']] as const;

/** Lo stato dei filtri: gli anni come scritti nelle caselle (contano solo se di 3 o 4 cifre), padre, madre e coniuge (id) e,
 *  per ognuno, quello che è scritto anche senza aver scelto nessun suggerimento (filtra lo stesso). */
export function useFiltriAvanzati(pagina?: string) {
  // con il nome della pagina, tornando indietro si ritrovano i filtri messi
  const con = (x: string) => (pagina ? `${pagina}-${x}` : null);
  const [fl, setFl] = useStatoPagina(con('filtri'), FILTRI_VUOTI);
  const [testi, setTesti] = useStatoPagina(con('testi'), TESTI_VUOTI);
  const [aperta, setAperta] = useStatoPagina(con('aperta'), false);
  const filtri = useMemo<FiltriRicerca>(() => {
    const n = (s: string) => (/^\d{3,4}$/.test(s.trim()) ? Number(s) : null);
    return { nascitaDa: n(fl.nascitaDa), nascitaA: n(fl.nascitaA), morteDa: n(fl.morteDa), morteA: n(fl.morteA), padre: fl.padre || null, madre: fl.madre || null, coniuge: fl.coniuge || null,
      padreTesto: !fl.padre && testoUtile(testi.padre) ? testi.padre : null, madreTesto: !fl.madre && testoUtile(testi.madre) ? testi.madre : null, coniugeTesto: !fl.coniuge && testoUtile(testi.coniuge) ? testi.coniuge : null };
  }, [fl, testi]);
  const conFiltri = filtriAttivi(filtri);
  const togli = () => { setFl(FILTRI_VUOTI); setTesti(TESTI_VUOTI); };
  return { fl, setFl, testi, setTesti, aperta, setAperta, filtri, conFiltri, togli };
}
export type StatoFiltri = ReturnType<typeof useFiltriAvanzati>;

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

/** Il riquadro «Ricerca avanzata». `nome` è quanto scritto nella casella di ricerca; `stretto` per le colonne strette (padre e madre uno sotto l'altro). */
export function PannelloFiltri({ g, nome, s, stretto = false }: { g: Grafo; nome: string; s: StatoFiltri; stretto?: boolean }) {
  const { fl, setFl, testi, setTesti, filtri } = s;
  // padre, madre e coniuge tra cui scegliere: solo chi lo è di qualcuno che rispetta già il nome e gli altri filtri messi
  const opzioni = useMemo(() => (s.aperta ? Object.fromEntries(PARENTI.map(([k]) => [k, g.opzioni(k, nome, filtri)])) as Record<'padre' | 'madre' | 'coniuge', { p: Persona; n: number }[]> : null), [g, s.aperta, nome, filtri]);
  return (
    <details className={`ab-altre ab-filtri${stretto ? ' stretto' : ''}`} open={s.aperta} onToggle={(e) => s.setAperta((e.currentTarget as HTMLDetailsElement).open)}>
      <summary>Ricerca avanzata{s.conFiltri ? ' (filtri attivi)' : ''}</summary>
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
      {s.conFiltri && <button type="button" className="ab-btn piccolo" onClick={s.togli}>Togli i filtri</button>}
    </details>
  );
}

/** Come ScegliPersona (si scrive nome e cognome, si tocca la persona) ma con anche la ricerca avanzata. */
export function ScegliPersonaAvanzata({ onScegli, escludi = [], segnaposto = 'Scrivi nome e cognome…', autofocus = false }: {
  onScegli: (p: Persona) => void; escludi?: string[]; segnaposto?: string; autofocus?: boolean;
}) {
  const { grafo: g } = useAlbero();
  const [q, setQ] = useState('');
  const s = useFiltriAvanzati();
  const nome = q.trim().length >= 2 ? q : '';
  const cerco = !!nome || s.conFiltri;
  const esc = escludi.join(',');
  const ris = useMemo(() => (g && cerco ? g.trova(nome, s.filtri).filter((p) => !escludi.includes(p.id)) : []), [g, nome, s.filtri, cerco, esc]);
  const [mostrate, setMostrate] = useState(PER_VOLTA);
  useEffect(() => setMostrate(PER_VOLTA), [nome, s.filtri]);
  if (!g) return null;
  return (
    <div className="ab-scegli">
      <input className="ab-input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={segnaposto} autoFocus={autofocus} aria-label={segnaposto} />
      <PannelloFiltri g={g} nome={nome} s={s} stretto />
      {cerco && (ris.length ? (
        <>
          <p className="ab-nota">{ris.length.toLocaleString('it-IT')} {ris.length === 1 ? 'persona trovata' : 'persone trovate'}. Tocca quella giusta.</p>
          <div className="ab-scegli-lista">
            {ris.slice(0, mostrate).map((p) => <CartaPersona key={p.id} p={p} g={g} piccola sotto={figlioDi(g, p)} onClick={() => onScegli(p)} />)}
            {ris.length > mostrate && (
              <p className="ab-nota">Ne vedi {mostrate.toLocaleString('it-IT')} su {ris.length.toLocaleString('it-IT')}. <button type="button" className="ab-btn piccolo" onClick={() => setMostrate(mostrate + PER_VOLTA)}>Mostra altre {Math.min(PER_VOLTA, ris.length - mostrate)}</button></p>
            )}
          </div>
        </>
      ) : <p className="ab-nota">Nessuno trovato{nome ? <> con «{nome}»</> : null}{s.conFiltri ? ' e con i filtri messi' : ''}.</p>)}
    </div>
  );
}
