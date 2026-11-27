// GLSL shared by the passes. Everything is linear light until the composite pass.

export const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
`;

// Equirectangular lookups. u wraps (REPEAT) and v clamps. Where u jumps from 1 to 0 the screen-space
// derivative explodes and the sampler would pick the smallest mip, drawing a seam line; a second
// parametrisation that is continuous across that seam supplies the gradient there instead.
export const EQ = `
const float PI = 3.14159265358979;

vec4 sampleUV(sampler2D t, vec2 uv) {
    vec2 b = vec2(fract(uv.x + 0.5) - 0.5, uv.y);
    vec2 ax = dFdx(uv), ay = dFdy(uv), bx = dFdx(b), by = dFdy(b);
    bool alt = abs(ax.x) + abs(ay.x) > abs(bx.x) + abs(by.x);
    return textureGrad(t, uv, alt ? bx : ax, alt ? by : ay);
}

// n: unit direction in the body-fixed frame (x: lon 0, y: 90E, z: north).
vec4 sampleEq(sampler2D t, vec3 n) {
    float u = atan(n.y, n.x) * (0.5 / PI) + 0.5;
    float v = 0.5 - asin(clamp(n.z, -1.0, 1.0)) / PI;
    return sampleUV(t, vec2(u, v));
}
`;

// A camera-facing quad (4 vertices, TRIANGLE_STRIP, no buffers) around a centre, in world units.
export const BILLBOARD_VS = `${HEAD}
uniform mat4 uVP;
uniform vec3 uCenter;
uniform vec3 uRight;
uniform vec3 uUp;
uniform float uHalf;
out vec3 vWorld;
out vec2 vUv;
void main() {
    vec2 c = vec2(float(gl_VertexID & 1) * 2.0 - 1.0, float((gl_VertexID >> 1) & 1) * 2.0 - 1.0);
    vec3 p = uCenter + (uRight * c.x + uUp * c.y) * uHalf;
    vWorld = p;
    vUv = c;
    gl_Position = uVP * vec4(p, 1.0);
}
`;

// One oversized triangle that covers the screen.
export const FULLSCREEN_VS = `${HEAD}
out vec2 vUv;
void main() {
    vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
    vUv = p;
    gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;
