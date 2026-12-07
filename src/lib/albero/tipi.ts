// Tipi e colonne dell'albero genealogico, uguali nel browser e sul server.
// L'ordine delle colonne qui è anche l'ordine in cui i dati viaggiano (array compatti, non oggetti).

export type Persona = {
  id: string;
  nome: string;
  cognome: string;
  sesso: '' | 'M' | 'F';
  nascita: string;
  nascita_q: string;
  nascita_luogo: string;
  morte: string;
  morte_q: string;
  morte_luogo: string;
  vivo: '' | 'si' | 'no';
  padre_id: string | null;
  madre_id: string | null;
  mestiere: string;
  note: string;
  fonti: string;
  foto_id: string | null;
  unito_in: string | null;
  eliminato: number;
  creato: string;
  modificato: string;
};

export type Unione = {
  id: string;
  a_id: string | null;
  b_id: string | null;
  data: string;
  data_q: string;
  luogo: string;
  note: string;
  eliminato: number;
  creato: string;
  modificato: string;
};

export type Media = {
  id: string;
  chiave: string;
  miniatura: string;
  tipo: 'foto' | 'documento';
  mime: string;
  larghezza: number;
  altezza: number;
  peso: number;
  titolo: string;
  descrizione: string;
  data: string;
  eliminato: number;
  creato: string;
  modificato: string;
};

export type Tag = { id: string; media_id: string; persona_id: string; eliminato: number; creato: string; modificato: string };

export type Decisione = { id: string; a_id: string; b_id: string; esito: string; nota: string; eliminato: number; creato: string; modificato: string };

export type NomeTabella = 'persone' | 'unioni' | 'media' | 'tag' | 'decisioni';

export const COLONNE: Record<NomeTabella, string[]> = {
  persone: ['id', 'nome', 'cognome', 'sesso', 'nascita', 'nascita_q', 'nascita_luogo', 'morte', 'morte_q', 'morte_luogo', 'vivo', 'padre_id', 'madre_id', 'mestiere', 'note', 'fonti', 'foto_id', 'unito_in', 'eliminato', 'creato', 'modificato'],
  unioni: ['id', 'a_id', 'b_id', 'data', 'data_q', 'luogo', 'note', 'eliminato', 'creato', 'modificato'],
  media: ['id', 'chiave', 'miniatura', 'tipo', 'mime', 'larghezza', 'altezza', 'peso', 'titolo', 'descrizione', 'data', 'eliminato', 'creato', 'modificato'],
  tag: ['id', 'media_id', 'persona_id', 'eliminato', 'creato', 'modificato'],
  decisioni: ['id', 'a_id', 'b_id', 'esito', 'nota', 'eliminato', 'creato', 'modificato'],
};

export const TABELLA_SQL: Record<NomeTabella, string> = {
  persone: 'albero_persone',
  unioni: 'albero_unioni',
  media: 'albero_media',
  tag: 'albero_media_persone',
  decisioni: 'albero_decisioni',
};

/** Colonne che possono essere NULL (le altre sono testo vuoto o numeri). */
export const NULLABILI = new Set(['padre_id', 'madre_id', 'foto_id', 'unito_in', 'a_id', 'b_id']);
export const NUMERICHE = new Set(['eliminato', 'larghezza', 'altezza', 'peso']);

/** Quello che arriva da /api/albero/dati. */
export type Dataset = {
  v: number;
  persone: Persona[];
  unioni: Unione[];
  media: Media[];
  tag: Tag[];
  decisioni: Decisione[];
  /** id di schede unite ad altre → id della scheda che le ha assorbite */
  unite: Record<string, string>;
};

export function daArray<T>(tab: NomeTabella, righe: any[][]): T[] {
  const cols = COLONNE[tab];
  return righe.map((r) => {
    const o: any = {};
    for (let i = 0; i < cols.length; i++) o[cols[i]] = r[i];
    return o as T;
  });
}

/** Relazioni con cui si aggiunge o collega una persona a un'altra. */
export type Come = 'padre' | 'madre' | 'figlio' | 'coniuge' | 'fratello';

export const CAMPI_PERSONA_MODIFICABILI = ['nome', 'cognome', 'sesso', 'nascita', 'nascita_q', 'nascita_luogo', 'morte', 'morte_q', 'morte_luogo', 'vivo', 'mestiere', 'note', 'fonti'] as const;

export const ETICHETTE_CAMPI: Record<string, string> = {
  nome: 'Nome',
  cognome: 'Cognome',
  sesso: 'Sesso',
  nascita: 'Data di nascita',
  nascita_q: 'Precisione nascita',
  nascita_luogo: 'Luogo di nascita',
  morte: 'Data di morte',
  morte_q: 'Precisione morte',
  morte_luogo: 'Luogo di morte',
  vivo: 'In vita',
  padre_id: 'Padre',
  madre_id: 'Madre',
  mestiere: 'Mestiere',
  note: 'Note',
  fonti: 'Fonti',
  foto_id: 'Foto principale',
  unito_in: 'Unita a',
  eliminato: 'Eliminata',
  a_id: 'Coniuge 1',
  b_id: 'Coniuge 2',
  data: 'Data',
  data_q: 'Precisione data',
  luogo: 'Luogo',
  titolo: 'Titolo',
  descrizione: 'Descrizione',
  esito: 'Esito',
  nota: 'Nota',
};
