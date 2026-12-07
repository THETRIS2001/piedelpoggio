// L'elenco a rami: ogni capostipite con tutti i suoi discendenti, numerati come si usa in genealogia
// (1, 1.2, 1.2.3: il terzo figlio del secondo figlio del capostipite n. 1).
// Chi discende da due famiglie che si sono unite compare per intero una volta sola; nell'altra c'è un rimando.

import type { Grafo } from '../../lib/albero/grafo';
import { nomeCompleto, perNascita } from '../../lib/albero/grafo';

export type RigaRamo = { id: string; num: string; livello: number; coniugi: string[]; rimando?: string };
export type Ramo = { titolo: string; capo: string; righe: RigaRamo[]; persone: number };

export function costruisciRami(g: Grafo, partenza: string | null): { rami: Ramo[]; sciolti: string[] } {
  const visti = new Map<string, string>();
  const comeConiuge = new Set<string>();
  const scendi = (id: string, num: string, livello: number, righe: RigaRamo[]) => {
    const giàVisto = visti.get(id);
    if (giàVisto) { righe.push({ id, num, livello, coniugi: [], rimando: giàVisto }); return; }
    visti.set(id, num);
    const p = g.get(id)!;
    const coniugi = g.coniugi(p).map((c) => c.coniuge.id);
    coniugi.forEach((c) => comeConiuge.add(c));
    righe.push({ id, num, livello, coniugi });
    const figli: string[] = [];
    for (const f of g.famiglie(p)) for (const c of f.figli) if (!figli.includes(c.id)) figli.push(c.id);
    figli.forEach((c, i) => scendi(c, `${num}.${i + 1}`, livello + 1, righe));
  };
  const nuovoRamo = (capo: string, n: number): Ramo => {
    const righe: RigaRamo[] = [];
    scendi(capo, String(n), 0, righe);
    const p = g.get(capo)!;
    const coniuge = g.coniugi(p)[0]?.coniuge;
    const titolo = coniuge ? `${nomeCompleto(p)} e ${nomeCompleto(coniuge)}` : nomeCompleto(p);
    return { titolo, capo, righe, persone: righe.filter((r) => !r.rimando).length };
  };

  if (partenza && g.get(partenza)) return { rami: [nuovoRamo(partenza, 1)], sciolti: [] };

  // capostipiti: chi non ha genitori nell'albero e non è entrato in famiglia sposando un discendente
  const senzaGenitori = [...g.persone.values()].filter((p) => !g.padre(p) && !g.madre(p)).sort(perNascita);
  const conDiscendenti = (id: string) => g.figli(g.get(id)!).length > 0;
  const rami: Ramo[] = [];
  const sciolti: string[] = [];
  for (const p of senzaGenitori) {
    if (visti.has(p.id) || comeConiuge.has(p.id)) continue;
    const coniugi = g.coniugi(p).map((c) => c.coniuge);
    if (coniugi.some((c) => g.padre(c) || g.madre(c))) continue; // comparirà come coniuge di qualcuno
    // in una coppia di capostipiti, il ramo prende il nome del marito
    if (p.sesso === 'F' && coniugi.some((c) => c.sesso === 'M' && !g.padre(c) && !g.madre(c) && !visti.has(c.id))) continue;
    if (!conDiscendenti(p.id) && !coniugi.length) { sciolti.push(p.id); continue; }
    rami.push(nuovoRamo(p.id, rami.length + 1));
  }
  // chi è rimasto fuori (casi particolari): un ramo a testa
  for (const p of g.persone.values()) {
    if (visti.has(p.id) || comeConiuge.has(p.id) || sciolti.includes(p.id)) continue;
    rami.push(nuovoRamo(p.id, rami.length + 1));
  }
  return { rami, sciolti };
}
