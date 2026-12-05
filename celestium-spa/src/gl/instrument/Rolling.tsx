// Rolling digits for the coordinate line. The old HUD's SlotCounter animates from JavaScript every frame, which over the
// live sky cost a throttled phone about ten frames a second; this roll is one CSS transform, run by the compositor
// (gl.css .digit). The outgoing digit is drawn from data-prev, so the text of the line is only ever the value. A digit
// that changes several times a second (ρ's third decimal) snaps: rolling, it was always caught half way.
import { useState } from 'react';
import type { ReactElement } from 'react';

const BOX = 'block h-[1em] w-[0.6em] overflow-hidden text-center';

function Digit({ char }: { char: string }): ReactElement {
    const [state, setState] = useState<{ char: string; prev: string | null; turn: number }>({ char, prev: null, turn: 0 });
    if (state.char !== char) setState({ char, prev: state.char, turn: state.turn + 1 });   // React's adjust-while-rendering
    return (
        <span className={BOX}>
            <span key={state.turn} data-prev={state.prev ?? undefined} className="digit">{state.char}</span>
        </span>
    );
}

// snap: how many of the last characters change without rolling.
export function Rolling({ value, snap = 0 }: { value: string; snap?: number }): ReactElement {
    return (
        <span className="flex leading-none">
            {Array.from(value, (char, i) => i < value.length - snap
                ? <Digit key={`${value.length}-${i}`} char={char} />
                : <span key={`${value.length}-${i}`} className={BOX}>{char}</span>)}
        </span>
    );
}
