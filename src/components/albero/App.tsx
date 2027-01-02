// L'albero genealogico di Piedelpoggio: app dentro la pagina /info/albero.
// Indirizzi con il cancelletto (#/p/ID, #/albero/ID, ...) così ogni scheda si può mandare su WhatsApp.

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useAlbero, useAggiornamentoPeriodico, useRotta, useAvvisi, togliAvviso, registraRichiestaNome, registraConfermaDate, autore, impostaAutore, contatto, impostaContatto, annulla, avvisa, erroreAvviso, link, vai, indietro, leggiPercorso, haFinitoDiTornare } from './negozio';
import { Modale } from './ui';
import Home from './Home';
import Scheda from './Scheda';
import Modulo from './Modulo';
import { Famiglie, Famiglia } from './Famiglie';
import Parentela from './Parentela';
import { Doppioni, Unisci } from './Doppioni';
import Albero from './Albero';
import { preparaInSottofondo } from './paese';
import Mappa from './Mappa';
import { nomeCompleto, type Grafo } from '../../lib/albero/grafo';
import { chiaveCognome } from '../../lib/albero/nomi';

/** Come si chiama una pagina già vista, per l'unico link «←», che riporta sempre a quella da cui si è arrivati. */
function nomePagina(g: Grafo, percorso: string): string {
  const { parti: [p0, p1, p2], q } = leggiPercorso(percorso);
  const nome = (id?: string | null) => { const p = id ? g.get(id) : undefined; return p ? nomeCompleto(p) : ''; };
  const con = (prima: string, id?: string | null, senza = 'Indietro') => (nome(id) ? prima + nome(id) : senza);
  if (!p0) return "Inizio dell'albero";
  if (p0 === 'p') return con('', p1);
  if (p0 === 'intero' || p0 === 'albero' || p0 === 'stampa') return !p1 ? 'Tutto il paese' : q.get('completo') === '1' && nome(p1) ? `${nome(p1)} nell'albero completo` : con(q.get('tutto') === '1' ? "Tutto l'albero di " : "L'albero di ", p1);
  if (p0 === 'ventaglio') return con('Antenati di ', p1);
  if (p0 === 'famiglie') return 'Le famiglie';
  if (p0 === 'famiglia') { const p = [...g.persone.values()].find((x) => chiaveCognome(x.cognome) === p1); return p ? `Famiglia ${p.cognome}` : 'La famiglia'; }
  if (p0 === 'mappa') return 'Come si sono unite le famiglie';
  if (p0 === 'parentela') return nome(p1) && nome(p2) ? `${nome(p1)} e ${nome(p2)}` : 'Come siamo parenti?';
  if (p0 === 'doppioni') return 'I doppioni';
  if (p0 === 'unisci') return 'Il confronto';
  if (p0 === 'nuova') return 'Aggiungi una persona';
  if (p0 === 'modifica') return con('Correggi ', p1);
  return 'Indietro';
}

/** Il livello sopra la pagina in cui si è: serve a «←» quando si è entrati da fuori (un link mandato a qualcuno) e una pagina prima non c'è. */
function livelloSopra(g: Grafo, parti: string[], q: URLSearchParams): [string, string] {
  const [p0, p1, p2] = parti;
  const inizio: [string, string] = ['', "Inizio dell'albero"];
  const scheda = (id?: string | null): [string, string] => { const p = id ? g.get(id) : undefined; return p ? [`p/${p.id}`, nomeCompleto(p)] : inizio; };
  if (p0 === 'famiglia') return ['famiglie', 'Le famiglie'];
  if (p0 === 'unisci') return scheda(p1);
  if (p0 === 'nuova') return scheda(q.get('di'));
  if (['modifica', 'albero', 'ventaglio', 'stampa', 'intero'].includes(p0 || '') && p1) return scheda(p1);
  // tutto il paese aperto su una persona: si torna al suo albero
  const vedi = p0 === 'intero' ? g.get(q.get('vedi') || '') : undefined;
  if (vedi) return [`intero/${vedi.id}`, `L'albero di ${nomeCompleto(vedi)}`];
  return inizio;
}

/** Il link si sta aprendo in un'altra scheda del browser. */
const altraScheda = (e: React.MouseEvent) => e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0;
/** Un link alla pagina in cui si è già non fa niente (il browser cancellerebbe da dove si è arrivati). */
function fermaSeGiaQui(e: React.MouseEvent) {
  const a = (e.target as Element).closest('a');
  if (a && !altraScheda(e) && !a.classList.contains('ab-torna') && a.getAttribute('href')?.startsWith('#') && a.hash === location.hash) e.preventDefault();
}

export default function App() {
  useAggiornamentoPeriodico();
  const { grafo: g, errore, caricando } = useAlbero();
  const rotta = useRotta();
  const [dateStrane, setDateStrane] = useState<{ cosa: string[]; risolvi: (salva: boolean) => void } | null>(null);
  const [chiediNome, setChiediNome] = useState<{ risolvi: (n: string | null) => void } | null>(null);
  const radice = useRef<HTMLDivElement>(null);
  const primo = useRef(true);

  // l'albero di tutto il paese si prepara subito in sottofondo: quando lo si apre è già pronto
  useEffect(() => { if (g) preparaInSottofondo(g); }, [g]);

  useEffect(() => {
    registraRichiestaNome(() => new Promise((risolvi) => setChiediNome({ risolvi })));
    registraConfermaDate((cosa) => new Promise((risolvi) => setDateStrane({ cosa, risolvi })));
  }, []);

  // vecchi indirizzi della linea del tempo (tolta): si passa all'indirizzo della famiglia o della scheda
  useEffect(() => {
    const [a, b, c] = rotta.parti;
    if (a === 'tempo' && b) vai(b === 'f' && c ? `famiglia/${c}` : `p/${b}`, true);
  }, [rotta.parti.join('/')]);

  // cambiando pagina si parte dall'inizio dell'app (non della pagina, che ha la testata grande); tornando a una già vista,
  // da dove la si era lasciata: si riprova finché la pagina non è di nuovo alta com'era, o finché non la si muove
  // (il ventaglio è un'altra forma dello stesso albero: passandoci non ci si sposta)
  const chiave = rotta.parti.join('/').replace(/^ventaglio\//, 'intero/');
  const chiavePrima = useRef(chiave);
  useLayoutEffect(() => {
    const el = radice.current;
    if (!el) return;
    const iniziale = primo.current, stessa = chiavePrima.current === chiave;
    primo.current = false;
    chiavePrima.current = chiave;
    const y = rotta.y;
    if (y != null) {
      const inizio = performance.now(), gesti = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
      let giro = 0, giusta = 0;
      const ferma = () => { cancelAnimationFrame(giro); gesti.forEach((e) => window.removeEventListener(e, basta, true)); };
      const basta = () => { ferma(); haFinitoDiTornare(); };
      const prova = () => {
        const ora = performance.now();
        if (Math.abs(window.scrollY - y) > 1) { giusta = 0; window.scrollTo({ top: y, behavior: 'instant' as ScrollBehavior }); } else giusta ||= ora;
        if ((giusta && ora - giusta > 500) || ora - inizio > 5000) basta(); else giro = requestAnimationFrame(prova);
      };
      gesti.forEach((e) => window.addEventListener(e, basta, true));
      prova();
      return ferma;
    }
    if ((iniziale && !rotta.parti.length) || (!iniziale && stessa)) return;
    const top = el.getBoundingClientRect().top + window.scrollY - 70;
    window.scrollTo({ top, behavior: 'instant' as ScrollBehavior });
  }, [rotta.n, chiave]);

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
  // un solo albero per tutto, a rami, a cerchio o a ventaglio: i vecchi indirizzi (#/albero/…, #/stampa/…, #/ventaglio/…?gen=) portano qui
  else if (p0 === 'intero' || ((p0 === 'albero' || p0 === 'stampa' || p0 === 'ventaglio') && p1)) vista = <Albero ventaglio={p0 === 'ventaglio'} id={p1 || null} su={numero(rotta.q.get('su') ?? rotta.q.get('gen'))} giu={numero(rotta.q.get('giu'))} albero={rotta.q.get('albero')} vedi={rotta.q.get('vedi')} tutto={rotta.q.get('tutto') === '1'} completo={rotta.q.get('completo') === '1'} />;
  else if (p0 === 'famiglie') vista = <Famiglie />;
  else if (p0 === 'famiglia' && p1) vista = <Famiglia chiave={p1} />;
  // la linea del tempo non c'è più: i vecchi indirizzi portano alla famiglia o alla scheda
  else if (p0 === 'tempo' && p1 === 'f' && p2) vista = <Famiglia chiave={p2} />;
  else if (p0 === 'tempo' && p1) vista = <Scheda id={p1} />;
  else if (p0 === 'parentela') vista = <Parentela a={p1} b={p2} />;
  else if (p0 === 'doppioni') vista = <Doppioni />;
  else if (p0 === 'unisci' && p1 && p2) vista = <Unisci a={p1} b={p2} />;
  else vista = <Home />;

  // «Come eravamo» (le foto d'epoca sotto l'app) sta solo nella pagina principale dell'albero
  const principale = vista.type === Home || (!g && !rotta.parti.length);
  useEffect(() => {
    const s = document.querySelector<HTMLElement>('.alb-eravamo');
    if (!s || s.hidden === !principale) return;
    s.hidden = !principale;
    (window as unknown as { pdp?: { refresh?: () => void } }).pdp?.refresh?.();
  }, [principale]);

  return (
    <div className="alb" ref={radice} onClickCapture={fermaSeGiaQui}>
      {g && vista.type !== Home && (() => {
        const [sopra, nomeSopra] = livelloSopra(g, rotta.parti, rotta.q);
        return (
          <div className="ab-cima">
            <a className="ab-torna" href={link(rotta.da ?? sopra)} onClick={(e) => { if (altraScheda(e)) return; e.preventDefault(); indietro(sopra); }}>← {rotta.da != null ? nomePagina(g, rotta.da) : nomeSopra}</a>
            {/* se la freccia porta già all'inizio, il pulsante sarebbe un doppione */}
            {(rotta.da ?? sopra) !== '' && (
              <a className="ab-casa" href={link('')} title="Pagina principale dell'albero">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11.5 12 4l9 7.5M5.5 10v10h13V10" /></svg>
                Inizio
              </a>
            )}
          </div>
        );
      })()}
      <div className="ab-corpo">{vista}</div>
      <Avvisi />
      {dateStrane && <DateStrane cosa={dateStrane.cosa} onFine={(salva) => { dateStrane.risolvi(salva); setDateStrane(null); }} />}
      {chiediNome && <ChiediNome onFine={(n) => { chiediNome.risolvi(n); setChiediNome(null); }} />}
    </div>
  );
}

function numero(s: string | null): number | null {
  return s != null && s !== '' && Number.isFinite(Number(s)) ? Number(s) : null;
}

function ChiediNome({ onFine }: { onFine: (n: string | null) => void }) {
  const [n, setN] = useState(autore());
  const [c, setC] = useState(contatto() || '');
  const ok = n.trim().length >= 2;
  return (
    <Modale titolo="Come ti chiami?" onChiudi={() => onFine(null)}>
      <p>Prima di salvare, scrivi il tuo nome. Resta registrato insieme alla modifica, così si sa chi ha aggiunto o corretto cosa e, se serve, si può sempre tornare indietro.</p>
      <form onSubmit={(e) => { e.preventDefault(); if (ok) { impostaAutore(n); impostaContatto(c); onFine(n.trim()); } }}>
        <input className="ab-input grande" value={n} onChange={(e) => setN(e.target.value)} placeholder="Nome e cognome" autoComplete="name" />
        <p><b>Telefono o e-mail</b> (facoltativo, ma consigliato): serve solo per chiederti chiarimenti se c'è un dubbio. Non compare sul sito.</p>
        <input className="ab-input grande" value={c} onChange={(e) => setC(e.target.value)} placeholder="Telefono o e-mail" maxLength={120} />
        <div className="ab-azioni">
          <button className="ab-btn pieno" disabled={!ok}>Continua</button>
          <button type="button" className="ab-btn" onClick={() => onFine(null)}>Annulla</button>
        </div>
      </form>
    </Modale>
  );
}

/** Prima di salvare qualcosa di impossibile (un padre morto prima del figlio…): si può correggere o salvare lo stesso. */
function DateStrane({ cosa, onFine }: { cosa: string[]; onFine: (salva: boolean) => void }) {
  return (
    <Modale titolo="Le date non tornano" onChiudi={() => onFine(false)}>
      <ul className="ab-strane">{cosa.slice(0, 4).map((x) => <li key={x}>{x}</li>)}{cosa.length > 4 && <li>…e altre {cosa.length - 4} cose che non tornano.</li>}</ul>
      <p>Se è sbagliata una data già nell'albero, salva lo stesso e poi correggi quella.</p>
      <div className="ab-azioni">
        <button type="button" className="ab-btn pieno" onClick={() => onFine(false)}>Torno a correggere</button>
        <button type="button" className="ab-btn" onClick={() => onFine(true)}>Salva lo stesso</button>
      </div>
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
