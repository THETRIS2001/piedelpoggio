import { defineMiddleware } from 'astro:middleware';

// Intestazioni di sicurezza per le pagine e le API generate dal server.
// Le pagine statiche le prendono da public/_headers.
export const onRequest = defineMiddleware(async (_context, next) => {
  const response = await next();
  const h = response.headers;
  if (!h.has('X-Content-Type-Options')) h.set('X-Content-Type-Options', 'nosniff');
  if (!h.has('Referrer-Policy')) h.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  // SAMEORIGIN e non DENY: le pagine incorporano i PDF del sito stesso
  if (!h.has('X-Frame-Options')) h.set('X-Frame-Options', 'SAMEORIGIN');
  if (!h.has('Permissions-Policy')) h.set('Permissions-Policy', 'camera=(), microphone=(), payment=(), usb=()');
  return response;
});
