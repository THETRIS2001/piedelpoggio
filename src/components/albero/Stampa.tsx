// Stampa / PDF: l'albero su un foglio, anche grande (A3, A2… per farne un poster).
// Si usa la stampa del browser: "Salva come PDF" oppure una stampante.

import { useMemo, useRef, useState } from 'react';
import { nomeCompleto, generazioniSopra, generazioniSotto } from '../../lib/albero/grafo';
import { useAlbero, vai, link } from './negozio';
import { disponi, SvgAlbero, useCaratteri } from './disegno';
import { calcolaVentaglio, VentaglioSvg } from './Ventaglio';
import { Contatore, EsportaPdf } from './ui';
import { pdfDaSvg } from './pdf';

type Tipo = 'discendenti' | 'antenati' | 'clessidra' | 'ventaglio';
const FORMATI = ['A4', 'A3', 'A2', 'A1', 'A0'];

export default function Stampa({ id, tipo, gen }: { id: string; tipo: Tipo; gen: number }) {
  const { grafo: g } = useAlbero();
  const [formato, setFormato] = useState('A3');
  const [orient, setOrient] = useState<'landscape' | 'portrait'>('landscape');
  const su = g?.get(id) ? generazioniSopra(g, id) : 0, giu = g?.get(id) ? generazioniSotto(g, id) : 0;
  const maxG = Math.max(1, tipo === 'ventaglio' ? Math.min(9, su) : tipo === 'antenati' ? su : tipo === 'discendenti' ? giu : Math.max(su, giu));
  const G = Math.max(1, Math.min(maxG, gen || 4));
  const caratteri = useCaratteri();
  const foglio = useRef<HTMLDivElement>(null);
  const disegno = useMemo(() => {
    if (!g || !g.get(id) || tipo === 'ventaglio') return null;
    return disponi(g, id, tipo === 'discendenti' ? 0 : G, tipo === 'antenati' ? 0 : G, false);
  }, [g, id, tipo, G, caratteri]);
  const vent = useMemo(() => (g && tipo === 'ventaglio' ? calcolaVentaglio(g, id, G) : null), [g, id, tipo, G]);
  if (!g) return null;
  const p = g.get(id);
  if (!p) return <p className="ab-vuoto">Persona non trovata.</p>;
  const imposta = (t: Tipo, n: number) => vai(`stampa/${id}?tipo=${t}&gen=${n}`, true);
  const vb = disegno
    ? `${disegno.minX} ${disegno.minY} ${disegno.maxX - disegno.minX} ${disegno.maxY - disegno.minY}`
    : vent ? `${-vent.R - 10} ${-vent.R - 10} ${2 * vent.R + 20} ${vent.R + 40}` : '0 0 10 10';
  const titolo = tipo === 'antenati' || tipo === 'ventaglio' ? `Gli antenati di ${nomeCompleto(p)}` : tipo === 'discendenti' ? `I discendenti di ${nomeCompleto(p)}` : `La famiglia di ${nomeCompleto(p)}`;

  return (
    <div className="ab-stampa">
      <style>{`@page { size: ${formato} ${orient}; margin: 8mm; }`}</style>
      <div className="ab-stampa-op">
        <h2 className="ab-h2">Stampa o salva in PDF</h2>
        <div className="ab-scelte">
          {([['discendenti', 'Discendenti'], ['antenati', 'Antenati'], ['clessidra', 'Antenati e discendenti'], ['ventaglio', 'Ventaglio']] as const).map(([t, n]) => (
            <button key={t} className={tipo === t ? 'on' : ''} onClick={() => imposta(t, G)}>{n}</button>
          ))}
        </div>
        <div className="ab-strumenti">
          <Contatore etichetta="Generazioni" valore={G} min={1} max={maxG} onChange={(v) => imposta(tipo, v)} />
          <label className="ab-campo stretto"><span className="ab-lab">Foglio</span>
            <select className="ab-input" value={formato} onChange={(e) => setFormato(e.target.value)}>{FORMATI.map((f) => <option key={f}>{f}</option>)}</select>
          </label>
          <label className="ab-campo stretto"><span className="ab-lab">Verso</span>
            <select className="ab-input" value={orient} onChange={(e) => setOrient(e.target.value as any)}>
              <option value="landscape">Orizzontale</option>
              <option value="portrait">Verticale</option>
            </select>
          </label>
        </div>
        <EsportaPdf scarica={() => pdfDaSvg(foglio.current!.querySelector('svg')!, titolo)} />
        <div className="ab-azioni">
          <button className="ab-btn grande" onClick={() => window.print()}>Stampa con la stampante</button>
          <a className="ab-btn grande" href={link(`p/${id}`)}>Torna alla scheda</a>
        </div>
        <p className="ab-nota">Nella finestra di stampa scegli «Salva come PDF» per avere il file. Per un poster grande, scegli A2 o A1 e portalo in copisteria.</p>
      </div>
      <div className={`ab-foglio ${orient}`} ref={foglio}>
        <svg viewBox={vb} preserveAspectRatio="xMidYMid meet">
          {disegno && <SvgAlbero d={disegno} g={g} />}
          {vent && <VentaglioSvg spicchi={vent.spicchi} root={p} />}
        </svg>
      </div>
    </div>
  );
}
