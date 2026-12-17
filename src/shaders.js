// GLSL一式
const H = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DArray;
`;
const NOISE = `
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){return vn(p)*.55+vn(p*2.1+7.)*.29+vn(p*4.3+3.)*.16;}`;
const PROJ = `uniform vec4 uCam; vec4 proj(vec2 p){vec2 q=(p-uCam.xy)*uCam.zw;return vec4(q.x,-q.y,0.,1.);}`;

// --- スプライト（G-bufferへ色と法線を同時に書く） ---
export const SPRITE_VS = H + PROJ + `
layout(location=0) in vec4 a0; layout(location=1) in vec4 a1; layout(location=2) in vec4 a2; layout(location=3) in vec4 a3; layout(location=4) in vec4 a4;
uniform float uTime; uniform vec2 uSh; out vec2 vUv; out vec4 vCol; out vec4 vFx; flat out float vFlip;
void main(){
  vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1), l=(q-a2.zw)*a0.zw; float h=-l.y, t=clamp(h/max(abs(a0.w),1.),0.,1.);
  l.x+=(sin(uTime*1.3+a0.x*.011+a0.y*.017)+.5*sin(uTime*2.9+a0.x*.03))*a2.y*t*t;
  if(a4.x>.5) l=vec2(l.x+h*uSh.x,-h*uSh.y);
  else { float c=cos(a2.x),s=sin(a2.x); l=vec2(l.x*c-l.y*s,l.x*s+l.y*c); }
  vUv=mix(a1.xy,a1.zw,q); vCol=a3; vFx=a4; vFlip=a1.z<a1.x?-1.:1.; gl_Position=proj(a0.xy+l);
}`;
export const SPRITE_FS = H + `
in vec2 vUv; in vec4 vCol; in vec4 vFx; flat in float vFlip; uniform sampler2D uTex,uNrm; uniform int uDbg; uniform vec3 uBatch;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
void main(){
  if(uDbg==2){o0=vec4(.045);o1=vec4(0);return;}
  vec4 c=texture(uTex,vUv);
  if(vFx.x>.5){o0=vec4(.01,.012,.05,1.)*c.a*.42*vCol.a;o1=vec4(0);return;}
  vec4 n=texture(uNrm,vUv); c.rgb*=vCol.rgb; c.rgb=mix(c.rgb,vec3(c.a),vFx.z);
  if(uDbg==1) c.rgb=mix(c.rgb,uBatch*c.a,.72);
  c*=vCol.a; n.x=.5+(n.x-.5)*vFlip; o0=c; o1=vec4(n.xy,min(1.,n.b*(1.-vFx.w)+vFx.y),1.)*c.a;
}`;

// --- 地形タイル ---
export const TILE_VS = H + PROJ + `
layout(location=0) in vec2 aP; layout(location=1) in vec4 c0; layout(location=2) in vec4 c1; layout(location=3) in vec4 c2; layout(location=4) in vec4 c3;
out vec2 vP; out vec4 vW;
void main(){ vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1); vP=aP+q*32.; vW=q.y<.5?(q.x<.5?c0:c1):(q.x<.5?c2:c3); gl_Position=proj(vP); }`;
export const TILE_FS = H + NOISE + `
in vec2 vP; in vec4 vW; uniform sampler2DArray uG; uniform float uTime; uniform int uDbg;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
vec4 g(vec2 p,float l){return texture(uG,vec3(p/256.,l));}
void main(){
  if(uDbg==2){o0=vec4(.045);o1=vec4(0);return;}
  vec2 p=vP; float big=fb(p/340.), mid=vn(p/46.), fine=vn(p/9.);
  float edge=(mid-.5)*.34+(fine-.5)*.2;
  vec4 a=g(p,0.), b=g(p.yx*.73+91.,0.); vec4 grass=mix(a,b,smoothstep(.35,.65,vn(p/90.)));
  grass.rgb*=mix(vec3(.72,.94,1.02),vec3(1.24,1.1,.74),smoothstep(.25,.75,big)); grass.rgb*=.84+.32*vn(p/130.+9.);
  vec4 c=grass; float lay=0.; vec2 q=p;
  float wd=smoothstep(.36,.56,vW.y+edge); vec4 d=g(p,1.); c=mix(c,d,wd); if(wd>.5) lay=1.;
  float ws=smoothstep(.42,.54,vW.z+edge*1.3); c=mix(c,g(p,2.),ws); if(ws>.5) lay=2.;
  float wf=smoothstep(.4,.6,vW.w+edge*.6); c=mix(c,g(p,3.),wf); if(wf>.5) lay=3.;
  // 縁に落ちる影で道や石畳に厚みを出す
  float rim=max(wd*(1.-wd),ws*(1.-ws))*4.*(1.-wf); c.rgb*=1.-rim*.28;
  vec2 e=vec2(1.,0.); float hx=g(p+e.xy,lay).a-g(p-e.xy,lay).a, hy=g(p+e.yx,lay).a-g(p-e.yx,lay).a;
  vec3 n=vec3(.5-vec2(hx,hy)*.9,0.); float em=0.;
  float w=vW.x+(mid-.5)*.12+(fine-.5)*.03;
  if(w>.36){
    float sand=smoothstep(.36,.45,w); c.rgb=mix(c.rgb,g(p,1.).rgb*vec3(1.12,1.1,1.)*mix(1.,.55,smoothstep(.43,.5,w)),sand);
    float wt=smoothstep(.495,.505,w);
    if(wt>0.){
      float dep=smoothstep(.5,1.,w), t=uTime;
      vec2 f=vec2(vn(p/19.+vec2(t*.7,t*.3)),vn(p/19.+vec2(31.-t*.5,t*.6)));
      vec2 f2=vec2(vn(p/7.+vec2(-t*1.1,t*.8)),vn(p/7.+vec2(17.+t*.9,-t)));
      vec3 bed=g(p+f*14.,1.).rgb*vec3(.45,.8,.78);
      vec3 wc=mix(mix(vec3(.16,.52,.56),bed,.45),vec3(.035,.15,.31),dep);
      float ca=pow(1.-abs(vn(p/15.+f*1.6+t*.2)*2.-1.),7.); wc+=ca*vec3(.22,.45,.42)*(1.-dep);
      float foam=smoothstep(.035,0.,abs(w-.515-.012*sin(t*1.4+mid*9.)))*smoothstep(.3,.62,f2.x+.18); wc=mix(wc,vec3(.83,.95,.97),foam*.8);
      float sp=smoothstep(.8,.93,f2.x*.55+f.y*.6)*smoothstep(.45,.8,vn(p/60.+t*.1)); wc+=sp*vec3(.7,.85,1.); em=sp*.4;
      c.rgb=mix(c.rgb,wc,wt); n=mix(n,vec3(.5+(f-.5)*.5+(f2-.5)*.5,0.),wt);
    }
  }
  o0=vec4(c.rgb,1.); o1=vec4(clamp(n.xy,0.,1.),em,1.);
}`;

// --- ベイク済みチャンク ---
export const BAKE_VS = H + PROJ + `uniform vec3 uRect; out vec2 vUv; void main(){vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1);vUv=vec2(q.x,1.-q.y);gl_Position=proj(uRect.xy+q*uRect.z);}`;
export const BAKE_FS = H + `in vec2 vUv; uniform sampler2D uTex,uNrm; uniform int uDbg; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
void main(){ if(uDbg==2){o0=vec4(.045);o1=vec4(0);return;} o0=texture(uTex,vUv);o1=texture(uNrm,vUv);}`;

export const FULL_VS = H + `out vec2 vUv; void main(){vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.;vUv=q;gl_Position=vec4(q*2.-1.,0.,1.);}`;

// --- 法線マップ生成: 不透明度のふくらみ + 明るさの凹凸 ---
export const NORMAL_FS = H + `uniform sampler2D uTex,uEm; uniform ivec4 uR; out vec4 o;
float ht(ivec2 p){ if(p.x<uR.x||p.y<uR.y||p.x>=uR.z||p.y>=uR.w) return 0.; vec4 c=texelFetch(uTex,p,0); return c.a*.5+dot(c.rgb,vec3(.35,.5,.15))*.75; }
void main(){ ivec2 p=ivec2(gl_FragCoord.xy); vec2 g=vec2(0); int r[4]=int[4](1,3,8,15); float w[4]=float[4](.75,.5,.45,.4);
  for(int i=0;i<4;i++){int k=r[i]; g+=w[i]*vec2(ht(p+ivec2(k,0))-ht(p-ivec2(k,0)),ht(p+ivec2(0,k))-ht(p-ivec2(0,k)));}
  vec2 n=-g*.95; n/=max(1.,length(n)); o=vec4(n*.5+.5,texelFetch(uEm,p,0).a,1.); }`;

// --- 点光源 ---
export const LIGHT_VS = H + PROJ + `layout(location=0) in vec4 aL; layout(location=1) in vec4 aC; out vec2 vD; out vec3 vC; flat out float vR;
void main(){vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;vD=q*aL.z;vR=aL.z;vC=aC.rgb;gl_Position=proj(aL.xy+vD);}`;
export const LIGHT_FS = H + `in vec2 vD; in vec3 vC; flat in float vR; uniform sampler2D uN; out vec4 o;
void main(){ float k=1.-dot(vD,vD)/(vR*vR); if(k<=0.) discard; vec4 n=texelFetch(uN,ivec2(gl_FragCoord.xy),0);
  vec3 N=normalize(vec3(n.xy*2.-1.,.5)), L=normalize(vec3(-vD,vR*.22)); float d=max(dot(N,L),0.); o=vec4(vC*k*k*(.28+1.05*d),1.);}`;

// --- 合成（環境光 + 月光 + 点光源 + 霧） ---
export const COMP_FS = H + NOISE + `in vec2 vUv; uniform sampler2D uA,uN,uL; uniform vec3 uAmb,uSun,uFog; uniform vec4 uView; uniform float uTime,uFogAmt; uniform int uDbg; out vec4 o;
vec3 heat(float t){return t<.25?mix(vec3(.02,.03,.12),vec3(.1,.25,.85),t*4.):t<.5?mix(vec3(.1,.25,.85),vec3(.1,.85,.5),t*4.-1.):t<.75?mix(vec3(.1,.85,.5),vec3(1.,.85,.15),t*4.-2.):mix(vec3(1.,.85,.15),vec3(1.,.12,.08),t*4.-3.);}
void main(){ vec4 a=texture(uA,vUv); if(uDbg==2){o=vec4(heat(min(a.r*1.35,1.)),1.);return;}
  vec4 n=texture(uN,vUv); vec3 L=texture(uL,vUv).rgb*.62; L/=1.+max(L.r,max(L.g,L.b))*.42; vec3 N=normalize(vec3(n.xy*2.-1.,.62));
  float m=max(dot(N,normalize(vec3(-.5,-.62,.62))),0.); vec3 c=a.rgb*(uAmb+uSun*m+L)+a.rgb*n.b*1.45;
  vec2 w=uView.xy+(vUv-.5)*vec2(1.,-1.)*uView.zw; float f=smoothstep(.36,.85,fb(w/330.+vec2(uTime*.035,uTime*.012)))*uFogAmt; c=mix(c,uFog+L*.16,f); o=vec4(c,1.);}`;

// --- 手前の霞や葉（オーバードロー比較用のレイヤー） ---
export const LAYER_FS = H + `uniform sampler2D uTex; uniform vec4 uBox,uUv; uniform vec4 uTint; uniform int uDbg; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
void main(){ if(uDbg==2){o0=vec4(.045);o1=vec4(0);return;} vec2 q=(gl_FragCoord.xy-uBox.xy)/uBox.zw; o1=vec4(0);
  if(q.x<0.||q.y<0.||q.x>1.||q.y>1.){o0=vec4(0);return;} o0=textureLod(uTex,mix(uUv.xy,uUv.zw,vec2(q.x,1.-q.y)),0.)*uTint.a; o0.rgb*=uTint.rgb; }`;
export const LAYER_VS = H + `void main(){vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1);gl_Position=vec4(q*2.-1.,0.,1.);}`;

// --- ブルーム ---
export const DOWN_FS = H + `in vec2 vUv; uniform sampler2D uTex; uniform vec2 uPx; uniform float uFirst; out vec4 o;
void main(){ vec3 c=vec3(0); for(int i=0;i<4;i++) c+=texture(uTex,vUv+uPx*(vec2(i&1,i>>1)*2.-1.)).rgb; c*=.25; if(uFirst>.5){float l=max(c.r,max(c.g,c.b));c*=smoothstep(.85,2.2,l);c=min(c,vec3(6.));} o=vec4(c,1.);}`;
export const UP_FS = H + `in vec2 vUv; uniform sampler2D uTex; uniform vec2 uPx; out vec4 o;
void main(){ vec3 c=texture(uTex,vUv).rgb*4.; for(int i=0;i<4;i++){c+=texture(uTex,vUv+uPx*(vec2(i&1,i>>1)*2.-1.)).rgb; vec2 d=i<2?vec2(float(i)*2.-1.,0.):vec2(0.,float(i)*2.-5.); c+=texture(uTex,vUv+uPx*d).rgb*2.;} o=vec4(c/16.,1.);}`;
export const FINAL_FS = H + `in vec2 vUv; uniform sampler2D uTex,uB; uniform float uTime,uHurt; uniform int uDbg; out vec4 o;
vec3 aces(vec3 x){return clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14),0.,1.);}
float h(vec2 p){return fract(sin(dot(p,vec2(12.99,78.23)))*43758.5);}
void main(){ vec3 c=texture(uTex,vUv).rgb; if(uDbg==2){o=vec4(c,1.);return;} c+=texture(uB,vUv).rgb*.4;
  vec2 d=vUv-.5; float v=dot(d,d); c*=1.-v*.95; c=aces(c*1.02); float l=dot(c,vec3(.3,.59,.11)); c=mix(vec3(l),c,1.13);
  c=mix(c,c*vec3(.92,.98,1.09)+vec3(0.,.004,.018),1.-l); c=mix(c,vec3(.75,.05,.1),uHurt*smoothstep(.12,.5,v)*.7); c+=(h(gl_FragCoord.xy+fract(uTime)*61.)-.5)*.014; o=vec4(c,1.);}`;
