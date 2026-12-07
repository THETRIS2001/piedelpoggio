// Mappa delle famiglie: i cognomi del paese in cerchio, le linee sono i matrimoni tra famiglie.
// Si vede a colpo d'occhio quali famiglie si sono unite e quante volte.

import { useMemo, useRef, useState } from 'react';
import { chiaveCognome } from '../../lib/albero/nomi';
import { useAlbero, link } from './negozio';
import { SottoNav, coloreCognome, EsportaPdf } from './ui';
import { pdfDaSvg } from './pdf';
import { useFamiglie } from './Famiglie';

const R = 250;

export default function Mappa() {
  const { grafo: g } = useAlbero();
  const fam = useFamiglie();
  const [sel, setSel] = useState<string | null>(null);
  const tela = useRef<HTMLDivElement>(null);
  const dati = useMemo(() => {
    if (!g) return null;
    const scelte = fam.filter((f) => f.chiave !== '—').slice(0, 28);
    const dentro = new Set(scelte.map((f) => f.chiave));
    const coppie = new Map<string, number>();
    const stesse = new Map<string, number>();
    for (const u of g.unioni) {
      const a = g.get(u.a_id), b = g.get(u.b_id);
      if (!a || !b) continue;
      const ka = chiaveCognome(a.cognome), kb = chiaveCognome(b.cognome);
      if (!dentro.has(ka) || !dentro.has(kb)) continue;
      if (ka === kb) stesse.set(ka, (stesse.get(ka) || 0) + 1);
      else { const k = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`; coppie.set(k, (coppie.get(k) || 0) + 1); }
    }
    const n = scelte.length;
    const nodi = scelte.map((f, i) => {
      const ang = (i / n) * Math.PI * 2 - Math.PI / 2;
      return { ...f, x: Math.cos(ang) * R, y: Math.sin(ang) * R, ang, r: 7 + Math.sqrt(f.persone.length) * 3.4 };
    });
    const pos = new Map(nodi.map((x) => [x.chiave, x]));
    const linee = [...coppie.entries()].map(([k, w]) => { const [a, b] = k.split('|'); return { a: pos.get(a)!, b: pos.get(b)!, w }; }).sort((x, y) => x.w - y.w);
    return { nodi, linee, stesse, altri: fam.filter((f) => f.chiave !== '—').length - n };
  }, [g, fam]);
  if (!g || !dati) return null;
  const nome = (k: string) => dati.nodi.find((x) => x.chiave === k)?.nome || k;
  const elenco = dati.linee.slice().sort((a, b) => b.w - a.w);

  return (
    <div className="ab-vista">
      <SottoNav attiva="mappa" />
      <h2 className="ab-h2">Come si sono unite le famiglie</h2>
      <p className="ab-nota">Ogni cerchio è un cognome (più è grande, più persone ci sono); ogni linea è un matrimonio tra due famiglie, più spessa se i matrimoni sono di più. Tocca un cognome per vedere le sue unioni, toccalo di nuovo per aprire la famiglia.</p>
      {!dati.nodi.length ? <p className="ab-vuoto">Ancora nessuna famiglia.</p> : (
        <div className="ab-mappa" ref={tela}>
          <svg viewBox="-430 -400 860 800" role="img" aria-label="Mappa dei matrimoni tra le famiglie del paese">
            {dati.linee.map((l, i) => {
              const accesa = !sel || l.a.chiave === sel || l.b.chiave === sel;
              return (
                <path key={i} d={`M${l.a.x},${l.a.y} Q${(l.a.x + l.b.x) * 0.18},${(l.a.y + l.b.y) * 0.18} ${l.b.x},${l.b.y}`}
                  className={`legame${accesa ? '' : ' spento'}`} style={{ strokeWidth: Math.min(14, 1.5 + l.w * 2.5) }}>
                  <title>{`${l.a.nome} e ${l.b.nome}: ${l.w} ${l.w === 1 ? 'matrimonio' : 'matrimoni'}`}</title>
                </path>
              );
            })}
            {dati.nodi.map((x) => {
              const destra = Math.cos(x.ang) >= -0.01;
              const lx = Math.cos(x.ang) * (R + x.r + 10), ly = Math.sin(x.ang) * (R + x.r + 10);
              return (
                <g key={x.chiave} className={`fam${sel && sel !== x.chiave ? ' spento' : ''}${sel === x.chiave ? ' sel' : ''}`}
                  onClick={() => (sel === x.chiave ? (location.hash = link(`famiglia/${encodeURIComponent(x.chiave)}`)) : setSel(x.chiave))} role="button" tabIndex={0} aria-label={x.nome}>
                  <circle cx={x.x} cy={x.y} r={x.r} fill={coloreCognome(x.nome)} />
                  <text x={lx} y={ly + 5} textAnchor={destra ? 'start' : 'end'}>{x.nome}</text>
                  <text x={lx} y={ly + 20} textAnchor={destra ? 'start' : 'end'} className="n">{x.persone.length}</text>
                </g>
              );
            })}
          </svg>
          {sel && <button className="ab-btn piccolo" onClick={() => setSel(null)}>Mostra tutte le famiglie</button>}
        </div>
      )}
      {dati.nodi.length > 0 && <EsportaPdf scarica={() => pdfDaSvg(tela.current!.querySelector('svg')!, 'Come si sono unite le famiglie di Piedelpoggio')} />}
      {dati.altri > 0 && <p className="ab-nota">Sono mostrati i {dati.nodi.length} cognomi con più persone; altri {dati.altri} sono nell'elenco delle famiglie.</p>}
      <section className="ab-sez">
        <h3 className="ab-h3">Matrimoni tra famiglie</h3>
        {!elenco.length && !dati.stesse.size ? <p className="ab-nota">Ancora nessun matrimonio registrato.</p> : (
          <ul className="ab-unioni-fam">
            {elenco.filter((l) => !sel || l.a.chiave === sel || l.b.chiave === sel).map((l, i) => (
              <li key={i}><span><a href={link(`famiglia/${encodeURIComponent(l.a.chiave)}`)}>{l.a.nome}</a> e <a href={link(`famiglia/${encodeURIComponent(l.b.chiave)}`)}>{l.b.nome}</a></span><b>{l.w}</b></li>
            ))}
            {[...dati.stesse.entries()].filter(([k]) => !sel || k === sel).map(([k, w]) => (
              <li key={k}><span>Dentro la famiglia <a href={link(`famiglia/${encodeURIComponent(k)}`)}>{nome(k)}</a></span><b>{w}</b></li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
