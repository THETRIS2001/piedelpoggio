// L'albero intero: tutta la famiglia (o tutto il paese) per generazioni, con le coppie affiancate.
// Ogni persona compare una volta sola, anche quando due famiglie si uniscono con un matrimonio.
// Disposizione: generazioni in righe, coppie come blocchi, ordine scelto per incrociare meno linee possibile.

import { useEffect, useMemo, useState } from 'react';
import { nomeCompleto, figlioDi, perNascita, type Grafo } from '../../lib/albero/grafo';
import { useAlbero, link, vai } from './negozio';
import { CartaPersona, usePanZoom, ComandiZoom, Contatore, Indice, SottoNav, EsportaPdf } from './ui';
import { pdfAlbero } from './pdf';
import { NodoSvg, W, H, type Nodo } from './disegno';

const GC = 16;   // spazio tra marito e moglie
const GU = 34;   // spazio tra famiglie vicine
const GY = 70;   // spazio tra generazioni
const LH = H + GY;
const MAX = 2500;

type Unita = { n: number; membri: string[]; gen: number; x: number; w: number; su: number[]; giu: number[] };
export type DisegnoIntero = { nodi: Nodo[]; archi: string[]; coppie: string[]; minX: number; maxX: number; minY: number; maxY: number; troppi: boolean; quante: number };

/** Chi mostrare: i discendenti degli antenati fino a `su` generazioni (con i coniugi); senza persona, tutti. */
export function scegliPersone(g: Grafo, id: string | null, su: number): Set<string> {
  if (!id) return new Set(g.persone.keys());
  const radici = new Set<string>([id]);
  for (const [a, dist] of g.antenati(id, su)) if (dist <= su) radici.add(a);
  const s = new Set<string>();
  const coda = [...radici];
  while (coda.length && s.size < MAX) {
    const x = coda.shift()!;
    if (s.has(x)) continue;
    s.add(x);
    for (const f of g.figli(g.get(x)!)) if (!s.has(f.id)) coda.push(f.id);
  }
  for (const x of [...s]) for (const { coniuge } of g.coniugi(g.get(x)!)) s.add(coniuge.id);
  return s;
}

export function disponiIntero(g: Grafo, S: Set<string>, fuoco: string | null): DisegnoIntero {
  const troppi = S.size >= MAX;
  // 1) generazioni: genitore = -1, figlio = +1, coniuge = stessa riga (per ogni gruppo collegato)
  const gen = new Map<string, number>();
  const semi = [...(fuoco && S.has(fuoco) ? [fuoco] : []), ...[...S].sort((a, b) => perNascita(g.get(a)!, g.get(b)!))];
  for (const seme of semi) {
    if (gen.has(seme)) continue;
    const comp: string[] = [];
    gen.set(seme, 0);
    const coda = [seme];
    while (coda.length) {
      const x = coda.shift()!;
      comp.push(x);
      const p = g.get(x)!, gx = gen.get(x)!;
      const vicini: [string | null | undefined, number][] = [
        [p.padre_id, gx - 1], [p.madre_id, gx - 1],
        ...g.figli(p).map((f) => [f.id, gx + 1] as [string, number]),
        ...g.coniugi(p).map((c) => [c.coniuge.id, gx] as [string, number]),
      ];
      for (const [y, gy] of vicini) if (y && S.has(y) && !gen.has(y)) { gen.set(y, gy); coda.push(y); }
    }
    const min = Math.min(...comp.map((x) => gen.get(x)!));
    for (const x of comp) gen.set(x, gen.get(x)! - min);
  }

  // 2) unità: una persona con i suoi coniugi accanto (marito a sinistra)
  const unita: Unita[] = [];
  const unitaDi = new Map<string, number>();
  const ordine = [...S].sort((a, b) => gen.get(a)! - gen.get(b)! || perNascita(g.get(a)!, g.get(b)!));
  for (const x of ordine) {
    if (unitaDi.has(x)) continue;
    const p = g.get(x)!;
    const coniugi = g.coniugi(p).map((c) => c.coniuge.id).filter((c) => S.has(c) && !unitaDi.has(c) && gen.get(c) === gen.get(x));
    let membri = [x, ...coniugi];
    if (coniugi.length === 1 && p.sesso === 'F' && g.get(coniugi[0])?.sesso !== 'F') membri = [coniugi[0], x];
    if (coniugi.length > 1) membri = [coniugi[1], x, coniugi[0], ...coniugi.slice(2)];
    const u: Unita = { n: unita.length, membri, gen: gen.get(x)!, x: 0, w: membri.length * W + (membri.length - 1) * GC, su: [], giu: [] };
    unita.push(u);
    for (const m of membri) unitaDi.set(m, u.n);
  }
  for (const u of unita) {
    for (const m of u.membri) {
      const p = g.get(m)!;
      for (const gid of [p.padre_id, p.madre_id]) {
        const pu = gid && S.has(gid) ? unitaDi.get(gid) : undefined;
        if (pu !== undefined && pu !== u.n && !u.su.includes(pu)) { u.su.push(pu); unita[pu].giu.push(u.n); }
      }
    }
  }

  // 3) ordine dentro ogni generazione: visita in profondità dalle radici, poi baricentri
  const livelli = new Map<number, Unita[]>();
  const viste = new Set<number>();
  const anniU = (u: Unita) => Math.min(...u.membri.map((m) => g.annoNascita(g.get(m)!, true) ?? 9999));
  const visita = (u: Unita) => {
    if (viste.has(u.n)) return;
    viste.add(u.n);
    if (!livelli.has(u.gen)) livelli.set(u.gen, []);
    livelli.get(u.gen)!.push(u);
    for (const c of u.giu.map((i) => unita[i]).sort((a, b) => anniU(a) - anniU(b))) visita(c);
  };
  const fuocoU = fuoco ? unitaDi.get(fuoco) : undefined;
  const radici = unita.filter((u) => !u.su.length).sort((a, b) => a.gen - b.gen || anniU(a) - anniU(b));
  // prima le radici della persona scelta, così la sua famiglia sta al centro dell'attenzione
  if (fuocoU !== undefined) {
    const sue = new Set<number>();
    const sali = (i: number) => { if (sue.has(i)) return; sue.add(i); unita[i].su.forEach(sali); };
    sali(fuocoU);
    radici.sort((a, b) => Number(sue.has(b.n)) - Number(sue.has(a.n)));
  }
  radici.forEach(visita);
  unita.forEach(visita);
  const gens = [...livelli.keys()].sort((a, b) => a - b);
  const pos = new Map<number, number>();
  const aggiornaPos = () => { for (const l of livelli.values()) l.forEach((u, i) => pos.set(u.n, i)); };
  aggiornaPos();
  const media = (xs: number[], def: number) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : def);
  // si ordina solo dall'alto in basso: i fratelli restano vicini (stessa chiave, ordine di nascita),
  // chi ha i genitori in due famiglie diverse (es. una coppia che le unisce) va nel mezzo
  for (const gn of gens.slice(1)) {
    const l = livelli.get(gn)!;
    const prima = new Map(l.map((u, i) => [u.n, i]));
    const chiave = new Map(l.map((u) => [u.n, u.su.length ? media(u.su.map((k) => pos.get(k)!), 0) : NaN]));
    // chi non ha genitori in vista resta accanto a chi gli stava a sinistra
    let ultima = -1;
    for (const u of l) { const c = chiave.get(u.n)!; if (Number.isNaN(c)) chiave.set(u.n, ultima + 0.001); else ultima = c; }
    l.sort((a, b) => chiave.get(a.n)! - chiave.get(b.n)! || prima.get(a.n)! - prima.get(b.n)!);
    l.forEach((u, i) => pos.set(u.n, i));
  }

  // 4) coordinate: ogni famiglia verso il centro dei suoi genitori (o dei figli), senza sovrapporsi
  for (const l of livelli.values()) { let x = 0; for (const u of l) { u.x = x; x += u.w + GU; } }
  const centro = (u: Unita) => u.x + u.w / 2;
  const sistema = (l: Unita[], voluti: number[]) => {
    for (let i = 0; i < l.length; i++) {
      const minimo = i ? l[i - 1].x + l[i - 1].w + GU : -Infinity;
      l[i].x = Math.max(voluti[i], minimo);
    }
    const scarto = media(l.map((u, i) => u.x - voluti[i]), 0);
    for (const u of l) u.x -= scarto;
  };
  for (let giro = 0; giro < 10; giro++) {
    const giu = giro % 2 === 0;
    for (const gn of giu ? gens : [...gens].reverse()) {
      const l = livelli.get(gn)!;
      const voluti = l.map((u) => {
        const vicini = (giu ? u.su : u.giu).map((k) => centro(unita[k]));
        return (vicini.length ? media(vicini, 0) : centro(u)) - u.w / 2;
      });
      sistema(l, voluti);
    }
  }

  // 5) nodi, matrimoni, linee genitori → figli
  const posX = new Map<string, number>();
  const nodi: Nodo[] = [];
  for (const u of unita) {
    u.membri.forEach((m, i) => {
      const x = u.x + i * (W + GC) + W / 2, y = u.gen * LH;
      posX.set(m, x);
      nodi.push({ k: m, id: m, p: g.get(m), x, y, centro: m === fuoco });
    });
  }
  const coppie: string[] = [];
  for (const u of unita) {
    for (let i = 0; i + 1 < u.membri.length; i++) {
      const x1 = posX.get(u.membri[i])! + W / 2, x2 = posX.get(u.membri[i + 1])! - W / 2, y = u.gen * LH;
      coppie.push(`M${x1},${y} H${x2}`);
    }
  }
  const archi: string[] = [];
  for (const c of S) {
    const p = g.get(c)!;
    const pa = p.padre_id && S.has(p.padre_id) ? p.padre_id : null;
    const ma = p.madre_id && S.has(p.madre_id) ? p.madre_id : null;
    if (!pa && !ma) continue;
    const cx = posX.get(c)!, cy = gen.get(c)! * LH - H / 2;
    let ax: number, ay: number;
    if (pa && ma && unitaDi.get(pa) === unitaDi.get(ma) && Math.abs(posX.get(pa)! - posX.get(ma)!) <= W + GC + 1) {
      ax = (posX.get(pa)! + posX.get(ma)!) / 2; ay = gen.get(pa)! * LH;           // dalla linea del matrimonio
    } else {
      const g1 = (pa || ma)!;
      ax = posX.get(g1)!; ay = gen.get(g1)! * LH + H / 2;                       // da un solo genitore
    }
    const meta = gen.get((pa || ma)!)! * LH + H / 2 + GY / 2;
    archi.push(`M${ax},${ay} V${meta} H${cx} V${cy}`);
  }
  let minX = Infinity, maxX = -Infinity, maxY = 0;
  for (const nd of nodi) { minX = Math.min(minX, nd.x); maxX = Math.max(maxX, nd.x); maxY = Math.max(maxY, nd.y); }
  return { nodi, archi, coppie, minX: minX - W / 2 - 30, maxX: maxX + W / 2 + 30, minY: -H / 2 - 30, maxY: maxY + H / 2 + 30, troppi, quante: S.size };
}

export default function Intero({ id, su }: { id: string | null; su: number }) {
  const { grafo: g } = useAlbero();
  const [sel, setSel] = useState<string | null>(null);
  const S_ = Math.max(1, Math.min(10, su || 3));
  const p = id ? g?.get(id) : undefined;
  const d = useMemo(() => (g ? disponiIntero(g, scegliPersone(g, p ? p.id : null, S_), p ? p.id : null) : null), [g, p?.id, S_]);
  const pz = usePanZoom();
  const centra = () => {
    const el = pz.ref.current;
    if (!el || !d) return;
    const w = el.clientWidth, h = el.clientHeight;
    const f = p ? d.nodi.find((n) => n.id === p.id) : null;
    const k = Math.max(0.3, Math.min(1, w / (d.maxX - d.minX), h / (d.maxY - d.minY)));
    if (f) pz.setT({ k, x: w / 2 - f.x * k, y: h / 2 - f.y * k });
    else pz.setT({ k, x: w / 2 - ((d.minX + d.maxX) / 2) * k, y: 40 - d.minY * k });
  };
  useEffect(() => { centra(); setSel(null); }, [id, S_, d?.nodi.length]);
  if (!g || !d) return null;
  if (id && !p) return <p className="ab-vuoto">Persona non trovata.</p>;
  const clic = (n: Nodo) => { if (!pz.mosso.current && n.id) setSel(n.id === sel ? null : n.id); };
  const scelta = sel ? g.get(sel) : null;
  return (
    <div className="ab-vista">
      <SottoNav attiva="intero" id={id} />
      <div className="ab-vista-t">
        <h2 className="ab-h2">{p ? <>La famiglia di <a href={link(`p/${p.id}`)}>{nomeCompleto(p)}</a></> : 'Tutto il paese'}</h2>
        {p && (
          <div className="ab-strumenti">
            <Contatore etichetta="Generazioni sopra" valore={S_} min={1} max={10} onChange={(v) => vai(`intero/${p.id}?su=${v}`, true)} />
          </div>
        )}
      </div>
      <p className="ab-nota">
        {p
          ? <>Si parte dagli antenati di {p.nome} fino a {S_} {S_ === 1 ? 'generazione' : 'generazioni'} sopra e si scende con tutti i loro discendenti: fratelli, zii, cugini, nipoti. </>
          : <>Tutte le {d.quante} persone dell'albero, una generazione per riga. </>}
        Ogni persona compare una volta sola; le coppie sono affiancate e unite da una linea. Trascina per spostarti, tocca una persona per vederla.
      </p>
      {d.troppi && <p className="ab-nota">L'albero è molto grande: ne mostro solo una parte. Riduci le generazioni o parti da un'altra persona.</p>}
      <div className="ab-tela alta" ref={pz.ref}>
        <svg width="100%" height="100%">
          <g transform={`translate(${pz.t.x},${pz.t.y}) scale(${pz.t.k})`}>
            <g className="ab-archi">
              {d.archi.map((a, i) => <path key={'a' + i} d={a} />)}
              {d.coppie.map((a, i) => <path key={'c' + i} d={a} className="coppia" />)}
            </g>
            {d.nodi.map((n) => <NodoSvg key={n.k} n={n} g={g} sel={sel === n.id && !n.centro} onClick={clic} />)}
          </g>
        </svg>
        <ComandiZoom zoom={pz.zoom} centra={centra} />
      </div>
      {scelta && (
        <div className="ab-selezione">
          <CartaPersona p={scelta} g={g} sotto={figlioDi(g, scelta)} />
          <div className="ab-azioni">
            <a className="ab-btn pieno" href={link(`p/${scelta.id}`)}>Apri la scheda</a>
            {scelta.id !== id && <a className="ab-btn" href={link(`intero/${scelta.id}?su=${S_}`)}>Parti da questa persona</a>}
          </div>
        </div>
      )}
      <EsportaPdf scarica={() => pdfAlbero(d, g, p ? `La famiglia di ${nomeCompleto(p)}` : 'Le famiglie di Piedelpoggio')} />
      {p && (
        <Indice etichetta="Altro" voci={[
          { testo: 'Solo antenati e discendenti diretti', href: link(`albero/${p.id}`) },
          { testo: 'Tutto il paese', href: link('intero') },
        ]} />
      )}
    </div>
  );
}

