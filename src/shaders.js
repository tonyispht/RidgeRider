/* Highline — all GLSL. Materials output linear HDR light; air, water and lens happen afterwards. */
const SH = {};
SH.fsq = `out vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;
SH.noise = `
uniform sampler2D uNoise;
float n3(vec3 x){ vec3 p=floor(x), f=fract(x); f=f*f*(3.-2.*f); vec2 uv=p.xy+vec2(37.,239.)*mod(p.z,256.)+f.xy; vec2 rg=textureLod(uNoise,(uv+.5)/256.,0.).xy; return mix(rg.x,rg.y,f.z); }
float n2s(vec2 x){ vec2 p=floor(x), f=fract(x); f=f*f*(3.-2.*f); return textureLod(uNoise,(p+f+.5)/256.,0.).x; }
float fb(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*n2s(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }`;

/* ---- sky ---- */
SH.sky = `
uniform vec3 uSunDir,uSunCol,uZen,uHor,uGlow,uMoonDir; uniform float uCover,uOver,uNight,uTime,uSea,uFar; 
vec3 skyBase(vec3 d){
  float h=max(d.y,0.), mu=max(dot(d,uSunDir),0.), g=exp(-h*3.6);
  vec3 c=mix(uHor,uZen,1.-exp(-h*3.4));
  vec2 a=normalize(d.xz+1e-5), b=normalize(uSunDir.xz+1e-5); float az=.5+.5*dot(a,b);
  c=mix(c*vec3(.82,.86,1.02),c,az);
  c+=uGlow*(pow(mu,5.)*.32*g+pow(mu,38.)*.55+pow(az,7.)*.24*exp(-h*7.5));
  float l=dot(c,vec3(.3,.5,.2)); 
  return mix(c, mix(vec3(l),c,.45)*.72, uOver);
}
vec3 clouds(vec3 d, vec3 c){
  if(d.y<.012) return c;
  float mu=max(dot(d,uSunDir),0.);
  vec2 p=d.xz/(d.y+.09); vec2 w=vec2(uTime*.006,uTime*.0025), sd=normalize(uSunDir.xz+1e-4);
  float hz=smoothstep(.012,.13,d.y);
  float hi=fb(p*vec2(1.5,.7)*.9+w*1.7+20.); hi=smoothstep(.5,.82,hi+.12*fb(p*4.+w)); 
  vec3 lit=uSunCol*(.075+.22*pow(mu,6.))+uGlow*.2+uHor*.35;
  c=mix(c,lit+c*.35,hi*.55*hz*(1.-uNight*.8));
  float q=fb(p*1.15+w), e=uCover+uOver*.22, a=smoothstep(.72-e*.55,.98-e*.45,q);
  if(a>.003){
    float t=fb(p*1.15+w+sd*.16), rim=clamp((q-t)*3.2+.45,0.,1.4);
    vec3 dk=mix(uZen*.55+uHor*.32, vec3(dot(uHor,vec3(.33)))*.62, uOver);
    vec3 cl=mix(dk*.8,uSunCol*(.13+.42*pow(mu,5.))+uGlow*.40+uHor*.26,rim*(1.-uOver*.45));
    c=mix(c,cl,a*hz*.93);
  }
  return c;
}
float ridgeH(float a,float f,float o){ float s=0.,A=.5; for(int i=0;i<5;i++){ float n=abs(n2s(vec2(a*f+o,o*3.7))*2.-1.); s+=A*(1.-n); f*=2.1; A*=.48; } return s; }
vec3 farRidges(vec3 d, vec3 c){                    // the last ranges, beyond the real terrain
  if(d.y>.2||uFar<.02) return c; float a=atan(d.x,-d.z), sea=uSea*smoothstep(.12,-.25,a)*smoothstep(-3.14,-2.6,a);
  vec3 hz=skyBase(normalize(vec3(d.x,.015,d.z)));
  for(int i=0;i<3;i++){ float k=float(i), H=(ridgeH(a,5.+k*2.5,3.+k*9.)-.52)*(.20-.045*k)+.052-.017*k; H=H*(1.-sea)*uFar-.02*(1.-uFar)-.03*sea;
    float m=smoothstep(-.0012,.0012,H-d.y); vec3 rc=mix(uZen*.42+uHor*.10,hz,.80-.14*k); 
    float sn=smoothstep(.055,.1,H)*smoothstep(H-.045,H,d.y)*smoothstep(.2,.5,n2s(vec2(a*70.,d.y*170.))); rc+=sn*(uSunCol*.028+uHor*.12); c=mix(c,rc,m); }
  return c;
}
vec3 skyFull(vec3 d){
  vec3 c=skyBase(d);
  if(uNight>.01&&d.y>0.){ vec3 q=d*210.; vec3 ip=floor(q); float r=fract(sin(dot(ip,vec3(12.98,78.23,37.72)))*43758.5); vec3 f=fract(q)-.5; float tw=.7+.3*sin(uTime*3.+r*90.);
    c+=uNight*step(.988,r)*smoothstep(.32,0.,length(f))*tw*vec3(.8,.9,1.2)*(.5+4.*fract(r*991.)); 
    float mw=exp(-pow(dot(d,normalize(vec3(.6,.35,.72)))*3.4,2.)); c+=uNight*mw*vec3(.018,.02,.035)*(.4+1.4*fb(d.xz*5.+d.y*3.)); 
    float m=dot(d,uMoonDir); c+=uNight*(smoothstep(.99965,.9998,m)*vec3(4.,4.2,4.6)+pow(max(m,0.),300.)*vec3(.10,.13,.2)); }
  float mu=dot(d,uSunDir); c+=uSunCol*(smoothstep(.99985,.99997,mu)*22.+pow(max(mu,0.),1400.)*2.2)*(1.-uOver*.55)*smoothstep(-.03,.0,d.y);
  c=clouds(d,c); return farRidges(d,c);
}`;

/* ---- shared surface lighting ---- */
SH.light = () => SH.headG + `
uniform vec3 uSunDir,uLight,uLightDir,uAmbS,uAmbG; uniform mat4 uShM0,uShM1; uniform highp sampler2DShadow uSh0,uSh1; uniform vec3 uCam; uniform float uShOn;
float sh1(highp sampler2DShadow t,vec4 q,float px){ vec3 p=q.xyz*.5+.5; if(any(lessThan(p,vec3(0.)))||any(greaterThan(p,vec3(1.)))) return -1.;
  float s=0.; s+=texture(t,p+vec3(-.7,-.3,0.)*vec3(px,px,1.)); s+=texture(t,p+vec3(.7,.3,0.)*vec3(px,px,1.)); s+=texture(t,p+vec3(.3,-.7,0.)*vec3(px,px,1.)); s+=texture(t,p+vec3(-.3,.7,0.)*vec3(px,px,1.)); return s*.25; }
float shadow(vec3 w,vec3 n){ if(uShOn<.5) return 1.;
  float a=sh1(uSh0,uShM0*vec4(w+n*.035,1.),1./2048.); float fd=smoothstep(150.,235.,distance(w,uCam)); if(fd>=1.) return 1.; if(a>=0.) { vec3 p=(uShM0*vec4(w,1.)).xyz; float e=max(abs(p.x),abs(p.y)); if(e<.88) return a; float b=sh1(uSh1,uShM1*vec4(w+n*.3,1.),1./2048.); return b<0.?a:mix(a,b,smoothstep(.88,1.,e)); }
  float b=sh1(uSh1,uShM1*vec4(w+n*.3,1.),1./2048.); return b<0.?1.:mix(b,1.,fd); }
vec3 shade(vec3 alb,vec3 n,vec3 w,float ao,float sh,float gloss){
  float nl=max(dot(n,uLightDir),0.); vec3 v=normalize(uCam-w), h=normalize(v+uLightDir);
  vec3 amb=mix(uAmbG,uAmbS,.5+.5*n.y)*ao; vec3 bounce=uLight*.045*max(0.,dot(n,normalize(vec3(-uLightDir.x,.25,-uLightDir.z))))*ao;
  float sp=pow(max(dot(n,h),0.),mix(10.,90.,gloss))*gloss*1.4, fr=pow(1.-max(dot(n,v),0.),5.);
  return alb*(uLight*nl*sh*mix(1.,ao,.35)+amb+bounce+headL(w,n,0.)*ao)+uLight*sp*sh*.25*nl+uAmbS*fr*gloss*.35*ao; }`;

SH.terrainV = `
in vec4 aC0,aC1,aC2; in vec2 aM; out vec3 vW,vN; out vec4 v0,v1,v2; out vec2 vM; out float vD;
void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vN=normal; v0=vec4(aC0.rgb*aC0.rgb,aC0.a); v1=vec4(aC1.rgb*aC1.rgb,aC1.a); v2=vec4(aC2.rgb*aC2.rgb,aC2.a); vM=aM; vec4 m=modelViewMatrix*vec4(position,1.); vD=-m.z; gl_Position=projectionMatrix*m; }`;
SH.terrainF = `
in vec3 vW,vN; in vec4 v0,v1,v2; in vec2 vM; in float vD; out vec4 o; uniform sampler2D uRock,uGrav,uSoil; uniform float uWet;
vec4 tri(sampler2D t,vec3 p,vec3 w){ return texture(t,p.zy)*w.x+texture(t,p.xz)*w.y+texture(t,p.xy)*w.z; }
vec3 triN(vec4 s,vec3 w){ vec2 n=(s.xy*2.-1.); return vec3(n.y*w.y*0.+n.x*(w.y+w.z), n.y*(w.x+w.z), n.x*w.x+n.y*w.y); }
void main(){
  vec3 N=normalize(vN), w=pow(abs(N),vec3(5.)); w/=w.x+w.y+w.z; float a=abs(vM.x), ao=vM.y;
  float px=length(fwidth(vW)), fa=1.-smoothstep(.5,1.5,px), fb1=1.-smoothstep(1.2,3.5,px); float big=n2s(vW.xz*.11)*.6+mix(.5,n2s(vW.xz*.43+vW.y*.2),fa)*.4;
  /* rock: two scales of fractured stone plus strata */
  vec4 r1=tri(uRock,vW*.29,w), r2=tri(uRock,vW*.061+.37,w); vec3 rn;
  float st=mix(n2s(vec2(vW.y*.75+big*2.2,vW.x*.03)),n2s(vec2(vW.y*.055+big*1.6,vW.x*.006+vW.z*.006)),smoothstep(40.,190.,vD)), det=smoothstep(230.,25.,vD), fr=smoothstep(60.,420.,vD); vec4 r3=tri(uRock,vW*.017+.13,w); r1=mix(vec4(.5,.5,.42,.55),r1,det); float sw=smoothstep(.38,.62,n2s(vW.xz*.045+vW.y*.05))*smoothstep(30.,130.,vD); r2=mix(r2,r3,sw); rn=triN(r1,w)*.95+triN(r2,w)*mix(1.15,.55,fr); r2.a=mix(r2.a,.5+(n2s(vW.xz*.021+vW.y*.013)-.5)*.5,fr*.75); r2.b=mix(r2.b,.5,fr*.6);
  vec3 rock=v0.rgb*mix(1.,(.5+.85*r1.a),.4+.6*det)*(.52+.85*r2.a)*mix(.72,1.18,st); rock=mix(rock,rock*vec3(1.15,.93,.72),smoothstep(.55,.8,n2s(vW.xz*.07+vW.y*.09))*.7);
  float cav=r1.b*.55+r2.b*.45; rock*=mix(.42,1.12,smoothstep(.12,.55,cav));
  float lich=smoothstep(.62,.8,n2s(vW.xz*1.7+vW.y*1.3)*.6+r1.b*.4)*v0.a*.5*(1.-smoothstep(.12,.4,px)); rock=mix(rock,vec3(.30,.31,.24),lich*det);
  /* trail dirt and gravel */
  vec4 g1=texture(uGrav,vW.xz*.62), g2=texture(uGrav,vW.xz*.17+.21); vec2 gn=(g1.xy*2.-1.)+(g2.xy*2.-1.)*.7;
  float peb=smoothstep(.35,.6,g1.b); vec3 dirt=v1.rgb*(.62+.55*g1.a)*(.72+.5*g2.a); dirt=mix(dirt*vec3(.86,.80,.74),mix(dirt,v0.rgb*(.5+g1.a),.55),peb*.8); dirt*=mix(.55,1.08,smoothstep(.1,.5,g1.b+.25*g2.b));
  /* turf */
  vec4 s1=texture(uSoil,vW.xz*.5), s2=texture(uSoil,vW.xz*.083+.4); vec3 turf=v2.rgb*(.42+.75*s1.a)*(.6+.75*s2.a); turf=mix(turf,turf*vec3(1.5,1.12,.62),smoothstep(.45,.75,big)*.6);
  float edge=a+(big-.5)*.7+(g2.b-.4)*.35, path=1.-smoothstep(.82,1.3,edge); 
  float scree=(1.-smoothstep(1.6,3.4,edge))*.55;
  float flat_=smoothstep(.52,.8,N.y+(r2.b-.4)*.35+(big-.5)*.25);
  float gm=flat_*smoothstep(.52,.36,abs(v0.a*.55-.0)*0.+1.-(v0.a*.75+big*.42)); 
  float fo=v2.a*smoothstep(130.,480.,vD)*smoothstep(.42,.7,N.y)*smoothstep(130.,60.,vW.y);
  vec3 alb=rock, n=N+rn*mix(.35,1.,det);
  float dm=clamp(max(path,scree*flat_*(1.-gm))+(1.-gm)*flat_*.45,0.,1.); dm=clamp(dm+(g1.b-.5)*.5*dm*(1.-dm)*4.,0.,1.);
  alb=mix(alb,dirt,dm); vec3 nd=N+vec3(gn.x,0.,gn.y)*1.05; n=mix(n,nd,dm);
  gm*=1.-path; alb=mix(alb,turf,gm); vec3 ns=N+vec3(s1.x*2.-1.,0.,s1.y*2.-1.)*.9; n=mix(n,ns,gm);
  float tr=mix(.5,n2s(vW.xz*.16),fb1)*.55+mix(.5,n2s(vW.xz*.41),fa)*.45; vec3 fcol=v2.rgb*vec3(.30,.44,.30)*(.35+1.1*tr); alb=mix(alb,fcol,fo*smoothstep(.26,.44,tr+.12)); n=mix(n,N+vec3(n2s(vW.xz*.4+9.)-.5,0.,n2s(vW.xz*.4+77.)-.5)*1.4*fa,fo*.6);
  float sl=smoothstep(.5,.78,N.y+(r2.b-.4)*.6+(r1.b-.4)*.25), hi=max(smoothstep(.75,1.,v1.a),smoothstep(35.,120.,vW.y+big*40.)); float snow=v1.a*0.+sl*hi*smoothstep(.05,.3,v1.a)*(1.-path*.55*step(vD,200.));
  alb=mix(alb,vec3(.80,.84,.90),snow); n=mix(n,N+rn*.18+vec3(s2.x-.5,0.,s2.y-.5)*.5,snow*.85);
  float wet=uWet*(1.-snow); alb*=1.-.33*wet*(1.-gm);
  float da=mix(ao,1.,smoothstep(200.,900.,vD)*.3); n=normalize(n);
  o=vec4(shade(alb,n,vW,da,mix(shadow(vW,N),1.,smoothstep(5.,6.3,a)),wet*.35*(1.-gm)+snow*.25),1.);
}`;

/* ---- instanced plants and stones ---- */
SH.instV = `
in vec4 iP,iQ; in vec3 iC; uniform float uTime,uWind,uFade; uniform vec3 uCam;
out vec3 vW,vN,vC; out vec3 vL; out float vH;
#ifdef CARD
in vec2 aUv; out vec2 vU;
#endif
void main(){ float c=cos(iQ.x),s=sin(iQ.x); mat2 R=mat2(c,-s,s,c); vec3 p=position,n=normal; vL=p; vH=p.y;
#ifdef CARD
  vU=aUv;
#endif
  p.xz=R*p.xz; n.xz=R*n.xz; float sc=iP.w; vec3 base=(modelMatrix*vec4(iP.xyz,1.)).xyz;
#ifdef FADE
  sc*=1.-smoothstep(uFade*.6,uFade,distance(base.xz,uCam.xz)+iQ.y*4.);
#endif
  p*=sc; float ny=sqrt(max(.2,1.-dot(iQ.zw,iQ.zw))); p.y-=dot(p.xz,iQ.zw)/ny; 
#ifdef GRASS
  p.xz+=iQ.zw*p.y*.5; n=normalize(n+vec3(iQ.z,1.2,iQ.w));
#endif
#ifdef WIND
  float w=sin(uTime*1.7+base.x*.35+base.z*.27)+.6*sin(uTime*3.3+base.x*.9-base.z*.7)+.35*sin(uTime*7.1+iQ.x*9.); float b=p.y; 
  #ifdef TREE
  p.x+=w*.0045*uWind*b*vL.y; p.z+=w*.002*uWind*b;
  #else
  p.x+=(w+.8)*.11*uWind*b*vL.y; p.z+=w*.05*uWind*b*vL.y;
  #endif
#endif
  vec4 q=vec4(iP.xyz+p,1.); vW=(modelMatrix*q).xyz; vN=n; vC=iC*iQ.y; gl_Position=projectionMatrix*modelViewMatrix*q; }`;
SH.rockF = `
in vec3 vW,vN,vC,vL; in float vH; out vec4 o; uniform sampler2D uRock; uniform float uWet;
void main(){ vec3 f=normalize(cross(dFdx(vW),dFdy(vW))), N=normalize(mix(f,normalize(vN),.25)); if(dot(N,vN)<0.)N=-N; vec3 w=pow(abs(N),vec3(4.)); w/=w.x+w.y+w.z;
  vec4 t=texture(uRock,vW.zy*.8)*w.x+texture(uRock,vW.xz*.8)*w.y+texture(uRock,vW.xy*.8)*w.z; vec2 b=t.xy*2.-1.; vec3 n=normalize(N+vec3(b.x*(1.-w.x),b.y*(1.-w.y),b.y*w.y+b.x*w.x)*.7);
  vec3 a=vC*(.5+.85*t.a)*mix(.5,1.1,smoothstep(.1,.5,t.b)); float ao=smoothstep(-.9,.35,vL.y)*.6+.4; a*=1.-.3*uWet;
  o=vec4(shade(a,n,vW,ao,shadow(vW,N),uWet*.35),1.); }`;
SH.leafF = `
in vec3 vW,vN,vC,vL; in float vH; out vec4 o;
#ifdef CARD
in vec2 vU; uniform sampler2D uCard;
#endif
void main(){ float al=1.,v=1.;
#ifdef CARD
  vec4 t=texture(uCard,vU); al=t.r; float fw=max(fwidth(al),.02); al=clamp((al-.42)/fw+.5,0.,1.); bool bark=vU.x<-.5; if(bark) al=1.; if(al<.35) discard; v=.35+t.g*.95;
#endif
#ifdef DEPTH
  o=vec4(1.); 
#else
  vec3 n=normalize(vN), V=normalize(uCam-vW); 
  float ao=
#ifdef GRASS
  .28+.72*smoothstep(0.,.75,vH);
#elif defined(IMP)
  .45+.55*vH;
#elif defined(TREE)
  mix(.38,1.,smoothstep(.02,.2,length(vL.xz)/(1.05-vL.y)))*(.55+.45*vL.y)+(vU.x<-.5?.25:0.);
#else
  .35+.65*smoothstep(.3,1.,length(vL));
#endif
  float sh=shadow(vW,vec3(0.,1.,0.)*.5), nl=max(0.,dot(n,uLightDir)*.6+.4)*.85, back=pow(max(dot(-V,uLightDir),0.),3.);
  vec3 a=vC*v;
#ifdef CARD
  if(bark){ float q=atan(vL.x,vL.z)*2.6; a=vec3(.155,.115,.085)*(.35+.9*n2s(vec2(q*3.,vL.y*70.))*n2s(vec2(q*7.+3.,vL.y*22.))*1.7); a=mix(a,vec3(.06,.10,.03),smoothstep(.55,.95,n2s(vec2(q,vL.y*16.)))*.8*smoothstep(.25,.0,vL.y)); }
#endif
  a=mix(vec3(dot(a,vec3(.3,.55,.15))),a,.80); vec3 c=a*(uLight*nl*sh*mix(.6,1.,ao)+mix(uAmbG,uAmbS,.72)*ao);
  c+=a*headL(vW,n,.55)*ao; c+=a*vec3(1.15,1.05,.7)*uLight*back*sh*ao*
#if defined(TREE)||defined(IMP)
  .5;
#else
  .55;
#endif
  o=vec4(c,al);
#endif
}`;
SH.depthF = `out vec4 o; void main(){ o=vec4(1.); }`;
SH.woodV = `in vec4 aT; out vec3 vW,vN; out vec4 vT; void main(){ vW=(modelMatrix*vec4(position,1.)).xyz; vN=normal; vT=aT; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
SH.woodF = `
in vec3 vW,vN; in vec4 vT; out vec4 o; uniform float uWet;
void main(){ vec2 g=vT.xy; float s=vT.w*91.; float wv=n2s(vec2(g.x*1.3+s,g.y*7.))*1.6, kn=n2s(vec2(g.x*2.2+s*3.,g.y*5.+s)), rg=n2s(vec2(g.x*1.1+s,g.y*62.+wv*5.+kn*3.)), fi=n2s(vec2(g.x*5.,g.y*230.+wv*8.)), cr=smoothstep(.80,.9,n2s(vec2(g.x*.7+s*2.,g.y*38.+wv*3.)));
  float knot=smoothstep(.86,.93,kn); vec3 a=mix(vec3(.21,.165,.115),vec3(.44,.375,.285),rg*.65+fi*.4); a=mix(a,vec3(dot(a,vec3(.33)))*1.05,.35); a*=.78+vT.w*.42; a=mix(a,vec3(.07,.05,.035),cr*.8+knot*.65);
  float e=smoothstep(0.,.035,vT.z); a*=.55+.45*e; vec3 n=normalize(vN+vec3(0.,0.,(rg-.5)*.35)+vec3((fi-.5)*.2,0.,0.)); a*=1.-.35*uWet;
  o=vec4(shade(a,n,vW,.55+.45*step(.1,vN.y),shadow(vW,vN),.12+uWet*.5),1.); }`;
SH.fallV = `in vec3 aF; out vec3 vW; out vec3 vF; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vF=aF; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
SH.fallF = `in vec3 vW,vF; out vec4 o; uniform float uTime;
void main(){ float x=vF.x,y=vF.y; x=.5+(x-.5)*(1.+.9*n2s(vec2(vF.z*5.,y*.035))+.5*n2s(vec2(vF.z*3.+x*4.,y*.12-uTime*.5))); float a=n2s(vec2(x*9.+vF.z*7.,y*.09-uTime*1.3))*.6+n2s(vec2(x*23.+vF.z,y*.22-uTime*2.4))*.4, e=smoothstep(0.,.3,x)*smoothstep(1.,.7,x); float al=smoothstep(.18,.6,a*.75+e*.55-.18)*e*1.4; if(al<.40+.25*n2s(vec2(x*31.,y*.4-uTime*3.))) discard;
  o=vec4((uLight*.16+uAmbS*1.25)*(.18+1.05*a),1.); }`;
SH.birdV = `in vec4 iB; uniform float uTime; void main(){ float f=sin(uTime*(5.+iB.w)+iB.w*9.)*.5*smoothstep(-.3,.6,sin(uTime*.35+iB.w*4.)); vec3 p=position; p.y+=abs(p.x)*f; vec3 w=p*.55; gl_Position=projectionMatrix*modelViewMatrix*vec4(iB.xyz+w,1.); }`;
SH.birdF = `out vec4 o; uniform vec3 uAmbS; void main(){ o=vec4(uAmbS*.06,1.); }`;

/* ---- baked textures: xy = slope, z = height, w = tone ---- */
SH.gen1 = `in vec2 vUv; out vec4 o; uniform int uK;
vec4 h4(vec2 p,float P){ p=mod(p,P); vec4 q=fract(vec4(p.xyxy)*vec4(.1031,.1030,.0973,.1099)); q+=dot(q,q.wzxy+33.33); return fract((q.xxyz+q.yzzw)*q.zywx); }
float vn(vec2 x,float P){ vec2 i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(mix(h4(i,P).x,h4(i+vec2(1,0),P).x,f.x),mix(h4(i+vec2(0,1),P).x,h4(i+1.,P).x,f.x),f.y); }
float fbm(vec2 u,float P){ float s=0.,a=.5; for(int i=0;i<6;i++){ s+=a*vn(u*P,P); P*=2.; a*=.52; } return s; }
void vor(vec2 x,float P,out vec4 id,out vec2 v,out float e){ vec2 i=floor(x),f=fract(x); float d=9.,d2=9.; for(int a=-1;a<2;a++)for(int b=-1;b<2;b++){ vec2 g=vec2(a,b); vec4 r=h4(i+g,P); vec2 q=g+.1+.8*r.xy-f; float l=dot(q,q); if(l<d){ d2=d; d=l; id=r; v=q; } else if(l<d2) d2=l; } e=sqrt(d2)-sqrt(d); }
void main(){ vec2 u=vUv; float h=0.,t=.5; vec4 id; vec2 v; float e;
 if(uK==0){ vec2 w=u+.035*vec2(fbm(u,4.),fbm(u+.31,4.))+.012*vec2(fbm(u,16.),fbm(u+.6,16.)); float a=.46,P=4.; t=0.; vec2 st=vec2(1.);
   for(int i=0;i<4;i++){ vor(w*P,P,id,v,e); vec2 dir=vec2(cos(id.z*6.28),sin(id.z*6.28)); h+=a*(id.w*.75+dot(v,dir)*.75-.35*(1.-smoothstep(0.,.10,e))); t+=a*id.x; P=floor(P*2.25); a*=.5; }
   h=h*.72+.34*fbm(u,8.); h+=.05*fbm(u,64.); t=t*.55+.5*fbm(u+.2,10.); h=h*.95+.08; }
 else if(uK==1){ h=.12+.22*fbm(u,12.)+.10*fbm(u,90.); t=.35+.5*fbm(u,9.); float P=9.; for(int i=0;i<4;i++){ vor(u*P+.25*vec2(vn(u*P*3.,P*3.),vn(u*P*3.+7.,P*3.)),P,id,v,e); float r=.16+.26*id.z, pr=step(.35-.06*float(i),id.w), d=1.-length(v)/r, m=smoothstep(0.,.28,d)*pr; float dome=.36+.62*sqrt(max(0.,min(1.,d*1.6)))*(.95/(1.+float(i)*.55)); if(m>0.&&dome*m>h){ h=mix(h,dome,m); t=mix(t,.18+.85*id.x,m); } P=floor(P*1.95); } }
 else { h=.55*fbm(u,14.)+.45*fbm(u,70.); float b=0.; for(int i=0;i<3;i++){ float P=26.+float(i)*17.; vor(vec2(u.x*P,u.y*P)+.6*vn(u*8.,8.),P,id,v,e); vec2 d=vec2(cos(id.z*6.28),sin(id.z*6.28)); float l=1.-smoothstep(.03,.12,abs(dot(v,vec2(-d.y,d.x))))-smoothstep(.25,.5,abs(dot(v,d))); b=max(b,l*(.5+.5*id.w)); } h=h*.7+.4*max(b,0.); t=.5*h+.6*fbm(u,20.); }
 o=vec4(h,t,0.,1.); }`;
SH.gen2 = `in vec2 vUv; out vec4 o; uniform sampler2D uT; uniform float uA; void main(){ float p=1./1024.; float l=texture(uT,fract(vUv-vec2(p,0.))).x,r=texture(uT,fract(vUv+vec2(p,0.))).x,d=texture(uT,fract(vUv-vec2(0.,p))).x,u=texture(uT,fract(vUv+vec2(0.,p))).x; vec4 c=texture(uT,vUv); vec2 n=vec2(l-r,d-u)*uA; n/=sqrt(1.+dot(n,n)); o=vec4(n*.5+.5,clamp(c.x,0.,1.),clamp(c.y,0.,1.)); }`;

/* ---- post ---- */
SH.rays = `
uniform mat4 uIVP; uniform vec3 uCam; uniform float uNear,uFarP;
vec3 ray(vec2 u){ vec4 a=uIVP*vec4(u*2.-1.,1.,1.); return normalize(a.xyz/a.w); }
float zview(float d){ return uNear*uFarP/(uFarP-d*(uFarP-uNear)); }
vec3 relPos(vec2 u,float d){ vec4 a=uIVP*vec4(u*2.-1.,d*2.-1.,1.); return a.xyz/a.w; }`;
SH.mistF = `in vec2 vUv; out vec4 o; uniform highp sampler2D uDepth; uniform float uMist,uMTop,uGate,uSteps,uTime; uniform vec3 uLight,uAmbS,uLightDir;
float dens(vec3 p){ float b=smoothstep(uMTop+34.,uMTop-30.,p.y)*smoothstep(uMTop-330.,uMTop-120.,p.y); vec3 q=p+vec3(uTime*2.1,uTime*.12,uTime*1.1);
  float n=n3(q*.0125)*.58+n3(q*.034+3.)*.29+n3(q*.09)*.13; float d=smoothstep(.62-.34*b,.90-.22*b,n)*(.12+.88*b)*uMist*.024; 
  float wis=smoothstep(.55,.8,n)*uMist*.0035*smoothstep(uMTop+150.,uMTop,p.y); float r=length(p.xz-uCam.xz); return d*smoothstep(8.,70.,r)+wis*smoothstep(5.,40.,r)+uGate*.03*(.35+n)*smoothstep(1.,16.,r); }
void main(){ float d=texture(uDepth,vUv).r; vec3 dir=ray(vUv); float L=d>=1.?1700.:min(1700.,length(relPos(vUv,d))); if(uMist+uGate<.01){ o=vec4(0.,0.,0.,1.); return; }
  float j=ign(gl_FragCoord.xy), T=1.; vec3 S=vec3(0.); float mu=dot(dir,uLightDir), ph=.42+1.5*pow(max(mu,0.),4.)+3.*pow(max(mu,0.),24.); vec3 amb=uAmbS*1.05; float t0=3.; 
  float k=pow(1700./3.,1./uSteps), t=3.; for(float i=0.;i<uSteps;i++){ float t1=t*k, tm=mix(t,t1,j); if(tm>L) break; float dt=min(t1,L)-t; vec3 p=uCam+dir*tm; float q=dens(p); if(q>.00002){ float s=dens(p+uLightDir*16.); float e=exp(-q*dt), lit=exp(-s*26.)*.8+.2; vec3 c=uLight*.21*ph*lit+amb; S+=T*(1.-e)*c; T*=e; if(T<.02) break; } t=t1; }
  o=vec4(S,T); }`;
SH.taaF = `in vec2 vUv; out vec4 o; uniform sampler2D uT,uH; uniform highp sampler2D uDepth; uniform mat4 uPrevVP; uniform vec3 uDCam; uniform vec2 uPx; uniform float uOn;
vec3 tm(vec3 c){ return c/(1.+max(c.r,max(c.g,c.b))); } vec3 un(vec3 c){ return c/max(1e-4,1.-max(c.r,max(c.g,c.b))); }
void main(){ vec3 c=tm(texture(uT,vUv).rgb), lo=c, hi=c, a=c, q=c*c; float d=texture(uDepth,vUv).r; for(int i=0;i<8;i++){ int k=i<4?i:i+1; vec2 e=vec2(k%3-1,k/3-1)*uPx; vec3 n=tm(texture(uT,vUv+e).rgb); a+=n; q+=n*n; d=min(d,texture(uDepth,vUv+e).r); } a/=9.; vec3 sd=sqrt(max(q/9.-a*a,0.));
 float z=d>=1.?1e4:zview(d); vec3 r=d>=1.?ray(vUv)*4000.:relPos(vUv,d); vec4 p=uPrevVP*vec4(r+uDCam,1.); vec2 u=p.xy/p.w*.5+.5; float ok=uOn*step(1.45,z); if(u!=clamp(u,0.,1.)) ok=0.; float sp=length((u-vUv)/uPx); 
 float keep=ok*mix(.55,.945,smoothstep(8.,90.,z))*mix(1.,.55,smoothstep(3.,22.,sp)); if(z<1.45){ u=vUv; keep=uOn*.86; } float cl=mix(1.2,2.6,smoothstep(40.,220.,z)); vec3 h=clamp(tm(texture(uH,u).rgb),a-sd*cl,a+sd*cl); o=vec4(un(mix(c,h,keep)),1.); }`;
SH.mistB = `in vec2 vUv; out vec4 o; uniform sampler2D uT; uniform highp sampler2D uDepth; uniform vec2 uPx; void main(){ float z0=texture(uDepth,vUv).r; z0=z0>=1.?1e4:zview(z0); vec4 s=vec4(0.); float W=0.; for(int i=0;i<16;i++){ vec2 q=vUv+(vec2(i&3,i>>2)-1.5)*uPx; float z=texture(uDepth,q).r; z=z>=1.?1e4:zview(z); float w=1./(.05+abs(z-z0)/(z0+1.)); s+=texture(uT,q)*w; W+=w; } o=s/W; }`;
SH.compF = `in vec2 vUv; out vec4 o; uniform sampler2D uScene,uMistT,uPathX; uniform highp sampler2D uDepth; uniform mat4 uVP; uniform vec2 uLow; uniform float uHaze,uWatY,uWatT,uS0,uUnder,uSSR; uniform vec3 uLight,uAmbS,uLightDir;
float shoreX(float z){ return texture(uPathX,vec2((-z-uS0)/1024.,.5)).x; }
vec3 air(vec3 c,vec3 dir,float dist,float y){ float b=.0042, h0=uCam.y+60.; float f=uHaze*dist*exp(-b*max(0.,h0))*(abs(dir.y)>1e-4?(1.-exp(-clamp(dist*dir.y*b,-8.,30.)))/(dist*dir.y*b):1.); 
  vec3 ext=exp(-f*vec3(.72,.95,1.28)*1.25); vec3 hz=skyBase(normalize(vec3(dir.x,max(dir.y*.4,.02),dir.z))); return c*ext+hz*(1.-ext)*.96; }
vec3 waterN(vec2 p,float dist,float amp){ vec2 e=vec2(.35,0.); float t=uTime; vec2 n=vec2(0.); float a=1.,f=.16; mat2 m=mat2(.8,.6,-.6,.8); for(int i=0;i<5;i++){ float fo=exp(-dist*f*.0026); vec2 q=p*f+t*vec2(.32,.21)*(1.+float(i)*.5); float c=n2s(q); n+=a*fo*vec2(c-n2s(q+e.xy),c-n2s(q+e.yx)); p=m*p; f*=2.15; a*=.86; } return normalize(vec3(n.x*amp,1.,n.y*amp)); }
uniform float uTown,uLamp; uniform vec4 uRip[20];
vec2 rings(vec2 p){ vec2 s=vec2(0.); for(int i=0;i<20;i++){ vec4 R=uRip[i]; float t=uTime-R.z; if(t>3.2||t<0.||R.w<=0.) continue; vec2 e=p-R.xy; float l=length(e)+1e-3, x=l-.06-t*1.05, w=exp(-x*x*mix(60.,9.,min(1.,t*.8))); if(w<.01) continue; s+=e/l*cos(x*mix(34.,17.,min(1.,t*.7)))*w*exp(-t*1.25)*R.w/(1.+l*.7); } return s; }
vec3 townSky(vec3 r){ vec3 c=clouds(r,skyBase(r)); float a=atan(r.x,r.z), h=.16+.34*n2s(vec2(floor(a*9.)*3.7,5.)); return mix(c,uAmbS*.46+uLight*.05+vec3(1.,.62,.3)*uLamp*.10*step(.6,n2s(vec2(a*60.,r.y*70.))),smoothstep(h+.03,h-.03,r.y)); }
vec3 wetStreet(vec3 c,vec3 rel,vec3 dir,float dist,float g,vec3 nn){ vec3 p=uCam+rel; float still=smoothstep(.40,.75,g), fd=1.-smoothstep(18.,70.,dist);
  vec2 k=still*(rings(p.xz)*.55+(vec2(n2s(p.xz*1.7+uTime*.35),n2s(p.xz*1.7-uTime*.3+37.))-.5)*.022*fd)+(1.-still)*(vec2(n2s(p.xz*7.),n2s(p.xz*7.+50.))-.5)*.10*fd;
  vec3 n=normalize(nn+vec3(k.x,0.,k.y)), r=reflect(dir,n); r.y=max(r.y,.012); r=normalize(r); vec3 rc=townSky(r);
  if(uSSR>.5){ vec3 q=p; float st=.16+dist*.035; for(int i=0;i<28;i++){ if(uSSR<.8&&i>14) break; vec3 q0=q; q+=r*st; vec4 s=uVP*vec4(q-uCam,1.); if(s.w<.3) break; vec2 su=s.xy/s.w*.5+.5; if(any(lessThan(su,vec2(0.)))||any(greaterThan(su,vec2(1.)))) break; float sd=texture(uDepth,su).r;
      if(sd<1.){ float zq=zview(sd); if(zq>1.5&&zq<s.w-.03-.004*s.w&&zq>s.w-st*1.7-.5){ vec3 a=q0,b=q; for(int j=0;j<5;j++){ vec3 m=(a+b)*.5; vec4 t=uVP*vec4(m-uCam,1.); vec2 mu=t.xy/t.w*.5+.5; float z=zview(texture(uDepth,mu).r); if(z<t.w-.02) { b=m; su=mu; } else a=m; } vec2 e=smoothstep(vec2(0.),vec2(.07),su)*smoothstep(vec2(1.),vec2(.93),su); rc=mix(rc,min(texture(uScene,su).rgb,vec3(14.)),e.x*e.y); break; } } st*=uSSR<.8?1.42:1.19; } }
  float ct=max(dot(-dir,n),0.), F=.035+.965*pow(1.-ct,4.2), sp=pow(max(dot(reflect(dir,n),uLightDir),0.),900.)*3.; vec3 base=c*mix(1.,.72,still); return mix(base,rc,clamp(F*mix(g*.95,1.,still),0.,1.))+uLight*sp*still; }
void main(){
  float d=texture(uDepth,vUv).r; vec3 dir=ray(vUv), c; float dist; bool sky=d>=1.; vec3 rel=relPos(vUv,d); vec3 nG=cross(dFdx(rel),dFdy(rel));
  if(sky){ c=skyFull(dir); dist=9e3; } else { vec4 sc=texture(uScene,vUv); c=sc.rgb; dist=length(rel); if(uTown>.5&&sc.a>1.03){ nG=normalize(nG+vec3(0.,1e-9,0.)); if(nG.y<0.) nG=-nG; if(!(nG.y>.93)) nG=vec3(0.,1.,0.); nG=normalize(mix(nG,vec3(0.,1.,0.),smoothstep(25.,70.,dist))); c=wetStreet(c,rel,dir,dist,min(sc.a-1.,1.),nG); } }
  bool wat=false;
  if(uWatT>.5&&dir.y<-.0004){ float tw=(uWatY-uCam.y)/dir.y; if(tw>0.&&tw<dist){ wat=true; vec3 p=uCam+dir*tw; float dep=sky?60.:max(0.,uWatY-(uCam.y+rel.y));
      float T=uWatT, amp=T<1.5?2.3:T<2.5?2.6:.55; vec3 n=waterN(p.xz*(T<1.5?1.:T<2.5?1.7:2.2),tw,amp);
      vec3 deep=T<1.5?vec3(.012,.085,.115):T<2.5?vec3(.05,.30,.31):vec3(.010,.07,.10), shal=T<1.5?vec3(.05,.27,.27):T<2.5?vec3(.16,.50,.47):vec3(.06,.24,.22);
      float lit=.35+max(uLightDir.y,0.)*1.1; vec3 il=uLight*lit*.55+uAmbS*1.2; vec3 body=mix(shal,deep,1.-exp(-dep*.13))*il; if(!sky) body=mix(body,c,exp(-dep*(T<2.5?.75:.42)));
      vec3 v=-dir; float F=.02+.98*pow(1.-max(dot(n,v),0.),5.); vec3 r=reflect(dir,n); r.y=abs(r.y)+.01; r=normalize(r); vec3 rc=skyBase(r); if(T>2.5) rc=farRidges(r,clouds(r,rc)); 
      if(uSSR>.5&&T>1.5){ vec3 q=p; float st=3.; for(int i=0;i<22;i++){ q+=r*st; st*=1.24; vec4 s=uVP*vec4(q-uCam,1.); if(s.w<0.) break; vec2 su=s.xy/s.w*.5+.5; if(any(lessThan(su,vec2(0.)))||any(greaterThan(su,vec2(1.)))) break; float sd=texture(uDepth,su).r; if(sd<1.){ float zq=zview(sd); if(zq<s.w&&zq>s.w-st*2.2-6.){ vec2 b=smoothstep(vec2(0.),vec2(.08),su)*smoothstep(vec2(1.),vec2(.92),su); rc=mix(rc,air(texture(uScene,su).rgb,r,length(q-p)+tw,0.),b.x*b.y); break; } } } }
      c=mix(body,rc,clamp(F*(T<1.5?.8:1.),0.,1.)); 
      float sp=max(dot(reflect(dir,normalize(n*vec3(1.35,1.,1.35))),uSunDir),0.); c+=uLight*(pow(sp,520.)*7.+pow(sp,60.)*.22)*(1.-uOver*.6);
      float fo=0., fn=fb(p.xz*.32+uTime*.12), ff=n2s(p.xz*1.9-uTime*.4);
      if(T<1.5){ float off=shoreX(p.z)-p.x-22.+9.*n2s(p.xz*.018); float ph=off*.052+uTime*.17+1.1*n2s(p.zx*.011+3.); float k=fract(ph), id=floor(ph); float near=smoothstep(150.,25.,off)*step(-40.,off), br=smoothstep(.0,.05,k)*exp(-k*4.6); fo=near*br*smoothstep(.30,.62,fn+.30*br+.22*n2s(vec2(id*7.,p.z*.02))); 
        fo+=near*.55*smoothstep(.5,.72,fn+.10*ff)*smoothstep(95.,20.,off); fo=max(fo,smoothstep(4.,0.,dep+2.6*sin(uTime*.55+p.z*.03)*n2s(p.zx*.07))*(.35+fn)); fo+=.12*smoothstep(.70,.8,fn+ff*.1)*exp(-tw*.0012); c+=near*shal*il*.8*smoothstep(.88,1.,k); }
      else if(T<2.5){ float rap=n2s(p.xz*.045), s=n2s(vec2(p.x*.55+3.*n2s(p.xz*.08),p.z*.13+uTime*1.1))*.55+n2s(vec2(p.x*1.4,p.z*.35+uTime*2.2))*.45; fo=smoothstep(.60-.22*rap,.82-.18*rap,s+.10*fn)+smoothstep(2.4,.2,dep)*smoothstep(.3,.6,s+fn*.3); }
      else fo=smoothstep(.5,.0,dep)*.25;
      fo=clamp(fo,0.,1.); c=mix(c,(uLight*(.22+.5*max(uLightDir.y,.12))+uAmbS*1.15)*vec3(.92,.96,1.),fo*.93); dist=tw; } }
  if(!sky||wat) c=air(c,dir,dist,0.);
  vec4 m; { vec2 px=1./uLow, g=vUv/px-.5, b=(floor(g)+.5)*px, f=fract(g); float z0=sky?1e4:zview(d); m=vec4(0.); float W=0.; for(int i=0;i<4;i++){ vec2 oo=vec2(i&1,i>>1), q=b+oo*px; float zz=texture(uDepth,q).r; zz=zz>=1.?1e4:zview(zz); float ww=(oo.x>.5?f.x:1.-f.x)*(oo.y>.5?f.y:1.-f.y)/(.02+abs(zz-z0)/(z0+1.)); m+=texture(uMistT,q)*ww; W+=ww; } m/=max(W,1e-5); }
  c=c*m.a+m.rgb; o=vec4(min(max(c,0.),vec3(90.)),1.); }`;
SH.cocF = `in vec2 vUv; out vec4 o; uniform sampler2D uT; uniform highp sampler2D uDepth; uniform vec2 uPx; uniform float uFocus,uNearB,uFarB; 
float coc(float d){ float z=d>=1.?1e4:zview(d); if(z<1.45) return -.03*smoothstep(.75,.35,z); float n=clamp((3.4-z)/3.4,0.,1.)*.8, f=clamp((z-uFocus)/(z+uFocus*.35),0.,1.); return z<uFocus?-n*n*uNearB:f*f*uFarB; }
void main(){ vec3 s=vec3(0.); float W=0.,cc=0.,mn=0.; for(int i=0;i<4;i++){ vec2 q=vUv+(vec2(i&1,i>>1)-.5)*uPx; vec3 c=texture(uT,q).rgb; float w=1./(1.+max(c.r,max(c.g,c.b))*.25); s+=c*w; W+=w; float k=coc(texture(uDepth,q).r); mn=min(mn,k); cc+=k*.25; } o=vec4(s/W, mn<-.02?mn:cc); }`;
SH.dofF = `in vec2 vUv; out vec4 o; uniform sampler2D uT; uniform vec2 uPx; uniform float uMaxR,uTaps;
void main(){ vec4 c=texture(uT,vUv); vec3 s=c.rgb; float W=1.,fg=0.; float ca=abs(c.a), j=ign(gl_FragCoord.xy)*6.28; for(float i=1.;i<=uTaps;i++){ float r=sqrt(i/uTaps), a=i*2.39996+j; vec2 q=vUv+vec2(cos(a),sin(a))*r*uMaxR*uPx; vec4 t=texture(uT,q); float tc=abs(t.a); if(t.a>c.a) tc=min(tc,ca*1.6+.0); 
   float m=smoothstep(r-.10,r+.06,tc); float l=max(t.r,max(t.g,t.b)); m*=1.+min(l*l*.12,7.); s+=t.rgb*m; W+=m; if(t.a<-.05) fg+=smoothstep(r-.1,r+.06,-t.a); } o=vec4(s/W, clamp(max(ca*1.0,fg/uTaps*2.6),0.,1.)); }`;
SH.mbF = `in vec2 vUv; out vec4 o; uniform sampler2D uT,uB; uniform highp sampler2D uDepth; uniform mat4 uPrevVP; uniform vec3 uDCam; uniform float uShut,uMB,uDof; uniform vec2 uPx;
vec3 get(vec2 u){ vec3 c=texture(uT,u).rgb; if(uDof>.5){ vec4 b=texture(uB,u); c=mix(c,b.rgb,smoothstep(.10,.36,b.a)); } return c; }
void main(){ vec3 c=get(vUv); float d=texture(uDepth,vUv).r; if(uMB>.5&&(d>=1.||zview(d)>1.45)){ vec3 r=d>=1.?ray(vUv)*3000.:relPos(vUv,d); vec4 q=uPrevVP*vec4(r+uDCam,1.); vec2 v=(vUv-(q.xy/q.w*.5+.5))*uShut; float l=length(v/uPx); if(l>.6){ v*=min(1.,46./l); float j=ign(gl_FragCoord.xy)-.5; float W=1.; for(float i=0.;i<9.;i++){ vec2 u=vUv+v*((i+.5+j)/9.-.5); if(u==clamp(u,0.,1.)&&zview(texture(uDepth,u).r)>1.45){ c+=get(u); W+=1.; } } c/=W; } } o=vec4(c,1.); }`;
SH.moteV = `in vec4 iM; uniform vec3 uCam,uLightDir,uLight; uniform float uTime,uMote,uH; out vec2 vP; out vec3 vC; out float vZ;
void main(){ vec3 B=vec3(9.,5.,9.); vec3 p=iM.xyz*B*2.+vec3(uTime*.35+sin(uTime*.6+iM.w*40.)*.3,-uTime*.08*uMote+sin(uTime*.4+iM.w*70.)*.25,uTime*.12); p=mod(p-uCam,B*2.)-B; vec4 m=viewMatrix*vec4(uCam+p,1.); float z=-m.z; vec3 v=normalize(p); float mu=max(dot(v,uLightDir),0.); 
 float foc=abs(z-6.)/z; float r=.004+iM.w*.004; float s=(r+.017*min(foc,2.)*.55)*z; m.xy+=position.xy*s; vP=position.xy; float e=r*r*z*z/(s*s); vC=uLight*(.03+.5*pow(mu,5.)+1.6*pow(mu,30.))*e*2.2*smoothstep(.6,1.6,z)*smoothstep(9.,6.,length(p)); vZ=z; gl_Position=projectionMatrix*m; if(z<.4) gl_Position=vec4(2.,2.,2.,1.); }`;
SH.moteF = `in vec2 vP; in vec3 vC; in float vZ; out vec4 o; uniform highp sampler2D uDepth; uniform vec2 uPx; void main(){ float r=length(vP); if(r>1.) discard; float d=texture(uDepth,gl_FragCoord.xy*uPx).r; if(d<1.&&zview(d)<vZ) discard; o=vec4(vC*(.75+.5*smoothstep(.6,.95,r))*smoothstep(1.,.9,r),1.); }`;
SH.downF = `in vec2 vUv; out vec4 o; uniform sampler2D uT; uniform vec2 uPx; uniform float uFirst; vec3 s(vec2 q){ vec3 c=min(texture(uT,vUv+q*uPx).rgb,vec3(60.)); if(uFirst>.5){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(.75,2.6,l)*.9+.10; c/=1.+.02*l; } return c; }
void main(){ vec3 c=s(vec2(0.))*.125; c+=(s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.)))*.125; c+=(s(vec2(-2.,0.))+s(vec2(2.,0.))+s(vec2(0.,2.))+s(vec2(0.,-2.)))*.0625; c+=(s(vec2(-2.,-2.))+s(vec2(2.,-2.))+s(vec2(-2.,2.))+s(vec2(2.,2.)))*.03125; o=vec4(c,1.); }`;
SH.upF = `in vec2 vUv; out vec4 o; uniform sampler2D uT,uB; uniform vec2 uPx; void main(){ vec3 c=texture(uT,vUv).rgb*4.; for(int i=0;i<4;i++){ vec2 d=vec2(i&1,i>>1)*2.-1.; c+=texture(uT,vUv+d*uPx).rgb; c+=2.*texture(uT,vUv+(i<2?vec2(d.x,0.):vec2(0.,d.x))*uPx).rgb; } o=vec4(texture(uB,vUv).rgb+c/16.*.92,1.); }`;
SH.shaftF = `in vec2 vUv; out vec4 o; uniform sampler2D uT; uniform highp sampler2D uDepth; uniform vec2 uSunP; uniform float uAsp;
void main(){ vec2 d=(uSunP-vUv); float j=ign(gl_FragCoord.xy); vec3 s=vec3(0.); float w=1.,W=0.; vec2 st=d*.92/28.; for(float i=0.;i<28.;i++){ vec2 u=vUv+st*(i+j); if(u==clamp(u,0.,1.)){ float sk=smoothstep(.9985,1.,texture(uDepth,u).r); vec2 q=(u-uSunP)*vec2(uAsp,1.); s+=min(texture(uT,u).rgb,vec3(6.))*sk*exp(-dot(q,q)*5.)*w; } W+=w; w*=.965; } o=vec4(s/W,1.); }`;
SH.finalF = `in vec2 vUv; out vec4 o; uniform sampler2D uT,uB,uR; uniform vec2 uSunP; uniform float uAsp,uBloom,uShaft,uSunV,uExp,uCA,uSat,uTime2,uStress,uBeat; uniform vec3 uTint,uGlow;
vec3 aces(vec3 v){ v=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*v; vec3 a=v*(v+.0245786)-.000090537,b=v*(.983729*v+.4329510)+.238081; return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*(a/b),0.,1.); }
float hexa(vec2 p,float r){ p=abs(p); return smoothstep(r,r*.86,max(p.x*.866+p.y*.5,p.y)); }
void main(){ vec2 q=vUv-.5; float r2=dot(q,q); vec2 ca=q*r2*(uCA+.016*uStress*(.6+uBeat)); vec3 c=vec3(texture(uT,vUv+ca).r,texture(uT,vUv).g,texture(uT,vUv-ca).b);
  c+=texture(uB,vUv).rgb*uBloom; c+=texture(uR,vUv).rgb*uShaft;
  if(uSunV>.01){ vec2 A=vec2(uAsp,1.), s=(uSunP-.5)*A, p=q*A; vec3 f=vec3(0.); f+=vec3(.25,.55,.35)*hexa(p+s*.42,.045)*.10; f+=vec3(.6,.35,.15)*hexa(p+s*.75,.085)*.055; f+=vec3(.25,.35,.75)*hexa(p+s*1.15,.05)*.08; f+=vec3(.7,.45,.2)*hexa(p-s*.45,.02)*.12; vec2 z=p-s; f+=vec3(.5,.6,1.)*exp(-abs(z.y)*150.)*exp(-abs(z.x)*2.6)*.22; float ha=length(z); f+=vec3(1.,.6,.3)*exp(-pow((ha-.40)*22.,2.))*.022; c+=f*uSunV*(uGlow*.6+.25); }
  c*=uExp*uTint; float vg=uStress*(.75+.6*uBeat); c*=1.-min(.97,.62+.36*vg)*smoothstep(.12-.085*vg,.62-.20*vg,r2); float l=dot(c,vec3(.2126,.7152,.0722)); c=max(mix(vec3(l),c,uSat-.30*uStress),0.); c=mix(c,c*vec3(1.06,.97,.94),uStress*uBeat);
  c=aces(c*1.35); c=pow(c,vec3(1./2.2)); float L=dot(c,vec3(.3,.6,.1)); c+=(vec3(-.012,.004,.022)*(1.-L)*(1.-L)+vec3(.020,.006,-.016)*L*(1.-L)*2.); c=mix(c,c*c*(3.-2.*c),.22); o=vec4(clamp(c,0.,1.),1.); }`;
SH.fxaaF = `in vec2 vUv; out vec4 o; uniform sampler2D uT; uniform vec2 uPx; uniform float uGrain,uTime2,uFade; float L(vec3 c){ return dot(c,vec3(.299,.587,.114)); }
void main(){ vec3 m=texture(uT,vUv).rgb; float a=L(texture(uT,vUv+vec2(-1.,-1.)*uPx).rgb),b=L(texture(uT,vUv+vec2(1.,-1.)*uPx).rgb),c=L(texture(uT,vUv+vec2(-1.,1.)*uPx).rgb),d=L(texture(uT,vUv+uPx).rgb),e=L(m); float mn=min(e,min(min(a,b),min(c,d))),mx=max(e,max(max(a,b),max(c,d)));
  if(mx-mn>.045){ vec2 g=vec2(-((a+b)-(c+d)),(a+c)-(b+d)); float r=max((a+b+c+d)*.03125,.0078); g=clamp(g/(min(abs(g.x),abs(g.y))+r),-8.,8.)*uPx; vec3 A=.5*(texture(uT,vUv-g/6.).rgb+texture(uT,vUv+g/6.).rgb), B=A*.5+.25*(texture(uT,vUv-g*.5).rgb+texture(uT,vUv+g*.5).rgb); float l=L(B); m=(l<mn||l>mx)?A:B; }
  float gr=fract(sin(dot(gl_FragCoord.xy+fract(uTime2)*vec2(371.,113.),vec2(12.9898,78.233)))*43758.5453)-.5; m+=gr*uGrain*(1.-.6*L(m)); o=vec4(m*uFade,1.); }`;

/* ---- view modes ---- */
/* Ghost: how much each point changed over the last three frames. Only movement glows; stand still and the world goes dark. */
SH.ghostF = `in vec2 vUv; out vec4 o; uniform sampler2D uT,uF1,uF2,uH; uniform float uRate,uGain,uOn; float L(vec3 c){ return dot(c,vec3(.299,.587,.114)); }
void main(){ float d=abs(L(texture(uF2,vUv).rgb)-2.*L(texture(uF1,vUv).rgb)+L(texture(uT,vUv).rgb))*uGain; float p=texture(uH,vUv).r; o=vec4(vec3(mix(p,min(d,.6),uOn>.5?uRate:1.)*step(-.5,uOn)),1.); }`;
/* Psychedelic: every frame melts into the last one */
SH.tripF = `in vec2 vUv; out vec4 o; uniform sampler2D uT,uH; uniform highp sampler2D uDepth; uniform float uTime,uOn,uRate; vec3 hue(vec3 c,float a){ const vec3 k=vec3(.57735); float s=sin(a),b=cos(a); return c*b+cross(k,c)*s+k*dot(k,c)*(1.-b); }
void main(){ vec2 q=vUv-.5; float r=length(q); vec2 u=vUv+.010*vec2(sin(vUv.y*17.+uTime*1.3)+.6*sin(vUv.y*41.-uTime*2.1),cos(vUv.x*15.-uTime*1.1)+.6*cos(vUv.x*37.+uTime*1.7))*smoothstep(.02,.35,r); float d=texture(uDepth,u).r, z=d>=1.?900.:zview(d);
 vec3 c=texture(uT,u).rgb; float l=dot(c,vec3(.3,.6,.1)); c=mix(vec3(l),c,2.1); c=hue(c,log(z+1.)*1.15-uTime*.7+sin(q.x*5.+uTime*.5)*.8); c=clamp(c,0.,1.); c=mix(c,c*c*(3.-2.*c),.6); c+=.16*vec3(sin(l*22.-uTime*2.),sin(l*22.-uTime*2.+2.1),sin(l*22.-uTime*2.+4.2))*l; 
 vec2 b=.5+q*(.982+.004*sin(uTime*.7)); vec3 h=hue(texture(uH,b).rgb,.05); float k=(z<1.45?.25:.62)*step(.5,uOn); o=vec4(clamp(mix(c,max(h*.985,c*.35),k),0.,1.),1.); }`;
SH.styleF = `in vec2 vUv; out vec4 o; uniform sampler2D uT,uH; uniform highp sampler2D uDepth; uniform vec2 uPx; uniform float uTime,uStress,uBeat,uAsp; uniform int uMode;
float L(vec3 c){ return dot(c,vec3(.299,.587,.114)); } float D(vec2 u){ float d=texture(uDepth,u).r; return d>=1.?3000.:zview(d); } float R(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
float edge(vec2 u,float w){ vec2 e=uPx*w; float a=L(texture(uT,u-e).rgb),b=L(texture(uT,u+vec2(e.x,-e.y)).rgb),c=L(texture(uT,u+vec2(-e.x,e.y)).rgb),d=L(texture(uT,u+e).rgb); float g=length(vec2(a+c-b-d,a+b-c-d)); float z=D(u), z1=D(u+vec2(e.x,0.)), z2=D(u+vec2(0.,e.y)), z3=D(u-vec2(e.x,0.)), z4=D(u-vec2(0.,e.y)); float k=(abs(z1+z3-2.*z)+abs(z2+z4-2.*z))/(z*.10+.02); return clamp(smoothstep(.10,.55,g)*.8+smoothstep(.5,2.2,k),0.,1.); }
vec3 pal(float t){ return .5+.5*cos(6.2832*(t+vec3(0.,.33,.67))); }
void main(){ vec3 c=texture(uT,vUv).rgb; float l=L(c), z=D(vUv); vec2 q=vUv-.5; float r2=dot(q,q); vec3 v=c;
 if(uMode==1){ float g=texture(uH,vUv).r; float e=edge(vUv,1.)*.10; g=1.02*(1.-exp(-g*7.)); v=vec3(pow(g,.85)+e*(1.-g)); v*=1.+.25*uBeat*uStress; }
 else if(uMode==2){ float e=edge(vUv,1.), h=0.; for(int i=0;i<8;i++){ float a=float(i)*.7854; h+=edge(vUv+vec2(cos(a),sin(a))*uPx*(3.+3.*float(i&1)),1.5); } h/=8.; vec3 n=pal(log(z+1.)*.16+uTime*.035+.55); n=mix(n,vec3(dot(n,vec3(.33))),-.5); if(z<1.45) n=vec3(1.,.42,.08); vec3 b=vec3(.025,.012,.06)+c*c*vec3(.13,.07,.24); v=b+n*e*1.25+n*h*.95+vec3(1.)*e*e*.35; float dd=texture(uDepth,vUv).r; if(dd<1.&&z>1.45&&z<130.){ vec3 w=uCam+relPos(vUv,dd); vec2 g=w.xz/2.2, f=max(fwidth(g),1e-4), k=1.-smoothstep(vec2(.0),f*1.6+.018,abs(fract(g-.5)-.5)); v+=n*max(k.x,k.y)*.55*smoothstep(130.,20.,z)*smoothstep(1.2,.35,max(f.x,f.y)); } v*=.9+.35*uBeat*uStress; }
 else if(uMode==3){ vec2 w=vUv+vec2(0.,.0012*sin(floor(uTime*14.)*7.)); c=texture(uT,w).rgb; l=smoothstep(.0,.98,pow(L(c),1.05)); v=mix(vec3(.10,.055,.02),vec3(1.,.90,.68),l); float f=floor(uTime*14.); float x=R(vec2(f,3.)); v+=.20*smoothstep(.0016,.0,abs(vUv.x-x))*step(.55,R(vec2(f,9.)))*R(vec2(vUv.y*3.+f,1.)); vec2 cell=floor(vUv*vec2(34.*uAsp,34.)); vec2 p=fract(vUv*vec2(34.*uAsp,34.))-.5; float s=step(.9965,R(cell+f)); v*=1.-s*.75*smoothstep(.22,.08,length(p+.2*vec2(R(cell),R(cell+4.))-.1)); v+=(R(vUv*900.+f)-.5)*.10; v*=(.95+.06*R(vec2(f,1.)))*(1.-.85*smoothstep(.16,.55,r2)); }
 else if(uMode==4){ v=texture(uH,vUv).rgb; }
 else if(uMode==5){ l=smoothstep(.07,.92,l); l=mix(l,l*l*(3.-2.*l),.8); v=vec3(l)*vec3(.98,1.,1.03); v*=1.-.9*smoothstep(.14,.5,r2); }
 else if(uMode==6){ float e=edge(vUv,1.25); vec3 h=c/(max(c.r,max(c.g,c.b))+.001); float m=max(c.r,max(c.g,c.b)); float s=floor(pow(m,.8)*5.+.5)/5.; h=mix(vec3(dot(h,vec3(.33))),h,1.55); v=clamp(h*s*1.12,0.,1.); vec2 g=mat2(.866,.5,-.5,.866)*gl_FragCoord.xy/ (3.2+.0025/uPx.y); float dt=length(fract(g)-.5); v*=mix(1.,.62,smoothstep(.02,-.02,dt-.62*(1.-pow(m,.7)))*step(1.45,z)); v=mix(v,vec3(.03,.02,.05),e); }
 else if(uMode==7){ float sc=.88+.12*sin(gl_FragCoord.y*2.1); float a=1.12*(1.-exp(-1.7*pow(l,.8)))*.95+.05+.10*edge(vUv,1.); a+=(R(vUv*vec2(700.,500.)+fract(uTime)*37.)-.5)*.20; v=vec3(.10,1.,.28)*a*sc+vec3(.4,.6,.4)*smoothstep(.85,1.2,a); float rr=length(q*vec2(uAsp>1.?1.12:1.,uAsp>1.?1.:.9)); v*=smoothstep(.64,.47,rr); }
 else if(uMode==8){ float h=z<1.45?.10+.95*l:clamp(.60-.105*log(z)+l*.62,.02,.90); if(z>2500.) h=.04+.18*l; vec3 a=vec3(.02,.0,.10),b=vec3(.38,.0,.62),d=vec3(.95,.18,.22),e=vec3(1.,.72,.08),f=vec3(1.,1.,.86); v=h<.25?mix(a,b,h*4.):h<.5?mix(b,d,h*4.-1.):h<.75?mix(d,e,h*4.-2.):mix(e,f,h*4.-3.); }
 else if(uMode==9){ float n=uAsp>1.?270.:150.; vec2 g=vec2(n,n/uAsp); vec2 u=(floor(vUv*g)+.5)/g; c=vec3(0.); for(int i=0;i<4;i++) c+=texture(uT,u+(vec2(i&1,i>>1)-.5)*.5/g).rgb*.25; ivec2 k=ivec2(floor(vUv*g))&3; int b=(((k.x^k.y)&1)<<3)|((k.y&1)<<2)|(((k.x^k.y)&2))|((k.y&2)>>1); float d=(float(b)+.5)/16.-.5; c=mix(vec3(L(c)),c,1.35); v=floor(clamp(c*1.08,0.,1.)*vec3(5.,6.,4.)+.5+d*.9)/vec3(5.,6.,4.); v*=.93+.07*step(.12,fract(vUv.y*g.y)); }
 o=vec4(clamp(v,0.,1.),1.); }`;
