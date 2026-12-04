// The keyboard of the GPU landing: Right and Left turn time, N eases back to now, Space pauses, M opens and closes
// the Menu, and in My Sky Shift with the arrows looks around. Window-level, so it works whatever has focus, but it leaves alone what belongs to the focused control
// (typing, Space on a button, the arrows inside the Menu's own radio buttons).

export interface KeysHost {
    now(): void;
    togglePause(): void;
    interact(): void;            // any key at all: skips the ignition and stops the auto tour
    look(key: 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown'): boolean;   // Shift + an arrow; false where there is nothing to turn
    timeKeys(): boolean;         // false on the Instrument's dial, which shows now: only M is taken, the rest stays the page's
}

export interface Keys {
    dir(): -1 | 0 | 1;           // Right held minus Left held; a tap let go before the frame still reads once, so it counts
    detach(): void;
}

const TYPING = 'input, select, textarea, [contenteditable=""], [contenteditable="true"]';
const CONTROL = 'a[href], button, summary, [role="button"], [role="switch"], [role="radio"]';

export function attachKeys(host: KeysHost): Keys {
    let left = false, right = false;
    let tapped: -1 | 0 | 1 = 0;                   // the last arrow pressed since a frame last looked
    const release = () => { left = right = false; };

    const onDown = (e: KeyboardEvent) => {
        host.interact();
        if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
        const t = e.target instanceof Element ? e.target : null;
        if (t?.closest(TYPING)) return;
        if (!host.timeKeys() && e.key !== 'm' && e.key !== 'M') return;
        const inMenu = t?.closest('#sky-menu') != null;
        if (e.shiftKey && !inMenu && e.key.startsWith('Arrow') && host.look(e.key as 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown')) {
            release();                                  // an arrow already held stops turning time
            e.preventDefault();
            return;
        }
        switch (e.key) {
            case 'ArrowRight': case 'ArrowLeft':
                if (inMenu) return;
                if (e.key === 'ArrowRight') { right = true; tapped = 1; } else { left = true; tapped = -1; }
                e.preventDefault();
                break;
            case 'n': case 'N':
                if (!e.repeat) host.now();
                break;
            case ' ':
                if (t?.closest(CONTROL)) return;            // Space presses the focused button, as usual
                if (!e.repeat) host.togglePause();
                e.preventDefault();
                break;
            case 'm': case 'M':
                if (!e.repeat) document.querySelector<HTMLElement>('[data-sky="menu-button"]')?.click();
                break;
        }
    };
    const onUp = (e: KeyboardEvent) => {
        if (e.key === 'ArrowRight') right = false;
        if (e.key === 'ArrowLeft') left = false;
    };

    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', release);
    document.addEventListener('visibilitychange', release);
    return {
        dir: () => {
            const held = right === left ? 0 : right ? 1 : -1;
            const t = tapped;
            tapped = 0;
            return held !== 0 ? held : t;
        },
        detach: () => {
            window.removeEventListener('keydown', onDown);
            window.removeEventListener('keyup', onUp);
            window.removeEventListener('blur', release);
            document.removeEventListener('visibilitychange', release);
        },
    };
}
