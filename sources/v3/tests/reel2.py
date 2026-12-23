"""reel2.py : vrai joueur (sans mode essai). REFUS=1 : le navigateur refuse la capture de la souris ; TACTILE=1 : ecran tactile."""
import asyncio, sys, os, time
sys.path.insert(0, os.path.dirname(__file__))
from v2 import *
E=os.environ; S=E.get('SITE','v3'); TAG=E.get('TAG','n')
async def rt2(r):
    if 'jeu.exemple' not in r.request.url:
        if 'jeu.test/' in r.request.url:
            f=BASE+'/'+S+'/site/'+r.request.url.split('jeu.test/')[1].split('?')[0]
            if os.path.exists(f): return await r.fulfill(path=f)
        return await route(r)
    p=r.request.url.split('jeu.exemple/')[1].split('?')[0].split('#')[0] or 'index.html'; f=BASE+'/'+S+'/site/'+p
    if not os.path.exists(f): return await r.fulfill(status=404,body='')
    if p.endswith(('.html','.js')):
        t=open(f,encoding='utf8').read().replace("const hot = window.claude","window.__J={P,PERF,s:()=>({x:+P.pos.x.toFixed(2),z:+P.pos.z.toFixed(2),yaw:+P.yaw.toFixed(3),st:gameState,q:qualiteNom,pr:+pixelRatio.toFixed(2),fps:+PERF.fps.toFixed(1),dev:DEVICE,ammo:document.getElementById('hud').innerText.replace(/\\s+/g,' ').slice(0,160)})};\nconst hot = window.claude",1)
        return await r.fulfill(body=t,content_type='text/html' if p.endswith('html') else 'text/javascript')
    await r.fulfill(path=f)
async def main():
    async with async_playwright() as p:
        b,ctx=await setup(p,int(E.get('VW',480)),int(E.get('VH',270))); logs=[]
        pg=await ctx.new_page(); pg.set_default_timeout(100000)
        ini="window.__er=[];addEventListener('error',e=>__er.push(e.message+' '+e.lineno));addEventListener('unhandledrejection',e=>__er.push('rejet '+(e.reason&&(e.reason.stack||e.reason))));"
        if E.get('REFUS'): ini+="Element.prototype.requestPointerLock=function(){setTimeout(()=>document.dispatchEvent(new Event('pointerlockerror')),5);return Promise.reject(new DOMException('refus','NotAllowedError'))};"
        if E.get('ABSENT'): ini+="Element.prototype.requestPointerLock=undefined;"
        if E.get('QUAL'): ini+="try{localStorage.setItem('eqr-qualite2',JSON.stringify('%s'))}catch(e){}"%E['QUAL']
        if E.get('TACTILE'): ini+="window.ontouchstart=null;Object.defineProperty(navigator,'maxTouchPoints',{get:()=>10});"
        await pg.add_init_script(ini); pg.on('pageerror',lambda e:logs.append(str(e)[:300])); pg.on('console',lambda m:logs.append(m.text[:200]) if m.type=='error' else None)
        await pg.route('**/*',rt2); t=time.time(); await pg.goto('https://jeu.exemple/')
        await pg.wait_for_function("!document.getElementById('choixPC').disabled"); print(TAG,'pret en %.1fs'%(time.time()-t),'note:',await pg.evaluate("document.getElementById('note').parentNode.innerText.slice(-230)"))
        await pg.screenshot(path=BASE+f'/tmp/{TAG}1.png')
        await pg.click('#choixPC'); await pg.wait_for_timeout(800); await pg.click('#entrer')
        await pg.wait_for_function("window.__J.s().st==='jeu'"); await pg.wait_for_timeout(2500)
        st="({lock:!!document.pointerLockElement,cur:getComputedStyle(document.getElementById('jeu')).cursor,cap:document.getElementById('capture').hidden?'':document.getElementById('capture').textContent,er:__er,...__J.s()})"
        print('entree',await pg.evaluate(st))
        await pg.keyboard.down('KeyW'); await pg.wait_for_timeout(4000); await pg.keyboard.up('KeyW'); print('avance 4s',await pg.evaluate(st)); await pg.screenshot(path=BASE+f'/tmp/{TAG}2.png')
        W,H=int(E.get('VW',480)),int(E.get('VH',270)); await pg.mouse.move(W/2,H/2); await pg.mouse.move(W/2+60,H/2); await pg.wait_for_timeout(500); print('souris',(await pg.evaluate(st))['yaw'])
        for i in range(2): await pg.mouse.click(W/2+60,H/2); await pg.wait_for_timeout(1200)
        await pg.mouse.down(); await pg.wait_for_timeout(1500); await pg.mouse.up(); print('clics+tir',await pg.evaluate(st))
        await pg.mouse.move(W-6,H/2); await pg.wait_for_timeout(1500); print('bord droit',await pg.evaluate(st)); await pg.screenshot(path=BASE+f'/tmp/{TAG}3.png')
        print('logs',[l for l in logs if 'Mixed' not in l][:8]); await b.close()
asyncio.run(main())
