import numpy as np, cv2, sys, os
from PIL import Image
W,H=4096,1024; a=np.fromfile('/tmp/ciel4k.raw',np.float32).reshape(H,W,6); al=a[...,3]
w=np.clip(al,0,1)**2+1e-6; F=np.empty_like(a)
# sous les bords des nuages, on prolonge l'éclairage pour éviter tout liseré
for k in (0,1,2,4,5):
    b=cv2.copyMakeBorder(a[...,k]*w,64,64,128,128,cv2.BORDER_WRAP) ; c=cv2.copyMakeBorder(w,64,64,128,128,cv2.BORDER_WRAP)
    g=cv2.GaussianBlur(b,(0,0),6)/cv2.GaussianBlur(c,(0,0),6); g=g[64:-64,128:-128]; m=np.clip(al*3,0,1); F[...,k]=g*(1-m)+a[...,k]*m
os.makedirs('../v3/src/cuit',exist_ok=True)
q=lambda x:(np.clip(x,0,1)*255+.5).astype(np.uint8)
E=q(np.stack([np.sqrt(np.clip(F[...,k]/.30,0,1)) for k in (0,1,2)],-1)); M=q(np.stack([al,F[...,4],1-np.exp(-(F[...,5]/26000)**2)],-1))
for n,I in (('ciel_l',E),('ciel_m',M)):
    I=I[::-1]   # la texture se lit de bas en haut
    for s,sz in (('',(4096,1024)),('_p',(2048,512))):
        im=Image.fromarray(I); im=im if s=='' else im.resize(sz,Image.LANCZOS); p='../v3/src/cuit/%s%s.jpg'%(n,s); im.save(p,quality=82 if s=='' else 84,subsampling=0); print(p,os.path.getsize(p)//1024,'ko')
