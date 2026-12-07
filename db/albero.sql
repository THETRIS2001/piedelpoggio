-- Albero genealogico di Piedelpoggio: tabelle nel database D1 del sito.
-- Applicare con:  npx wrangler d1 execute piedelpoggio-db --remote --file db/albero.sql
-- (si può rieseguire: crea solo ciò che manca)
--
-- REGOLA FONDAMENTALE: niente si cancella mai davvero.
--  * ogni riga ha "eliminato" (0/1): cancellare = mettere 1;
--  * ogni scrittura passa da un "pacchetto" (albero_pacchetti) che registra, per ogni riga toccata,
--    lo stato completo PRIMA e DOPO (albero_modifiche). Da lì si annulla qualunque pacchetto
--    o si riporta tutto l'albero a un momento qualsiasi del passato (anche il ripristino è annullabile).

CREATE TABLE IF NOT EXISTS albero_persone (
  id TEXT PRIMARY KEY,
  nome TEXT NOT NULL DEFAULT '',
  cognome TEXT NOT NULL DEFAULT '',
  sesso TEXT NOT NULL DEFAULT '',          -- 'M' | 'F' | ''
  nascita TEXT NOT NULL DEFAULT '',        -- data parziale: 'AAAA' | 'AAAA-MM' | 'AAAA-MM-GG'
  nascita_q TEXT NOT NULL DEFAULT '',      -- '' | 'circa' | 'prima' | 'dopo'
  nascita_luogo TEXT NOT NULL DEFAULT '',
  morte TEXT NOT NULL DEFAULT '',
  morte_q TEXT NOT NULL DEFAULT '',
  morte_luogo TEXT NOT NULL DEFAULT '',
  vivo TEXT NOT NULL DEFAULT '',           -- 'si' | 'no' | '' (non si sa)
  padre_id TEXT,
  madre_id TEXT,
  mestiere TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  fonti TEXT NOT NULL DEFAULT '',
  foto_id TEXT,
  unito_in TEXT,                           -- se è stata unita a un'altra scheda: l'id di quella
  eliminato INTEGER NOT NULL DEFAULT 0,
  creato TEXT NOT NULL,
  modificato TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS albero_persone_padre ON albero_persone(padre_id);
CREATE INDEX IF NOT EXISTS albero_persone_madre ON albero_persone(madre_id);

-- matrimoni / unioni (anche senza data)
CREATE TABLE IF NOT EXISTS albero_unioni (
  id TEXT PRIMARY KEY,
  a_id TEXT,
  b_id TEXT,
  data TEXT NOT NULL DEFAULT '',
  data_q TEXT NOT NULL DEFAULT '',
  luogo TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  eliminato INTEGER NOT NULL DEFAULT 0,
  creato TEXT NOT NULL,
  modificato TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS albero_unioni_a ON albero_unioni(a_id);
CREATE INDEX IF NOT EXISTS albero_unioni_b ON albero_unioni(b_id);

-- foto e scansioni di atti (i file stanno su R2 sotto albero/media/, mai cancellati)
CREATE TABLE IF NOT EXISTS albero_media (
  id TEXT PRIMARY KEY,
  chiave TEXT NOT NULL,                    -- chiave R2 del file
  miniatura TEXT NOT NULL DEFAULT '',      -- chiave R2 della miniatura ('' per i PDF)
  tipo TEXT NOT NULL DEFAULT 'foto',       -- 'foto' | 'documento'
  mime TEXT NOT NULL DEFAULT '',
  larghezza INTEGER NOT NULL DEFAULT 0,
  altezza INTEGER NOT NULL DEFAULT 0,
  peso INTEGER NOT NULL DEFAULT 0,
  titolo TEXT NOT NULL DEFAULT '',
  descrizione TEXT NOT NULL DEFAULT '',
  data TEXT NOT NULL DEFAULT '',
  eliminato INTEGER NOT NULL DEFAULT 0,
  creato TEXT NOT NULL,
  modificato TEXT NOT NULL
);

-- chi compare in una foto / a chi si riferisce un documento
CREATE TABLE IF NOT EXISTS albero_media_persone (
  id TEXT PRIMARY KEY,                     -- media_id + ':' + persona_id
  media_id TEXT NOT NULL,
  persona_id TEXT NOT NULL,
  eliminato INTEGER NOT NULL DEFAULT 0,
  creato TEXT NOT NULL,
  modificato TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS albero_mp_persona ON albero_media_persone(persona_id);

-- decisioni prese sui possibili doppioni ("sono persone diverse")
CREATE TABLE IF NOT EXISTS albero_decisioni (
  id TEXT PRIMARY KEY,                     -- coppia ordinata 'idA|idB'
  a_id TEXT NOT NULL,
  b_id TEXT NOT NULL,
  esito TEXT NOT NULL DEFAULT 'diverse',
  nota TEXT NOT NULL DEFAULT '',
  eliminato INTEGER NOT NULL DEFAULT 0,
  creato TEXT NOT NULL,
  modificato TEXT NOT NULL
);

-- STORICO: un pacchetto per ogni azione fatta da qualcuno
CREATE TABLE IF NOT EXISTS albero_pacchetti (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  uid TEXT NOT NULL UNIQUE,
  quando TEXT NOT NULL,
  autore TEXT NOT NULL DEFAULT '',
  azione TEXT NOT NULL,
  riassunto TEXT NOT NULL DEFAULT '',
  ip TEXT NOT NULL DEFAULT '',             -- impronta (non l'indirizzo vero) di chi ha scritto
  dispositivo TEXT NOT NULL DEFAULT '',
  annullato_da TEXT,                       -- uid del pacchetto che lo ha annullato
  annulla TEXT                             -- JSON: [[uid, annullato_da prima, annullato_da dopo], ...] cambi fatti ad altri pacchetti
);
CREATE INDEX IF NOT EXISTS albero_pacchetti_quando ON albero_pacchetti(quando);
CREATE INDEX IF NOT EXISTS albero_pacchetti_ip ON albero_pacchetti(ip, quando);
CREATE INDEX IF NOT EXISTS albero_pacchetti_annullato ON albero_pacchetti(annullato_da);

-- STORICO: lo stato completo di ogni riga prima e dopo, per ogni pacchetto
CREATE TABLE IF NOT EXISTS albero_modifiche (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pacchetto TEXT NOT NULL,
  tabella TEXT NOT NULL,
  riga TEXT NOT NULL,
  prima TEXT,                              -- JSON della riga prima (NULL = non esisteva)
  dopo TEXT NOT NULL                       -- JSON della riga dopo
);
CREATE INDEX IF NOT EXISTS albero_modifiche_pacchetto ON albero_modifiche(pacchetto);
CREATE INDEX IF NOT EXISTS albero_modifiche_riga ON albero_modifiche(tabella, riga);

-- risposte dell'IA sui casi dubbi (per non pagare due volte la stessa domanda)
CREATE TABLE IF NOT EXISTS albero_ia (
  coppia TEXT PRIMARY KEY,
  firma TEXT NOT NULL,
  risposta TEXT NOT NULL,
  quando TEXT NOT NULL
);
