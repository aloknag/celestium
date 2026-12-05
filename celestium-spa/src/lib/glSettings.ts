// The Menu settings of the GPU landing (Earth: Physical or Mirrored, Auto tour). They start from the URL when it
// says something, else from what the visitor chose last time, else from the defaults; a change in the Menu is
// remembered in localStorage, which may be blocked (the page must work without it).
import type { GlParams } from './glParams';
import type { Place } from './skyMySky';
import type { StorageLike } from './skyIntro';

export interface GlSettings {
    mirror: boolean;     // Earth: Physical (false, the default) or Mirrored
    tour: boolean;       // Auto tour: cycle Float, Stand and Dial when nobody is touching it (default on)
}

// What the Menu shows: the two settings, plus whether time is paused (not remembered: a page that opens paused would be a clock that is wrong),
// which view away from the Earth views is on (My Sky or System), and where the pin is (the location asked for is kept in memory only).
export interface GlUiState extends GlSettings { paused: boolean; away: 'mysky' | 'system' | null; place: Place; locating: 'idle' | 'asking' | 'denied' }

export const SETTINGS_KEY = 'celestium.gl.settings.v1';

export function readSettings(storage: StorageLike | null): Partial<GlSettings> {
    try {
        const raw = storage?.getItem(SETTINGS_KEY);
        if (!raw) return {};
        const v: unknown = JSON.parse(raw);
        if (typeof v !== 'object' || v === null || Array.isArray(v)) return {};
        const o = v as Record<string, unknown>;
        return {
            ...(typeof o.mirror === 'boolean' ? { mirror: o.mirror } : {}),
            ...(typeof o.tour === 'boolean' ? { tour: o.tour } : {}),
        };
    } catch {
        return {};
    }
}

// Remember one choice the visitor made in the Menu. Only that key is written (a value the URL forced is not the
// visitor's choice), next to whatever else was stored.
export function rememberSetting<K extends keyof GlSettings>(storage: StorageLike | null, key: K, value: GlSettings[K]): void {
    try {
        storage?.setItem(SETTINGS_KEY, JSON.stringify({ ...readSettings(storage), [key]: value }));
    } catch {
        // blocked or full: the setting simply lasts until the page is closed
    }
}

// What the URL asked for: ?hand=, ?tour= and whether ?frame= named a frame (which pins the view).
export type UrlIntent = Pick<GlParams, 'hand' | 'tour' | 'frameSet'>;

export function resolveSettings(url: UrlIntent, stored: Partial<GlSettings>): GlSettings {
    return {
        mirror: url.hand !== null ? url.hand === 'mirror' : (stored.mirror ?? false),
        tour: url.tour !== null ? url.tour : url.frameSet ? false : (stored.tour ?? true),
    };
}
