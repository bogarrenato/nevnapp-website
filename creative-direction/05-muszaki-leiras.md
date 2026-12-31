# Műszaki leírás

| Fájl | Feladata |
|---|---|
| `src/components/Calendar.astro` | a naptár: fénykép + valódi, kijelölhető szöveg |
| `src/scripts/paper.ts` | papírfizika és rajzolás (WebGL2, külső csomag nélkül), csak betöltés után jön le |
| `src/scripts/pad.ts` | megfogás, tépés, következő nap, hang |
| `src/scripts/year.ts` | az év görgetésre |
| `src/scripts/name-card.ts` | névkereső, névkártya, kép mentése és megosztása |
| `src/scripts/letter.ts` | levél, boríték, küldés |
| `src/pages/data/*.json.ts` | a névnapok és jelentések a böngészőnek, az eredeti adatfájlokból |
| `functions/_middleware.js` | napi frissítés; új jelölések: `sheet-month`, `sheet-weekday`, `letter-name`, `letter-text` |

Helyi futtatás napi frissítéssel: `npm run build`, majd `wrangler pages dev dist --port 8788`.
