// The studio that models the avatar's clothes and extras: a small ray marcher that runs in the
// browser. Every item is a solid (a signed distance function, in items.js) on the avatar's own
// 1024 grid, x right, y down, z towards the viewer, next to a stand-in for the painted head that
// hides what's behind it and catches the item's shadow.

export const GRID = 1024;

export const COMMON = /* glsl */ `#version 300 es
precision highp float;
out vec4 outColour;
uniform vec2 uOrigin;   // grid position of the picture's top left corner
uniform float uScale;   // picture pixels per grid pixel
uniform float uHeight;  // picture height in pixels
uniform float uShadow; // how dark its shadow is
uniform int uPass;      // which file is being made: see main()

// Shapes -------------------------------------------------------------------------------------
float hash(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noise(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z); }
float smin(float a,float b,float k){ float h=max(k-abs(a-b),0.)/k; return min(a,b)-h*h*k*.25; }
float smax(float a,float b,float k){ return -smin(-a,-b,k); }
float ell(vec3 p,vec3 r){ float k0=length(p/r), k1=length(p/(r*r)); return k1<1e-6 ? -min(r.x,min(r.y,r.z)) : k0*(k0-1.)/k1; }
float cap(vec3 p,vec3 a,vec3 b,float r){ vec3 pa=p-a, ba=b-a; float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.); return length(pa-ba*h)-r; }
float cap2(vec3 p,vec3 a,vec3 b,float r1,float r2){ vec3 pa=p-a, ba=b-a; float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.); return length(pa-ba*h)-mix(r1,r2,h); }
float box(vec3 p,vec3 b,float r){ vec3 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r; }
float torusZ(vec3 p,float R,float r){ return length(vec2(length(p.xy)-R,p.z))-r; }
float torusX(vec3 p,float R,float r){ return length(vec2(length(p.yz)-R,p.x))-r; }
mat2 rot(float a){ float c=cos(a), s=sin(a); return mat2(c,-s,s,c); }
vec2 pick(vec2 a,vec2 b){ return a.x<b.x?a:b; }

// The stand-in for the painted head: x is measured from the middle of the face.
float skull(vec3 p){ return smin(ell(p-vec3(0,375,0),vec3(251,223,240)),ell(p-vec3(0,530,15),vec3(232,225,222)),12.); }
float skin(vec3 p){
  float d=skull(p);
  vec3 e=vec3(abs(p.x)-272.,p.y-543.,p.z+5.); e.xy=rot(-.12)*e.xy;
  d=smin(d,ell(e,vec3(48,83,26)),14.);
  d=smin(d,ell(p-vec3(0,585,238),vec3(48,34,40)),20.);
  d=smin(d,cap(p,vec3(0,700,-30),vec3(0,900,-30),100.),20.);
  d=smin(d,ell(p-vec3(0,985,-30),vec3(318,135,140)),50.);
  return d;
}
// Shoulders, chest and the slope up to the neck, for clothes to be cut from.
float body(vec3 p){
  float d=cap(p,vec3(-262,1008,-30),vec3(262,1008,-30),118.);
  d=smin(d,ell(p-vec3(0,1130,-10),vec3(395,300,175)),70.);
  d=smin(d,cap2(p,vec3(0,820,-35),vec3(0,1120,-35),108.,330.),90.);
  return d;
}

// Materials: 1-9 take the player's colour (grey), 10 and up have their own.
`;

const LIGHTING = /* glsl */ `
#define SKIN 100.
#ifndef HIDE
#define HIDE skin
#endif
bool own(float m){ return m>=10. && m<SKIN; }
vec2 scene(vec3 p){ return item(p); }
vec3 normalAt(vec3 p,float e){ vec2 k=vec2(1,-1);
  return normalize(k.xyy*scene(p+k.xyy*e).x+k.yyx*scene(p+k.yyx*e).x+k.yxy*scene(p+k.yxy*e).x+k.xxx*scene(p+k.xxx*e).x); }
vec3 skinNormal(vec3 p){ vec2 k=vec2(1,-1); float e=1.5;
  return normalize(k.xyy*skin(p+k.xyy*e)+k.yyx*skin(p+k.yyx*e)+k.yxy*skin(p+k.yxy*e)+k.xxx*skin(p+k.xxx*e)); }
float both(vec3 p){ return min(scene(p).x,skin(p)); }
const vec3 KEY=normalize(vec3(-.42,-.72,.62));

float occlusion(vec3 p,vec3 n){ float o=0., w=1.;
  for(int i=1;i<=5;i++){ float h=float(i*i)*3.4; o+=w*max(h-both(p+n*h),0.)/h; w*=.72; }
  return clamp(1.-o*.42,0.,1.); }
float shade(vec3 p,vec3 l,bool self){ float res=1., t=7.;
  for(int i=0;i<34;i++){ vec3 q=p+l*t; float h=self?both(q):scene(q).x;
    res=min(res,.5+.5*h/(.16*t+4.)); if(res<=0.||t>420.) break; t+=clamp(h*.8,5.,40.); }
  res=clamp(res,0.,1.); return res*res*(3.-2.*res); }
// A photo studio to reflect: a big soft light above on the left, a strip on the right.
float studio(vec3 r){ float up=-r.y;
  float v=.10+.28*smoothstep(-.6,.9,up);
  v+=1.1*smoothstep(.72,.93,dot(r,normalize(vec3(-.45,-.62,.62))));
  v+=.5*smoothstep(.8,.96,dot(r,normalize(vec3(.85,-.1,.45))));
  v+=.22*smoothstep(.75,.95,dot(r,normalize(vec3(-.2,.8,.5))));
  return v; }

vec3 lin(vec3 c){ return pow(c,vec3(2.2)); }
vec3 paint(float m){
  if(m<1.5) return vec3(.262);                 // cloth in the player's colour (grey 140)
  if(m<2.5) return vec3(.185);                 // a darker part of it: ribbing, linings
  if(m<3.5) return vec3(.36);                  // a lighter part
  if(m<10.5) return lin(vec3(1.,.70,.18));     // 10 gold
  if(m<11.5) return lin(vec3(.95,.94,.96));    // 11 white cotton
  if(m<12.5) return lin(vec3(.135,.12,.16));   // 12 black plastic
  if(m<13.5) return lin(vec3(.93,.29,.17));    // 13 coral
  if(m<14.5) return lin(vec3(.52,.27,.93));    // 14 purple
  if(m<15.5) return lin(vec3(.98,.42,.68));    // 15 pink
  if(m<16.5) return lin(vec3(.99,.80,.30));    // 16 yellow
  if(m<17.5) return lin(vec3(.22,.20,.27));    // 17 soft dark foam
  if(m<18.5) return lin(vec3(.90,.70,.52));    // 18 plaster
  if(m<19.5) return lin(vec3(.60,.12,.75));    // 19 jewel
  return lin(vec3(.80,.82,.88));               // 20 silver
}
bool metal(float m){ return (m>9.5&&m<10.5)||m>19.5; }
bool glossy(float m){ return (m>11.5&&m<13.5)||(m>18.5&&m<19.5)||(m>13.5&&m<14.5); }

vec3 light(vec3 p,vec3 n,float m,bool plain){
  vec3 v=vec3(0,0,1), base=plain?paint(1.):paint(m);
  float ao=occlusion(p,n), sh=shade(p+n*2.,KEY,true);
  float dif=clamp(dot(n,KEY)*.82+.18,0.,1.);
  float sky=.5-.5*n.y, fre=pow(1.-clamp(n.z,0.,1.),3.);
  vec3 c;
  if(metal(m)&&!plain){
    float e=studio(reflect(-v,n));
    vec3 dark=base*base*.35, hi=mix(base,vec3(1),.65);
    c=mix(dark,base*1.15,smoothstep(.05,.45,e)); c=mix(c,hi,smoothstep(.55,1.3,e)); c*=mix(.45,1.,ao)*mix(.7,1.,sh);
  } else {
    c=base*(dif*sh*.98+.20*sky*ao+.24*ao);
    vec3 h=normalize(KEY+v); float nh=max(dot(n,h),0.);
    bool g=glossy(m)&&!plain;
    c+=(g?.55:.018)*pow(nh,g?70.:9.)*sh;
    if(g) c+=.10*studio(reflect(-v,n))*ao;
    // The pink light behind the head, as in the painted art; grey parts just get brighter there.
    float rim=fre*smoothstep(-.1,.9,n.x)*ao;
    c+=(m<10.||plain)?vec3(.22*rim):vec3(.42,.12,.40)*rim*.6;
    c+=base*fre*.25*ao;
  }
  return c;
}

void main(){
  vec2 px=vec2(gl_FragCoord.x,uHeight-gl_FragCoord.y);
  vec2 g=px/uScale+uOrigin;
  vec3 p=vec3(g.x-513.,g.y,520.); outColour=vec4(0);
  bool shadowPass=uPass==2;
  bool hidden=uPass!=3; // the back of an item isn't hidden by the head
  float t=0.; vec2 hit=vec2(1e9,0); bool onSkin=false; bool found=false;
  for(int i=0;i<170;i++){
    vec3 q=vec3(p.xy,p.z-t);
    vec2 d=shadowPass?vec2(skin(q),SKIN):scene(q);
    if(hidden&&!shadowPass){ float s=HIDE(q); if(s<d.x) d=vec2(s,SKIN); }
    if(d.x<.35){ hit=d; found=true; break; }
    t+=max(d.x*.72,.3); if(t>1000.) break;
  }
  if(!found) return;
  vec3 q=vec3(p.xy,p.z-t);
  if(shadowPass){
    vec3 n=skinNormal(q);
    float s=shade(q+n*3.,normalize(vec3(-.18,-.7,.75)),false);
    float o=0., w=1.; for(int i=1;i<=5;i++){ float h=float(i*i)*4.; o+=w*max(h-scene(q+n*h).x,0.)/h; w*=.75; }
    float a=clamp(((1.-s)*.42+o*.24)*uShadow,0.,.62);
    outColour=vec4(vec3(.13,.03,.04)*a,a); return;
  }
  if(hit.y>=SKIN) return;
  bool mine=own(hit.y);
  if(uPass==1&&!mine) return;            // details: only what has its own colour
  bool plain=uPass!=1&&mine&&uPass!=4;   // the grey file is filled in under its details
  vec3 c=light(q,normalAt(q,1.1),hit.y,plain);
  c=pow(clamp(c,0.,1.),vec3(1./2.2));
  if(uPass==0||uPass==3) c=vec3(dot(c,vec3(.2126,.7152,.0722)));
  outColour=vec4(c,1);
}`;

const PASS = { front: 0, details: 1, shadow: 2, back: 3, painted: 4 };

function program(gl, item) {
  const make = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const p = gl.createProgram();
  gl.attachShader(
    p,
    make(gl.VERTEX_SHADER, "#version 300 es\nin vec2 a;void main(){gl_Position=vec4(a,0,1);}"),
  );
  gl.attachShader(p, make(gl.FRAGMENT_SHADER, COMMON + item + LIGHTING));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
}

/**
 * One file of an item as a canvas, the grid's width. `above` adds room over the grid. `sharp` is
 * how many samples across each pixel: 2 for finished art, less for a quick look.
 */
export function shoot(item, pass, { above = 0, sharp = 2, dark = 1 } = {}) {
  const w = GRID * sharp;
  const h = (GRID + above) * sharp;
  const canvas = new OffscreenCanvas(w, h);
  const gl = canvas.getContext("webgl2", { preserveDrawingBuffer: true, antialias: false });
  const prog = program(gl, item);
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const a = gl.getAttribLocation(prog, "a");
  gl.enableVertexAttribArray(a);
  gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
  const u = (n) => gl.getUniformLocation(prog, n);
  gl.uniform2f(u("uOrigin"), 0, -above);
  gl.uniform1f(u("uScale"), sharp);
  gl.uniform1f(u("uHeight"), h);
  gl.uniform1f(u("uShadow"), dark);
  gl.uniform1i(u("uPass"), PASS[pass]);
  gl.viewport(0, 0, w, h);
  gl.enable(gl.SCISSOR_TEST);
  // In strips, so a slow machine isn't cut off part way.
  for (let y = 0; y < h; y += 128) {
    gl.scissor(0, y, w, 128);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.finish();
  }
  const out = new OffscreenCanvas(GRID, GRID + above);
  const ctx = out.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(canvas, 0, 0, GRID, GRID + above);
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return out;
}
