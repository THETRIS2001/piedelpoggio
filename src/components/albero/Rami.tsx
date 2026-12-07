// Elenco a rami: tutto l'albero come elenco numerato, completo e leggero (va bene anche su telefono e su carta).

import { useMemo, useState } from 'react';
import { nomeCompleto, anni } from '../../lib/albero/grafo';
import { pulisci } from '../../lib/albero/nomi';
import { useAlbero, link, erroreAvviso } from './negozio';
import { SottoNav } from './ui';
import { costruisciRami } from './calcoloRami';
import { pdfRami } from './pdf';

export default function Rami({ id }: { id: string | null }) {
  const { grafo: g } = useAlbero();
  const p = id ? g?.get(id) : undefined;
  const dati = useMemo(() => (g ? costruisciRami(g, p ? p.id : null) : null), [g, p?.id]);
  const [q, setQ] = useState('');
  const [aperti, setAperti] = useState<'auto' | 'tutti' | 'nessuno'>('auto');
  const [occupato, setOccupato] = useState(false);
  if (!g || !dati) return null;
  if (id && !p) return <p className="ab-vuoto">Persona non trovata.</p>;
  const cerca = pulisci(q);
  const trova = (pid: string) => !!cerca && (g.ricerca.get(pid) || '').includes(cerca);
  const titolo = p ? `Discendenti di ${nomeCompleto(p)}` : 'Le famiglie di Piedelpoggio, ramo per ramo';
  const totale = dati.rami.reduce((s, r) => s + r.persone, 0);

  return (
    <div className="ab-vista">
      <SottoNav attiva="rami" id={id} />
      <h2 className="ab-h2">{p ? <>Discendenti di <a href={link(`p/${p.id}`)}>{nomeCompleto(p)}</a></> : 'Ramo per ramo'}</h2>
      <p className="ab-nota">
        {p ? <>{totale - 1} discendenti, </> : <>{dati.rami.length} rami con {totale} persone, </>}
        ogni capostipite con tutti i suoi discendenti. Il numero dice la strada: 2.3.1 è il primo figlio del terzo figlio del capostipite numero 2.
        Chi discende da due famiglie compare per intero una volta sola, nell'altra c'è il rimando.
      </p>
      <div className="ab-strumenti">
        <label className="ab-campo stretto largo"><span className="ab-lab">Trova nell'elenco</span>
          <input className="ab-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome o cognome" />
        </label>
        {!p && dati.rami.length > 1 && (
          <div className="ab-azioni">
            <button className="ab-btn piccolo" onClick={() => setAperti('tutti')}>Apri tutti</button>
            <button className="ab-btn piccolo" onClick={() => setAperti('nessuno')}>Chiudi tutti</button>
          </div>
        )}
        <button className="ab-btn pieno" disabled={occupato} onClick={async () => { setOccupato(true); try { await pdfRami(dati.rami, g, titolo); } catch (e) { erroreAvviso(e); } finally { setOccupato(false); } }}>
          {occupato ? 'Preparo il PDF…' : 'Scarica PDF'}
        </button>
      </div>

      <div className="ab-rami">
        {dati.rami.map((r) => {
          const conTrovati = !!cerca && r.righe.some((x) => trova(x.id));
          const aperto = cerca ? conTrovati : aperti === 'tutti' || (aperti === 'auto' && dati.rami.length <= 6);
          if (cerca && !conTrovati) return null;
          return (
            <details key={`${r.capo}-${aperti}-${cerca ? 'c' : ''}`} className="ab-ramo" open={aperto}>
              <summary><b>{r.titolo}</b> <span>{r.persone} {r.persone === 1 ? 'persona' : 'persone'}</span></summary>
              <ol>
                {r.righe.map((x) => {
                  const px = g.get(x.id);
                  if (!px) return null;
                  return (
                    <li key={x.num} className={`ab-ramo-r${trova(x.id) ? ' trovato' : ''}${x.rimando ? ' rimando' : ''}`} style={{ ['--l' as any]: Math.min(x.livello, 12) }}>
                      <span className="num">{x.num}</span>
                      <span className="cont">
                        <a className="nm" href={link(`p/${x.id}`)}>{nomeCompleto(px)}</a>
                        {anni(px, g) && <span className="an"> {anni(px, g)}</span>}
                        {x.coniugi.map((c) => {
                          const s = g.get(c);
                          return s ? <span key={c} className="sp"> {px.sesso === 'F' ? 'sposata con' : 'sposato con'} <a href={link(`p/${c}`)}>{nomeCompleto(s)}</a>{anni(s, g) ? ` (${anni(s, g)})` : ''}</span> : null;
                        })}
                        {x.rimando && <i className="rim"> compare già al numero {x.rimando}</i>}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </details>
          );
        })}
      </div>
      {!p && dati.sciolti.length > 0 && !cerca && (
        <section className="ab-sez">
          <h3 className="ab-h3">Ancora da collegare</h3>
          <p className="ab-nota">Persone senza genitori, coniugi o figli nell'albero.</p>
          <p className="ab-sciolti">{dati.sciolti.map((sid, i) => { const s = g.get(sid)!; return <span key={sid}>{i ? ', ' : ''}<a href={link(`p/${sid}`)}>{nomeCompleto(s)}</a></span>; })}</p>
        </section>
      )}
    </div>
  );
}
