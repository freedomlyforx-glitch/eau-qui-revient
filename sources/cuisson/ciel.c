// Ciel cuit : nuages en volume, éclairage par diffusion multiple approchée, pour 3 positions d'astre (jour, crépuscule, lune).
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <string.h>
typedef struct {float x,y,z;} v3;
static inline float cl(float x,float a,float b){return x<a?a:x>b?b:x;}
static inline float ss(float a,float b,float x){float t=cl((x-a)/(b-a),0,1);return t*t*(3-2*t);}
static inline float lerpf(float a,float b,float t){return a+(b-a)*t;}
static unsigned h3(int x,int y,int z,int s){unsigned h=x*374761393u+y*668265263u+z*2147483647u+s*1274126177u;h=(h^(h>>13))*1274126177u;h^=h>>16;h*=2246822519u;return h^(h>>13);}
static float rf(unsigned h){return (h&0xffffff)/16777216.f;}
static int md(int a,int n){a%=n;return a<0?a+n:a;}
static float grad(unsigned h,float x,float y,float z){static const float G[12][3]={{1,1,0},{-1,1,0},{1,-1,0},{-1,-1,0},{1,0,1},{-1,0,1},{1,0,-1},{-1,0,-1},{0,1,1},{0,-1,1},{0,1,-1},{0,-1,-1}};const float*g=G[h%12];return g[0]*x+g[1]*y+g[2]*z;}
static float perlin(float x,float y,float z,int P,int s){int X=floorf(x),Y=floorf(y),Z=floorf(z);float fx=x-X,fy=y-Y,fz=z-Z;float u=fx*fx*fx*(fx*(fx*6-15)+10),v=fy*fy*fy*(fy*(fy*6-15)+10),w=fz*fz*fz*(fz*(fz*6-15)+10);
 float c[8];for(int i=0;i<8;i++){int a=i&1,b=i>>1&1,d=i>>2;c[i]=grad(h3(md(X+a,P),md(Y+b,P),md(Z+d,P),s),fx-a,fy-b,fz-d);}
 return lerpf(lerpf(lerpf(c[0],c[1],u),lerpf(c[2],c[3],u),v),lerpf(lerpf(c[4],c[5],u),lerpf(c[6],c[7],u),v),w);}
static float worley(float x,float y,float z,int P,int s){int X=floorf(x),Y=floorf(y),Z=floorf(z);float m=9;for(int k=-1;k<2;k++)for(int j=-1;j<2;j++)for(int i=-1;i<2;i++){unsigned h=h3(md(X+i,P),md(Y+j,P),md(Z+k,P),s);float dx=X+i+rf(h)-x,dy=Y+j+rf(h*7919u+13)-y,dz=Z+k+rf(h*104729u+71)-z;float d=dx*dx+dy*dy+dz*dz;if(d<m)m=d;}return 1-cl(sqrtf(m),0,1);}
#define N 128
static float *A,*D; // forme, détail
static float samp(const float*T,float x,float y,float z){x-=floorf(x);y-=floorf(y);z-=floorf(z);x*=N;y*=N;z*=N;int X=x,Y=y,Z=z;float u=x-X,v=y-Y,w=z-Z;X&=N-1;Y&=N-1;Z&=N-1;int X1=(X+1)&(N-1),Y1=(Y+1)&(N-1),Z1=(Z+1)&(N-1);
#define T_(a,b,c) T[((c)*N+(b))*N+(a)]
 return lerpf(lerpf(lerpf(T_(X,Y,Z),T_(X1,Y,Z),u),lerpf(T_(X,Y1,Z),T_(X1,Y1,Z),u),v),lerpf(lerpf(T_(X,Y,Z1),T_(X1,Y,Z1),u),lerpf(T_(X,Y1,Z1),T_(X1,Y1,Z1),u),v),w);}
static const float Y0=900,Y1=3900,RE=900000; // courbure exagérée : les nuages lointains descendent vers l'horizon
static float COV=0.5;
static inline float alt(v3 p){return p.y+(p.x*p.x+p.z*p.z)/(2*RE);}
static float dens(v3 p,int fine){
  float a=alt(p); if(a<Y0||a>Y1)return 0; float h=(a-Y0)/(Y1-Y0);
  // où il y a des nuages, et jusqu'où ils montent
  float c=perlin(p.x/5200+3.3f,p.z/5200+7.7f,.5f,64,11)*.62f+perlin(p.x/2100+1.3f,p.z/2100+2.7f,.5f,64,12)*.30f+.5f;
  float dist=sqrtf(p.x*p.x+p.z*p.z); float cov=COV+.10f*ss(7000,20000,dist)-.10f*ss(5000,0,dist);
  float az=atan2f(p.x,-p.z); cov-=.13f*expf(-(az-.38f)*(az-.38f)*7)*ss(26000,6000,dist); // une trouée devant l'astre
  float m=cl((c-(1-cov))/.38f,0,1); if(m<=0)return 0;
  float top=.16f+.84f*powf(m,.75f); if(h>top)return 0;
  float prof=ss(0,.055f,h)*(1-ss(top*.55f,top,h)); 
  float n=samp(A,p.x/3300,a/3300,p.z/3300);
  float b=prof*powf(m,.35f)*1.0f; float d=n-(1-b*.92f); if(d<=0)return 0; d/=b*.92f+.02f;
  if(fine){float e=samp(D,p.x/820+n*.2f,a/820,p.z/820);float e2=samp(D,p.x/231,a/231+.3f,p.z/231);float e3=samp(D,p.x/83,a/83,p.z/83+.6f);e=e*.5f+e2*.32f+e3*.18f;float er=lerpf(1-e,e*.8f+.1f,ss(.02f,.2f,h)*.35f);d-=er*.62f*(1-cl(d*.95f,0,1)); if(d<=0)return 0;}
  return cl(d*2.6f,0,1)*(.55f+.75f*h);
}
static const float SIG=.020f;
static float hg(float c,float g){return (1-g*g)/powf(1+g*g-2*g*c,1.5f)/(4*3.14159265f);}
static float phase(float c,float k){return lerpf(hg(c,.78f*k),hg(c,-.22f*k),.38f)+ (k>.9f?0.05f*hg(c,.96f):0);}
static v3 L[3];
static float tauTo(v3 p,v3 l,float far){float t=0,s=far/40,tau=0;for(int i=0;i<9;i++){float m=t+s*.5f;v3 q={p.x+l.x*m,p.y+l.y*m,p.z+l.z*m};tau+=dens(q,i<4)*s;t+=s;s*=1.55f;}return tau*SIG;}
static unsigned rs(unsigned*s){*s^=*s<<13;*s^=*s>>17;*s^=*s<<5;return *s;}
int main(int c,char**v){
  int W=atoi(v[1]),H=atoi(v[2]);COV=atof(v[3]);
  A=malloc(4*N*N*N);D=malloc(4*N*N*N);
  #pragma omp parallel for schedule(dynamic)
  for(int z=0;z<N;z++)for(int y=0;y<N;y++)for(int x=0;x<N;x++){float X=(float)x/N,Y=(float)y/N,Z=(float)z/N;
    float p=0,a=.5f;int f=4;for(int o=0;o<4;o++){p+=a*perlin(X*f,Y*f,Z*f,f,o+1);a*=.5f;f*=2;} p=cl(p*.9f+.5f,0,1);
    float w=worley(X*5,Y*5,Z*5,5,21)*.6f+worley(X*10,Y*10,Z*10,10,22)*.27f+worley(X*20,Y*20,Z*20,20,23)*.13f;
    A[(z*N+y)*N+x]=cl(w*1.05f+(p-.5f)*.55f+.06f,0,1);
    D[(z*N+y)*N+x]=cl((worley(X*6,Y*6,Z*6,6,31)*.55f+worley(X*12,Y*12,Z*12,12,32)*.3f+worley(X*24,Y*24,Z*24,24,33)*.15f)*1.15f,0,1);}
  float az=.38f,els[3]={.16f,.015f,.52f};for(int i=0;i<3;i++){L[i]=(v3){sinf(az)*cosf(els[i]),sinf(els[i]),-cosf(az)*cosf(els[i])};}
  float*O=calloc(W*H*6,4);
  #pragma omp parallel for schedule(dynamic,2)
  for(int j=0;j<H;j++)for(int i=0;i<W;i++){unsigned sd=(j*W+i)*2654435761u+1;for(int k=0;k<4;k++)rs(&sd);
    float u=(i+.5f)/W,vv=(j+.5f)/H,hh=vv*vv,az2=(u-.5f)*6.2831853f,r=sqrtf(1-hh*hh);v3 d={sinf(az2)*r,hh,-cosf(az2)*r};
    // entrée / sortie de la couche (avec courbure)
    float k2=(d.x*d.x+d.z*d.z)/(2*RE);float t0=(-d.y+sqrtf(d.y*d.y+4*k2*Y0))/(2*k2+1e-12f),t1=(-d.y+sqrtf(d.y*d.y+4*k2*Y1))/(2*k2+1e-12f);if(t1>60000)t1=60000;
    float ph[3][3];for(int l=0;l<3;l++){float co=d.x*L[l].x+d.y*L[l].y+d.z*L[l].z,g=1;for(int o=0;o<3;o++){ph[l][o]=phase(co,g);g*=.55f;}}
    float T=1,S[3]={0,0,0},am=0,tw=0,ws=0;float t=t0,base=cl((t1-t0)/110,38,230);t+=base*rf(rs(&sd));int inside=0;
    while(t<t1&&T>.004f){v3 p={d.x*t,d.y*t,d.z*t};float st=base*(1+t/26000);float de=dens(p,1);
      if(de<=0){t+=inside>0?st*.5f:st;inside--;continue;}
      if(inside<=0){t-=st*.6f;inside=6;st*=.4f;p=(v3){d.x*t,d.y*t,d.z*t};de=dens(p,1);} else {inside=6;st*=.4f;}
      if(de>0){float ex=de*SIG*st,a=1-expf(-ex);float hN=(alt(p)-Y0)/(Y1-Y0);
        for(int l=0;l<3;l++){float tau=tauTo(p,L[l],l==2?1500:2600);float s=0,A1=1,B1=1;for(int o=0;o<3;o++){s+=A1*ph[l][o]*expf(-tau*B1);A1*=.62f;B1*=.32f;}S[l]+=T*a*s*(1-expf(-de*9-.35f));}
        v3 up={0,1,0};float tu=tauTo(p,up,1100);am+=T*a*(.35f+.65f*expf(-tu*.35f))*(.55f+.45f*ss(0,.5f,hN));tw+=T*a*t;ws+=T*a;T*=1-a;}
      t+=st;}
    float al=1-T;float*o=O+(j*W+i)*6;// voiles d'altitude, étirés par le vent, derrière les cumulus
    {float tc=(-d.y+sqrtf(d.y*d.y+4*k2*9000))/(2*k2+1e-12f);float x=d.x*tc,z=d.z*tc;float wx=x*.8f+z*.6f,wz=-x*.6f+z*.8f;float w=perlin(x/9000,z/9000,3.1f,64,41),w2=perlin(x/4000,z/4000,9.1f,64,42);wx+=w*2200;wz+=w2*700;
      float f=0,a=.5f,fx=wx/16000,fz=wz/3400;for(int o2=0;o2<6;o2++){f+=a*perlin(fx,fz,o2*3.7f+.5f,4096,43+o2);a*=.56f;fx*=1.9f;fz*=2.15f;}
      float ci=ss(.02f,.5f,f+.55f*perlin(x/14000,z/14000,1.5f,64,55))*.46f*ss(.03f,.22f,hh);
      if(ci>.003f){float b=T*ci;for(int l=0;l<3;l++)S[l]+=b*(.045f+.5f*ph[l][1]);am+=b*.9f;tw+=b*fminf(tc,30000);ws+=b;al+=b;}}
    if(al>.004f){for(int l=0;l<3;l++)o[l]=S[l]/al;o[3]=al;o[4]=am/al;o[5]=tw/ws;}
  }
  fwrite(O,4,W*H*6,stdout);return 0;}
