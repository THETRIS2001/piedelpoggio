import type { APIRoute } from 'astro'

export const prerender = false

// Solo immagini di questo sito: un indirizzo esterno trasformerebbe l'API in un ridimensionatore gratuito per chiunque.
function absUrl(req: Request, src: string): string | null {
  if (!/^\/(media|documents|home|images|assets)\//.test(src) || src.includes('..') || src.includes('//')) return null
  return `${new URL(req.url).origin}${src}`
}
const limita = (v: number, min: number, max: number, def: number) => (Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : def)

export const GET: APIRoute = async ({ request }) => {
  try {
    const u = new URL(request.url)
    const src = u.searchParams.get('src') || ''
    if (!src) return new Response('Not found', { status: 404 })
    const w = limita(Number(u.searchParams.get('w') || '500'), 16, 2400, 500)
    const q = limita(Number(u.searchParams.get('q') || '80'), 30, 95, 80)
    const f = ['auto', 'webp', 'avif', 'jpeg', 'png'].includes((u.searchParams.get('f') || 'auto').toLowerCase()) ? (u.searchParams.get('f') || 'auto').toLowerCase() : 'auto'
    const fit = ['scale-down', 'contain', 'cover', 'crop', 'pad'].includes(u.searchParams.get('fit') || '') ? u.searchParams.get('fit') : 'scale-down'
    const originSrc = absUrl(request, src)
    if (!originSrc) return new Response('Not found', { status: 404 })
    const base = new URL(request.url)
    const cfUrl = `${base.origin}/cdn-cgi/image/width=${w},quality=${q},format=${f},fit=${fit}/${originSrc}`
    const res = await fetch(cfUrl, { cache: 'no-store' })
    if (!res.ok) {
      return new Response('Not found', { status: 404 })
    }
    const headers = new Headers()
    headers.set('Cache-Control', 'public, max-age=3600')
    const ct = res.headers.get('content-type') || 'image/jpeg'
    headers.set('Content-Type', ct)
    return new Response(res.body, { status: 200, headers })
  } catch {
    return new Response('Not found', { status: 404 })
  }
}
