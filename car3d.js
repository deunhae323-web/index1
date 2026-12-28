/* 자동차 테마: 미리 빛을 구워 둔 밤거리 + 차 실내. 실시간으로는 위치, 도로 반사, 빗방울, 조명 세기만 계산 */
const SEG = 48, N = 5, LOOP = SEG * N, EYE = 1.25;
const HEAD = '#version 300 es\nprecision highp float; precision highp int;\n';
const COMMON = `
  uniform vec4 P; uniform float uEye, uMir, uBk; uniform sampler2D tSky; uniform vec3 uLc;
  vec3 dec(vec3 c) { return pow(c, vec3(2.2)) * 8.; }
  vec2 skyUv(vec3 d) { vec2 a = d.xz / max(d.y, .001); return vec2(.5 + a.x * .5 + (uBk < 0. ? .3 : 0.), 1. - (a.y + .04)); }
  vec3 skyFog(vec3 d) { vec2 u = skyUv(vec3(d.x, d.y, max(d.z, 0.))); u.y = min(u.y, .9); return pow(textureLod(tSky, u, 5.5).rgb, vec3(2.2)) * 4.; }
  vec3 haze(vec3 c, vec3 d) { float f = 1. - exp(-pow(d.y / 185., 1.35)); return mix(c, skyFog(d) * 1.05, f * .86); }`;
const PROJ = `
  uniform vec4 P; vec4 proj(vec3 d) { float n = .25, f = 420.; return vec4(P.x * d.x + P.z * d.y, P.y * d.z + P.w * d.y, (f + n) / (f - n) * d.y - 2. * f * n / (f - n), d.y); }`;
const SH = {
  city: [`layout(location=0) in vec3 a; layout(location=1) in vec2 u; uniform vec3 uOff; ${PROJ}
    uniform float uEye, uMir, uBk; uniform vec2 uCam; out vec2 v; out vec3 d;
    void main() { vec3 w = a * 163.835 + uOff; d = vec3(w.x - uCam.x, uBk * w.y, uMir * w.z - uEye); v = vec2(u.x, 1. - u.y); gl_Position = proj(d); }`,
    `in vec2 v; in vec3 d; out vec4 o; uniform sampler2D t0, t1; uniform float uK; ${COMMON}
    void main() { vec3 c = dec(texture(t0, v).rgb) * uK; c *= 1.12 / (1. + .62 * max(c.r, max(c.g, c.b))); c += pow(texture(t1, v).r, 2.2) * 8. * uLc; o = vec4(haze(c, d), 1.); }`],
  car: [`layout(location=0) in vec3 a; layout(location=1) in vec2 u; uniform vec3 uOff; uniform float uDir; ${PROJ}
    uniform float uEye, uMir, uBk; uniform vec2 uCam; out vec2 v; out vec3 d;
    void main() { vec3 w = a * 163.835; w.xy *= uDir; w += uOff; d = vec3(w.x - uCam.x, uBk * w.y, uMir * w.z - uEye); v = vec2(u.x, 1. - u.y); gl_Position = proj(d); }`,
    `in vec2 v; in vec3 d; out vec4 o; uniform sampler2D t0; uniform vec3 uLit; ${COMMON}
    void main() { o = vec4(haze(dec(texture(t0, v).rgb) * uLit, d), 1.); }`],
  sky: [`out vec2 q; void main() { q = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.); gl_Position = vec4(q, .9999, 1.); }`,
    `in vec2 q; out vec4 o; ${COMMON}
    void main() { vec3 d = vec3((q.x - P.z) / P.x, 1., (q.y - P.w) / P.y); d.z *= uMir; vec2 u = skyUv(d); u.y = clamp(u.y, .002, .955); o = vec4(pow(textureLod(tSky, u, 0.).rgb, vec3(2.2)) * 4., 1.); }`],
  road: [`uniform float uEye, uBk; uniform vec2 uCam; uniform vec4 uRd; ${PROJ} out vec2 w; out vec3 d;
    void main() { vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1); w = vec2(mix(uRd.x, uRd.y, c.x), mix(.4, 330., c.y)); d = vec3(w.x - uCam.x, w.y, -uEye); w.y = uCam.y + uBk * w.y; gl_Position = proj(d); }`,
    `in vec2 w; in vec3 d; out vec4 o; uniform sampler2D tRef, tL, tA, tN; uniform vec4 uRd; uniform vec2 uRes; uniform float uT, uWet; uniform vec4 uCar[9]; ${COMMON}
    float band(float x, float a, float b, float f) { return smoothstep(a - f, a + f, x) - smoothstep(b - f, b + f, x); }
    void main() {
      float Y = w.y, seg = mod(Y, ${LOOP}.), fx = fwidth(w.x) * .7 + .004, fy = fwidth(w.y) * .7 + .01;
      vec4 n1 = texture(tN, w * vec2(.11, .083)), n2 = texture(tN, w * vec2(.9, .77)), n3 = texture(tN, w * vec2(3.1, 2.7));
      vec2 lu = vec2((w.x - uRd.x) / (uRd.y - uRd.x), 1. - seg / ${LOOP}.);
      vec3 li = pow(texture(tL, lu).rgb, vec3(2.2)) * 4. + pow(texture(tA, lu).r, 2.2) * 4. * uLc;
      // 아스팔트 결 + 차바퀴 자국
      float tr = exp(-pow((abs(w.x) - .78) / .28, 2.)) + exp(-pow((abs(w.x - 3.25) - .78) / .28, 2.));
      float al = .16 + .14 * n3.g + .10 * n2.r - .035 * tr; float pud = smoothstep(.50, .66, n1.r + .10 * (n2.r - .5) + .05 * tr) * uWet;
      vec3 alb = vec3(al) * mix(1., .55, uWet * .6 + .4 * pud);
      // 차선
      float wear = .55 + .45 * smoothstep(.25, .6, n2.g), W = 0., Ye = 0.;
      Ye = band(w.x, -1.86, -1.74, fx) + band(w.x, -1.62, -1.50, fx);
      float ds = band(mod(Y, 8.), 1., 4.4, fy); W += (band(w.x, 1.60, 1.73, fx) + band(w.x, -5.05, -4.92, fx)) * ds;
      Ye += band(w.x, 4.80, 4.92, fx) + band(w.x, -8.32, -8.20, fx);
      float ix = band(seg, ${2 * SEG + 11.2}, ${2 * SEG + 30.8}, .1); W *= 1. - ix; Ye *= 1. - ix;
      float cw = (band(seg, ${2 * SEG + 13}., ${2 * SEG + 16.4}, fy) + band(seg, ${2 * SEG + 26}., ${2 * SEG + 29.4}, fy)) * band(mod(w.x, 1.), .0, .5, fx) + band(seg, ${2 * SEG + 10.6}, ${2 * SEG + 11}., fy) * step(-1.7, w.x);
      W = max(W, cw); alb = mix(alb, vec3(.62, .62, .58), clamp(W, 0., 1.) * wear); alb = mix(alb, vec3(.62, .36, .05), clamp(Ye, 0., 1.) * wear);
      // 다른 차 밑 그림자
      float ao = 1.; for (int i = 0; i < 9; i++) { vec4 c = uCar[i]; vec2 q = max(abs(vec2(w.x - c.x, uBk * d.y - c.y)) - vec2(c.z, c.w) + .25, 0.); ao *= 1. - .85 * exp(-dot(q, q) * 5.); }
      vec3 c = li * alb * ao;
      // 젖은 바닥 반사
      vec3 v = normalize(-d); vec2 nm = (n2.ba - .5) * .6 + (n3.ba - .5) * .35; nm *= mix(1., .16, pud);
      float ca = clamp(v.z, 0., 1.), F = .03 + .97 * pow(1. - ca, 5.);
      vec2 s = gl_FragCoord.xy / uRes; float k = 1. / max(d.y, 1.2), rg = mix(1., .22, pud);
      vec2 of = vec2(nm.x * .055, nm.y * .16) * (.35 + 2.2 * k); vec3 r = vec3(0.); float tw = 0., j = fract(sin(dot(gl_FragCoord.xy, vec2(12.99, 78.23))) * 43758.5);
      for (int i = 0; i < 6; i++) { float t = (float(i) + j) / 6. - .42, wt = 1. - abs(t); r += textureLod(tRef, s + of + vec2(0., t * .16 * rg), 1.2 + 2.2 * rg).rgb * wt; tw += wt; }
      r = min(r / tw, vec3(6.));
      c += r * F * mix(.26 + .26 * n2.r, .92, pud) * mix(.25, 1., uWet) * mix(ao, 1., .5);
      o = vec4(haze(c, d), 1.); }`],
  glow: [`uniform float uEye, uMir, uBk; uniform vec2 uCam; layout(location=0) in vec4 a; layout(location=1) in vec4 b; ${PROJ} out vec2 q; out vec3 c;
    void main() { vec2 k = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; q = k; vec3 d = vec3(a.x - uCam.x, uBk * a.y, uMir * a.z - uEye); c = b.rgb * smoothstep(.6, 3., d.y); d.xz += k * a.w * vec2(b.w, 1.); d.y -= .15; gl_Position = proj(d); }`,
    `in vec2 q; in vec3 c; out vec4 o; void main() { float r = length(q); if (r > 1.) discard; float g = pow(1. - r, 2.2); o = vec4(c * (g * .16 + exp(-r * r * 60.) * 1.3), 0.); }`],
  down: [`out vec2 q; void main() { vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.); q = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`,
    `in vec2 q; out vec4 o; uniform sampler2D t0; uniform vec2 px; void main() { vec3 c = vec3(0.); for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) c += textureLod(t0, q + vec2(x, y) * px, 0.).rgb * (x == 0 ? 2. : 1.) * (y == 0 ? 2. : 1.); o = vec4(min(c / 16., vec3(12.)), 1.); }`],
  up: [`out vec2 q; void main() { vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.); q = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`,
    `in vec2 q; out vec4 o; uniform sampler2D t0; uniform vec2 px; uniform float uG; void main() { vec3 c = vec3(0.); for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) c += textureLod(t0, q + vec2(x, y) * px, 0.).rgb * (x == 0 ? 2. : 1.) * (y == 0 ? 2. : 1.); o = vec4(c / 16. * uG, 1.); }`],
  pack: [`out vec2 q; void main() { vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.); q = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`,
    `in vec2 q; out vec4 o; uniform sampler2D a, b, c, d; uniform float uRgb; void main() { o = uRgb > .5 ? vec4(texture(a, q).rgb, texture(d, q).r) : vec4(texture(a, q).r, texture(b, q).r, texture(c, q).r, texture(d, q).r); }`],
  fin: [`out vec2 q; void main() { vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.); q = vec2(p.x * .5 + .5, .5 - p.y * .5); gl_Position = vec4(p, 0., 1.); }`,
    `in vec2 q; out vec4 o; uniform sampler2D tW, tB, tM, tA, tR, tL, tC; uniform vec2 uV; uniform vec4 uR; uniform float uS[11], uT, uRain, uSpd, uWip, uVer; uniform vec4 uWa, uWb; uniform vec3 uLc, uNl, uNr, uDash; uniform vec2 uVp, uShk; uniform vec4 uM0; uniform vec2 uM1;
    float h1(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    vec2 h2(vec2 p) { float n = h1(p); return vec2(n, h1(p + n + 7.1)); }
    /* 유리 위 물방울 높이 */
    float beads(vec2 u, float am) { float h = 0.; for (int i = 0; i < 3; i++) { float s = i == 0 ? 17. : i == 1 ? 34. : 62.; vec2 g = u * s + float(i) * 13.7, id = floor(g), r = h2(id + float(i) * 31.); vec2 f = fract(g) - .5 - (r - .5) * .5;
        float life = fract(r.x * 7. + uT * (.02 + .03 * r.y)), gr = smoothstep(0., .25, life) * smoothstep(1., .9, life), R = (.10 + .26 * fract(r.y * 9.7)) * gr; float on = step(1. - am * (i == 0 ? .34 : i == 1 ? .5 : .3), fract(r.x * 23.1 + r.y)); f.y *= .86;
        float d = length(f); h = max(h, on * sqrt(max(0., 1. - d * d / max(R * R, 1e-5))) * R / s); } return h; }
    float runs(vec2 u, float am) { float h = 0.; for (int i = 0; i < 2; i++) { vec2 s = i == 0 ? vec2(9., 2.) : vec2(15., 3.1); float cx = floor(u.x * s.x + float(i) * 5.3), r0 = h1(vec2(cx, 3. + float(i))); float y = u.y * s.y - uT * (.10 + .12 * r0) + r0 * 9.; vec2 id = vec2(cx, floor(y)), r = h2(id + 71. * float(i)); if (r.x > am * .62) continue;
        vec2 f = vec2(fract(u.x * s.x + float(i) * 5.3) - .5, fract(y)); float t = fract(uT * (.13 + .09 * r.y) + r.x * 11.), py = .12 + .72 * (t + .13 * sin(t * 12.6)), wob = (r.y - .5) * .5 + .06 * sin(u.y * 34. + r.y * 40.);
        vec2 e = vec2(f.x - wob, (f.y - py) * s.x / s.y * .82); float R = .17, d = length(e); h = max(h, sqrt(max(0., 1. - d * d / (R * R))) * R / s.x);
        float tl = step(f.y, py) * smoothstep(0., .04, f.y) * smoothstep(py - .55, py, f.y), w = .085 * tl; h = max(h, sqrt(max(0., 1. - e.x * e.x / max(w * w, 1e-6))) * w / s.x * .55); } return h; }
    float wsince(vec2 p, vec4 w, out float bl) {   // 와이퍼: 마지막으로 지나간 뒤 흐른 시간, 날개 모양
      vec2 e = p - w.xy; float L = length(e), a = degrees(atan(-e.y, e.x)), inR = smoothstep(w.z * 1.0, w.z * .985, L) * smoothstep(w.z * .2, w.z * .215, L); float A0 = 176., A1 = w.w, u = clamp((A0 - a) / (A0 - A1), 0., 1.), D = .78, tu = u * D, td = 2. * D - u * D, t = uWip, c = 9.;
      float si = t > td ? t - td : t > tu ? t - tu : t + c - td; if (a < A1 - .4 || a > 180. || a < 0.) inR = 0.;
      float m = t < D ? t / D : t < 2. * D ? 2. - t / D : 0.; m = m * m * (3. - 2. * m); float ba = radians(mix(A0, A1, m)); vec2 dr = vec2(cos(ba), -sin(ba)); float al = dot(e, dr), pr = abs(dot(e, vec2(-dr.y, dr.x)));
      bl = smoothstep(.0052, .0022, pr) * smoothstep(w.z * 1.01, w.z * .99, al) * smoothstep(w.z * .18, w.z * .2, al) + smoothstep(.0042, .002, pr) * step(0., al) * step(al, w.z * .6); bl = min(bl, 1.) * step(.0001, m);
      return mix(20., si, inR); }
    vec3 wd(vec2 u, float lod) { return textureLod(tW, vec2(u.x, 1. - u.y), lod).rgb; }
    vec3 bloom(vec2 u) { u.y = 1. - u.y; return textureLod(tB, u, 0.).rgb; }
    vec3 tone(vec3 x) { x *= 1.12; float l = dot(x, vec3(.25, .6, .15)); vec3 a = clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); return a; }
    float dc(float v, int i) { return pow(v, 2.2) * uS[i]; }
    void main() {
      vec2 i = (q * uV - uR.xy) / uR.zw; vec4 am = texture(tA, i), A = texture(tR, i), B = texture(tL, i), C = texture(tC, i); float in_ = clamp(C.a * 1.01, 0., 1.), hd = am.a;
      vec3 g = vec3(0.);
      if (in_ < .995) {
        vec2 u = q + uShk, p = vec2(i.x, i.y * .625); vec2 off = vec2(0.); float wet = 0., bl = 0.;
        if (uRain > .01) {
          float b1, b2, s1 = wsince(p, uWa, b1), s2 = wsince(p, uWb, b2), si = min(s1, s2), a = uRain * smoothstep(.15, 8.5, si); bl = max(b1, b2);
          vec2 e = vec2(.0009, 0.); vec2 gp = p * 1.6; float r0 = max(beads(gp, a), runs(gp, a)), rx = max(beads(gp + e, a), runs(gp + e, a)), ry = max(beads(gp + e.yx, a), runs(gp + e.yx, a)); 
          off = vec2(rx - r0, ry - r0) / e.x; off = clamp(off, -1.6, 1.6); wet = smoothstep(0., .0025, r0); }
        vec2 m = (u - uVp) * vec2(uV.x / uV.y, 1.); float r = length(m); vec2 mb = (u - uVp) * r * uSpd * .044;   // 옆으로 갈수록 길어지는 잔상
        vec2 du = u - off * .13 * wet; float jt = h1(gl_FragCoord.xy * .37 + fract(uT)) - .5; vec3 c = vec3(0.);
        if (wet > .3) c = wd(clamp(du, 0., 1.), 1.6) * 1.05; else { vec2 px = mb * vec2(textureSize(tW, 0)); float lo = clamp(log2(length(px) / 9.) + .6, 0., 3.); for (int k = 0; k < 9; k++) c += wd(u - mb * ((float(k) + .5 + jt * .35) / 9. - .5), lo); c /= 9.; }
        // 물방울 테두리와 반짝임
        if (wet > 0.) { float ed = clamp(length(off) * .62, 0., 1.); c *= mix(1., 1. - .5 * ed * ed, wet); c += (uNl * max(0., -off.x) + uNr * max(0., off.x)) * .05 * wet; c += vec3(.55, .6, .7) * smoothstep(.75, 1.15, off.y * -.8 - off.x * .4) * .22 * wet; }
        // 내리는 빗줄기
        if (uRain > .01) { float an = atan(m.y, m.x) * 34., rr = pow(r + .02, .32) * 5.; for (int k = 0; k < 2; k++) { float f = float(k); vec2 g2 = vec2(an * (1. + f * .8) + f * 9., rr * (1. + f * .5) - uT * (2.6 + 5. * uSpd)), id = floor(g2); float hh = h1(id + f * 17.); vec2 fr = fract(g2); c += step(.78, hh) * smoothstep(.5, .42, abs(fr.x - .5) * (9. + 14. * hh) ) * smoothstep(0., .5, fr.y) * smoothstep(1., .8, fr.y) * smoothstep(.12, .45, r) * uRain * (bloom(u) * .10 + .010); } }
        c += bloom(u) * .66 + vec3(.010, .011, .018);
        // 유리에 묻은 빛 번짐
        c = mix(c, vec3(.004), bl * .94);
        if (hd > .003) { float e = uVer; vec2 hu = vec2(u.x + (u.x - uVp.x) * .15, e - (q.y - e) * 4.5 - .01); vec3 rf = wd(hu, 3.6) * .30 + wd(hu + vec2(.02, -.05), 5.) * .22;
          vec3 hc = pow(am.rgb, vec3(2.2)) * uS[0] * .10 + rf; c = mix(c, hc + bloom(u) * .3 + vec3(.003), hd); }
        g = c; }
      vec3 k = vec3(0.);
      if (in_ > .003) {
        vec3 a = pow(am.rgb, vec3(2.2)) * uS[0]; float l = dot(a, vec3(.3, .55, .15)); vec3 ch = clamp(a / max(l, .0008), 0., 2.2); ch = mix(vec3(1.), ch, .55);
        float R = dc(A.r, 1) + dc(A.g, 2) + dc(A.b, 3) + dc(A.a, 4) + dc(B.r, 5) + dc(B.g, 6) + dc(B.b, 7) + dc(B.a, 8);
        k = a * .62 + ch * (R * uLc + dc(C.r, 9) * uNl + dc(C.g, 10) * uNr) + pow(C.b, 2.2) * uDash;
        // 룸미러
        vec2 mq = vec2((i.x - uM0.x) / uM0.z, (i.y - uM0.y - (i.x - uM0.x) * uM1.x) / uM0.w); vec2 af = min(mq, 1. - mq); float mm = smoothstep(0., .06, af.y) * smoothstep(0., .02, af.x);
        if (mm > 0.) { vec2 mu = vec2(mq.x, 1. - mq.y); vec3 rv = textureLod(tM, mu, .8).rgb + textureLod(tM, mu, 3.).rgb * .22;
          vec2 rw = abs(mq - vec2(.5, .46)) - vec2(.40 - .05 * (.5 - mq.y), .40); float gl = smoothstep(.035, -.02, max(rw.x * .8, rw.y * .5)); k = mix(k, k * .5 + rv * .62 * vec3(.86, .93, 1.) * mix(.05, 1., gl) + .003, mm); } }
      vec3 c = mix(g, k, in_); vec2 vg = q - .5; c *= 1. - dot(vg, vg) * .55; c = pow(tone(c), vec3(1. / 2.2));
      o = vec4(c + (h1(gl_FragCoord.xy + fract(uT) * 61.) - .5) / 200., 1.); }`],
};
const lin = h => [1, 3, 5].map(i => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2);

export class Car3D {
  constructor(canvas) {
    const gl = this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' }); if (!gl) throw new Error('WebGL2 없음');
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('HDR 화면 미지원');
    if (gl.getParameter(gl.MAX_TEXTURE_SIZE) < 2560) throw new Error('텍스처 크기 부족');
    this.cv = canvas; this.aniso = gl.getExtension('EXT_texture_filter_anisotropic'); this.y = 6; this.v = 0; this.t = 0; this.scale = 1; this.slow = 0; this.dash = 1;
    this.prog = {}; for (const n in SH) this.prog[n] = this.program(...SH[n]);
    this.fb = gl.createFramebuffer(); this.fb2 = gl.createFramebuffer(); this.vao0 = gl.createVertexArray();
  }
  program(vs, fs) {
    const gl = this.gl, p = gl.createProgram(), mk = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, HEAD + s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(o)); gl.attachShader(p, o); };
    mk(gl.VERTEX_SHADER, vs); mk(gl.FRAGMENT_SHADER, fs); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const n = gl.getActiveUniform(p, i).name; u[n.replace('[0]', '')] = gl.getUniformLocation(p, n); } return { p, u };
  }
  tex(im, o = {}) {
    const gl = this.gl, t = gl.createTexture(), G = o.gray; gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, G ? gl.R8 : gl.RGBA8, G ? gl.RED : gl.RGBA, gl.UNSIGNED_BYTE, im);
    this.par(o.mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR, o.rep ? gl.REPEAT : gl.CLAMP_TO_EDGE); if (o.mip) { gl.generateMipmap(gl.TEXTURE_2D); if (this.aniso && o.an) gl.texParameterf(gl.TEXTURE_2D, this.aniso.TEXTURE_MAX_ANISOTROPY_EXT, o.an); }
    return t;
  }
  par(min, wrap) { const gl = this.gl; for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, min], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, wrap], [gl.TEXTURE_WRAP_T, wrap]]) gl.texParameteri(gl.TEXTURE_2D, k, v); }
  async load(ver) {
    const gl = this.gl, small = (navigator.deviceMemory || 8) <= 4 || Math.min(innerWidth, innerHeight) < 600, B = n => `car/${n}?v=${ver}`;
    const img = async (n, half) => { const r = await fetch(B(n)); if (!r.ok) throw new Error(n); const b = await r.blob(), o = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }; let im = await createImageBitmap(b, o); if (half && small) { const s = im; im = await createImageBitmap(s, { ...o, resizeWidth: s.width / 2, resizeHeight: s.height / 2, resizeQuality: 'high' }); s.close(); } return im; };
    const [meta, bin] = await Promise.all([fetch(B('geo.json')).then(r => r.json()), fetch(B('geo.bin')).then(r => r.arrayBuffer())]); this.m = meta;
    const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(bin, 0, meta.vbytes), gl.STATIC_DRAW);
    const ib = gl.createBuffer(), max = Math.max(...meta.pieces.map(p => p.count / 4)), ix = new Uint32Array(max * 6 + meta.cidx); for (let i = 0; i < max; i++) ix.set([0, 1, 2, 0, 2, 3].map(k => i * 4 + k), i * 6); ix.set(new Uint32Array(new Uint16Array(bin, meta.vbytes, meta.cidx)), max * 6); this.cbase = max * 6;
    const vao = off => { const v = gl.createVertexArray(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.SHORT, true, 12, off * 12); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.UNSIGNED_SHORT, true, 12, off * 12 + 8); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); return v; };
    gl.bindVertexArray(this.vao0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW); gl.bindVertexArray(null);
    for (const p of [...meta.pieces, ...Object.values(meta.cars)]) p.vao = vao(p.start);
    this.gb = gl.createBuffer(); this.gv = gl.createVertexArray(); gl.bindVertexArray(this.gv); gl.bindBuffer(gl.ARRAY_BUFFER, this.gb); gl.bufferData(gl.ARRAY_BUFFER, 96 * 32, gl.DYNAMIC_DRAW); for (const i of [0, 1]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16); gl.vertexAttribDivisor(i, 1); } gl.bindVertexArray(null);
    const up = async (n, o, half) => { const im = await img(n, half), t = this.tex(im, o); im.close(); return t; }, jobs = [];
    for (const p of meta.pieces) jobs.push(up(`${p.n}.webp`, { mip: 1, an: 8 }, true).then(t => p.t0 = t), up(`${p.n}l.webp`, { mip: 1, an: 4, gray: 1 }).then(t => p.t1 = t));
    for (const n in meta.cars) jobs.push(up(`${n}.webp`, { mip: 1, an: 4 }).then(t => meta.cars[n].t0 = t));
    for (const [k, n, o] of [['sky', 'sky.webp', { mip: 1 }], ['rl', 'road.webp', { rep: 1 }], ['ra', 'roadl.webp', { rep: 1, gray: 1 }], ['nz', 'noise.webp', { mip: 1, rep: 1, an: 8 }], ['amb', 'in-amb.webp', {}]]) jobs.push(up(n, o).then(t => this[k] = t));
    const G = {}; for (const n of ['r0', 'r1', 'r2', 'r3', 'r4', 'l0', 'l1', 'l2', 'nl', 'nr', 'dash', 'in', 'hood']) jobs.push(up(`in-${n}.webp`, { gray: 1 }).then(t => G[n] = t));
    await Promise.all(jobs);
    const [w, h] = meta.size, pk = (a, b, c, d, rgb) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h); this.par(gl.LINEAR, gl.CLAMP_TO_EDGE); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.viewport(0, 0, w, h); const q = this.use('pack'); [a, b, c, d].forEach((x, i) => this.bind(q, 'abcd'[i], x, i)); gl.uniform1f(q.u.uRgb, rgb ? 1 : 0); this.tri(); return t; };
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); this.iA = pk(this.amb, G.hood, G.hood, G.hood, 1); this.iR = pk(G.r0, G.r1, G.r2, G.r3); this.iL = pk(G.r4, G.l0, G.l1, G.l2); this.iC = pk(G.nl, G.nr, G.dash, G.in); for (const t of [this.amb, ...Object.values(G)]) gl.deleteTexture(t);
    this.traffic = [['taxi', 0, 21, 0], ['sedan', 3.25, 48, -1.6], ['bus', 3.3, 118, -2.2], ['taxi', 3.25, 176, -1.9], ['sedan', -3.35, 60, 1], ['taxi', -6.6, 120, 1.15], ['bus', -6.65, 190, .9], ['sedan', -3.35, 215, 1], ['sedan', 0, -30, 0]].map(([k, x, y, s]) => ({ k, x, y, s }));
    this.ready = true;
  }
  use(n) { const p = this.prog[n]; this.gl.useProgram(p.p); return p; }
  bind(p, n, t, i) { const gl = this.gl; if (!p.u[n]) return; gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(p.u[n], i); }
  tri() { this.gl.bindVertexArray(this.vao0); this.gl.drawArrays(this.gl.TRIANGLES, 0, 3); }
  /* r: 실내 그림이 놓이는 자리 {x,y,w,h} (CSS px) */
  resize(W, H, r, dpr) {
    this.W = W; this.H = H; this.r = r; const gl = this.gl, k = Math.min(dpr, Math.sqrt(2.7e6 / (W * H)), 2560 / r.w * 1.15); const cw = Math.round(W * k), ch = Math.round(H * k); if (this.cv.width !== cw || this.cv.height !== ch) { this.cv.width = cw; this.cv.height = ch; }
    const F = r.w / 2 / this.m.g.tx, cx = r.x + r.w / 2, hy = r.y + r.h * this.m.g.hor; this.P = [2 * F / W, 2 * F / H, 2 * cx / W - 1, 1 - 2 * hy / H]; this.vp = [cx / W, hy / H];
    const s = Math.min(k, Math.sqrt(1.5e6 / (W * H))) * this.scale; this.rt(Math.max(64, Math.round(W * s)), Math.max(64, Math.round(H * s)));
  }
  rt(w, h) {
    if (this.rw === w && this.rh === h) return; this.rw = w; this.rh = h; const gl = this.gl; for (const o of this.rts || []) o.t ? gl.deleteTexture(o.t) : gl.deleteRenderbuffer(o.r); this.rts = [];
    const T = (w, h, mip) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, mip ? 6 : 1, gl.R11F_G11F_B10F, w, h); this.par(mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR, gl.CLAMP_TO_EDGE); const o = { t, w, h }; this.rts.push(o); return o; };
    const RB = (f, s, w, h) => { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); s ? gl.renderbufferStorageMultisample(gl.RENDERBUFFER, s, f, w, h) : gl.renderbufferStorage(gl.RENDERBUFFER, f, w, h); this.rts.push({ r }); return r; };
    const ms = Math.min(4, gl.getParameter(gl.MAX_SAMPLES)); this.main = T(w, h, 1); this.msC = RB(gl.R11F_G11F_B10F, ms, w, h); this.msD = RB(gl.DEPTH_COMPONENT24, ms, w, h); this.ref = T(w >> 1, h >> 1, 1); this.refD = RB(gl.DEPTH_COMPONENT24, 0, w >> 1, h >> 1);
    this.mm = T(768, 192, 1); this.mmD = RB(gl.DEPTH_COMPONENT24, 0, 768, 192); this.mr = T(384, 96, 1); this.mrD = RB(gl.DEPTH_COMPONENT24, 0, 384, 96); this.fresh = 0;
    this.bl = []; let a = w >> 1, b = h >> 1; for (let i = 0; i < 6 && b > 6; i++) { this.bl.push(T(a, b)); a >>= 1; b >>= 1; }
  }
  common(p, mir) { const gl = this.gl, u = p.u, back = this.bk < 0; gl.uniform1f(u.uBk, this.bk); gl.uniform4fv(u.P, back ? this.MP : this.P); gl.uniform1f(u.uEye, EYE + this.bob); gl.uniform1f(u.uMir, mir); gl.uniform2f(u.uCam, this.cx, this.y); gl.uniform3fv(u.uLc, this.lc); this.bind(p, 'tSky', this.sky, 7); }
  scene(mir) {
    const gl = this.gl, B = this.bk; gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND);
    let p = this.use('car'); this.common(p, mir);
    for (const c of this.traffic) { const y = c.y, g = this.m.cars[c.k]; if (y * B < -12 || y * B > 260) continue; const on = c.x < -2; gl.bindVertexArray(g.vao); this.bind(p, 't0', g.t0, 0); gl.uniform3f(p.u.uOff, c.x, y, 0); gl.uniform1f(p.u.uDir, on ? -1 : 1); const l = .55 + .5 * this.lampAt(this.y + y + 2, 1); gl.uniform3f(p.u.uLit, l, l * .96, l * .92); gl.drawElements(gl.TRIANGLES, g.ic, gl.UNSIGNED_INT, (this.cbase + g.io) * 4); }
    p = this.use('city'); this.common(p, mir); gl.uniform1f(p.u.uK, 1); const s0 = Math.floor(this.y / SEG);
    for (let i = 0; i < (B < 0 ? 4 : mir < 0 ? 5 : 7); i++) for (const g of this.m.pieces) { const s = s0 + i * B; if (g.seg !== ((s % N) + N) % N) continue; gl.bindVertexArray(g.vao); this.bind(p, 't0', g.t0, 0); this.bind(p, 't1', g.t1, 1); gl.uniform3f(p.u.uOff, 0, s * SEG - this.y, 0); gl.drawElements(gl.TRIANGLES, g.count * 1.5, gl.UNSIGNED_INT, 0); }
    p = this.use('sky'); this.common(p, mir); gl.depthFunc(gl.LEQUAL); this.tri(); gl.depthFunc(gl.LESS);
  }
  lampAt(y, r) { const a = this.m.lamps[r ? 'R' : 'L']; let s = 0; for (const u of a) { const d = ((y - u) % SEG + SEG * 1.5) % SEG - SEG / 2; s += Math.exp(-d * d / 40); } return s; }
  glows(mir) {
    const gl = this.gl, B = this.bk, g = [], add = (x, y, z, r, c, k, ar = 1) => { y *= B; if (y > .5 && y < 250 && g.length < 96 * 8) { const f = Math.exp(-Math.pow(y / 190, 1.3)) * k; g.push(x, y * B, z, r, c[0] * f, c[1] * f, c[2] * f, ar); } }, s0 = Math.floor(this.y / SEG);
    for (let i = 0, s = s0; i < (B < 0 ? 4 : 6); i++, s += B) for (const [sd, x] of [['R', this.m.lampX[1]], ['L', this.m.lampX[0]]]) for (const u of this.m.lamps[sd]) add(x, s * SEG + u - this.y, 7.42, 2.3, this.lc, 3.4);
    for (const c of this.traffic) for (const [q, , col, e] of this.m.cars[c.k].e) { if (e < 1.05) continue; const on = c.x < -2, d = on ? -1 : 1, front = q[1] > 2.5, y = c.y + d * q[1]; if (front !== (B > 0 ? on : !on)) continue; const br = front ? 1.5 : 1 + this.brk * (c === this.traffic[0] ? 1.3 : 0); add(c.x + d * q[0], y, q[2], front ? 1.25 : .62, col, (front ? 3.2 : 1.5) * br * (e < 1.6 ? .3 : 1)); }
    if (!g.length) return; const p = this.use('glow'); this.common(p, mir); gl.bindVertexArray(this.gv); gl.bindBuffer(gl.ARRAY_BUFFER, this.gb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array(g)); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, g.length / 8); gl.depthMask(true); gl.disable(gl.BLEND);
  }
  pass(t, d) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.t, 0); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d); gl.viewport(0, 0, t.w, t.h); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); }
  mips(t) { const gl = this.gl; gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, t.t); gl.generateMipmap(gl.TEXTURE_2D); }
  road(o, ref, w, h) {
    const gl = this.gl, p = this.use('road'); this.common(p, 1); this.bind(p, 'tRef', ref.t, 0); this.bind(p, 'tL', this.rl, 1); this.bind(p, 'tA', this.ra, 2); this.bind(p, 'tN', this.nz, 3); gl.uniform4f(p.u.uRd, this.m.road[0], this.m.road[1], 0, 0); gl.uniform2f(p.u.uRes, w, h); gl.uniform1f(p.u.uWet, .55 + .45 * o.rain);
    gl.uniform4fv(p.u.uCar, this.traffic.flatMap(c => { const l = c.k === 'bus' ? 4.75 : 2.3; return [c.x, c.y + (c.x < -2 ? -l : l), c.k === 'bus' ? 1.2 : .9, l]; })); gl.bindVertexArray(this.vao0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  /* o: {dt, speed(m/s), lamp:'#', vfd:'#', rain 0~1, play, still} */
  frame(o) {
    if (!this.ready || !this.P) return; const gl = this.gl, dt = o.dt; this.t += o.still ? 0 : dt; const T = this.t % 3600; this.lc = lin(o.lamp).map(v => v * 1.12);
    this.v += (o.speed - this.v) * Math.min(1, dt * .8); const sp = this.v; this.y += sp * dt; if (this.y > LOOP * 50) this.y -= LOOP * 50;
    this.cx = .10 * Math.sin(T * .21) + .05 * Math.sin(T * .47); const am = o.still ? 0 : Math.min(1, sp / 11); this.bob = am * (.007 * Math.sin(T * 5.3) + .004 * Math.sin(T * 9.1 + 1)); this.shk = [am * .0004 * Math.sin(T * 7.7), am * (.0007 * Math.sin(T * 6.1) + .0004 * Math.sin(T * 13.3))];
    this.brk = Math.max(0, Math.sin(T * .17) - .8) * 5; const k = sp / 11;
    this.traffic.forEach((c, i) => { if (!i) c.y = 20 + 5.5 * Math.sin(T * .17) + 2 * Math.sin(T * .39); else if (!c.x) c.y = -24 + 5 * Math.sin(T * .13 + 2); else if (c.x > 0) { c.y += c.s * k * dt; if (c.y < -100) c.y += 324; } else { c.y -= (sp + 10 * c.s * Math.min(1, .25 + k)) * dt; if (c.y < -100) c.y += 319 + 50 * Math.abs(Math.sin(T)); } });
    // 1) 룸미러에 비칠 뒤쪽 거리 (두 장에 한 번)
    if (!(this.fresh++ % 2) || o.still) {
      this.bk = -1; const m = this.m.g.mir, asp = (m[1][0] - m[0][0]) * 1.6 / (m[3][1] - m[0][1]), tx = .42; this.MP = [1 / tx, asp / tx, 0, -.12];
      this.pass(this.mr, this.mrD); this.scene(-1); this.glows(-1); this.mips(this.mr);
      this.pass(this.mm, this.mmD); this.scene(1); this.road(o, this.mr, 768, 192); this.glows(1); this.mips(this.mm);
    }
    // 2) 도로에 비칠 거리, 창밖
    this.bk = 1; this.pass(this.ref, this.refD); this.scene(-1); this.glows(-1); this.mips(this.ref);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb2); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, this.msC); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.msD); gl.viewport(0, 0, this.rw, this.rh); gl.clear(gl.DEPTH_BUFFER_BIT); this.scene(1); this.road(o, this.ref, this.rw, this.rh); this.glows(1);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.fb2); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.fb); gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.main.t, 0); gl.blitFramebuffer(0, 0, this.rw, this.rh, 0, 0, this.rw, this.rh, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.bindTexture(gl.TEXTURE_2D, this.main.t); gl.generateMipmap(gl.TEXTURE_2D);
    // 3) 빛 번짐
    gl.disable(gl.DEPTH_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); let p = this.use('down'), src = this.main; for (const b of this.bl) { gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, b.t, 0); gl.viewport(0, 0, b.w, b.h); this.bind(p, 't0', src.t, 0); gl.uniform2f(p.u.px, 1 / src.w, 1 / src.h); this.tri(); src = b; }
    p = this.use('up'); gl.enable(gl.BLEND); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA); gl.blendColor(0, 0, 0, .55); for (let i = this.bl.length - 1; i > 0; i--) { const a = this.bl[i], b = this.bl[i - 1]; gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, b.t, 0); gl.viewport(0, 0, b.w, b.h); this.bind(p, 't0', a.t, 0); gl.uniform2f(p.u.px, 1 / a.w, 1 / a.h); gl.uniform1f(p.u.uG, 1); this.tri(); } gl.disable(gl.BLEND);
    // 4) 유리와 실내
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.cv.width, this.cv.height); p = this.use('fin'); const u = p.u, r = this.r, g = this.m.g;
    this.bind(p, 'tW', this.main.t, 0); this.bind(p, 'tB', this.bl[0].t, 1); this.bind(p, 'tA', this.iA, 2); this.bind(p, 'tR', this.iR, 3); this.bind(p, 'tL', this.iL, 4); this.bind(p, 'tC', this.iC, 5); this.bind(p, 'tM', this.mm.t, 6);
    gl.uniform2f(u.uV, this.W, this.H); gl.uniform4f(u.uR, r.x, r.y, r.w, r.h); gl.uniform1f(u.uT, T); gl.uniform1f(u.uRain, o.rain * .64); gl.uniform1f(u.uSpd, o.still ? 0 : k); this.wip = o.still ? 5 : T % 9; gl.uniform1f(u.uWip, this.wip); gl.uniform4f(u.uWa, .36, .372, .30, 72); gl.uniform4f(u.uWb, .70, .372, .30, 72); gl.uniform1f(u.uVer, (r.y + r.h * g.hoodY) / this.H);
    gl.uniform2fv(u.uVp, this.vp); gl.uniform2fv(u.uShk, this.shk); const m = g.mir; gl.uniform4f(u.uM0, m[0][0], m[0][1], m[1][0] - m[0][0], m[3][1] - m[0][1]); gl.uniform2f(u.uM1, (m[1][1] - m[0][1]) / (m[1][0] - m[0][0]), 0);
    // 가로등이 지나갈 때마다 실내 조명 세기
    const S = this.m.scale, wg = (list, pos) => { const w = pos.map(() => 0), P0 = [...pos, -2.5]; for (const u0 of list) { for (let kk = 0; kk < 2; kk++) { const d = ((u0 - this.y) % SEG + SEG) % SEG + kk * SEG, e = d > SEG - 2.5 ? d - SEG : d; if (e > pos[0]) { if (e < pos[0] + 9) w[0] += 1 - (e - pos[0]) / 9; continue; } for (let i = 0; i < pos.length; i++) { const a = P0[i], b = P0[i + 1]; if (e <= a && e > b) { const f = (e - b) / (a - b); w[i] += f; if (i + 1 < pos.length) w[i + 1] += 1 - f; } } } } return w; };
    const wr = wg(this.m.lamps.R, this.m.RL), wl = wg(this.m.lamps.L, this.m.LL), kl = 1.25; gl.uniform1fv(u.uS, [S.amb, ...wr.map((w, i) => w * S['r' + i] * kl), ...wl.map((w, i) => w * S['l' + i] * kl), S.nl, S.nr]);
    const near = this.m.near, nb = near.length, f = ((this.y + 5) % LOOP) / LOOP * nb, a = near[Math.floor(f) % nb], b = near[(Math.floor(f) + 1) % nb], ff = f % 1, mix = i => a[i].map((v, j) => (v + (b[i][j] - v) * ff) * .9); gl.uniform3fv(u.uNl, mix(0)); gl.uniform3fv(u.uNr, mix(1));
    this.dash += ((o.play ? 1 : .6) - this.dash) * Math.min(1, dt * 2); gl.uniform3fv(u.uDash, lin(o.vfd).map(v => (v * .92 + .03) * S.dash * 1.5 * this.dash)); gl.uniform3fv(u.uLc, this.lc); this.tri();
  }
  /* 느린 기기에서는 창밖 선명도를 한 단계씩 낮춤 */
  adapt(ms) { if (ms > 23) this.slow++; else if (this.slow > 0) this.slow -= .5; if (this.slow > 40 && this.scale > .5) { this.slow = 0; this.scale *= .82; return true; } return false; }
}
