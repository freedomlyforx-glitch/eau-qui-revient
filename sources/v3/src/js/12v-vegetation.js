/* =========================================================
   Végétation : palmes à folioles, buissons fleuris, feuillage que le
   soleil traverse. Tout est dessiné en quelques lots seulement.
   ========================================================= */
// feuille éclairée à contre-jour : la lumière la traverse et la teinte en vert-jaune
const LEAF_LIT = (k) => '#include <lights_fragment_maps>\n#if NUM_DIR_LIGHTS > 0 && defined( RE_Direct )\n{ float bk = max( 0.0, - dot( geometry.normal, directionalLights[ 0 ].direction ) ) * 0.75 + 0.18; reflectedLight.directDiffuse += directLight.color * bk * diffuseColor.rgb * vec3( 1.15, 1.0, 0.5 ) * RECIPROCAL_PI * ' + k.toFixed(2) + '; }\n#endif';
const frondExtra = (sh) => {
  sh.uniforms.uTime = clockU;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
    // le vent : la palme entière se balance, ses folioles frémissent
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n{ vec3 ip = instanceMatrix[3].xyz + instanceMatrix[2].xyz; float l = position.z, a = uTime * 1.15 + ip.x * 0.35 + ip.z * 0.27; transformed.y += ( sin( a ) + 0.5 * sin( a * 2.3 + ip.x ) ) * 0.05 * l * l + sin( uTime * 5.5 + l * 17.0 + ip.x * 3.0 + position.x * 9.0 ) * 0.012 * l; transformed.x += sin( a * 0.8 + 1.0 ) * 0.035 * l * l; }')
    .replace('#include <color_vertex>', '#include <color_vertex>\n{ float h = fract( dot( instanceMatrix[3].xz + instanceMatrix[2].xz, vec2( 0.37, 0.61 ) ) ); vColor.rgb *= mix( vec3( 0.85, 0.95, 1.05 ), vec3( 1.18, 1.08, 0.8 ), h ); }');
  sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_maps>', LEAF_LIT(0.62));
};
frondExtra.key = 'palme';
const FRONDS = { near: null, far: null, sig: '', fr: new THREE.Frustum(), m: new THREE.Matrix4(), s: new THREE.Sphere(new V3(), 6.5) };
function frondGeo(st, wide, rn) {
  const pos = [], nor = [], col = [], v = (p, n, c) => { pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); col.push(c.r, c.g, c.b); };
  const rachis = (t) => new V3(0, 0.10 * Math.sin(t * 2.2) - 0.46 * t * t, t * (1 - 0.1 * t * t));
  const tan = (t) => rachis(Math.min(1, t + 0.02)).sub(rachis(Math.max(0, t - 0.02))).normalize();
  const cB = C('#2f7d52'), cT = C('#8ecb6a'), cR = C('#c9c27a');
  const tri = (a, b, c, n, ca, cb, cc) => { v(a, n, ca); v(b, n, cb); v(c, n, cc); };
  // la nervure : une lame étroite, plus large à la base
  for (let i = 0; i < 7; i++) { const t0 = i / 7, t1 = (i + 1) / 7, a = rachis(t0), b = rachis(t1), w0 = 0.016 * (1 - t0) + 0.003, w1 = 0.016 * (1 - t1) + 0.003, n = new V3(0, 1, 0);
    const p = [new V3(a.x - w0, a.y, a.z), new V3(a.x + w0, a.y, a.z), new V3(b.x + w1, b.y, b.z), new V3(b.x - w1, b.y, b.z)]; tri(p[0], p[2], p[1], n, cR, cR, cR); tri(p[0], p[3], p[2], n, cR, cR, cR); }
  for (let i = 0; i < st; i++) for (const s of [-1, 1]) {
    const t = 0.10 + 0.9 * (i + 0.5 + (rn() - 0.5) * 0.5) / st, P0 = rachis(t), T = tan(t), up = new V3(0, 1, 0).addScaledVector(T, -T.y).normalize();
    const len = (0.30 * Math.pow(Math.sin(Math.min(1, t * 0.86 + 0.13) * Math.PI), 0.7) + 0.03) * (0.88 + rn() * 0.24), fwd = 0.55 + t * 0.9 + (rn() - 0.5) * 0.18;
    const dir = new V3(s, 0, 0).addScaledVector(T, fwd).addScaledVector(up, 0.42 - 0.35 * t).normalize();
    const mid = P0.clone().addScaledVector(dir, len * 0.5), tip = P0.clone().addScaledVector(dir, len * 0.97); tip.y -= len * (0.34 + rn() * 0.25);
    const wv = new V3().crossVectors(dir, up).normalize().multiplyScalar(0.0135 * wide * (1.1 - t * 0.35));
    const m1 = mid.clone().add(wv), m2 = mid.clone().sub(wv); mid.addScaledVector(up, 0.004);
    const n0 = new V3().crossVectors(wv, dir).normalize(); if (n0.dot(up) < 0) n0.negate(); const nA = n0.clone().lerp(new V3(s * 0.4, 0.9, 0), 0.35).normalize(), nB = nA.clone().addScaledVector(wv.clone().normalize(), 0.45).normalize();
    const c0 = cB.clone().lerp(cT, t * 0.35 + rn() * 0.15), c1 = cB.clone().lerp(cT, 0.45 + t * 0.4 + rn() * 0.15);
    tri(P0, m1, tip, nA, c0, c1, c1); tri(P0, tip, m2, nB, c0, c1, c1);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
  return g;
}
function buildFronds() {
  const rn = rng(77), mat = std({ color: C('#ffffff'), vertexColors: true, side: THREE.DoubleSide, roughness: 0.55, envMapIntensity: 0.55 }, frondExtra), n = PALMS.reduce((s, p) => s + p.fr.length, 0), lite = qualiteNom === 'basse';
  FRONDS.near = new THREE.InstancedMesh(frondGeo(lite ? 22 : 40, lite ? 1.6 : 1, rn), mat, n); FRONDS.far = new THREE.InstancedMesh(frondGeo(14, 2.9, rn), mat, n);
  for (const im of [FRONDS.near, FRONDS.far]) { im.frustumCulled = false; im.receiveShadow = true; im.castShadow = false; im.count = 0; world.add(im); }
}
// chaque image : seuls les palmiers dans le champ, détaillés de près, simplifiés au loin (et rien n'est renvoyé si rien n'a changé)
function updateFronds() {
  if (!FRONDS.near) return;
  FRONDS.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); FRONDS.fr.setFromProjectionMatrix(FRONDS.m);
  let sig = 0; const cp = camera.position, lim = qualiteNom === 'ultra' ? 70 : qualiteNom === 'haute' ? 48 : 34;
  for (let i = 0; i < PALMS.length; i++) { const p = PALMS[i]; FRONDS.s.center.set(p.tx, p.ty, p.tz); const d = Math.hypot(p.tx - cp.x, p.ty - cp.y, p.tz - cp.z), st = FRONDS.fr.intersectsSphere(FRONDS.s) ? (d < (p.st === 2 ? lim + 3 : lim) ? 2 : 1) : 0; if (st !== p.st) { p.st = st; sig++; } }
  if (!sig) return;
  let a = 0, b = 0; for (const p of PALMS) { if (p.st === 2) for (const m of p.fr) FRONDS.near.setMatrixAt(a++, m); else if (p.st === 1) for (const m of p.fr) FRONDS.far.setMatrixAt(b++, m); }
  for (const [im, k] of [[FRONDS.near, a], [FRONDS.far, b]]) { im.count = k; im.visible = k > 0; im.instanceMatrix.updateRange.count = k * 16; im.instanceMatrix.needsUpdate = true; }
}
/* ---------- buissons : une boule de feuilles et de fleurs ---------- */
const bushExtra = (sh) => {
  sh.uniforms.uTime = clockU;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aFl; uniform float uTime;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n{ vec3 ip = instanceMatrix[3].xyz; transformed += normal * sin( uTime * 2.1 + ip.x * 0.7 + position.x * 5.0 + position.y * 3.0 ) * 0.012; }')
    .replace('#include <color_vertex>', '#include <color_vertex>\n{ float h = fract( dot( instanceMatrix[3].xz, vec2( 0.37, 0.61 ) ) ); vec3 gr = mix( vec3( 0.07, 0.26, 0.13 ), vec3( 0.17, 0.36, 0.10 ), fract( h * 7.0 + aFl.y * 0.6 ) ) * 1.15; vColor.rgb = mix( gr, instanceColor.rgb * 0.95, aFl.x ) * color.rgb; }');
  sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_maps>', LEAF_LIT(0.5));
};
bushExtra.key = 'buisson';
function bushGeo(n) {
  const rn = rng(31), pos = [], nor = [], col = [], fl = [], core = new THREE.IcosahedronGeometry(0.8, 1), cp = core.attributes.position;
  for (let i = 0; i < cp.count; i++) { pos.push(cp.getX(i), cp.getY(i) * 0.82, cp.getZ(i)); const l = Math.hypot(cp.getX(i), cp.getY(i), cp.getZ(i)); nor.push(cp.getX(i) / l, cp.getY(i) / l, cp.getZ(i) / l); col.push(0.3, 0.3, 0.34); fl.push(0, 0.2); }
  for (let i = 0; i < n; i++) {
    const y = 1 - 1.72 * (i + 0.5) / n, a = i * 2.39996, r = Math.sqrt(1 - y * y), bump = 1 + 0.10 * Math.sin(a * 3.0) * Math.cos(y * 5.0);
    const o = new V3(Math.cos(a) * r, y, Math.sin(a) * r), d = 0.80 + rn() * 0.26, P0 = o.clone().multiplyScalar(d * bump); P0.y *= 0.86;
    const isF = rn() < 0.4 && y > -0.5, s = isF ? 0.10 + rn() * 0.05 : 0.17 + rn() * 0.09, up = new V3(rn() - 0.5, 0.9, rn() - 0.5).normalize();
    const N = o.clone().addScaledVector(new V3(rn() - 0.5, rn() - 0.2, rn() - 0.5), 0.9).normalize(), U = new V3().crossVectors(up, N).normalize(), W = new V3().crossVectors(N, U).normalize();
    const w = isF ? s : s * 0.5, k = (0.45 + 0.55 * clamp((d - 0.8) / 0.22, 0, 1)) * (0.72 + 0.28 * clamp(y + 0.7, 0, 1)), nn = o.clone().lerp(N, 0.45).normalize();
    const q = [P0.clone().addScaledVector(W, -s), P0.clone().addScaledVector(U, w).addScaledVector(N, isF ? 0 : 0.02), P0.clone().addScaledVector(W, s), P0.clone().addScaledVector(U, -w).addScaledVector(N, isF ? 0 : 0.02)], yy = rn();
    for (const j of [0, 1, 2, 0, 2, 3]) { pos.push(q[j].x, q[j].y, q[j].z); nor.push(nn.x, nn.y, nn.z); col.push(k, k, k); fl.push(isF ? 1 : 0, yy); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('aFl', new THREE.Float32BufferAttribute(fl, 2));
  return g;
}
const bushMat = std({ color: C('#ffffff'), vertexColors: true, side: THREE.DoubleSide, roughness: 0.7, envMapIntensity: 0.6 }, bushExtra);
/* ---------- fleur : six pétales et un cœur ---------- */
function flowerGeo() {
  const pos = [], nor = [], N = 6;
  for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2, b = a + 0.42, c = a - 0.42; const p = [[0, 0, 0], [Math.cos(c) * 0.62, 0.35, Math.sin(c) * 0.62], [Math.cos(a) * 1.12, 0.5, Math.sin(a) * 1.12], [Math.cos(b) * 0.62, 0.35, Math.sin(b) * 0.62]];
    for (const j of [0, 2, 1, 0, 3, 2]) { pos.push(...p[j]); const n = new V3(-Math.cos(a) * 0.35, 1, -Math.sin(a) * 0.35).normalize(); nor.push(n.x, n.y, n.z); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return g;
}

/* ---------- arbres ronds sur les collines, au-delà de la clôture : ils donnent l'échelle du paysage ---------- */
function buildArbres() {
  const rn = rng(404), L = [], pal = ['#ff9cc8', '#c9a6f2', '#9ad3a0', '#ffc6a0', '#7fc59a'];
  for (let k = 0; k < 900 && L.length < (qualiteNom === 'basse' ? 70 : 150); k++) {
    const x = lerp(MAP.x0 - 60, MAP.x1 + 60, rn()), z = lerp(97, 158, Math.pow(rn(), 0.8)), s = lerp(1.6, 3.6, rn()); if (Math.sin(x * 0.06) + Math.sin(x * 0.023 + z * 0.09) < -0.1) continue;
    L.push([x, TH(x, z), z, s, pal[Math.floor(rn() * pal.length)], rn() * 6]);
  }
  const g = bushGeo(120), tg = new THREE.CylinderGeometry(0.09, 0.14, 1, 6, 1, true), tm = std({ color: C('#7a5a52'), roughness: 0.9 }), cells = new Map(), col = new THREE.Color();
  L.forEach((t) => { const k = Math.floor(t[0] / 80); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(t); });
  for (const l of cells.values()) {
    const a = new THREE.InstancedMesh(g, bushMat, l.length), b = new THREE.InstancedMesh(tg, tm, l.length);
    l.forEach(([x, y, z, s, c, r], i) => { a.setMatrixAt(i, M4(x, y + s * 1.55, z, 0, r, 0, s, s * 1.08, s)); a.setColorAt(i, col.set(c)); b.setMatrixAt(i, M4(x, y + s * 0.5, z, 0, r, 0, s, s * 1.4, s)); });
    for (const im of [a, b]) { im.receiveShadow = true; world.add(im); STATIC_IM.push([im, 1]); }
  }
}
