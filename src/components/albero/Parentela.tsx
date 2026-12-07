// "Come siamo parenti?": due persone, la parentela in parole semplici e il percorso disegnato.

import { useMemo } from 'react';
import type { Persona } from '../../lib/albero/tipi';
import { nomeCompleto } from '../../lib/albero/grafo';
import { parentela, type Relazione } from '../../lib/albero/parentela';
import { useAlbero, vai, link } from './negozio';
import { CartaPersona, ScegliPersona } from './ui';

export default function Parentela({ a, b }: { a?: string; b?: string }) {
  const { grafo: g } = useAlbero();
  const A = a ? g?.get(a) : undefined, B = b ? g?.get(b) : undefined;
  const rel = useMemo(() => (g && A && B ? parentela(g, A.id, B.id) : null), [g, A?.id, B?.id]);
  if (!g) return null;
  const scegli = (lato: 'a' | 'b', p: Persona) => vai(`parentela/${lato === 'a' ? p.id : a || '_'}/${lato === 'b' ? p.id : b || ''}`.replace(/\/$/, ''), true);
  return (
    <div>
      <h2 className="ab-h2">Come siamo parenti?</h2>
      <p className="ab-nota">Scegli due persone: il sito trova gli antenati in comune e ti dice la parentela, anche quando le strade sono più di una.</p>
      <div className="ab-due parentela">
        <div className="ab-campo">
          <span className="ab-lab">Prima persona</span>
          {A ? <div className="ab-cella"><CartaPersona p={A} g={g} /><button className="ab-mini" onClick={() => vai(`parentela/_/${b || ''}`, true)}>Cambia</button></div>
            : <ScegliPersona onScegli={(p) => scegli('a', p)} escludi={B ? [B.id] : []} />}
        </div>
        <div className="ab-campo">
          <span className="ab-lab">Seconda persona</span>
          {B ? <div className="ab-cella"><CartaPersona p={B} g={g} /><button className="ab-mini" onClick={() => vai(`parentela/${a || '_'}`, true)}>Cambia</button></div>
            : <ScegliPersona onScegli={(p) => scegli('b', p)} escludi={A ? [A.id] : []} />}
        </div>
      </div>
      {A && B && (
        <p><button className="ab-btn piccolo" onClick={() => vai(`parentela/${B.id}/${A.id}`, true)}>⇄ Scambia</button></p>
      )}
      {rel && (
        rel.length === 0 ? (
          <div className="ab-risultato"><p className="ab-frase">Nell'albero non c'è (ancora) nessun legame tra {nomeCompleto(A)} e {nomeCompleto(B)}.</p><p className="ab-nota">Forse mancano dei genitori o dei nonni: completando l'albero il legame potrebbe comparire.</p></div>
        ) : (
          <>
            <div className="ab-risultato">
              <p className="ab-frase">{rel[0].frase}.</p>
              {rel[0].grado != null && rel[0].grado > 0 && <p className="ab-grado">Parenti di <b>{rel[0].grado}° grado</b> (come si conta per legge){rel[0].grado > 6 ? ': oltre il 6° grado per la legge non si è più parenti, ma per il paese sì!' : ''}</p>}
              <Percorso g={g} r={rel[0]} />
            </div>
            {rel.length > 1 && (
              <section className="ab-sez">
                <h3 className="ab-h3">Sono parenti anche per {rel.length === 2 ? "un'altra strada" : `altre ${rel.length - 1} strade`}</h3>
                {rel.slice(1, 6).map((r, i) => (
                  <details key={i} className="ab-strada">
                    <summary>{r.frase}{r.grado ? ` — ${r.grado}° grado` : ''}</summary>
                    <Percorso g={g} r={r} />
                  </details>
                ))}
              </section>
            )}
          </>
        )
      )}
    </div>
  );
}

function Percorso({ g, r }: { g: NonNullable<ReturnType<typeof useAlbero>['grafo']>; r: Relazione }) {
  const ps = r.percorso.map((id) => g.get(id)).filter(Boolean) as Persona[];
  if (r.tipo === 'sangue' && r.su > 0 && r.giu > 0) {
    const comune = ps[r.su];
    const sinistra = ps.slice(0, r.su).reverse(); // dall'antenato giù verso A
    const destra = ps.slice(r.su + 1); // dall'antenato giù verso B
    const altri = r.comuni.filter((x) => x !== comune.id).map((x) => g.get(x)).filter(Boolean) as Persona[];
    return (
      <div className="ab-percorso">
        <div className="ab-perc-cima">
          <small>{altri.length ? 'Antenati in comune' : 'Antenato in comune'}</small>
          <div className="ab-perc-coppia">
            <CartaPersona p={comune} g={g} piccola evidenzia />
            {altri.map((x) => <CartaPersona key={x.id} p={x} g={g} piccola evidenzia />)}
          </div>
        </div>
        <div className="ab-perc-rami">
          <div>{sinistra.map((p, i) => <div key={p.id} className="ab-perc-passo"><span aria-hidden="true">↓</span><CartaPersona p={p} g={g} piccola evidenzia={i === sinistra.length - 1} /></div>)}</div>
          <div>{destra.map((p, i) => <div key={p.id} className="ab-perc-passo"><span aria-hidden="true">↓</span><CartaPersona p={p} g={g} piccola evidenzia={i === destra.length - 1} /></div>)}</div>
        </div>
      </div>
    );
  }
  return (
    <div className="ab-percorso lineare">
      {ps.map((p, i) => (
        <div key={p.id + i} className="ab-perc-passo">
          {i > 0 && <span aria-hidden="true">↓</span>}
          <CartaPersona p={p} g={g} piccola evidenzia={i === 0 || i === ps.length - 1} />
        </div>
      ))}
      <p className="ab-nota"><a href={link(`albero/${ps[0]?.id}`)}>Vedi l'albero</a></p>
    </div>
  );
}
