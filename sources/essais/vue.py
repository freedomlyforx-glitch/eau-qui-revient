"""vue.py <dossier> [scènes…] : boucle arrêtée, on ne dessine que les images regardées ; capture + temps par image (rendu logiciel)."""
import asyncio, sys, os, json, base64, time
sys.path.insert(0, os.path.dirname(__file__))
from v2 import *
S = {
 'jetee_nuit': "d.setTimeOfDay(430); P.pos.set(2, 0.03, -30); P.yaw = 0.1; P.pitch = 0.02;",
 'prom_nuit': "d.setTimeOfDay(430); P.pos.set(-20, 0, 6); P.yaw = -1.6; P.pitch = 0.03;",
 'plage_nuit': "d.setTimeOfDay(430); P.pos.set(-30, d.TH(-30, -20), -20); P.yaw = -0.4; P.pitch = 0.05;",
 'phare_nuit': "d.setTimeOfDay(430); P.pos.set(2, 0.03, -60); P.yaw = 1.5; P.pitch = 0.1;",
 'stand_nuit': "d.setTimeOfDay(430); P.pos.set(0, 0.03, -42); P.yaw = 0.9; P.pitch = 0;",
 'prom_jour': "d.setTimeOfDay(215); P.pos.set(-6, 0, 8); P.yaw = -2.0; P.pitch = 0.02;",
 'fleurs_jour': "d.setTimeOfDay(215); P.pos.set(-45, d.TH(-45, 20), 20); P.yaw = 2.6; P.pitch = -0.12;",
 'pelouse_jour': "d.setTimeOfDay(215); P.pos.set(20, d.TH(20, 40), 40); P.yaw = -1.9; P.pitch = -0.1;",
 'jetee_jour': "d.setTimeOfDay(215); P.pos.set(3, 0.03, -18); P.yaw = 0.35; P.pitch = -0.1;",
 'lagon_jour': "d.setTimeOfDay(215); P.pos.set(100, d.TH(100, 50), 50); P.yaw = -1.75; P.pitch = -0.08;",
 'maison_jour': "d.setTimeOfDay(215); P.pos.set(32, d.TH(32, 44), 44); P.yaw = 3.14; P.pitch = 0.05;",
 'ville_jour': "d.setTimeOfDay(215); P.pos.set(-20, 0, 22); P.yaw = 3.6; P.pitch = 0.05;",
 'villa_int': "d.setTimeOfDay(215); P.pos.set(-133, 7.3, -3); P.yaw = 0.5; P.pitch = -0.02;",
 'ciel_soir': "d.setTimeOfDay(330); P.pos.set(10, 0, 3); P.yaw = -0.3; P.pitch = 0.18;",
 'sous_jetee': "d.setTimeOfDay(215); P.pos.set(0, d.TH(0, -14), -14); P.yaw = 0.2; P.pitch = 0;",
}
async def main():
    out = sys.argv[1]; names = sys.argv[2:] or list(S)
    os.makedirs(out, exist_ok=True); N = int(os.environ.get('N', 6)); T = int(os.environ.get('T', 0)); pre = os.environ.get('PRE', '')
    async with async_playwright() as p:
        b, ctx = await setup(p, int(os.environ.get('VW', 1280)), int(os.environ.get('VH', 720)))
        logs = []; pg = await ctx.new_page(); pg.set_default_timeout(400000)
        if QUAL: await pg.add_init_script("try{localStorage.setItem('eqr-qualite2','" + QUAL + "')}catch(e){}")
        await pg.add_init_script("window.__stop = false; { const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (cb) => raf((t) => { if (window.__stop) { window.__cb = cb; return; } cb(t); }); }")
        pg.on('pageerror', lambda e: logs.append('[page] ' + str(e) + str(getattr(e, 'stack', ''))[:300]))
        pg.on('console', lambda m: logs.append('[' + m.type + '] ' + m.text[:600]) if m.type in ('error', 'warning') or 'LOG' in m.text else None)
        await pg.route('**/*', route); t0 = time.time(); await pg.goto('http://jeu.test/' + os.environ.get('URL', ''))
        try: await pg.wait_for_function("window.__dbg", timeout=60000)
        except Exception: print('PAS DE DEMARRAGE', logs[:6]); return
        await pg.evaluate("window.__stop = true"); await pg.wait_for_timeout(500)
        print('chargement %.1f s' % (time.time() - t0))
        await pg.evaluate("(() => { const d = window.__dbg; d.chooseDevice('pc'); d.startGame(); d.REV.mode = 'jamais'; if (!d.WARM.done) d.warmUp(); " + pre + " })()")
        for n in names:
            r = await pg.evaluate("""(async () => { const MV = window.__mv || 0; const d = window.__dbg, P = d.P, gl = d.renderer.getContext(), px = new Uint8Array(4); %s P.vel.set(0,0,0); d.step(3, 0.03);
              const go = () => { if (MV) { P.yaw += 0.02 * MV; P.pos.x += 0.07 * MV; P.vel.set(0,0,0); } d.simulate(1/60, true); gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px); }; const ts = [];
              for (let i = 0; i < %d; i++) go(); for (let i = 0; i < %d; i++) { const t = performance.now(); go(); ts.push(performance.now() - t); }
              d.simulate(1/60, true); return { img: document.getElementById('jeu').toDataURL('image/jpeg', 0.93), ts, pr: [document.getElementById('jeu').width, document.getElementById('jeu').height] }; })()""" % (S[n], N, T))
            open(out + '/' + n + '.jpg', 'wb').write(base64.b64decode(r['img'].split(',')[1]))
            ts = sorted(r['ts']); print(n, r['pr'], ('médiane %.0f ms' % ts[len(ts)//2]) if ts else '')
        if os.environ.get('EVAL'): print(await pg.evaluate("(() => { const d = window.__dbg; " + os.environ['EVAL'] + " })()"))
        print('\n'.join(logs[:12])); await b.close()
asyncio.run(main())
