import type { APIRoute } from 'astro';
import {
  createBooking,
  deleteBooking,
  checkBookingConflict,
  getBookingById,
  getPublicBookings,
  normalizePhone,
  toPublic,
} from '../../lib/d1';
import { buildNewBookingEmail, buildCancelBookingEmail } from '../../utils/emailTemplates';

export const prerender = false;

// Le prenotazioni sono pubbliche solo per quel che serve al calendario (giorno, orario, nome mascherato):
// telefono ed email restano nel database e arrivano solo alla Pro Loco per email.
// Per cancellare serve il numero usato per prenotare, verificato qui sul server.

const PHONE_RX = /^(\+39\s?)?((3[0-9]{2}|32[0-9]|33[0-9]|34[0-9]|36[0-9]|37[0-9]|38[0-9]|39[0-9])\s?\d{6,7}|0[1-9]\d{1,3}\s?\d{6,8})$/;
const DATE_RX = /^\d{4}-\d{2}-\d{2}$/;
const HOUR_RX = /^([01]\d|2[0-3]):00$/;
const URL_RX = /https?:|:\/\/|www\./i;
const FIRST_HOUR = 7;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

function getDb(locals: any): D1Database | null {
  const env = locals?.runtime?.env || locals?.env || locals?.cloudflare?.env || {};
  return env?.DB || null;
}

function getEnv(locals: any, key: string): string | undefined {
  return (locals as any)?.runtime?.env?.[key] || (import.meta.env as any)[key];
}

/** Oggi in Italia, come AAAA-MM-GG. */
function todayRome(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

function isRealDate(s: string): boolean {
  if (!DATE_RX.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

const hourOf = (t: string) => (t === '00:00' ? 24 : Number(t.slice(0, 2)));

async function sendMail(locals: any, subject: string, html: string) {
  const key = getEnv(locals, 'RESEND_API_KEY');
  if (!key) return;
  await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: 'Prenotazioni Pro Loco <onboarding@resend.dev>',
      to: ['pro.piedelpoggio@gmail.com'],
      subject,
      html,
    }),
  });
}

export const GET: APIRoute = async ({ request, locals }) => {
  const db = getDb(locals);
  if (!db) return json({ error: 'Prenotazioni non disponibili in questo momento' }, 503);
  try {
    const date = new URL(request.url).searchParams.get('date');
    const bookings = await getPublicBookings(db, date && DATE_RX.test(date) ? date : null);
    return json({ bookings });
  } catch (error) {
    console.error('GET /api/bookings', error);
    return json({ error: 'Impossibile leggere le prenotazioni' }, 500);
  }
};

export const POST: APIRoute = async ({ request, locals }) => {
  const db = getDb(locals);
  if (!db) return json({ error: 'Prenotazioni non disponibili in questo momento' }, 503);

  let body: any;
  try {
    const raw = await request.text();
    if (raw.length > 4000) return json({ error: 'Richiesta troppo grande' }, 413);
    body = JSON.parse(raw);
  } catch {
    return json({ error: 'Richiesta non valida' }, 400);
  }

  const date = String(body?.date || '');
  const start = String(body?.start || '');
  const end = String(body?.end || '');
  const name = String(body?.customerName || '').replace(/\s+/g, ' ').trim();
  const phone = String(body?.customerPhone || '').trim();
  const title = String(body?.title || '').replace(/\s+/g, ' ').trim();
  const email = String(body?.customerEmail || '').trim();

  if (!isRealDate(date)) return json({ error: 'Data non valida' }, 400);
  if (date < todayRome()) return json({ error: 'Non si può prenotare un giorno già passato' }, 400);
  if (!HOUR_RX.test(start) || !(HOUR_RX.test(end) || end === '00:00')) return json({ error: 'Orario non valido: solo ore intere' }, 400);
  if (hourOf(start) < FIRST_HOUR || hourOf(end) <= hourOf(start)) return json({ error: "Orario non valido: l'inizio deve venire prima della fine, dalle 07:00 a mezzanotte" }, 400);
  if (name.length < 2 || name.length > 60 || URL_RX.test(name)) return json({ error: 'Inserisci un nome valido' }, 400);
  if (!PHONE_RX.test(phone)) return json({ error: 'Formato numero non valido (es: 3331234567 o 0612345678)' }, 400);
  if (title.length > 100 || URL_RX.test(title)) return json({ error: 'Descrizione troppo lunga o non valida' }, 400);
  if (email && (email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) return json({ error: 'Email non valida' }, 400);

  try {
    if (await checkBookingConflict(db, date, start, end)) {
      return json({ error: "Orario già occupato: scegli un'altra fascia" }, 409);
    }

    const booking = await createBooking(db, {
      date,
      start,
      end,
      title: title || 'Prenotazione',
      customer_name: name,
      customer_phone: phone,
      customer_email: email || undefined,
    });

    try {
      await sendMail(
        locals,
        `Nuova prenotazione campo: ${booking.date} ${booking.start}–${booking.end}`,
        buildNewBookingEmail({
          customerName: booking.customer_name,
          customerPhone: booking.customer_phone,
          customerEmail: booking.customer_email || undefined,
          date: booking.date,
          start: booking.start,
          end: booking.end,
          title: booking.title || undefined,
        })
      );
    } catch (e) {
      console.error('Email prenotazione', e);
    }

    return json({ booking: toPublic(booking), message: 'Prenotazione creata' }, 201);
  } catch (error) {
    console.error('POST /api/bookings', error);
    return json({ error: 'Errore nel salvataggio della prenotazione' }, 500);
  }
};

export const DELETE: APIRoute = async ({ request, locals }) => {
  const db = getDb(locals);
  if (!db) return json({ error: 'Prenotazioni non disponibili in questo momento' }, 503);

  const id = new URL(request.url).searchParams.get('id') || '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: 'Prenotazione non valida' }, 400);

  let phone = '';
  try {
    const raw = await request.text();
    if (raw.length > 1000) return json({ error: 'Richiesta troppo grande' }, 413);
    phone = String(JSON.parse(raw || '{}')?.phone || '');
  } catch {
    return json({ error: 'Richiesta non valida' }, 400);
  }
  if (!phone.trim()) return json({ error: 'Inserisci il numero di telefono' }, 400);

  try {
    const booking = await getBookingById(db, id);
    if (!booking) return json({ error: 'Prenotazione non trovata' }, 404);

    const atteso = normalizePhone(booking.customer_phone);
    if (!atteso || normalizePhone(phone) !== atteso) {
      // una piccola attesa rende inutile provare numeri a raffica
      await new Promise((r) => setTimeout(r, 800));
      return json({ error: 'Il numero inserito non corrisponde a quello della prenotazione' }, 403);
    }

    await deleteBooking(db, id);

    try {
      await sendMail(
        locals,
        `Cancellazione prenotazione campo: ${booking.date} ${booking.start}–${booking.end}`,
        buildCancelBookingEmail({
          customerName: booking.customer_name,
          customerPhone: booking.customer_phone,
          customerEmail: booking.customer_email || undefined,
          date: booking.date,
          start: booking.start,
          end: booking.end,
          title: booking.title || undefined,
        })
      );
    } catch (e) {
      console.error('Email cancellazione', e);
    }

    return json({ message: 'Prenotazione cancellata' });
  } catch (error) {
    console.error('DELETE /api/bookings', error);
    return json({ error: 'Errore nella cancellazione della prenotazione' }, 500);
  }
};
