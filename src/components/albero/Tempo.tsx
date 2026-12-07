// Linea del tempo: le vite come barre sugli anni, con i fatti del paese e della storia sullo sfondo.

import { useMemo, useRef } from 'react';
import type { Persona } from '../../lib/albero/tipi';
import { nomeCompleto, type Grafo } from '../../lib/albero/grafo';
import { anno, ANNO_OGGI } from '../../lib/albero/date';
import { chiaveCognome } from '../../lib/albero/nomi';
import { useAlbero, link, vai } from './negozio';
import { coloreCognome, EsportaPdf } from './ui';
import { pdfDaSvg } from './pdf';
import { useCaratteri } from './disegno';

type Riga = { p: Persona; da: number; a: number; stimato: boolean; fineIncerta: boolean; vivo: boolean; gruppo?: string };

function righePer(g: Grafo, persone: Persona[], gruppo?: (p: Persona) => string): Riga[] {
  const out: Riga[] = [];
  for (const p of persone) {
    const n = anno(p.nascita);
    const da = n ?? g.annoNascita(p, true);
    if (da == null) continue;
    const m = anno(p.morte);
    const vivo = g.vivo(p);
    // la fine è certa solo se c'è l'anno di morte o se la persona è segnata come viva
    let a: number, fineIncerta = false;
    if (m != null) a = m;
    else if (vivo === true) a = ANNO_OGGI;
    else if (vivo === null && da > ANNO_OGGI - 100) { a = ANNO_OGGI; fineIncerta = true; }
    else { a = Math.min(ANNO_OGGI, da + 65); fineIncerta = true; }
    out.push({ p, da, a: Math.max(a, da + 1), stimato: n == null, fineIncerta, vivo: vivo === true, gruppo: gruppo?.(p) });
  }
  return out.sort((x, y) => x.da - y.da);
}

// misura delle scritte con il carattere della pagina (stesso stile di .ab-tempo .vita text)
let pennello: CanvasRenderingContext2D | null = null;
function larghezzaScritta(t: string): number {
  if (typeof document === 'undefined') return t.length * 8;
  if (!pennello) pennello = document.createElement('canvas').getContext('2d');
  if (!pennello) return t.length * 8;
  const fam = getComputedStyle(document.documentElement).getPropertyValue('--f-text') || 'sans-serif';
  pennello.font = `600 13.5px ${fam}`;
  return pennello.measureText(t).width * 1.04;
}

export default function Tempo({ id, modo = 'famiglia', famiglia }: { id?: string; modo?: 'famiglia' | 'antenati' | 'discendenti'; famiglia?: string }) {
  const { grafo: g } = useAlbero();
  const tela = useRef<HTMLDivElement>(null);
  const caratteri = useCaratteri();
  const dati = useMemo(() => {
    if (!g) return null;
    if (famiglia) {
      const pers = [...g.persone.values()].filter((p) => chiaveCognome(p.cognome) === famiglia);
      return { titolo: `Famiglia ${pers[0]?.cognome || ''}`, righe: righePer(g, pers), senza: pers.filter((p) => g.annoNascita(p, true) == null) };
    }
    const p = id ? g.get(id) : undefined;
    if (!p) return null;
    let pers: Persona[] = [];
    let gruppo: ((x: Persona) => string) | undefined;
    if (modo === 'antenati') {
      const a = g.antenati(p.id, 8);
      pers = [p, ...[...a.keys()].map((x) => g.get(x)!)];
      gruppo = (x) => (x.id === p.id ? '' : `${a.get(x.id)}ª gen.`);
    } else if (modo === 'discendenti') {
      const d = g.discendenti(p.id, 6);
      pers = [p, ...[...d.keys()].map((x) => g.get(x)!)];
    } else {
      const s = new Set<Persona>([p]);
      for (const x of g.genitori(p)) { s.add(x); g.genitori(x).forEach((y) => s.add(y)); }
      const fr = g.fratelli(p);
      [...fr.pieni, ...fr.mezzi].forEach((x) => s.add(x));
      g.coniugi(p).forEach((c) => s.add(c.coniuge));
      for (const f of g.figli(p)) { s.add(f); g.figli(f).forEach((y) => s.add(y)); }
      pers = [...s];
    }
    return { titolo: nomeCompleto(p), righe: righePer(g, pers, gruppo), senza: pers.filter((x) => g.annoNascita(x, true) == null) };
  }, [g, id, modo, famiglia, caratteri]);
  if (!g) return null;
  if (!dati) return <p className="ab-vuoto">Persona non trovata.</p>;
  const { righe } = dati;
  const min = righe.length ? Math.floor((Math.min(...righe.map((r) => r.da)) - 10) / 10) * 10 : 1900;
  const max = ANNO_OGGI + 4;
  const PX = 7, RH = 34;
  const X = (y: number) => 20 + (y - min) * PX;
  const TOP = 34;
  // le scritte accanto alle barre: il disegno si allarga quanto serve, così nessun nome viene tagliato
  const etichetta = (r: Riga) => `${r.gruppo ? `${r.gruppo} · ` : ''}${nomeCompleto(r.p)} (${r.stimato ? 'circa ' : ''}${r.da}${r.vivo ? '' : r.fineIncerta ? '–?' : '–' + r.a})`;
  const W = Math.ceil(Math.max(X(max) + 20, ...righe.map((r) => X(r.a) + 6 + larghezzaScritta(etichetta(r)) + 16))), Ht = TOP + righe.length * RH + 20;

  return (
    <div className="ab-vista">
      <div className="ab-vista-t">
        <h2 className="ab-h2">Linea del tempo: {famiglia ? dati.titolo : <a href={link(`p/${id}`)}>{dati.titolo}</a>}</h2>
        {id && (
          <div className="ab-scelte">
            {([['famiglia', 'Famiglia stretta'], ['antenati', 'Antenati'], ['discendenti', 'Discendenti']] as const).map(([m, t]) => (
              <button key={m} className={modo === m ? 'on' : ''} aria-pressed={modo === m} onClick={() => vai(`tempo/${id}?modo=${m}`, true)}>{t}</button>
            ))}
          </div>
        )}
      </div>
      <p className="ab-nota">Ogni barra è una vita. Dove la data di nascita o di morte non si sa, la barra sfuma; «circa» = anno stimato dai parenti. Scorri di lato per vedere tutti gli anni.</p>
      {!righe.length ? <p className="ab-vuoto">Nessuna data ancora: aggiungi gli anni di nascita nelle schede.</p> : (
        <div className="ab-tempo" ref={tela}>
          <svg width={W} height={Ht}>
            <defs>
              {righe.map((r, i) => {
                if (!r.stimato && !r.fineIncerta) return null;
                const lungo = Math.max(4, X(r.a) - X(r.da)), sf = Math.min(0.45, 90 / lungo), c = coloreCognome(r.p.cognome);
                return (
                  <linearGradient key={i} id={`tempo-sf-${i}`} x1="0" x2="1" y1="0" y2="0">
                    <stop offset="0" stopColor={c} stopOpacity={r.stimato ? 0 : 1} />
                    {r.stimato && <stop offset={sf} stopColor={c} stopOpacity={1} />}
                    {r.fineIncerta && <stop offset={1 - sf} stopColor={c} stopOpacity={1} />}
                    <stop offset="1" stopColor={c} stopOpacity={r.fineIncerta ? 0 : 1} />
                  </linearGradient>
                );
              })}
            </defs>
            {Array.from({ length: Math.floor((max - min) / 50) + 1 }, (_, i) => Math.ceil(min / 50) * 50 + i * 50).filter((y) => y <= max).map((y) => (
              <g key={y} className="asse"><line x1={X(y)} x2={X(y)} y1={TOP - 8} y2={Ht} /><text x={X(y) + 3} y={14}>{y}</text></g>
            ))}
            {righe.map((r, i) => {
              const y = TOP + i * RH;
              const x0 = X(r.da), x1 = X(r.a);
              return (
                <a key={r.p.id} href={link(`p/${r.p.id}`)}>
                  <g className="vita">
                    <rect x={x0} y={y} width={Math.max(4, x1 - x0)} height={RH - 10} rx={6} fill={r.stimato || r.fineIncerta ? `url(#tempo-sf-${i})` : coloreCognome(r.p.cognome)} />
                    <text x={x1 + 6} y={y + RH / 2 - 1}>{etichetta(r)}</text>
                  </g>
                </a>
              );
            })}
          </svg>
        </div>
      )}
      {righe.length > 0 && <EsportaPdf scarica={() => pdfDaSvg(tela.current!.querySelector('svg')!, `Linea del tempo: ${dati.titolo}`)} />}
      {dati.senza.length > 0 && <p className="ab-nota">Senza nessuna data: {dati.senza.map((p) => nomeCompleto(p)).join(', ')}.</p>}
    </div>
  );
}
