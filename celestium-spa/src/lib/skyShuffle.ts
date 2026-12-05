// The wallpaper's order of views (gl/wallpaperOrder.ts): every view once per round, in random order, and never the same
// one twice running. Pure: the randomness is passed in.
export interface ShuffleBag<T> { left: readonly T[]; last: T | null }

export const emptyBag = <T>(): ShuffleBag<T> => ({ left: [], last: null });

export function drawShuffled<T>(bag: ShuffleBag<T>, items: readonly T[], random: () => number = Math.random): { item: T; bag: ShuffleBag<T> } {
    let left = bag.left;
    if (left.length === 0) {                                // a new round: Fisher-Yates
        const p = [...items];
        for (let i = p.length - 1; i > 0; i--) {
            const j = Math.floor(random() * (i + 1));
            [p[i], p[j]] = [p[j], p[i]];
        }
        // not the view just shown first: swapped with any later place, which keeps every allowed order equally likely
        if (p.length > 1 && p[0] === bag.last) {
            const k = 1 + Math.floor(random() * (p.length - 1));
            [p[0], p[k]] = [p[k], p[0]];
        }
        left = p;
    }
    const [item, ...rest] = left;
    return { item, bag: { left: rest, last: item } };
}
