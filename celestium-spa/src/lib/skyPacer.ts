// The wallpaper's frame cap (?wallpaper=1): at most 30 frames a second. The display calls back at its own rate, and a
// frame is drawn once a cap's interval has passed since the last drawn one, with a little slack so that the display's
// own timing (59.94 Hz, jitter) never pushes a frame to the next callback. 0 means no cap.
export const WALLPAPER_FRAME_MS = 1000 / 30;
const SLACK_MS = 3;

export const frameDue = (sinceDrawnMs: number, capMs: number): boolean => capMs === 0 || sinceDrawnMs >= capMs - SLACK_MS;
