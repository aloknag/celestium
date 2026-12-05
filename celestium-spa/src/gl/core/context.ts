// WebGL2 context creation. Everything the renderer needs from the platform is decided here once.

export interface GlCaps {
    renderer: string;      // UNMASKED_RENDERER_WEBGL when exposed
    floatTarget: boolean;  // EXT_color_buffer_float: HDR render targets
    maxAniso: number;
}

export interface GlCtx { gl: WebGL2RenderingContext; caps: GlCaps }

// failIfMajorPerformanceCaveat makes a software rasteriser fail creation, which sends the page back
// to Canvas 2D instead of running a 3D scene at a slideshow rate.
export function createContext(canvas: HTMLCanvasElement): GlCtx | null {
    const gl = canvas.getContext('webgl2', {
        alpha: false,
        antialias: false,          // edges are analytic; the scene renders offscreen anyway
        depth: false,
        stencil: false,
        premultipliedAlpha: false,
        preserveDrawingBuffer: false,
        failIfMajorPerformanceCaveat: true,
    });
    if (!gl) return null;
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    return {
        gl,
        caps: {
            renderer: String(gl.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER)),
            floatTarget: gl.getExtension('EXT_color_buffer_float') !== null,
            maxAniso: aniso ? Number(gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)) : 1,
        },
    };
}

// A restored context starts without its extensions: HDR render targets are incomplete until EXT_color_buffer_float
// is requested again (found by scripts/capture/fallback.mjs, which loses the context twice).
export function reenableExtensions(gl: WebGL2RenderingContext): void {
    gl.getExtension('EXT_color_buffer_float');
    gl.getExtension('EXT_texture_filter_anisotropic');
}

// preventDefault on loss is what lets the browser fire "restored".
export function watchContext(canvas: HTMLCanvasElement, onLost: () => void, onRestored: () => void): () => void {
    const lost = (e: Event) => { e.preventDefault(); onLost(); };
    canvas.addEventListener('webglcontextlost', lost);
    canvas.addEventListener('webglcontextrestored', onRestored);
    return () => {
        canvas.removeEventListener('webglcontextlost', lost);
        canvas.removeEventListener('webglcontextrestored', onRestored);
    };
}
