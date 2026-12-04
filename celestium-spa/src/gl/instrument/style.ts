// Class strings shared by the Instrument and the Manifesto, in the landing's skin.
export const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-night-sun';
export const RULE = 'border-t border-[rgba(190,205,255,0.16)]';
// The layer lights up in sequence: a CSS fade (gl.css .ignite), so it costs nothing per frame; none under reduced motion.
export const ignite = (reduced: boolean, delay: number, className = '') =>
    (reduced ? { className } : { className: `ignite ${className}`, style: { animationDelay: `${delay}s` } });
export const LINK = `text-night-sun underline decoration-[rgba(255,206,138,0.35)] underline-offset-4 hover:decoration-night-sun ${FOCUS}`;
