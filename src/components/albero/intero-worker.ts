// Worker: disegna gli alberi grandi in sottofondo, senza bloccare la pagina. Può provare solo alcuni dei modi di
// disposizione (`modi`): la pagina ne mette in lavoro uno per worker e poi tiene il migliore.
// Riceve i dati (solo quando cambiano), le misure delle scritte prese nella pagina e le persone da disegnare.

import { Grafo } from '../../lib/albero/grafo';
import { daArray } from '../../lib/albero/tipi';
import { aggiungiMisure } from './disegno';
import { disponiIntero, type ModoFratelli } from './intero-disegno';

let g: Grafo | null = null;

self.onmessage = (e: MessageEvent) => {
  const { n, v, testo, gruppo, misure, modi, fuoco = null, strada } = e.data as { n: number; v: number; testo: string | null; gruppo: string[]; misure: [string, number][]; modi?: ModoFratelli[]; fuoco?: string | null; strada?: string[] };
  try {
    if (testo) {
      const j = JSON.parse(testo);
      g = new Grafo({ v: j.v, persone: daArray('persone', j.p), unioni: daArray('unioni', j.u), media: daArray('media', j.m), tag: daArray('tag', j.t), decisioni: daArray('decisioni', j.d), unite: j.x || {} });
    }
    if (!g || g.v !== v) throw new Error('Dati non allineati');
    aggiungiMisure(misure);
    // man mano che il disegno avanza si dice a che punto è (la pagina lo mostra con una barra)
    const d = disponiIntero(g, new Set(gruppo), fuoco, modi, strada, (progresso) => (self as unknown as Worker).postMessage({ n, progresso }));
    // le persone non si mandano indietro: la pagina le ha già, le rimette lei
    (self as unknown as Worker).postMessage({ n, d: { ...d, nodi: d.nodi.map(({ p, ...x }) => x) } });
  } catch (err: any) {
    (self as unknown as Worker).postMessage({ n, errore: String(err?.message || err) });
  }
};
