// L'albero di una persona (o di tutto il paese) in una delle sue forme: a rami, a cerchio (Intero) o a ventaglio (solo gli antenati).
// Passando da una all'altra restano le generazioni, chi si è scelto e il punto della pagina.

import { useLayoutEffect, useRef, useState } from 'react';
import { vai, indirizzoAlbero } from './negozio';
import Intero from './Intero';
import Ventaglio from './Ventaglio';

type Props = { id: string | null; su: number | null; giu: number | null; albero: string | null; vedi?: string | null; tutto?: boolean; completo?: boolean; ventaglio?: boolean };

const altezzaTela = () => document.querySelector('.alb .ab-tela')?.getBoundingClientRect().top ?? null;

export default function Albero({ ventaglio = false, ...p }: Props) {
  const { id } = p;
  // chi si è scelto vale per l'albero in cui lo si è scelto
  const [scelta, setScelta] = useState<{ di: string | null; sel: string | null }>({ di: id, sel: null });
  const sel = scelta.di === id ? scelta.sel : null, setSel = (x: string | null) => setScelta({ di: id, sel: x });
  // sopra il ventaglio ci sono meno pulsanti: il disegno resta dov'era sullo schermo, sotto il dito
  const era = useRef<number | null>(null);
  const apriVentaglio = (si: boolean) => { era.current = altezzaTela(); vai(indirizzoAlbero(id!, { ...p, ventaglio: si }), true); };
  useLayoutEffect(() => {
    const prima = era.current, ora = altezzaTela();
    era.current = null;
    if (prima != null && ora != null) window.scrollBy({ top: ora - prima, behavior: 'instant' as ScrollBehavior });
  }, [ventaglio]);
  const comune = { sel, setSel, apriVentaglio: id ? apriVentaglio : undefined };
  return ventaglio && id ? <Ventaglio {...p} {...comune} id={id} /> : <Intero {...p} {...comune} />;
}
