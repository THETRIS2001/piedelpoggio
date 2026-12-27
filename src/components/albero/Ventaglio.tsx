// Ventaglio degli antenati: un semicerchio per generazione, ogni spicchio un antenato, colorato per cognome.
// In un paese con pochi cognomi si vede a colpo d'occhio quante volte le stesse famiglie si sono unite.

import { useEffect, useMemo, useState } from 'react';
import type { Persona } from '../../lib/albero/tipi';
import { nomeCompleto, nomeAlbero, partiNome, anni, figlioDi, generazioniSopra } from '../../lib/albero/grafo';
import type { Grafo } from '../../lib/albero/grafo';
import { useAlbero, link, vai } from './negozio';
import { CartaPersona, useMostraScelta, coloreCognome, usePanZoom, ComandiZoom, Contatore, Indice, EsportaPdf } from './ui';
import { pdfDaSvg } from './pdf';
import { scaricaGed } from './ged';

const LARGH = [0, 84, 84, 92, 118, 128, 128, 128, 128, 128];
const R0 = 74;

export type Spicchio = { g: number; k: number; p?: Persona; figlio?: Persona; come?: 'padre' | 'madre'; r0: number; r1: number; a0: number; a1: number; ripetuto: boolean };

function arco(r0: number, r1: number, a0: number, a1: number) {
  const P = (r: number, a: number) => `${(r * Math.cos(a)).toFixed(1)},${(r * Math.sin(a)).toFixed(1)}`;
  const grande = a1 - a0 > Math.PI ? 1 : 0;
  return `M${P(r1, a0)} A${r1},${r1} 0 ${grande} 1 ${P(r1, a1)} L${P(r0, a1)} A${r0},${r0} 0 ${grande} 0 ${P(r0, a0)} Z`;
}

export function calcolaVentaglio(g: Grafo, id: string, G: number) {
    if (!g.get(id)) return null;
    const spicchi: Spicchio[] = [];
    let livello: (Persona | undefined)[] = [g.get(id)];
    let r = R0;
    const visti = new Map<string, number>();
    for (let gg = 1; gg <= G; gg++) {
      const n = 2 ** gg;
      const prossimo: (Persona | undefined)[] = new Array(n);
      const r1 = r + LARGH[gg];
      for (let k = 0; k < n; k++) {
        const figlio = livello[k >> 1];
        const come = k % 2 ? 'madre' : 'padre';
        const p = figlio ? (come === 'padre' ? g.padre(figlio) : g.madre(figlio)) : undefined;
        prossimo[k] = p;
        const a0 = -Math.PI + (k * Math.PI) / n, a1 = a0 + Math.PI / n;
        if (p) visti.set(p.id, (visti.get(p.id) || 0) + 1);
        spicchi.push({ g: gg, k, p, figlio, come, r0: r, r1, a0, a1, ripetuto: false });
      }
      livello = prossimo;
      r = r1;
    }
    for (const s of spicchi) if (s.p && (visti.get(s.p.id) || 0) > 1) s.ripetuto = true;
    const cognomi = new Map<string, number>();
    for (const s of spicchi) if (s.p) { const c = (s.p.cognome || '?').trim(); cognomi.set(c, (cognomi.get(c) || 0) + 1); }
    const trovati = spicchi.filter((s) => s.p).length;
    return { spicchi, R: r, cognomi: [...cognomi.entries()].sort((a, b) => b[1] - a[1]), trovati, ripetuti: [...visti.values()].filter((v) => v > 1).length };
}

/** `gen` = le generazioni scelte con il contatore; senza (0) si mostrano sempre tutte quelle che ci sono. */
export default function Ventaglio({ id, gen }: { id: string; gen: number }) {
  const { grafo: g } = useAlbero();
  const maxG = g?.get(id) ? Math.max(1, Math.min(9, generazioniSopra(g, id))) : 1, minG = Math.min(2, maxG);
  const G = gen ? Math.max(minG, Math.min(maxG, gen)) : maxG;
  const [sel, setSel] = useState<string | null>(null);
  const riquadroScelto = useMostraScelta(sel);
  const dati = useMemo(() => (g ? calcolaVentaglio(g, id, G) : null), [g, id, G]);
  const pz = usePanZoom();
  const centra = () => {
    const el = pz.ref.current;
    if (!el || !dati) return;
    const w = el.clientWidth, h = el.clientHeight;
    const k = Math.min(w / (2 * dati.R + 20), (h - 20) / (dati.R + 30), 1.2);
    pz.setT({ k, x: w / 2, y: h - 18 - 10 * k });
  };
  useEffect(() => { centra(); setSel(null); }, [id, G]);
  if (!g) return null;
  const root = g.get(id);
  if (!root || !dati) return <p className="ab-vuoto">Persona non trovata.</p>;
  const scelta = sel ? g.get(sel) : null;
  const totale = 2 ** (G + 1) - 2;

  return (
    <div className="ab-vista">
      <div className="ab-vista-t">
        <h2 className="ab-h2">Antenati di <a href={link(`p/${root.id}`)}>{nomeCompleto(root)}</a></h2>
        <div className="ab-strumenti">
          <Contatore etichetta="Generazioni" valore={G} min={minG} max={maxG} onChange={(v) => vai(`ventaglio/${id}?gen=${v}`, true)} />
        </div>
      </div>
      <p className="ab-nota">
        Conosciuti <b>{dati.trovati}</b> antenati su {totale} possibili in {G} generazioni.
        {dati.ripetuti > 0 && <> <b>{dati.ripetuti}</b> {dati.ripetuti === 1 ? 'compare' : 'compaiono'} più volte (contornati di bianco): vuol dire che dei discendenti si sono sposati tra parenti.</>}
        {' '}Tocca una persona per mettere in evidenza il suo ramo; tocca uno spicchio grigio per aggiungere chi manca.
      </p>
      <div className="ab-tela ventaglio" ref={pz.ref}>
        <svg width="100%" height="100%">
          <g transform={`translate(${pz.t.x},${pz.t.y}) scale(${pz.t.k})`}>
            <VentaglioSvg spicchi={dati.spicchi} root={root} sel={sel} onClick={(s) => {
              if (pz.mosso.current) return;
              if (s.p) setSel(s.p.id === sel ? null : s.p.id);
              else if (s.figlio && s.g <= 5) vai(`nuova?come=${s.come}&di=${s.figlio.id}`);
            }} />
          </g>
        </svg>
        <ComandiZoom zoom={pz.zoom} centra={centra} />
      </div>
      {scelta && (
        <div className="ab-selezione" ref={riquadroScelto}>
          <CartaPersona p={scelta} g={g} sotto={figlioDi(g, scelta)} />
          <div className="ab-azioni">
            <a className="ab-btn pieno" href={link(`p/${scelta.id}`)}>Apri la scheda</a>
            <a className="ab-btn" href={link(`ventaglio/${scelta.id}`)}>Metti al centro</a>
          </div>
        </div>
      )}
      <EsportaPdf scarica={() => pdfDaSvg(pz.ref.current!.querySelector('svg')!, `Antenati di ${nomeCompleto(root)}`)} ged={() => scaricaGed(g!, [root.id, ...dati.spicchi.map((s) => s.p?.id)], `Antenati di ${nomeCompleto(root)}`)} />
      <Indice etichetta="Altro" voci={[
        { testo: `Albero di ${nomeCompleto(root)}`, icona: 'albero', href: link(`intero/${root.id}`) },
      ]} />
      <div className="ab-legenda">
        {dati.cognomi.map(([c, n]) => (
          <span key={c}><i style={{ background: coloreCognome(c) }} />{c} <small>{n}</small></span>
        ))}
      </div>
    </div>
  );
}

export function VentaglioSvg({ spicchi, root, sel, onClick }: { spicchi: Spicchio[]; root: Persona; sel?: string | null; onClick?: (s: Spicchio) => void }) {
  // chi si tocca diventa scuro; restano in evidenza i suoi antenati e chi lo lega alla persona al centro, più chiari gli altri
  const scelti = sel ? spicchi.filter((s) => s.p?.id === sel) : [];
  const sulPercorso = (s: Spicchio) => scelti.some((x) => (s.g >= x.g ? s.k >> (s.g - x.g) === x.k : x.k >> (x.g - s.g) === s.k));
  return (
    <g className="ab-vent">
      <path d={arco(0.01, R0 - 4, -Math.PI, 0)} className="radice" />
      <text y={-34} textAnchor="middle" className="rt">{partiNome(root)[0]}</text>
      <text y={-14} textAnchor="middle" className="rt">{partiNome(root)[1] || ''}</text>
      {spicchi.map((s) => {
        const am = (s.a0 + s.a1) / 2, rm = (s.r0 + s.r1) / 2;
        const x = rm * Math.cos(am), y = rm * Math.sin(am);
        const arcoLungo = rm * (s.a1 - s.a0);
        const radiale = s.g >= 3;
        let rot = radiale ? (am * 180) / Math.PI : (am * 180) / Math.PI + 90;
        if (radiale && am < -Math.PI / 2) rot += 180;
        const spazio = radiale ? s.r1 - s.r0 - 10 : arcoLungo - 8;
        const alto = radiale ? arcoLungo : s.r1 - s.r0;
        const fs = Math.max(7, Math.min(14, alto * (radiale ? 0.42 : 0.24)));
        const caratteri = Math.floor(spazio / (fs * 0.56));
        const t = (x: string) => (x.length > caratteri ? x.slice(0, Math.max(1, caratteri - 1)) + '…' : x);
        const p = s.p;
        const righe = p ? (alto > fs * 3.2 ? [...partiNome(p).map(t), t(anni(p))] : alto > fs * 2.2 ? partiNome(p).map(t) : [t(nomeAlbero(p))]) : [];
        return (
          <g key={`${s.g}-${s.k}`} className={`sp${p ? '' : ' vuoto'}${sel && p?.id === sel ? ' sel' : ''}${scelti.length && !sulPercorso(s) ? ' spento' : ''}${s.ripetuto ? ' rip' : ''}`} onClick={() => onClick?.(s)}>
            <path d={arco(s.r0, s.r1, s.a0, s.a1)} style={p && p.id !== sel ? { fill: coloreCognome(p.cognome) } : undefined}>
              <title>{p ? `${nomeCompleto(p)} ${anni(p)}` : s.figlio ? `${s.come === 'padre' ? 'Padre' : 'Madre'} di ${nomeCompleto(s.figlio)}: non si sa` : ''}</title>
            </path>
            {p && caratteri >= 2 && (
              <text transform={`translate(${x.toFixed(1)},${y.toFixed(1)}) rotate(${rot.toFixed(1)})`} textAnchor="middle" style={{ fontSize: fs }}>
                {righe.map((r, i) => <tspan key={i} x={0} dy={i === 0 ? -((righe.length - 1) * fs * 1.1) / 2 + fs * 0.35 : fs * 1.1}>{r}</tspan>)}
              </text>
            )}
            {!p && s.figlio && s.g <= 4 && <text transform={`translate(${x.toFixed(1)},${y.toFixed(1)})`} textAnchor="middle" dy={5} className="piu">+</text>}
          </g>
        );
      })}
    </g>
  );
}

