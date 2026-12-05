// The wallpaper's stage (?wallpaper=1). The page is laid out as a screen about 1080 px on its short side and scaled up to
// fill bigger ones, so type and hairlines keep their size as seen from the desk: 1 on a 1080p screen or smaller, 2 on 4K
// at 100 %, 4/3 on 1440p and 5120x1440. It is drawn with at most about 2560x1440 pixels; the browser scales those up.
export const screenScale = (w: number, h: number): number => Math.max(1, Math.min(w, h) / 1080);

export const PIXEL_BUDGET = 2560 * 1440;

// The device pixels per stage px: the asked-for ratio, lowered as far as the budget needs.
export const budgetRatio = (w: number, h: number, ratio: number): number => Math.min(ratio, Math.sqrt(PIXEL_BUDGET / (w * h)));
