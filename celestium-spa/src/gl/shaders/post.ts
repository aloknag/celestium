import { FULLSCREEN_VS, HEAD } from './common';

// Post: a quarter-resolution bright pass and two separable blurs feed ONE composite pass that also
// carries the grade (tone map, vignette, faint grain, dither) and the sRGB encode. Lite skips the blur.
export { FULLSCREEN_VS };

export const BRIGHT_FS = `${HEAD}
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uScene;
uniform vec2 uTexel;          // 1 / source size
uniform float uThreshold;
void main() {
    vec2 o = uTexel * 1.0;
    vec3 c = 0.25 * (texture(uScene, vUv + vec2(-o.x, -o.y)).rgb + texture(uScene, vUv + vec2(o.x, -o.y)).rgb
                   + texture(uScene, vUv + vec2(-o.x, o.y)).rgb + texture(uScene, vUv + vec2(o.x, o.y)).rgb);
    float l = max(c.r, max(c.g, c.b));
    float knee = 0.5 * uThreshold;
    float soft = clamp(l - uThreshold + knee, 0.0, 2.0 * knee);
    soft = soft * soft / (4.0 * knee + 1e-4);
    float k = max(soft, l - uThreshold) / max(l, 1e-4);
    outColor = vec4(c * k, 1.0);
}
`;

export const BLUR_FS = `${HEAD}
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uSrc;
uniform vec2 uDir;            // texel step: (1/w, 0) or (0, 1/h)
void main() {
    vec3 c = texture(uSrc, vUv).rgb * 0.2270270270;
    c += (texture(uSrc, vUv + uDir * 1.3846153846).rgb + texture(uSrc, vUv - uDir * 1.3846153846).rgb) * 0.3162162162;
    c += (texture(uSrc, vUv + uDir * 3.2307692308).rgb + texture(uSrc, vUv - uDir * 3.2307692308).rgb) * 0.0702702703;
    outColor = vec4(c, 1.0);
}
`;

export const COMPOSITE_FS = `${HEAD}
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform float uBloomAmt;      // 0 when the tier has no blur
uniform float uGrain;         // 0 when the tier has no grain
uniform float uTime;
uniform vec2 uRes;            // canvas px
uniform vec2 uCenter;         // dial centre, canvas px
uniform float uRadius;
uniform float uExposure;
uniform float uDim;           // 1, or less during the move into or out of My Sky
uniform vec3 uZoom;           // xy: the point pushed towards (uv); z: how far in (1: not at all)

vec3 aces(vec3 x) {
    return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}
vec3 oetf(vec3 c) {
    return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}
void main() {
    vec2 uv = uZoom.xy + (vUv - uZoom.xy) / uZoom.z;
    vec3 hdr = texture(uScene, uv).rgb;
    if (uBloomAmt > 0.0) hdr += texture(uBloom, uv).rgb * uBloomAmt;
    vec3 col = oetf(aces(hdr * uExposure));
    float r = length(gl_FragCoord.xy - uCenter) / uRadius;
    col *= mix(1.0, 0.80, smoothstep(0.9, 2.1, r)) * uDim;                // vignette: the room falls away
    float n = hash12(gl_FragCoord.xy + fract(uTime) * 61.7) - 0.5;
    col += n * (uGrain + 1.0 / 255.0);                                    // faint grain doubles as a dither
    outColor = vec4(col, 1.0);
}
`;
