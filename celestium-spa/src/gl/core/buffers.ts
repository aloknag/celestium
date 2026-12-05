// Buffers and vertex arrays. Quads and the full-screen triangle use no buffers at all (gl_VertexID).

export interface Attrib {
    buffer: WebGLBuffer;
    loc: number;
    size: number;
    type?: number;          // default FLOAT
    normalized?: boolean;
    stride?: number;
    offset?: number;
    divisor?: number;       // 1 = per instance
}

export function makeBuffer(gl: WebGL2RenderingContext, data: BufferSource, usage: number = gl.STATIC_DRAW): WebGLBuffer {
    const b = gl.createBuffer();
    if (!b) throw new Error('createBuffer failed');
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, usage);
    return b;
}

export function makeVao(gl: WebGL2RenderingContext, attribs: Attrib[]): WebGLVertexArrayObject {
    const vao = gl.createVertexArray();
    if (!vao) throw new Error('createVertexArray failed');
    gl.bindVertexArray(vao);
    for (const a of attribs) {
        gl.bindBuffer(gl.ARRAY_BUFFER, a.buffer);
        gl.enableVertexAttribArray(a.loc);
        gl.vertexAttribPointer(a.loc, a.size, a.type ?? gl.FLOAT, a.normalized ?? false, a.stride ?? 0, a.offset ?? 0);
        if (a.divisor) gl.vertexAttribDivisor(a.loc, a.divisor);
    }
    gl.bindVertexArray(null);
    return vao;
}
