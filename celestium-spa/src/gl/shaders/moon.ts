import { EQ, HEAD } from './common';

// The Moon at its true size ratio: an analytic sphere, lit by the same Sun vector as the Earth
// (Lommel-Seeliger-leaning, so the full Moon is flat like the real one), plus earthshine on the dark
// side proportional to how much of the Earth is lit as seen from the Moon.
export const MOON_FS = `${HEAD}
${EQ}
in vec3 vWorld;
in vec2 vUv;
out vec4 outColor;

uniform mat4 uVP;
uniform vec3 uEye;
uniform vec3 uCenter;
uniform float uRadius;
uniform vec3 uSun;
uniform mat3 uMoonRot;        // Moon-fixed to world (libration included)
uniform float uPix;
uniform float uEarthshine;    // 0..1
uniform sampler2D uMoon;
uniform vec2 uFx;             // x moon, y texture fade-in
uniform vec3 uRight;          // camera right, for the disc
uniform float uDisc;          // 0: a sphere seen in perspective; more (the quad's half over the radius): My Sky's disc facing the observer, round anywhere on a wide screen

const vec3 SUN_COL = vec3(1.0, 0.965, 0.90) * 1.7;

void main() {
    vec3 ro = (uEye - uCenter) / uRadius;
    vec3 rd = normalize(vWorld - uEye);
    float b = dot(ro, rd);
    float oc2 = dot(ro, ro);
    float h = sqrt(max(oc2 - b * b, 0.0));
    bool hit = h < 1.0;
    float t = -b - sqrt(max(b * b - (oc2 - 1.0), 0.0));
    vec3 n = normalize(ro + rd * (hit ? t : -b));
    if (uDisc > 0.0) {
        vec2 q = vUv * uDisc;
        h = length(q);
        vec3 v = normalize(uEye - uCenter);
        vec3 side = normalize(uRight - v * dot(uRight, v));
        n = normalize(side * q.x + cross(v, side) * q.y + v * sqrt(max(1.0 - h * h, 0.0)));
        rd = -v;
    }
    vec3 nM = n * uMoonRot;

    float tex = mix(0.30, sampleEq(uMoon, nM).r, uFx.y);
    float albedo = pow(tex, 2.2) * 2.6;                   // the map is sRGB-encoded grey

    float mu0 = max(dot(n, uSun), 0.0);
    float mu = max(dot(n, -rd), 0.04);
    float lunar = mix(mu0, 2.0 * mu0 / (mu0 + mu), 0.75);
    vec3 col = albedo * SUN_COL * lunar;
    float rim = mix(0.62, 1.0, smoothstep(0.0, 0.45, mu));        // limb darkening: a darker edge separates the Moon from whatever it touches

    vec3 toEarth = normalize(-uCenter);
    col += (albedo + 0.025) * vec3(0.60, 0.74, 1.0) * uEarthshine * 0.50 * max(dot(n, toEarth), 0.0);   // faint, readable blue-grey on the dark side (the tone curve crushes darks, so it is set by eye)

    float cov = clamp((1.0 - h) * uRadius / uPix + 0.5, 0.0, 1.0);
    col *= rim;
    outColor = vec4(col * cov * uFx.x, cov * uFx.x);
    vec4 clip = uVP * vec4(uCenter + n * uRadius, 1.0);
    gl_FragDepth = cov > 0.5 ? clip.z / clip.w * 0.5 + 0.5 : 1.0;
}
`;
