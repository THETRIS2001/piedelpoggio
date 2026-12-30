// Il disegno di «Tutto il paese» fatto sul PC, senza limiti di tempo: va in public/data e si pubblica con il sito.
//   node scripts/disegno-paese-a-mano.mjs     poi commit e push
process.env.ALBERO_LIMITE ||= String(3 * 60 * 60_000);
const { preparaDisegnoPaese } = await import('./disegno-paese.mjs');
await preparaDisegnoPaese(new URL('../public/', import.meta.url));
