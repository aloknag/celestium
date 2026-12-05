// Shader programs with a uniform-location cache.

export interface Prog {
    p: WebGLProgram;
    loc(name: string): WebGLUniformLocation | null;
}

function compile(gl: WebGL2RenderingContext, type: number, src: string, name: string): WebGLShader {
    const s = gl.createShader(type);
    if (!s) throw new Error(`${name}: createShader failed`);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(s);
        gl.deleteShader(s);
        throw new Error(`${name}: ${type === gl.VERTEX_SHADER ? 'vertex' : 'fragment'} shader: ${log}`);
    }
    return s;
}

export function createProgram(gl: WebGL2RenderingContext, name: string, vs: string, fs: string): Prog {
    const v = compile(gl, gl.VERTEX_SHADER, vs, name);
    const f = compile(gl, gl.FRAGMENT_SHADER, fs, name);
    const p = gl.createProgram();
    if (!p) throw new Error(`${name}: createProgram failed`);
    gl.attachShader(p, v);
    gl.attachShader(p, f);
    gl.linkProgram(p);
    gl.deleteShader(v);
    gl.deleteShader(f);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        const log = gl.getProgramInfoLog(p);
        gl.deleteProgram(p);
        throw new Error(`${name}: link: ${log}`);
    }
    const cache = new Map<string, WebGLUniformLocation | null>();
    return {
        p,
        loc(n: string) {
            if (!cache.has(n)) cache.set(n, gl.getUniformLocation(p, n));
            return cache.get(n) ?? null;
        },
    };
}
