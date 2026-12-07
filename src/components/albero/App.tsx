// L'albero genealogico di Piedelpoggio: app dentro la pagina /info/albero.
// Indirizzi con il cancelletto (#/p/ID, #/albero/ID, ...) così ogni scheda si può mandare su WhatsApp.

import React, { useEffect, useRef, useState } from 'react';
import { useAlbero, useAggiornamentoPeriodico, useRotta, useAvvisi, togliAvviso, registraRichiestaNome, autore, impostaAutore, annulla, avvisa, erroreAvviso, link } from './negozio';
import { Modale } from './ui';
import Home from './Home';
import Scheda from './Scheda';
import Modulo from './Modulo';
import AlberoVista from './AlberoVista';
import Ventaglio from './Ventaglio';
import { Famiglie, Famiglia } from './Famiglie';
import Tempo from './Tempo';
import Parentela from './Parentela';
import { Doppioni, Unisci } from './Doppioni';
import Stampa from './Stampa';
import Intero from './Intero';
import Mappa from './Mappa';
import { nomeCompleto, type Grafo } from '../../lib/albero/grafo';
import { chiaveCognome } from '../../lib/albero/nomi';

/** Il livello sopra la pagina in cui si è, per l'unico link «←»: dalla famiglia alle famiglie, da una vista della persona alla sua scheda… */
function livelloSopra(g: Grafo, parti: string[], q: URLSearchParams): [string, string] {
  const [p0, p1, p2] = parti;
  const inizio: [string, string] = ['', "Inizio dell'albero"];
  const scheda = (id?: string | null): [string, string] => { const p = id ? g.get(id) : undefined; return p ? [`p/${p.id}`, nomeCompleto(p)] : inizio; };
  if (p0 === 'famiglia') return ['famiglie', 'Le famiglie'];
  if (p0 === 'tempo' && p1 === 'f' && p2) {
    const c = [...g.persone.values()].find((x) => chiaveCognome(x.cognome) === p2)?.cognome;
    return [`famiglia/${encodeURIComponent(p2)}`, c ? `Famiglia ${c}` : 'Le famiglie'];
  }
  if (p0 === 'unisci') return ['doppioni', 'I doppioni'];
  if (p0 === 'nuova') return scheda(q.get('di'));
  if (['modifica', 'albero', 'ventaglio', 'tempo', 'stampa', 'intero'].includes(p0 || '') && p1) return scheda(p1);
  return inizio;
}

export default function App() {
  useAggiornamentoPeriodico();
  const { grafo: g, errore, caricando } = useAlbero();
  const rotta = useRotta();
  const [chiediNome, setChiediNome] = useState<{ risolvi: (n: string | null) => void } | null>(null);
  const radice = useRef<HTMLDivElement>(null);
  const primo = useRef(true);

  useEffect(() => {
    registraRichiestaNome(() => new Promise((risolvi) => setChiediNome({ risolvi })));
  }, []);

  // cambiando vista si torna all'inizio dell'app (non della pagina, che ha la testata grande)
  const chiave = rotta.parti.join('/');
  useEffect(() => {
    const el = radice.current;
    if (!el) return;
    const iniziale = primo.current;
    primo.current = false;
    if (iniziale && !rotta.parti.length) return;
    const top = el.getBoundingClientRect().top + window.scrollY - 70;
    window.scrollTo({ top, behavior: 'instant' as ScrollBehavior });
  }, [chiave]);

  const [p0, p1, p2] = rotta.parti;
  let vista: React.ReactElement;
  if (!g) {
    vista = (
      <div className="ab-vuoto">
        {caricando ? <p className="ab-carica">Sto caricando l'albero…</p> : <><p className="ab-err">{errore || 'Albero non disponibile.'}</p><button className="ab-btn" onClick={() => location.reload()}>Riprova</button></>}
      </div>
    );
  } else if (p0 === 'p' && p1) vista = <Scheda id={p1} />;
  else if (p0 === 'nuova') vista = <Modulo come={(rotta.q.get('come') as any) || null} di={rotta.q.get('di')} altro={rotta.q.get('altro')} />;
  else if (p0 === 'modifica' && p1) vista = <Modulo id={p1} />;
  else if (p0 === 'mappa') vista = <Mappa />;
  else if (p0 === 'intero') vista = <Intero id={p1 || null} su={Number(rotta.q.get('su') || 3)} />;
  else if (p0 === 'albero' && p1) vista = <AlberoVista id={p1} su={Number(rotta.q.get('su') ?? 3)} giu={Number(rotta.q.get('giu') ?? 2)} />;
  else if (p0 === 'ventaglio' && p1) vista = <Ventaglio id={p1} gen={Number(rotta.q.get('gen') || 5)} />;
  else if (p0 === 'famiglie') vista = <Famiglie />;
  else if (p0 === 'famiglia' && p1) vista = <Famiglia chiave={p1} />;
  else if (p0 === 'tempo' && p1 === 'f' && p2) vista = <Tempo famiglia={p2} />;
  else if (p0 === 'tempo' && p1) vista = <Tempo id={p1} modo={(rotta.q.get('modo') as any) || 'famiglia'} />;
  else if (p0 === 'parentela') vista = <Parentela a={p1} b={p2} />;
  else if (p0 === 'doppioni') vista = <Doppioni />;
  else if (p0 === 'unisci' && p1 && p2) vista = <Unisci a={p1} b={p2} />;
  else if (p0 === 'stampa' && p1) vista = <Stampa id={p1} tipo={(rotta.q.get('tipo') as any) || 'discendenti'} gen={Number(rotta.q.get('gen') || 4)} />;
  else vista = <Home />;

  return (
    <div className="alb" ref={radice}>
      {g && vista.type !== Home && (() => { const [h, t] = livelloSopra(g, rotta.parti, rotta.q); return <a className="ab-torna" href={link(h)}>← {t}</a>; })()}
      <div className="ab-corpo">{vista}</div>
      <Avvisi />
      {chiediNome && <ChiediNome onFine={(n) => { chiediNome.risolvi(n); setChiediNome(null); }} />}
    </div>
  );
}

function ChiediNome({ onFine }: { onFine: (n: string | null) => void }) {
  const [n, setN] = useState(autore());
  const ok = n.trim().length >= 2;
  return (
    <Modale titolo="Come ti chiami?" onChiudi={() => onFine(null)}>
      <p>Prima di salvare, scrivi il tuo nome. Resta registrato insieme alla modifica, così si sa chi ha aggiunto o corretto cosa e, se serve, si può sempre tornare indietro.</p>
      <form onSubmit={(e) => { e.preventDefault(); if (ok) { impostaAutore(n); onFine(n.trim()); } }}>
        <input className="ab-input grande" value={n} onChange={(e) => setN(e.target.value)} placeholder="Nome e cognome" autoComplete="name" />
        <div className="ab-azioni">
          <button className="ab-btn pieno" disabled={!ok}>Continua</button>
          <button type="button" className="ab-btn" onClick={() => onFine(null)}>Annulla</button>
        </div>
      </form>
    </Modale>
  );
}

function Avvisi() {
  const lista = useAvvisi();
  return (
    <div className="ab-avvisi" aria-live="polite">
      {lista.map((a) => (
        <div key={a.id} className={`ab-avviso${a.errore ? ' errore' : ''}`}>
          <span>{a.errore ? '⚠ ' : '✓ '}{a.testo}</span>
          {a.annulla && (
            <button type="button" className="ab-btn piccolo" onClick={async () => {
              togliAvviso(a.id);
              try {
                const r = await annulla(a.annulla!);
                avvisa({ testo: 'Annullato: tutto come prima.', annulla: r.uid || undefined });
              } catch (e) { erroreAvviso(e); }
            }}>Annulla</button>
          )}
          <button type="button" className="ab-x" onClick={() => togliAvviso(a.id)} aria-label="Chiudi avviso">✕</button>
        </div>
      ))}
    </div>
  );
}
