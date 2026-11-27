import { HEAD } from './common';

// The Sun is a light and a glyph, not to scale: a small bright disc with limb darkening and a soft,
// warm halo. No streaks, no lens flare. HDR values let the bloom pass lift it.
export const SUN_FS = `${HEAD}
in vec2 vUv;
out vec4 outColor;
uniform float uIntensity;
void main() {
    float r = length(vUv);
    float rd = r / 0.115;
    float core = smoothstep(1.0, 0.86, rd);
    float limb = 0.55 + 0.45 * sqrt(max(1.0 - rd * rd, 0.0));
    vec3 disc = vec3(1.0, 0.93, 0.78) * core * limb * 8.0;
    float g = exp(-r * r * 110.0) * 1.6 + exp(-r * r * 22.0) * 0.32 + exp(-r * 4.2) * 0.05 * smoothstep(1.0, 0.6, r);
    outColor = vec4((disc + vec3(1.0, 0.72, 0.38) * g) * uIntensity, 0.0);
}
`;
