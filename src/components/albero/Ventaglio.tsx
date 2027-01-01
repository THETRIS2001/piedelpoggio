// Ventaglio degli antenati: un semicerchio per generazione, ogni spicchio un antenato, colorato per cognome.
// In un paese con pochi cognomi si vede a colpo d'occhio quante volte le stesse famiglie si sono unite.

import { useLayoutEffect, useMemo } from 'react';
import type { Persona } from '../../lib/albero/tipi';
import { nomeCompleto, nomeAlbero, partiNome, anni, figlioDi, generazioniSopra } from '../../lib/albero/grafo';
import type { Grafo } from '../../lib/albero/grafo';
import { useAlbero, link, vai, indirizzoAlbero } from './negozio';
import { CartaPersona, useMostraScelta, useAlberoLasciato, coloreCognome, usePanZoom, ComandiZoom, CambiaForma, ALTO_FORMA, Contatore, EsportaPdf } from './ui';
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

/** `su` = le generazioni scelte con il contatore, lo stesso degli altri alberi; senza si mostrano tutte quelle che ci sono (fino a 9).
 *  `giu`, `tutto` e `completo` qui non cambiano niente: si tengono per quando si ripassa a rami o a cerchio. */
export default function Ventaglio({ id, su, giu, tutto, completo, sel, setSel, apriVentaglio }: { id: string; su: number | null; giu: number | null; tutto?: boolean; completo?: boolean; sel: string | null; setSel: (id: string | null) => void; apriVentaglio?: (si: boolean) => void }) {
  const { grafo: g } = useAlbero();
  const maxG = g?.get(id) ? Math.max(1, Math.min(9, generazioniSopra(g, id))) : 1, minG = Math.min(2, maxG);
  const G = su != null ? Math.max(minG, Math.min(maxG, su)) : maxG;
  const dati = useMemo(() => (g ? calcolaVentaglio(g, id, G) : null), [g, id, G]);
  // chi è stato scelto in un'altra forma e non è un antenato qui non si vede, ma resta scelto per quando si torna di là
  const visto = sel && (sel === id || dati?.spicchi.some((s) => s.p?.id === sel)) ? sel : null;
  const riquadroScelto = useMostraScelta(visto);
  const pz = usePanZoom();
  const centra = () => {
    const el = pz.ref.current;
    if (!el || !dati) return;
    // tutto intero, in mezzo allo spazio sotto il pulsante delle forme
    const w = el.clientWidth, h = el.clientHeight - ALTO_FORMA;
    const k = Math.min((w - 12) / (2 * dati.R), (h - 24) / dati.R, 1.2);
    pz.setT({ k, x: w / 2, y: ALTO_FORMA + (h + dati.R * k) / 2 });
  };
  const riprendi = useAlberoLasciato(pz, `${id}|${G}`, null, sel, setSel);
  useLayoutEffect(() => { if (!riprendi(centra)) centra(); }, [id, G]);
  if (!g) return null;
  const root = g.get(id);
  if (!root || !dati) return <p className="ab-vuoto">Persona non trovata.</p>;
  const scelta = visto ? g.get(visto) : null;
  const totale = 2 ** (G + 1) - 2;

  return (
    <div className="ab-vista">
      <div className="ab-vista-t">
        <h2 className="ab-h2">Antenati di <a href={link(`p/${root.id}`)}>{nomeCompleto(root)}</a></h2>
        <div className="ab-strumenti">
          <Contatore etichetta="Generazioni sopra" valore={G} min={minG} max={maxG} onChange={(v) => vai(indirizzoAlbero(id, { ventaglio: true, su: v < maxG ? v : null, giu, tutto, completo }), true)} />
        </div>
      </div>
      <p className="ab-nota">
        Conosciuti <b>{dati.trovati}</b> antenati su {totale} possibili in {G} generazioni{dati.ripetuti > 0 && <>; <b>{dati.ripetuti}</b> {dati.ripetuti === 1 ? 'compare' : 'compaiono'} più volte, contornati di bianco</>}.
      </p>
      <div className="ab-tela alta ventaglio" ref={pz.ref}>
        <svg width="100%" height="100%">
          <g transform={`translate(${pz.t.x},${pz.t.y}) scale(${pz.t.k})`}>
            <VentaglioSvg spicchi={dati.spicchi} root={root} sel={visto} onClick={(s) => {
              if (pz.mosso.current) return;
              if (s === 'centro') setSel(visto === id ? null : id);
              else if (s.p) setSel(s.p.id === visto ? null : s.p.id);
              else if (s.figlio && s.g <= 5) vai(`nuova?come=${s.come}&di=${s.figlio.id}`);
            }} />
          </g>
        </svg>
        <CambiaForma ventaglio apriVentaglio={apriVentaglio} />
        <ComandiZoom zoom={pz.zoom} tutto={centra} />
      </div>
      {scelta && (
        <div className="ab-selezione" ref={riquadroScelto}>
          <CartaPersona p={scelta} g={g} sotto={figlioDi(g, scelta)} />
          <div className="ab-azioni">
            <a className="ab-btn pieno" href={link(`p/${scelta.id}`)}>Apri la scheda</a>
            {scelta.id !== id && <a className="ab-btn" href={link(`ventaglio/${scelta.id}`)}>Metti al centro</a>}
          </div>
        </div>
      )}
      <EsportaPdf scarica={() => pdfDaSvg(pz.ref.current!.querySelector('svg')!, `Antenati di ${nomeCompleto(root)}`)} ged={() => scaricaGed(g!, [root.id, ...dati.spicchi.map((s) => s.p?.id)], `Antenati di ${nomeCompleto(root)}`)} />
      <div className="ab-legenda">
        {dati.cognomi.map(([c, n]) => (
          <span key={c}><i style={{ background: coloreCognome(c) }} />{c} <small>{n}</small></span>
        ))}
      </div>
    </div>
  );
}

export function VentaglioSvg({ spicchi, root, sel, onClick }: { spicchi: Spicchio[]; root: Persona; sel?: string | null; onClick?: (s: Spicchio | 'centro') => void }) {
  const { grafo: g } = useAlbero();
  const date = (p: Persona) => anni(p, g ?? undefined);
  // chi si tocca diventa scuro; restano in evidenza i suoi antenati e chi lo lega alla persona al centro, più chiari gli altri
  const scelti = sel ? spicchi.filter((s) => s.p?.id === sel) : [];
  const sulPercorso = (s: Spicchio) => scelti.some((x) => (s.g >= x.g ? s.k >> (s.g - x.g) === x.k : x.k >> (x.g - s.g) === s.k));
  return (
    <g className="ab-vent">
      <path d={arco(0.01, R0 - 4, -Math.PI, 0)} className="radice" onClick={() => onClick?.('centro')} />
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
        // le date per intero se ci stanno, altrimenti abbreviate («~1775 – dopo 1816»), altrimenti una sola: la nascita, o la morte se è l'unica scritta
        const breve = (p: Persona) => {
          const d = date(p), corta = d.replace(/^nat[oa] /, 'n. ').replace(/^mort[oa] /, 'm. ').replace(/(^| )(?:del|nel|il) /g, '$1').replace('intorno al ', '~');
          const [a, b] = corta.split(' – ');
          const una = !b ? [] : p.morte && !p.nascita ? [`m. ${b}`, a] : [`n. ${a}`, a];
          return [d, corta, ...una].find((x) => x.length <= caratteri) ?? t(corta);
        };
        const righe = p ? (alto > fs * 3.2 ? [...partiNome(p).map(t), breve(p)] : alto > fs * 2.2 ? partiNome(p).map(t) : [t(nomeAlbero(p))]) : [];
        return (
          <g key={`${s.g}-${s.k}`} className={`sp${p ? '' : ' vuoto'}${sel && p?.id === sel ? ' sel' : ''}${scelti.length && !sulPercorso(s) ? ' spento' : ''}${s.ripetuto ? ' rip' : ''}`} onClick={() => onClick?.(s)}>
            <path d={arco(s.r0, s.r1, s.a0, s.a1)} style={p && p.id !== sel ? { fill: coloreCognome(p.cognome) } : undefined}>
              <title>{p ? `${nomeCompleto(p)} ${date(p)}` : s.figlio ? `${s.come === 'padre' ? 'Padre' : 'Madre'} di ${nomeCompleto(s.figlio)}: non si sa` : ''}</title>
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

