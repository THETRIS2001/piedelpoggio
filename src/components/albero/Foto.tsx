// Foto e documenti (atti di nascita, matrimonio, vecchie foto di gruppo) collegati alle persone.

import { useState } from 'react';
import type { Media, Persona } from '../../lib/albero/tipi';
import { nomeCompleto, type Grafo } from '../../lib/albero/grafo';
import { useAlbero, carica, azione, urlFile, avvisa, erroreAvviso } from './negozio';
import { Modale, ScegliPersona } from './ui';

async function riduci(file: File, max: number, q: number): Promise<{ blob: Blob; w: number; h: number }> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' } as any);
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * s), h = Math.round(bmp.height * s);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bmp, 0, 0, w, h);
  const blob = await new Promise<Blob>((r, e) => c.toBlob((b) => (b ? r(b) : e(new Error('Immagine non leggibile'))), 'image/jpeg', q));
  return { blob, w, h };
}

export function FotoPersona({ p, g }: { p: Persona; g: Grafo }) {
  const lista = g.mediaDi.get(p.id) || [];
  const [carica, setCarica] = useState(false);
  const [aperta, setAperta] = useState<string | null>(null);
  const m = aperta ? g.media.get(aperta) : undefined;
  return (
    <section className="ab-sez">
      <h3 className="ab-h3">Foto e documenti</h3>
      <div className="ab-foto-griglia">
        {lista.map((x) => (
          <button key={x.id} type="button" className="ab-foto" onClick={() => setAperta(x.id)}>
            {x.mime === 'application/pdf' ? <span className="ab-pdf">PDF</span> : <img src={urlFile(x, true)} alt={x.titolo || 'Foto'} loading="lazy" />}
            <span>{x.titolo || (x.tipo === 'documento' ? 'Documento' : 'Foto')}{x.data ? ` · ${x.data}` : ''}</span>
          </button>
        ))}
        <button type="button" className="ab-foto ab-foto-agg" onClick={() => setCarica(true)}>
          <span className="ab-foto-vuota" aria-hidden="true">+</span>
          <span>Aggiungi foto o documento</span>
        </button>
      </div>
      {carica && <CaricaFoto persone={[p.id]} onChiudi={() => setCarica(false)} />}
      {m && <Visore m={m} g={g} onChiudi={() => setAperta(null)} />}
    </section>
  );
}

export function CaricaFoto({ persone: iniziali, onChiudi }: { persone: string[]; onChiudi: () => void }) {
  const { grafo: g } = useAlbero();
  const [file, setFile] = useState<File | null>(null);
  const [anteprima, setAnteprima] = useState('');
  const [tipo, setTipo] = useState<'foto' | 'documento'>('foto');
  const [titolo, setTitolo] = useState('');
  const [data, setData] = useState('');
  const [persone, setPersone] = useState<string[]>(iniziali);
  const [principale, setPrincipale] = useState(false);
  const [stato, setStato] = useState('');
  if (!g) return null;
  const primo = g.get(persone[0]);
  const scegli = (f: File | null) => {
    setFile(f);
    if (anteprima) URL.revokeObjectURL(anteprima);
    setAnteprima(f && f.type.startsWith('image/') ? URL.createObjectURL(f) : '');
    if (f && f.type === 'application/pdf') setTipo('documento');
  };
  const invia = async () => {
    if (!file) return;
    try {
      const fd = new FormData();
      if (file.type === 'application/pdf') {
        if (file.size > 15 * 1024 * 1024) throw new Error('Il PDF è troppo grande (massimo 15 MB).');
        fd.set('file', file, 'documento.pdf');
      } else {
        setStato('Preparo l\'immagine…');
        const grande = await riduci(file, tipo === 'documento' ? 2800 : 1800, tipo === 'documento' ? 0.88 : 0.84);
        const mini = await riduci(file, 420, 0.8);
        fd.set('file', new File([grande.blob], 'foto.jpg', { type: 'image/jpeg' }));
        fd.set('miniatura', new File([mini.blob], 'mini.jpg', { type: 'image/jpeg' }));
        fd.set('larghezza', String(grande.w));
        fd.set('altezza', String(grande.h));
      }
      fd.set('tipo', tipo);
      fd.set('titolo', titolo);
      fd.set('data', data);
      fd.set('persone', JSON.stringify(persone));
      if (principale) fd.set('ritratto', '1');
      setStato('Sto caricando…');
      const r = await carica(fd);
      avvisa({ testo: r.riassunto || 'Caricata', annulla: r.uid || undefined });
      onChiudi();
    } catch (e) {
      setStato('');
      erroreAvviso(e);
    }
  };
  return (
    <Modale titolo="Aggiungi foto o documento" onChiudi={onChiudi} larga>
      <div className="ab-campo">
        <label className="ab-file">
          <input type="file" accept="image/*,application/pdf" onChange={(e) => scegli(e.target.files?.[0] || null)} />
          <span className="ab-btn pieno grande">{file ? 'Cambia file' : 'Scegli la foto o scattala'}</span>
        </label>
        {file && <p className="ab-nota">{file.name} · {(file.size / 1024 / 1024).toFixed(1)} MB</p>}
        {anteprima && <img className="ab-anteprima" src={anteprima} alt="Anteprima" />}
      </div>
      <div className="ab-campo">
        <span className="ab-lab">Che cos'è?</span>
        <div className="ab-scelte">
          <button type="button" className={tipo === 'foto' ? 'on' : ''} onClick={() => setTipo('foto')}>Una foto</button>
          <button type="button" className={tipo === 'documento' ? 'on' : ''} onClick={() => setTipo('documento')}>Un documento / atto</button>
        </div>
      </div>
      <label className="ab-campo"><span className="ab-lab">Descrizione breve (facoltativa)</span>
        <input className="ab-input" value={titolo} onChange={(e) => setTitolo(e.target.value)} placeholder={tipo === 'foto' ? 'es. Matrimonio di Pietro e Maria' : 'es. Atto di battesimo'} />
      </label>
      <label className="ab-campo"><span className="ab-lab">Quando (anche approssimativo)</span>
        <input className="ab-input" value={data} onChange={(e) => setData(e.target.value)} placeholder="es. 1950 circa" />
      </label>
      <div className="ab-campo">
        <span className="ab-lab">Chi c'è (o a chi si riferisce)?</span>
        <div className="ab-chips">
          {persone.map((id) => {
            const p = g.get(id);
            return p ? <span key={id} className="ab-chip">{nomeCompleto(p)} <button type="button" onClick={() => setPersone(persone.filter((x) => x !== id))} aria-label={`Togli ${nomeCompleto(p)}`}>✕</button></span> : null;
          })}
        </div>
        <ScegliPersona onScegli={(p) => setPersone([...new Set([...persone, p.id])])} escludi={persone} segnaposto="Aggiungi un'altra persona…" />
      </div>
      {primo && tipo === 'foto' && (
        <label className="ab-spunta"><input type="checkbox" checked={principale} onChange={(e) => setPrincipale(e.target.checked)} /> Usala come foto principale di {nomeCompleto(primo)}</label>
      )}
      <div className="ab-azioni">
        <button type="button" className="ab-btn pieno grande" disabled={!file || !!stato} onClick={invia}>{stato || 'Carica'}</button>
        <button type="button" className="ab-btn" onClick={onChiudi}>Annulla</button>
      </div>
    </Modale>
  );
}

export function Visore({ m, g, onChiudi }: { m: Media; g: Grafo; onChiudi: () => void }) {
  const persone = (g.personeInMedia.get(m.id) || []).map((id) => g.get(id)).filter(Boolean) as Persona[];
  const [modifica, setModifica] = useState(false);
  const [titolo, setTitolo] = useState(m.titolo);
  const [data, setData] = useState(m.data);
  const [descr, setDescr] = useState(m.descrizione);
  const fai = async (corpo: any) => { try { await azione(corpo); } catch (e) { erroreAvviso(e); } };
  return (
    <Modale titolo={m.titolo || (m.tipo === 'documento' ? 'Documento' : 'Foto')} onChiudi={onChiudi} larga>
      <div className="ab-visore">
        {m.mime === 'application/pdf'
          ? <p><a className="ab-btn pieno grande" href={urlFile(m)} target="_blank" rel="noopener">Apri il PDF</a></p>
          : <a href={urlFile(m)} target="_blank" rel="noopener"><img src={urlFile(m)} alt={m.titolo || 'Foto'} /></a>}
      </div>
      {modifica ? (
        <div>
          <label className="ab-campo"><span className="ab-lab">Descrizione breve</span><input className="ab-input" value={titolo} onChange={(e) => setTitolo(e.target.value)} /></label>
          <label className="ab-campo"><span className="ab-lab">Quando</span><input className="ab-input" value={data} onChange={(e) => setData(e.target.value)} /></label>
          <label className="ab-campo"><span className="ab-lab">Racconto / note</span><textarea className="ab-input" rows={3} value={descr} onChange={(e) => setDescr(e.target.value)} /></label>
          <div className="ab-azioni">
            <button className="ab-btn pieno" onClick={async () => { await fai({ tipo: 'media.modifica', id: m.id, dati: { titolo, data, descrizione: descr } }); setModifica(false); }}>Salva</button>
            <button className="ab-btn" onClick={() => setModifica(false)}>Annulla</button>
          </div>
        </div>
      ) : (
        <>
          {(m.data || m.descrizione) && <p>{m.data && <b>{m.data}. </b>}{m.descrizione}</p>}
          <div className="ab-campo">
            <span className="ab-lab">Persone</span>
            <div className="ab-chips">
              {persone.map((p) => (
                <span key={p.id} className="ab-chip">
                  <a href={`#/p/${p.id}`} onClick={onChiudi}>{nomeCompleto(p)}</a>
                  {m.tipo === 'foto' && p.foto_id !== m.id && <button type="button" title="Usa come foto principale" onClick={() => fai({ tipo: 'persona.ritratto', id: p.id, media: m.id })}>★ principale</button>}
                  <button type="button" onClick={() => fai({ tipo: 'media.persona', media: m.id, persona: p.id, togli: true })} aria-label={`Togli ${nomeCompleto(p)} dalla foto`}>✕</button>
                </span>
              ))}
            </div>
            <ScegliPersona onScegli={(p) => fai({ tipo: 'media.persona', media: m.id, persona: p.id })} escludi={persone.map((p) => p.id)} segnaposto="Aggiungi chi c'è nella foto…" />
          </div>
          <div className="ab-azioni">
            <button className="ab-btn" onClick={() => setModifica(true)}>Modifica descrizione</button>
            <a className="ab-btn" href={`${urlFile(m)}?scarica=1`}>Scarica</a>
            <button className="ab-btn rosso" onClick={async () => { if (confirm('Togliere questa foto dall\'albero? L\'amministratore potrà sempre rimetterla.')) { await fai({ tipo: 'media.elimina', id: m.id }); onChiudi(); } }}>Togli foto</button>
          </div>
        </>
      )}
    </Modale>
  );
}
