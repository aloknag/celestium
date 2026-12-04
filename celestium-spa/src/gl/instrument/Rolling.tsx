// Rolling digits for the coordinate line. The old HUD's SlotCounter animates from JavaScript every frame, which over the
// live sky cost a throttled phone about ten frames a second; this roll is one CSS transform, run by the compositor
// (gl.css .digit). The outgoing digit is drawn from data-prev, so the text of the line is only ever the value.
import { useState } from 'react';
import type { ReactElement } from 'react';

function Digit({ char }: { char: string }): ReactElement {
    const [state, setState] = useState<{ char: string; prev: string | null; turn: number }>({ char, prev: null, turn: 0 });
    if (state.char !== char) setState({ char, prev: state.char, turn: state.turn + 1 });   // React's adjust-while-rendering
    return (
        <span className="block h-[1em] w-[0.6em] overflow-hidden text-center">
            <span key={state.turn} data-prev={state.prev ?? undefined} className="digit">{state.char}</span>
        </span>
    );
}

export function Rolling({ value }: { value: string }): ReactElement {
    return (
        <span className="flex leading-none">
            {Array.from(value, (char, i) => <Digit key={`${value.length}-${i}`} char={char} />)}
        </span>
    );
}
