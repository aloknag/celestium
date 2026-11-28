import { HEAD } from './common';

// The Sun is a light and a glyph, not to scale: a small bright disc with limb darkening and a soft,
// warm halo. No streaks, no lens flare. HDR values let the bloom pass lift it.
export const SUN_FS = `${HEAD}
in vec2 vUv;
out vec4 outColor;
uniform float uIntensity;
void main() {
    float r = length(vUv);                                 // Earth radii: the billboard is 1 across its half
    // An overexposed core with no edge, a narrow warm glow and a faint corona: restrained, not a blob.
    float core = 1.0 / (1.0 + pow(r / 0.075, 4.0));
    float glow = exp(-r * r * 90.0) * 0.9 + exp(-r * r * 14.0) * 0.10;
    float corona = exp(-pow(r / 0.42, 1.4)) * 0.035;
    vec3 hot = vec3(1.0, 0.95, 0.85) * core * 6.0;
    vec3 warm = vec3(1.0, 0.72, 0.40) * (glow + corona);
    outColor = vec4((hot + warm) * smoothstep(1.0, 0.7, r) * uIntensity, 0.0);
}
`;
