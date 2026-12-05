// Entry of the lazy chunk: loaded with import() after the first Canvas 2D paint, only for /?gl=1.
import './gl.css';
export { createGlRenderer } from './renderer';
export { Credits as GlCredits, GlMenuSection } from './menu';
export type { GlHandle, GlOptions } from './renderer';
