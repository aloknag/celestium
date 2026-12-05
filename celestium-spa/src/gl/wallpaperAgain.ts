// The wallpaper's retry of the GPU sky after the watchdog (lib/wallpaperRetry.ts): one timer per page.
import { retryDelayMs } from '../lib/wallpaperRetry';

let waitMs: number | null = null;
let broughtBackAt = 0;

export function retryLater(restart: () => void): () => void {
    waitMs = retryDelayMs(waitMs, Date.now() - broughtBackAt);
    const timer = window.setTimeout(() => { broughtBackAt = Date.now(); restart(); }, waitMs);
    return () => window.clearTimeout(timer);
}
