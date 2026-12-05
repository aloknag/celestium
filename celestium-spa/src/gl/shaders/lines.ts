import { HEAD } from './common';

// Hairlines: each segment is a screen-space quad with analytic edge coverage, so a line is exactly
// as thick as asked (a fraction of a CSS pixel at high DPR) without MSAA. Depth-tested against the
// bodies so the far side of the ring passes behind the Earth. The Sun's constellation sector glows
// amber, and the ring can draw itself outward from the Sun (ignition). In My Sky (uSkyTick > 0) the viewer is at the ring's
// centre, where a radial tick is seen end on: its offset becomes height off the ecliptic, uSkyTick times as long; segments
// behind the viewer are dropped.
export const LINES_VS = `${HEAD}
layout(location = 0) in vec3 aA;
layout(location = 1) in vec3 aB;
layout(location = 2) in vec4 aColor;
layout(location = 3) in vec2 aLonKind;
layout(location = 4) in float aMask;     // 0..1: the hairline gives way near the screen edge and near text (skyMask.ts)
uniform mat4 uVP;
uniform float uScale;         // ring radius in Earth radii: the geometry is built on a unit ring
uniform float uMoonScale;     // Moon ring radius in Earth radii
uniform float uCss;           // render-target pixels per CSS pixel
uniform vec2 uRes;            // render-target px
uniform float uHair;          // line width in render-target px
uniform float uSunLon;
uniform vec2 uSector;         // the Sun's sector, [start, end) in degrees, end may exceed 360
uniform float uReveal;        // 0..1: ring drawn outward from the Sun
uniform float uGain;
uniform float uMoonGain;      // on the Moon ring's segments only
uniform float uSkyTick;
out float vDist;
out vec4 vColor;

vec2 screenOf(vec3 p) {
    vec4 c = uVP * vec4(p, 1.0);
    return (c.xy / c.w * 0.5 + 0.5) * uRes;
}

vec3 placed(vec3 p, float kind) {
    if (uSkyTick <= 0.0 || kind < 0.5 || kind > 3.5) return p;
    float r = length(p.xy);
    return vec3(p.xy / r, (r - 1.0) * uSkyTick);
}

void main() {
    float lon = aLonKind.x;
    float kind = aLonKind.y;
    float sc = kind > 3.5 ? uMoonScale : uScale;
    vec4 ca = uVP * vec4(placed(aA, kind) * sc, 1.0);
    vec4 cb = uVP * vec4(placed(aB, kind) * sc, 1.0);
    if (min(ca.w, cb.w) <= 0.05) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vDist = 0.0; vColor = vec4(0.0); return; }
    vec2 sa = (ca.xy / ca.w * 0.5 + 0.5) * uRes;
    vec2 sb = (cb.xy / cb.w * 0.5 + 0.5) * uRes;
    vec2 d = sb - sa;
    float len = length(d);
    d = len > 1e-4 ? d / len : vec2(1.0, 0.0);
    vec2 n = vec2(-d.y, d.x);
    float side = (gl_VertexID & 1) == 0 ? -1.0 : 1.0;
    bool atB = (gl_VertexID & 2) != 0;
    float pad = uHair * 0.5 + 1.0;
    vec2 s = (atB ? sb : sa) + n * side * pad + d * (atB ? 0.5 : -0.5);
    vec4 c = atB ? cb : ca;
    gl_Position = vec4((s / uRes * 2.0 - 1.0) * c.w, c.z, c.w);
    vDist = side * pad;

    float alpha = aColor.a;
    vec3 rgb = aColor.rgb;
    if (kind > 0.5 && kind < 2.5) {                                                // 1 and 10 degree ticks: thin them as they crowd
        float per = kind < 1.5 ? 1.0 : 10.0;
        float a0 = radians(lon), a1 = radians(lon + per);
        float spacing = length(screenOf(vec3(cos(a1), sin(a1), 0.0) * uScale) - screenOf(vec3(cos(a0), sin(a0), 0.0) * uScale)) / uCss;
        alpha *= smoothstep(2.6, 4.4, spacing);
    }
    if (kind > 0.5 && kind < 3.5) alpha *= smoothstep(1.5, 5.0, length(sb - sa) / uCss);                   // a tick seen edge-on is a smear, not a tick
    float inSector = step(mod(lon - uSector.x + 360.0, 360.0), uSector.y - uSector.x);
    if (kind < 0.5 || kind > 2.5 && kind < 3.5) {                                  // ring and sector ticks
        rgb = mix(rgb, vec3(1.0, 0.81, 0.54), inSector);
        alpha *= 1.0 + 2.2 * inSector;
    }
    float away = abs(mod(lon - uSunLon + 540.0, 360.0) - 180.0) / 180.0;           // 0 at the Sun, 1 opposite
    alpha *= smoothstep(uReveal * 1.04 + 0.02, uReveal * 1.04 - 0.06, away) * uGain * aMask * (kind > 3.5 ? uMoonGain : 1.0);
    vColor = vec4(rgb, alpha);
}
`;

export const LINES_FS = `${HEAD}
in float vDist;
in vec4 vColor;
out vec4 outColor;
uniform float uHair;
void main() {
    float cov = clamp(uHair * 0.5 + 0.5 - abs(vDist), 0.0, 1.0);
    outColor = vec4(vColor.rgb * vColor.a * cov, 0.0);
}
`;
