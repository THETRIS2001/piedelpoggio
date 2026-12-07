// Lo storico di TUTTO: ogni modifica con chi, quando e cosa. Ognuna si può annullare;
// l'amministratore può riportare l'intero albero a com'era dopo una qualsiasi modifica.

import { useEffect, useState } from 'react';
import { ETICHETTE_CAMPI } from '../../lib/albero/tipi';
import { nomeCompleto } from '../../lib/albero/grafo';
import { scriviData } from '../../lib/albero/date';
import { useAlbero, storia, anteprimaAnnulla, annulla, gestione, scaricaBackup, chiaveAdmin, impostaAdmin, avvisa, erroreAvviso, link } from './negozio';
import { Modale, quandoBreve } from './ui';

type Pac = { seq: number; uid: string; quando: string; autore: string; azione: string; riassunto: string; annullato_da: string | null; dispositivo: string; ip?: string; righe: number };
type Mod = { tabella: string; riga: string; prima: any; dopo: any };

const NOMI_TAB: Record<string, string> = { persone: 'Persona', unioni: 'Matrimonio', media: 'Foto/documento', tag: 'Persona in foto', decisioni: 'Decisione sui doppioni' };

export default function Storico({ persona }: { persona?: string }) {
  const { grafo: g } = useAlbero();
  const [lista, setLista] = useState<Pac[]>([]);
  const [altri, setAltri] = useState(false);
  const [carico, setCarico] = useState(false);
  const [autoreF, setAutoreF] = useState('');
  const [aperto, setAperto] = useState<string | null>(null);
  const [dettaglio, setDettaglio] = useState<Record<string, Mod[]>>({});
  const [conferma, setConferma] = useState<null | { tipo: 'annulla'; p: Pac; anteprima: any } | { tipo: 'ripristina'; p: Pac; anteprima: any }>(null);
  const [admin, setAdmin] = useState(!!chiaveAdmin());
  const [pwd, setPwd] = useState('');
  const [v, setV] = useState(0);

  const carica = async (prima = 0) => {
    setCarico(true);
    try {
      const r = await storia({ n: 60, ...(prima ? { prima } : {}), ...(persona ? { persona } : {}), ...(autoreF ? { autore: autoreF } : {}) });
      setLista((l) => (prima ? [...l, ...r.pacchetti] : r.pacchetti));
      setAltri(r.altri);
    } catch (e) { erroreAvviso(e); } finally { setCarico(false); }
  };
  useEffect(() => { carica(); }, [persona, autoreF, v, g?.v]);

  const apri = async (uid: string) => {
    if (aperto === uid) { setAperto(null); return; }
    setAperto(uid);
    if (!dettaglio[uid]) {
      try { const r = await storia({ uid }); setDettaglio((d) => ({ ...d, [uid]: r.modifiche })); } catch (e) { erroreAvviso(e); }
    }
  };
  const chiediAnnulla = async (p: Pac) => {
    try { setConferma({ tipo: 'annulla', p, anteprima: await anteprimaAnnulla(p.uid) }); } catch (e) { erroreAvviso(e); }
  };
  const chiediRipristino = async (p: Pac) => {
    try { setConferma({ tipo: 'ripristina', p, anteprima: await gestione({ azione: 'anteprima-ripristino', seq: p.seq }) }); } catch (e) { erroreAvviso(e); }
  };
  const nomeDi = (id: string | null) => {
    if (!id) return '—';
    const p = g?.get(id);
    return p ? nomeCompleto(p) : `(scheda ${id})`;
  };
  const val = (c: string, x: any) => {
    if (x === null || x === undefined || x === '') return '—';
    if (['padre_id', 'madre_id', 'a_id', 'b_id', 'persona_id', 'unito_in'].includes(c)) return nomeDi(x);
    if (c === 'eliminato') return x ? 'eliminata' : 'presente';
    if (c === 'sesso') return x === 'M' ? 'uomo' : x === 'F' ? 'donna' : '—';
    if (c === 'nascita' || c === 'morte' || c === 'data') return scriviData(x) || x;
    return String(x);
  };
  const titoloRiga = (m: Mod) => {
    const r = m.dopo || m.prima || {};
    if (m.tabella === 'persone') return `${r.nome || ''} ${r.cognome || ''}`.trim() || 'senza nome';
    if (m.tabella === 'unioni') return `${nomeDi(r.a_id)} e ${nomeDi(r.b_id)}`;
    if (m.tabella === 'tag') return nomeDi(r.persona_id);
    if (m.tabella === 'decisioni') return `${nomeDi(r.a_id)} / ${nomeDi(r.b_id)}`;
    return r.titolo || '';
  };

  return (
    <div>
      <h2 className="ab-h2">{persona ? <>Storico di <a href={link(`p/${persona}`)}>{nomeDi(persona)}</a></> : 'Storico di tutte le modifiche'}</h2>
      <p className="ab-nota">Qui c'è <b>tutto</b> quello che è stato fatto, da chi e quando. Niente viene mai cancellato davvero: ogni modifica si può annullare, anche un annullamento.</p>
      {autoreF && <p>Solo le modifiche di <b>{autoreF}</b> <button className="ab-btn piccolo" onClick={() => setAutoreF('')}>Mostra tutti</button></p>}
      <ol className="ab-storia">
        {lista.map((p) => (
          <li key={p.uid} className={p.annullato_da ? 'annullato' : ''}>
            <div className="ab-storia-t">
              <span className="ab-quando">{quandoBreve(p.quando)}</span>
              <button className="ab-chi" onClick={() => setAutoreF(p.autore)} title="Vedi solo le sue modifiche">{p.autore}</button>
              {p.annullato_da && <i className="ab-stato">annullata</i>}
              {p.azione === 'ripristino' && <i className="ab-stato">ripristino dell'amministratore</i>}
            </div>
            <p className="ab-riass">{p.riassunto}</p>
            <div className="ab-azioni">
              <button className="ab-btn piccolo" onClick={() => apri(p.uid)} aria-expanded={aperto === p.uid}>{aperto === p.uid ? 'Nascondi dettagli' : 'Dettagli'}</button>
              {!p.annullato_da && <button className="ab-btn piccolo" onClick={() => chiediAnnulla(p)}>Annulla questa modifica</button>}
              {admin && <button className="ab-btn piccolo rosso" onClick={() => chiediRipristino(p)}>Riporta tutto a subito dopo questa</button>}
            </div>
            {aperto === p.uid && (
              <div className="ab-dett">
                <p className="ab-nota">{p.dispositivo}{p.ip ? ` · impronta ${p.ip}` : ''} · pacchetto n. {p.seq}</p>
                {(dettaglio[p.uid] || []).map((m, i) => {
                  const campi = Object.keys(m.dopo || {}).filter((c) => !['creato', 'modificato', 'id'].includes(c) && (m.prima ? String(m.prima[c] ?? '') !== String(m.dopo[c] ?? '') : m.dopo[c] !== '' && m.dopo[c] !== null && m.dopo[c] !== 0));
                  return (
                    <div key={i} className="ab-mod">
                      <b>{NOMI_TAB[m.tabella] || m.tabella}{m.prima ? '' : ' (nuova)'}: {titoloRiga(m)}</b>
                      <table><tbody>
                        {campi.map((c) => (
                          <tr key={c}><th>{ETICHETTE_CAMPI[c] || c}</th>{m.prima && <td className="prima">{val(c, m.prima[c])}</td>}<td className="dopo">{val(c, m.dopo[c])}</td></tr>
                        ))}
                      </tbody></table>
                    </div>
                  );
                })}
              </div>
            )}
          </li>
        ))}
      </ol>
      {!lista.length && !carico && <p className="ab-vuoto">Ancora nessuna modifica.</p>}
      {altri && <button className="ab-btn grande" disabled={carico} onClick={() => carica(lista[lista.length - 1]?.seq)}>{carico ? 'Carico…' : 'Modifiche più vecchie'}</button>}

      <details className="ab-admin" open={admin}>
        <summary>Gestione (solo amministratore)</summary>
        {admin ? (
          <div>
            <p>Sei dentro come amministratore. Accanto a ogni modifica trovi <b>«Riporta tutto a subito dopo questa»</b>: l'albero torna esattamente com'era in quel momento (e anche questo si può annullare).</p>
            <div className="ab-azioni">
              <button className="ab-btn" onClick={() => scaricaBackup().catch(erroreAvviso)}>Scarica copia completa (con tutto lo storico)</button>
              <button className="ab-btn" onClick={() => { impostaAdmin(''); setAdmin(false); }}>Esci</button>
            </div>
          </div>
        ) : (
          <form onSubmit={async (e) => {
            e.preventDefault();
            impostaAdmin(pwd);
            try { await gestione({ azione: 'verifica' }); setAdmin(true); setPwd(''); avvisa({ testo: 'Accesso di gestione attivo' }); setV(v + 1); }
            catch (err) { impostaAdmin(''); erroreAvviso(err); }
          }}>
            <input className="ab-input" type="password" value={pwd} onChange={(e) => setPwd(e.target.value)} placeholder="Password di gestione del sito" autoComplete="current-password" />
            <button className="ab-btn">Entra</button>
          </form>
        )}
      </details>

      {conferma?.tipo === 'annulla' && (
        <Modale titolo="Annullare questa modifica?" onChiudi={() => setConferma(null)}>
          <p>«{conferma.p.riassunto}»</p>
          {conferma.anteprima.pacchetti.length > 1 && (
            <>
              <p>Dopo, qualcuno ha cambiato le stesse cose. Per annullarla senza fare pasticci verranno annullate <b>anche queste modifiche successive</b>:</p>
              <ul className="ab-elenco">{conferma.anteprima.pacchetti.filter((x: any) => x.uid !== conferma.p.uid).map((x: any) => <li key={x.uid}>{quandoBreve(x.quando)} · {x.autore}: {x.riassunto}</li>)}</ul>
            </>
          )}
          {conferma.anteprima.conflitti > 0 && <p className="ab-err">Attenzione: alcune righe sono cambiate in modo non ricostruibile. {admin ? 'Come amministratore puoi forzare.' : 'Chiedi all\'amministratore.'}</p>}
          <p className="ab-nota">Anche l'annullamento finirà nello storico e si potrà a sua volta annullare.</p>
          <div className="ab-azioni">
            <button className="ab-btn pieno" disabled={conferma.anteprima.conflitti > 0 && !admin} onClick={async () => {
              try {
                const r = await annulla(conferma.p.uid, conferma.anteprima.conflitti > 0);
                avvisa({ testo: `Annullat${r.annullati > 1 ? `e ${r.annullati} modifiche` : 'a'}.`, annulla: r.uid || undefined });
                setConferma(null); setV(v + 1);
              } catch (e) { erroreAvviso(e); }
            }}>Sì, annulla</button>
            <button className="ab-btn" onClick={() => setConferma(null)}>No</button>
          </div>
        </Modale>
      )}
      {conferma?.tipo === 'ripristina' && (
        <Modale titolo="Riportare tutto l'albero a quel momento?" onChiudi={() => setConferma(null)}>
          <p>L'albero tornerà com'era il <b>{quandoBreve(conferma.p.quando)}</b>, subito dopo «{conferma.p.riassunto}».</p>
          <p>Verranno annullate <b>{conferma.anteprima.pacchetti}</b> modifiche fatte dopo ({conferma.anteprima.righe} righe toccate){conferma.anteprima.pacchetti ? ', per esempio:' : '.'}</p>
          {conferma.anteprima.primi?.length > 0 && <ul className="ab-elenco">{conferma.anteprima.primi.map((x: any, i: number) => <li key={i}>{quandoBreve(x.quando)} · {x.autore}: {x.riassunto}</li>)}</ul>}
          <p className="ab-nota">Non si perde niente: anche il ripristino si potrà annullare dallo storico.</p>
          <div className="ab-azioni">
            <button className="ab-btn rosso pieno" onClick={async () => {
              try {
                const r = await gestione({ azione: 'ripristina', seq: conferma.p.seq });
                avvisa({ testo: 'Albero riportato a quel momento.', annulla: r.uid || undefined });
                setConferma(null); setV(v + 1);
              } catch (e) { erroreAvviso(e); }
            }}>Sì, riporta indietro</button>
            <button className="ab-btn" onClick={() => setConferma(null)}>No</button>
          </div>
        </Modale>
      )}
    </div>
  );
}
