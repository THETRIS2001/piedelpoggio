// Avviso per e-mail alla Pro Loco a ogni modifica dell'albero (stessa casella di prenotazioni e foto).
// Non si avvisa per le modifiche fatte da Claude: le riconosce l'intestazione x-albero-claude,
// di cui qui c'è solo l'impronta (il valore resta sul computer di Marco).

import { buildAlberoEmail } from '../../utils/emailTemplates';

const IMPRONTA_CLAUDE = '3899e295ec737de1a71eb37210bbc4c7fa74ba85062841ee535bc2e1508d4cbe';

/** La firma è quella di Claude (programma di Marco): niente e-mail e niente limite di modifiche al minuto. */
export async function daClaude(req: Request): Promise<boolean> {
  const firma = req.headers.get('x-albero-claude');
  if (!firma) return false;
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(firma));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('') === IMPRONTA_CLAUDE;
}

export async function avvisaModifica(db: D1Database, locals: any, req: Request, uid: string) {
  if (await daClaude(req)) return;
  const key: string | undefined = locals?.runtime?.env?.RESEND_API_KEY || import.meta.env.RESEND_API_KEY;
  if (!key) return;
  const p = await db.prepare('SELECT p.quando, p.autore, p.riassunto, p.dispositivo, c.contatto FROM albero_pacchetti p LEFT JOIN albero_contatti c ON c.pacchetto = p.uid WHERE p.uid = ?').bind(uid).first<{ quando: string; autore: string; riassunto: string; dispositivo: string; contatto: string | null }>();
  if (!p) return;
  const quando = new Date(p.quando).toLocaleString('it-IT', { timeZone: 'Europe/Rome', dateStyle: 'long', timeStyle: 'short' });
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: 'Albero genealogico <onboarding@resend.dev>',
      to: ['pro.piedelpoggio@gmail.com'],
      subject: `Albero: ${p.autore} · ${p.riassunto}`.replace(/\s+/g, ' ').slice(0, 150),
      html: buildAlberoEmail({ ...p, quando }),
    }),
  });
  if (!r.ok) console.error('Email albero', r.status, await r.text());
}
