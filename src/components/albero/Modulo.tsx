// Aggiungere o correggere una persona. Mentre si scrive, il sito cerca se è già nell'albero
// (anche inserita da altri, con un altro ramo) e lo propone con le ragioni: è il punto in cui i rami si incontrano.

import { useEffect, useMemo, useState } from 'react';
import type { Come, Persona } from '../../lib/albero/tipi';
import { nomeCompleto, figlioDi, anni } from '../../lib/albero/grafo';
import { candidati, DUBBIO_A, type Ipotesi } from '../../lib/albero/riconosci';
import { useAlbero, azione, vai, link, erroreAvviso, chiediIA } from './negozio';
import { CartaPersona, CampoData, Scelte, Barra, Modale, ScegliPersona } from './ui';

const RUOLI: Record<Come, string> = { padre: 'il padre', madre: 'la madre', figlio: 'un figlio o una figlia', coniuge: 'il marito o la moglie', fratello: 'un fratello o una sorella' };

type Dati = {
  nome: string; cognome: string; sesso: '' | 'M' | 'F';
  nascita: string; nascita_q: string; nascita_luogo: string;
  vivo: '' | 'si' | 'no'; morte: string; morte_q: string; morte_luogo: string;
  mestiere: string; note: string; fonti: string;
};
const VUOTO: Dati = { nome: '', cognome: '', sesso: '', nascita: '', nascita_q: '', nascita_luogo: '', vivo: '', morte: '', morte_q: '', morte_luogo: '', mestiere: '', note: '', fonti: '' };

export default function Modulo({ id, come, di, altro }: { id?: string; come?: Come | null; di?: string | null; altro?: string | null }) {
  const { grafo: g } = useAlbero();
  const esistente = id ? g?.get(id) : undefined;
  const rif = di ? g?.get(di) : undefined;
  const posto = come && rif ? { come, di: rif.id } : null;

  const iniziali = useMemo<Dati>(() => {
    if (esistente) {
      const d: any = { ...VUOTO };
      for (const k of Object.keys(VUOTO)) d[k] = (esistente as any)[k] ?? '';
      if (esistente.morte) d.vivo = 'no';
      return d;
    }
    const d = { ...VUOTO };
    if (rif && come) {
      const altroG = altro ? g?.get(altro) : undefined;
      if (come === 'padre') { d.sesso = 'M'; d.cognome = rif.cognome; }
      if (come === 'madre') d.sesso = 'F';
      if (come === 'fratello') d.cognome = rif.cognome;
      if (come === 'figlio') d.cognome = rif.sesso === 'M' ? rif.cognome : altroG?.sesso === 'M' ? altroG.cognome : '';
      if (come === 'coniuge') d.sesso = rif.sesso === 'M' ? 'F' : rif.sesso === 'F' ? 'M' : '';
    }
    return d;
  }, [esistente?.id, rif?.id, come]);

  const [d, setD] = useState<Dati>(iniziali);
  const [okNasc, setOkNasc] = useState(true);
  const [okMorte, setOkMorte] = useState(true);
  const [altroGen, setAltroGen] = useState<string>(altro || '');
  const [salvando, setSalvando] = useState(false);
  const [conferma, setConferma] = useState(false);
  const [ignorati, setIgnorati] = useState<string[]>([]);
  const [modo, setModo] = useState<'nuova' | 'esistente'>('nuova');
  useEffect(() => setD(iniziali), [iniziali]);

  const set = <K extends keyof Dati>(k: K, v: Dati[K]) => setD((o) => ({ ...o, [k]: v }));

  // suggerimenti, ricalcolati poco dopo che si smette di scrivere
  const [ipotesi, setIpotesi] = useState<Ipotesi | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setIpotesi({ id: esistente?.id, ...d, padre_id: esistente?.padre_id, madre_id: esistente?.madre_id }), 350);
    return () => clearTimeout(t);
  }, [d]);
  const sugg = useMemo(() => (g && ipotesi ? candidati(g, ipotesi, posto, 5).filter((c) => !ignorati.includes(c.persona.id)) : []), [g, ipotesi, ignorati.join(',')]);

  if (!g) return null;
  if (id && !esistente) return <p className="ab-vuoto">Scheda non trovata.</p>;
  if (di && !rif) return <p className="ab-vuoto">La persona di partenza non esiste più.</p>;
  const coniugiRif = rif && come === 'figlio' ? g.coniugi(rif).map((c) => c.coniuge) : [];

  const salva = async (forza = false) => {
    if (!d.nome.trim() && !d.cognome.trim()) { erroreAvviso(new Error('Scrivi almeno il nome.')); return; }
    if (!okNasc || !okMorte) { erroreAvviso(new Error('Controlla le date.')); return; }
    if (!forza && !esistente && sugg.some((s) => s.esito.punteggio >= 75)) { setConferma(true); return; }
    setSalvando(true);
    try {
      const dati: any = { ...d };
      if (dati.vivo !== 'no') { dati.morte = ''; dati.morte_q = ''; dati.morte_luogo = ''; }
      if (esistente) {
        await azione({ tipo: 'persona.modifica', id: esistente.id, dati });
        vai(`p/${esistente.id}`);
      } else {
        const r = await azione({ tipo: 'persona.nuova', dati, collega: posto ? { come: posto.come, di: posto.di, altro: altroGen || null } : undefined });
        vai(`p/${posto ? posto.di : r.id}`);
      }
    } catch (e) {
      erroreAvviso(e);
    } finally {
      setSalvando(false);
    }
  };

  const collegaEsistente = async (x: Persona) => {
    if (!posto) return;
    try {
      await azione({ tipo: 'persona.collega', id: x.id, come: posto.come, di: posto.di, altro: altroGen || null });
      vai(`p/${posto.di}`);
    } catch (e) { erroreAvviso(e); }
  };

  const titolo = esistente ? `Correggi la scheda di ${nomeCompleto(esistente)}` : rif && come ? `Aggiungi ${RUOLI[come]} di ${nomeCompleto(rif)}` : 'Aggiungi una persona';
  return (
    <div className="ab-modulo">
      <h2 className="ab-h2">{titolo}</h2>
      {!esistente && !posto && <p className="ab-nota">Consiglio: se è parente di qualcuno già presente, apri la scheda di quella persona e usa «Aggiungi padre», «Aggiungi figlio»… così resta collegata.</p>}
      {posto && rif && (
        <div className="ab-modo">
          <Scelte etichetta="Chi vuoi aggiungere?" valore={modo} onChange={setModo}
            opzioni={[['nuova', 'Persona nuova'], ['esistente', 'Già nell\'albero']]} />
        </div>
      )}
      {posto && rif && modo === 'esistente' ? (
        <SceltaEsistente rif={rif} come={posto.come} coniugiRif={coniugiRif} altroGen={altroGen} setAltroGen={setAltroGen} onCollega={collegaEsistente} />
      ) : (
      <div className="ab-modulo-g">
        <form onSubmit={(e) => { e.preventDefault(); salva(); }}>
          <div className="ab-due">
            <label className="ab-campo"><span className="ab-lab">Nome</span><input className="ab-input grande" value={d.nome} onChange={(e) => set('nome', e.target.value)} placeholder="es. Giovanni" autoComplete="off" /></label>
            <label className="ab-campo"><span className="ab-lab">Cognome {d.sesso === 'F' && <small>(da nubile)</small>}</span><input className="ab-input grande" value={d.cognome} onChange={(e) => set('cognome', e.target.value)} placeholder="es. Rossi" autoComplete="off" /></label>
          </div>
          <Scelte etichetta="È un uomo o una donna?" valore={d.sesso} onChange={(v) => set('sesso', d.sesso === v ? '' : v)} opzioni={[['M', 'Uomo'], ['F', 'Donna']]} />

          {come === 'figlio' && coniugiRif.length > 0 && (
            <Scelte etichetta={`Chi è ${rif!.sesso === 'F' ? 'il padre' : 'la madre'}?`} valore={altroGen} onChange={setAltroGen}
              opzioni={[...coniugiRif.map((c) => [c.id, nomeCompleto(c)] as [string, string]), ['', 'Non so / altra persona']]} />
          )}

          <CampoData etichetta="Quando è nato/a" valore={d.nascita} q={d.nascita_q} onChange={(v, q, ok) => { setD((o) => ({ ...o, nascita: v, nascita_q: q })); setOkNasc(ok); }} />
          <label className="ab-campo"><span className="ab-lab">Dove è nato/a</span>
            <input className="ab-input" value={d.nascita_luogo} onChange={(e) => set('nascita_luogo', e.target.value)} placeholder="es. Piedelpoggio" list="ab-luoghi" />
          </label>
          <datalist id="ab-luoghi">
            {['Piedelpoggio', 'Leonessa', 'Rieti', 'Roma', 'Terni', 'Cascia', 'Posta', 'Poggio Bustone', 'Morro Reatino', 'Labro', 'Rivodutri'].map((l) => <option key={l} value={l} />)}
          </datalist>

          <Scelte etichetta="È ancora in vita?" valore={d.vivo} onChange={(v) => set('vivo', v)} opzioni={[['si', 'Sì'], ['no', 'No'], ['', 'Non so']]} />
          {d.vivo === 'no' && (
            <>
              <CampoData etichetta="Quando è morto/a (se si sa)" valore={d.morte} q={d.morte_q} onChange={(v, q, ok) => { setD((o) => ({ ...o, morte: v, morte_q: q })); setOkMorte(ok); }} />
              <label className="ab-campo"><span className="ab-lab">Dove è morto/a</span><input className="ab-input" value={d.morte_luogo} onChange={(e) => set('morte_luogo', e.target.value)} list="ab-luoghi" /></label>
            </>
          )}
          <details className="ab-altro" open={!!(d.mestiere || d.note || d.fonti)}>
            <summary>Altre informazioni (mestiere, ricordi, fonti)</summary>
            <label className="ab-campo"><span className="ab-lab">Mestiere</span><input className="ab-input" value={d.mestiere} onChange={(e) => set('mestiere', e.target.value)} placeholder="es. contadino, pastore, sarta" /></label>
            <label className="ab-campo"><span className="ab-lab">Ricordi e note</span><textarea className="ab-input" rows={4} value={d.note} onChange={(e) => set('note', e.target.value)} placeholder="Soprannomi, dove abitava, emigrato in America, storie di famiglia…" /></label>
            <label className="ab-campo"><span className="ab-lab">Da dove vengono queste informazioni?</span><input className="ab-input" value={d.fonti} onChange={(e) => set('fonti', e.target.value)} placeholder="es. registro dei battesimi 1850, racconto della nonna" /></label>
          </details>

          <div className="ab-azioni">
            <button className="ab-btn pieno grande" disabled={salvando}>{salvando ? 'Salvo…' : 'Salva'}</button>
            <a className="ab-btn grande" href={link(esistente ? `p/${esistente.id}` : rif ? `p/${rif.id}` : '')}>Annulla</a>
          </div>
        </form>

        <aside className={`ab-sugg${sugg.length ? ' pieno' : ''}`} aria-live="polite">
          {sugg.length > 0 ? (
            <>
              <h3 className="ab-h3">{esistente ? 'Forse è un doppione di…' : 'Attenzione: forse è già nell\'albero'}</h3>
              <p className="ab-nota">{posto ? 'Se è una di queste persone, collegala invece di crearne una nuova.' : 'Controlla prima di salvare.'}</p>
              {sugg.map(({ persona: x, esito }) => (
                <Suggerimento key={x.id} x={x} esito={esito} esistenteId={esistente?.id} ipotesi={esistente ? undefined : { ipotesi: d, posto }}
                  onCollega={posto ? () => collegaEsistente(x) : undefined}
                  onNo={() => setIgnorati([...ignorati, x.id])} />
              ))}
            </>
          ) : (
            <p className="ab-nota">Mentre scrivi nome, cognome e anno, qui compaiono le persone già presenti che potrebbero essere la stessa.</p>
          )}
        </aside>
      </div>
      )}

      {conferma && (
        <Modale titolo="Sei sicuro che sia una persona nuova?" onChiudi={() => setConferma(false)}>
          <p>Nell'albero c'è già qualcuno molto simile: <b>{sugg.filter((s) => s.esito.punteggio >= 75).map((s) => `${nomeCompleto(s.persona)} ${anni(s.persona, g)}`).join(', ')}</b>.</p>
          <p>Se è la stessa persona è meglio {posto ? 'collegarla' : 'aprire la sua scheda'}, così non si creano doppioni.</p>
          <div className="ab-azioni">
            <button className="ab-btn" onClick={() => setConferma(false)}>Torno a controllare</button>
            <button className="ab-btn pieno" onClick={() => { setConferma(false); salva(true); }}>È una persona diversa: salva</button>
          </div>
        </Modale>
      )}
    </div>
  );
}

const PAROLA: Record<Come, (F: boolean) => string> = {
  padre: () => 'il padre', madre: () => 'la madre', figlio: (F) => (F ? 'la figlia' : 'il figlio'),
  coniuge: (F) => (F ? 'la moglie' : 'il marito'), fratello: (F) => (F ? 'la sorella' : 'il fratello'),
};

/** Collegare una persona già inserita (anche da altri) invece di crearne una nuova. */
function SceltaEsistente({ rif, come, coniugiRif, altroGen, setAltroGen, onCollega }: {
  rif: Persona; come: Come; coniugiRif: Persona[]; altroGen: string; setAltroGen: (v: string) => void; onCollega: (x: Persona) => Promise<void>;
}) {
  const { grafo: g } = useAlbero();
  const [scelto, setScelto] = useState<Persona | null>(null);
  const [salvo, setSalvo] = useState(false);
  if (!g) return null;
  // chi non può avere quel ruolo non viene nemmeno proposto
  const escludi = [rif.id];
  if (come === 'padre' || come === 'madre') escludi.push(...g.discendenti(rif.id).keys());
  if (come === 'figlio') escludi.push(...g.antenati(rif.id).keys());
  if (come === 'coniuge') escludi.push(...g.coniugi(rif).map((c) => c.coniuge.id));
  const F = scelto?.sesso === 'F';
  return (
    <div className="ab-esistente">
      {!scelto ? (
        <>
          <p className="ab-nota">Cerca tra le persone già inserite (anche da altri) e collegala come {PAROLA[come](false).replace(/^il |^la /, '')}{come === 'figlio' || come === 'fratello' || come === 'coniuge' ? ' o ' + PAROLA[come](true).replace(/^il |^la /, '') : ''} di {nomeCompleto(rif)}.</p>
          <ScegliPersona autofocus escludi={escludi} onScegli={setScelto} segnaposto="Scrivi nome e cognome" />
        </>
      ) : (
        <>
          <span className="ab-lab">Persona scelta</span>
          <CartaPersona p={scelto} g={g} statica sotto={figlioDi(g, scelto)} />
          <button type="button" className="ab-x" onClick={() => setScelto(null)}>Scegli un'altra persona</button>
          {come === 'figlio' && coniugiRif.length > 0 && (
            <div className="ab-sez prima">
              <Scelte etichetta={`Chi è ${rif.sesso === 'F' ? 'il padre' : 'la madre'}?`} valore={altroGen} onChange={setAltroGen}
                opzioni={[...coniugiRif.map((c) => [c.id, nomeCompleto(c)] as [string, string]), ['', 'Non so / altra persona']]} />
            </div>
          )}
          <div className="ab-azioni">
            <button type="button" className="ab-btn pieno grande" disabled={salvo} onClick={async () => { setSalvo(true); try { await onCollega(scelto); } finally { setSalvo(false); } }}>
              {salvo ? 'Collego…' : `Collega come ${PAROLA[come](F)} di ${rif.nome}`}
            </button>
            <a className="ab-btn grande" href={link(`p/${rif.id}`)}>Annulla</a>
          </div>
        </>
      )}
    </div>
  );
}

function Suggerimento({ x, esito, esistenteId, ipotesi, onCollega, onNo }: { x: Persona; esito: { punteggio: number; pro: string[]; contro: string[] }; esistenteId?: string; ipotesi?: { ipotesi: any; posto: any }; onCollega?: () => void; onNo: () => void }) {
  const { grafo: g } = useAlbero();
  const [ia, setIa] = useState<null | 'attesa' | { verdetto: string; probabilita: number; spiegazione: string; da_verificare: string }>(null);
  if (!g) return null;
  const F = x.sesso === 'F';
  return (
    <div className="ab-sugg-c">
      <CartaPersona p={x} g={g} piccola sotto={figlioDi(g, x)} />
      <Barra punteggio={esito.punteggio} />
      <ul className="ab-ragioni">
        {esito.pro.map((r) => <li key={r} className="si">{r}</li>)}
        {esito.contro.map((r) => <li key={r} className="no">{r}</li>)}
      </ul>
      {ia && ia !== 'attesa' && (
        <div className={`ab-ia ${ia.verdetto}`}>
          <b>Parere dell'intelligenza artificiale: {ia.verdetto === 'stessa' ? 'probabilmente la stessa persona' : ia.verdetto === 'diverse' ? 'probabilmente persone diverse' : 'non si può dire'} ({ia.probabilita}%)</b>
          <p>{ia.spiegazione}</p>
          {ia.da_verificare && <p className="ab-nota">Da verificare: {ia.da_verificare}</p>}
        </div>
      )}
      <div className="ab-azioni">
        {onCollega && <button type="button" className="ab-btn pieno" onClick={onCollega}>Sì, è {F ? 'lei' : 'lui'}: collega</button>}
        {!onCollega && esistenteId && <a className="ab-btn pieno" href={link(`unisci/${esistenteId}/${x.id}`)}>Confronta e unisci</a>}
        {!onCollega && !esistenteId && <a className="ab-btn" href={link(`p/${x.id}`)}>Apri la scheda</a>}
        {(esistenteId || ipotesi) && esito.punteggio <= DUBBIO_A && ia === null && (
          <button type="button" className="ab-btn" onClick={async () => { setIa('attesa'); try { setIa(await chiediIA(esistenteId || ipotesi!, x.id)); } catch (e) { setIa(null); erroreAvviso(e); } }}>Chiedi all'IA</button>
        )}
        {ia === 'attesa' && <span className="ab-nota">L'IA sta ragionando…</span>}
        <button type="button" className="ab-btn" onClick={onNo}>No, è un'altra persona</button>
      </div>
    </div>
  );
}
