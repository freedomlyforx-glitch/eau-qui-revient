"""exporte.py <site> : sort la géométrie fixe du niveau (triangles + couleur moyenne) et la liste des lampes, pour la cuisson de la lumière."""
import asyncio, sys, os, json, base64
sys.path.insert(0, os.path.dirname(__file__))
from v2 import *
JS = r"""(() => { const d = window.__dbg, T3 = THREE, out = [], v = new T3.Vector3(), m = new T3.Matrix4();
 d.scene.updateMatrixWorld(true);
 const avg = new Map(), cv = document.createElement('canvas'); cv.width = cv.height = 8; const cg = cv.getContext('2d', { willReadFrequently: true });
 const mean = (t) => { if (!t || !t.image) return [1, 1, 1]; if (avg.has(t)) return avg.get(t); let r = [0.5, 0.5, 0.5]; try { cg.clearRect(0, 0, 8, 8); cg.drawImage(t.image, 0, 0, 8, 8); const p = cg.getImageData(0, 0, 8, 8).data; r = [0, 0, 0]; for (let i = 0; i < 256; i += 4) for (let k = 0; k < 3; k++) r[k] += Math.pow(p[i + k] / 255, 2.2) / 64; } catch (e) {} avg.set(t, r); return r; };
 let tot = {}; const skip = new Set(); for (const o of [d.RIDES.wheel.mesh, d.RIDES.wheel.pods, d.RIDES.caro.mesh, d.RIDES.caro.horses, d.GRASS.mesh]) if (o) skip.add(o);
 const walk = (o) => { if (skip.has(o) || (o.isCamera)) return; const mat = o.material;
  if (o.isMesh && mat && !Array.isArray(mat) && o.layers.mask !== 8 && o.visible && (mat.isMeshStandardMaterial || mat.isMeshBasicMaterial) && !mat.transparent && !(o.isInstancedMesh && o.instanceMatrix.usage === T3.DynamicDrawUsage)) {
    const g = o.geometry, P = g.attributes.position, ix = g.index, n = ix ? ix.count : P.count, col = g.attributes.color, aW = g.attributes.aW, c = mat.color, mm = mean(mat.map), leaf = mat.alphaTest > 0 ? 1 : 0, em = mat.isMeshBasicMaterial ? 1 : 0;
    const N = o.isInstancedMesh ? o.count : 1; if (N > 1 && g.attributes.position.count < 40 && N > 400 && o.userData.surface === undefined && /Icosa|Cylinder/.test(g.type)) return;
    tot[(mat.type + ' ' + (o.userData.surface || '') + (N > 1 ? ' x' : ''))] = (tot[(mat.type + ' ' + (o.userData.surface || '') + (N > 1 ? ' x' : ''))] || 0) + n / 3 * N;
    for (let k = 0; k < N; k++) { m.copy(o.matrixWorld); let ic = [1, 1, 1]; if (o.isInstancedMesh) { const im = new T3.Matrix4(); o.getMatrixAt(k, im); if (Math.abs(im.determinant()) < 1e-9) continue; m.multiply(im); if (o.instanceColor) ic = [o.instanceColor.getX(k), o.instanceColor.getY(k), o.instanceColor.getZ(k)]; }
      for (let i = 0; i < n; i += 3) { let r = [0, 0, 0]; for (let q = 0; q < 3; q++) { const a = ix ? ix.getX(i + q) : i + q; v.fromBufferAttribute(P, a).applyMatrix4(m); out.push(v.x, v.y, v.z); if (col) { r[0] += col.getX(a) / 3; r[1] += col.getY(a) / 3; r[2] += col.getZ(a) / 3; } else if (aW) { const gw = aW.getX(a), rw = aW.getY(a); r[0] += ((0.78 * (1 - gw) + 0.10 * gw) * (1 - rw) + 0.42 * rw) / 3; r[1] += ((0.55 * (1 - gw) + 0.34 * gw) * (1 - rw) + 0.30 * rw) / 3; r[2] += ((0.48 * (1 - gw) + 0.13 * gw) * (1 - rw) + 0.42 * rw) / 3; } else { r[0] += 1 / 3; r[1] += 1 / 3; r[2] += 1 / 3; } }
        const w = aW ? [1, 1, 1] : mm; out.push(c.r * w[0] * r[0] * ic[0], c.g * w[1] * r[1] * ic[1], c.b * w[2] * r[2] * ic[2], leaf + 2 * em); } } }
  for (const ch of o.children) walk(ch); };
 walk(d.SHOOT[0].parent);
 const L = d.softLights.filter((l) => l.k > 0 && l.p.y > -40 && l.p.y < 40).map((l) => [l.p.x, l.p.y, l.p.z, l.c.r * l.base, l.c.g * l.base, l.c.b * l.base, l.r, 0]);
 for (const g of d.BULBS.glints) L.push([g.x, g.y, g.z, g.c.r * g.k * 1.5, g.c.g * g.k * 1.5, g.c.b * g.k * 1.5, 3.5 + 2.2 * g.w, 1]);
 for (const b of d.BULBS.list) L.push([b.x, b.y, b.z, b.c.r, b.c.g, b.c.b, 4.5, 2]);
 const f = new Float32Array(out), u = new Uint8Array(f.buffer); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768));
 return { b: btoa(s), n: out.length / 13, L, tot, mx: d.BULBS.list.reduce((a, b) => Math.max(a, b.c.r, b.c.g, b.c.b), 0), nl: d.softLights.length }; })()"""
async def main():
    async with async_playwright() as p:
        b, ctx = await setup(p, 160, 90); logs = []
        pg = await page(ctx, logs); await pg.wait_for_function("window.__dbg"); 
        r = await pg.evaluate(JS); open(BASE + '/cuisson/scene.bin', 'wb').write(base64.b64decode(r['b'])); json.dump(r['L'], open(BASE + '/cuisson/lampes.json', 'w'))
        print(r['n'], 'triangles', len(r['L']), 'lampes', r['tot'], r['mx'], r['nl']); print(logs[:4]); await b.close()
asyncio.run(main())
