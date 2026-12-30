// Il disegno di «Tutto il paese», preparato mentre si pubblica il sito (chiamato da astro.config.mjs) e servito come
// file: chi apre la pagina lo scarica invece di calcolarlo per minuti. Se poi l'albero cambia, quel file si vede lo
// stesso come disegno «di prima» mentre il browser prepara quello nuovo (src/components/albero/paese.ts).
// Niente chiavi né account: i dati sono quelli pubblici del sito. Se qualcosa va storto la pubblicazione va avanti.
//   prova in locale:  ALBERO_PRECALCOLO=1 npm run build     (ALBERO_DATI=file.json per non scaricare i dati)

import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const SITO = 'https://piedelpoggio.org';
const FILE = 'data/albero-paese.json';
const LIMITE = Number(process.env.ALBERO_LIMITE) || 9 * 60_000; // oltre, si pubblica senza (Cloudflare ferma le pubblicazioni dopo 20 minuti)
const PROVA = 'Abcdefghijklmnopqrstuvwxyz 0123456789'; // la stessa scritta di prova di disegno.tsx

// ------------------------------------------------------------------ in un thread: un modo di disporre i fratelli

if (!isMainThread && workerData?.disegnoPaese) {
  const { codice, testo, gruppo, misure, modi } = workerData;
  const m = await import(codice);
  m.aggiungiMisure(misure);
  const d = m.disponiIntero(m.grafoDa(testo), new Set(gruppo), null, modi);
  parentPort.postMessage({ ...d, nodi: d.nodi.map(({ p, ...x }) => x) });
}

// ------------------------------------------------------------------ il lavoro

/** Le larghezze delle scritte come le misurerebbe il browser (tabelle di scripts/caratteri-pdf.py). */
async function misuratore() {
  const t = JSON.parse(await readFile(new URL('./larghezze-caratteri.json', import.meta.url), 'utf8'));
  return (testo, classe) => {
    const c = t[classe];
    let w = 0, prima = '';
    for (const x of classe === 'nm' ? testo.toUpperCase() : testo) {
      w += (c.l[x] ?? c.l.n) + (c.k[prima + x] ?? 0);
      prima = x;
    }
    return (w * c.px) / c.em + 1;
  };
}

/** Il codice del disegno (gli stessi file della pagina) in un modulo che Node può eseguire. */
async function codiceDisegno(cartella) {
  const { build } = await import('esbuild');
  const radice = fileURLToPath(new URL('..', import.meta.url));
  const uscita = path.join(cartella, 'disegno.mjs');
  await build({
    stdin: {
      resolveDir: radice,
      loader: 'ts',
      contents: `
        import { Grafo, alberiSeparati, anni } from './src/lib/albero/grafo';
        import { daArray } from './src/lib/albero/tipi';
        import { righeNome, aggiungiMisure } from './src/components/albero/disegno';
        import { disponiIntero, meglioCosto, TUTTI_I_MODI } from './src/components/albero/intero-disegno';
        export { alberiSeparati, anni, righeNome, aggiungiMisure, disponiIntero, meglioCosto, TUTTI_I_MODI };
        export function grafoDa(testo) {
          const j = JSON.parse(testo);
          return new Grafo({ v: j.v, persone: daArray('persone', j.p), unioni: daArray('unioni', j.u), media: daArray('media', j.m), tag: daArray('tag', j.t), decisioni: daArray('decisioni', j.d), unite: j.x || {} });
        }`,
    },
    bundle: true, format: 'esm', platform: 'node', jsx: 'automatic', outfile: uscita, logLevel: 'silent',
    define: { 'process.env.NODE_ENV': '"production"' },
  });
  return uscita;
}

const scarica = async (indirizzo, ms = 30_000) => {
  const r = await fetch(indirizzo, { signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(`${indirizzo}: ${r.status}`);
  return r.text();
};

export async function preparaDisegnoPaese(dist, dire = console.log) {
  const inizio = Date.now();
  const cartella = await mkdtemp(path.join(os.tmpdir(), 'albero-'));
  try {
    const testo = process.env.ALBERO_DATI ? await readFile(process.env.ALBERO_DATI, 'utf8') : await scarica(`${SITO}/api/albero/dati`);
    const uscita = await codiceDisegno(cartella);
    const codice = createHash('sha1').update(await readFile(uscita)).update(await readFile(new URL('./larghezze-caratteri.json', import.meta.url))).digest('hex').slice(0, 12);
    const m = await import(pathToFileURL(uscita).href);
    const g = m.grafoDa(testo);
    const gruppo = m.alberiSeparati(g)[0];
    if (!gruppo || gruppo.length < 150) return;
    const dove = new URL(FILE, dist);
    await mkdir(new URL('./', dove), { recursive: true });

    // se il file già pubblicato è dello stesso albero e dello stesso codice, si riprende quello
    try {
      const gia = await scarica(`${SITO}/${FILE}`);
      const j = JSON.parse(gia);
      if (j.v === g.v && j.n === gruppo.length && j.primo === gruppo[0] && j.codice === codice) {
        await writeFile(dove, gia);
        dire(`disegno del paese: ripreso quello già pubblicato (versione ${g.v})`);
        return;
      }
    } catch { /* non c'è ancora */ }

    // oltre questo numero il calcolo non sta nei tempi della pubblicazione: si usa il disegno fatto sul PC e
    // tenuto in public/data (lo copia Astro). Per rifarlo:  node scripts/disegno-paese-a-mano.mjs
    if (process.env.CF_PAGES && gruppo.length > 6000) { dire(`disegno del paese: ${gruppo.length} persone, si usa quello fatto a mano`); return; }

    const larghezza = await misuratore();
    const misure = new Map();
    const nota = (t, classe) => misure.set(`${classe}|${t}`, larghezza(t, classe));
    for (const classe of ['nm', 'an', 'co']) nota(PROVA, classe);
    for (const id of gruppo) {
      const p = g.get(id);
      for (const t of m.righeNome(p)) nota(t, 'nm');
      const a = m.anni(p, g);
      if (a) nota(a, 'an');
    }
    const firma = ['nm', 'an', 'co'].map((c) => larghezza(PROVA, c).toFixed(2)).join('/');

    // con pochi processori si prova solo «magro», che vince quasi sempre; con abbastanza, tutti e tre insieme
    const modi = os.availableParallelism() >= 4 ? m.TUTTI_I_MODI.map((x) => [x]) : [['magro']];
    const lavori = modi.map((modo) => new Worker(new URL(import.meta.url), { workerData: { disegnoPaese: true, codice: pathToFileURL(uscita).href, testo, gruppo, misure: [...misure], modi: modo } }));
    let scaduto;
    const risultati = await Promise.race([
      Promise.all(lavori.map((w) => new Promise((ok, ko) => { w.once('message', ok); w.once('error', ko); w.once('exit', (n) => n && ko(new Error(`thread uscito con ${n}`))); }))),
      new Promise((_, ko) => { scaduto = setTimeout(() => ko(new Error('ci mette troppo')), LIMITE); }),
    ]).finally(() => { clearTimeout(scaduto); lavori.forEach((w) => w.terminate()); });
    let d = risultati[0];
    for (const x of risultati.slice(1)) if (m.meglioCosto(x.costo, d.costo)) d = x;
    const fuori = JSON.stringify({ v: g.v, n: gruppo.length, primo: gruppo[0], firma, codice, d });
    await writeFile(dove, fuori);
    dire(`disegno del paese: ${gruppo.length} persone, versione ${g.v}, ${(fuori.length / 1e6).toFixed(1)} MB in ${Math.round((Date.now() - inizio) / 1000)} s`);
  } finally {
    await rm(cartella, { recursive: true, force: true });
  }
}
