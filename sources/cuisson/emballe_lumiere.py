import numpy as np, os
from PIL import Image
NX,NY,NZ=312,24,256; a=np.fromfile('/tmp/lum.raw',np.float32).reshape(NY,NZ,NX,9)
print('ciel',np.percentile(a[...,3],[1,10,50,90]).round(2),'lampes',np.percentile(a[...,:3].max(-1),[50,90,99,99.9]).round(3),'rebond',np.percentile(a[...,4:7],[50,90,99,99.9]).round(3),'matière',(a[...,8]>=.3).mean())
import cv2
bad=a[...,8]>=.3
# léger lissage dans chaque tranche (le bruit du tirage), sans mélanger avec la matière
w=(~bad).astype(np.float32)
for y in range(NY):
    W=cv2.GaussianBlur(w[y],(0,0),.6)+1e-4
    for k in range(8): a[y,...,k]=np.where(bad[y],a[y,...,k],cv2.GaussianBlur(a[y,...,k]*w[y],(0,0),.6)/W)
a[...,3]=np.clip(a[...,3]/1.0,0,1)
a[bad,3]=np.where(a[bad,3]>0,a[bad,3],.5)
# bord de la zone : ciel dégagé, aucune lampe
for s in (np.s_[:,0],np.s_[:,-1],np.s_[:,:,0],np.s_[:,:,-1]): a[s][...,:3]=0; a[s][...,3]=1; a[s][...,7]=1
def atlas(ch):
    o=np.zeros((4*NZ,6*NX,3),np.uint8)
    for y in range(NY): o[y//6*NZ:(y//6+1)*NZ, y%6*NX:(y%6+1)*NX]=(np.clip(ch[y],0,1)*255+.5)
    return o
A=atlas(np.sqrt(np.clip(a[...,:3]/2.0,0,1))); B=atlas(np.sqrt(np.clip(a[...,4:7]/.6,0,1))); C=atlas(np.stack([a[...,3],a[...,7],a[...,7]],-1))
for n,I in (('lum_a',A),('lum_b',B),('lum_c',C)):
    p='../v3/src/cuit/'+n+'.jpg'; Image.fromarray(I).save(p,quality=88,subsampling=0); print(n,os.path.getsize(p)//1024,'ko')
def ap(y): return np.concatenate([np.concatenate([np.sqrt(np.clip(a[y,...,:3],0,1)),np.sqrt(np.clip(a[y,...,4:7]*2,0,1))],1),np.concatenate([np.repeat(a[y,...,3:4],3,-1),np.repeat(a[y,...,7:8],3,-1)],1)],0)
Image.fromarray((ap(5)*255).astype(np.uint8)).resize((1248,1024)).save('/tmp/l.jpg',quality=90)
