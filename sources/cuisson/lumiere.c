// Lumière cuite : pour chaque case d'air du niveau, ciel visible, rebond du soleil et éclairage de toutes les lampes (avec leurs ombres).
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <string.h>
#include <omp.h>
#define NX 312
#define NY 24
#define NZ 256
static const float OX=-160,OY=-4,OZ=-170,DY=.95f;
typedef struct{float v0[3],e1[3],e2[3],n[3],c[3];int f;}Tri;
typedef struct{float b0[3],b1[3];int l,n;}Node;
static Tri*T;static int nT;static Node*N;static int nN;static int*I;static float(*Ce)[3];
typedef struct{float p[3],c[3],r;int k;}Lamp;static Lamp L[2048];static int nL;
static void bounds(int a,int n,float*b0,float*b1){for(int k=0;k<3;k++){b0[k]=1e9;b1[k]=-1e9;}for(int i=a;i<a+n;i++){Tri*t=T+I[i];for(int k=0;k<3;k++){float x=t->v0[k],y=x+t->e1[k],z=x+t->e2[k];b0[k]=fminf(b0[k],fminf(x,fminf(y,z)));b1[k]=fmaxf(b1[k],fmaxf(x,fmaxf(y,z)));}}}
static void build(int id,int a,int n){Node*nd=N+id;bounds(a,n,nd->b0,nd->b1);nd->l=a;nd->n=n;if(n<=4)return;
 float c0[3]={1e9,1e9,1e9},c1[3]={-1e9,-1e9,-1e9};for(int i=a;i<a+n;i++)for(int k=0;k<3;k++){float c=Ce[I[i]][k];c0[k]=fminf(c0[k],c);c1[k]=fmaxf(c1[k],c);}
 float best=1e30;int bk=-1;float bs=0;
 for(int k=0;k<3;k++){if(c1[k]-c0[k]<1e-5)continue;enum{B=16};float lo[B][3],hi[B][3];int cn[B]={0};for(int b=0;b<B;b++)for(int q=0;q<3;q++){lo[b][q]=1e9;hi[b][q]=-1e9;}float s=B/(c1[k]-c0[k])*.9999f;
  for(int i=a;i<a+n;i++){Tri*t=T+I[i];int b=(Ce[I[i]][k]-c0[k])*s;cn[b]++;for(int q=0;q<3;q++){float x=t->v0[q],y=x+t->e1[q],z=x+t->e2[q];lo[b][q]=fminf(lo[b][q],fminf(x,fminf(y,z)));hi[b][q]=fmaxf(hi[b][q],fmaxf(x,fmaxf(y,z)));}}
  float ra[B];int rc[B];float l[3]={1e9,1e9,1e9},h[3]={-1e9,-1e9,-1e9};int c=0;for(int b=B-1;b>0;b--){for(int q=0;q<3;q++){l[q]=fminf(l[q],lo[b][q]);h[q]=fmaxf(h[q],hi[b][q]);}c+=cn[b];float x=h[0]-l[0],y=h[1]-l[1],z=h[2]-l[2];ra[b]=c?x*y+y*z+z*x:0;rc[b]=c;}
  for(int q=0;q<3;q++){l[q]=1e9;h[q]=-1e9;}c=0;for(int b=0;b<B-1;b++){for(int q=0;q<3;q++){l[q]=fminf(l[q],lo[b][q]);h[q]=fmaxf(h[q],hi[b][q]);}c+=cn[b];if(!c||!rc[b+1])continue;float x=h[0]-l[0],y=h[1]-l[1],z=h[2]-l[2];float cost=c*(x*y+y*z+z*x)+rc[b+1]*ra[b+1];if(cost<best){best=cost;bk=k;bs=c0[k]+(b+1)/s;}}}
 if(bk<0)return;int i=a,j=a+n-1;while(i<=j){if(Ce[I[i]][bk]<bs)i++;else{int t=I[i];I[i]=I[j];I[j]=t;j--;}}int m=i-a;if(m==0||m==n)return;
 int ch=nN;nN+=2;nd->l=ch;nd->n=0;build(ch,a,m);build(ch+1,a+m,n-m);}
static unsigned rs(unsigned*s){*s^=*s<<13;*s^=*s>>17;*s^=*s<<5;return *s;}
static inline float rf(unsigned*s){return (rs(s)>>8)/16777216.f;}
// any : ombre ; sinon triangle le plus proche
static int trace(const float*o,const float*d,float tm,int any,float*th,unsigned*s){float iv[3];for(int k=0;k<3;k++)iv[k]=1/(fabsf(d[k])<1e-9f?1e-9f:d[k]);int st[64],sp=0,hit=-1;st[sp++]=0;
 while(sp){Node*n=N+st[--sp];float a=0,b=tm;for(int k=0;k<3;k++){float x=(n->b0[k]-o[k])*iv[k],y=(n->b1[k]-o[k])*iv[k];if(x>y){float t=x;x=y;y=t;}if(x>a)a=x;if(y<b)b=y;}if(a>b)continue;
  if(n->n){for(int i=n->l;i<n->l+n->n;i++){Tri*t=T+I[i];float px=d[1]*t->e2[2]-d[2]*t->e2[1],py=d[2]*t->e2[0]-d[0]*t->e2[2],pz=d[0]*t->e2[1]-d[1]*t->e2[0];float de=t->e1[0]*px+t->e1[1]*py+t->e1[2]*pz;if(fabsf(de)<1e-10f)continue;float q=1/de;float sx=o[0]-t->v0[0],sy=o[1]-t->v0[1],sz=o[2]-t->v0[2];float u=(sx*px+sy*py+sz*pz)*q;if(u<0||u>1)continue;float qx=sy*t->e1[2]-sz*t->e1[1],qy=sz*t->e1[0]-sx*t->e1[2],qz=sx*t->e1[1]-sy*t->e1[0];float v=(d[0]*qx+d[1]*qy+d[2]*qz)*q;if(v<0||u+v>1)continue;float r=(t->e2[0]*qx+t->e2[1]*qy+t->e2[2]*qz)*q;if(r<1e-3f||r>=tm)continue;if((t->f&1)&&rf(s)<.55f)continue;if(any&&(t->f&2))continue;if(any)return 1;tm=r;hit=I[i];}}
  else{float ca=0,cb=0;Node*A=N+n->l,*B=A+1;for(int k=0;k<3;k++){ca+=(A->b0[k]+A->b1[k])*d[k];cb+=(B->b0[k]+B->b1[k])*d[k];}if(ca<cb){st[sp++]=n->l+1;st[sp++]=n->l;}else{st[sp++]=n->l;st[sp++]=n->l+1;}}}
 *th=tm;return any?0:hit;}
static void lampAt(const float*p,const float*nn,int jit,float*out,unsigned*s){for(int i=0;i<nL;i++){Lamp*l=L+i;float d[3];float q=0;for(int k=0;k<3;k++){d[k]=l->p[k]-p[k];q+=d[k]*d[k];}if(q>=l->r*l->r)continue;float D=sqrtf(q),a=1-D/l->r;a*=a;a*=1/(.35f+q*.05f)*.6f;if(a>1.4f)a=1.4f;float nd=1;if(nn){nd=(d[0]*nn[0]+d[1]*nn[1]+d[2]*nn[2])/D;if(nd<=0)continue;}
  int ok=0;for(int j=0;j<jit;j++){float o[3],e[3],t;o[0]=p[0]+(jit>1?(rf(s)-.5f)*.8f:0);o[1]=p[1]+(jit>1?(rf(s)-.5f)*.7f:0);o[2]=p[2]+(jit>1?(rf(s)-.5f)*.8f:0);float m=0;for(int k=0;k<3;k++){e[k]=l->p[k]-o[k];m+=e[k]*e[k];}m=sqrtf(m)+1e-5f;for(int k=0;k<3;k++)e[k]/=m;if(m<.45f||!trace(o,e,m-.42f,1,&t,s))ok++;}
  float w=a*nd*ok/jit;for(int k=0;k<3;k++)out[k]+=l->c[k]*w;}}
int main(int ac,char**av){int R=atoi(av[1]);FILE*f=fopen("scene.bin","rb");fseek(f,0,SEEK_END);nT=ftell(f)/52;rewind(f);float*b=malloc(nT*52);fread(b,52,nT,f);fclose(f);
 T=malloc(nT*sizeof(Tri));I=malloc(nT*4);Ce=malloc(nT*12);N=malloc((2*nT+2)*sizeof(Node));int m=0;
 for(int i=0;i<nT;i++){float*q=b+i*13;Tri*t=T+m;for(int k=0;k<3;k++){t->v0[k]=q[k];t->e1[k]=q[3+k]-q[k];t->e2[k]=q[6+k]-q[k];t->c[k]=fminf(q[9+k],.9f);Ce[m][k]=q[k]+(t->e1[k]+t->e2[k])/3;}float*a=t->e1,*c=t->e2;float n[3]={a[1]*c[2]-a[2]*c[1],a[2]*c[0]-a[0]*c[2],a[0]*c[1]-a[1]*c[0]};float l=sqrtf(n[0]*n[0]+n[1]*n[1]+n[2]*n[2]);if(l<1e-9f)continue;for(int k=0;k<3;k++)t->n[k]=n[k]/l;t->f=(int)q[12];I[m]=m;m++;}nT=m;nN=1;build(0,0,nT);fprintf(stderr,"%d triangles %d noeuds\n",nT,nN);
 f=fopen("lampes.txt","r");while(nL<2048&&fscanf(f,"%f %f %f %f %f %f %f %d",&L[nL].p[0],&L[nL].p[1],&L[nL].p[2],&L[nL].c[0],&L[nL].c[1],&L[nL].c[2],&L[nL].r,&L[nL].k)==8)nL++;fclose(f);
 float az=.38f,el=.52f,S[3]={sinf(az)*cosf(el),sinf(el),-cosf(az)*cosf(el)};
 float*O=calloc((size_t)NX*NY*NZ*9,4);int dn=0;
 #pragma omp parallel for collapse(2) schedule(dynamic,4)
 for(int y=0;y<NY;y++)for(int z=0;z<NZ;z++){for(int x=0;x<NX;x++){size_t id=((size_t)y*NZ+z)*NX+x;float*o=O+id*9;unsigned s=(unsigned)id*2654435761u+7;for(int k=0;k<5;k++)rs(&s);float p[3]={OX+x+.5f,OY+(y+.5f)*DY,OZ+z+.5f};
   int bf=0,up=0;float sky=0;for(int r=0;r<R;r++){float u=(r+rf(&s))/R*2-1,a=6.2831853f*fmodf(r*.61803399f+rf(&s)*.05f,1),q=sqrtf(1-u*u),d[3]={cosf(a)*q,u,sinf(a)*q},t;if(d[1]>0)up++;
     float oo[3]={p[0]+(rf(&s)-.5f)*.6f,p[1]+(rf(&s)-.5f)*.5f,p[2]+(rf(&s)-.5f)*.6f};
     int h=trace(oo,d,90,0,&t,&s);if(h<0){if(d[1]>0)sky+=.5f+d[1];continue;}Tri*T0=T+h;float nd=T0->n[0]*d[0]+T0->n[1]*d[1]+T0->n[2]*d[2];if(nd>0&&!(T0->f&1)){bf++;continue;}float sg=nd>0?-1:1;float n[3]={T0->n[0]*sg,T0->n[1]*sg,T0->n[2]*sg};
     float lum=(T0->c[0]+T0->c[1]+T0->c[2])/3;if(d[1]>0)sky+=(.5f+d[1])*.22f*lum;float hp[3];for(int k=0;k<3;k++)hp[k]=oo[k]+d[k]*t+n[k]*.01f;
     float nl=n[0]*S[0]+n[1]*S[1]+n[2]*S[2];if(nl>0&&!trace(hp,S,140,1,&t,&s))for(int k=0;k<3;k++)o[4+k]+=T0->c[k]*nl/R;
     if((r&3)==0){float lb[3]={0};lampAt(hp,n,1,lb,&s);for(int k=0;k<3;k++)o[k]+=lb[k]*T0->c[k]*4.f/R*1.1f;}}
   o[3]=up?sky/up:1;o[8]=(float)bf/R;if(o[8]<.3f){lampAt(p,0,10,o,&s);float t;int v=0;for(int j=0;j<12;j++){float q[3]={p[0]+rf(&s)-.5f,p[1]+(rf(&s)-.5f)*DY,p[2]+rf(&s)-.5f};if(!trace(q,S,140,1,&t,&s))v++;}o[7]=v/12.f;}
 }
 #pragma omp atomic
 dn++;if(dn%400==0)fprintf(stderr,"%d%%\n",dn*100/(NY*NZ));}
 // cases enfermées dans la matière : remplies par leurs voisines
 for(int it=0;it<4;it++){float*C=malloc((size_t)NX*NY*NZ*36);memcpy(C,O,(size_t)NX*NY*NZ*36);for(int y=0;y<NY;y++)for(int z=0;z<NZ;z++)for(int x=0;x<NX;x++){size_t id=((size_t)y*NZ+z)*NX+x;if(C[id*9+8]<.3f)continue;float a[8]={0};int n=0;for(int k=-1;k<2;k++)for(int j=-1;j<2;j++)for(int i=-1;i<2;i++){int X=x+i,Y=y+k,Z=z+j;if(X<0||Y<0||Z<0||X>=NX||Y>=NY||Z>=NZ)continue;float*q=C+(((size_t)Y*NZ+Z)*NX+X)*9;if(q[8]>=.3f)continue;for(int w=0;w<8;w++)a[w]+=q[w];n++;}if(n){for(int w=0;w<8;w++)O[id*9+w]=a[w]/n;O[id*9+8]=0;}}free(C);}
 f=fopen("/tmp/lum.raw","wb");fwrite(O,36,(size_t)NX*NY*NZ,f);fclose(f);return 0;}
