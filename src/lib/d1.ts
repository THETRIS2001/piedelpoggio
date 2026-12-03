export type Booking = {
  id: string;
  date: string; // YYYY-MM-DD
  start: string; // HH:mm
  end: string;   // HH:mm ("00:00" = mezzanotte, fine giornata)
  title?: string;
  customer_name: string;
  customer_phone: string;
  customer_email?: string;
  created_at: string;
};

/** Quello che chiunque può vedere di una prenotazione: niente telefono, niente email, nome mascherato. */
export type PublicBooking = {
  id: string;
  date: string;
  start: string;
  end: string;
  title: string;
  customer_name: string;
};

// "00:00" come fine vuol dire mezzanotte: nei confronti tra stringhe va trattato come "24:00",
// altrimenti una prenotazione 22:00–00:00 non risulta mai sovrapposta a nulla.
const END_SQL = "CASE WHEN end = '00:00' THEN '24:00' ELSE end END";

export async function getBookings(db: D1Database): Promise<Booking[]> {
  const { results } = await db
    .prepare('SELECT * FROM bookings ORDER BY date ASC, start ASC')
    .all<Booking>();
  return results || [];
}

/** Solo i campi pubblici, già pronti per il calendario. */
export async function getPublicBookings(db: D1Database, date?: string | null): Promise<PublicBooking[]> {
  const sql = date
    ? 'SELECT id, date, start, end, title, customer_name FROM bookings WHERE date = ? ORDER BY start ASC'
    : 'SELECT id, date, start, end, title, customer_name FROM bookings ORDER BY date ASC, start ASC';
  const stmt = date ? db.prepare(sql).bind(date) : db.prepare(sql);
  const { results } = await stmt.all<Booking>();
  return (results || []).map(toPublic);
}

export function maskName(name: string): string {
  const clean = String(name || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  return clean
    .split(' ')
    .map((w) => (w.length <= 2 ? w.charAt(0) + '*' : w.charAt(0) + '*'.repeat(w.length - 2) + w.charAt(w.length - 1)))
    .join(' ');
}

export function toPublic(b: Pick<Booking, 'id' | 'date' | 'start' | 'end' | 'title' | 'customer_name'>): PublicBooking {
  // la descrizione è libera: se contiene il nome di chi ha prenotato, lo si toglie prima di mostrarla
  let title = String(b.title || '');
  const name = String(b.customer_name || '').trim();
  if (name) {
    for (const part of [name, ...name.split(/\s+/)]) {
      if (part.length > 2) title = title.split(part).join('');
    }
  }
  title = title.replace(/^\s*prenotazione\s*/i, '').replace(/\s+/g, ' ').trim();
  return { id: b.id, date: b.date, start: b.start, end: b.end, title, customer_name: maskName(name) };
}

/** Telefono ridotto alle sole cifre, senza prefisso internazionale italiano, per confrontarlo. */
export function normalizePhone(phone: string): string {
  let d = String(phone || '').replace(/\D/g, '');
  if (d.startsWith('0039')) d = d.slice(4);
  else if (d.startsWith('39') && d.length > 10) d = d.slice(2);
  return d;
}

export async function createBooking(db: D1Database, booking: Omit<Booking, 'id' | 'created_at'>): Promise<Booking> {
  const id = crypto.randomUUID();
  const created_at = new Date().toISOString();
  const newBooking: Booking = { ...booking, id, created_at };

  await db
    .prepare(
      `INSERT INTO bookings (id, date, start, end, title, customer_name, customer_phone, customer_email, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      newBooking.id,
      newBooking.date,
      newBooking.start,
      newBooking.end,
      newBooking.title || null,
      newBooking.customer_name,
      newBooking.customer_phone,
      newBooking.customer_email || null,
      newBooking.created_at
    )
    .run();

  return newBooking;
}

export async function deleteBooking(db: D1Database, id: string): Promise<void> {
  await db.prepare('DELETE FROM bookings WHERE id = ?').bind(id).run();
}

export async function getBookingById(db: D1Database, id: string): Promise<Booking | null> {
  const result = await db.prepare('SELECT * FROM bookings WHERE id = ? LIMIT 1').bind(id).first<Booking>();
  return result || null;
}

export async function checkBookingConflict(
  db: D1Database,
  date: string,
  start: string,
  end: string,
  excludeId?: string
): Promise<boolean> {
  // Due intervalli si sovrappongono se B.start < fine richiesta e B.end > inizio richiesto.
  const endReq = end === '00:00' ? '24:00' : end;
  let query = `SELECT count(*) as count FROM bookings WHERE date = ? AND start < ? AND ${END_SQL} > ?`;
  const args: string[] = [date, endReq, start];
  if (excludeId) {
    query += ' AND id != ?';
    args.push(excludeId);
  }
  const result = await db.prepare(query).bind(...args).first<{ count: number }>();
  return (result?.count ?? 0) > 0;
}
