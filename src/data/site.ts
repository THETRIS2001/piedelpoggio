// Dati condivisi da tutte le pagine: menu, social, contatti.
// La home e il layout delle pagine leggono da qui, così una voce si cambia in un posto solo.

export type MenuGroup = { t: string; l: [string, string][] };

export const MENU: MenuGroup[] = [
  {
    t: "Vivere",
    l: [
      ["Programma estivo", "/programma"],
      ["Foto", "/media"],
      ["Video", "/info/video"],
      ["Webcam", "/info/webcam"],
    ],
  },
  {
    t: "Conoscere",
    l: [
      ["La storia", "/info/storia"],
      ["Albero genealogico", "/info/albero"],
      ["Il terremoto del 1703", "/info/terremoto-1703"],
      ["Sentieri e territorio", "/info/montagna-sentieri"],
      ["Università Agraria", "/info/universita-agraria"],
      ["Poesie e canzoni", "/info/poesie-canzoni"],
    ],
  },
  {
    t: "Partecipare",
    l: [
      ["Prenota il campo", "/prenotazione"],
      ["Suggerisci un'idea", "/suggerisci-idea"],
      ["Documenti Pro Loco", "/info/documenti-pro-loco"],
      ["Bilancio", "/info/bilancio"],
      ["Contatti", "/info/contatti"],
    ],
  },
];

export const SOCIAL: [string, string][] = [
  ["Gruppo Facebook", "https://www.facebook.com/groups/1568242980065686/?locale=it_IT"],
  ["Instagram", "https://www.instagram.com/pro.piedelpoggio/"],
  ["Comunità WhatsApp", "https://chat.whatsapp.com/JW3cSr6XIMC8wHV4ENjqpe"],
];

export const EMAIL = "pro.piedelpoggio@gmail.com";

/** Temi colore delle pagine (classi definite in styles/site/base.css). */
export type Theme = "cielo" | "pietra" | "cenere" | "ginestra" | "bosco" | "prato" | "vino" | "carta" | "sole" | "notte";

/** Il gruppo del menu a cui appartiene un indirizzo: serve per la briciola di pane in testata. */
export function gruppoDi(path: string): string | null {
  const p = path.replace(/\/$/, "");
  for (const g of MENU) if (g.l.some(([, h]) => p === h || p.startsWith(h + "/"))) return g.t;
  return null;
}
