// Le famiglie del paese, per cognome (le grafie diverse dello stesso cognome stanno insieme).

import { useMemo, useState } from 'react';
import type { Persona } from '../../lib/albero/tipi';
import { figlioDi, perNascita } from '../../lib/albero/grafo';
import { chiaveCognome } from '../../lib/albero/nomi';
import { useAlbero, link } from './negozio';
import { CartaPersona, coloreCognome } from './ui';

type Fam = { chiave: string; nome: string; varianti: string[]; persone: Persona[]; dal: number | null; al: number | null };

export function useFamiglie(): Fam[] {
  const { grafo: g } = useAlbero();
  return useMemo(() => {
    if (!g) return [];
    const m = new Map<string, { grafie: Map<string, number>; persone: Persona[] }>();
    for (const p of g.persone.values()) {
      const k = chiaveCognome(p.cognome) || '—';
      const f = m.get(k) || { grafie: new Map<string, number>(), persone: [] as Persona[] };
      const c = (p.cognome || '').trim() || 'Senza cognome';
      f.grafie.set(c, (f.grafie.get(c) || 0) + 1);
      f.persone.push(p);
      m.set(k, f);
    }
    return [...m.entries()].map(([chiave, f]) => {
      const grafie = [...f.grafie.entries()].sort((a, b) => b[1] - a[1]).map((x) => x[0]);
      const anni = f.persone.map((p) => g.annoNascita(p, true)).filter((x): x is number => x != null);
      return { chiave, nome: grafie[0], varianti: grafie.slice(1), persone: f.persone.sort(perNascita), dal: anni.length ? Math.min(...anni) : null, al: anni.length ? Math.max(...anni) : null };
    }).sort((a, b) => b.persone.length - a.persone.length);
  }, [g]);
}

export function Famiglie() {
  const fam = useFamiglie();
  const [q, setQ] = useState('');
  const lista = q.trim() ? fam.filter((f) => [f.nome, ...f.varianti].some((n) => n.toLowerCase().includes(q.trim().toLowerCase()))) : fam;
  return (
    <div>
      <h2 className="ab-h2">Le famiglie di Piedelpoggio</h2>
      <input className="ab-input grande" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca un cognome…" aria-label="Cerca un cognome" />
      {!fam.length && <p className="ab-nota">Ancora nessuno nell'albero.</p>}
      <div className="ab-cognomi">
        {lista.map((f) => (
          <a key={f.chiave} href={link(`famiglia/${encodeURIComponent(f.chiave)}`)} style={{ ['--c' as any]: coloreCognome(f.nome) }}>
            <b>{f.nome}</b>
            <i className="ab-puntini" aria-hidden="true" />
            <span>{f.persone.length} {f.persone.length === 1 ? 'persona' : 'persone'}{f.dal ? ` · ${f.dal}–${f.al}` : ''}</span>
            {f.varianti.length > 0 && <small>scritto anche {f.varianti.slice(0, 4).join(', ')}</small>}
          </a>
        ))}
      </div>
    </div>
  );
}

const SECOLI: [number, string][] = [[1500, 'Cinquecento'], [1600, 'Seicento'], [1700, 'Settecento'], [1800, 'Ottocento'], [1900, 'Novecento'], [2000, 'Duemila']];

export function Famiglia({ chiave }: { chiave: string }) {
  const { grafo: g } = useAlbero();
  const fam = useFamiglie().find((f) => f.chiave === chiave);
  if (!g) return null;
  if (!fam) return <p className="ab-vuoto">Famiglia non trovata. <a href={link('famiglie')}>Torna alle famiglie</a></p>;
  const capostipiti = fam.persone.filter((p) => {
    const pa = g.padre(p);
    return !pa || chiaveCognome(pa.cognome) !== chiave;
  }).filter((p) => p.sesso !== 'F' || !g.padre(p));
  const gruppi = new Map<string, Persona[]>();
  for (const p of fam.persone) {
    const a = g.annoNascita(p, true);
    const sec = a == null ? 'Senza data' : (SECOLI.filter(([s]) => a >= s).pop()?.[1] || 'Prima del 1500');
    gruppi.set(sec, [...(gruppi.get(sec) || []), p]);
  }
  return (
    <div>
      <p><a href={link('famiglie')}>← Tutte le famiglie</a></p>
      <h2 className="ab-h2 ab-fam-t" style={{ ['--c' as any]: coloreCognome(fam.nome) }}>{fam.nome}</h2>
      <p className="ab-stat"><b>{fam.persone.length}</b> persone{fam.dal ? <> · dal <b>{fam.dal}</b> al <b>{fam.al}</b></> : null}{fam.varianti.length ? <> · scritto anche {fam.varianti.join(', ')}</> : null}</p>
      <div className="ab-bottoni">
        <a className="ab-btn pieno" href={link(`tempo/f/${encodeURIComponent(chiave)}`)}>Linea del tempo della famiglia</a>
      </div>
      {capostipiti.length > 0 && (
        <section className="ab-sez">
          <h3 className="ab-h3">Da dove parte (i più antichi conosciuti)</h3>
          <p className="ab-nota">Persone di questa famiglia di cui non si conosce il padre: da loro si vedono tutti i discendenti.</p>
          <div className="ab-griglia">
            {capostipiti.slice(0, 12).map((p) => (
              <div key={p.id} className="ab-cella">
                <CartaPersona p={p} g={g} sotto={`${g.discendenti(p.id).size} discendenti conosciuti`} />
                <a className="ab-mini" href={link(`albero/${p.id}?su=0&giu=6`)}>Albero dei discendenti</a>
              </div>
            ))}
          </div>
        </section>
      )}
      {[...SECOLI.map((s) => s[1]), 'Senza data'].filter((s) => gruppi.has(s)).map((s) => (
        <section className="ab-sez" key={s}>
          <h3 className="ab-h3">{s}</h3>
          <div className="ab-griglia">{gruppi.get(s)!.map((p) => <CartaPersona key={p.id} p={p} g={g} piccola sotto={figlioDi(g, p)} />)}</div>
        </section>
      ))}
    </div>
  );
}
