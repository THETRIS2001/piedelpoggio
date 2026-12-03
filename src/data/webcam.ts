// Webcam della pagina /info/webcam (player di Windy). paese = webcam di Piedelpoggio, le altre sono "zone limitrofe".
export type Webcam = { id: string; t: string; desc: string; coord: string; lat: number; lng: number; paese: boolean; url: string };

// Piedelpoggio (42°33'21.6"N 12°59'38.8"E)
export const PIEDELPOGGIO = { lat: 42.556, lng: 12.9941 };

/** distanza in linea d'aria in km (formula di Haversine) */
export function distanza(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
export const km = (w: Webcam) => (w.paese ? 0 : distanza(PIEDELPOGGIO.lat, PIEDELPOGGIO.lng, w.lat, w.lng));

export const WEBCAM: Webcam[] = [
  {
    id: "leonessa-sud",
    t: "Piedelpoggio",
    desc: "Vista panoramica verso sud del territorio di Leonessa e Piedelpoggio.",
    coord: "42.557, 12.995",
    lat: 42.557,
    lng: 12.995,
    paese: true,
    url: "https://webcams.windy.com/webcams/public/embed/player/1695219662/day?token=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ3ZWJjYW1faWQiOjE2OTUyMTk2NjIsInVzZXJfdHlwZSI6MSwiYXZhaWxhYmxlX3NpemVzIjoidGVhc2VyYmcsaWNvbix0aHVtYm5haWwscHJldmlldyxub3JtYWwsZnVsbCxwYW5vcmFtYSIsImlhdCI6MTc2MDExMzE3MiwiZXhwIjoxNzYwMTk5NTcyfQ.ZzooJtWNUi1jeh4zq53_YskaR9I4jJm4xLYhjx2sOxI&autoPlay=1#",
  },
  {
    id: "leonessa-nord",
    t: "Piedelpoggio Parcheggio",
    desc: "Vista diretta su Piedelpoggio e Colle Forcella a 1188m di altitudine.",
    coord: "42.556, 12.994",
    lat: 42.556,
    lng: 12.994,
    paese: true,
    url: "https://webcams.windy.com/webcams/public/embed/player/1734173462/day?token=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ3ZWJjYW1faWQiOjE3MzQxNzM0NjIsInVzZXJfdHlwZSI6MSwiYXZhaWxhYmxlX3NpemVzIjoidGVhc2VyYmcsaWNvbix0aHVtYm5haWwscHJldmlldyxub3JtYWwsZnVsbCxwYW5vcmFtYSIsImlhdCI6MTc2MDExMzE3MiwiZXhwIjoxNzYwMTk5NTcyfQ.Rm7-sarDwKBrzFjLuPMXXaDPU6_hOXSWCeUtsY3XvbU&autoPlay=1#",
  },
  {
    id: "leonessa-sud-alt",
    t: "Leonessa › Monte Cambio",
    desc: "Prospettiva alternativa del territorio verso sud con vista sui monti.",
    coord: "42.576, 13.003",
    lat: 42.576,
    lng: 13.003,
    paese: false,
    url: "https://webcams.windy.com/webcams/public/embed/player/1631219415/day?token=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ3ZWJjYW1faWQiOjE2MzEyMTk0MTUsInVzZXJfdHlwZSI6MSwiYXZhaWxhYmxlX3NpemVzIjoidGVhc2VyYmcsaWNvbix0aHVtYm5haWwscHJldmlldyxub3JtYWwsZnVsbCxwYW5vcmFtYSIsImlhdCI6MTc2MDExMzE3MiwiZXhwIjoxNzYwMTk5NTcyfQ.o1JoI7I6Rvs8a9AiSLZXtbOHedrYCs3brN4_tHsJVXQ&autoPlay=1#",
  },
  {
    id: "fontenova",
    t: "Fontenova",
    desc: "Vista panoramica dalla località Fontenova verso il territorio circostante.",
    coord: "42.496, 12.999",
    lat: 42.496,
    lng: 12.999,
    paese: false,
    url: "https://webcams.windy.com/webcams/public/embed/player/1624377379/day?token=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ3ZWJjYW1faWQiOjE2MjQzNzczNzksInVzZXJfdHlwZSI6MSwiYXZhaWxhYmxlX3NpemVzIjoidGVhc2VyYmcsaWNvbix0aHVtYm5haWwscHJldmlldyxub3JtYWwsZnVsbCxwYW5vcmFtYSIsImlhdCI6MTc2MDExMzE3MiwiZXhwIjoxNzYwMTk5NTcyfQ.koBpUDnFGJsc9Wuy0eUEWSbGwcIyR4m2KMppJMlYJjs&autoPlay=1#",
  },
  {
    id: "micigliano",
    t: "Rifugio Massimo Rinaldi - Terminillo",
    desc: "Vista dal rifugio Massimo Rinaldi sul Monte Terminillo verso le zone limitrofe.",
    coord: "42.467, 12.990",
    lat: 42.467,
    lng: 12.99,
    paese: false,
    url: "https://webcams.windy.com/webcams/public/embed/player/1707128441/day?autoPlay=1",
  },
  {
    id: "poggio-bustone",
    t: "Poggio Bustone Ovest",
    desc: "Vista occidentale da Poggio Bustone verso le zone limitrofe di Piedelpoggio.",
    coord: "42.496, 12.883",
    lat: 42.496,
    lng: 12.883,
    paese: false,
    url: "https://webcams.windy.com/webcams/public/embed/player/1712518521/day?token=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ3ZWJjYW1faWQiOjE3MTI1MTg1MjEsInVzZXJfdHlwZSI6MSwiYXZhaWxhYmxlX3NpemVzIjoidGVhc2VyYmcsaWNvbix0aHVtYm5haWwscHJldmlldyxub3JtYWwsZnVsbCxwYW5vcmFtYSIsImlhdCI6MTc2MDExMzE3MiwiZXhwIjoxNzYwMTk5NTcyfQ.umvMsuu5oG3muj4syUMuwy7fuo8gwvfovAUL2wUhsgE&autoPlay=1#",
  },
  {
    id: "poggio-bustone-se",
    t: "Poggio Bustone Sud-Est",
    desc: "Vista panoramica verso sud-est da Poggio Bustone con panorama su Rieti.",
    coord: "42.481, 12.852",
    lat: 42.481,
    lng: 12.852,
    paese: false,
    url: "https://webcams.windy.com/webcams/public/embed/player/1591003621/day?token=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ3ZWJjYW1faWQiOjE1OTEwMDM2MjEsInVzZXJfdHlwZSI6MSwiYXZhaWxhYmxlX3NpemVzIjoidGVhc2VyYmcsaWNvbix0aHVtYm5haWwscHJldmlldyxub3JtYWwsZnVsbCxwYW5vcmFtYSIsImlhdCI6MTc2MDExNDQ2MSwiZXhwIjoxNzYwMjAwODYxfQ.jmUqstxl34IvEVz6MTdl4Fer5GTBmCMYzFAl89YGRwM&autoPlay=1#",
  },
  {
    id: "rieti-west",
    t: "Rieti",
    desc: "Vista occidentale dalla città di Rieti con panorama verso le zone montane.",
    coord: "42.403, 12.863",
    lat: 42.403,
    lng: 12.863,
    paese: false,
    url: "https://webcams.windy.com/webcams/public/embed/player/1746001967/day?token=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ3ZWJjYW1faWQiOjE3NDYwMDE5NjcsInVzZXJfdHlwZSI6MSwiYXZhaWxhYmxlX3NpemVzIjoidGVhc2VyYmcsaWNvbix0aHVtYm5haWwscHJldmlldyxub3JtYWwsZnVsbCxwYW5vcmFtYSIsImlhdCI6MTc2MDExNDQ2MSwiZXhwIjoxNzYwMjAwODYxfQ.gPa9QoFS2UNBDxUlfDtf-owjShXMFrQylN95Jt5knII&autoPlay=1#",
  },
];
