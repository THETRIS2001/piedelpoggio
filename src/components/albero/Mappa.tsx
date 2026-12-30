// Mappa delle famiglie: i cognomi del paese in colonna, uno per riga; gli archi a destra sono i matrimoni
// tra due famiglie (più spessi se sono più d'uno). Un cognome per riga: le scritte non si accavallano mai.

import { useMemo, useRef } from 'react';
import { chiaveCognome } from '../../lib/albero/nomi';
import { useAlbero, link, useStatoPagina } from './negozio';
import { coloreCognome, EsportaPdf } from './ui';
import { pdfDaSvg } from './pdf';
import { scaricaGed } from './ged';
import { useFamiglie } from './Famiglie';

const RH = 32;    // altezza di una riga
const NX = 146;   // dove finisce il cognome
const CX = 166;   // centro dei cerchi, da qui partono gli archi
const SU = 18;    // margine sopra

/** Più archi partono insieme, più sono fini e chiari, altrimenti si coprono in una macchia: 3 tutta la mappa, 0 pochi. */
const fitto = (n: number) => (n > 500 ? 3 : n > 30 ? 2 : n > 12 ? 1 : 0);
const SPESSORI = [(w: number) => Math.min(10, 1.6 + w * 2), (w: number) => Math.min(6, 1 + w * 1.1), (w: number) => Math.min(3.5, 0.6 + w * 0.5), (w: number) => Math.min(3, 0.3 + w * 0.35)];

function Arco({ l, acceso, f }: { l: { a: { nome: string }; b: { nome: string }; w: number; d: string }; acceso?: boolean; f: number }) {
  return (
    <path d={l.d} className={`legame f${f}${acceso ? ' acceso' : ''}`} style={{ strokeWidth: SPESSORI[f](l.w) }}>
      <title>{`${l.a.nome} e ${l.b.nome}: ${l.w} ${l.w === 1 ? 'matrimonio' : 'matrimoni'}`}</title>
    </path>
  );
}

export default function Mappa() {
  const { grafo: g } = useAlbero();
  const fam = useFamiglie();
  const [sel, setSel] = useStatoPagina<string | null>('cognome-scelto', null);
  const tela = useRef<HTMLDivElement>(null);
  const dati = useMemo(() => {
    if (!g) return null;
    const tutte = fam.filter((f) => f.chiave !== '—');
    // tutti i cognomi, nessuno escluso
    const scelte = tutte;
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
    // ordine: si parte dalla famiglia più grande e si mette sotto, ogni volta, quella più legata
    // alle ultime messe; così gli archi restano corti e si leggono meglio
    const peso = (a: string, b: string) => coppie.get(a < b ? `${a}|${b}` : `${b}|${a}`) || 0;
    const resto = [...scelte];
    const ordine: typeof scelte = [];
    while (resto.length) {
      let migliore = 0, voto = -1;
      resto.forEach((f, i) => {
        let v = 0;
        ordine.slice(-6).forEach((o, k, l) => (v += peso(o.chiave, f.chiave) * (k + 1) / l.length));
        if (v > voto) { voto = v; migliore = i; }
      });
      if (voto <= 0) migliore = 0; // nessun legame: la più grande che resta
      ordine.push(resto.splice(migliore, 1)[0]);
    }
    const nodi = ordine.map((f, i) => ({ ...f, y: SU + i * RH + RH / 2, r: Math.min(13, 4 + Math.sqrt(f.persone.length) * 1.5) }));
    const pos = new Map(nodi.map((x) => [x.chiave, x]));
    const archi = [...coppie.entries()].map(([k, w]) => {
      const [a, b] = k.split('|');
      const [s, t] = [pos.get(a)!, pos.get(b)!].sort((x, y) => x.y - y.y);
      const largo = Math.min(210, 26 + (t.y - s.y) * 0.62);
      return { a: s, b: t, w, d: `M${CX},${s.y} C${CX + largo},${s.y} ${CX + largo},${t.y} ${CX},${t.y}`, largo };
    }).sort((x, y) => y.largo - x.largo);
    const larghezza = CX + Math.max(40, ...archi.map((x) => x.largo * 0.75)) + 24;
    return { nodi, archi, stesse, larghezza, altezza: SU * 2 + nodi.length * RH };
  }, [g, fam]);
  // tutti gli archi si disegnano una volta sola: scegliendo una famiglia si nascondono e si disegnano solo i suoi,
  // senza ritoccarli uno per uno (con centinaia di matrimoni il telefono si bloccava)
  const tutti = useMemo(() => dati?.archi.map((l, i) => <Arco key={i} l={l} f={fitto(dati.archi.length)} />), [dati]);
  const suoi = useMemo(() => (sel ? dati?.archi.filter((l) => l.a.chiave === sel || l.b.chiave === sel) : undefined), [dati, sel]);
  const vicini = useMemo(() => new Set(suoi?.flatMap((l) => [l.a.chiave, l.b.chiave])), [suoi]);
  if (!g || !dati) return null;
  const nome = (k: string) => dati.nodi.find((x) => x.chiave === k)?.nome || k;
  const elenco = dati.archi.slice().sort((a, b) => b.w - a.w);
  const tocca = (k: string) => (sel === k ? (location.hash = link(`famiglia/${encodeURIComponent(k)}`)) : setSel(k));

  return (
    <div className="ab-vista">
      <h2 className="ab-h2">Come si sono unite le famiglie</h2>
      <p className="ab-nota">Un cognome per riga, con il numero di persone. Ogni arco è un matrimonio tra due famiglie, più spesso se i matrimoni sono di più.</p>
      <p className="ab-invito">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 11.5V4.8a1.6 1.6 0 0 1 3.2 0v5.4l5.3 1.1a2 2 0 0 1 1.5 2.3l-.9 5.200a2.6 2.6 0 0 1-2.6 2.2h-4.2a2.6 2.6 0 0 1-2.1-1.1L5.300 14.8a1.600 1.600 0 0 1 2.4-2.1z" /></svg>
        <span><b>Tocca un cognome qui sotto</b> per vedere solo i suoi matrimoni. Toccalo di nuovo per aprire la famiglia.</span>
        <svg className="giu" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v15M5.5 12.500 12 19l6.5-6.500" /></svg>
      </p>
      {!dati.nodi.length ? <p className="ab-vuoto">Ancora nessuna famiglia.</p> : (
        <div className="ab-mappa" ref={tela}>
          <svg viewBox={`0 0 ${dati.larghezza} ${dati.altezza}`} role="img" aria-label="Mappa dei matrimoni tra le famiglie del paese">
            <g style={sel ? { display: 'none' } : undefined}>{tutti}</g>
            {suoi && <g>{suoi.map((l, i) => <Arco key={i} l={l} acceso f={fitto(suoi.length)} />)}</g>}
            {dati.nodi.map((x) => (
              <g key={x.chiave} className={`fam${sel && sel !== x.chiave && !vicini.has(x.chiave) ? ' spento' : ''}${sel === x.chiave ? ' sel' : ''}`}
                onClick={() => tocca(x.chiave)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tocca(x.chiave); } }}
                role="button" tabIndex={0} aria-label={`${x.nome}, ${x.persone.length} persone`}>
                <rect className="zona" x={0} y={x.y - RH / 2} width={CX + 16} height={RH} />
                <text x={NX} y={x.y + 5} textAnchor="end">{x.nome}<tspan className="n" dx={7}>{x.persone.length}</tspan></text>
                <circle cx={CX} cy={x.y} r={x.r} fill={coloreCognome(x.nome)} />
              </g>
            ))}
          </svg>
          {sel && (
            // resta in basso mentre si scorre: l'elenco è lungo
            <div className="ab-mappa-barra">
              <a className="ab-btn piccolo pieno" href={link(`famiglia/${encodeURIComponent(sel)}`)}>Apri la famiglia {nome(sel)} →</a>
              <button type="button" className="ab-btn piccolo" onClick={() => setSel(null)}>Mostra tutte</button>
            </div>
          )}
        </div>
      )}
      {dati.nodi.length > 0 && <EsportaPdf scarica={() => pdfDaSvg(tela.current!.querySelector('svg')!, 'Come si sono unite le famiglie di Piedelpoggio')} ged={() => scaricaGed(g!, g!.persone.keys(), 'Le famiglie di Piedelpoggio')} />}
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
