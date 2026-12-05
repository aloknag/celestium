// A wallpaper runs for days: when the 20 fps watchdog has sent it back to the 2D sky (a game, a video call), the GPU sky
// is tried again after 5 minutes; slow again soon after, the wait doubles, up to an hour. Once the sky has run well for
// 10 minutes, the next wait is 5 again. Pure; gl/wallpaperAgain.ts keeps the state and the timer.
export const RETRY = { firstMs: 5 * 60_000, maxMs: 60 * 60_000, healthyMs: 10 * 60_000 };

// previousMs: the last wait (null: none yet). upForMs: how long ago that wait ended and the GPU sky came back.
export const retryDelayMs = (previousMs: number | null, upForMs: number): number =>
    previousMs === null || upForMs >= RETRY.healthyMs ? RETRY.firstMs : Math.min(RETRY.maxMs, previousMs * 2);
