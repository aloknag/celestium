// Sun, Moon and the Earth's orientation hardly change in a quarter of a second of model time: the Earth turns 0.001
// degrees, 0.003 px on the screen. Working them out is still a good share of a frame on a slow phone (series of hundreds
// of terms, several times a frame), so the GPU landing asks again only when the time has moved by the tolerance. Time that
// moves faster (scrubbing, the DAY / MONTH / YEAR rates) is always computed afresh, and so is a jump back; a frozen clock
// computes once.
export function memoByTime<T>(fn: (date: Date) => T, tolMs = 250): (date: Date) => T {
    let at = NaN;
    let value: T | undefined;
    return (date: Date): T => {
        const t = date.getTime();
        if (value === undefined || !(Math.abs(t - at) < tolMs)) {      // !(x < y) also sends an invalid date down the slow path
            value = fn(date);
            at = t;
        }
        return value;
    };
}
