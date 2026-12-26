// The Whizard creatures: every part of them, modelled as solids on one shared head so that
// everything fits. Same axes as studio.js: x from the middle, y down, z towards the viewer.
//
// A part is rendered twice at each pixel, on the creature and off it. Where the part itself shows,
// it's saved in grey (`front`, for the player's colour) or in its own colours (`details`). Where
// the creature's skin shows, only the difference is saved, as see-through black or white, so
// shadows, dimples and eyelids work on every skin colour.
import { COMMON } from "./studio.js";

/** The picture's window on the grid, and its size in pixels. */
export const WINDOW = { x: -88, y: -190, size: 1200 };
export const PIXELS = 768;
/** The emojis are never shown as big as an avatar can be. */
export const EMOJI_PIXELS = 512;

/**
 * Head shapes, and what sits where on each: half its width (`HW`), the eyes, how far what's on top
 * (`TOPY`) and at the sides (`SIDE`) moves, and how far hats move.
 */
export const SHAPES = {
  wide: `const float HW=334., TOPY=-6., SIDE=20., HATY=2.; const vec3 EYE=vec3(124.,446.,0.);
float headD(vec3 p){ return puff(p-vec3(0,470,0),vec3(334,246,244),2.35); }`,
  round: `const float HW=284., TOPY=12., SIDE=-30., HATY=6.; const vec3 EYE=vec3(108.,452.,0.);
float headD(vec3 p){ return puff(p-vec3(0,476,0),vec3(284,260,246),2.1); }`,
  square: `const float HW=272., TOPY=-34., SIDE=-42., HATY=-42.; const vec3 EYE=vec3(112.,446.,0.);
float headD(vec3 p){ return smin(box(p-vec3(0,468,0),vec3(272,246,190),92.),puff(p-vec3(0,468,40),vec3(236,214,182),2.6),40.); }`,
};

const KINDS = {
  whizzy: 0,
  bear: 1,
  cat: 2,
  bunny: 3,
  pup: 4,
  dragon: 5,
  unicorn: 6,
  martian: 7,
  elf: 8,
  ember: 9,
};

// The creature ---------------------------------------------------------------------------------
const BODY = /* glsl */ `
const float SKIN=50.;
// A cushion: an ellipsoid with fuller corners the higher n is.
float puff(vec3 p,vec3 r,float n){ vec3 a=abs(p)/r; float f=pow(pow(a.x,n)+pow(a.y,n)+pow(a.z,n),1./n); if(f<.05) return -min(r.x,min(r.y,r.z));
  vec3 g=pow(a/f,vec3(n-1.))/r; return (f-1.)/length(g); }
HEAD_SHAPE
float torso(vec3 p){ vec3 s=vec3(abs(p.x),p.yz);
  return smin(ell(p-vec3(0,892,-10),vec3(168,244,140)),cap2(s,vec3(124,806,-14),vec3(222,1010,16),50.,60.),22.); }
// Where the eyes are on the head, and which way it faces there; set at the start of main().
vec3 gEye,gX,gY,gN;
void findEyes(){ float z=400.; for(int i=0;i<60;i++) z-=headD(vec3(EYE.xy,z))*.8; gEye=vec3(EYE.xy,z); vec2 e=vec2(1,0);
  gN=normalize(vec3(headD(gEye+e.xyy)-headD(gEye-e.xyy),headD(gEye+e.yxy)-headD(gEye-e.yxy),headD(gEye+e.yyx)-headD(gEye-e.yyx))); gX=normalize(cross(vec3(0,1,0),gN)); gY=cross(gN,gX); }
vec3 catEar(vec3 s){ vec3 q=s-vec3(196,240,-10); q.xy=rot(.42)*q.xy; return q; }
vec3 bunnyEar(vec3 s){ vec3 q=s-vec3(118,130,-20); q.xy=rot(-.16)*q.xy; return q; }
vec3 elfEar(vec3 s){ vec3 q=s-vec3(300,455,-20); q.xy=rot(.42)*q.xy; return q; }
vec3 uniEar(vec3 s){ vec3 q=s-vec3(176,226,-10); q.xy=rot(.38)*q.xy; return q; }
float leaf(vec3 q,vec3 r){ return max(ell(q-vec3(r.x*.35,0,0),r),ell(q+vec3(r.x*.35,0,0),r)); }
vec2 creature(vec3 p){
  float d=smin(headD(p),torso(p),12.); p.y-=TOPY; vec3 s=vec3(abs(p.x),p.yz); if(KIND==8) s.x-=SIDE; if(KIND==4) s.x-=SIDE*smoothstep(240.,330.,p.y); vec2 own=vec2(1e4,0);
  if(KIND==1) { d=smin(d,ell(s-vec3(252,268,-20),vec3(78,78,44)),30.); }
  if(KIND==2){ vec3 q=catEar(s); d=smin(d,smax(ell(q,vec3(84,150,46)),q.y-60.,20.),24.); }
  if(KIND==3) d=smin(d,ell(bunnyEar(s),vec3(62,196,40)),26.);
  if(KIND==4){ float e=smin(cap2(s,vec3(206,270,10),vec3(306,330,20),40.,50.),cap2(s,vec3(306,330,20),vec3(334,486,30),50.,66.),40.); e=smax(e,abs(p.z-22.)-34.,26.); own=vec2(e,SKIN+1.); }
  if(KIND==5){ vec3 q=s-vec3(150,250,0); float h=clamp(-q.y/150.,0.,1.); q.x-=46.*h-52.*h*h; float r=mix(46.,9.,pow(h,.85));
    float c=smax(smax(length(q.xz)-r-3.*sin(q.y*.24),-q.y-150.,10.),q.y-60.,8.)*.8; own=vec2(c,22);
    for(int i=0;i<3&&!TUCKED;i++){ float k=float(i); vec3 w=p-vec3(0,214.+k*k*8.,30.+k*62.); own=pick(own,vec2(smax(ell(w,vec3(26.-k*4.,34.-k*7.,30)),0.,1.),SKIN+1.)); } }
  if(KIND==6){ vec3 q=uniEar(s); d=smin(d,smax(leaf(q,vec3(74,110,38)),q.y-60.,16.),18.); }
  if(KIND==6&&!TUCKED){
    vec3 n=p-vec3(0,230,70); n.yz=rot(.16)*n.yz; float h=clamp(-n.y/236.,0.,1.); float a=atan(n.x,n.z);
    float c=length(n.xz)-mix(42.,5.,h)-4.*sin(a+n.y*.15); own=vec2(smax(smax(c,-n.y-240.,6.),n.y-50.,6.)*.75,10); }
  if(KIND==7){ vec3 a=TUCKED?vec3(236,316,0):vec3(96,236,20), b=TUCKED?vec3(330,150,0):vec3(168,70,20); float st=cap(s,a,mix(a,b,.55)+vec3(-14,0,0),12.); st=smin(st,cap(s,mix(a,b,.55)+vec3(-14,0,0),b,11.),14.); d=smin(d,st,26.);
    own=vec2(length(s-b)-38.,24); }
  if(KIND==8){ vec3 q=elfEar(s); float e=cap2(q,vec3(-20,0,0),vec3(128,-30,-10),58.,10.); e=smax(e,abs(q.z)-24.,18.); d=smin(d,e,26.); }
  if(KIND==9&&!TUCKED){ float t=cap2(p,vec3(-8,256,0),vec3(-66,136,10),50.,13.); t=smin(t,cap2(p,vec3(8,256,0),vec3(-4,150,0),50.,30.),24.); t=smin(t,cap2(p,vec3(-4,150,0),vec3(46,56,0),30.,9.),26.); t=smin(t,cap2(p,vec3(22,256,0),vec3(112,166,0),44.,12.),20.); d=smin(d,t,26.); }
  return pick(vec2(d,SKIN),own); }
// Inner ears.
vec4 bodyDecal(vec3 p){ float h=headD(p); p.y-=TOPY; vec3 s=vec3(abs(p.x),p.yz); if(KIND==8) s.x-=SIDE; float e=0.;
  if(KIND==1) e=smoothstep(1.,.86,length((s.xy-vec2(256,264))/48.));
  if(KIND==2) e=smoothstep(1.,.86,length((catEar(s).xy-vec2(-4,6))/vec2(48,104)));
  if(KIND==3) e=smoothstep(1.,.86,length((bunnyEar(s).xy-vec2(0,10))/vec2(32,146)));
  if(KIND==6) e=smoothstep(1.,.86,length((uniEar(s).xy-vec2(0,10))/vec2(28,74)));
  if(KIND==8){ vec2 q=elfEar(s).xy; e=smoothstep(1.,.8,length((q-vec2(42,-7))/vec2(62,24))); }
  return vec4(1.,.55,.66,e*.85*step(0.,p.z)*smoothstep(4.,20.,h)); }
`;

/** The creature with no body, for the emojis. */
export const HEAD_ONLY = BODY.replace("smin(headD(p),torso(p),12.)", "headD(p)");

// What a part can change: nothing, unless it says otherwise.
const DEFAULTS = {
  part: "vec2 part(vec3 p){ return vec2(1e4,0); }",
  /** Cuts the mouth into the head. */
  cut: "vec2 cut(vec3 p,vec2 b){ return b; }",
  /** Flat colour on the skin. */
  decal: "vec4 decal(vec3 p){ return vec4(0); }",
};

const LIGHT = /* glsl */ `
layout(location=1) out vec4 outDetails;
bool gOn=true;
vec2 scene(vec3 p){ vec2 b=creature(p); if(!gOn) return b; return pick(cut(p,b),part(p)); }
vec3 nrm(vec3 p){ vec2 k=vec2(1,-1); float e=.9; return normalize(k.xyy*scene(p+k.xyy*e).x+k.yyx*scene(p+k.yyx*e).x+k.yxy*scene(p+k.yxy*e).x+k.xxx*scene(p+k.xxx*e).x); }
const vec3 KEY=normalize(vec3(-.45,-.72,.62));
float occ(vec3 p,vec3 n){ float o=0.,w=1.; for(int i=1;i<=5;i++){ float h=float(i*i)*3.4; o+=w*max(h-scene(p+n*h).x,0.)/h; w*=.72; } return clamp(1.-o*.4,0.,1.); }
float shd(vec3 p){ float r=1.,t=9.; for(int i=0;i<34;i++){ float h=scene(p+KEY*t).x; r=min(r,.5+.5*h/(.2*t+4.)); if(r<=0.||t>450.) break; t+=clamp(h*.8,6.,40.); } r=clamp(r,0.,1.); return r*r*(3.-2.*r); }
float studio(vec3 r){ float v=.1+.28*smoothstep(-.6,.9,-r.y); v+=1.1*smoothstep(.72,.93,dot(r,normalize(vec3(-.45,-.62,.62)))); v+=.5*smoothstep(.8,.96,dot(r,normalize(vec3(.85,-.1,.45)))); v+=.22*smoothstep(.75,.95,dot(r,normalize(vec3(-.2,.8,.5)))); return v; }
vec3 lin(vec3 c){ return pow(c,vec3(2.2)); }
const vec3 GREY=vec3(.262);
struct Look { vec3 c; float gloss,pw; bool metal,tint; float shine; };
Look look(float m,vec3 q){
  Look k=Look(GREY,.10,22.,false,false,0.); float side=sign(q.x);
  if(m<1.5) k.tint=true;
  else if(m<2.5){ k.tint=true; k.c=GREY*.42; }
  else if(m<3.5){ k.tint=true; k.c=GREY*1.7; }
  else if(m<4.5){ k.tint=true; k.c=GREY*.06; }
  else if(m<10.5){ k.c=lin(vec3(1.,.70,.10)); k.metal=true; }
  else if(m<11.5){ k.c=lin(vec3(1.,.985,.96)); k.gloss=.3; k.pw=60.; }
  else if(m<12.5){ k.c=lin(vec3(.13,.11,.18)); k.gloss=.5; k.pw=60.; }
  else if(m<13.5) k.c=lin(vec3(.24,.21,.31));
  else if(m<14.5){ k.c=lin(vec3(.45,.75,1.)); k.gloss=.5; k.pw=60.; }
  else if(m<15.5){ k.c=lin(vec3(.96,.34,.52)); k.gloss=.5; k.pw=60.; }
  else if(m<16.5){ k.c=lin(vec3(.17,.01,.07)); k.gloss=.03; }
  else if(m<17.5){ k.c=lin(vec3(1.,.27,.25)); k.gloss=.35; }
  else if(m<18.5){ k.c=lin(vec3(.16,.12,.26)); k.gloss=.9; k.pw=120.; }
  else if(m<19.5){ k.c=lin(vec3(.93,.16,.62)); k.gloss=.9; k.pw=90.; }
  else if(m<21.5){ // eyes: 20 with an iris in the player's colour, 21 all dark
    k.gloss=.36; k.pw=160.; vec2 g;
#ifdef GAZE
    // Emojis: a dark pupil of this size, looking the same way in both eyes.
    if(m<20.5){ g=vec2(q.x-side*EYE.x,q.y-EYE.y)-GAZE; k.c=lin(vec3(1.,.985,.97)); if(length(g)<PUPIL) k.c=lin(vec3(.07,.02,.09)); g*=40./PUPIL; } else
#endif
    if(m<20.5){ g=vec2((q.x-side*(EYE.x+1.))*1.1,q.y-EYE.y-2.); float r=length(g);
      k.c=lin(vec3(1.,.985,.97));
      if(r<49.){ k.tint=true; k.c=GREY*mix(.35,1.5,smoothstep(-40.,40.,g.y))*(r>44.?.35:1.); }
#ifdef SLIT
      if(length(vec2(max(abs(g.x)-0.,0.)*2.7+abs(g.y)*.2,g.y*.92))<34.){ k.tint=false; k.c=vec3(.006); }
#else
      if(r<28.){ k.tint=false; k.c=vec3(.006); }
#endif
    } else { g=vec2(q.x-side*EYE.x,q.y-EYE.y); k.c=mix(lin(vec3(.07,.02,.09)),lin(vec3(.26,.10,.34)),smoothstep(14.,56.,g.y)*.7); }
#ifdef STARRY
    { float a=atan(g.x,-g.y),w=3.14159/5.,mm=mod(a+w,2.*w)-w; vec2 v=length(g)*vec2(cos(mm),abs(sin(mm))); vec2 A=vec2(37,0),B=17.*vec2(cos(w),sin(w)); vec2 e=normalize(vec2(B.y-A.y,A.x-B.x)); if(dot(v-A,e)<0.) k.c=lin(vec3(1.,.82,.25)); }
#endif
#ifndef STARRY
    k.shine=smoothstep(1.,.86,length((g-vec2(-13,-23))/vec2(14,17)));
#endif
    k.shine=max(k.shine,.55*smoothstep(1.,.7,length((g-vec2(13,25))/vec2(7,6))));
  }
  else if(m<22.5) k.c=lin(vec3(1.,.92,.74));
  else if(m<23.5){ k.c=lin(vec3(.93,.29,.17)); k.gloss=.3; }
  else if(m<24.5){ k.c=lin(vec3(1.,.86,.30)); k.gloss=.5; k.pw=60.; k.shine=.12; }
  else if(m<25.5) k.c=lin(vec3(.42,.80,.42));
  else if(m<27.5&&m>26.5){ k.c=lin(vec3(1.,.55,.08)); k.gloss=.4; k.pw=50.; }
  else if(m<26.5){ k.c=lin(vec3(1.,.90,1.)); k.gloss=.2; }
  else if(m<28.5) k.c=lin(vec3(.86,.10,.13));
  else if(m<29.5) k.c=lin(vec3(.55,.10,.07));
  else { k.tint=true; if(m>SKIN+.5) k.c=GREY*.62; }
  return k; }
vec3 lit(vec3 q,vec3 n,Look k){
  vec3 v=vec3(0,0,1); float ao=occ(q,n), sh=shd(q+n*2.), dif=clamp(dot(n,KEY)*.72+.28,0.,1.); vec3 o,c=k.c;
  float nz=clamp(n.z,0.,1.), side=dot(n,KEY); vec3 H=normalize(KEY+v); float nh=max(dot(n,H),0.);
  if(k.tint){ // Soft glossy vinyl. The grey is a place on the colour's ramp: deep, plain, light.
    float g=.30+.34*smoothstep(-.55,1.,side)*mix(.35,1.,sh)-.055*clamp((q.y-470.)/250.,-1.3,1.3)-.03*q.x/300.;
    g*=mix(.55,1.,ao); g+=.15*pow(nh,6.)*mix(.4,1.,sh)+.10*pow(nh,70.)*sh;
    float rim=pow(1.-nz,2.3); g+=rim*mix(.35,1.,ao)*mix(.40,.66,smoothstep(-.3,.8,n.x+.35*n.y));
    g*=pow(c.g/GREY.g,1./2.2); g+=k.gloss>.3?k.gloss*.5*pow(nh,k.pw)*sh:0.; o=vec3(pow(clamp(g,.02,.94),2.2)); }
  else if(k.metal){ // Toy gold: amber in the shade, lemon in the light, no mirror.
    float g=smoothstep(-.6,1.,side)*mix(.4,1.,sh)*mix(.6,1.,ao); vec3 deep=lin(vec3(.93,.38,.02)), hi=lin(vec3(1.,.90,.32));
    o=mix(deep,c,smoothstep(.12,.55,g)); o=mix(o,hi,smoothstep(.55,1.,g)*.85); o+=.5*pow(nh,46.)*sh+lin(vec3(1.,.55,.35))*pow(1.-nz,3.)*.45*ao; }
  else { o=c*(dif*mix(.2,1.,sh)*1.0+(.20*(.5-.5*n.y)+.23)*ao);
    vec3 h=normalize(KEY+v); o+=k.gloss*pow(max(dot(n,h),0.),k.pw)*sh; if(k.gloss>.4) o+=.10*studio(reflect(-v,n))*ao;
    float f=pow(1.-clamp(n.z,0.,1.),2.6); o+=mix(c,vec3(1),.25)*f*ao*(.5*smoothstep(-.4,.8,n.x)+.3*smoothstep(.2,-.9,n.x)); }
  return clamp(mix(o,vec3(1),k.shine),0.,1.); }
bool march(vec2 g,out vec3 q,out float m){ float t=0.; vec3 p=vec3(g.x-512.,g.y,470.); vec2 d;
  for(int i=0;i<220;i++){ d=scene(vec3(p.xy,p.z-t)); if(d.x<.25){ q=vec3(p.xy,p.z-t); m=d.y; return true; } t+=max(d.x*.6,.25); if(t>860.) break; } return false; }
vec3 gam(vec3 c){ return pow(c,vec3(1./2.2)); }
void main(){
  vec2 px=vec2(gl_FragCoord.x,uHeight-gl_FragCoord.y), g=px/uScale+uOrigin; outColour=vec4(0); outDetails=vec4(0); findEyes();
  vec3 q; float m; if(!march(g,q,m)) return; bool skin=m>=SKIN;
  if(uPass==0){  // the creature itself
    Look k=look(m,q); vec3 n=nrm(q);
    if(skin){ vec3 c=lit(q,n,k); outColour=vec4(gam(c),1); vec4 e=bodyDecal(q); if(e.a>0.) outDetails=vec4(gam(min(lin(e.rgb)*c.g/GREY.g,1.)),e.a); }
    else { vec3 c=gam(lit(q,n,k)); outColour=vec4(vec3(dot(c,vec3(.3333))),1); outDetails=vec4(c,1); }
    return; }
  if(!skin){ Look k=look(m,q); vec3 c=gam(lit(q,nrm(q),k)); outColour=vec4(vec3(dot(c,vec3(.3333))),1); if(!k.tint||k.shine>.1) outDetails=vec4(c,1); return; }
  Look k=look(SKIN,q); float a=lit(q,nrm(q),k).g; vec4 e=decal(q);
  vec3 q0; float m0; gOn=false; if(!march(g,q0,m0)||m0<SKIN) return; float b=lit(q0,nrm(q0),k).g;
  if(e.a>0.){ outDetails=vec4(gam(min(lin(e.rgb)*b/GREY.g,1.)),e.a); return; }
  float ga=gam(vec3(a)).g, gb=gam(vec3(b)).g;
  if(ga<gb-.008) outDetails=vec4(0,0,0,clamp(1.-ga/gb,0.,1.)*CAST); else if(ga>gb+.008) outDetails=vec4(1,1,1,clamp((ga-gb)/(1.-gb),0.,1.)*.8);
}`;

// Parts ----------------------------------------------------------------------------------------
const part = (body, setup = "") =>
  `${setup}\nvec2 part(vec3 p){ vec3 s=vec3(abs(p.x),p.yz); ${body} }`;

// Eyes are lenses lying on the head.
export const EYE_FRAME = `vec3 onEye(vec3 p){ vec3 e=vec3(abs(p.x),p.yz)-gEye; return vec3(dot(e,gX),dot(e,gY),dot(e,gN)); }`;
const EYEBALL = `${EYE_FRAME} float ball(vec3 p){ return ell(onEye(p),vec3(61,67,28)); }`;
const BUTTON = `${EYE_FRAME} float button(vec3 p){ return ell(onEye(p),vec3(43,56,17)); }`;
const JOY = `float joy(vec3 p){ vec2 w=vec2(abs(abs(p.x)-EYE.x),p.y-EYE.y-8.); float l=abs(length(w-vec2(0,20))-46.); if(w.y>4.) l=length(vec2(w.x-44.,w.y-4.)); return p.z>0.?length(vec2(l,headD(p)-1.))-9.:1e3; }`;
const eyes = {
  button: part("return vec2(button(p),21);", BUTTON),
  big: part("return vec2(ball(p),20);", EYEBALL),
  slit: part("return vec2(ball(p),20);", `#define SLIT\n${EYEBALL}`),
  starry: part("return vec2(button(p),21);", `#define STARRY\n${BUTTON}`),
  sleepy: part(
    // Lids, in the creature's own skin, over the top half of the eye.
    "float b=ball(p); vec3 e=vec3(s.x-EYE.x,p.y-EYE.y,0); float lid=smax(b-6.,e.y+6.-e.x*.10,5.); return pick(vec2(b,20),vec2(lid,SKIN));",
    EYEBALL,
  ),
  joy: part("return vec2(joy(p),12);", JOY),
  wink: part("return p.x>0.?vec2(joy(p),12):vec2(button(p),21);", `${JOY}\n${BUTTON}`),
};

const brow = (thick, long, curve, tilt) =>
  part(
    `vec2 b=vec2(s.x-EYE.x-6.,p.y-EYE.y+116.); b.y-=b.x*b.x*${curve}; b.y+=b.x*(${tilt}); float l=length(vec2(max(abs(b.x)-${long},0.),b.y))-${thick}; return p.z>0.?vec2(smax(abs(headD(p)-2.)-6.,l,5.),2):vec2(1e4,0);`,
  );
const brows = {
  soft: brow("6.5", "25.", ".011", ".10"),
  bold: brow("13.", "34.", ".005", "0."),
  brave: brow("10.", "34.", ".002", ".30"),
  worried: brow("8.", "28.", ".006", "-.34"),
  raised: part(
    `vec2 b=vec2(s.x-EYE.x-6.,p.y-EYE.y+(p.x>0.?134.:104.)); b.y-=b.x*b.x*(p.x>0.?.009:.003); float l=length(vec2(max(abs(b.x)-28.,0.),b.y))-8.5; return p.z>0.?vec2(smax(abs(headD(p)-2.)-6.,l,5.),2):vec2(1e4,0);`,
  ),
};

/**
 * An open mouth: `shape` is its outline on the face (less than 0 inside), `teeth` the outline of
 * its teeth, `tongue` where the tongue's middle is.
 */
export const openMouth = (shape, { teeth, tongue } = {}) => `
float shape(vec2 p){ ${shape} }
vec2 cut(vec3 p,vec2 b){ if(p.z<0.) return b; float h=headD(p), m=shape(p.xy+vec2(0,MY)), c=max(m,-(h+64.)); return vec2(smax(b.x,-c,9.),(m<3.&&h<-4.)?16.:b.y); }
vec2 part(vec3 p){ if(p.z<0.) return vec2(1e4,0); float h=headD(p); p.y+=MY; float m=shape(p.xy); vec2 r=vec2(1e4,0);
  ${tongue ? `r=pick(r,vec2(smax(ell(vec3(p.xy-vec2(${tongue}),h+56.),vec3(66,46,50)),max(m+3.,h+20.),8.),17));` : ""}
  ${teeth ? `r=pick(r,vec2(smax(abs(h+17.)-9.,max(m+1.,${teeth}),6.),11));` : ""}
  return r; }`;
export const smileShape = (half, depth, curve = ".0021") =>
  `float u=p.x/${half}, bot=596.+${depth}*sqrt(max(0.,1.-u*u))-20.*u*u, top=598.-p.x*p.x*${curve}; return max(max(top-p.y,(p.y-bot)*.75),abs(p.x)-${half});`;
const TOP = "(598.-p.x*p.x*.0021)";
/** A closed mouth: a groove along `line`, the distance to it on the face. */
export const shutMouth = (line, extra = "return vec2(1e4,0);") => `
float line(vec2 p){ float ax=abs(p.x); ${line} }
vec2 cut(vec3 p,vec2 b){ if(p.z<0.) return b; float h=headD(p), l=line(p.xy+vec2(0,MY)); return vec2(smax(b.x,-(length(vec2(l,h*.7))-7.),5.),(l<7.5&&h<1.&&h>-20.)?16.:b.y); }
vec2 part(vec3 p){ if(p.z<0.) return vec2(1e4,0); float h=headD(p); p.y+=MY; ${extra} }`;
const ARC =
  "float R=92.; vec2 q=p-vec2(0,540); float a=atan(q.x,q.y); float w=.72; return abs(a)<w?abs(length(q)-R):length(vec2(ax,p.y)-vec2(sin(w)*R,540.+cos(w)*R));";
/** Mouths are drawn round a line at 598; this puts it where the face has it. */
const MOUTHS_UP = 46;
const mouths = {
  grin: openMouth(smileShape("122.", "112.", ".0019"), {
    teeth: "length(vec2(p.x*.42,min(p.y-590.,0.)+max(p.y-590.,0.)*.95))-30.",
    tongue: "0,700",
  }),
  smile: shutMouth(ARC),
  cheer: openMouth(smileShape("98.", "102."), { tongue: "0,690" }),
  gappy: openMouth(smileShape("98.", "84."), {
    teeth: "max(abs(abs(p.x)-52.)-17.,p.y-628.)",
    tongue: "0,686",
  }),
  fangs: openMouth(smileShape("104.", "80."), {
    teeth: `(p.y-${TOP}-14.-40.*max(0.,1.-abs(abs(p.x)-62.)/19.))*.5`,
    tongue: "0,684",
  }),
  cheese: openMouth(
    "float y=p.y-(618.-p.x*p.x*.0024); return length(max(vec2(abs(p.x)-78.,abs(y)-10.),0.))-22.;",
    { teeth: "-min(abs(p.x),abs(abs(p.x)-44.))+2.2" },
  ),
  smirk: openMouth(
    "vec2 q=p-vec2(14,612); q=rot(-.12)*q; return max(length(q*vec2(1.,1.25)+vec2(0,14))-66.,-(q.y-(-4.-q.x*q.x*.0016)));",
    { teeth: "p.y-(616.-p.x*.12)", tongue: "14,676" },
  ),
  wow: openMouth("vec2 q=p-vec2(0,616); return length(q*vec2(1.,.9))-36.;", { tongue: "0,664" }),
  kitty: shutMouth(
    "float c=abs(length(vec2(ax-26.,p.y-588.))-27.); return p.y>588.?c:length(vec2(abs(ax-26.)-27.,p.y-588.));",
    "return vec2(ell(vec3(p.x,p.y-556.,h-8.),vec3(24,17,16)),15);",
  ),
  cheeky: shutMouth(
    ARC,
    "vec3 q=vec3(p.x-26.,p.y-646.,h-2.); q.xy=rot(.14)*q.xy; float t=ell(q,vec3(30,40,17)); t=smax(t,-(length(vec2(q.x,q.z-20.))-5.),5.); t=smax(t,622.-p.y,4.); return vec2(t,17);",
  ),
  hmm: shutMouth("float x=clamp(p.x,-46.,46.); return length(p-vec2(x,606.-x*.16+5.*sin(x*.09)));"),
};

const decal = (body) =>
  `vec4 decal(vec3 p){ vec3 s=vec3(abs(p.x),p.yz); if(p.z<0.) return vec4(0); ${body} }`;
export const STAR = `float star(vec2 v,float r,float turn){ float a=atan(v.x,-v.y)+turn,k=3.14159/5.,m=mod(a+k,2.*k)-k; vec2 w=length(v)*vec2(cos(m),abs(sin(m))); vec2 A=vec2(r,0),B=r*.48*vec2(cos(k),sin(k)); return dot(w-A,normalize(vec2(B.y-A.y,A.x-B.x))); }`;
const cheeks = {
  blush: decal(
    "float b=smoothstep(1.,.62,length((s.xy-vec2(HW*.67,526))/vec2(41,33))); return vec4(1.,.30,.62,b*.82);",
  ),
  freckles: decal(
    "vec2 f=vec2(abs(s.x-HW*.66),p.y-522.); float d=min(length(f-vec2(0,-10))-6.,min(length(f-vec2(25,6))-6.,length(f-vec2(5,18))-5.)); return vec4(.12,.03,.10,.5*smoothstep(1.,-1.,d));",
  ),
  stars: `${STAR}\n${decal("float d=star(s.xy-vec2(HW*.67,524),27.,.2); return vec4(1.,.80,.25,smoothstep(1.,-1.,d));")}`,
};

const patterns = {
  belly: decal(
    "float f=smoothstep(1.,.62,length((p.xy-vec2(0,590))/vec2(200,112))), b=smoothstep(1.,.92,length((p.xy-vec2(0,915))/vec2(112,150))); return vec4(1.,.97,.93,.40*max(f*step(p.y,712.),b*step(712.,p.y)));",
  ),
  spots: decal(
    `float d=1e3; ${[
      [-168, 318, 34],
      [-96, 262, 20],
      [186, 330, 26],
      [118, 270, 36],
      [-244, 440, 20],
      [252, 446, 24],
      [-108, 900, 26],
      [96, 960, 32],
      [-60, 990, 22],
    ]
      .map(([x, y, r]) => `d=min(d,length(p.xy-vec2(${x},${y}))-${r}.);`)
      .join(" ")} return vec4(.10,.02,.22,.26*smoothstep(1.,-1.,d));`,
  ),
  stripes: decal(
    "float d=1e3; for(int i=0;i<3;i++){ float k=float(i)-1.; float x=k*62.; d=min(d,abs(p.x-x-k*(p.y-250.)*.12)-15.*smoothstep(322.-abs(k)*18.,230.,p.y)); if(p.y>330.) d=1e3; } vec2 c=vec2(s.x-HW+14.,p.y+24.); d=min(d,max(abs(abs(c.y-500.+c.x*.3)-26.)-9.*smoothstep(-64.,10.,c.x),-c.x-64.)); if(p.y>720.) d=max(abs(mod(p.y-(s.x*.25),64.)-32.)-11.*smoothstep(40.,130.,s.x),40.-s.x); return vec4(.10,.02,.22,.30*smoothstep(1.,-1.,d));",
  ),
  moon: decal(
    "vec2 q=p.xy-vec2(0,296); float d=max(length(q)-34.,-(length(q-vec2(15,-8))-29.)); return vec4(1.,.86,.40,.95*smoothstep(1.,-1.,d));",
  ),
};

/** Arms of glasses, back along the head. */
const arms = (mat) =>
  `r=pick(r,vec2(cap(s,vec3(EYE.x+88.,EYE.y-8.,LENS-(EYE.x+28.)*SLOPE),vec3(HW+4.,EYE.y-18.,50),6.),${mat}));`;
const FRONT = "float SLOPE=gN.x/gN.z, LENS=gEye.z+EYE.x*0.+(EYE.x-60.)*SLOPE+24.;";
const FRAME = `${FRONT} vec3 q=vec3(s.x-EYE.x,p.y-EYE.y,p.z-LENS+(s.x-60.)*SLOPE);`;
const BRIDGE = (mat) =>
  `float bw=max(EYE.x-86.,20.); vec3 bb=vec3(s.x,p.y-EYE.y+8.,p.z-LENS-14.); if(bb.y<4.) r=pick(r,vec2(length(vec2(length(bb.xy)-bw,bb.z))-7.,${mat}));`;
export const glasses = {
  round: part(
    `vec2 r; ${FRAME} r=vec2(torusZ(q,86.,8.)*.9,10); ${BRIDGE("10")} ${arms("10")} return r;`,
  ),
  square: part(
    `vec2 r; ${FRAME} vec2 b=abs(q.xy)-vec2(58,44); float f=abs(length(max(b,0.))+min(max(b.x,b.y),0.)-32.); r=vec2(length(vec2(max(f-6.,0.),max(abs(q.z)-7.,0.)))-5.,12); ${BRIDGE("12")} ${arms("12")} return r;`,
  ),
  shades: part(
    `vec2 r; ${FRAME} vec2 b=abs(q.xy+vec2(0,-2))-vec2(56,34); float f=length(max(b,0.))+min(max(b.x,b.y),0.)-38.; r=vec2(smax(f,abs(q.z)-10.,8.)*.9,18); ${BRIDGE("12")} ${arms("12")} return r;`,
  ),
  hearts: part(
    `vec2 r; ${FRAME} vec2 v=vec2(abs(q.x),-(q.y-14.)); v=v/134.+vec2(0,.50); float f=(v.x+v.y>1.?length(v-vec2(.25,.75))-.35355:min(length(v-vec2(0,1)),length(v-.5*max(v.x+v.y,0.)))*sign(v.x-v.y))*134.; r=vec2(smax(abs(f-2.)-10.,abs(q.z)-9.,8.)*.85,15); ${BRIDGE("15")} ${arms("15")} return r;`,
  ),
  monocle: part(
    `vec2 r; ${FRONT} vec3 q=vec3(p.x-EYE.x,p.y-EYE.y,p.z-LENS+(p.x-60.)*SLOPE); r=vec2(torusZ(q,84.,9.)*.9,10); float y=clamp((p.y-EYE.y-66.)/190.,0.,1.); vec3 c=vec3(p.x-(EYE.x+66.+60.*sin(y*3.14159*.6)),p.y,headD(p)-8.); if(p.z>0.&&p.y>EYE.y+62.&&p.y<EYE.y+246.){ float bead=length(vec3(c.x,mod(p.y,17.)-8.5,c.z))-7.; r=pick(r,vec2(bead*.7,10)); } return r;`,
  ),
};

const CLASP =
  "r=pick(r,vec2(ell(p-vec3(0,868,166),vec3(31,31,18)),10)); r=pick(r,vec2(ell(p-vec3(0,868,180),vec3(18,18,13)),19));";
const DRAPE = `float drape(vec3 p){ float c=smin(ell(p-vec3(0,1040,-30),vec3(324,262,190)),ell(p-vec3(0,842,-20),vec3(204,56,170)),46.); return c+5.*sin(atan(p.x,p.z+30.)*17.)*smoothstep(860.,980.,p.y); }`;
const CAPE = `float c=drape(p), gap=(26.+max(0.,p.y-862.)*.72)-s.x; c=smax(c,p.z>0.?gap*.8:-1e3,14.); vec2 r=vec2(c,1); if(p.z>0.) r=pick(r,vec2(length(vec2(max(c,-2.),gap*.8))-9.,10)); ${CLASP}`;
const outfits = {
  cape: part(`${CAPE} return r;`, DRAPE),
  // A cape with a tall collar standing up behind the head.
  collar: part(
    `${CAPE} float y=clamp((860.-p.y)/250.,0.,1.); float rad=length((p.xz-vec2(0,-20))*vec2(1.,1.15)); float w=abs(rad-(196.+190.*y*y+20.*y))-9.; float a=atan(s.x,p.z+20.); float tip=628.+max(0.,a-1.75)*150.+max(0.,1.75-a)*210.; float k=smax(w*.62,max(tip-p.y,p.y-880.)*.8,8.); r=pick(r,vec2(k,rad<196.+190.*y*y+20.*y?2.:1.)); return r;`,
    DRAPE,
  ),
  robe: part(
    `float c=min(drape(p),torso(p+vec3(0,UP,0))-12.); c=smax(c,796.-p.y,8.); vec2 r=vec2(c,1); if(p.z>0.){ float x=abs(p.x)-13.; float v=max(x,845.-p.y); r=pick(r,vec2(smax(abs(c)-5.,v,4.),10));
    float d=star(vec2(s.x-116.,p.y-944.),30.,.3); d=min(d,star(vec2(s.x-204.,p.y-1000.),20.,.9)); d=min(d,star(vec2(s.x-72.,p.y-1006.),17.,.1)); r=pick(r,vec2(smax(abs(c)-5.,d,4.),10)); }
    float t=length(vec2(length(p.xz*vec2(1.,1.12)-vec2(0,-12))-150.,(p.y-826.-p.z*.10)*.72))-25.; r=pick(r,vec2(t,2)); return r;`,
    `${DRAPE}\n${STAR}`,
  ),
  scarf: part(
    `float a=atan(p.x,p.z+12.); float R=length((p.xz+vec2(0,12))*vec2(1.,1.1)); float t=length(vec2(R-150.,(p.y-812.-p.z*.12)*.66))-40.; t-=3.*sin(p.y*.10+a*3.); float band=step(.5,fract(a*2.23+.2)); vec2 r=vec2(t*.85,band>.5?1.:11.);
    vec3 q=p-vec3(92,930,168); q.xy=rot(-.10)*q.xy; q.z+=(q.y+60.)*-.02; float e=box(q,vec3(48,104,17),15.); float fr=q.y>84.?abs(mod(q.x+6.,12.)-6.)-4.:-1e3; e=max(e,fr); r=pick(r,vec2(e,step(.5,fract(q.y/70.))>.5?1.:11.)); return r;`,
  ),
  // The mascot's own shirt.
  tee: part(
    `float t=torso(p+vec3(0,UP,0))-9.; vec2 r=vec2(t,1); if(p.z>0.){ vec2 q=vec2(s.x,p.y-952.); float w=min(length(q-vec2(74.,-50.)-(vec2(-28.,100.))*clamp(dot(q-vec2(74.,-50.),vec2(-28.,100.))/10784.,0.,1.)),length(q-vec2(46.,50.)-(vec2(-46.,-78.))*clamp(dot(q-vec2(46.,50.),vec2(-46.,-78.))/8200.,0.,1.)))-15.; r=pick(r,vec2(smax(abs(t)-13.,w,9.),26)); } return r;`,
  ),
  bowtie: part(
    `vec3 q=p-vec3(0,806,146); float ax=abs(q.x); float w=ell(vec3(ax-72.,q.y,q.z),vec3(70,28.+ax*.34,28.)); w-=3.*sin(atan(q.y,ax+6.)*13.)*smoothstep(0.,40.,ax); vec2 r=vec2(w*.9,1); return pick(r,vec2(ell(q-vec3(0,0,10),vec3(26,30,26)),2));`,
  ),
  // Nigerian clothes. The agbada: a wide Yoruba robe, embroidered round the neck, over a shirt.
  agbada: part(
    `float c=smin(ell(p-vec3(0,1080,-30),vec3(392,300,200)),ell(p-vec3(0,846,-20),vec3(226,62,172)),50.); c+=7.*sin(s.x*.085+p.y*.030)*smoothstep(150.,240.,s.x)*smoothstep(840.,900.,p.y); vec2 r=vec2(c,1);
    if(p.z>0.){ vec2 q=vec2(s.x,p.y); float k=smin(length(q-vec2(0,790))-92.,length(vec2(q.x,max(q.y-912.,0.)))-22.,30.);
      if(k<0.) r.y=3.; float g=min(abs(k-8.)-7.,abs(k-31.)-4.); if(p.x<0.){ float l=length(q-vec2(122,950)), a=atan(q.x-122.,q.y-950.); g=min(g,max(abs(mod(l+a*3.183,20.)-10.)-4.5,l-54.)); } else { vec2 o=q-vec2(122,900); float u=abs(mod(o.x+17.,34.)-17.); g=min(g,max(u-13.*clamp(1.-o.y/108.,0.,1.),max(abs(o.x)-50.,abs(o.y-54.)-54.))); g=min(g,max(abs(o.y+9.)-4.,abs(o.x)-54.)); }
      vec2 d=q-vec2(0,1000); float e=abs(d.x)+abs(d.y); g=min(g,min(abs(e-34.)-5.,e-13.)); 
      r=pick(r,vec2(smax(abs(c)-5.,g,4.)*.8,10)); } return r;`,
  ),
  // The isiagu: an Igbo shirt with lions' heads on it, and gold buttons on a chain.
  isiagu: part(
    `float t=torso(p+vec3(0,UP,0))-10.; vec2 r=vec2(t,1); float n=smax(abs(length(p.xz*vec2(1.,1.1)-vec2(0,-10))-138.)-9.,abs(p.y-816.-p.z*.10)-26.,8.); r=pick(r,vec2(n*.9,2)); 
    if(p.z>0.){ float w=smax(abs(t)-5.,s.x-21.,4.); r=pick(r,vec2(w,2)); for(int i=0;i<3;i++){ float y=884.+float(i)*62.; r=pick(r,vec2(ell(vec3(p.x,p.y-y,t-6.),vec3(13,13,10)),10));
        vec2 h=vec2(p.x,p.y-y-31.); float sag=26.*(1.-h.y*h.y/961.); if(i<2) r=pick(r,vec2(max(length(vec2(abs(p.x-sag)-0.,t-9.))-4.6-1.6*sin(p.y*.55),abs(h.y)-31.)*.7,10)); }
      vec2 c=vec2(92,908); if(length(s.xy-vec2(126,1016))<length(s.xy-c)) c=vec2(126,1016);
      vec2 q=(s.xy-c)*vec2(sign(p.x),1.); float l=length(q), a=atan(q.x,q.y); vec3 f=vec3(q,t); vec2 e=vec2(abs(q.x),q.y);
      r=pick(r,vec2(smax(l-44.-3.5*cos(a*13.),abs(t-1.)-9.,7.)*.8,27)); r=pick(r,vec2(ell(vec3(e.x-20.,q.y+27.,t-9.),vec3(11,11,9)),10)); r=pick(r,vec2(ell(f-vec3(0,-2,9),vec3(29,28,13)),24));
      r=pick(r,vec2(ell(vec3(e.x-8.,q.y-13.,t-19.),vec3(12,10,8)),11)); r=pick(r,vec2(ell(vec3(q.x,q.y-3.,t-25.),vec3(8,6,6)),12)); r=pick(r,vec2(ell(vec3(e.x-12.,q.y+9.,t-20.),vec3(4,5.5,4)),12)); } return r;`,
  ),
  // Ankara: a wax print of flowers and diamonds, on the player's colour.
  ankara: part(
    `vec3 z=p+vec3(0,UP,0); float t=torso(z)-10.; t=smin(t,cap2(vec3(s.x,z.yz),vec3(150,826,-10),vec3(236,930,10),62.,74.),20.); vec2 r=vec2(t,1); vec2 q=vec2(p.x,p.y-936.); float row=floor(q.y/62.+.5); q.y-=row*62.; q.x=mod(q.x+(mod(row,2.)>.5?62.:0.)+62.,124.)-62.;
    float l=length(q), a=atan(q.x,q.y), f=l-31.-7.*cos(a*8.); r.y=l<9.?12.:l<18.?24.:f<-7.?11.:f<0.?12.:1.; vec2 d=abs(vec2(abs(q.x)-62.,q.y)); float e=d.x+d.y*1.3; if(e<21.) r.y=e<9.?11.:27.;
    float n=length(vec2(length(p.xz*vec2(1.,1.1)-vec2(0,-10))-146.,(p.y-806.-p.z*.12)*.8))-17.; return pick(r,vec2(n,2));`,
  ),
  // Strings of coral beads over a wrapper, as worn at Edo weddings.
  coral: part(
    `vec3 z=p+vec3(0,UP,0); float t=torso(z); vec2 r=vec2(1e4,0); float w=smax(t-11.,(994.+s.x*s.x*.0003-p.y)*.8,8.); r=vec2(w,1); r=pick(r,vec2(length(vec2(t-10.,p.y-1002.-s.x*s.x*.0003))-9.,10));
    vec3 c=vec3(p.x,(p.y-776.)*.92,p.z*.35); float l=length(c), a=atan(p.x,p.z>0.?c.y:-c.y); for(int i=0;i<6;i++){ float R=74.+float(i)*25., k=floor(6.28318*R/23.), u=(fract(a*k/6.28318)-.5)*6.28318*R/k; r=pick(r,vec2((length(vec3(l-R,u,t-7.))-12.6)*.75,(i==2&&mod(floor(a*k/6.28318),4.)<.5)?10.:23.)); } return r;`,
  ),
  // A Hausa kaftan, embroidered down the front.
  kaftan: part(
    `float t=torso(p+vec3(0,UP,0))-10.; vec2 r=vec2(t,1); float n=smax(abs(length(p.xz*vec2(1.,1.1)-vec2(0,-10))-138.)-9.,abs(p.y-816.-p.z*.10)-24.,8.); r=pick(r,vec2(n*.9,1));
    if(p.z>0.){ float y=p.y-830., b=max(s.x-72.,y-184.), u=mod(y,44.)-22.; b=max(b,(s.x+y-184.-32.)*.75); float g=abs(b+5.)-4.; g=min(g,max(abs(s.x-10.)-3.,y-150.)); float e=abs(s.x-39.)+abs(u); g=min(g,max(min(abs(e-20.)-4.,e-8.),b+14.)); r=pick(r,vec2(smax(abs(t)-4.5,g,3.)*.9,11)); r=pick(r,vec2(length(vec2(n,p.y-798.-p.z*.10))-5.,11)); } return r;`,
  ),
};

const hats = {
  wizard: part(
    `vec3 q=p-vec3(0,262,-14); q.yz=rot(-.16)*q.yz; q.xy=rot(.07)*q.xy;
  float brim=smax(length(q.xz*vec2(1.,1.08))-(338.+10.*sin(atan(q.x,q.z)*3.)),abs(q.y+q.x*q.x*.00022-14.*sin(atan(q.z,q.x)*2.+.6))-13.,12.);
  float h=clamp(-q.y/400.,0.,1.); vec3 c=q; c.x-=150.*h*h*h; c.x+=16.*sin(h*8.);
  float r=mix(232.,16.,pow(h,.78)); float cone=(length(c.xz*vec2(1.,1.05))-r-7.*sin(h*26.)*smoothstep(.1,.5,h))*.72; cone=smax(cone,q.y-6.,10.); cone=smax(cone,-q.y-404.,20.);
  vec2 res=vec2(smin(brim,cone,34.)-3.*noise(q*.02),1);
  res=pick(res,vec2((length(vec2(max(abs(cone)-6.,0.),max(abs(q.y+46.)-24.,0.)))-7.)*.8,2));
  vec2 b=q.xy-vec2(0,-46); if(q.z>0.){ res=pick(res,vec2(max(abs(max(abs(b.x)-34.,abs(b.y)-32.))-7.,abs(q.z-r*.98-10.)-14.)-2.,10));
    float d=min(min(star(q.xy-vec2(-96,-138),30.,0.),star(q.xy-vec2(74,-176),24.,.35)),min(star(q.xy-vec2(-6,-246),20.,.7),star(q.xy-vec2(-150,-84),15.,1.))); res=pick(res,vec2(smax(abs(cone)-5.,d,4.),10)); }
  return res;`,
    // The head stops at the brim, so it can't come up through it.
    `${STAR}\nvec2 cut(vec3 p,vec2 b){ if(headD(p)>10.) return b; vec3 q=p-vec3(0,262.+HATY,-14); q.yz=rot(-.16)*q.yz; q.xy=rot(.07)*q.xy; return vec2(max(b.x,-q.y),b.y); }`,
  ),
  crown: part(
    `p.xy=rot(.09)*(p.xy-vec2(0,200))+vec2(0,200); p.y-=62.+p.z*.05; float a=atan(p.x,p.z), rad=length(p.xz), fl=208.+(150.-p.y)*.22, n=2.5, k=mod(a*n/3.14159+.5,1.)-.5;
  float topY=112.-116.*pow(1.-abs(k)*2.,1.25); vec2 r=vec2(smax(abs(rad-fl)-16.,max(p.y-192.,(topY-p.y)*.55),20.),10);
  float at=floor(a*n/3.14159+.5)*3.14159/n; r=pick(r,vec2(length(p-vec3(sin(at)*(fl+2.),-12.,cos(at)*(fl+2.)))-27.,10));
  r=pick(r,vec2(smax(abs(rad-fl-4.)-20.,abs(p.y-172.)-26.,16.),10));
  vec3 j=p-vec3(sin(at)*(fl+12.),88.,cos(at)*(fl+12.)); return pick(r,vec2(((abs(j.x)*.8+abs(j.y)*.62+abs(j.z))-26.)*.7,19));`,
  ),
  fila: part(
    `float lean=smoothstep(250.,40.,p.y); vec3 q=p; q.x-=64.*lean*lean; q.y+=q.x*.10*lean; float w=mix(258.,206.,smoothstep(290.,60.,p.y));
  float d=smax(length(q.xz*vec2(1.,1.06))-w,abs(q.y-168.)-128.,54.); d=smin(d,ell(p-vec3(168,124,30),vec3(112,64,112)),54.); d-=5.*sin(q.y*.05+q.x*.03)*smoothstep(240.,120.,p.y);
  vec2 r=vec2(d,1); float y=p.y-262.+p.z*.03, a=atan(p.x,p.z); float zig=abs(mod(a*9.,2.)-1.)*26.-13.; r=pick(r,vec2(length(vec2(d,(y-zig)*.62))-4.5,10)); r=pick(r,vec2(length(vec2(d,y-28.))-5.,10)); return r;`,
  ),
  beanie: part(
    `float a=atan(p.x,p.z); float sh=headD(p)-13.; sh=smin(sh,ell(p-vec3(0,214,-10),vec3(120,60,100)),70.); sh-=4.*abs(sin(a*15.))*smoothstep(60.,190.,p.y);
  float dome=smax(sh,p.y-300.,10.); float y=p.y-296.+p.z*.03; float cuff=smax(abs(headD(p)-8.)-14.,abs(y)-38.,16.)-3.4*abs(sin(a*21.)); vec2 r=pick(vec2(dome*.85,1),vec2(cuff*.85,1));
  vec3 q=p-vec3(0,132,-10); float pom=length(q)-52.-9.*noise(p*.11); return pick(r,vec2(pom*.8,11));`,
  ),
  party: part(
    `vec3 q=p-vec3(0,250,0); q.xy=rot(-.12)*q.xy; float h=clamp(-q.y/270.,0.,1.); float c=(length(q.xz)-mix(126.,8.,h))*.85; c=smax(c,max(q.y-4.,-q.y-270.),6.); float st=step(.5,fract(q.y/92.+atan(q.x,q.z)*.318)); vec2 r=vec2(c,st>.5?1.:11.);
  r=pick(r,vec2(length(q-vec3(0,-276,0))-34.-7.*noise(p*.13),24)); float ru=length(vec2(length(q.xz)-128.-6.*sin(atan(q.x,q.z)*22.),(q.y-2.)))-15.; return pick(r,vec2(ru*.7,24));`,
  ),
  headphones: part(
    `float hz=headD(vec3(p.x,min(p.y,440.),0.)); vec2 r=vec2(smax(smax(abs(hz-27.)-26.,abs(p.z)-46.,18.),p.y-440.,10.),1); r=pick(r,vec2(smax(smax(abs(hz-6.)-9.,abs(p.z)-38.,8.),p.y-430.,10.),13));
  vec3 c=s-vec3(HW-4.,470,14); c.xz=rot(.62)*c.xz; r=pick(r,vec2(smax(length(c.yz)-98.,abs(c.x-6.)-38.,26.),12));
  r=pick(r,vec2(smax(length(c.yz)-80.,abs(c.x-40.)-18.,14.),27)); return pick(r,vec2(smax(length(c.yz)-46.,abs(c.x-52.)-16.,12.),1));`,
  ),
  bow: part(
    `vec3 q=p-vec3(150,236,150); q.xy=rot(-.3)*q.xy; q.yz=rot(.3)*q.yz; float ax=abs(q.x); float w=ell(vec3(ax-74.,q.y,q.z),vec3(72,30.+ax*.36,34.)); w-=3.*sin(atan(q.y,ax+6.)*13.)*smoothstep(0.,40.,ax); vec2 r=vec2(w*.9,1); return pick(r,vec2(ell(q-vec3(0,0,14),vec3(27,32,28)),2));`,
  ),
  flowers: part(
    `vec2 r=vec2(1e4,0); for(int i=0;i<7;i++){ float a=(float(i)-3.)*.42; vec3 c=vec3(sin(a)*232.,262.-cos(a)*16.+abs(a)*18.,cos(a)*176.); vec3 q=p-c; q.xz=rot(a)*q.xz; q.yz=rot(.45)*q.yz; float t=atan(q.x,q.y); float big=mod(float(i),2.)<.5?1.:.74; float pet=length(q.xy)-(36.+13.*cos(t*5.))*big; r=pick(r,vec2(smax(pet,abs(q.z-6.)-9.,9.)*.7,mod(float(i),2.)<.5?1.:11.)); r=pick(r,vec2(length(q-vec3(0,0,16))-14.*big,24)); vec3 l=q-vec3(44,16,-10); r=pick(r,vec2(ell(l,vec3(34,15,8)),25)); } return r;`,
  ),
  // Nigerian headwear. The gele: a stiff cloth wrapped round the head and pleated into a fan.
  gele: part(
    `float Y=290.+HATY; vec2 r=vec2(1e4,0); vec3 q=p-vec3(0,Y,0); q.xy=rot(-.13)*q.xy; float l=length(q.xy), a=atan(q.x,-q.y);
  for(int i=0;i<4;i++){ float k=float(i), R=168.+k*46.+9.*cos(a*(11.+k))-34.*a*a*(.6-.1*k), z=132.-k*62.-l*l*(.00115-.0001*k)+11.*sin(a*(17.+k*2.)+k)*smoothstep(30.,170.,l); float d=smax(abs(q.z-z)-9.,l-R,12.); d=smax(d,abs(a)*70.-150.,10.); r=pick(r,vec2(d*.55,1)); r=pick(r,vec2(smax(abs(q.z-z)-11.,abs(l-R+17.)-5.,4.)*.55,10)); }
  float h=headD(p), w=p.y-Y+p.x*.16; float b=h-13.-7.*sin(w*.13+p.x*.012)*step(0.,p.z); b=smax(b,w-22.,14.); b=smax(b,-w-120.,20.); r=pick(r,vec2(b*.7,1)); r=pick(r,vec2(length(vec2(h-16.,w-13.))-6.,10)); return r;`,
  ),
  // The Hausa cap, white and stiff, embroidered in the player's colour.
  hula: part(
    `float w=mix(262.,226.,smoothstep(300.,70.,p.y)); vec3 q=p; float d=smax(length(q.xz*vec2(1.,1.06))-w,abs(q.y-190.)-106.,34.); vec2 r=vec2(d,11); float a=atan(p.x,p.z)*8./3.14159*1.5, u=abs(fract(a)-.5), y=p.y-190.+p.z*.03; float e=u*76.+abs(y)*.9;
  float g=min(abs(e-34.)-5.,e-15.); g=min(g,min(abs(abs(y)-52.)-4.,abs(abs(y)-84.)-9.)); g=min(g,abs((1.-u*2.)*38.*.9+abs(y)*.9-34.-24.)*1.-3.); if(p.y<92.) g=min(abs(length(p.xz)-150.)-8.,abs(length(p.xz)-90.)-5.); return pick(r,vec2(smax(abs(d)-4.,g,3.)*.8,1));`,
  ),
  // The okpu agu: the Igbo knitted cap in red, white and black.
  okpu: part(
    `float a=atan(p.x,p.z), Y=292.+HATY; vec3 c=vec3(p.x,p.y-Y,p.z*1.05); float sh=puff(c,vec3(250,214,250),2.5); sh-=3.5*abs(sin(a*22.)); float y=p.y-Y+p.z*.03; float b=mod(-y-24.,76.); vec2 r=vec2(smax(sh,y,12.)*.8,y>-44.||b<30.?28.:b<42.?11.:b<64.?12.:11.);
  float cuff=length(vec2(max(abs(length(c.xz)-246.)-6.,0.),max(abs(y+8.)-20.,0.)))-12.-3.5*abs(sin(a*22.)); r=pick(r,vec2(cuff*.8,28)); vec3 q=p-vec3(0,Y-236.,0); return pick(r,vec2((length(q)-50.-10.*noise(p*.12))*.8,28));`,
  ),
  // The okuku: an Edo crown of coral beads.
  okuku: part(
    `float Y=296.+HATY; vec3 q=p-vec3(0,Y,0); float sh=puff(q,vec3(250,190,240),2.25), y=q.y+p.z*.03; vec2 r=vec2(smax(sh,y,8.)*.8,29); float R=length(q), T=acos(clamp(-q.y/R,-1.,1.)), st=.118, row=floor(T/st+.5), a=atan(q.x,q.z), k=max(1.,floor(6.28318*sin(max(row*st,.02))/st+.5)), u=(fract(a*k/6.28318+.5)-.5)*6.28318/k*sin(T);
  r=pick(r,vec2(smax((length(vec3((T-row*st)*R,u*R,sh-3.))-14.5)*.6,y+4.,2.),23)); float bk=60., bu=(fract(a*bk/6.28318)-.5)*6.28318/bk*length(p.xz); r=pick(r,vec2((length(vec3(sh-10.,y-4.,bu))-15.)*.65,mod(floor(a*bk/6.28318),5.)<.5?10.:23.));
  for(int i=0;i<2;i++){ float f=float(i); vec3 A=vec3(120.+f*70.,140.+f*50.+HATY,10), B=vec3(150.+f*110.,-10.+f*62.+HATY,10), ab=B-A; float L=length(ab), t=clamp(dot(s-A,ab)/(L*L),0.,1.); float n=floor(L/24.), b=floor(t*n+.5)/n; r=pick(r,vec2((length(s-A-ab*b)-13.)*.8,23)); r=pick(r,vec2(length(s-B-ab/L*22.)-19.,10)); }
  float ro=length(p.xy-vec2(0,232.+HATY)); r=pick(r,vec2(smax(ro-27.,abs(sh-10.)-12.,8.)*.8,10)); r=pick(r,vec2(ell(vec3(p.xy-vec2(0,232.+HATY),sh-22.),vec3(15,15,12)),23)); return r;`,
  ),
};

// What some kinds have on top goes away, or to the sides, under hats that cover the head.
const TUCKS = ["dragon", "unicorn", "martian", "ember"];
const COVERS = ["wizard", "fila", "beanie", "party", "gele", "hula", "okpu", "okuku"];
/** Hats that follow the head by themselves. */
const FITTED = ["beanie", "headphones", "gele", "okpu", "okuku"];

/** Moves a part's solid down the picture. */
const moved = (glsl, by) => glsl.replace("vec2 part(vec3 p){", `vec2 part(vec3 p){ p.y-=${by};`);
/** Outfits are drawn round a neck at 812, and moved up to meet the head. */
const OUTFITS_UP = 72;

// The files to make ------------------------------------------------------------------------------
/** `cast` is how strong its shadows are. */
export const program = (shape, kind, glsl, tucked = false, cast = "1.", body = BODY) =>
  [
    COMMON,
    `const bool TUCKED=${tucked}; const float CAST=${cast}; const float MY=${MOUTHS_UP}., UP=-${OUTFITS_UP}.;`,
    `#define KIND ${KINDS[kind]}`,
    body.replace("HEAD_SHAPE", SHAPES[shape]),
    glsl,
    ...Object.entries(DEFAULTS)
      .filter(([name]) => !glsl.includes(` ${name}(vec3 p`))
      .map(([, code]) => code),
    LIGHT,
  ].join("\n");

const FACE = { top: 250, bottom: 740, left: 170, right: 854 };
const SPECS = { top: 290, bottom: 760, left: 160, right: 864 };
const CLOTHES = { top: 540, bottom: 1010, left: 100, right: 924 };
/** What the player can colour has a grey `front`; the rest is all `details`. */
const COLOURED = ["front", "details"];
const PLAIN = ["details"];

/** `area` is the part of the grid to look at; the rest of the picture is empty. */
export const CREATURE_PARTS = Object.keys(SHAPES).flatMap((shape) => {
  const all = (folder, set, area, filesOf) =>
    Object.entries(set).map(([id, glsl]) => ({
      out: `${shape}/${folder}/${id}`,
      // Glasses are drawn over the eyes, so their shadow is too.
      glsl: program(shape, "whizzy", glsl, false, folder === "glasses" ? ".4" : "1."),
      pass: 1,
      area,
      files: filesOf(id),
    }));
  const kind = (id, tucked, head = false) => ({
    out: `${shape}/${head ? "head" : "kind"}/${id}${tucked ? "-tucked" : ""}`,
    glsl: program(shape, id, "", tucked, "1.", head ? HEAD_ONLY : BODY),
    pass: 0,
    files: COLOURED,
    pixels: head ? EMOJI_PIXELS : PIXELS,
  });
  const clothes = Object.fromEntries(
    Object.entries(outfits).map(([id, glsl]) => [id, moved(glsl, "UP")]),
  );
  return [
    ...Object.keys(KINDS).map((id) => kind(id, false)),
    ...TUCKS.map((id) => kind(id, true)),
    ...Object.keys(KINDS).map((id) => kind(id, false, true)),
    ...TUCKS.map((id) => kind(id, true, true)),
    ...all("pattern", patterns, undefined, () => PLAIN),
    ...all("cheeks", cheeks, FACE, () => PLAIN),
    ...all("mouth", mouths, FACE, () => PLAIN),
    ...all("eyes", eyes, FACE, (id) => (["big", "slit", "sleepy"].includes(id) ? COLOURED : PLAIN)),
    ...all("brows", brows, FACE, () => COLOURED),
    ...all("glasses", glasses, SPECS, () => PLAIN),
    ...all("outfit", clothes, CLOTHES, () => COLOURED),
    // Hats are made for each kind, with its ears or horns coming through.
    ...Object.entries(hats).flatMap(([id, glsl]) =>
      Object.keys(KINDS).map((kind) => ({
        out: `${shape}/hat/${id}/${kind}`,
        glsl: program(
          shape,
          kind,
          FITTED.includes(id) ? glsl : moved(glsl, "HATY"),
          COVERS.includes(id),
        ),
        pass: 1,
        area: { top: -190, bottom: 680, left: 40, right: 984 },
        files: ["crown", "okpu", "okuku"].includes(id) ? PLAIN : COLOURED,
      })),
    ),
  ];
});

/** Makes a part's files, each a canvas. An empty one is null. */
export function shootPart(
  { glsl, pass, area, files, pixels: own = PIXELS },
  { pixels = own, sharp = 2 } = {},
) {
  const size = pixels * sharp;
  const gl = new OffscreenCanvas(1, 1).getContext("webgl2");
  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
      throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  };
  const prog = gl.createProgram();
  gl.attachShader(
    prog,
    compile(gl.VERTEX_SHADER, "#version 300 es\nin vec2 a;void main(){gl_Position=vec4(a,0,1);}"),
  );
  const source = glsl.replace("out vec4 outColour;", "layout(location=0) out vec4 outColour;");
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, source));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(prog, "a");
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  const uniform = (name) => gl.getUniformLocation(prog, name);
  gl.uniform2f(uniform("uOrigin"), WINDOW.x, WINDOW.y);
  gl.uniform1f(uniform("uScale"), size / WINDOW.size);
  gl.uniform1f(uniform("uHeight"), size);
  gl.uniform1i(uniform("uPass"), pass);

  gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
  const targets = [gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1];
  for (const target of targets) {
    const store = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, store);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, size, size);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, target, gl.RENDERBUFFER, store);
  }
  gl.drawBuffers(targets);
  gl.viewport(0, 0, size, size);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.enable(gl.SCISSOR_TEST);
  const px = (v, from) => Math.round(((v - from) / WINDOW.size) * size);
  const box = area
    ? {
        left: Math.max(0, px(area.left, WINDOW.x)),
        right: Math.min(size, px(area.right, WINDOW.x)),
        top: Math.max(0, px(area.top, WINDOW.y)),
        bottom: Math.min(size, px(area.bottom, WINDOW.y)),
      }
    : { left: 0, right: size, top: 0, bottom: size };
  for (let y = box.top; y < box.bottom; y += 64) {
    const h = Math.min(64, box.bottom - y);
    gl.scissor(box.left, size - y - h, box.right - box.left, h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.finish();
  }
  const made = {};
  ["front", "details"].forEach((name, i) => {
    if (!files.includes(name)) return;
    const data = new Uint8ClampedArray(size * size * 4);
    gl.readBuffer(targets[i]);
    gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, data);
    const full = new OffscreenCanvas(size, size);
    full.getContext("2d").putImageData(new ImageData(data, size, size), 0, 0);
    const canvas = new OffscreenCanvas(pixels, pixels);
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    // WebGL's rows run upwards.
    ctx.translate(0, pixels);
    ctx.scale(1, -1);
    ctx.drawImage(full, 0, 0, pixels, pixels);
    made[name] = canvas;
  });
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return made;
}
