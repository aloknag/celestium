import * as Astronomy from 'astronomy-engine';
import { describe, expect, it } from 'vitest';

import { EQUINOX_TABLE } from './astronomy';

describe('EQUINOX_TABLE', () => {
    // A row is only ever used as the next equinox of the row before it, so the last year that works is the one before
    // the last row: 2041 closes 2040.
    it('has every year from 2024 to 2041, in order', () => {
        expect(EQUINOX_TABLE.map(r => r.year)).toEqual(Array.from({ length: 18 }, (_, i) => 2024 + i));
    });

    it.each(EQUINOX_TABLE.map(r => [r.year, r.timestamp] as const))('%i is the March equinox within two minutes', (year, timestamp) => {
        const found = Astronomy.Seasons(year).mar_equinox.date.getTime();
        expect(Math.abs(Date.parse(timestamp) - found) / 60000).toBeLessThan(2);
    });
});
