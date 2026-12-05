import { describe, it, expect } from 'vitest';
import { SETTINGS_KEY, readSettings, rememberSetting, resolveSettings } from './glSettings';
import type { StorageLike } from './skyIntro';

function store(initial?: string): StorageLike & { map: Map<string, string> } {
    const map = new Map<string, string>();
    if (initial !== undefined) map.set(SETTINGS_KEY, initial);
    return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => { map.set(k, v); } };
}
const blocked: StorageLike = {
    getItem: () => { throw new Error('SecurityError'); },
    setItem: () => { throw new Error('SecurityError'); },
};
const none = { hand: null, tour: null, frameSet: false } as const;

describe('resolveSettings: the Menu settings at start-up', () => {
    it('defaults to the physical Earth with the tour on', () => {
        expect(resolveSettings(none, {})).toEqual({ mirror: false, tour: true });
    });
    it('uses the stored choices when the URL says nothing', () => {
        expect(resolveSettings(none, { mirror: true, tour: false })).toEqual({ mirror: true, tour: false });
    });
    it('lets the URL win over the stored value, both ways', () => {
        expect(resolveSettings({ ...none, hand: 'mirror' }, { mirror: false })).toEqual({ mirror: true, tour: true });
        expect(resolveSettings({ ...none, hand: 'physical' }, { mirror: true })).toEqual({ mirror: false, tour: true });
        expect(resolveSettings({ ...none, tour: false }, { tour: true }).tour).toBe(false);
        expect(resolveSettings({ ...none, tour: true }, { tour: false }).tour).toBe(true);
    });
    it('treats an explicit frame as pinning the view: the tour starts off, whatever is stored, unless ?tour=1', () => {
        expect(resolveSettings({ ...none, frameSet: true }, { tour: true }).tour).toBe(false);
        expect(resolveSettings({ ...none, frameSet: true }, {}).tour).toBe(false);
        expect(resolveSettings({ ...none, frameSet: true, tour: true }, { tour: false }).tour).toBe(true);
    });
});

describe('readSettings and writeSettings', () => {
    it('round-trips', () => {
        const s = store();
        rememberSetting(s, 'mirror', true);
        rememberSetting(s, 'tour', false);
        expect(readSettings(s)).toEqual({ mirror: true, tour: false });
    });
    it('remembers only what the visitor changed: a value the URL forced is not stored behind their back', () => {
        const s = store();
        rememberSetting(s, 'mirror', true);
        expect(readSettings(s)).toEqual({ mirror: true });                       // tour was never touched, so it stays unset
        const t = store(JSON.stringify({ tour: false }));
        rememberSetting(t, 'mirror', true);
        expect(readSettings(t)).toEqual({ tour: false, mirror: true });          // and the other stored choice survives
    });
    it('reads nothing from an empty store, junk or the wrong types', () => {
        expect(readSettings(store())).toEqual({});
        expect(readSettings(store('{not json'))).toEqual({});
        expect(readSettings(store('[]'))).toEqual({});
        expect(readSettings(store(JSON.stringify({ mirror: 'yes', tour: 1 })))).toEqual({});
        expect(readSettings(store(JSON.stringify({ mirror: true })))).toEqual({ mirror: true });
    });
    it('works without storage: a blocked or missing store reads as nothing and never throws', () => {
        expect(readSettings(blocked)).toEqual({});
        expect(readSettings(null)).toEqual({});
        expect(() => rememberSetting(blocked, 'mirror', true)).not.toThrow();
        expect(() => rememberSetting(null, 'tour', false)).not.toThrow();
    });
});
