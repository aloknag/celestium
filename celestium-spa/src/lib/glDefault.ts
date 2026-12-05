// The one switch that decides whether the GPU sky is what a visitor gets without a URL switch. Off until Wave F part 2.
//   Off: / is the Canvas 2D landing, /cosmos and /help the old pages; ?gl=1 opts in to the new ones.
//   On:  / is the GPU sky, /cosmos and /help the new pages, preload hints go into index.html (vite-plugins/gpuPreload.ts);
//        ?gl=0 gives the Canvas 2D landing and the new pages with the flat Instrument.
// Read by lib/glParams.ts (the routes, the Menu and the router's transitions follow it) and vite.config.ts.
export const GPU_BY_DEFAULT: boolean = false;
