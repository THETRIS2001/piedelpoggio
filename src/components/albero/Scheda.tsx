// La scheda di una persona: la vista più semplice e chiara dell'albero.
// Al centro la persona, intorno i genitori, i matrimoni con i figli, i fratelli e i nonni: tutto toccabile.

import { useMemo, useState } from 'react';
import type { Persona, Unione } from '../../lib/albero/tipi';
import { nomeCompleto, figlioDi, type Grafo } from '../../lib/albero/grafo';
import { scriviData, leggiData, MESI } from '../../lib/albero/date';
import { candidati, ipotesiDa } from '../../lib/albero/riconosci';
import { limitiAnni, annoProbabile, mortoPrima, vivoNoto } from '../../lib/albero/diverse';
import { useAlbero, link, vai, chiudi, azione, erroreAvviso } from './negozio';
import { ScegliPersonaAvanzata } from './filtri';
import { CartaPersona, CartaAggiungi, Ritratto, Modale, ScegliPersona, CampoData, Barra, Indice, TestoConLink } from './ui';
import { FotoPersona } from './Foto';

export default function Scheda({ id }: { id: string }) {
  const { grafo: g } = useAlbero();
  const [menu, setMenu] = useState<'' | 'elimina' | 'unisci' | 'parentela'>('');
  const [matrimonio, setMatrimonio] = useState<Unione | null>(null);
  const [togli, setTogli] = useState<'' | 'padre' | 'madre'>('');
  const p = g?.get(id);
  const doppi = useMemo(() => (g && p ? candidati(g, ipotesiDa(p), null, 3).filter((c) => c.esito.punteggio >= 60) : []), [g, p]);
  if (!g) return null;
  if (!p) {
    const nuovo = g.unite[id];
    if (nuovo && g.get(nuovo)) { vai(`p/${nuovo}`, true); return null; }
    return (
      <div className="ab-vuoto">
        <p>Questa scheda non c'è più: forse è stata eliminata o unita a un'altra.</p>
        <a className="ab-btn" href={link('')}>Torna alla ricerca</a>
      </div>
    );
  }
  const padre = g.padre(p), madre = g.madre(p);
  const famiglie = g.famiglie(p);
  const fr = g.fratelli(p);
  const nonni = [padre && g.padre(padre), padre && g.madre(padre), madre && g.padre(madre), madre && g.madre(madre)];
  const F = p.sesso === 'F';
  const vivo = g.vivo(p);
  const limiti = limitiAnni(g, p);
  // senza data di nascita si scrive il limite certo che danno i parenti
  const { natoDopo, natoPrima } = limiti;
  const dedotta = natoDopo != null && natoPrima != null ? (natoPrima - natoDopo === 2 ? `nel ${natoDopo + 1}` : `tra il ${natoDopo + 1} e il ${natoPrima - 1}`)
    : natoDopo != null ? `dopo il ${natoDopo}` : natoPrima != null ? `prima del ${natoPrima}` : '';
  const probabile = annoProbabile(g, p);
  const nasc = quando(p.nascita, p.nascita_q) || (dedotta && `${dedotta}${probabile ? `, probabilmente intorno al ${probabile}` : ''} (si ricava dai parenti)`);
  const mort = quando(p.morte, p.morte_q);
  const frasi: string[] = [];
  if (nasc || p.nascita_luogo) frasi.push(`${F ? 'Nata' : 'Nato'}${p.nascita_luogo ? ` a ${p.nascita_luogo}` : ''}${nasc ? ' ' + nasc : ''}.`);
  // il primo anno in cui può essere morto: le ultime nozze o l'ultimo figlio (per chi è morto, e non si sa bene quando)
  const da = vivo === false ? vivoNoto(g, p) : null;
  // senza data di morte, o con un «prima del» più largo: oltre i 110 anni non si arriva
  const entro = mortoPrima(g, p);
  // «ancora in vita» solo se quell'anno era nato di sicuro; se no è soltanto il primo anno possibile della morte
  const eraNato = !!p.nascita || (natoPrima != null && da != null && natoPrima - 1 <= da);
  if (da != null && entro == null && eraNato) frasi.push(`Ancora in vita nel ${da}.`);
  const morto = entro != null ? (da != null && da < entro - 1 ? `tra il ${da} e il ${entro - 1} (si ricava dai parenti e dal limite dei 110 anni)` : `prima del ${entro} (calcolato: oltre i 110 anni non si arriva)`)
    : da != null && !eraNato ? (mort ? `${mort}, ma non prima del ${da}` : `dopo il ${da}`) : mort;
  if (morto || p.morte_luogo) frasi.push(`${F ? 'Morta' : 'Morto'}${p.morte_luogo ? ` a ${p.morte_luogo}` : ''}${morto ? ' ' + morto : ''}.`);
  else if (vivo === true) frasi.push('Vivente.');
  else if (p.vivo === 'no') frasi.push(`${F ? 'Deceduta' : 'Deceduto'}, non si sa quando.`);
  if (p.mestiere) frasi.push(p.mestiere.charAt(0).toUpperCase() + p.mestiere.slice(1) + '.');

  return (
    <article className="ab-scheda">
      <header className="ab-testa">
        <Ritratto p={p} g={g} grande />
        <div>
          <h2 className="ab-nome">{nomeCompleto(p)}</h2>
          {figlioDi(g, p) && <p className="ab-figliodi">{figlioDi(g, p)}</p>}
          {frasi.length > 0 && <p className="ab-fatti">{frasi.join(' ')}</p>}
          {p.note && <p className="ab-note"><TestoConLink testo={p.note} /></p>}
          {p.fonti && (
            <div className="ab-fonti">
              <b>Fonti</b>
              <ul>{p.fonti.split(/\r?\n/).map((r) => r.trim()).filter(Boolean).map((r, i) => <li key={i}><TestoConLink testo={r} /></li>)}</ul>
            </div>
          )}
        </div>
      </header>

      <div className="ab-comandi">
        <div className="ab-comandi-sx">
          <a className="ab-btn pieno grande" href={link(`modifica/${p.id}`)}>Correggi o completa la scheda</a>
          {/* sempre visibili, subito sotto «Correggi» */}
          <div className="ab-bottoni">
            <button className="ab-btn" onClick={() => setMenu('unisci')}>È un doppione di…</button>
            <button className="ab-btn rosso" onClick={() => setMenu('elimina')}>Elimina scheda</button>
          </div>
        </div>
        <Indice etichetta="Altri modi di vedere" voci={[
          { testo: `Albero di ${nomeCompleto(p)}`, icona: 'albero', href: link(`intero/${p.id}`), evidente: true },
          { testo: 'Come siamo parenti?', icona: 'parenti', onClick: () => setMenu('parentela') },
        ]} />
      </div>

      {doppi.length > 0 && (
        <div className="ab-allarme">
          <b>Attenzione: forse questa persona è stata inserita anche un'altra volta.</b>
          {doppi.map(({ persona: d, esito }) => (
            <div key={d.id} className="ab-allarme-r">
              <CartaPersona p={d} g={g} piccola sotto={figlioDi(g, d)} />
              <Barra punteggio={esito.punteggio} />
              <a className="ab-btn" href={link(`unisci/${p.id}/${d.id}`)}>Confronta</a>
            </div>
          ))}
        </div>
      )}

      <section className="ab-sez">
        <h3 className="ab-h3">Genitori</h3>
        <div className="ab-griglia due">
          {padre ? (
            <div className="ab-cella con-mini"><CartaPersona p={padre} g={g} etichetta="il padre" /><button className="ab-mini no-min-h" onClick={() => setTogli('padre')}>non è il padre? toglilo</button></div>
          ) : <CartaAggiungi testo="Aggiungi il padre" href={link(`nuova?come=padre&di=${p.id}`)} />}
          {madre ? (
            <div className="ab-cella con-mini"><CartaPersona p={madre} g={g} etichetta="la madre" /><button className="ab-mini no-min-h" onClick={() => setTogli('madre')}>non è la madre? toglila</button></div>
          ) : <CartaAggiungi testo="Aggiungi la madre" href={link(`nuova?come=madre&di=${p.id}`)} />}
        </div>
      </section>

      <section className="ab-sez">
        <h3 className="ab-h3">Matrimoni e figli</h3>
        {famiglie.map((f, i) => (
          <div className="ab-famiglia" key={f.altro?.id || 'ignoto' + i}>
            <div className="ab-famiglia-t">
              {f.altro ? (
                <div className="ab-cella con-mini">
                  <CartaPersona p={f.altro} g={g} etichetta={f.unione ? (f.altro.sesso === 'F' ? 'la moglie' : 'il marito') : 'l\'altro genitore'} sotto={f.unione && (f.unione.data || f.unione.luogo) ? `Sposati ${scriviData(f.unione.data, f.unione.data_q)}${f.unione.luogo ? ' a ' + f.unione.luogo : ''}` : undefined} />
                  {f.unione ? <button className="ab-mini no-min-h" onClick={() => setMatrimonio(f.unione)}>Data del matrimonio</button>
                    : <button className="ab-mini no-min-h" onClick={() => azione({ tipo: 'unione.nuova', a: p.id, b: f.altro!.id, dati: {} }).catch(erroreAvviso)}>Erano sposati</button>}
                </div>
              ) : <p className="ab-nota">Figli con {F ? 'padre' : 'madre'} non indicato:</p>}
            </div>
            <div className="ab-griglia">
              {f.figli.map((c) => <CartaPersona key={c.id} p={c} g={g} etichetta={c.sesso === 'F' ? 'la figlia' : c.sesso === 'M' ? 'il figlio' : 'figlio/a'} />)}
              <CartaAggiungi testo={f.altro ? `Aggiungi un figlio o una figlia con ${f.altro.nome}` : 'Aggiungi un figlio o una figlia'} href={link(`nuova?come=figlio&di=${p.id}${f.altro ? `&altro=${f.altro.id}` : ''}`)} />
            </div>
          </div>
        ))}
        <div className="ab-griglia">
          <CartaAggiungi testo={p.sesso === 'F' ? 'Aggiungi il marito' : p.sesso === 'M' ? 'Aggiungi la moglie' : 'Aggiungi marito o moglie'} href={link(`nuova?come=coniuge&di=${p.id}`)} />
          {!famiglie.length && <CartaAggiungi testo="Aggiungi un figlio o una figlia" href={link(`nuova?come=figlio&di=${p.id}`)} />}
        </div>
      </section>

      <section className="ab-sez">
        <h3 className="ab-h3">Fratelli e sorelle</h3>
        <div className="ab-griglia">
          {fr.pieni.map((c) => <CartaPersona key={c.id} p={c} g={g} etichetta={c.sesso === 'F' ? 'la sorella' : 'il fratello'} />)}
          {fr.mezzi.map((c) => <CartaPersona key={c.id} p={c} g={g} etichetta={`${c.sesso === 'F' ? 'la sorella' : 'il fratello'} per parte di ${c.padre_id && c.padre_id === p.padre_id ? 'padre' : 'madre'}`} />)}
          {(padre || madre) ? <CartaAggiungi testo="Aggiungi un fratello o una sorella" href={link(`nuova?come=fratello&di=${p.id}`)} />
            : <p className="ab-nota">Per aggiungere fratelli e sorelle, prima aggiungi almeno uno dei genitori (basta il nome).</p>}
        </div>
      </section>

      {nonni.some(Boolean) && (
        <section className="ab-sez">
          <h3 className="ab-h3">Nonni</h3>
          <div className="ab-griglia quattro">
            {nonni.map((n, i) => n ? <CartaPersona key={n.id} p={n} g={g} piccola etichetta={i < 2 ? (n.sesso === 'F' ? 'la nonna paterna' : 'il nonno paterno') : (n.sesso === 'F' ? 'la nonna materna' : 'il nonno materno')} /> : null)}
          </div>
        </section>
      )}

      <FotoPersona p={p} g={g} />

      {menu === 'elimina' && (
        <Modale titolo="Eliminare questa scheda?" onChiudi={() => setMenu('')}>
          <p>La scheda di <b>{nomeCompleto(p)}</b> sparirà dall'albero. Se è un doppione, è meglio <b>unirla</b> all'altra (così figli e foto non si perdono).</p>
          <p className="ab-nota">Subito dopo compare «Annulla»; e l'amministratore può sempre rimetterla.</p>
          <div className="ab-azioni">
            <button className="ab-btn rosso pieno" onClick={async () => { try { await azione({ tipo: 'persona.elimina', id: p.id }); setMenu(''); chiudi(''); } catch (e) { erroreAvviso(e); } }}>Sì, elimina</button>
            <button className="ab-btn" onClick={() => setMenu('unisci')}>È un doppione: uniscila</button>
            <button className="ab-btn" onClick={() => setMenu('')}>No</button>
          </div>
        </Modale>
      )}
      {menu === 'unisci' && (
        <Modale titolo="Di chi è un doppione?" onChiudi={() => setMenu('')}>
          <p>Cerca l'altra scheda della stessa persona: le confronterai una accanto all'altra prima di unirle.</p>
          <ScegliPersona autofocus escludi={[p.id]} onScegli={(x) => { setMenu(''); vai(`unisci/${p.id}/${x.id}`); }} />
        </Modale>
      )}
      {menu === 'parentela' && (
        <Modale titolo={`Come è parente ${nomeCompleto(p)} con…`} onChiudi={() => setMenu('')}>
          <ScegliPersonaAvanzata autofocus escludi={[p.id]} onScegli={(x) => { setMenu(''); vai(`parentela/${p.id}/${x.id}`); }} />
        </Modale>
      )}
      {togli && (
        <Modale titolo={`Togliere ${togli === 'padre' ? 'il padre' : 'la madre'}?`} onChiudi={() => setTogli('')}>
          <p>{nomeCompleto(togli === 'padre' ? padre : madre)} non risulterà più {togli === 'padre' ? 'padre' : 'madre'} di {nomeCompleto(p)}. Le due schede restano.</p>
          <div className="ab-azioni">
            <button className="ab-btn rosso pieno" onClick={async () => { try { await azione({ tipo: 'genitore.togli', id: p.id, ruolo: togli }); setTogli(''); } catch (e) { erroreAvviso(e); } }}>Sì, togli</button>
            <button className="ab-btn" onClick={() => setTogli('')}>No</button>
          </div>
        </Modale>
      )}
      {matrimonio && <Matrimonio u={matrimonio} g={g} onChiudi={() => setMatrimonio(null)} />}
    </article>
  );
}

/** "nel 1850", "il 12 aprile 1850", "verso il 1850": la data come la si direbbe a voce. */
function quando(s: string, q: string): string {
  const d = leggiData(s);
  if (d.anno == null) return '';
  if (q === 'circa') return `verso il ${d.anno}`;
  if (q === 'prima' || q === 'dopo') return scriviData(s, q);
  if (d.giorno && d.mese) return `${d.giorno === 8 || d.giorno === 11 ? "l'" : 'il '}${d.giorno} ${MESI[d.mese - 1]} ${d.anno}`;
  if (d.mese) return `nel ${MESI[d.mese - 1]} ${d.anno}`;
  return `nel ${d.anno}`;
}

function Matrimonio({ u, g, onChiudi }: { u: Unione; g: Grafo; onChiudi: () => void }) {
  const [data, setData] = useState({ v: u.data, q: u.data_q, ok: true });
  const [luogo, setLuogo] = useState(u.luogo);
  const a = g.get(u.a_id) as Persona, b = g.get(u.b_id) as Persona;
  return (
    <Modale titolo={`Matrimonio di ${a?.nome} e ${b?.nome}`} onChiudi={onChiudi}>
      <CampoData etichetta="Data del matrimonio" valore={u.data} q={u.data_q} onChange={(v, q, ok) => setData({ v, q, ok })} />
      <label className="ab-campo"><span className="ab-lab">Luogo</span><input className="ab-input" value={luogo} onChange={(e) => setLuogo(e.target.value)} placeholder="es. Piedelpoggio" /></label>
      <div className="ab-azioni">
        <button className="ab-btn pieno" disabled={!data.ok} onClick={async () => { try { await azione({ tipo: 'unione.modifica', id: u.id, dati: { data: data.v, data_q: data.q, luogo } }); onChiudi(); } catch (e) { erroreAvviso(e); } }}>Salva</button>
        <button className="ab-btn rosso" onClick={async () => { if (!confirm('Togliere questo matrimonio? (si può annullare)')) return; try { await azione({ tipo: 'unione.elimina', id: u.id }); onChiudi(); } catch (e) { erroreAvviso(e); } }}>Non erano sposati</button>
      </div>
    </Modale>
  );
}
