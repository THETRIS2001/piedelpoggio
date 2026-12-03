// Protezione delle operazioni di gestione (caricare ed eliminare documenti, pulire le miniature).
// La password sta solo su Cloudflare, come variabile segreta ADMIN_PASSWORD del progetto Pages:
// il browser la manda nell'intestazione X-Admin-Key e qui la si confronta.
// Se la variabile non c'è, le operazioni restano chiuse per tutti.

function env(locals: any): Record<string, any> {
  return locals?.runtime?.env || locals?.env || locals?.cloudflare?.env || {};
}

async function digest(s: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
}

/** Confronto a tempo costante (sulle impronte, così anche le lunghezze diverse non si notano). */
async function uguali(a: string, b: string): Promise<boolean> {
  const [x, y] = await Promise.all([digest(a), digest(b)]);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

const json = (data: unknown, status: number) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

/** null se la richiesta è autorizzata, altrimenti la risposta di rifiuto da restituire. */
export async function richiediAdmin(request: Request, locals: any): Promise<Response | null> {
  const atteso = String(env(locals).ADMIN_PASSWORD || '');
  if (atteso.length < 8) {
    return json({ error: 'Gestione non attiva: manca la password di gestione su Cloudflare (ADMIN_PASSWORD).', code: 'non-configurata' }, 503);
  }
  const data = request.headers.get('x-admin-key') || '';
  if (!data || !(await uguali(data, atteso))) {
    // un piccolo ritardo rende inutile provare password a raffica
    await new Promise((r) => setTimeout(r, 700));
    return json({ error: 'Password di gestione non corretta.', code: 'non-autorizzato' }, 401);
  }
  return null;
}
