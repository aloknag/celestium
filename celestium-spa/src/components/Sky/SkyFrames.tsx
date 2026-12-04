import type { ReactElement } from 'react';
import type { FrameMode } from '../../lib/glParams';

interface SkyFramesProps {
    frame: FrameMode | undefined;                 // undefined: the GPU landing is not on screen, so there is nothing to choose
    onFrame: (f: FrameMode) => void;
}

const FRAMES: ReadonlyArray<{ frame: FrameMode; text: string; title: string }> = [
    { frame: 'float', text: 'FLOAT', title: 'Float: the stars hold still and the Earth turns beneath them' },
    { frame: 'stand', text: 'STAND', title: 'Stand: ride the Earth and watch the sky turn around you' },
    { frame: 'dial', text: 'DIAL', title: 'Dial: look straight down, a clock face' },
    { frame: 'mysky', text: 'MY SKY', title: 'My Sky: stand at your pin and look up' },
];

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-night-sun';

// The point-of-view chips of the GPU landing. No z-index on purpose: above the canvases (they come earlier in the page),
// below the overlay (z-10), so the Menu panel opens over them instead of under them. Keep the geometry in sync with lib/skyOverlayModel.ts: bottom-left
// from 768 px, centred above the sentence on phones, bottom-left and low in short windows.
export function SkyFrames({ frame, onFrame }: SkyFramesProps): ReactElement | null {
    if (frame === undefined) return null;
    return (
        <div
            data-sky="frames"
            role="group"
            aria-label="Point of view"
            style={{ whiteSpace: 'nowrap' }}       // four chips on a phone: "MY SKY" must not break (inline, so the default stylesheet is untouched)
            className="pointer-events-auto absolute bottom-[102px] left-1/2 flex -translate-x-1/2 gap-2 md:bottom-[26px] md:left-7 md:translate-x-0 [@media(max-height:479.98px)]:bottom-2"
        >
            {FRAMES.map(f => {
                const active = frame === f.frame;
                return (
                    <button
                        key={f.frame}
                        type="button"
                        aria-pressed={active}
                        title={f.title}
                        onClick={() => onFrame(f.frame)}
                        className={`relative h-[34px] min-w-[58px] touch-manipulation rounded-full border bg-[rgba(16,21,38,0.5)] px-2.5 font-sky-mono text-[11px] tracking-[0.12em] backdrop-blur-[6px] transition-all duration-200 before:absolute before:-inset-1 before:content-[''] ${FOCUS} ${
                            active
                                ? 'border-[rgba(255,206,138,0.55)] text-night-sun shadow-[0_0_16px_rgba(255,206,138,0.18)]'
                                : 'border-[rgba(190,205,255,0.16)] text-night-dim hover:text-night-text'
                        }`}
                    >
                        {f.text}
                    </button>
                );
            })}
        </div>
    );
}
