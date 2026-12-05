import { EQ, HEAD } from './common';

// Deep sky: the Milky Way panorama in galactic coordinates over the same indigo grade as the 2D
// landing, and the catalogue stars as point sprites at infinity.

export const SKY_FS = `${HEAD}
${EQ}
in vec2 vUv;
out vec4 outColor;
uniform vec2 uRes;
uniform vec2 uShift;
uniform vec2 uTan;
uniform float uMirror;        // +1 physical, -1 mirror
uniform vec3 uRight;
uniform vec3 uUp;
uniform vec3 uFwd;
uniform mat3 uSceneToGal;
uniform sampler2D uMilky;
uniform float uGain;
uniform float uGcU;           // u of the galactic centre in the panorama
uniform vec2 uCenter;         // dial centre, render-target px
uniform float uRadius;
void main() {
    vec2 ndc = gl_FragCoord.xy / uRes * 2.0 - 1.0;
    vec2 c = ndc - uShift;
    c.x *= uMirror;
    vec3 dir = normalize(uFwd + uRight * (c.x * uTan.x) + uUp * (c.y * uTan.y));
    vec3 g = uSceneToGal * dir;
    float l = atan(g.y, g.x);
    float b = asin(clamp(g.z, -1.0, 1.0));
    vec3 mw = sampleUV(uMilky, vec2(uGcU - l / (2.0 * PI), 0.5 - b / PI)).rgb;
    float r = length(gl_FragCoord.xy - uCenter) / uRadius;
    vec3 bg = mix(vec3(0.0037, 0.0056, 0.0176), vec3(0.0012, 0.0018, 0.0044), smoothstep(0.0, 1.5, r));
    outColor = vec4(bg + mw * uGain, 1.0);
}
`;

export const STARS_VS = `${HEAD}
layout(location = 0) in vec3 aDir;       // J2000 unit vector (int16, normalised)
layout(location = 1) in vec2 aMagCol;    // uint8 normalised: magnitude code, colour code
uniform mat3 uSkyRot;                    // J2000 equatorial to scene
uniform mat3 uView;                      // rotation part of the view matrix
uniform mat4 uProj;
uniform float uPx;                       // device pixels per CSS pixel at this render scale
uniform float uTime;
uniform float uGain;
out vec3 vColor;

vec3 starColor(float bv) {
    const vec3 c0 = vec3(0.62, 0.74, 1.00), c1 = vec3(0.86, 0.91, 1.00), c2 = vec3(1.00, 0.97, 0.90);
    const vec3 c3 = vec3(1.00, 0.84, 0.62), c4 = vec3(1.00, 0.66, 0.40);
    if (bv < 0.0) return mix(c0, c1, clamp((bv + 0.4) / 0.4, 0.0, 1.0));
    if (bv < 0.5) return mix(c1, c2, bv / 0.5);
    if (bv < 1.0) return mix(c2, c3, (bv - 0.5) / 0.5);
    return mix(c3, c4, clamp((bv - 1.0) / 0.6, 0.0, 1.0));
}

float hash(float x) { return fract(sin(x * 91.3458) * 47453.5453); }

void main() {
    float mag = aMagCol.x * 255.0 / 20.0 - 2.0;
    float bv = aMagCol.y * 255.0 / 100.0 - 0.5;
    vec4 clip = uProj * vec4(uView * (uSkyRot * normalize(aDir)), 0.0);
    gl_Position = clip.xyww;             // at infinity: depth 1
    float flux = pow(10.0, -0.4 * (mag - 1.0));
    float h = hash(float(gl_VertexID));
    float tw = 1.0 + 0.16 * sin(uTime * (1.4 + 2.6 * h) + 6.2832 * hash(h * 7.0));
    float faint = smoothstep(6.4, 9.5, mag);                          // decorative stars (magnitude 7 and up): tiny and dim
    gl_PointSize = clamp(1.2 + 1.3 * log2(1.0 + 5.0 * flux), 1.2, 4.6) * uPx * mix(1.0, 1.1, faint);
    float lum = clamp(0.16 + 0.95 * sqrt(flux), 0.0, 1.0);
    lum = mix(lum, 0.34 + 0.16 * hash(h * 13.0), faint);                // decorative stars: a visible dim dot, never as bright as a catalogue star
    vColor = starColor(bv) * lum * tw * uGain;
}
`;

export const STARS_FS = `${HEAD}
in vec3 vColor;
out vec4 outColor;
void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float d = dot(p, p);
    outColor = vec4(vColor * exp(-d * 3.4) * smoothstep(1.0, 0.75, d), 0.0);
}
`;
