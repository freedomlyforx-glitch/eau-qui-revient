/* =========================================================
   Post-traitement : halo, étalonnage pastel, eau sur l'écran, sous l'eau,
   tourbillon des portes et de l'ordinateur
   ========================================================= */
class LayerPass extends THREE.Pass {
  constructor(sc, cam, mask, clear, near, skip) { super(); this.scene = sc; this.camera = cam; this.mask = mask; this.clearAll = clear; this.near = near; this.skip = skip || null; this.needsSwap = false; }
  render(r, writeBuffer, readBuffer) {
    const old = r.autoClear; r.autoClear = false;
    this.camera.layers.mask = this.mask;
    if (this.camera.near !== this.near) { this.camera.near = this.near; this.camera.updateProjectionMatrix(); }
    r.setRenderTarget(this.renderToScreen ? null : readBuffer);
    if (this.clearAll) r.clear(true, true, false); else r.clearDepth();
    // passe de l'arme : le décor entier est mis de côté le temps du dessin, le moteur n'a plus à le parcourir
    const sk = this.skip; if (sk) sk.visible = false;
    r.render(this.scene, this.camera);
    if (sk) sk.visible = true;
    r.autoClear = old;
  }
}
/* ---------- ombrage des recoins et rayons du soleil : calculés en demi-définition à partir de la profondeur ---------- */
const DEPTH_OK = isWebGL2 || !!renderer.extensions.get('WEBGL_depth_texture');
const FX_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const fxMat = new THREE.ShaderMaterial({
  uniforms: { tDepth: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uProj: { value: new THREE.Vector2(1, 1) }, uSunUV: { value: new THREE.Vector2(0.5, 0.5) }, uNear: { value: 0.15 }, uFar: { value: 2000 }, uSeed: { value: 0 }, uAoK: { value: 0 }, uRayK: { value: 0 } },
  vertexShader: FX_VERT, depthTest: false, depthWrite: false,
  fragmentShader: [
    'uniform sampler2D tDepth; uniform vec2 uRes, uProj, uSunUV; uniform float uNear, uFar, uAoK, uRayK, uSeed; varying vec2 vUv;',
    'float vz(float d){ return uNear * uFar / ((uFar - uNear) * d - uFar); }',
    'vec3 vp(vec2 uv){ float z = vz(texture2D(tDepth, uv).x); return vec3((uv * 2.0 - 1.0) * uProj * -z, z); }',
    'float ign(vec2 p){ p += uSeed; return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }',
    'void main(){',
    '  float d0 = texture2D(tDepth, vUv).x, ao = 1.0, ray = 0.0;',
    '  if (uAoK > 0.0 && d0 < 0.99995) {',
    '    vec3 p = vp(vUv); vec2 px = 1.0 / uRes;',
    '    vec3 pr = vp(vUv + vec2(px.x, 0.0)), pl = vp(vUv - vec2(px.x, 0.0)), pu = vp(vUv + vec2(0.0, px.y)), pd = vp(vUv - vec2(0.0, px.y));',
    '    vec3 dx = abs(pr.z - p.z) < abs(p.z - pl.z) ? pr - p : p - pl, dy = abs(pu.z - p.z) < abs(p.z - pd.z) ? pu - p : p - pd;',
    '    vec3 n = normalize(cross(dx, dy));',
    '    float R = 0.9, rs = min(R * 0.5 / (uProj.y * -p.z), 0.11), rnd = ign(gl_FragCoord.xy) * 6.2832, occ = 0.0;',
    '    for (int i = 0; i < 8; i++) { float fi = float(i) + 0.5, a = rnd + fi * 2.39996, r = rs * sqrt(fi / 8.0);',
    '      vec3 v = vp(vUv + vec2(cos(a), sin(a)) * r * vec2(uRes.y / uRes.x, 1.0)) - p; float vv = dot(v, v);',
    '      occ += max(0.0, dot(v, n) - 0.03 + 0.004 * p.z) / (sqrt(vv) + 0.02) * max(0.0, 1.0 - vv / (R * R)); }',
    '    ao = 1.0 - clamp(occ * 0.24, 0.0, 1.0) * uAoK * (1.0 - smoothstep(45.0, 80.0, -p.z));',
    '  }',
    '  if (uRayK > 0.0) {',
    '    vec2 dl = (uSunUV - vUv) / 18.0, c = vUv + dl * ign(gl_FragCoord.xy + 7.0); float w = 1.0, acc = 0.0;',
    '    for (int i = 0; i < 18; i++) { c += dl; float s = step(0.99995, texture2D(tDepth, c).x) * step(0.0, c.x) * step(c.x, 1.0) * step(0.0, c.y) * step(c.y, 1.0); acc += s * w * smoothstep(0.55, 0.0, length((c - uSunUV) * vec2(uRes.x / uRes.y, 1.0))); w *= 0.94; }',
    '    ray = acc / 18.0 * uRayK;',
    '  }',
    '  gl_FragColor = vec4(ao, ray, 0.0, 1.0);',
    '}'].join('\n')
});
/* ---------- image reconstituée ----------
   Le décor est dessiné en plus petit que l'écran, décalé d'une fraction de point à chaque image. Cette passe range chaque nouveau
   relevé à sa vraie place dans l'image pleine taille et la complète avec les images précédentes, replacées selon le mouvement du regard.
   On gagne à la fois la finesse (bords lisses, détails fins stables) et beaucoup de temps de calcul. L'ombrage des recoins et les
   rayons de l'astre sont appliqués au passage. */
const TAA_ON = isWebGL2 && DEPTH_OK && !/[?&]lite=1/.test(location.search);
const taaMat = new THREE.ShaderMaterial({
  uniforms: { tC: { value: null }, tD: { value: null }, tFx: { value: null }, tH: { value: null }, uIn: { value: new THREE.Vector2(1, 1) }, uOut: { value: new THREE.Vector2(1, 1) }, uJ: { value: new THREE.Vector2() }, uReproj: { value: new THREE.Matrix4() }, uReset: { value: 1 }, uFxOn: { value: 0 }, uRayCol: { value: new THREE.Color(1, 0.8, 0.6) } },
  vertexShader: FX_VERT, depthTest: false, depthWrite: false,
  fragmentShader: [
    qualiteNom === 'ultra' || qualiteNom === 'haute' ? 'const int NZ = 5; const bool PLUS = false;' : 'const int NZ = 3; const bool PLUS = true;',
    'precision highp float; uniform sampler2D tC, tD, tFx, tH; uniform vec2 uIn, uOut, uJ; uniform mat4 uReproj; uniform float uReset, uFxOn; uniform vec3 uRayCol; varying vec2 vUv;',
    'vec3 safe(vec3 c){ return vec3(c.r >= 0.0 && c.r < 6e4 ? c.r : 0.0, c.g >= 0.0 && c.g < 6e4 ? c.g : 0.0, c.b >= 0.0 && c.b < 6e4 ? c.b : 0.0); }',
    'vec3 enc(vec3 c){ c /= 1.0 + max(c.r, max(c.g, c.b)); return vec3(dot(c, vec3(0.25, 0.5, 0.25)), dot(c, vec3(0.5, 0.0, -0.5)), dot(c, vec3(-0.25, 0.5, -0.25))); }',
    'vec3 dec(vec3 y){ float t = y.x - y.z; vec3 c = max(vec3(t + y.y, y.x + y.z, t - y.y), 0.0); return c / max(1.0 - max(c.r, max(c.g, c.b)), 1e-3); }',
    // lecture nette de l'image précédente (filtre bicubique en cinq lectures)
    'vec3 hist(vec2 uv){ vec2 p = uv * uOut, c = floor(p - 0.5) + 0.5, f = p - c, f2 = f * f, f3 = f2 * f;',
    '  vec2 w0 = -0.5 * f3 + f2 - 0.5 * f, w1 = 1.5 * f3 - 2.5 * f2 + 1.0, w2 = -1.5 * f3 + 2.0 * f2 + 0.5 * f, w3 = 0.5 * f3 - 0.5 * f2, w12 = w1 + w2;',
    '  vec2 a = (c - 1.0) / uOut, b = (c + w2 / w12) / uOut, d = (c + 2.0) / uOut;',
    '  vec4 s = vec4(texture2D(tH, b).rgb, 1.0) * (w12.x * w12.y) + vec4(texture2D(tH, vec2(b.x, a.y)).rgb, 1.0) * (w12.x * w0.y) + vec4(texture2D(tH, vec2(a.x, b.y)).rgb, 1.0) * (w0.x * w12.y) + vec4(texture2D(tH, vec2(d.x, b.y)).rgb, 1.0) * (w3.x * w12.y) + vec4(texture2D(tH, vec2(b.x, d.y)).rgb, 1.0) * (w12.x * w3.y);',
    '  return max(s.rgb / s.a, 0.0); }',
    'void main(){',
    '  vec2 p = vUv * uIn - uJ, tc = floor(p) + 0.5, px = 1.0 / uIn; float rs = uOut.x / uIn.x;',
    '  float dm = 1.0; vec2 dq = tc; for (int k = 0; k < NZ; k++) { vec2 o = k == 0 ? vec2(0.0) : k == 1 ? vec2(-1.0, -1.0) : k == 2 ? vec2(1.0, 1.0) : k == 3 ? vec2(-1.0, 1.0) : vec2(1.0, -1.0); float z = texture2D(tD, (tc + o) * px).x; if (z < dm) { dm = z; dq = tc + o; } }',
    '  float ao = 1.0; vec3 ray = vec3(0.0);',
    '  if (uFxOn > 0.5) { vec2 h = px * vec2(1.6, 0.6), q = tc * px; vec2 s = (texture2D(tFx, q + h).rg + texture2D(tFx, q - h).rg) * 0.5; if (dm < 0.99995) ao = s.r; ray = uRayCol * s.g; }',
    '  vec3 m1 = vec3(0.0), m2 = vec3(0.0), cur = vec3(0.0); float ws = 0.0, near = 0.0;',
    '  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { if (PLUS && i * j != 0) continue; vec2 o = vec2(float(i), float(j)); vec3 c = enc(safe(texture2D(tC, (tc + o) * px).rgb) * ao + ray); m1 += c; m2 += c * c;',
    '    vec2 d = tc + o - p; float w = exp(-2.2 * dot(d, d)); cur += c * w; ws += w; }',
    '  float nn = PLUS ? 5.0 : 9.0; cur /= ws; m1 /= nn; vec3 sg = sqrt(max(m2 / nn - m1 * m1, 0.0));',
    '  vec4 w4 = uReproj * vec4(vUv * 2.0 - 1.0, dm * 2.0 - 1.0, 1.0); vec2 huv = w4.xy / w4.w * 0.5 + 0.5;',
    '  float out0 = step(0.0, huv.x) * step(huv.x, 1.0) * step(0.0, huv.y) * step(huv.y, 1.0) * step(0.0, w4.w);',
    '  vec2 dn = (tc - p) * rs; float conf = exp(-0.9 * dot(dn, dn)), vel = length((huv - vUv) * uOut);',
    '  float a = mix(0.035, 0.16, conf) + min(vel * 0.004, 0.06);',
    '  if (uReset > 0.5 || out0 < 0.5) { gl_FragColor = vec4(dec(cur), 1.0); return; }',
    '  vec3 h = enc(hist(huv)), ex = sg * mix(1.5, 1.05, clamp(vel * 0.05, 0.0, 1.0)) + 0.002, dv = h - m1, r3 = abs(dv) / ex; float mx = max(r3.x, max(r3.y, r3.z)); if (mx > 1.0) h = m1 + dv / mx;',
    // les points très brillants et isolés (vagues, ampoules) ne papillotent plus
    '  float wa = a / (1.0 + cur.x), wb = (1.0 - a) / (1.0 + h.x);',
    '  gl_FragColor = vec4(dec((cur * wa + h * wb) / (wa + wb)), 1.0);',
    '}'].join('\n')
});
const copyMat = new THREE.ShaderMaterial({ uniforms: { tA: { value: null } }, vertexShader: FX_VERT, depthTest: false, depthWrite: false, fragmentShader: 'uniform sampler2D tA; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture2D(tA, vUv).rgb, 0.0); }' });
// image finale : tons, anticrénelage, netteté, puis les effets d'écran (gouttes, sous l'eau, tourbillon)
// uRetro = 1 redonne le rendu "cassette" d'origine (franges colorées, grain, lignes)
const FinalShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uWet: { value: 0 }, uFlash: { value: 0 }, uKill: { value: 0 }, uHurt: { value: 0 }, uExposure: { value: 1.05 }, uRes: { value: new THREE.Vector2(1, 1) }, uUnder: { value: 0 }, uWarp: { value: 0 }, uPix: { value: 0 }, uFade: { value: 0 }, uFxaa: { value: 1 }, uSharp: { value: 0.35 }, uRetro: { value: 0 }, uTaa: { value: 0 }, tBloom: { value: null } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: [
    'uniform sampler2D tDiffuse, tBloom; uniform float uTime, uWet, uFlash, uKill, uHurt, uExposure, uUnder, uWarp, uPix, uFade, uFxaa, uSharp, uRetro, uTaa; uniform vec2 uRes; varying vec2 vUv;',
    'float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }',
    'vec3 safe(vec3 c){ return vec3(c.r >= 0.0 && c.r < 6e4 ? c.r : 0.0, c.g >= 0.0 && c.g < 6e4 ? c.g : 0.0, c.b >= 0.0 && c.b < 6e4 ? c.b : 0.0); }',
    'vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }',
    // courbe filmique qui garde mieux les teintes vives dans les hautes lumières
    'vec3 tm(vec3 c){ c = safe(c) * uExposure; vec3 a = aces(c); float L = dot(c, vec3(0.2126, 0.7152, 0.0722)); vec3 b = c * (aces(vec3(L)).x / max(L, 1e-4)); return clamp(mix(a, b, 0.55), 0.0, 1.0); }',
    'vec3 bl;',
    'vec3 T(vec2 uv){ return tm(texture2D(tDiffuse, uv).rgb + bl); }',
    'float lu(vec3 c){ return dot(sqrt(c), vec3(0.299, 0.587, 0.114)); }',
    'vec3 toSRGB(vec3 c){ c = max(c, vec3(0.0)); vec3 lo = c*12.92; vec3 hi = 1.055*pow(c, vec3(1.0/2.4)) - 0.055; return mix(lo, hi, step(vec3(0.0031308), c)); }',
    'vec3 drops(vec2 uv, float t, float amt){',
    '  vec2 asp = vec2(uRes.x/uRes.y, 1.0); vec3 acc = vec3(0.0);',
    '  for (int L = 0; L < 3; L++) { float fl = float(L); float sc = 4.0 + fl*3.0;',
    '    vec2 g = uv*asp*sc + vec2(fl*7.3, 0.0); g.y += t*(0.08 + fl*0.05);',
    '    vec2 id = floor(g); vec2 f = fract(g) - 0.5; float h = h21(id + fl*17.0);',
    '    if (h < amt) { vec2 c = (vec2(h21(id+3.1), h21(id+8.7)) - 0.5)*0.55; float r = 0.16 + 0.16*h21(id+5.9);',
    '      vec2 d = (f - c)*vec2(1.0, 1.25); float l = length(d); float m = 1.0 - smoothstep(r*0.75, r, l);',
    '      acc.xy += d*m*(0.9/sc); acc.z = max(acc.z, m*smoothstep(0.0, r, l)); } }',
    '  return acc; }',
    'void main(){',
    '  vec2 uv = vUv; vec3 dr = vec3(0.0);',
    '  if (uWarp > 0.001) { vec2 c = uv - 0.5; float r = length(c); float a = atan(c.y, c.x) + uWarp*6.0*(1.0 - r)*(1.0 - r); r = r*(1.0 - uWarp*0.55); uv = 0.5 + vec2(cos(a), sin(a))*r; }',
    '  if (uPix > 0.001) { float px = mix(1.0, 90.0, uPix); vec2 g = uRes/px; uv = (floor(uv*g)+0.5)/g; }',
    '  if (uUnder > 0.001) { uv += vec2(sin(uv.y*24.0 + uTime*2.2), cos(uv.x*20.0 + uTime*1.8))*0.0035*uUnder; }',
    '  if (uWet > 0.001) { dr = drops(uv, uTime, uWet*0.42); uv -= dr.xy*1.6; }',
    '  bl = texture2D(tBloom, uv).rgb;',
    '  vec2 dir = uv - 0.5, px = 1.0 / uRes;',
    '  vec3 col; float lisse = uFxaa;',
    '  if (uTaa > 0.5) { vec4 c0 = texture2D(tDiffuse, uv), n1 = texture2D(tDiffuse, uv + vec2(0.0, px.y)), n2 = texture2D(tDiffuse, uv - vec2(0.0, px.y)), n3 = texture2D(tDiffuse, uv + vec2(px.x, 0.0)), n4 = texture2D(tDiffuse, uv - vec2(px.x, 0.0));',
    '    lisse = c0.a + n1.a + n2.a + n3.a + n4.a > 0.02 ? 1.0 : 0.0;',
    '    if (lisse < 0.5) { vec3 mn = min(c0.rgb, min(min(n1.rgb, n2.rgb), min(n3.rgb, n4.rgb))), mx = max(c0.rgb, max(max(n1.rgb, n2.rgb), max(n3.rgb, n4.rgb)));',
    '      vec3 e = c0.rgb - (n1.rgb + n2.rgb + n3.rgb + n4.rgb) * 0.25; float k = uSharp / (1.0 + 2.0 * dot(mx - mn, vec3(0.33)) / max(dot(mx, vec3(0.33)), 1e-3)); col = tm(clamp(c0.rgb + e * k * 2.2, mn * 0.92, mx * 1.06) + bl); }',
    '    else col = T(uv);',
    '  } else col = T(uv);',
    '  if (lisse > 0.5) {',
    '    vec3 nw = T(uv + vec2(-px.x, -px.y)), ne = T(uv + vec2(px.x, -px.y)), sw = T(uv + vec2(-px.x, px.y)), se = T(uv + px);',
    '    float lM = lu(col), lNW = lu(nw), lNE = lu(ne), lSW = lu(sw), lSE = lu(se);',
    '    float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE))), lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));',
    '    if (lMax - lMin > 0.045) {',
    '      vec2 d = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));',
    '      float red = max((lNW + lNE + lSW + lSE) * 0.03125, 0.0078125);',
    '      d = clamp(d / (min(abs(d.x), abs(d.y)) + red), -8.0, 8.0) * px;',
    '      vec3 a = 0.5 * (T(uv - d * (1.0 / 6.0)) + T(uv + d * (1.0 / 6.0)));',
    '      vec3 b = a * 0.5 + 0.25 * (T(uv - d * 0.5) + T(uv + d * 0.5)); float lB = lu(b);',
    '      col = (lB < lMin || lB > lMax) ? a : b;',
    '    } else col = clamp(col + (col - (nw + ne + sw + se) * 0.25) * uSharp, 0.0, 1.0);',
    '  }',
    '  float ab = uRetro*0.0012 + uWet*0.004 + uKill*0.008 + uHurt*0.006 + uWarp*0.02;',
    '  if (ab > 0.0003) { col.r = T(uv - dir*ab).r; col.b = T(uv + dir*ab).b; }',
    '  if (uWet > 0.001) { vec2 p3 = 3.0*px;',
    '    vec3 bl = (T(uv + p3) + T(uv - p3) + T(uv + vec2(p3.x, -p3.y)) + T(uv + vec2(-p3.x, p3.y))) * 0.25;',
    '    col = mix(col, bl, uWet*0.55); col += dr.z*uWet*vec3(0.25, 0.32, 0.35); col = mix(col, col*vec3(0.85, 1.0, 1.08), uWet*0.5); }',
    '  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));',
    '  col = mix(vec3(lum), col, mix(1.17, 1.14, uRetro));',
    '  col = mix(col, col*0.97 + vec3(0.012, 0.004, 0.026)*(1.0 - lum), uRetro);',
    '  float v = 1.0 - smoothstep(0.3, 0.95, length(dir*vec2(1.0, 0.8)));',
    '  col *= mix(mix(vec3(0.86, 0.82, 0.9), vec3(0.66, 0.55, 0.8), uRetro), vec3(1.0), v);',
    '  if (uUnder > 0.001) { float shaft = pow(0.5+0.5*sin((vUv.x + vUv.y*0.35)*28.0 + uTime*0.8), 6.0)*smoothstep(0.2, 1.0, vUv.y); vec3 uw = col*vec3(0.42, 0.9, 1.0) + vec3(0.0, 0.08, 0.13) + shaft*vec3(0.25,0.45,0.5)*0.35; col = mix(col, uw*mix(0.75, 1.0, v), uUnder); }',
    '  col = mix(col, col*vec3(0.75, 0.95, 1.15) + vec3(0.0, 0.04, 0.07), uHurt*(1.0 - v)*0.9);',
    '  col = toSRGB(col);',
    '  col = clamp(col, 0.0, 1.0); col = mix(col, col*col*(3.0 - 2.0*col), mix(0.42, 0.35, uRetro));',
    '  col += (h21(vUv*uRes + fract(uTime*13.0)*100.0) - 0.5) * mix(0.012, 0.03, uRetro);',
    '  col *= 1.0 - uRetro * (0.012 - 0.012*sin(vUv.y*uRes.y*1.5708));',
    '  col = mix(col, vec3(1.0, 0.95, 0.98), clamp(uFlash + uWarp*uWarp*0.8, 0.0, 1.0));',
    '  col = mix(col, vec3(0.06, 0.04, 0.1), uFade);',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'
  ].join('\n')
};
THREE.LuminosityHighPassShader.fragmentShader = THREE.LuminosityHighPassShader.fragmentShader.replace(
  'vec4 texel = texture2D( tDiffuse, vUv );',
  'vec4 texel = texture2D( tDiffuse, vUv ); texel.rgb = vec3(texel.r >= 0.0 && texel.r < 6e4 ? texel.r : 0.0, texel.g >= 0.0 && texel.g < 6e4 ? texel.g : 0.0, texel.b >= 0.0 && texel.b < 6e4 ? texel.b : 0.0);');
let bloom, finalPass;
const PIPE = { w: 0, h: 0, W: 0, H: 0, rtS: null, rtFx: null, rtO: null, hist: null, k: 0, frame: 0, reset: true, fx: false, fsq: new THREE.FullScreenQuad(copyMat), vp: new THREE.Matrix4(), prev: new THREE.Matrix4(), inv: new THREE.Matrix4(), pos: new V3(), night: 0, jit: [] };
for (let i = 1; i <= 24; i++) { const hl = (b) => { let f = 1, r = 0, n = i; while (n > 0) { f /= b; r += f * (n % b); n = Math.floor(n / b); } return r; }; PIPE.jit.push([hl(2) - 0.5, hl(3) - 0.5]); }
const scenePass = new LayerPass(scene, camera, 1, true, 0.15), gunPass = new LayerPass(scene, camera, 2, false, 0.02, world);
bloom = new THREE.UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.55, 0.97);
bloom.render = function (r, src) {
  r.getClearColor(this._oldClearColor); this.oldClearAlpha = r.getClearAlpha();
  const oldAuto = r.autoClear; r.autoClear = false; r.setClearColor(this.clearColor, 0);
  this.highPassUniforms.tDiffuse.value = src; this.highPassUniforms.luminosityThreshold.value = this.threshold;
  this.fsQuad.material = this.materialHighPassFilter; r.setRenderTarget(this.renderTargetBright); r.clear(); this.fsQuad.render(r);
  let input = this.renderTargetBright;
  for (let i = 0; i < this.nMips; i++) {
    const m = this.separableBlurMaterials[i]; this.fsQuad.material = m;
    m.uniforms.colorTexture.value = input.texture; m.uniforms.direction.value = THREE.UnrealBloomPass.BlurDirectionX;
    r.setRenderTarget(this.renderTargetsHorizontal[i]); r.clear(); this.fsQuad.render(r);
    m.uniforms.colorTexture.value = this.renderTargetsHorizontal[i].texture; m.uniforms.direction.value = THREE.UnrealBloomPass.BlurDirectionY;
    r.setRenderTarget(this.renderTargetsVertical[i]); r.clear(); this.fsQuad.render(r);
    input = this.renderTargetsVertical[i];
  }
  this.fsQuad.material = this.compositeMaterial;
  this.compositeMaterial.uniforms.bloomStrength.value = this.strength; this.compositeMaterial.uniforms.bloomRadius.value = this.radius; this.compositeMaterial.uniforms.bloomTintColors.value = this.bloomTintColors;
  r.setRenderTarget(this.renderTargetsHorizontal[0]); r.clear(); this.fsQuad.render(r);
  finalPass.uniforms.tBloom.value = this.renderTargetsHorizontal[0].texture;
  r.setClearColor(this._oldClearColor, this.oldClearAlpha); r.autoClear = oldAuto;
};
finalPass = new THREE.ShaderPass(FinalShader);
function pipeSize() {
  const w = Math.max(2, Math.floor(innerWidth * pixelRatio)), h = Math.max(2, Math.floor(innerHeight * pixelRatio)), W = TAA_ON ? Math.max(w, Math.floor(innerWidth * outRatio)) : w, H = TAA_ON ? Math.max(h, Math.floor(innerHeight * outRatio)) : h;
  const mk = (x, y, o) => { const t = new THREE.WebGLRenderTarget(x, y, Object.assign({ type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }, o)); t.texture.generateMipmaps = false; return t; };
  if (PIPE.w !== w || PIPE.h !== h) {
    for (const k of ['rtS', 'rtFx']) if (PIPE[k]) { if (PIPE[k].depthTexture) PIPE[k].depthTexture.dispose(); PIPE[k].dispose(); }
    PIPE.rtS = mk(w, h, { depthBuffer: true }); if (DEPTH_OK) { PIPE.rtS.depthTexture = new THREE.DepthTexture(w, h); PIPE.rtS.depthTexture.type = isWebGL2 ? THREE.UnsignedIntType : THREE.UnsignedShortType; }
    PIPE.rtFx = mk(Math.max(2, w >> 1), Math.max(2, h >> 1), { type: THREE.UnsignedByteType });
    PIPE.w = w; PIPE.h = h; fxMat.uniforms.uRes.value.set(PIPE.rtFx.width, PIPE.rtFx.height); taaMat.uniforms.uIn.value.set(w, h); taaMat.uniforms.tC.value = PIPE.rtS.texture; taaMat.uniforms.tD.value = PIPE.rtS.depthTexture; taaMat.uniforms.tFx.value = PIPE.rtFx.texture;
  }
  if (PIPE.W !== W || PIPE.H !== H) {
    if (PIPE.rtO) { PIPE.rtO.dispose(); PIPE.hist.forEach((t) => t.dispose()); }
    PIPE.rtO = mk(W, H, { depthBuffer: true }); PIPE.hist = TAA_ON ? [mk(W, H), mk(W, H)] : [];
    PIPE.W = W; PIPE.H = H; PIPE.reset = true; taaMat.uniforms.uOut.value.set(W, H); bloom.setSize(Math.max(8, W >> 1), Math.max(8, H >> 1)); finalPass.uniforms.uRes.value.set(W, H);
  }
}
const _nmat = new THREE.Matrix4();
const composer = {
  get renderTarget1() { return PIPE.rtS; },
  render(dt) {
    const r = renderer, q = PIPE, pe = camera.projectionMatrix.elements, quad = q.fsq;
    if (camera.near !== 0.15) { camera.near = 0.15; camera.updateProjectionMatrix(); }
    const pj = q.pj || (q.pj = new THREE.Matrix4()); pj.copy(camera.projectionMatrix); q.vp.multiplyMatrices(pj, camera.matrixWorldInverse);
    let j = [0, 0];
    if (TAA_ON) { j = q.jit[q.frame % q.jit.length]; pe[8] += 2 * j[0] / q.w; pe[9] += 2 * j[1] / q.h; }
    scenePass.render(r, null, q.rtS);
    camera.projectionMatrix.copy(pj);
    let src = q.rtS;
    if (q.fx) { fxMat.uniforms.tDepth.value = q.rtS.depthTexture; fxMat.uniforms.uSeed.value = TAA_ON ? (q.frame % 16) * 5.588 : 0; quad.material = fxMat; r.setRenderTarget(q.rtFx); quad.render(r); }
    if (TAA_ON) {
      const u = taaMat.uniforms, moved = q.pos.distanceTo(_v0.setFromMatrixPosition(camera.matrixWorld)) > 3 || Math.abs(q.night - NIGHT.value) > 0.04;
      u.uJ.value.set(j[0], j[1]); u.uReproj.value.multiplyMatrices(q.prev, _nmat.copy(q.vp).invert()); u.uReset.value = q.reset || moved ? 1 : 0; u.uFxOn.value = q.fx ? 1 : 0; u.tH.value = q.hist[q.k].texture;
      q.k ^= 1; quad.material = taaMat; r.setRenderTarget(q.hist[q.k]); quad.render(r);
      q.prev.copy(q.vp); q.pos.copy(_v0); q.night = NIGHT.value; q.reset = false; q.frame++; src = q.hist[q.k];
    }
    // l'arme est dessinée à pleine taille, par-dessus
    if (gunRoot.visible) { copyMat.uniforms.tA.value = src.texture; quad.material = copyMat; r.setRenderTarget(q.rtO); quad.render(r); gunPass.render(r, null, q.rtO); src = q.rtO; }
    bloom.render(r, src.texture);
    const f = finalPass; f.uniforms.tDiffuse.value = src.texture; f.fsQuad.material = f.material; r.setRenderTarget(null); f.fsQuad.render(r);
  }
};
const _v0 = new V3();
pipeSize();
/* ordre de dessin des objets opaques : d'abord ceux qui partagent le même programme de la carte graphique, puis la même matière.
   Chaque changement de programme oblige à renvoyer toutes les lumières : moins il y en a, moins le téléphone travaille. */
{
  let epoch = 1; const props = renderer.properties;
  const pid = (m) => { if (m._pe !== epoch) { const p = props.get(m).currentProgram; m._pid = p ? p.id : 0; m._pe = epoch; } return m._pid; };
  renderer.setOpaqueSort((a, b) => {
    if (a.groupOrder !== b.groupOrder) return a.groupOrder - b.groupOrder;
    if (a.renderOrder !== b.renderOrder) return a.renderOrder - b.renderOrder;
    const ma = a.material, mb = b.material;
    if (ma !== mb) { const pa = pid(ma), pb = pid(mb); if (pa !== pb) return pa - pb; if (ma.id !== mb.id) return ma.id - mb.id; }
    if (a.z !== b.z) return a.z - b.z;
    return a.id - b.id;
  });
  setInterval(() => { epoch++; }, 2000);
}
// style d'image : "net" (par défaut) ou "cassette" (le rendu d'origine, franges et grain)
let imageStyle = store('style') === 'cassette' ? 'cassette' : 'net';
function applyStyle(name) { imageStyle = name === 'cassette' ? 'cassette' : 'net'; store('style', imageStyle); finalPass.uniforms.uRetro.value = imageStyle === 'cassette' ? 1 : 0; }
function resize(neuf) {
  { const f = pixelRatio / outRatio, p = PRESETS[qualiteNom]; setRatios(p); if (neuf !== true && TAA_ON) pixelRatio = outRatio * Math.min(p.rs, f); }
  renderer.setPixelRatio(TAA_ON ? Math.max(pixelRatio, outRatio) : pixelRatio);
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  const h = Math.floor(innerHeight * pixelRatio); pipeSize();
  motes.uniforms.uScale.value = h * 0.5; if (coastLights) coastLights.uniforms.uH.value = h;
  reflSize();
}
addEventListener('resize', resize);
// rayons du soleil et ombrage des recoins : réglés à chaque image selon la qualité, l'heure et la direction du regard
const _sunP = new V3(), _fwd = new V3();
function updateFx() {
  const q = PRESETS[qualiteNom], u = fxMat.uniforms, f = finalPass.uniforms;
  f.uTaa.value = TAA_ON ? 1 : 0; f.uFxaa.value = q.fxaa; f.uSharp.value = TAA_ON ? 0.42 : q.fxaa ? (pixelRatio < 1.3 ? 0.4 : 0.28) : 0;
  let ray = 0;
  // rayons du soleil le jour ; la nuit, ceux de la lune, plus discrets et bleutés
  const moon = NIGHT.value > 0.6, astre = moon ? LIGHT_DIR : SKY_SUN;
  if (DEPTH_OK && q.rays && (moon || SKY_SUN.y > -0.03) && !P.underwater) {
    camera.getWorldDirection(_fwd); const face = _fwd.dot(astre);
    if (face > 0.15) { _sunP.copy(astre).multiplyScalar(900).add(camera.position).project(camera); u.uSunUV.value.set(_sunP.x * 0.5 + 0.5, _sunP.y * 0.5 + 0.5);
      const k = moon ? smooth(0.6, 1, NIGHT.value) * 0.13 : smooth(-0.03, 0.04, SKY_SUN.y) * (1 - smooth(0.3, 0.6, NIGHT.value)) * 0.24;
      ray = smooth(0.15, 0.5, face) * k * (1 - smooth(0.85, 1.25, Math.max(Math.abs(_sunP.x), Math.abs(_sunP.y)))); }
  }
  const ao = DEPTH_OK && q.ao ? 0.9 : 0;
  PIPE.fx = TAA_ON && (ao > 0 || ray > 0.004);
  u.uAoK.value = ao; u.uRayK.value = ray; u.uNear.value = 0.15; u.uFar.value = camera.far;
  const t = Math.tan(camera.fov * Math.PI / 360); u.uProj.value.set(t * camera.aspect, t);
  if (moon) taaMat.uniforms.uRayCol.value.setRGB(0.5, 0.56, 0.95); else taaMat.uniforms.uRayCol.value.copy(SKYU.uGlow.value).multiplyScalar(0.9);
}
function applyQuality(name, auto) {
  qualiteNom = name; if (!auto) store('qualite2', name);
  const p = PRESETS[name];
  Object.assign(Q, { px: p.px }); PERF.cap = 9; resize(true);
  sun.castShadow = p.shadows; if (sun.shadow.map && sun.shadow.mapSize.x !== p.shadow) { sun.shadow.map.dispose(); sun.shadow.map = null; } sun.shadow.mapSize.set(p.shadow, p.shadow);
  setShadowArea(p.shW);
  { const st = shadowType(name); if (renderer.shadowMap.type !== st) { renderer.shadowMap.type = st; scene.traverse((o) => { const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []; for (const m of ms) m.needsUpdate = true; }); } }
  setMonsterQuality(p.trans);
  if (typeof setGrass === 'function') setGrass(p.grass);
  renderer.shadowMap.needsUpdate = true;
}
applyStyle(imageStyle);
reflSize(); 
