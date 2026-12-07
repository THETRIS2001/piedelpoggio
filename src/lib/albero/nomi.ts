// Nomi e cognomi: confronti "da paese".
// I registri parrocchiali fino all'Ottocento sono in latino (Joannes, Josephus, Dominicus...),
// le persone usavano diminutivi e abbreviazioni (Gio. Batta, Peppe), le grafie cambiano (Capelli/Cappelli).
// Qui tutto viene ricondotto a una forma base, così "Gio Batta" e "Giovanni Battista" risultano lo stesso nome.

export function pulisci(s: string | null | undefined): string {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[.,;:()"\-_/]+/g, ' ')
    .replace(/[^a-z' ]/g, '')
    .replace(/'/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// forma base → varianti (italiane, latine, diminutivi, abbreviazioni)
const VARIANTI: Record<string, string[]> = {
  'giovanni battista': ['giovanbattista', 'giambattista', 'gianbattista', 'giovan battista', 'gio batta', 'giobatta', 'giobbatta', 'gio battista', 'g batta', 'gb', 'g b', 'joannes baptista', 'ioannes baptista', 'johannes baptista', 'io baptista', 'jo baptista', 'titta', 'giovambattista'],
  giovanni: ['gio', 'giov', 'gian', 'giovan', 'joannes', 'ioannes', 'johannes', 'joanne', 'joannis', 'io', 'jo', 'nanni', 'vanni', 'giuanni', 'gioanni', 'giovane', 'giovani'],
  giovanna: ['joanna', 'ioanna', 'johanna', 'gioanna', 'nanna', 'vanna'],
  giuseppe: ['gius', 'giusep', 'giuse', 'peppe', 'beppe', 'peppino', 'pepe', 'josephus', 'ioseph', 'joseph', 'josef', 'iosephus', 'giosef', 'gioseppe', 'giuseppo', 'gioseffo', 'giosefo'],
  giuseppa: ['josepha', 'iosepha', 'peppa', 'giuseppina', 'gioseffa'],
  domenico: ['dom', 'domco', 'menico', 'dominicus', 'domenicus', 'domenco'],
  domenica: ['dominica', 'menica', 'domca'],
  francesco: ['franc', 'fran', 'franciscus', 'francisco', 'cecco', 'checco', 'ciccio', 'franceschino', 'fco'],
  francesca: ['francisca', 'cecca', 'checca'],
  antonio: ['antonius', 'ant', 'anto', 'tonio', 'toni', 'tonino', 'antonino'],
  antonia: ['tonia', 'antonina'],
  pietro: ['petrus', 'piero', 'pier', 'pietr', 'petro'],
  paolo: ['paulus', 'paulo'],
  paola: ['paula'],
  giacomo: ['jacobus', 'iacobus', 'iacomo', 'jacomo'],
  angelo: ['angelus', 'agnolo', 'angiolo'],
  angela: ['angiola', 'agnola', 'angelina'],
  luigi: ['aloysius', 'aloisius', 'aloisio', 'luiggi'],
  carlo: ['carolus', 'carlos'],
  vincenzo: ['vincentius', 'vincenso', 'vincenz'],
  vincenza: ['vincentia'],
  filippo: ['philippus', 'filipo'],
  bernardino: ['bernardinus'],
  lorenzo: ['laurentius', 'lorenso'],
  nicola: ['nicolaus', 'nicolo', 'niccolo', 'nicolas'],
  michele: ['michael', 'michaele', 'micchele', 'michel'],
  michelangelo: ['michaelangelus', 'michelagnolo'],
  agostino: ['augustinus', 'agustino'],
  sebastiano: ['sebastianus', 'bastiano', 'sebastian'],
  benedetto: ['benedictus', 'bettino'],
  matteo: ['matthaeus', 'matteus', 'mattheus', 'mattio'],
  mattia: ['mathias', 'matthias'],
  tommaso: ['thomas', 'tomaso', 'tomasso', 'tommasso'],
  biagio: ['blasius', 'biasio'],
  gregorio: ['gregorius'],
  marco: ['marcus'],
  andrea: ['andreas'],
  stefano: ['stephanus', 'steffano'],
  bartolomeo: ['bartholomaeus', 'bartolomeus', 'bartholomeus', 'bartolo'],
  cristoforo: ['christophorus', 'cristofaro'],
  felice: ['felix'],
  felicia: ['felicita'],
  emidio: ['emygdius', 'emidius'],
  sante: ['santo', 'sanctes', 'sanctus', 'santi'],
  santa: ['sancta'],
  salvatore: ['salvator', 'salvadore'],
  serafino: ['seraphinus'],
  raffaele: ['raphael', 'raffaello', 'raphaelis'],
  gabriele: ['gabriel'],
  girolamo: ['hieronymus', 'geronimo', 'gerolamo'],
  ignazio: ['ignatius'],
  innocenzo: ['innocentius'],
  leonardo: ['leonardus'],
  lucio: ['lucius'],
  luca: ['lucas'],
  mariano: ['marianus'],
  martino: ['martinus'],
  massimo: ['maximus'],
  nazzareno: ['nazareno', 'nazarenus'],
  pasquale: ['paschalis', 'pasquale'],
  quirino: ['quirinus'],
  rocco: ['rochus'],
  simone: ['simon'],
  ubaldo: ['ubaldus'],
  valentino: ['valentinus'],
  venanzio: ['venantius'],
  vittorio: ['victorius', 'vittore', 'victor'],
  basilio: ['basilius'],
  benedetta: ['benedicta'],
  maria: ['marietta', 'mariuccia', 'mariuzza', 'marya'],
  anna: ['annetta', 'nannina', 'annina'],
  caterina: ['catharina', 'catterina', 'catarina', 'caterinna', 'catherina'],
  lucia: ['lucietta'],
  rosa: ['rosina', 'rosetta'],
  margherita: ['margarita', 'margareta', 'margaritha'],
  elisabetta: ['elisabeth', 'elisabetha', 'elisabeta'],
  isabella: ['isabela'],
  teresa: ['theresia', 'theresa', 'tereza'],
  agnese: ['agnes', 'agnesa'],
  chiara: ['clara'],
  lucrezia: ['lucretia'],
  vittoria: ['victoria'],
  orsola: ['ursula'],
  cecilia: ['caecilia', 'cicilia'],
  beatrice: ['beatrix'],
  angelica: ['angelica'],
  dorotea: ['dorothea'],
  eufemia: ['euphemia'],
  geltrude: ['gertrude', 'gertrudis'],
  marianna: ['mariana', 'maria anna'],
  maddalena: ['magdalena', 'madalena', 'maddalena'],
  palma: [],
  scolastica: ['scholastica'],
  serafina: ['seraphina'],
  rosaria: [],
  natalina: [],
  assunta: ['assumpta'],
  concetta: ['concepta'],
};

const FORMA_BASE = new Map<string, string>();
for (const [base, vs] of Object.entries(VARIANTI)) {
  FORMA_BASE.set(base, base);
  FORMA_BASE.set(base.replace(/ /g, ''), base);
  for (const v of vs) FORMA_BASE.set(v, base);
}

/** Desinenze latine → italiane per i nomi non in elenco (Paschalis → Pasquale, Andreas → Andrea...). */
function delatinizza(w: string): string {
  if (w.length < 5) return w;
  if (w.endsWith('ius')) return w.slice(0, -3) + 'io';
  if (w.endsWith('us')) return w.slice(0, -2) + 'o';
  if (w.endsWith('ae')) return w.slice(0, -2) + 'a';
  return w;
}

/** Forme base di un nome (anche composto). "Gio. Batta" → ["giovanni battista"]; "Maria Domenica" → ["maria","domenica"]. */
export function formeNome(nome: string): string[] {
  const p = pulisci(nome);
  if (!p) return [];
  const intero = FORMA_BASE.get(p) || FORMA_BASE.get(p.replace(/ /g, ''));
  if (intero) return [intero];
  const parole = p.split(' ').filter((w) => w.length > 0);
  const out: string[] = [];
  for (let i = 0; i < parole.length; i++) {
    // prova le coppie di parole ("gio batta", "maria anna")
    if (i + 1 < parole.length) {
      const coppia = FORMA_BASE.get(parole[i] + ' ' + parole[i + 1]);
      if (coppia) { out.push(coppia); i++; continue; }
    }
    const w = parole[i];
    if (['di', 'de', 'del', 'della', 'fu', 'q', 'quondam', 'detto', 'detta'].includes(w)) break; // "Giovanni di Pietro", "fu Pietro": il resto non è il nome
    const f = FORMA_BASE.get(w) || FORMA_BASE.get(delatinizza(w)) || delatinizza(w);
    out.push(f);
  }
  return out;
}

/** Chiave fonetica "all'italiana": per confrontare grafie diverse dello stesso cognome. */
export function chiave(s: string): string {
  let t = pulisci(s).replace(/ /g, '');
  t = t
    .replace(/j|y/g, 'i')
    .replace(/k|q/g, 'c')
    .replace(/ph/g, 'f')
    .replace(/th/g, 't')
    .replace(/w/g, 'v')
    .replace(/x/g, 's')
    .replace(/z/g, 's')
    .replace(/h/g, '')
    .replace(/gli/g, 'li')
    .replace(/([a-z])\1+/g, '$1'); // doppie
  return t;
}

const PREFISSI_COGNOME = /^(de|di|del|della|dello|dei|degli|d|da|lo|la|li)\s+/;

/** Cognome ridotto: senza "de/di/del", grafia fonetica, senza la vocale finale (Rossi/Rosso/Rossa → ros). */
export function chiaveCognome(s: string): string {
  let p = pulisci(s);
  p = p.replace(PREFISSI_COGNOME, '');
  let k = chiave(p);
  if (k.length > 3) k = k.replace(/[aeiou]$/, '');
  return k;
}

/** Somiglianza Jaro-Winkler (0..1). */
export function jw(a: string, b: string): number {
  if (a === b) return a ? 1 : 0;
  if (!a || !b) return 0;
  const md = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1);
  const ma = new Array(a.length).fill(false);
  const mb = new Array(b.length).fill(false);
  let m = 0;
  for (let i = 0; i < a.length; i++) {
    const lo = Math.max(0, i - md), hi = Math.min(i + md + 1, b.length);
    for (let j = lo; j < hi; j++) {
      if (mb[j] || a[i] !== b[j]) continue;
      ma[i] = mb[j] = true; m++; break;
    }
  }
  if (!m) return 0;
  let t = 0, k = 0;
  for (let i = 0; i < a.length; i++) {
    if (!ma[i]) continue;
    while (!mb[k]) k++;
    if (a[i] !== b[k]) t++;
    k++;
  }
  const j = (m / a.length + m / b.length + (m - t / 2) / m) / 3;
  let l = 0;
  while (l < 4 && l < a.length && l < b.length && a[l] === b[l]) l++;
  return j + l * 0.1 * (1 - j);
}

/**
 * Quanto due nomi di battesimo sono lo stesso nome: 1 = identici (anche come varianti),
 * 0.85 = il primo nome coincide, 0.7 = uno dei nomi coincide (es. "Maria Domenica" e "Domenica"), 0 = diversi.
 */
export function somiglianzaNome(a: string, b: string): number {
  const fa = formeNome(a), fb = formeNome(b);
  if (!fa.length || !fb.length) return 0;
  const sa = fa.join(' '), sb = fb.join(' ');
  if (sa === sb) return 1;
  if (fa[0] === fb[0]) return 0.85;
  if (fa.some((x) => fb.includes(x))) return 0.7;
  const s = jw(chiave(sa), chiave(sb));
  if (s >= 0.94) return 0.75; // errore di battitura o grafia ("Giusepe")
  if (s >= 0.9) return 0.5;
  return 0;
}

export function somiglianzaCognome(a: string, b: string): number {
  const ka = chiaveCognome(a), kb = chiaveCognome(b);
  if (!ka || !kb) return 0;
  if (ka === kb) return 1;
  const s = jw(ka, kb);
  if (s >= 0.93) return 0.8;
  if (s >= 0.88) return 0.55;
  return 0;
}

/** Nome + cognome per la ricerca, in minuscolo senza accenti. */
export function testoRicerca(nome: string, cognome: string): string {
  return pulisci(`${nome} ${cognome}`);
}

/** Iniziali per il ritratto quando non c'è la foto. */
export function iniziali(nome: string, cognome: string): string {
  const a = (nome || '').trim().charAt(0);
  const b = (cognome || '').trim().charAt(0);
  return (a + b).toUpperCase() || '?';
}

/** "Giovanni Battista Rossi" con le maiuscole giuste anche se scritto tutto minuscolo o tutto maiuscolo. */
export function maiuscole(s: string): string {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  if (!t) return '';
  if (t !== t.toLowerCase() && t !== t.toUpperCase()) return t; // già scritto con criterio: si rispetta
  return t
    .toLowerCase()
    .replace(/(^|[\s'’-])(\p{L})/gu, (_m, sep, c) => sep + c.toUpperCase())
    .replace(/\b(De|Di|Del|Della|Dei|Degli|Da)\b(?=\s)/g, (m) => m); // "De Angelis": resta maiuscolo, è parte del cognome
}
