import { EQ, HEAD } from './common';

// The Earth in one pass: an analytic sphere impostor, so the limb is anti-aliased exactly at any
// resolution scale. Day albedo, night lights across a soft twilight, an ocean glint, a cloud shell with
// parallax and a shadow, the "you" pin and the atmosphere (a rim that glows blue by day and amber at
// the terminator, brighter looking toward the Sun). One light: the Sun.
export const EARTH_FS = `${HEAD}
${EQ}
in vec3 vWorld;
out vec4 outColor;

uniform mat4 uVP;
uniform vec3 uEye;
uniform vec3 uSun;            // unit vector toward the Sun
uniform mat3 uEarthRot;       // Earth-fixed to world
uniform float uPix;           // the same per radius of the Earth drawn
uniform vec3 uAt;             // where the Earth is drawn and how big (System; the origin and 1 in the Earth views)
uniform float uK;
uniform sampler2D uDay;
uniform sampler2D uLights;
uniform sampler2D uClouds;
uniform vec3 uYou;            // the pin, Earth-fixed unit vector
uniform float uCloudSpin;     // radians the cloud layer has drifted against the surface
uniform float uTime;          // seconds; 0 under reduced motion
uniform vec4 uFx;             // x earth, y lights, z atmosphere, w texture fade-in
uniform float uShell;         // 1: separate cloud shell (parallax and shadow), 0: clouds painted on the surface
uniform float uGrid;          // 1: debug graticule

const float R_CLOUD = 1.012;
const vec3 SUN_COL = vec3(1.0, 0.965, 0.90) * 1.7;
const vec3 SKY_BLUE = vec3(0.26, 0.50, 1.0);
const vec3 TWILIGHT = vec3(1.0, 0.50, 0.20);

vec3 rotZ(vec3 v, float a) {
    float c = cos(a), s = sin(a);
    return vec3(c * v.x - s * v.y, s * v.x + c * v.y, v.z);
}

void main() {
    vec3 ro = (uEye - uAt) / uK;
    vec3 rd = normalize(vWorld - uEye);
    float b = dot(ro, rd);
    float oc2 = dot(ro, ro);
    float h = sqrt(max(oc2 - b * b, 0.0));              // closest approach of the ray to the centre
    bool hit = h < 1.0;

    // The surface point; for a miss this is the closest point, so every pixel has a well-defined
    // normal and the texture derivatives stay continuous across the silhouette.
    float t = -b - sqrt(max(b * b - (oc2 - 1.0), 0.0));
    vec3 P = ro + rd * (hit ? t : -b);
    vec3 nW = normalize(P);
    vec3 nEF = nW * uEarthRot;                           // transpose: world to Earth-fixed
    float ndl = dot(nW, uSun);
    vec3 V = -rd;

    float fade = uFx.w;
    vec3 day = mix(vec3(0.012, 0.03, 0.07), sampleEq(uDay, nEF).rgb, fade);

    // Clouds: a shell just above the surface gives parallax; its shadow falls toward the night side.
    float cloud, shadow = 0.0;
    vec3 nC = nW;
    if (uShell > 0.5) {
        float tc = -b - sqrt(max(b * b - (oc2 - R_CLOUD * R_CLOUD), 0.0));
        nC = normalize(ro + rd * tc);
        cloud = sampleEq(uClouds, rotZ(nC * uEarthRot, uCloudSpin)).r;
        vec3 under = normalize(nW + uSun * (0.012 / max(ndl, 0.12)));
        shadow = sampleEq(uClouds, rotZ(under * uEarthRot, uCloudSpin)).r;
    } else {
        cloud = sampleEq(uClouds, rotZ(nEF, uCloudSpin)).r;
    }
    cloud *= fade;

    // Surface: wrapped Lambert (soft terminator) and an ocean glint where the albedo is blue.
    float wrap = clamp((ndl + 0.10) / 1.10, 0.0, 1.0);
    float ocean = smoothstep(0.0, 0.05, day.b - max(day.r, day.g));
    vec3 H = normalize(uSun + V);
    float glint = pow(max(dot(nW, H), 0.0), 110.0) * ocean * (1.0 - cloud) * smoothstep(0.0, 0.25, ndl);
    float sheen = pow(1.0 - max(dot(nW, V), 0.0), 4.0) * ocean * smoothstep(-0.1, 0.4, ndl);
    vec3 surf = day * SUN_COL * wrap * (1.0 - 0.42 * shadow * smoothstep(0.0, 0.3, ndl));
    surf += vec3(1.0, 0.93, 0.80) * glint * 1.4 + SKY_BLUE * sheen * 0.07;
    surf += day * 0.05 + vec3(0.0055, 0.0095, 0.021);     // earthlight: a cool, faint night side so the globe still reads as a sphere

    // Night lights, hidden under cloud, switched on across the twilight.
    float night = 1.0 - smoothstep(-0.20, 0.03, ndl);
    float lamp = sampleEq(uLights, nEF).r * fade;
    float flicker = 1.0 + 0.07 * sin(uTime * 1.3 + dot(nEF, vec3(41.0, 23.0, 37.0)));
    surf += vec3(1.0, 0.70, 0.38) * lamp * 1.15 * night * flicker * (1.0 - 0.7 * cloud) * uFx.y;

    // Twilight: a narrow band on the lit side of the terminator where the Sun is low. The surface is reddened
    // (not tinted), so the band stays dark and saturated and fades quickly.
    float tw = exp(-pow((ndl - 0.012) / 0.038, 2.0));
    surf = mix(surf, surf * vec3(1.75, 0.62, 0.30), tw * 0.8 * smoothstep(-0.03, 0.016, ndl));
    surf += TWILIGHT * tw * 0.020 * smoothstep(-0.02, 0.04, ndl);

    // Clouds on top, lit like the surface.
    float wrapC = clamp((dot(nC, uSun) + 0.08) / 1.08, 0.0, 1.0);
    vec3 cloudCol = vec3(0.97, 0.985, 1.0) * SUN_COL * wrapC * 0.72 * mix(vec3(1.0), vec3(1.55, 0.55, 0.26), tw * 0.8) + vec3(0.006, 0.008, 0.014);
    surf = mix(surf, cloudCol, cloud * 0.66);

    // The pin: a small bright dot with a halo, readable on both sides of the terminator.
    float k = 1.0 - dot(nEF, uYou);
    float pin = smoothstep(0.0011, 0.0003, k) * 1.1 + exp(-k * 2200.0) * 0.16;
    surf += vec3(1.0, 0.97, 0.90) * pin * uFx.x;

    if (uGrid > 0.5) {                                   // debug: where is each meridian on the screen?
        float w = max(fwidth(nEF.x) + fwidth(nEF.y) + fwidth(nEF.z), 1e-4) * 0.75;
        vec3 mer[4] = vec3[4](vec3(1.0, 0.0, 0.0), vec3(0.0, 1.0, 0.0), vec3(0.0, -1.0, 0.0), vec3(-1.0, 0.0, 0.0));
        vec3 col[4] = vec3[4](vec3(1.0, 0.1, 0.1), vec3(0.1, 1.0, 0.1), vec3(0.1, 1.0, 1.0), vec3(1.0, 0.1, 1.0));
        for (int i = 0; i < 4; i++) {
            vec3 side = vec3(-mer[i].y, mer[i].x, 0.0);           // normal of this meridian's plane
            float on = step(0.0, dot(nEF, mer[i])) * smoothstep(w * 1.5, w * 0.5, abs(dot(nEF, side)));
            surf = mix(surf, col[i], on * 0.9);
        }
        surf = mix(surf, vec3(1.0), smoothstep(w * 1.5, w * 0.5, abs(nEF.z)) * 0.8);              // equator
        for (int i = 1; i < 6; i++) {                                                             // every 30 degrees of longitude, faint
            float a = float(i) * 0.5235988;
            vec3 side = vec3(-sin(a), cos(a), 0.0);
            surf = mix(surf, vec3(0.8), 0.35 * step(0.0, dot(nEF, vec3(cos(a), sin(a), 0.0))) * smoothstep(w * 1.2, w * 0.4, abs(dot(nEF, side))));
        }
    }

    // Atmosphere. limb is 1 on the silhouette from both sides and decays outward / toward the disc centre.
    float limb = hit ? pow(1.0 - max(dot(nW, V), 0.0), 3.2) : exp(-(h - 1.0) / 0.034);
    vec3 nm = hit ? nW : normalize(ro + rd * -b);
    float ndlm = dot(nm, uSun);
    float lit = smoothstep(-0.30, 0.30, ndlm);
    float twm = exp(-pow(ndlm / 0.20, 2.0));
    float phase = 1.0 + 1.5 * pow(max(dot(rd, uSun), 0.0), 6.0);
    vec3 glow = mix(SKY_BLUE, TWILIGHT, twm * 0.75) * limb * lit * phase * 0.80 * uFx.z;

    float cov = clamp((1.0 - h) / uPix + 0.5, 0.0, 1.0);
    outColor = vec4(surf * cov * uFx.x + glow, cov * uFx.x);   // premultiplied: the planet is opaque once ignited (a fade is a fade, not a black disc), the glow is additive

    vec4 clip = uVP * vec4(P * uK + uAt, 1.0);
    gl_FragDepth = cov > 0.5 ? clip.z / clip.w * 0.5 + 0.5 : 1.0;
}
`;
