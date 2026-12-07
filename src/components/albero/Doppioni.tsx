// Possibili doppioni (la stessa persona inserita due volte, magari da due rami diversi) e unione delle schede.

import { useEffect, useMemo, useState } from 'react';
import type { Persona } from '../../lib/albero/tipi';
import { CAMPI_PERSONA_MODIFICABILI, ETICHETTE_CAMPI } from '../../lib/albero/tipi';
import { nomeCompleto, figlioDi, anni, type Grafo } from '../../lib/albero/grafo';
import { scriviData } from '../../lib/albero/date';
import { tuttiIDoppioni, confronta, ipotesiDa, DUBBIO_A, type Coppia } from '../../lib/albero/riconosci';
import { useAlbero, azione, link, vai, chiediIA, erroreAvviso } from './negozio';
import { CartaPersona, Barra, Modale } from './ui';

type IA = { verdetto: string; probabilita: number; spiegazione: string; da_verificare: string };

function ParereIA({ ia }: { ia: IA }) {
  return (
    <div className={`ab-ia ${ia.verdetto}`}>
      <b>Parere dell'intelligenza artificiale: {ia.verdetto === 'stessa' ? 'probabilmente la stessa persona' : ia.verdetto === 'diverse' ? 'probabilmente persone diverse' : 'non si può dire'} ({ia.probabilita}%)</b>
      <p>{ia.spiegazione}</p>
      {ia.da_verificare && <p className="ab-nota">Da verificare: {ia.da_verificare}</p>}
    </div>
  );
}

/** Quanti possibili doppioni ci sono (per mostrare la voce nel menu solo se servono). */
export function useNumeroDoppioni(): number {
  const { grafo: g } = useAlbero();
  return useMemo(() => (g ? tuttiIDoppioni(g).length : 0), [g]);
}

export function Doppioni() {
  const { grafo: g } = useAlbero();
  const [quanti, setQuanti] = useState(25);
  const [soloForti, setSoloForti] = useState(false);
  const tutti = useMemo(() => (g ? tuttiIDoppioni(g) : []), [g]);
  if (!g) return null;
  const lista = soloForti ? tutti.filter((c) => c.esito.punteggio >= 75) : tutti;
  return (
    <div>
      <h2 className="ab-h2">Possibili doppioni</h2>
      <p className="ab-nota">Persone che forse sono state inserite due volte (succede quando due famiglie aggiungono lo stesso antenato dai loro rami). Il sito confronta nomi, anni, genitori, coniugi e figli. <b>Decidi tu</b>: unire, oppure dire che sono persone diverse. Tutto si può annullare.</p>
      <div className="ab-scelte">
        <button className={!soloForti ? 'on' : ''} onClick={() => setSoloForti(false)}>Tutti ({tutti.length})</button>
        <button className={soloForti ? 'on' : ''} onClick={() => setSoloForti(true)}>Solo molto probabili ({tutti.filter((c) => c.esito.punteggio >= 75).length})</button>
      </div>
      {!lista.length && <p className="ab-vuoto">Nessun possibile doppione trovato. Ottimo!</p>}
      {lista.slice(0, quanti).map((c) => <CoppiaCarta key={c.a.id + c.b.id} c={c} g={g} />)}
      {lista.length > quanti && <button className="ab-btn grande" onClick={() => setQuanti(quanti + 25)}>Mostra altri</button>}
    </div>
  );
}

function CoppiaCarta({ c, g }: { c: Coppia; g: Grafo }) {
  const [ia, setIa] = useState<IA | 'attesa' | null>(null);
  return (
    <div className="ab-coppia">
      <div className="ab-coppia-p">
        <CartaPersona p={c.a} g={g} sotto={figlioDi(g, c.a)} />
        <CartaPersona p={c.b} g={g} sotto={figlioDi(g, c.b)} />
      </div>
      <Barra punteggio={c.esito.punteggio} />
      <ul className="ab-ragioni">
        {c.esito.pro.map((r) => <li key={r} className="si">{r}</li>)}
        {c.esito.contro.map((r) => <li key={r} className="no">{r}</li>)}
      </ul>
      {ia && ia !== 'attesa' && <ParereIA ia={ia} />}
      <div className="ab-azioni">
        <a className="ab-btn pieno" href={link(`unisci/${c.a.id}/${c.b.id}`)}>Confronta e unisci</a>
        <button className="ab-btn" onClick={() => azione({ tipo: 'decisione.diverse', a: c.a.id, b: c.b.id }).catch(erroreAvviso)}>Sono persone diverse</button>
        {c.esito.punteggio <= DUBBIO_A && ia === null && <button className="ab-btn" onClick={async () => { setIa('attesa'); try { setIa(await chiediIA(c.a.id, c.b.id)); } catch (e) { setIa(null); erroreAvviso(e); } }}>Chiedi all'IA</button>}
        {ia === 'attesa' && <span className="ab-nota">L'IA sta ragionando…</span>}
      </div>
    </div>
  );
}

const CAMPI = [...CAMPI_PERSONA_MODIFICABILI.filter((c) => !c.endsWith('_q') && c !== 'vivo'), 'padre_id', 'madre_id'] as const;

function valore(g: Grafo, p: Persona, c: string): string {
  if (c === 'padre_id' || c === 'madre_id') return nomeCompleto(g.get((p as any)[c])) || '';
  if (c === 'nascita') return scriviData(p.nascita, p.nascita_q);
  if (c === 'morte') return scriviData(p.morte, p.morte_q);
  if (c === 'sesso') return p.sesso === 'M' ? 'Uomo' : p.sesso === 'F' ? 'Donna' : '';
  return String((p as any)[c] ?? '');
}

export function Unisci({ a, b }: { a: string; b: string }) {
  const { grafo: g } = useAlbero();
  const [scambia, setScambia] = useState(false);
  const [scelte, setScelte] = useState<Record<string, 'tieni' | 'togli'>>({});
  const [ia, setIa] = useState<IA | 'attesa' | null>(null);
  const [fatto, setFatto] = useState<{ tieni: string; lista: { a: string; b: string; perche: string }[] } | null>(null);
  const [salvo, setSalvo] = useState(false);
  useEffect(() => { setScelte({}); }, [a, b, scambia]);
  if (!g) return null;
  if (fatto) {
    const fine = () => { setFatto(null); vai(`p/${fatto.tieni}`); };
    return (
      <Modale titolo="Unite! Controlla anche questo" onChiudi={fine}>
        {fatto.lista.map((s) => (
          <div key={s.a + s.b} className="ab-campo">
            <p>{s.perche}</p>
            <a className="ab-btn pieno" href={link(`unisci/${s.a}/${s.b}`)} onClick={() => setFatto(null)}>Confronta anche loro</a>
          </div>
        ))}
        <button className="ab-btn" onClick={fine}>Non ora</button>
      </Modale>
    );
  }
  const P1 = g.get(a), P2 = g.get(b);
  if (!P1 || !P2) return <p className="ab-vuoto">Una delle due schede non c'è più (forse è già stata unita). <a href={link('doppioni')}>Torna ai doppioni</a></p>;
  // si tiene la scheda con più parenti collegati, salvo scelta diversa
  const peso = (p: Persona) => g.figli(p).length + g.coniugi(p).length + g.genitori(p).length + (g.mediaDi.get(p.id)?.length || 0);
  const primaTieni = peso(P1) >= peso(P2);
  const tieni = (primaTieni !== scambia) ? P1 : P2;
  const togli = tieni === P1 ? P2 : P1;
  const esito = confronta(g, ipotesiDa(tieni), togli);
  const impossibile = !esito && (g.èAntenato(tieni.id, togli.id) || g.èAntenato(togli.id, tieni.id) || (tieni.sesso && togli.sesso && tieni.sesso !== togli.sesso));
  const diversi = CAMPI.filter((c) => valore(g, tieni, c) && valore(g, togli, c) && valore(g, tieni, c) !== valore(g, togli, c));
  const unisci = async () => {
    setSalvo(true);
    try {
      const r = await azione({ tipo: 'persone.unisci', tieni: tieni.id, togli: togli.id, scelte });
      if (r.suggerisci?.length) setFatto({ tieni: tieni.id, lista: r.suggerisci });
      else vai(`p/${tieni.id}`);
    } catch (e) { erroreAvviso(e); } finally { setSalvo(false); }
  };
  const figliDopo = new Set([...g.figli(tieni), ...g.figli(togli)].map((x) => x.id)).size;

  return (
    <div>
      <p><a href={link('doppioni')}>← Tutti i doppioni</a></p>
      <h2 className="ab-h2">Sono la stessa persona?</h2>
      {esito ? <Barra punteggio={esito.punteggio} /> : <p className="ab-err">{impossibile ? 'Il sito ritiene impossibile che siano la stessa persona (una discende dall\'altra, o sesso diverso).' : 'Per il sito sono molto probabilmente persone diverse.'}</p>}
      {esito && (
        <ul className="ab-ragioni">
          {esito.pro.map((r) => <li key={r} className="si">{r}</li>)}
          {esito.contro.map((r) => <li key={r} className="no">{r}</li>)}
        </ul>
      )}
      {ia && ia !== 'attesa' && <ParereIA ia={ia} />}
      {ia === null && <button className="ab-btn" onClick={async () => { setIa('attesa'); try { setIa(await chiediIA(tieni.id, togli.id)); } catch (e) { setIa(null); erroreAvviso(e); } }}>Chiedi il parere dell'intelligenza artificiale</button>}
      {ia === 'attesa' && <p className="ab-nota">L'IA sta ragionando…</p>}

      <div className="ab-confronto">
        {[tieni, togli].map((p, i) => (
          <div key={p.id} className={i === 0 ? 'tieni' : 'togli'}>
            <i className="ab-ruolo">{i === 0 ? 'questa scheda resta' : 'questa confluisce nell\'altra'}</i>
            <CartaPersona p={p} g={g} sotto={figlioDi(g, p)} />
            <ul className="ab-parenti">
              {g.coniugi(p).map(({ coniuge }) => <li key={coniuge.id}>{coniuge.sesso === 'F' ? 'Moglie' : 'Marito'}: {nomeCompleto(coniuge)} {anni(coniuge, g)}</li>)}
              {g.figli(p).length > 0 && <li>Figli: {g.figli(p).map((f) => f.nome).join(', ')}</li>}
              {(g.mediaDi.get(p.id)?.length || 0) > 0 && <li>Foto: {g.mediaDi.get(p.id)!.length}</li>}
            </ul>
          </div>
        ))}
      </div>
      <button className="ab-btn piccolo" onClick={() => setScambia(!scambia)}>⇄ Tieni l'altra scheda</button>

      {diversi.length > 0 && (
        <section className="ab-sez">
          <h3 className="ab-h3">Dove le schede non sono d'accordo, quale tenere?</h3>
          {diversi.map((c) => (
            <div key={c} className="ab-campo">
              <span className="ab-lab">{ETICHETTE_CAMPI[c]}</span>
              <div className="ab-scelte">
                {(['tieni', 'togli'] as const).map((k) => (
                  <button key={k} className={(scelte[c] || 'tieni') === k ? 'on' : ''} aria-pressed={(scelte[c] || 'tieni') === k} onClick={() => setScelte({ ...scelte, [c]: k })}>
                    {valore(g, k === 'tieni' ? tieni : togli, c)}
                  </button>
                ))}
              </div>
            </div>
          ))}
          {diversi.some((c) => c === 'padre_id' || c === 'madre_id') && <p className="ab-nota">I genitori sono diversi: dopo l'unione il sito ti proporrà di controllare se anche loro sono la stessa persona.</p>}
        </section>
      )}
      <p className="ab-nota">Unendo: i dati mancanti in una scheda vengono presi dall'altra; figli ({figliDopo}), matrimoni e foto passano tutti alla scheda che resta. Si può annullare in qualsiasi momento.</p>
      <div className="ab-azioni">
        <button className="ab-btn pieno grande" disabled={salvo || !!impossibile} onClick={unisci}>{salvo ? 'Unisco…' : 'Sì, sono la stessa persona: unisci'}</button>
        <button className="ab-btn grande" onClick={async () => { try { await azione({ tipo: 'decisione.diverse', a: tieni.id, b: togli.id }); vai('doppioni'); } catch (e) { erroreAvviso(e); } }}>No, sono persone diverse</button>
      </div>
    </div>
  );
}
