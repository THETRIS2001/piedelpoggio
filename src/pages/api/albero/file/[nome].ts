import type { APIRoute } from 'astro';
import { bucketDi } from '../../../../lib/albero/server';

export const prerender = false;

// Le foto e i documenti dell'albero, dal bucket R2. I nomi sono unici e non cambiano mai: cache lunghissima.
export const GET: APIRoute = async ({ params, request, locals }) => {
  const nome = String(params.nome || '');
  if (!/^[a-z0-9]{6,30}(-mini)?\.(jpg|png|webp|pdf)$/.test(nome)) return new Response('Non trovato', { status: 404 });
  const bucket = bucketDi(locals);
  if (!bucket) return new Response('Archivio non disponibile', { status: 503 });
  const obj = await bucket.get(`albero/media/${nome}`);
  if (!obj) return new Response('Non trovato', { status: 404 });
  const h = new Headers();
  h.set('Content-Type', obj.httpMetadata?.contentType || (nome.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'));
  h.set('Cache-Control', 'public, max-age=31536000, immutable');
  h.set('ETag', obj.httpEtag);
  if (new URL(request.url).searchParams.has('scarica')) h.set('Content-Disposition', `attachment; filename="${nome}"`);
  return new Response(obj.body, { headers: h });
};
