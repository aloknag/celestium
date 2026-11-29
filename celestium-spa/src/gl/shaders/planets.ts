import { HEAD } from './common';

// The five wanderers: small lit discs with a faint halo and, when the Menu asks for one, a hairline ring in the active
// amber. One instanced draw; each instance's centre, tint and shape come from three small uniform arrays, so there is no
// buffer to keep in step. Additive like the Sun, depth tested so the Earth and the Moon hide the ones behind them.
// Sizes are screen sizes (CSS px): a planet is a point of light, not a body to scale.
export const PLANET_RING_PX = 9;       // the highlight ring's radius, CSS px: clear of the constellation name that sits 14 px off the ring
export const PLANET_HALO_REACH = 7;    // the quad reaches this many disc radii (or the ring, if larger) so the halo has faded out at its edge

export const PLANETS_VS = `${HEAD}
uniform mat4 uVP;
uniform vec3 uRight;
uniform vec3 uUp;
uniform vec4 uPos[5];      // xyz: centre (scene units); w: the quad's half size (scene units)
uniform vec4 uTint[5];     // rgb: colour (linear light); a: brightness
uniform vec4 uShape[5];    // x: disc radius, y: halo strength, z: highlight 0..1, w: quad uv per CSS px (all but w in quad uv, 1 = the quad's half size)
out vec2 vUv;
flat out vec4 vTint;
flat out vec4 vShape;
void main() {
    vec4 pos = uPos[gl_InstanceID];
    vTint = uTint[gl_InstanceID];
    vShape = uShape[gl_InstanceID];
    vec2 c = vec2(float(gl_VertexID & 1) * 2.0 - 1.0, float((gl_VertexID >> 1) & 1) * 2.0 - 1.0);
    vUv = c;
    gl_Position = uVP * vec4(pos.xyz + (uRight * c.x + uUp * c.y) * pos.w, 1.0);
}
`;

export const PLANETS_FS = `${HEAD}
in vec2 vUv;
flat in vec4 vTint;
flat in vec4 vShape;
out vec4 outColor;
const vec3 AMBER = vec3(1.0, 0.81, 0.54);
const float RING_PX = ${PLANET_RING_PX.toFixed(1)};
void main() {
    float r = length(vUv);
    float core = vShape.x;
    float aa = fwidth(r);
    float x = r / core;                                                    // 1 at the disc's edge
    float disc = 1.0 - smoothstep(core - aa, core + aa, r);                // about a pixel of edge, whatever the scale
    float lit = 1.0 - 0.22 * min(x * x, 1.0);                              // a hint of limb darkening: lit, not flat
    float halo = vShape.y * exp(-x * 0.8) * (1.0 - smoothstep(0.75, 1.0, r));
    vec3 col = vTint.rgb * vTint.a * (disc * lit + halo);
    float hi = vShape.z;
    if (hi > 0.0) {                                                        // the Menu's highlight: a hairline ring and a faint glow
        float rr = RING_PX * vShape.w;
        float line = 1.0 - smoothstep(0.5 * vShape.w, 0.5 * vShape.w + 1.5 * aa, abs(r - rr));
        float glow = exp(-pow(r / rr, 2.0) * 1.3);
        col += AMBER * hi * (0.85 * line + 0.14 * glow);
    }
    outColor = vec4(col, 0.0);
}
`;
