// The solids for each modelled part. `files` are the files to save, `passes` how a file is made
// where it isn't the pass of its own name (see studio.js), and `out` the folder under front/. In
// the GLSL, item(p) gives the distance and the material; `uPass==3` is the back of the item, the
// part behind the head.

const CLOTH = /* glsl */ `
float folds(vec3 p){ return 6.*noise(vec3(p.x*.010,p.y*.018+p.x*.005,p.z*.012)+3.)+2.4*noise(vec3(p.x*.03+p.y*.02,p.y*.025,p.z*.03)); }
// Straight-sided above its middle, so nothing of the collar closes over the neck.
float opening(vec3 p,float w,float y,float d){ p.y=max(p.y,y); return ell(p-vec3(0,y,60),vec3(w,d,260)); }
float ribs(vec3 p){ return 1.3*sin(atan(p.x,p.z+30.)*95.); }
// A flat shape (d2) lying on the clothes, "lift" above the body and "thick" through.
float sheet(float b,float lift,float thick,float d2){ return smax(abs(b-lift)-thick,d2,4.); }
float tri(vec2 p,vec2 a,vec2 b,vec2 c){
  vec2 e0=b-a,e1=c-b,e2=a-c,v0=p-a,v1=p-b,v2=p-c;
  vec2 q0=v0-e0*clamp(dot(v0,e0)/dot(e0,e0),0.,1.),q1=v1-e1*clamp(dot(v1,e1)/dot(e1,e1),0.,1.),q2=v2-e2*clamp(dot(v2,e2)/dot(e2,e2),0.,1.);
  float s=sign(e0.x*e2.y-e0.y*e2.x);
  vec2 d=min(min(vec2(dot(q0,q0),s*(v0.x*e0.y-v0.y*e0.x)),vec2(dot(q1,q1),s*(v1.x*e1.y-v1.y*e1.x))),vec2(dot(q2,q2),s*(v2.x*e2.y-v2.y*e2.x)));
  return -sqrt(d.x)*sign(d.y); }
float rect(vec2 p,vec2 c,vec2 h,float r){ vec2 q=abs(p-c)-h+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
vec2 undershirt(vec3 p,vec2 r){
  float tb=body(p)-7., th=opening(p,126.,835.,88.);
  r=pick(r,vec2(max(smax(tb,-th,5.),abs(p.x)-190.),11));
  return pick(r,vec2(length(vec2(tb+1.,th*.8))-9.,11)); }
`;

const HEAD = /* glsl */ `
vec3 side(vec3 p){ return vec3(abs(p.x),p.yz); }
`;

// Necklaces lie over the clothes, so only the head and neck hide them, not the shoulders.
const NECK = `
#define HIDE neckOnly
float neckOnly(vec3 p){ return min(skull(p),cap(p,vec3(0,700,-30),vec3(0,900,-30),100.)); }
`;

const top = (name, files, glsl) => ({ out: `top/${name}`, files, glsl: CLOTH + glsl });
const jacket = (name, files, glsl) => ({ out: `jacket/${name}`, files, glsl: CLOTH + glsl });
const glasses = (name, glsl) => ({
  out: `glasses/${name}`,
  files: ["glasses", "shadow"],
  passes: { glasses: "painted" },
  dark: 0.45,
  glsl: `${HEAD}
const vec2 EYE=vec2(127,468);
// The bridge and the arms, which are the same on every pair.
float arms(vec3 p,float half_,float r){ vec3 q=side(p);
  float d=cap(q,vec3(EYE.x+half_,452,262),vec3(252,456,170),r);
  d=min(d,cap(q,vec3(252,456,170),vec3(262,470,0),r));
  vec3 b=q-vec3(0,472,266); return min(d,max(length(vec2(length(b.xy)-(EYE.x-half_+6.),b.z))-r,b.y+8.)); }
${glsl}`,
});
const extra = (folder, name, glsl, more = {}) => ({
  out: `${folder}/${name}`,
  files: ["accessory", "shadow"],
  passes: { accessory: "painted" },
  above: 200,
  glsl: CLOTH + HEAD + (more.hide ?? "") + glsl,
  ...more,
});
const earrings = (name, glsl) => ({
  out: `earrings/${name}`,
  files: ["earrings"],
  passes: { earrings: "painted" },
  glsl: HEAD + glsl,
});
const hat = (name, files, glsl) => ({
  out: `headwear/${name}`,
  files,
  above: 200,
  glsl: CLOTH + HEAD + glsl,
});

export const ITEMS = [
  top(
    "tee",
    ["front", "shadow"],
    `vec2 item(vec3 p){
  float b=body(p)-9.-folds(p), hole=opening(p,140.,846.,88.);
  float shirt=smax(b,-hole,6.);
  float collar=length(vec2(b+2.,hole*.8))-12.+ribs(p)*.4;
  shirt+=2.4*(1.-smoothstep(0.,6.,abs(abs(p.x)-262.-(p.y-900.)*.12)));
  return pick(vec2(shirt,1),vec2(collar,2));
}`,
  ),
  top(
    "hoodie",
    ["back", "front", "details", "shadow"],
    `vec2 item(vec3 p){
  float b=body(p)-20.-folds(p)*1.7;
  float shirt=smax(b,-ell(p-vec3(0,815,70),vec3(150,170,270)),14.);
  // The hood lies round the neck: a thick roll that comes down to meet in front.
  vec3 q=vec3(abs(p.x),p.yz); q+=6.*(noise(p*.017+7.)-.5);
  float roll=cap2(q,vec3(196,792,-70),vec3(196,868,55),62.,66.);
  roll=smin(roll,cap2(q,vec3(196,868,55),vec3(112,962,148),66.,46.),40.);
  roll=smin(roll,cap2(q,vec3(112,962,148),vec3(8,1016,176),46.,22.),30.);
  float d=smin(shirt,roll,8.);
  if(uPass==3){ // and stands up behind it
    float hood=smax(ell(p-vec3(0,840,-120),vec3(262,150,120)),-ell(p-vec3(0,770,-40),vec3(185,120,140)),36.);
    d=smin(d,hood-folds(p),30.);
  }
  vec2 r=undershirt(p,vec2(d,1));
  vec3 s=vec3(abs(p.x),p.yz);
  r=pick(r,vec2(length(vec2(length(s.xy-vec2(64,988))-9.,s.z-196.))-4.,20));
  float str=min(cap(s,vec3(64,990,198),vec3(74,1040,204),7.),cap(s,vec3(74,1040,204),vec3(72,1110,204),7.));
  return pick(r,vec2(str+.8*sin((s.y+s.x)*.9),11));
}`,
  ),
  top(
    "sweater",
    ["back", "front", "shadow"],
    `vec2 item(vec3 p){
  float knit=1.6*abs(sin(p.x*.16))*smoothstep(860.,930.,p.y);
  float b=body(p)-13.-folds(p)*1.2-knit;
  float neck=cap(p,vec3(0,775,-28),vec3(0,900,-28),121.)-1.8*sin(atan(p.x,p.z+28.)*42.);
  float fold=length(vec2(length(p.xz-vec2(0,-28))-112.,(p.y-812.)*.42))-20.-1.8*sin(atan(p.x,p.z+28.)*42.);
  return vec2(smin(smin(b,neck,26.),fold,5.),1);
}`,
  ),
  top(
    "shirt",
    ["back", "front", "details", "shadow"],
    `vec2 item(vec3 p){
  float b0=body(p), b=b0-10.-folds(p);
  float ax=abs(p.x);
  float v=max((p.y-968.)*.8,ax*1.05+(p.y-940.)*.95-14.);
  float shirt=smax(b,-smin(opening(p,124.,830.,78.),v,20.),6.);
  float placket=sheet(b,3.,3.,rect(p.xy,vec2(0,1080),vec2(21,118),4.));
  // The stand, and a collar that folds down from it to two points.
  float stand=smax(abs(length(p.xz-vec2(0,-30))-119.)-6.,abs(p.y-838.+p.z*-.18)-34.,6.);
  stand=smax(stand,-v,4.);
  float leaf=tri(vec2(ax,p.y),vec2(158,812),vec2(134,968),vec2(16,930))-9.;
  float d=min(shirt,min(placket,sheet(b0,31.,8.,leaf)));
  if(uPass==3) d=min(d,smax(ell(p-vec3(0,850,-70),vec3(160,75,90)),-ell(p-vec3(0,800,-20),vec3(118,90,90)),8.));
  else d=min(d,stand);
  vec2 r=vec2(d,1);
  vec3 q=vec3(p.x,mod(p.y-1000.+36.,72.)-36.,0.);
  return pick(r,vec2(max(length(vec2(length(q.xy)-4.,b-7.))-4.5,980.-p.y),11));
}`,
  ),
  top(
    "kaftan",
    ["front", "details", "shadow"],
    `vec2 item(vec3 p){
  float b=body(p)-11.-folds(p)*1.1;
  float hole=opening(p,136.,838.,84.), ax=abs(p.x);
  float shirt=smax(b,-smin(hole,max(ax-10.,p.y-1000.),8.),6.);
  vec2 r=vec2(shirt,1);
  // Embroidery: gold thread round the neck and down a panel on the chest.
  float ridge=1.6*sin(atan(p.x,p.y-838.)*70.);
  r=pick(r,vec2(length(vec2(b,hole*.8))-9.-ridge,10));
  r=pick(r,vec2(length(vec2(b,(hole-30.)*.8))-4.5-ridge*.6,10));
  float panel=rect(p.xy,vec2(0,985),vec2(58,140),30.);
  float below=20.-hole;
  r=pick(r,vec2(max(length(vec2(b,panel))-5.-sin(p.y*.55),below),10));
  float wave=(ax-30.-13.*sin(p.y*.115))*.6;
  r=pick(r,vec2(max(length(vec2(b,wave))-4.-sin(p.y*.6),max(below,panel)),10));
  vec2 dot_=vec2(ax-30.+13.*sin(p.y*.115+0.),mod(p.y,54.6)-27.3);
  return pick(r,vec2(max(length(vec3(dot_.x*.9,dot_.y,b))-6.,max(below,panel)),10));
}`,
  ),
  jacket(
    "varsity",
    ["back", "front", "details", "shadow"],
    `vec2 item(vec3 p){
  float ax=abs(p.x), b=body(p)-32.-folds(p)*1.9;
  float open=min(opening(p,150.,822.,116.),ax-(78.+(1000.-p.y)*.12));
  float coat=smax(b,-open,14.);
  float seam=ax-268.-(p.y-900.)*.1;
  coat+=3.*(1.-smoothstep(0.,7.,abs(seam)));
  vec2 r=vec2(coat,seam>0.?3.:1.);
  // A ribbed collar with two stripes.
  float hole=opening(p,146.,822.,112.);
  float rib=1.6*sin(atan(p.x,p.z+30.)*70.), away=max(0.,(64.-ax)*.7);
  float collar=length(vec2(max(abs(b)-4.,0.)+away,hole*.75))-19.+rib*.6;
  float stripe=abs(abs(hole*.75-2.)-7.);
  r=pick(r,vec2(collar,stripe<2.4?11.:2.));
  if(uPass==3) r=pick(r,vec2(smax(ell(p-vec3(0,850,-90),vec3(196,90,90)),-ell(p-vec3(0,800,-40),vec3(130,90,100)),14.)+rib,2));
  // Poppers down the edge.
  vec2 pop=vec2(ax-104.,mod(p.y-930.,66.)-33.);
  return pick(r,vec2(max(length(vec3(pop,b-3.))-9.,935.-p.y),11));
}`,
  ),
  jacket(
    "blazer",
    ["back", "front", "details", "shadow"],
    `vec2 item(vec3 p){
  float ax=abs(p.x), b0=body(p), b=b0-28.-folds(p)*.8;
  float edge=ax-(16.+max(0.,1075.-p.y)*.47);
  float open=min(edge,1200.-p.y);
  float coat=smax(b,-min(open,p.y-700.),8.);
  float upper=tri(vec2(ax,p.y),vec2(164,800),vec2(208,925),vec2(92,925))-6.;
  float lower=tri(vec2(ax,p.y),vec2(80,946),vec2(196,938),vec2(16,1100))-6.;
  float lapel=min(sheet(b0,47.,6.,upper),sheet(b0,45.,6.,lower));
  vec2 r=pick(vec2(coat,1),vec2(lapel,2));
  if(uPass==3) r=pick(r,vec2(smax(ell(p-vec3(0,850,-80),vec3(186,86,90)),-ell(p-vec3(0,800,-30),vec3(128,90,100)),10.),2));
  // A gold pin on one side.
  vec3 q=p-vec3(168,960,0.); float star=length(q.xy)-11.-3.*cos(atan(q.y,q.x)*5.);
  return pick(r,vec2(sheet(b0,56.,4.,star),10));
}`,
  ),

  glasses(
    "round",
    `vec2 item(vec3 p){ vec3 q=side(p)-vec3(EYE,262);
  return vec2(min(torusZ(q,84.,6.5),arms(p,84.,5.5)),10); }`,
  ),
  glasses(
    "square",
    `vec2 item(vec3 p){ vec3 q=side(p)-vec3(EYE,262);
  vec2 k=abs(q.xy)-vec2(88,68)+30.; k.x+=q.y*.06;
  float f=length(max(k,0.))+min(max(k.x,k.y),0.)-30.;
  float d=length(max(vec2(abs(f)-7.,abs(q.z)-6.),0.))-3.;
  return vec2(min(d,arms(p,92.,8.)),12); }`,
  ),
  glasses(
    "shades",
    `vec2 item(vec3 p){ vec3 q=side(p)-vec3(EYE+vec2(0,6),0);
  q.z=p.z-268.+abs(p.x)*abs(p.x)*.0011;
  vec2 k=abs(q.xy)-vec2(94.,64.+q.x*.06)+34.; float f=length(max(k,0.))+min(max(k.x,k.y),0.)-34.;
  float lens=smax(f,abs(q.z)-5.,4.);
  float rim=length(vec2(f,q.z))-6.5;
  return pick(vec2(min(lens,arms(p,92.,8.)),12),vec2(rim,10)); }`,
  ),
  glasses(
    "hearts",
    `float heart(vec2 p){ p.x=abs(p.x); p.y=-p.y; p.y+=.55; p/=1.; 
  if(p.y+p.x>1.) return sqrt(dot(p-vec2(.25,.75),p-vec2(.25,.75)))-sqrt(2.)/4.;
  vec2 a=p-vec2(0,1.); float m=.5*max(p.x+p.y,0.); vec2 c=p-m; return sqrt(min(dot(a,a),dot(c,c)))*sign(p.x-p.y); }
vec2 item(vec3 p){ vec3 q=side(p)-vec3(EYE+vec2(0,2),262);
  float f=heart(q.xy/156.)*156.;
  float rim=length(max(vec2(abs(f)-8.,abs(q.z)-6.),0.))-4.;
  return vec2(min(rim,arms(p,84.,7.)),15); }`,
  ),

  earrings(
    "studs",
    `vec2 item(vec3 p){ vec3 q=side(p)-vec3(256,600,30); return vec2(length(q)-13.,10); }`,
  ),
  earrings(
    "hoops",
    `vec2 item(vec3 p){ vec3 q=side(p)-vec3(256,650,34); q.xz=rot(.45)*q.xz; return vec2(torusZ(q,43.,7.),10); }`,
  ),
  earrings(
    "beads",
    `vec2 item(vec3 p){ vec3 q=side(p)-vec3(256,606,32);
  vec2 r=vec2(length(q)-8.,10); r=pick(r,vec2(length(q-vec3(0,24,0))-14.,13)); r=pick(r,vec2(length(q-vec3(0,46,0))-7.,10));
  r=pick(r,vec2(ell(q-vec3(0,74,0),vec3(16,23,16)),13)); return pick(r,vec2(length(q-vec3(0,101,0))-6.,10)); }`,
  ),

  hat(
    "beanie",
    ["front", "shadow"],
    `vec2 item(vec3 p){
  float a=atan(p.x,p.z);
  float shell=ell(p-vec3(6,330,-5),vec3(268,262,262));
  shell=smin(shell,ell(p-vec3(20,130,-40),vec3(130,72,110)),70.);
  shell-=4.*abs(sin(a*15.))*smoothstep(60.,170.,p.y)+3.*noise(p*.02);
  float dome=smax(shell,p.y-318.+p.z*.05,10.);
  float y=p.y-304.+p.z*.05;
  float cuff=smax(abs(ell(p-vec3(0,360,-5),vec3(273,300,268)))-13.,abs(y)-46.,16.)-3.4*abs(sin(a*21.));
  return pick(vec2(dome,1),vec2(cuff,1));
}`,
  ),
  hat(
    "cap",
    ["front", "details", "shadow"],
    `vec2 item(vec3 p){
  float a=atan(p.x,p.z+10.);
  float shell=ell(p-vec3(0,325,-8),vec3(276,243,266));
  float seam=min(abs(sin(a*1.5+1.5708)),1.); shell+=3.*(1.-smoothstep(0.,.03,seam))*smoothstep(80.,110.,p.y);
  float dome=smax(shell,p.y-312.+p.z*.04,8.);
  // The peak: a curved plate that dips towards the viewer.
  vec3 q=p-vec3(0,270,200); q.y-=q.z*.42; q.y-=abs(q.x)*abs(q.x)*.0009;
  float peak=smax(ell(q,vec3(250,900,205)),abs(q.y)-7.,7.); peak=smax(peak,-(q.z+30.),6.);
  float d=smin(dome,peak,8.);
  vec2 r=vec2(d,1);
  r=pick(r,vec2(ell(p-vec3(0,82,-8),vec3(20,10,20)),1));
  // A star on the front.
  vec3 s=p-vec3(0,196,0); float st=atan(s.x,-s.y), k=3.14159/5.; float m=mod(st+k,2.*k)-k;
  vec2 v=length(s.xy)*vec2(cos(m),abs(sin(m))); vec2 e=vec2(18,0)+vec2(0); 
  vec2 A=vec2(46,0),B=vec2(20.*cos(k),20.*sin(k)); vec2 n=normalize(vec2(B.y-A.y,A.x-B.x)); float star=dot(v-A,n);
  return pick(r,vec2(smax(abs(shell)-7.,star,4.),11));
}`,
  ),
  hat(
    "fila",
    ["front", "details", "shadow"],
    `vec2 item(vec3 p){
  // The soft Yoruba cap, its top folded over to one side.
  float lean=smoothstep(260.,40.,p.y); vec3 q=p; q.x-=70.*lean*lean; q.y+=q.x*.10*lean;
  float w=mix(262.,212.,smoothstep(290.,60.,p.y));
  float wall=length(q.xz*vec2(1.,1.04))-w;
  float d=smax(wall,abs(q.y-166.)-126.,58.);
  d=smin(d,ell(p-vec3(172,118,40),vec3(118,66,120)),56.);
  d-=folds(p)*1.5;
  vec2 r=vec2(d,1);
  float y=p.y-262.+p.z*.05, a=atan(p.x,p.z);
  float band=max(length(vec2(max(d,0.),0))-3.,abs(y)-24.);
  float zig=abs(mod(a*9.,2.)-1.)*26.-13.;
  r=pick(r,vec2(length(vec2(d,(y-zig)*.62))-4.5,10));
  r=pick(r,vec2(length(vec2(d,y-24.))-4.5,10));
  return pick(r,vec2(length(vec2(d,y+24.))-4.5,10));
}`,
  ),
  {
    ...hat(
      "crown",
      ["details", "shadow"],
      `vec2 item(vec3 p){
  p.y-=22.+p.z*.10; float a=atan(p.x,p.z), rad=length(p.xz);
  float flare=196.+(150.-p.y)*.16;
  float n=5.5, k=mod(a*n/3.14159+.5,1.)-.5; // eleven points round
  float topY=112.-78.*pow(1.-abs(k)*2.,1.15);
  float d=smax(abs(rad-flare)-6.,max(p.y-178.,(topY-p.y)*.55),5.);
  vec2 r=vec2(d,10);
  float at=(floor(a*n/3.14159+.5))*3.14159/n;
  vec3 b=p-vec3(sin(at)*(flare+0.),30.,cos(at)*flare); r=pick(r,vec2(length(b)-14.,10));
  r=pick(r,vec2(min(length(vec2(rad-flare,p.y-176.)),length(vec2(rad-flare,p.y-126.)))-9.,10));
  vec3 j=p-vec3(sin(at)*(flare+5.),151.,cos(at)*(flare+5.)); 
  return pick(r,vec2(ell(j,vec3(15,15,11)),mod(floor(a*n/3.14159+.5),2.)==0.?19.:13.));
}`,
    ),
    passes: { details: "painted" },
  },
  hat(
    "hijab",
    ["back", "front", "shadow"],
    `vec2 item(vec3 p){
  float wrinkle=5.*sin((p.y*.8+abs(p.x)*.9+p.z*.2)*.045+3.*noise(p*.008))*smoothstep(500.,760.,p.y)
    +3.5*sin(length(p.xy-vec2(-60,520))*.07+2.*noise(p*.01))*smoothstep(330.,200.,p.y);
  float hood=smin(ell(p-vec3(0,415,-20),vec3(292,300,285)),ell(p-vec3(0,570,-20),vec3(350,240,230)),70.);
  float drape=cap2(p,vec3(0,800,-10),vec3(0,1080,0),190.,440.);
  float d=smin(hood,drape,70.)-wrinkle;
  // The face, and the edge of the cloth folded round it.
  float face=ell(p-vec3(0,472,260),vec3(240,268,300));
  d=smax(d,-face,16.);
  float hem=length(vec2(face-7.,(d+6.)*.8))-13.;
  // One end thrown across the front.
  vec3 q=p; q.xy=rot(-.30)*(p.xy-vec2(0,884));
  float scarf=ell(vec3(q.xy,p.z-105.),vec3(285,84,150))-6.*sin(q.y*.13+q.x*.012+2.*noise(p*.01));
  d=smin(smin(d,hem,10.),scarf,14.);
  if(uPass==3) d=min(d,ell(p-vec3(0,430,-120),vec3(280,290,200)));
  return vec2(d,1);
}`,
  ),

  extra(
    "accessory",
    "headphones",
    `vec2 item(vec3 p){ vec3 q=side(p);
  vec2 e=(p.xy-vec2(0,440))/vec2(318,345); float ring=(length(e)-1.)*325.;
  float band=smax(max(abs(ring)-13.,abs(p.z)-30.),p.y-440.,8.)-4.;
  vec2 r=vec2(band,12);
  r=pick(r,vec2(smax(max(abs(ring)-17.,abs(p.z)-22.),p.y-200.,8.)-3.,14));
  vec3 c=q-vec3(300,530,10); c.xy=rot(-.10)*c.xy;
  // Seen a little from the front, so the cup's face shows.
  c.xz=rot(.62)*c.xz;
  float cup=smax(length(c.yz)-84.,abs(c.x-18.)-26.,18.); r=pick(r,vec2(cup,12));
  r=pick(r,vec2(length(vec2(length(c.yz)-66.,c.x-44.))-8.,14));
  r=pick(r,vec2(smax(length(c.yz)-46.,abs(c.x-44.)-7.,5.),14));
  return pick(r,vec2(smax(length(c.yz)-76.,abs(c.x+22.)-20.,16.),17)); }`,
    { files: ["accessory", "shadow"] },
  ),
  extra(
    "accessory",
    "flower",
    `vec2 item(vec3 p){ vec3 q=p-vec3(-206,236,205); q.xz=rot(-.45)*q.xz; q.yz=rot(.25)*q.yz;
  float a=atan(q.y,q.x), k=6.28318/5.; float m=mod(a+k*.5,k)-k*.5; vec2 v=length(q.xy)*vec2(cos(m),sin(m));
  float petal=ell(vec3(v.x-40.,v.y,q.z+abs(v.y)*-.22-v.x*.12),vec3(38,30,12));
  vec2 r=vec2(petal,15); return pick(r,vec2(length(q-vec3(0,0,8))-15.+1.5*sin(q.x)*sin(q.y),16)); }`,
  ),
  extra(
    "accessory",
    "bow",
    `vec2 item(vec3 p){ vec3 q=p-vec3(150,140,190); q.xy=rot(-.38)*q.xy; float ax=abs(q.x);
  float wing=ell(vec3(ax-62.,q.y,q.z),vec3(62,24.+ax*.36,26.)); wing=smax(wing,-ell(vec3(ax-92.,q.y,q.z-30.),vec3(34,22,20)),10.);
  wing-=2.5*sin(atan(q.y,ax+6.)*13.)*smoothstep(0.,40.,ax);
  return pick(vec2(wing,15),vec2(ell(q-vec3(0,0,10),vec3(20,25,24)),15)); }`,
  ),
  extra(
    "accessory",
    "headband",
    `vec2 item(vec3 p){
  float y=p.y-205.+p.z*.12-abs(p.x)*abs(p.x)*.0016;
  float s=ell(p-vec3(0,372,0),vec3(270,254,258));
  float d=smax(abs(s)-6.,abs(y)-27.,12.)-2.*noise(p*.03)-1.2*sin(y*.35);
  return vec2(d,14); }`,
  ),
  extra(
    "accessory",
    "chain",
    `vec2 item(vec3 p){ float a=atan(p.x/150.,(p.z+20.)/220.); vec3 c=vec3(sin(a)*150.,886.+88.*cos(a),-20.+220.*cos(a));
  float link=length(p-c)-7.-2.4*cos(a*52.);
  vec2 r=vec2(link,10);
  return pick(r,vec2(ell(p-vec3(0,1000,205),vec3(23,23,13)),10)); }`,
    { above: 0, hide: NECK },
  ),
  extra(
    "accessory",
    "coral",
    `float beads(vec3 p,float w,float y,float d,float n,float r){
  float a=atan(p.x/w,(p.z+20.)/220.); a=(floor(a*n)+.5)/n;
  return length(p-vec3(sin(a)*w,y+d*cos(a),-20.+220.*cos(a)))-r; }
vec2 item(vec3 p){
  vec2 r=vec2(beads(p,126.,862.,62.,9.,14.),13);
  r=pick(r,vec2(beads(p,150.,872.,88.,10.,15.),13));
  return pick(r,vec2(beads(p,176.,884.,112.,11.5,16.),13)); }`,
    { above: 0, hide: NECK },
  ),
  extra(
    "accessory",
    "plaster",
    `vec2 item(vec3 p){ vec2 q=rot(.45)*(p.xy-vec2(152,592)); float s=skull(p);
  float d=smax(abs(s-3.)-4.,rect(q,vec2(0),vec2(50,17),17.),4.);
  float pad=smax(abs(s-7.)-2.,rect(q,vec2(0),vec2(16,16),4.),3.);
  return vec2(min(d,pad),18); }`,
    { above: 0 },
  ),
];
