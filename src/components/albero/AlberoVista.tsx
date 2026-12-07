// Albero a clessidra interattivo: si trascina col dito o col mouse, si ingrandisce, si tocca una persona.

import { useEffect, useMemo, useState } from 'react';
import { nomeCompleto, figlioDi, generazioniSopra, generazioniSotto } from '../../lib/albero/grafo';
import { useAlbero, link, vai } from './negozio';
import { CartaPersona, usePanZoom, ComandiZoom, Contatore, Indice, EsportaPdf } from './ui';
import { pdfDaSvg } from './pdf';
import { disponi, SvgAlbero, useCaratteri, type Nodo } from './disegno';

export default function AlberoVista({ id, su, giu }: { id: string; su: number; giu: number }) {
  const { grafo: g } = useAlbero();
  const [sel, setSel] = useState<string | null>(null);
  const maxSu = g?.get(id) ? generazioniSopra(g, id) : 0, maxGiu = g?.get(id) ? generazioniSotto(g, id) : 0;
  const S = Math.max(0, Math.min(maxSu, su)), G = Math.max(0, Math.min(maxGiu, giu));
  const caratteri = useCaratteri();
  const d = useMemo(() => (g && g.get(id) ? disponi(g, id, S, G) : null), [g, id, S, G, caratteri]);
  const pz = usePanZoom();
  const centra = () => {
    const el = pz.ref.current;
    if (!el || !d) return;
    const w = el.clientWidth, h = el.clientHeight;
    const k = Math.max(0.35, Math.min(1, w / (d.maxX - d.minX), h / (d.maxY - d.minY)));
    pz.setT({ k, x: w / 2, y: h / 2 + ((d.maxY + d.minY) / 2) * -k });
  };
  useEffect(() => { centra(); setSel(null); }, [id, d?.nodi.length]);
  if (!g) return null;
  const p = g.get(id);
  if (!p || !d) return <p className="ab-vuoto">Persona non trovata.</p>;
  const imposta = (s: number, gg: number) => vai(`albero/${id}?su=${s}&giu=${gg}`, true);
  const clic = (n: Nodo) => {
    if (pz.mosso.current) return;
    if (n.aggiungi) { vai(`nuova?come=${n.aggiungi.come}&di=${n.aggiungi.di}`); return; }
    if (n.centro) { setSel(n.id); return; }
    setSel(n.id === sel ? null : n.id);
  };
  const scelta = sel ? g.get(sel) : null;
  return (
    <div className="ab-vista">
      <div className="ab-vista-t">
        <h2 className="ab-h2">Albero di <a href={link(`p/${p.id}`)}>{nomeCompleto(p)}</a></h2>
        <div className="ab-strumenti">
          <Contatore etichetta="Antenati" valore={S} min={0} max={maxSu} onChange={(v) => imposta(v, G)} />
          <Contatore etichetta="Discendenti" valore={G} min={0} max={maxGiu} onChange={(v) => imposta(S, v)} />
        </div>
      </div>
      <p className="ab-nota">I numeri sono le generazioni da mostrare sopra e sotto. Trascina per spostarti, usa + e − a destra per ingrandire, tocca una persona per vederla. Il simbolo ↺ indica un antenato che compare più volte (parenti sposati tra loro).</p>
      {d.troppi && <p className="ab-nota">L'albero è molto grande: alcune generazioni non sono mostrate. Riduci il numero o parti da un'altra persona.</p>}
      <div className="ab-tela" ref={pz.ref}>
        <svg width="100%" height="100%">
          <g transform={`translate(${pz.t.x},${pz.t.y}) scale(${pz.t.k})`}>
            <SvgAlbero d={d} g={g} sel={sel} onNodo={clic} />
          </g>
        </svg>
        <ComandiZoom zoom={pz.zoom} centra={centra} />
      </div>
      <EsportaPdf scarica={() => pdfDaSvg(pz.ref.current!.querySelector('svg')!, `Antenati e discendenti di ${nomeCompleto(p)}`)} />
      <Indice etichetta="Altro" voci={[
        { testo: 'Albero della famiglia (con fratelli, zii, cugini)', href: link(`intero/${p.id}`) },
        { testo: 'Stampa o salva in PDF', href: link(`stampa/${p.id}?tipo=clessidra&gen=${Math.max(S, G)}`) },
        { testo: 'Antenati a ventaglio', href: link(`ventaglio/${p.id}`) },
      ]} />
      {scelta && (
        <div className="ab-selezione">
          <CartaPersona p={scelta} g={g} sotto={figlioDi(g, scelta)} />
          <div className="ab-azioni">
            <a className="ab-btn pieno" href={link(`p/${scelta.id}`)}>Apri la scheda</a>
            {scelta.id !== id && <a className="ab-btn" href={link(`albero/${scelta.id}?su=${S}&giu=${G}`)}>Metti al centro</a>}
          </div>
        </div>
      )}
    </div>
  );
}
