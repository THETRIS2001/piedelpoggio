// Video della pagina /info/video. "youtube": id del video (params tipo "t=8s" o "start=291" = da dove parte);
// "file": video servito dal sito (bucket). Le date sono quelle di pubblicazione; la pagina li ordina dal più recente.
export type Video =
  | { tipo: "youtube"; id: string; t: string; data: string; params?: string }
  | { tipo: "file"; src: string; t: string; data?: string };

export const VIDEO_PIEDELPOGGIO: Video[] = [
  { tipo: "youtube", id: "o5aT_IRUZQw", t: "Ripresa Aerea", data: "2018-12-09T08:35:04-08:00", params: "t=1s" },
  { tipo: "youtube", id: "uCusK9YDWsg", t: "Ripresa Aerea dintorni innevati", data: "2021-01-30T14:03:09-08:00" },
  { tipo: "youtube", id: "9Nf5yItDOW4", t: "Presepe di Piedelpoggio", data: "2024-12-12T02:49:38-08:00", params: "t=1s" },
  { tipo: "file", src: "/media/video/deposizione-corona-piedelpoggio.mp4#t=0.5", t: "Deposizione Corona" },
  { tipo: "youtube", id: "WhGKGI3w444", t: "Presepe", data: "2018-12-03T14:28:29-08:00" },
  { tipo: "youtube", id: "e6bBeBgOo90", t: "Processione", data: "2016-09-22T15:02:39-07:00" },
  { tipo: "youtube", id: "1O-Msg6-8w8", t: "Processione", data: "2015-09-07T07:56:47-07:00" },
  { tipo: "youtube", id: "raNY-qjfC0o", t: "Piedelpoggio", data: "2015-01-18T07:51:44-08:00" },
  { tipo: "youtube", id: "Lqx51iud3S8", t: "Piedelpoggio Estate 2014", data: "2014-09-29T13:05:35-07:00", params: "t=2s" },
  { tipo: "youtube", id: "KAhvGAP3X2g", t: "Piedelpoggio Gita 2013", data: "2013-09-17T13:29:42-07:00" },
];

export const VIDEO_DINTORNI: Video[] = [
  { tipo: "youtube", id: "jl-zfnjAnHM", t: "In volo sopra la Crocetta", data: "2020-08-24T14:29:23-07:00" },
  { tipo: "youtube", id: "yHd0XOSO5_Q", t: "Monte Tilia", data: "2018-09-22T03:24:53-07:00" },
  { tipo: "youtube", id: "NMCRVxzEVRA", t: "Leonessa e la torre Angioina", data: "2016-07-01T05:12:13-07:00", params: "start=2" },
  { tipo: "youtube", id: "zI1skL3iL04", t: "Leonessa", data: "2014-05-06T17:09:13-07:00", params: "start=1" },
  { tipo: "youtube", id: "_UhJcNnsvGw", t: "Leonessa", data: "2022-07-22T03:14:45-07:00" },
  { tipo: "youtube", id: "7AilWodzmvA", t: "Leonessa", data: "2023-05-14T10:07:58-07:00", params: "t=8s" },
  { tipo: "youtube", id: "6lnc2vX_gt4", t: "Leonessa", data: "2019-07-27T08:07:47-07:00", params: "t=1s" },
  { tipo: "youtube", id: "-Bm0LhSdaMM", t: "Leonessa e Dintorni innevati", data: "2023-02-06T04:46:25-08:00" },
  { tipo: "youtube", id: "2yrBcjuXB1o", t: "Paesaggio Leonessa", data: "2018-08-30T01:42:16-07:00" },
  { tipo: "youtube", id: "6wrh-uOIUEA", t: "Leonessa anni 60-70", data: "2009-06-24T04:57:43-07:00" },
  { tipo: "youtube", id: "_izbsbf-pQY", t: "Leonessa", data: "2011-07-14T04:47:23-07:00" },
  { tipo: "youtube", id: "QJTJ3uDNWzA", t: "Leonessa", data: "2022-01-02T09:00:11-08:00", params: "start=50" },
  { tipo: "youtube", id: "8yJphzYlmgs", t: "Leonessa", data: "2020-12-30T13:03:25-08:00" },
  { tipo: "youtube", id: "gfLL3bp_-CQ", t: "Leonessa", data: "2024-02-05T01:10:48-08:00" },
  { tipo: "youtube", id: "XCym2QyoylY", t: "Crocetta", data: "2018-07-26T06:52:08-07:00" },
  { tipo: "youtube", id: "3EA1X5awmHw", t: "Leonessa", data: "2018-03-26T04:33:30-07:00" },
  { tipo: "youtube", id: "uXvb3Zw51v8", t: "Albaneto", data: "2023-07-31T00:26:13-07:00" },
  { tipo: "youtube", id: "4uCgesq-l1Q", t: "Leonessa", data: "2022-07-04T02:10:09-07:00" },
  { tipo: "youtube", id: "x3ySuZiHTz4", t: "Leonessa", data: "2010-12-28T00:20:12-08:00" },
  { tipo: "youtube", id: "3S6b95izRk4", t: "Leonessa", data: "2024-06-16T09:38:22-07:00" },
  { tipo: "youtube", id: "-GxmLh5NvMo", t: "Leonessa Sagra Patata TGR", data: "2025-10-14T05:19:31-07:00" },
  { tipo: "youtube", id: "RGVFjdztX8M", t: "Leonessa", data: "2023-03-13T01:15:26-07:00", params: "start=291" },
  { tipo: "youtube", id: "5Lq8gjApNtY", t: "Leonessa Cammino San Benedetto", data: "2025-08-24T00:05:26-07:00" },
  { tipo: "youtube", id: "aTD9smiJdQE", t: "Leonessa Sagra della Patata", data: "2016-10-22T04:24:41-07:00" },
  { tipo: "youtube", id: "8uHF2lNV4iA", t: "Leonessa e Campo Stella", data: "2018-03-07T09:45:28-08:00" },
  { tipo: "youtube", id: "TiMLkC36DCU", t: "Leonessa Cerimonia 25 Aprile", data: "2025-04-25T04:00:28-07:00" },
  { tipo: "youtube", id: "igaFZZb3Qfk", t: "Leonessa e Campo stella", data: "2019-09-18T08:14:50-07:00" },
  { tipo: "youtube", id: "8Kbq3GvUi20", t: "Leonessa", data: "2017-03-13T10:59:35-07:00" },
  { tipo: "youtube", id: "Pem_TOuc5uw", t: "Leonessa Poeti A Braccio 1972", data: "2009-08-27T09:11:44-07:00" },
  { tipo: "youtube", id: "6YftYXVs9uQ", t: "Palio del Velluto", data: "2015-07-06T09:05:23-07:00" },
  { tipo: "youtube", id: "YvHkeIaW-I0", t: "Leonessa Neve 6/03/2010", data: "2010-03-11T12:21:48-08:00" },
  { tipo: "youtube", id: "AiS2QTmD4kw", t: "Leonessa Processione di San Giuseppe 3", data: "2010-09-17T08:49:07-07:00" },
  { tipo: "youtube", id: "qmG-LhN0cDc", t: "Villa Bigioni", data: "2008-01-08T12:09:02-08:00" },
  { tipo: "youtube", id: "pj-wlLg1U38", t: "Leonessa Storia", data: "2020-06-24T06:11:38-07:00" },
  { tipo: "youtube", id: "cvyoDWwpBAw", t: "Leonessa", data: "2018-07-01T13:39:14-07:00" },
  { tipo: "youtube", id: "UAyQ6NmaY4o", t: "Leonessa", data: "2016-11-27T01:41:21-08:00" },
  { tipo: "youtube", id: "va8Joewi5YY", t: "Ostaria de Poggio 2016", data: "2016-06-23T00:43:43-07:00" },
  { tipo: "youtube", id: "BOWis-fZjG4", t: "Ostaria de Poggio 2014", data: "2014-06-27T03:47:27-07:00" },
  { tipo: "youtube", id: "LWeDwGbeGIY", t: "Carnevale a Leonessa", data: "2016-02-07T13:40:13-08:00" },
  { tipo: "youtube", id: "zJ-K367zles", t: "Sagra della patata 2015", data: "2015-10-13T05:03:22-07:00" },
  { tipo: "youtube", id: "lN3LRvST3Gc", t: "Leonessa in maschera 2013", data: "2013-02-12T13:02:38-08:00" },
  { tipo: "youtube", id: "a56xdWUIznk", t: "Leonessa a Natale 2013", data: "2013-01-08T12:22:46-08:00" },
];

const tempo = (v: Video) => (v.data ? new Date(v.data).getTime() : 0);
/** dal più recente; i video senza data in fondo */
export const ordina = (l: Video[]) => [...l].sort((a, b) => tempo(b) - tempo(a));
/** "12 dicembre 2024" */
export const giorno = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "");
export const anno = (iso?: string) => (iso ? new Date(iso).getUTCFullYear() : 0);
export const copertina = (id: string) => `https://img.youtube.com/vi/${id}/hqdefault.jpg`;
