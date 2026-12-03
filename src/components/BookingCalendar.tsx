import * as React from 'react';
import { useEffect, useMemo, useState } from 'react';
import { formatDate, removeSecondsFromTime } from '../utils/date';

type Booking = {
  id: string;
  date: string; // YYYY-MM-DD
  start: string; // HH:mm
  end: string;   // HH:mm
  title?: string;
  customer_name: string;
  customer_phone: string;
  customer_email?: string;
  created_at: string;
};

type BookingFormData = {
  customerName: string;
  customerPhone: string;
  title: string;
};

const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];

// Funzione per mascherare il nome con asterischi
function maskCustomerName(name: string): string {
  if (!name || name.length <= 2) return name;

  const words = name.trim().split(' ');
  return words.map(word => {
    if (word.length <= 2) return word;
    return word.charAt(0) + '*'.repeat(word.length - 2) + word.charAt(word.length - 1);
  }).join(' ');
}

function toDateKey(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function minutesFromTime(t: string) {
  if (!t) return 0; // Handle empty string
  const [hh, mm] = t.split(':').map(Number);
  // Gestisce mezzanotte (00:00) come fine giornata (1440 minuti)
  if (hh === 0 && mm === 0) {
    return 24 * 60; // 1440 minuti = mezzanotte del giorno successivo
  }
  return hh * 60 + mm;
}

function rangesOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number) {
  return aStart < bEnd && bStart < aEnd;
}

const WORK_START = 7 * 60; // 07:00
const WORK_END = 24 * 60;  // 24:00 (mezzanotte)
const STEP = 60; // 60 minuti (solo ore intere)

const generateSlots = () => {
  const slots: string[] = [];
  for (let m = WORK_START; m <= WORK_END; m += STEP) {
    const hh = String(Math.floor(m / 60)).padStart(2, '0');
    const mm = String(m % 60).padStart(2, '0');
    // Gestisce mezzanotte come 00:00 invece di 24:00
    if (m === WORK_END) {
      slots.push('00:00');
    } else {
      slots.push(`${hh}:${mm}`);
    }
  }
  return slots;
};

const slots = generateSlots();

const MESI = ['Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'];
const Freccia: React.FC<{ d: string }> = ({ d }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>
);

const CalendarHeader: React.FC<{ month: number; year: number; onPrev: () => void; onNext: () => void; onToday: () => void; }>
  = ({ month, year, onPrev, onNext, onToday }) => (
    <div className="bk-head">
      <h2 className="bk-mese"><span>{MESI[month]}</span> {year}</h2>
      <div className="bk-nav">
        <button type="button" onClick={onToday} className="bk-oggi">Oggi</button>
        <button type="button" aria-label="Mese precedente" className="bk-freccia" onClick={onPrev}><Freccia d="M19 12H5M11 6l-6 6 6 6" /></button>
        <button type="button" aria-label="Mese successivo" className="bk-freccia" onClick={onNext}><Freccia d="M5 12h14M13 6l6 6-6 6" /></button>
      </div>
    </div>
  );

const BookingCalendar: React.FC = () => {
  const [isClient, setIsClient] = useState(false);
  const now = new Date();

  const [visibleMonth, setVisibleMonth] = useState(now.getMonth());
  const [visibleYear, setVisibleYear] = useState(now.getFullYear());
  const [selectedDate, setSelectedDate] = useState<string>(toDateKey(now));

  useEffect(() => {
    setIsClient(true);
    // Aggiorniamo selectedDate solo se necessario, ma lasciamo un valore iniziale sensato per il SSR
  }, []);

  const [bookings, setBookings] = useState<Booking[]>([]);
  const [startTime, setStartTime] = useState<string>('');
  const [endTime, setEndTime] = useState<string>('');

  const [showBookingForm, setShowBookingForm] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [showCancelDialog, setShowCancelDialog] = useState<{ bookingId: string; booking: Booking } | null>(null);
  const [cancelPhone, setCancelPhone] = useState('');
  const [cancelError, setCancelError] = useState<string>('');
  const [formData, setFormData] = useState<BookingFormData>({
    customerName: '',
    customerPhone: '',
    title: ''
  });
  const [formErrors, setFormErrors] = useState<{ name?: string; phone?: string }>({});

  // Removed aggressive client-only check to allow SSR rendering
  // if (!isClient) return null;

  // Fetch dati prenotazioni
  const loadBookings = async () => {
    try {
      const res = await fetch('/api/bookings', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data?.bookings)) {
        setBookings(data.bookings);
      }
    } catch (e) {
      console.error('Errore nel caricamento delle prenotazioni:', e);
    }
  };

  useEffect(() => {
    loadBookings();
    const id = setInterval(loadBookings, 30000); // Aggiorna ogni 30 secondi
    return () => clearInterval(id);
  }, []);

  const handleSelectStart = (slotTime: string) => {
    if (slotTime === '00:00') return;
    setStartTime(slotTime);
    setEndTime('');
  };
  const handleSelectEnd = (end: string) => {
    setEndTime(end);
  };

  useEffect(() => {
    setStartTime('');
    setEndTime('');
  }, [selectedDate]);

  // Mostra messaggio temporaneo
  const showMessage = (type: 'success' | 'error', text: string) => {
    setMessage({ type, text });
    setTimeout(() => setMessage(null), 5000);
  };

  const daysMatrix = useMemo(() => {
    const firstOfMonth = new Date(visibleYear, visibleMonth, 1);
    const lastOfMonth = new Date(visibleYear, visibleMonth + 1, 0);
    // Allineare a settimana che inizia di lunedì
    const offset = (firstOfMonth.getDay() + 6) % 7; // 0 lunedì
    const totalDays = lastOfMonth.getDate();

    const cells: (Date | null)[] = [];
    for (let i = 0; i < offset; i++) cells.push(null);
    for (let d = 1; d <= totalDays; d++) cells.push(new Date(visibleYear, visibleMonth, d));
    while (cells.length % 7 !== 0) cells.push(null);

    const weeks: (Date | null)[][] = [];
    for (let i = 0; i < cells.length; i += 7) {
      weeks.push(cells.slice(i, i + 7));
    }
    return weeks;
  }, [visibleMonth, visibleYear]);

  const bookingsByDate = useMemo(() => {
    const map = new Map<string, Booking[]>();
    bookings.forEach(b => {
      const arr = map.get(b.date) || [];
      arr.push(b);
      map.set(b.date, arr);
    });
    return map;
  }, [bookings]);

  const occupiedForDate = useMemo(() => bookingsByDate.get(selectedDate) || [], [bookingsByDate, selectedDate]);

  const isSlotBusy = (dateKey: string, slotStart: string, slotEnd: string) => {
    const s = minutesFromTime(slotStart);
    const e = minutesFromTime(slotEnd);
    const list = bookingsByDate.get(dateKey) || [];
    return list.some(b => rangesOverlap(s, e, minutesFromTime(b.start), minutesFromTime(b.end)));
  };

  const canBookSlot = () => {
    if (!startTime || !endTime) return false;
    const selectedDateObj = new Date(selectedDate);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    selectedDateObj.setHours(0, 0, 0, 0);
    if (selectedDateObj < today) return false;
    const sMin = minutesFromTime(startTime);
    const eMin = minutesFromTime(endTime);
    if (eMin <= sMin || eMin > WORK_END) return false;
    return !isSlotBusy(selectedDate, startTime, endTime);
  };

  const startOptions = useMemo(() => {
    const d = new Date(selectedDate);
    d.setHours(0, 0, 0, 0);
    const t = new Date();
    t.setHours(0, 0, 0, 0);
    if (d < t) return [] as string[];
    const opts: string[] = [];
    for (let m = WORK_START; m < WORK_END; m += STEP) {
      const sh = String(Math.floor(m / 60)).padStart(2, '0');
      const sm = String(m % 60).padStart(2, '0');
      const sStr = `${sh}:${sm}`;
      const firstEndMin = m + STEP;
      const eh = String(Math.floor(firstEndMin / 60)).padStart(2, '0');
      const em = String(firstEndMin % 60).padStart(2, '0');
      const firstEndStr = firstEndMin === WORK_END ? '00:00' : `${eh}:${em}`;
      if (!isSlotBusy(selectedDate, sStr, firstEndStr)) {
        opts.push(sStr);
      }
    }
    return opts;
  }, [selectedDate, bookingsByDate]);

  const endOptions = useMemo(() => {
    if (!startTime) return [] as string[];
    const sMin = minutesFromTime(startTime);
    const opts: string[] = [];
    for (let endMin = sMin + STEP; endMin <= WORK_END; endMin += STEP) {
      const hh = String(Math.floor(endMin / 60)).padStart(2, '0');
      const mm = String(endMin % 60).padStart(2, '0');
      const eStr = endMin === WORK_END ? '00:00' : `${hh}:${mm}`;
      if (isSlotBusy(selectedDate, startTime, eStr)) break;
      opts.push(eStr);
    }
    return opts;
  }, [startTime, selectedDate, bookingsByDate]);

  const handleBooking = async () => {
    if (!canBookSlot()) {
      showMessage('error', 'Slot non disponibile per la prenotazione');
      return;
    }

    setFormErrors({});
    if (!formData.customerName.trim() || !formData.customerPhone.trim()) {
      const errs: { name?: string; phone?: string } = {};
      if (!formData.customerName.trim()) errs.name = 'Inserisci il nome';
      if (!formData.customerPhone.trim()) errs.phone = 'Inserisci il numero di telefono';
      setFormErrors(errs);
      showMessage('error', 'Controlla i campi evidenziati');
      return;
    }

    // Validazione numero di telefono (formato italiano)
    const phoneRegex = /^(\+39\s?)?((3[0-9]{2}|32[0-9]|33[0-9]|34[0-9]|36[0-9]|37[0-9]|38[0-9]|39[0-9])\s?\d{6,7}|0[1-9]\d{1,3}\s?\d{6,8})$/;
    if (!phoneRegex.test(formData.customerPhone.trim())) {
      setFormErrors({ phone: 'Formato numero non valido (es: 3331234567 o 0612345678)' });
      showMessage('error', 'Controlla i campi evidenziati');
      return;
    }

    setIsLoading(true);
    try {
      const response = await fetch('/api/bookings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          date: selectedDate,
          start: startTime,
          end: endTime,
          title: formData.title.trim(),
          customerName: formData.customerName.trim(),
          customerPhone: formData.customerPhone.trim(),
        }),
      });

      const result = await response.json();

      if (response.ok) {
        showMessage('success', 'Prenotazione creata con successo!');
        setShowBookingForm(false);
        setFormData({ customerName: '', customerPhone: '', title: '' });
        await loadBookings(); // Ricarica le prenotazioni
      } else {
        // NON chiudere la modale, così l'utente rimane nel contesto e vede l'errore
        // setShowBookingForm(false); <-- RIMOSSO

        const errorMsg = result.error || 'Errore nella creazione della prenotazione';

        // Mostriamo l'errore sia nel toast che (opzionalmente) dentro il form se volessimo
        // Per ora usiamo il meccanismo showMessage esistente ma assicuriamoci che sia ben visibile
        showMessage('error', errorMsg);

        // Se è un errore 500, logghiamo per debug
        if (response.status === 500) {
          console.error('Server error during booking:', result);
          // Opzionale: rendere il messaggio più esplicito per l'utente
          showMessage('error', 'Errore del server. Riprova più tardi o contatta l\'assistenza.');
        }
      }
    } catch (error) {
      // Anche qui NON chiudiamo la modale
      // setShowBookingForm(false); <-- RIMOSSO
      console.error('Network error:', error);
      showMessage('error', 'Errore di connessione. Controlla la tua rete e riprova.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleCancelBooking = async (bookingId: string) => {
    const booking = bookings.find(b => b.id === bookingId);
    if (!booking) return;

    setShowCancelDialog({ bookingId, booking });
    setCancelPhone('');
    setCancelError('');
  };

  const confirmCancelBooking = async () => {
    if (!showCancelDialog) return;

    // Reset error
    setCancelError('');

    // Validazione campo vuoto
    if (!cancelPhone.trim()) {
      setCancelError('Inserisci il numero di telefono');
      return;
    }

    // Validazione formato numero di telefono
    const phoneRegex = /^(\+39\s?)?((3[0-9]{2}|32[0-9]|33[0-9]|34[0-9]|36[0-9]|37[0-9]|38[0-9]|39[0-9])\s?\d{6,7}|0[1-9]\d{1,3}\s?\d{6,8})$/;
    if (!phoneRegex.test(cancelPhone.trim())) {
      setCancelError('Formato numero di telefono non valido (es: 3331234567 o 0612345678)');
      return;
    }

    // Verifica che il telefono corrisponda a quello della prenotazione
    if (cancelPhone.trim() !== showCancelDialog.booking.customer_phone) {
      setCancelError('NUMERO SBAGLIATO: Il telefono inserito non corrisponde a quello della prenotazione');
      return;
    }

    setIsLoading(true);
    try {
      const response = await fetch(`/api/bookings?id=${showCancelDialog.bookingId}`, {
        method: 'DELETE',
      });

      const result = await response.json();

      if (response.ok) {
        showMessage('success', 'Prenotazione cancellata con successo!');
        setShowCancelDialog(null);
        setCancelPhone('');
        setCancelError('');
        await loadBookings(); // Ricarica le prenotazioni
      } else {
        setCancelError(result.error || 'Errore nella cancellazione della prenotazione');
      }
    } catch (error) {
      setCancelError('Errore di connessione');
    } finally {
      setIsLoading(false);
    }
  };

  // con una finestra aperta la pagina sotto non scorre
  const finestra = showBookingForm || !!showCancelDialog;
  useEffect(() => {
    if (!finestra) return;
    (window as any).pdp?.lock(true);
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setShowBookingForm(false);
      setShowCancelDialog(null);
      setCancelPhone('');
      setCancelError('');
    };
    addEventListener('keydown', esc);
    return () => {
      (window as any).pdp?.lock(false);
      removeEventListener('keydown', esc);
    };
  }, [finestra]);

  const handlePrev = () => {
    const d = new Date(visibleYear, visibleMonth - 1, 1);
    setVisibleMonth(d.getMonth());
    setVisibleYear(d.getFullYear());
  };
  const handleNext = () => {
    const d = new Date(visibleYear, visibleMonth + 1, 1);
    setVisibleMonth(d.getMonth());
    setVisibleYear(d.getFullYear());
  };
  const handleToday = () => {
    const d = new Date();
    setVisibleMonth(d.getMonth());
    setVisibleYear(d.getFullYear());
    setSelectedDate(toDateKey(d));
  };



  const dataLunga = (d: string) => new Date(d).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const oggiKey = toDateKey(new Date());

  return (
    <div className="bk">
      {/* messaggio di stato */}
      {message && !finestra && (
        <p className={`bk-msg ${message.type === 'success' ? 'ok' : 'err'}`} role="status">{message.text}</p>
      )}

      <div className="bk-grid">
        <div className="bk-cal">
          <CalendarHeader month={visibleMonth} year={visibleYear} onPrev={handlePrev} onNext={handleNext} onToday={handleToday} />

          <div className="bk-sett" aria-hidden="true">
            {WEEKDAYS.map((w) => <span key={w}>{w}</span>)}
          </div>

          <div role="grid" aria-label="Calendario prenotazioni" className="bk-giorni">
            {daysMatrix.map((week, wi) => (
              <React.Fragment key={wi}>
                {week.map((day, di) => {
                  if (!day) return <div key={`${wi}-${di}`} className="bk-g vuoto" />;
                  const key = toDateKey(day);
                  const isSelected = key === selectedDate;
                  const lista = bookingsByDate.get(key) || [];
                  const count = lista.length;
                  const isToday = key === oggiKey;
                  // giorno già passato
                  const today = new Date();
                  today.setHours(0, 0, 0, 0);
                  const dayDate = new Date(day);
                  dayDate.setHours(0, 0, 0, 0);
                  const isPastDay = dayDate < today;
                  const cls = ['bk-g', isPastDay && 'passato', count > 0 && 'pieno', isSelected && 'scelto', isToday && 'oggi'].filter(Boolean).join(' ');
                  return (
                    <button
                      key={key}
                      type="button"
                      role="gridcell"
                      aria-selected={isSelected}
                      aria-label={`${dataLunga(key)}${count ? `, ${count} prenotazion${count > 1 ? 'i' : 'e'}` : ''}`}
                      onClick={() => !isPastDay && setSelectedDate(key)}
                      disabled={isPastDay}
                      className={cls}
                    >
                      <span className="bk-n">{day.getDate()}</span>
                      {count > 0 && (
                        <span className="bk-pren">
                          <span className="bk-ora">{removeSecondsFromTime(lista[0].start)}–{removeSecondsFromTime(lista[0].end)}</span>
                          {count > 1 && <span className="bk-altre">+{count - 1} altr{count > 2 ? 'e' : 'o'}</span>}
                        </span>
                      )}
                    </button>
                  );
                })}
              </React.Fragment>
            ))}
          </div>
          <p className="bk-leg" aria-hidden="true"><span className="l-lib">Libero</span><span className="l-pren">Con prenotazioni</span><span className="l-sc">Scelto</span></p>
        </div>

        <div className="bk-side">
          <div className="bk-det">
            <h3 className="bk-h">Dettagli prenotazione</h3>
            <div className="bk-campi">
              <label className="bk-campo">
                <span>Giorno</span>
                <input
                  type="date"
                  min={toDateKey(new Date())}
                  value={selectedDate}
                  onChange={(e) => {
                    const newDate = e.target.value;
                    if (newDate) {
                      setSelectedDate(newDate);
                      const parts = newDate.split('-');
                      if (parts.length === 3) {
                        setVisibleMonth(parseInt(parts[1], 10) - 1);
                        setVisibleYear(parseInt(parts[0], 10));
                      }
                    }
                  }}
                  onClick={(e) => (e.target as HTMLInputElement).showPicker && (e.target as HTMLInputElement).showPicker()}
                />
              </label>
              <label className="bk-campo">
                <span>Ora di inizio</span>
                <select value={startTime} onChange={(e) => handleSelectStart(e.target.value)}>
                  <option value="">Seleziona</option>
                  {startOptions.map((s) => <option key={`s-${s}`} value={s}>{removeSecondsFromTime(s)}</option>)}
                </select>
              </label>
              <label className="bk-campo">
                <span>Ora di fine</span>
                <select value={endTime} onChange={(e) => handleSelectEnd(e.target.value)} disabled={!startTime || endOptions.length === 0}>
                  <option value="">Seleziona</option>
                  {endOptions.map((e) => <option key={`e-${e}`} value={e}>{removeSecondsFromTime(e)}</option>)}
                </select>
              </label>
            </div>
            {canBookSlot() ? (
              <button type="button" onClick={() => setShowBookingForm(true)} disabled={isLoading} className="go wide bk-prenota">
                {isLoading ? 'Caricamento...' : 'Prenota questo intervallo'}
              </button>
            ) : (
              <p className="bk-attesa">Seleziona inizio e fine</p>
            )}
          </div>

          <div className="bk-giorno">
            <h4 className="bk-h">Prenotazioni del giorno <small>{dataLunga(selectedDate)}</small></h4>
            {occupiedForDate.length === 0 ? (
              <p className="bk-nessuna">Nessuna prenotazione presente.</p>
            ) : (
              <ul className="bk-lista">
                {occupiedForDate.map((b, i) => {
                  const masked = maskCustomerName(b.customer_name);
                  const titleRaw = b.title || '';
                  const titleSanitized = titleRaw && b.customer_name ? titleRaw.split(b.customer_name).join(masked) : titleRaw;
                  let cleanedTitle = titleSanitized ? titleSanitized.split(masked).join('').trim() : '';
                  if (cleanedTitle.toLowerCase().startsWith('prenotazione')) {
                    cleanedTitle = cleanedTitle.replace(/^prenotazione\s*/i, '').trim();
                  }
                  return (
                    <li key={i}>
                      <b className="bk-li-ora">{removeSecondsFromTime(b.start)} – {removeSecondsFromTime(b.end)}</b>
                      <span className="bk-li-chi">{masked}{cleanedTitle && <em>{cleanedTitle}</em>}</span>
                      <button
                        type="button"
                        onClick={() => handleCancelBooking(b.id)}
                        disabled={isLoading}
                        className="bk-cestino"
                        aria-label="Cancella prenotazione"
                        title="Cancella prenotazione"
                      >
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 11v6M14 11v6M6.5 7l1 12.5a1.5 1.5 0 0 0 1.5 1.5h6a1.5 1.5 0 0 0 1.5-1.5L17.5 7M9.5 7V4.5h5V7" /></svg>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* finestra: i dati di chi prenota */}
      {showBookingForm && (
        <div className="bk-modal" role="dialog" aria-modal="true" aria-labelledby="bk-f-t">
          <div className="bk-modal-bg" onClick={() => setShowBookingForm(false)} />
          <div className="bk-box">
            <button type="button" className="bk-x" aria-label="Chiudi" onClick={() => setShowBookingForm(false)}><Freccia d="M6 6l12 12M18 6 6 18" /></button>
            <p className="bk-k" id="bk-f-t">Riepilogo Prenotazione</p>
            <p className="bk-riep"><span className="bk-cap">{dataLunga(selectedDate)}</span><b>{removeSecondsFromTime(startTime)} - {removeSecondsFromTime(endTime)}</b></p>

            {message && message.type === 'error' && <p className="bk-msg err" role="alert">{message.text}</p>}

            <div className="bk-form">
              <label className={`bk-campo ${formErrors.name ? 'bad' : ''}`}>
                <span>Nome <em>*</em></span>
                <input type="text" value={formData.customerName} placeholder="Il tuo nome" autoComplete="name"
                  onChange={(e) => { setFormData({ ...formData, customerName: e.target.value }); if (formErrors.name) setFormErrors({ ...formErrors, name: undefined }); }} />
                {formErrors.name && <small className="bk-err">{formErrors.name}</small>}
              </label>
              <label className={`bk-campo ${formErrors.phone ? 'bad' : ''}`}>
                <span>Telefono <em>*</em></span>
                <input type="tel" value={formData.customerPhone} placeholder="Il tuo numero di telefono" autoComplete="tel"
                  onChange={(e) => { setFormData({ ...formData, customerPhone: e.target.value }); if (formErrors.phone) setFormErrors({ ...formErrors, phone: undefined }); }} />
                {formErrors.phone && <small className="bk-err">{formErrors.phone}</small>}
              </label>
              <label className="bk-campo">
                <span>Descrizione</span>
                <input type="text" value={formData.title} placeholder="Es: Cena brace (opzionale)" onChange={(e) => setFormData({ ...formData, title: e.target.value })} />
              </label>
            </div>

            <div className="bk-contr">
              <p className="bk-k">Contributo</p>
              <p className="bk-euro"><b>25 €</b><span>solo in questi casi</span></p>
              <p>Si versa quando il gruppo supera le <strong>10 persone</strong> e l'attività è riservata al gruppo. Le iniziative <strong>aperte a tutti</strong> non prevedono alcun contributo, qualunque sia il numero di partecipanti.</p>
              <p className="bk-nota">Va consegnato a un membro della Pro Loco.</p>
            </div>

            <div className="bk-azioni">
              <button type="button" onClick={() => setShowBookingForm(false)} className="bk-annulla">Annulla</button>
              <button type="button" onClick={handleBooking} disabled={isLoading} className="go bk-conferma">{isLoading ? 'Prenotando...' : 'Conferma prenotazione'}</button>
            </div>
          </div>
        </div>
      )}

      {/* finestra: cancellare una prenotazione, verificando il telefono */}
      {showCancelDialog && (
        <div className="bk-modal" role="dialog" aria-modal="true" aria-labelledby="bk-c-t">
          <div className="bk-modal-bg" onClick={() => { setShowCancelDialog(null); setCancelPhone(''); setCancelError(''); }} />
          <div className="bk-box bk-box-canc">
            <button type="button" className="bk-x" aria-label="Chiudi" onClick={() => { setShowCancelDialog(null); setCancelPhone(''); setCancelError(''); }}><Freccia d="M6 6l12 12M18 6 6 18" /></button>
            <h3 className="bk-tit" id="bk-c-t">Conferma cancellazione</h3>
            <p className="bk-sotto">Stai per rimuovere definitivamente la prenotazione di <strong>{maskCustomerName(showCancelDialog.booking.customer_name)}</strong></p>
            <p className="bk-k">Riepilogo Prenotazione</p>
            <p className="bk-riep"><span className="bk-cap">{dataLunga(showCancelDialog.booking.date)}</span><b>{removeSecondsFromTime(showCancelDialog.booking.start)} - {removeSecondsFromTime(showCancelDialog.booking.end)}</b></p>
            <label className={`bk-campo ${cancelError ? 'bad' : ''}`}>
              <span>Verifica numero di telefono</span>
              <input type="tel" value={cancelPhone} placeholder="Inserisci il numero usato per prenotare" autoFocus
                onChange={(e) => { setCancelPhone(e.target.value); setCancelError(''); }} />
              {cancelError
                ? <small className="bk-err">{cancelError}</small>
                : <small className="bk-aiuto">Per sicurezza, inserisci il numero di telefono associato alla prenotazione.</small>}
            </label>
            <div className="bk-azioni">
              <button type="button" onClick={() => { setShowCancelDialog(null); setCancelPhone(''); setCancelError(''); }} className="bk-annulla">Annulla</button>
              <button type="button" onClick={confirmCancelBooking} disabled={isLoading || !cancelPhone.trim()} className="go bk-elimina">{isLoading ? 'Cancellazione...' : 'Conferma'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default BookingCalendar;
