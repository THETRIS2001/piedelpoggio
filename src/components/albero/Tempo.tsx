// Linea del tempo: le vite come barre sugli anni, con i fatti del paese e della storia sullo sfondo.

import { useMemo, useRef } from 'react';
import type { Persona } from '../../lib/albero/tipi';
import { nomeCompleto, type Grafo } from '../../lib/albero/grafo';
import { anno, ANNO_OGGI } from '../../lib/albero/date';
import { chiaveCognome } from '../../lib/albero/nomi';
import { useAlbero, link, vai } from './negozio';
import { coloreCognome, EsportaPdf } from './ui';
import { pdfDaSvg } from './pdf';

const EVENTI: { da: number; a?: number; t: string }[] = [
  { da: 1659, t: 'Madonna del Cerreto' },
  { da: 1703, t: 'Terremoto' },
  { da: 1861, t: "Unità d'Italia" },
  { da: 1880, a: 1915, t: 'Grande emigrazione' },
  { da: 1915, a: 1918, t: 'Grande Guerra' },
  { da: 1918, t: 'Spagnola' },
  { da: 1929, t: 'Università Agraria' },
  { da: 1940, a: 1945, t: 'Seconda guerra' },
  { da: 1947, t: 'Acquedotto' },
];

type Riga = { p: Persona; da: number; a: number; stimato: boolean; fineIncerta: boolean; vivo: boolean; gruppo?: string };

function righePer(g: Grafo, persone: Persona[], gruppo?: (p: Persona) => string): Riga[] {
  const out: Riga[] = [];
  for (const p of persone) {
    const n = anno(p.nascita);
    const da = n ?? g.annoNascita(p, true);
    if (da == null) continue;
    const m = anno(p.morte);
    const vivo = g.vivo(p);
    let a: number, fineIncerta = false;
    if (m != null) a = m;
    else if (vivo === true || (vivo === null && da > ANNO_OGGI - 100)) a = ANNO_OGGI;
    else { a = Math.min(ANNO_OGGI, da + 65); fineIncerta = true; }
    out.push({ p, da, a: Math.max(a, da + 1), stimato: n == null, fineIncerta, vivo: vivo === true, gruppo: gruppo?.(p) });
  }
  return out.sort((x, y) => x.da - y.da);
}

export default function Tempo({ id, modo = 'famiglia', famiglia }: { id?: string; modo?: 'famiglia' | 'antenati' | 'discendenti'; famiglia?: string }) {
  const { grafo: g } = useAlbero();
  const tela = useRef<HTMLDivElement>(null);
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
  }, [g, id, modo, famiglia]);
  if (!g) return null;
  if (!dati) return <p className="ab-vuoto">Persona non trovata.</p>;
  const { righe } = dati;
  const min = righe.length ? Math.floor((Math.min(...righe.map((r) => r.da)) - 10) / 10) * 10 : 1900;
  const max = ANNO_OGGI + 4;
  const PX = 7, RH = 34;
  const X = (y: number) => 20 + (y - min) * PX;
  // i fatti della storia: ognuno nella prima riga libera, così le scritte non si accavallano mai
  const fine: number[] = [];
  const eventi = EVENTI.filter((e) => e.da >= min && e.da <= max).map((e) => {
    const testo = `${e.t} ${e.da}${e.a ? `–${e.a}` : ''}`;
    const x = X(e.da) + 3, largo = testo.length * 7.8;
    let riga = fine.findIndex((f) => f + 14 < x);
    if (riga < 0) { riga = fine.length; fine.push(0); }
    fine[riga] = x + largo;
    return { ...e, testo, riga };
  });
  const TOP = 40 + fine.length * 17;
  const W = (max - min) * PX + 60 + Math.max(0, ...fine.map((f) => f - ((max - min) * PX + 20))), Ht = TOP + righe.length * RH + 20;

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
      <p className="ab-nota">Ogni barra è una vita. Tratteggiata dove la data non si sa; «circa» = anno stimato dai parenti. Scorri di lato per vedere tutti gli anni.</p>
      {!righe.length ? <p className="ab-vuoto">Nessuna data ancora: aggiungi gli anni di nascita nelle schede.</p> : (
        <div className="ab-tempo" ref={tela}>
          <svg width={W} height={Ht}>
            {eventi.map((e) => (
              <g key={e.t} className="ev">
                {e.a ? <rect x={X(e.da)} y={TOP - 8} width={(e.a - e.da) * PX} height={Ht - TOP} /> : <line x1={X(e.da)} x2={X(e.da)} y1={TOP - 8} y2={Ht} />}
                <text x={X(e.da) + 3} y={36 + e.riga * 17}>{e.testo}</text>
              </g>
            ))}
            {Array.from({ length: Math.floor((max - min) / 50) + 1 }, (_, i) => Math.ceil(min / 50) * 50 + i * 50).filter((y) => y <= max).map((y) => (
              <g key={y} className="asse"><line x1={X(y)} x2={X(y)} y1={TOP - 8} y2={Ht} /><text x={X(y) + 3} y={14}>{y}</text></g>
            ))}
            {righe.map((r, i) => {
              const y = TOP + i * RH;
              const x0 = X(r.da), x1 = X(r.a);
              const nome = `${nomeCompleto(r.p)} (${r.stimato ? 'circa ' : ''}${r.da}${r.vivo ? '' : r.fineIncerta ? '–?' : '–' + r.a})`;
              return (
                <a key={r.p.id} href={link(`p/${r.p.id}`)}>
                  <g className="vita">
                    <rect x={x0} y={y} width={Math.max(4, x1 - x0)} height={RH - 10} rx={6} fill={coloreCognome(r.p.cognome)} className={r.fineIncerta ? 'incerta' : ''} />
                    <text x={x1 + 6} y={y + RH / 2 - 1}>{r.gruppo ? `${r.gruppo} · ` : ''}{nome}</text>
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
