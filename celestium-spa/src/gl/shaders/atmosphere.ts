import { HEAD } from './common';

// My Sky's air and ground, drawn over everything with premultiplied alpha. Above the horizon the air only adds light, in
// front of the stars, the Moon and the Sun as the real one is (so a daytime Moon's night side is blue sky, not a black
// disc). Below it the ground is opaque and hides what has set. A faint glow in the Earth's rim colour marks the horizon.
export const ATMOSPHERE_FS = `${HEAD}
in vec2 vUv;
out vec4 outColor;
uniform vec2 uRes;
uniform vec2 uTan;
uniform vec3 uRight;
uniform vec3 uUp;
uniform vec3 uFwd;
uniform vec3 uZenith;
uniform vec3 uSun;
uniform vec2 uLight;          // x day, y twilight, 0..1 (lib/skyMySky.ts daylight)
const vec3 RIM = vec3(0.26, 0.50, 1.0);

void main() {
    vec2 c = gl_FragCoord.xy / uRes * 2.0 - 1.0;
    vec3 dir = normalize(uFwd + uRight * (c.x * uTan.x) + uUp * (c.y * uTan.y));
    float h = dot(dir, uZenith);                                            // sine of the altitude
    float up = clamp(h, 0.0, 1.0);

    // a muted day: deeper overhead, paler towards the horizon, brighter round the Sun
    vec3 air = mix(vec3(0.11, 0.17, 0.27), vec3(0.018, 0.046, 0.12), pow(up, 0.55));
    float s = max(dot(dir, uSun), 0.0);
    air += vec3(1.0, 0.86, 0.62) * (pow(s, 90.0) * 0.14 + pow(s, 8.0) * 0.030);
    air *= uLight.x;

    // twilight: a warm band low on the Sun's side, a cool one all round
    vec3 flatDir = normalize(dir - uZenith * h + uZenith * 1e-5);
    vec3 flatSun = normalize(uSun - uZenith * dot(uSun, uZenith) + uZenith * 1e-5);
    float side = pow(max(dot(flatDir, flatSun), 0.0), 3.0);
    air += uLight.y * (exp(-up * 7.0) * vec3(0.34, 0.12, 0.03) * side + exp(-up * 3.0) * vec3(0.020, 0.030, 0.085));

    // the ground
    float aa = fwidth(h) + 1e-5;
    float below = clamp(0.5 - h / aa, 0.0, 1.0);                            // one pixel of edge at the horizon
    float deep = clamp(-h * 2.5, 0.0, 1.0);
    vec3 ground = mix(vec3(0.0050, 0.0064, 0.0105), vec3(0.0016, 0.0020, 0.0036), deep);
    ground += uLight.x * mix(vec3(0.016, 0.019, 0.022), vec3(0.006, 0.007, 0.009), deep) + uLight.y * vec3(0.003, 0.002, 0.002) * (1.0 - deep);

    float glow = exp(-abs(h) / 0.012) * 0.045 + exp(-up / 0.08) * 0.012 * (1.0 - below);
    outColor = vec4(mix(air, ground, below) + RIM * glow, below);
}
`;
