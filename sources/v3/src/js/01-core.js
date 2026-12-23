/* =========================================================
   Noyau : outils, qualité, rendu, scène, lumières douces
   ========================================================= */
const $ = (id) => document.getElementById(id);
const V3 = THREE.Vector3;
const UP = new V3(0, 1, 0);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, l, dt) => lerp(a, b, 1 - Math.exp(-l * dt));
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
function rng(seed) { return function () { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const R = rng(20261101);
const rr = (a, b) => a + (b - a) * R();
const rnd = (a, b) => a + (b - a) * Math.random();
const C = (h) => new THREE.Color(h);
const HDR = (h, k) => new THREE.Color(h).multiplyScalar(k);
const DEBUG = location.hostname === 'jeu.test';
const reduceMotion = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
const IS_TOUCH = !!(window.matchMedia && matchMedia('(pointer: coarse)').matches) || ('ontouchstart' in window && navigator.maxTouchPoints > 0);
const noteEl = $('note');
function store(k, v) { try { if (v === undefined) return localStorage.getItem('eqr-' + k); localStorage.setItem('eqr-' + k, typeof v === 'string' ? v : JSON.stringify(v)); } catch (e) { return null; } }
function storeJSON(k, def) { try { const s = store(k); return s ? JSON.parse(s) : def; } catch (e) { return def; } }

if (!window.THREE || !THREE.EffectComposer || !THREE.MarchingCubes) {
  noteEl.textContent = "Le moteur 3D n'a pas pu se charger. Vérifie la connexion puis recharge la page.";
  throw new Error('three manquant');
}
THREE.ColorManagement.legacyMode = false;

/* ---------- fluidité : le moteur recalculait la place de chaque objet à chaque passe, même immobile ----------
   On garde en mémoire la dernière position, rotation et taille : tant qu'elles n'ont pas changé, rien n'est recalculé. */
{
  const O = THREE.Object3D.prototype, add0 = O.add;
  O.updateMatrix = function () {
    const p = this.position, q = this.quaternion, s = this.scale; let c = this._mc;
    if (c === undefined) { c = this._mc = new Float64Array(10); c[0] = NaN; }
    else if (c[0] === p.x && c[1] === p.y && c[2] === p.z && c[3] === q.x && c[4] === q.y && c[5] === q.z && c[6] === q.w && c[7] === s.x && c[8] === s.y && c[9] === s.z) return;
    c[0] = p.x; c[1] = p.y; c[2] = p.z; c[3] = q.x; c[4] = q.y; c[5] = q.z; c[6] = q.w; c[7] = s.x; c[8] = s.y; c[9] = s.z;
    this.matrix.compose(p, q, s); this.matrixWorldNeedsUpdate = true;
  };
  // un objet rattaché ailleurs change de place dans le monde sans avoir bougé chez lui
  O.add = function (o) { const r = add0.apply(this, arguments); for (let i = 0; i < arguments.length; i++) { const a = arguments[i]; if (a && a.isObject3D) a.matrixWorldNeedsUpdate = true; } return r; };
}
let FRAME = 0;
// compteur de fluidité : à activer dans les réglages pour savoir combien d'images par seconde l'appareil affiche vraiment
const IPS = { on: false, n: 0, t: 0 };

/* ---------- brume : elle se teinte vers le soleil et s'allège en altitude ---------- */
const FOGU = { sun: { value: new THREE.Vector3(0, 1, 0) }, col: { value: new THREE.Color(0, 0, 0) } };
THREE.ShaderChunk.fog_pars_fragment = [
  '#ifdef USE_FOG', '\tuniform vec3 fogColor;', '\tvarying float vFogDepth;',
  '\t#ifdef FOG_EXP2', '\t\tuniform float fogDensity;', '\t#else', '\t\tuniform float fogNear;', '\t\tuniform float fogFar;', '\t#endif',
  '\t#ifdef SOFT_FOG', '\t\tuniform vec3 uFogSun; uniform vec3 uFogSunCol;', '\t#endif', '#endif'].join('\n');
THREE.ShaderChunk.fog_fragment = [
  '#ifdef USE_FOG',
  '\t#ifdef FOG_EXP2', '\t\tfloat fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );', '\t#else', '\t\tfloat fogFactor = smoothstep( fogNear, fogFar, vFogDepth );', '\t#endif',
  '\tvec3 fogCol = fogColor;',
  '\t#ifdef SOFT_FOG',
  '\t\tfloat fogS = max( dot( normalize( vSoftW - cameraPosition ), uFogSun ), 0.0 );',
  '\t\tfogCol += uFogSunCol * ( pow( fogS, 8.0 ) * 0.85 + fogS * fogS * 0.15 );',
  '\t\tfogFactor *= mix( 1.0, 0.5, smoothstep( 6.0, 70.0, vSoftW.y ) );',
  '\t#endif',
  '\tgl_FragColor.rgb = mix( gl_FragColor.rgb, fogCol, fogFactor );',
  '#endif'].join('\n');

/* ---------- qualité ---------- */
// ao : ombrage des recoins · refl : reflets du décor dans la mer (taille relative) · rays : rayons du soleil
// grass : brins d'herbe (0 = aucun) · tex : finesse des matières · shW : largeur de la zone d'ombres portées
const PRESETS = {
  ultra: { px: 8.5, pr: 2.0, rs: 0.8, shadow: 4096, shW: 150, trans: true, mc: 30, balls: 3000, debris: 500, soft: 10, confetti: 800, shadows: true, shadowEvery: 1, tex: 1024, ao: 1, refl: 0.75, rays: 1, grass: 3, fxaa: 1 },
  haute: { px: 3.0, pr: 1.5, rs: 0.72, shadow: 2048, shW: 110, trans: true, mc: 30, balls: 3000, debris: 500, soft: 10, confetti: 800, shadows: true, shadowEvery: 1, tex: 1024, ao: 1, refl: 0.5, rays: 1, grass: 2, fxaa: 1 },
  moyenne: { px: 1.5, pr: 1.0, rs: 0.62, shadow: 1536, shW: 66, trans: false, mc: 26, balls: 1500, debris: 320, soft: 4, confetti: 450, shadows: true, shadowEvery: 2, tex: 512, ao: 1, refl: 0, rays: 0, grass: 1, fxaa: 1 },
  basse: { px: 1.0, pr: 0.85, rs: 0.55, shadow: 1024, shW: 60, trans: false, mc: 22, balls: 700, debris: 200, soft: 3, confetti: 260, shadows: false, shadowEvery: 2, tex: 256, ao: 0, refl: 0, rays: 0, grass: 0, fxaa: 0 }
};
const QUAL_ORDER = ['basse', 'moyenne', 'haute', 'ultra'];
// sur téléphone, la carte des ombres du réglage moyen est un peu plus petite : presque moitié moins de points à remplir, pour un bord d'ombre à peine plus doux
if (IS_TOUCH) PRESETS.moyenne.shadow = 1280;
// premier lancement : la carte graphique dit ce qu'elle est ; celles qui sont intégrées au processeur partent sur un réglage léger
let GPU_NOM = '';
function devine() {
  try {
    const g = document.createElement('canvas').getContext('webgl'), e = g.getExtension('WEBGL_debug_renderer_info'), n = String(e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER));
    const x = g.getExtension('WEBGL_lose_context'); if (x) x.loseContext();
    GPU_NOM = n; if (IS_TOUCH) return 'moyenne';
    if (/swiftshader|basic render|llvmpipe|software/i.test(n) || /Intel.*HD Graphics (2|3|4|5)\d{2,3}\b/i.test(n) || /Intel.*HD Graphics(?! \d)/i.test(n)) return 'basse';
    if (/Intel(?!.*Arc)|Iris|UHD|Vega|Radeon(\(TM\))? (R\d |\d{3}M|Graphics)|Mali|Adreno|PowerVR|GeForce (MX|GT |9[1-4]0M|8\d0M|7\d0M)/i.test(n)) return 'moyenne';
  } catch (e) {}
  return 'haute';
}
const DEVINE = devine(), GPU_LOGICIEL = /swiftshader|basic render|llvmpipe|software/i.test(GPU_NOM);
let qualiteNom = store('qualite2') || (IS_TOUCH ? 'moyenne' : DEVINE);
if (!PRESETS[qualiteNom]) qualiteNom = 'haute';
const Q = Object.assign({}, PRESETS[qualiteNom]);

/* ---------- rendu ---------- */
const canvas = $('jeu');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
} catch (e) {
  noteEl.textContent = "Ce navigateur n'arrive pas à afficher la 3D (WebGL). Essaie avec Chrome, Edge, Safari ou Firefox à jour.";
  throw e;
}
renderer.debug.checkShaderErrors = DEBUG;      // en jeu, on n'attend pas la carte graphique à chaque nouvelle matière pour vérifier qu'elle est correcte
IPS.on = store('ips') === '1';
const isWebGL2 = renderer.capabilities.isWebGL2;
const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
// sur téléphone on démarre un cran plus bas : la définition remonte toute seule si l'appareil suit
// outRatio : finesse de l'image affichée ; pixelRatio : finesse à laquelle le décor est vraiment dessiné (plus petite, puis reconstituée)
let pixelRatio = 1, outRatio = 1;
function setRatios(p) { outRatio = Math.min(window.devicePixelRatio || 1, IS_TOUCH ? 1.35 : p.pr, Math.sqrt(p.px * 1e6 / (innerWidth * innerHeight))) /* nombre total de points plafonné, quel que soit l’écran */; if (!isWebGL2) { pixelRatio = outRatio; return; } pixelRatio = outRatio * p.rs; }
setRatios(Q);
renderer.setPixelRatio(outRatio);
renderer.setSize(innerWidth, innerHeight, false);
renderer.shadowMap.enabled = true;
/* Ombres du réglage "moyenne" (celui des téléphones) : un filtre à 9 lectures par point d'image au lieu de 16.
   Le bord de l'ombre reste doux, à peine moins large, et chaque point d'image éclairé coûte nettement moins cher. */
let PCF9 = false;
{
  const ch = THREE.ShaderChunk, a = '#if defined( SHADOWMAP_TYPE_PCF )', b = '#elif defined( SHADOWMAP_TYPE_PCF_SOFT )', s = ch.shadowmap_pars_fragment, i = s.indexOf(a), j = s.indexOf(b);
  if (i > 0 && j > i) {
    ch.shadowmap_pars_fragment = s.slice(0, i) + a + '\n' + [
      'vec2 texelSize = vec2( 1.0 ) / shadowMapSize;',
      'vec2 st9 = shadowCoord.xy * shadowMapSize; vec2 f9 = fract( st9 ); vec2 uv9 = ( floor( st9 ) + 0.5 ) * texelSize;',
      'float dx9 = texelSize.x, dy9 = texelSize.y, z9 = shadowCoord.z;',
      'float r0 = ( 1.0 - f9.x ) * texture2DCompare( shadowMap, uv9 + vec2( - dx9, - dy9 ), z9 ) + texture2DCompare( shadowMap, uv9 + vec2( 0.0, - dy9 ), z9 ) + f9.x * texture2DCompare( shadowMap, uv9 + vec2( dx9, - dy9 ), z9 );',
      'float r1 = ( 1.0 - f9.x ) * texture2DCompare( shadowMap, uv9 + vec2( - dx9, 0.0 ), z9 ) + texture2DCompare( shadowMap, uv9, z9 ) + f9.x * texture2DCompare( shadowMap, uv9 + vec2( dx9, 0.0 ), z9 );',
      'float r2 = ( 1.0 - f9.x ) * texture2DCompare( shadowMap, uv9 + vec2( - dx9, dy9 ), z9 ) + texture2DCompare( shadowMap, uv9 + vec2( 0.0, dy9 ), z9 ) + f9.x * texture2DCompare( shadowMap, uv9 + vec2( dx9, dy9 ), z9 );',
      'shadow = ( ( 1.0 - f9.y ) * r0 + r1 + f9.y * r2 ) * 0.25;'
    ].join('\n') + '\n' + s.slice(j);
    PCF9 = true;
  }
}
const shadowType = (name) => PCF9 && name === 'moyenne' ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
renderer.shadowMap.type = shadowType(qualiteNom);
renderer.shadowMap.autoUpdate = false;
renderer.outputEncoding = THREE.LinearEncoding;
renderer.toneMapping = THREE.NoToneMapping;

const scene = new THREE.Scene();
const FOG_COLOR = C('#ffc6c8');
const FOG = { color: { value: FOG_COLOR }, density: { value: 0.0062 } };
scene.fog = new THREE.FogExp2(FOG_COLOR, 0.0062);
const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.15, 2000);
camera.rotation.order = 'YXZ';
scene.add(camera);
const SUN_AZ = 0.38, SUN_EL = 0.16;
const SUN_DIR = new V3(Math.sin(SUN_AZ) * Math.cos(SUN_EL), Math.sin(SUN_EL), -Math.cos(SUN_AZ) * Math.cos(SUN_EL)).normalize();
// la lumière vient d'un peu plus haut que le disque du soleil : des ombres franches au sol
const LIGHT_EL = 0.52, LIGHT_DIR = new V3(Math.sin(SUN_AZ) * Math.cos(LIGHT_EL), Math.sin(LIGHT_EL), -Math.cos(SUN_AZ) * Math.cos(LIGHT_EL)).normalize();
const clockU = { value: 0 };

/* ---------- lumières douces (éclairage local bon marché, sans ombre) ---------- */
const SOFT_N = Q.soft, SOFT_GAIN = 0.62;
// textures lues un cran plus net : la reconstitution de l'image lisse d'elle-même le scintillement
if (isWebGL2) for (const [k, a] of [['map_fragment', 'texture2D( map, vUv )'], ['normal_fragment_maps', 'texture2D( normalMap, vUv )']]) THREE.ShaderChunk[k] = THREE.ShaderChunk[k].split(a).join(a.replace(' )', ', -0.6 )'));
// valeurs rangées à plat : elles partent telles quelles vers la carte graphique, sans recopie
const SOFT = { pos: { value: new Float32Array(SOFT_N * 4) }, col: { value: new Float32Array(SOFT_N * 3) } };
for (let i = 0; i < SOFT_N; i++) { SOFT.pos.value[i * 4 + 1] = -999; SOFT.pos.value[i * 4 + 3] = 0.01; }
const softLights = [];
function addSoft(x, y, z, color, intensity, radius, opts) {
  const l = { p: new V3(x, y + (typeof YOFF === 'number' ? YOFF : 0), z), c: C(color), k: intensity, r: radius, on: true, flick: (opts && opts.flick) || 0, ph: Math.random() * 10, base: intensity };
  softLights.push(l); return l;
}
const _softTmp = [];
function updateSoftLights(cam) {
  // les plus proches d'abord, par insertion dans une petite liste (aucune allocation)
  let n = 0;
  for (let j = 0; j < softLights.length; j++) {
    const l = softLights[j]; l.slot = -1; if (l.baked && l.on !== l.cuitOn) { if (l.cuitOn !== undefined || !l.on) lvLampe(l); l.cuitOn = l.on; } if (!l.on || l.k <= 0) continue;
    const d = l.p.distanceTo(cam) - l.r * 1.2; if (n === SOFT_N && d >= _softTmp[n - 1]._d) continue;
    l._d = d; let i = n < SOFT_N ? n++ : n - 1;
    while (i > 0 && _softTmp[i - 1]._d > d) { _softTmp[i] = _softTmp[i - 1]; i--; }
    _softTmp[i] = l;
  }
  const sp = SOFT.pos.value, sc = SOFT.col.value;
  for (let i = 0; i < SOFT_N; i++) {
    if (i < n) {
      const l = _softTmp[i]; let k = l.k; l.slot = i;
      if (l.flick) k *= 1 - l.flick * (0.5 + 0.5 * Math.sin(clockU.value * 13 + l.ph) * Math.sin(clockU.value * 7.3 + l.ph * 2));
      // fondu doux pour les lumières qui entrent ou sortent de la sélection
      const fade = i >= SOFT_N - 2 ? 0.5 : 1;
      const g = k * fade * SOFT_GAIN;
      sp[i * 4] = l.p.x; sp[i * 4 + 1] = l.p.y; sp[i * 4 + 2] = l.p.z; sp[i * 4 + 3] = l.baked ? -l.r : l.r;
      sc[i * 3] = l.c.r * g; sc[i * 3 + 1] = l.c.g * g; sc[i * 3 + 2] = l.c.b * g;
    } else { sp[i * 4] = 0; sp[i * 4 + 1] = -999; sp[i * 4 + 2] = 0; sp[i * 4 + 3] = 0.01; sc[i * 3] = 0; sc[i * 3 + 1] = 0; sc[i * 3 + 2] = 0; }
  }
}
const SOFT_VERT_PARS = 'varying vec3 vSoftW;';
const SOFT_VERT = 'vec4 sw4 = vec4( transformed, 1.0 );\n#ifdef USE_INSTANCING\nsw4 = instanceMatrix * sw4;\n#endif\nvSoftW = ( modelMatrix * sw4 ).xyz;';
// sols mouillés (la nuit, à marée haute) et ombre portée par la lampe la plus proche du joueur
const WETU = { value: 0 };
/* ---------- lumière cuite ----------
   Pour chaque mètre cube d'air du niveau, on a calculé d'avance : la part de ciel visible (ombre des recoins, dessous des toits), la lumière
   du soleil renvoyée par le sol et les murs, l'éclairage de TOUTES les lampes, enseignes et guirlandes avec leurs ombres, et l'ombre du décor.
   Le jeu lit deux petites textures en volume au lieu de recalculer lampe par lampe, pour chaque point de l'image. */
const LV = { on: false, nx: 312, ny: 24, nz: 256, o: new V3(-160, -4, -170), s: new V3(312, 22.8, 256), a: null, orig: null, dirty: false,
  u: { uLvA: { value: null }, uLvB: { value: null }, uLvK: { value: new THREE.Vector4(0.35, 1.5, 0, 0) }, uLvSun: { value: new THREE.Color(0, 0, 0) } } };
if (isWebGL2) {
  const mk = (d, x, y, z) => { const t = new THREE.Data3DTexture(d, x, y, z); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t; };
  LV.u.uLvA.value = mk(new Uint8Array([0, 0, 0, 255]), 1, 1, 1); LV.u.uLvB.value = mk(new Uint8Array([0, 0, 0, 255]), 1, 1, 1);
  const image = (n) => new Promise((ok, ko) => { const i = new Image(); i.onload = () => { const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(i, 0, 0); ok(g.getImageData(0, 0, c.width, c.height).data); }; i.onerror = ko; i.src = 'cuit/' + n + '.jpg'; });
  LV.pret = Promise.all([image('lum_a'), image('lum_b'), image('lum_c')]).then(([pa, pb, pc]) => {
    const { nx, ny, nz } = LV, A = new Uint8Array(nx * ny * nz * 4), B2 = new Uint8Array(nx * ny * nz * 4), W = nx * 6;
    // les images rangent les 24 étages en six colonnes ; la texture veut x, puis y (hauteur), puis z
    for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++) {
      let i = ((Math.floor(y / 6) * nz + z) * W + (y % 6) * nx) * 4, o = (z * ny + y) * nx * 4;
      for (let x = 0; x < nx; x++, i += 4, o += 4) { A[o] = pa[i]; A[o + 1] = pa[i + 1]; A[o + 2] = pa[i + 2]; A[o + 3] = pc[i]; B2[o] = pb[i]; B2[o + 1] = pb[i + 1]; B2[o + 2] = pb[i + 2]; B2[o + 3] = pc[i + 1]; }
    }
    LV.a = A; LV.orig = A.slice(); LV.u.uLvA.value.dispose(); LV.u.uLvB.value.dispose(); LV.u.uLvA.value = mk(A, nx, ny, nz); LV.u.uLvB.value = mk(B2, nx, ny, nz);
    for (const l of softLights) if (l.fixe) l.baked = true;
    LV.on = true;
  }).catch(() => {});
}
// une lampe s'éteint (ou se rallume) : on assombrit les cases qu'elle éclairait
function lvLampe(l) {
  if (!LV.on) return; const { nx, ny, nz, o, a, orig } = LV, dy = LV.s.y / ny, r = Math.min(l.r * 0.85, 9);
  const x0 = Math.max(0, Math.floor(l.p.x - r - o.x)), x1 = Math.min(nx - 1, Math.ceil(l.p.x + r - o.x)), y0 = Math.max(0, Math.floor((l.p.y - r - o.y) / dy)), y1 = Math.min(ny - 1, Math.ceil((l.p.y + r - o.y) / dy)), z0 = Math.max(0, Math.floor(l.p.z - r - o.z)), z1 = Math.min(nz - 1, Math.ceil(l.p.z + r - o.z));
  for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    let k = 1; const px = o.x + x + 0.5, py = o.y + (y + 0.5) * dy, pz = o.z + z + 0.5;
    for (const m of softLights) { if (!m.baked || m.on) continue; const d = Math.hypot(px - m.p.x, py - m.p.y, pz - m.p.z) / Math.min(m.r * 0.85, 9); if (d < 1) k *= 0.25 + 0.75 * d * d; }
    const i = ((z * ny + y) * nx + x) * 4; a[i] = orig[i] * k; a[i + 1] = orig[i + 1] * k; a[i + 2] = orig[i + 2] * k;
  }
  LV.u.uLvA.value.needsUpdate = true;
}
{ // au-delà de la zone d'ombres précises (ou sans elle), l'ombre du décor vient de la lumière cuite
  const c = THREE.ShaderChunk, k = 'vDirectionalShadowCoord[ i ] ) : 1.0;\n\t\t#endif', q = c.lights_fragment_begin;
  if (isWebGL2 && q.includes(k)) c.lights_fragment_begin = q.replace(k, 'vDirectionalShadowCoord[ i ] ) : 1.0;\n\t\t#ifdef SOFT_LV\n\t\t{ vec3 sc9 = abs( vDirectionalShadowCoord[ i ].xyz - 0.5 ); directLight.color *= mix( 1.0, lvB.a, smoothstep( 0.4, 0.49, max( sc9.x, sc9.y ) ) ); }\n\t\t#endif\n\t\t#elif defined( SOFT_LV )\n\t\tdirectLight.color *= lvB.a;\n\t\t#endif');
}
const SOFT_FRAG_PARS = 'varying vec3 vSoftW; uniform vec4 uSoftPos[' + SOFT_N + ']; uniform vec3 uSoftCol[' + SOFT_N + ']; uniform float uWetK;' + (isWebGL2 ? '\n#define SOFT_LV\nprecision mediump sampler3D; uniform sampler3D uLvA, uLvB; uniform vec4 uLvK; uniform vec3 uLvSun; vec4 lvA, lvB;' : '');
const LV_G = (v) => v.toFixed(3), LV_LIT = 'lvN = inverseTransformDirection( normal, viewMatrix ); { vec3 q = ( vSoftW + lvN * 0.75 - vec3( ' + LV_G(LV.o.x) + ', ' + LV_G(LV.o.y) + ', ' + LV_G(LV.o.z) + ' ) ) / vec3( ' + LV_G(LV.s.x) + ', ' + LV_G(LV.s.y) + ', ' + LV_G(LV.s.z) + ' ); lvA = texture( uLvA, q ); lvB = texture( uLvB, q ); }';
const SOFT_FRAG = [
  '{',
  isWebGL2 ? [
    // ambiance : le ciel n'éclaire que ce qui le voit ; le soleil rebondit ; les lampes sont déjà calculées
    '  float lvS = lvA.a; reflectedLight.indirectDiffuse *= lvS * lvS * 0.55 + lvS * 0.45; reflectedLight.indirectSpecular *= smoothstep( 0.0, 0.75, lvS ) * 0.9 + 0.1;',
    '  vec3 lvC = lvB.rgb * lvB.rgb * uLvSun + lvA.rgb * lvA.rgb * mix( uLvK.x, 1.0, 1.0 - lvS ) * uLvK.y;',
    '  reflectedLight.indirectDiffuse += material.diffuseColor * lvC;'].join('\n') : '',
  '  vec3 swN = normalize( inverseTransformDirection( normal, viewMatrix ) );',
  '  for ( int i = 0; i < ' + SOFT_N + '; i ++ ) {',
  '    vec4 pr = uSoftPos[ i ];',
  '    vec3 L = pr.xyz - vSoftW; float d = length( L );',
  '    float att = clamp( 1.0 - d / abs( pr.w ), 0.0, 1.0 ); att *= att;',
  '    if ( att <= 0.0 ) continue;',
  '    float nd = max( dot( swN, L / max( d, 0.001 ) ), 0.0 ) * 0.88 + 0.12;',
  '    if ( pr.w > 0.0 ) reflectedLight.directDiffuse += diffuseColor.rgb * uSoftCol[ i ] * att * nd;',      // (rayon négatif : lampe cuite, seul son reflet est calculé ici)
  // reflet de la lampe sur les matières lisses ou mouillées
  '    float gl = 1.0 - material.roughness; if ( gl > 0.22 ) { vec3 Hs = normalize( normalize( ( viewMatrix * vec4( L, 0.0 ) ).xyz ) + geometry.viewDir ); float nh = max( dot( geometry.normal, Hs ), 0.0 );',
  '      reflectedLight.directSpecular += uSoftCol[ i ] * att * pow( nh, 10.0 + 320.0 * gl * gl * gl ) * gl * gl * ( 0.25 + 2.4 * gl ) * step( 0.0, dot( swN, L ) ); }',
  '  }',
  '}'
].join('\n');
function softPatch(shader, extra) {
  // les lumières douces sont les mêmes pour toutes les matières : on ne les renvoie qu'au changement de programme, comme les autres lumières
  const lit = shader.uniforms.ambientLightColor;
  if (lit) {
    shader.uniforms.uSoftPos = { get value() { return SOFT.pos.value; }, get needsUpdate() { return lit.needsUpdate !== false; } };
    shader.uniforms.uSoftCol = { get value() { return SOFT.col.value; }, get needsUpdate() { return lit.needsUpdate !== false; } };
  } else { shader.uniforms.uSoftPos = SOFT.pos; shader.uniforms.uSoftCol = SOFT.col; }
  shader.uniforms.uFogSun = FOGU.sun; shader.uniforms.uFogSunCol = FOGU.col;
  shader.uniforms.uWetK = WETU; if (isWebGL2) Object.assign(shader.uniforms, LV.u);
  shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + SOFT_VERT_PARS).replace('#include <project_vertex>', '#include <project_vertex>\n' + SOFT_VERT);
  // la carte de relief porte aussi la brillance dans son canal alpha (matières de l'atelier)
  shader.fragmentShader = '#define SOFT_FOG\n' + shader.fragmentShader.replace('#include <common>', '#include <common>\n' + SOFT_FRAG_PARS).replace('#include <lights_fragment_begin>', (isWebGL2 ? 'vec3 ' + LV_LIT + '\n' : '') + '#include <lights_fragment_begin>').replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + SOFT_FRAG)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n#ifdef USE_NORMALMAP\n\troughnessFactor *= texture2D( normalMap, vUv ).a;\n#endif')
    // sols mouillés : les surfaces à plat deviennent luisantes (matières créées avec « wet »)
    .replace('#include <lights_physical_fragment>', '#ifdef SOFT_WET\n\troughnessFactor *= mix( 1.0, 0.36, uWetK * smoothstep( 0.75, 0.97, inverseTransformDirection( normal, viewMatrix ).y ) );\n#endif\n#include <lights_physical_fragment>');
  if (extra) extra(shader);
}
function std(o, extra) {
  const wet = o && o.wet; if (wet) { o = Object.assign({}, o); delete o.wet; }
  const m = new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.85, metalness: 0, envMapIntensity: 0.7 }, o));
  if (wet) m.defines = Object.assign(m.defines || {}, { SOFT_WET: '' });
  m.onBeforeCompile = (sh) => softPatch(sh, extra);
  if (extra) m.customProgramCacheKey = () => 'x' + extra.key;
  return m;
}
function phys(o, extra) {
  const m = new THREE.MeshPhysicalMaterial(o);
  m.onBeforeCompile = (sh) => softPatch(sh, extra);
  if (extra) m.customProgramCacheKey = () => 'p' + extra.key;
  return m;
}

/* ---------- ambiances par zone : brume, halo, exposition ---------- */
const ZONE_DEF = { fog: 0.0048, bloom: 0.55, expo: 1.0 };
const ZONES = [];
function addZone(test, v) { ZONES.push({ test, v }); }
const zoneCur = Object.assign({}, ZONE_DEF);
