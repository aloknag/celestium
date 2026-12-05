// Prints rows for EQUINOX_TABLE (src/lib/astronomy.ts): March equinoxes in UTC, to the nearest minute, from
// astronomy-engine's season search. Run once and paste; src/lib/astronomy.test.ts checks every row against the library.
// usage: node scripts/equinox-table.mjs 2029 2041
import * as Astronomy from 'astronomy-engine';

const [from, to] = process.argv.slice(2).map(Number);
for (let year = from; year <= to; year++) {
    const minutes = Math.round(Astronomy.Seasons(year).mar_equinox.date.getTime() / 60000);
    console.log(`    { year: ${year}, timestamp: "${new Date(minutes * 60000).toISOString().replace('.000Z', 'Z')}" },`);
}
