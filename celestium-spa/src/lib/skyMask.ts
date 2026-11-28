// Where the ring hairline gives way. The Earth keeps one size in every pose (the picture does not pump), so the
// ring, which is tilted and rolled by the camera, sometimes reaches the screen edge or the overlay text: instead
// of zooming to avoid it, the hairline fades out near the edge and near the text, the way labels are hidden and
// the Sun's glow dims. 1 is drawn in full, 0 is not drawn.
import { distanceToRects } from './skyOverlayModel';
import type { Rect } from './skyOverlayModel';

export const EDGE_MARGIN = 12;     // px: fully drawn this far in from the screen edge, gone at the edge
export const TEXT_CLEAR = 4;       // px: gone this close to text
export const TEXT_FADE = 14;       // px: fully back this much further out

const smooth = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
};

export function maskAlpha(x: number, y: number, w: number, h: number, rects: Rect[]): number {
    const edge = Math.min(x, w - x, y, h - y);
    return smooth(0, EDGE_MARGIN, edge) * smooth(TEXT_CLEAR, TEXT_CLEAR + TEXT_FADE, distanceToRects(x, y, rects));
}
