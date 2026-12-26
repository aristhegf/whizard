// The Whizard emojis: each emotion as one whole face, modelled on each head shape like the other
// parts (creatures.js), so it fits every creature and takes its colour. `front` is what's in the
// creature's colour (eyebrows, a hand), `details` the rest and the shadows it casts. Props are the
// things round the head, the same for every creature.
import {
  EMOJI_PIXELS,
  EYE_FRAME,
  glasses,
  HEAD_ONLY,
  openMouth,
  program,
  SHAPES,
  shutMouth,
  smileShape,
  STAR,
} from "./creatures.js";

const TOOLS = `${EYE_FRAME}
#ifndef DEEP
#define DEEP 8.
#endif
// A line on the face, \`l\` from its middle, as a round cord.
float cord(float l,float h,float r){ return length(vec2(l,h-1.))-r; }
// An eyebrow \`up\` above the eye. A tilt over 0 is cross, under 0 is worried.
float brow(vec3 s,float h,float up,float thick,float wide,float curve,float tilt){ vec2 b=vec2(s.x-EYE.x-4.,s.y-EYE.y+up); b.y-=b.x*b.x*curve; b.y+=b.x*tilt;
  return smax(abs(h-2.)-DEEP,length(vec2(max(abs(b.x)-wide,0.),b.y))-thick,6.); }
// A closed eye: an arch, or a cup when \`turn\` is -1.
float shut(vec3 s,float h,float turn,float r){ vec2 w=vec2(abs(s.x-EYE.x),(s.y-EYE.y)*turn-8.*turn); float l=abs(length(w-vec2(0,20))-50.); if(w.y>4.) l=length(vec2(w.x-47.4,w.y-4.)); return cord(l,h,r); }
// Round the eye at \`e\` (from its middle): everything above the line is lid.
float lid(vec3 p,vec3 r,float line){ return smax(ell(onEye(p),r+6.),line,6.); }
float drop(vec2 q,float h,float r){ float t=clamp(-q.y/(r*1.9),0.,1.); float d=length(vec2(q.x,q.y+t*r*1.9))-r*(1.-t*.93); return smax(d*.8,abs(h)-r*.62,r*.5); }
float heart(vec2 v,float r){ v=vec2(abs(v.x),-v.y)/r+vec2(0,.55); return (v.x+v.y>1.?length(v-vec2(.25,.75))-.35355:min(length(v-vec2(0,1)),length(v-.5*max(v.x+v.y,0.)))*sign(v.x-v.y))*r; }
`;

/** A face: its mouth, and `face`, which adds the rest to `r`. `s` is `p` for either side. */
const thick = (mouth) => mouth.replace("-7.),5.)", "-11.),6.)").replace("l<7.5", "l<11.5");
const mood = ({ mouth, face, setup = "", decal = "", defines = "", shadow }) => ({
  shadow,
  glsl: `${defines}\n${TOOLS}\n${STAR}\n${setup}\n${mouth.replace("vec2 part(", "vec2 mouthPart(")}
${decal && `vec4 decal(vec3 p){ if(p.z<0.) return vec4(0); vec3 s=vec3(abs(p.x),p.yz); ${decal} }`}
vec2 part(vec3 p){ vec2 r=mouthPart(p); if(p.z<0.) return r; vec3 s=vec3(abs(p.x),p.yz); float h=headD(p); ${face} return r; }`,
});
const add = (solid, material) => `r=pick(r,vec2(${solid},${material}));`;
const looking = (x, y, pupil) => `#define GAZE vec2(${x},${y})\n#define PUPIL ${pupil}`;

const BIG_LAUGH = openMouth(smileShape("150.", "124.", ".0016"), {
  teeth: "length(vec2(p.x*.36,min(p.y-588.,0.)+max(p.y-588.,0.)*.95))-36.",
  tongue: "0,712",
});

export const MOODS = {
  laugh: mood({
    mouth: BIG_LAUGH,
    face: `${add("shut(s,h,1.,12.5)", "12")} ${add("brow(s,h,112.,9.,28.,.010,-.05)", "4")}
      vec2 t=s.xy-vec2(EYE.x+92.,EYE.y+62.); t=rot(-.35)*t; ${add("drop(t,h-6.,36.)", "14")}`,
  }),
  cry: mood({
    mouth: openMouth(
      "vec2 q=p-vec2(0,652); float top=-58.+q.x*q.x*.0062, bot=34.-q.x*q.x*.0012; return max(max(top-q.y,q.y-bot)*.8,abs(q.x)-94.);",
      { tongue: "0,702", teeth: "p.y-(612.+p.x*p.x*.0062)" },
    ),
    face: `float x=s.x-EYE.x, w=30.+3.*sin(p.y*.06); float f=length(vec2(max(abs(x)-w+12.,0.),(h-2.)*.8))-15.; f=smax(f,EYE.y+14.-p.y,10.); f-=2.5*sin(x*.35);
      ${add("f*.8", "14")} ${add("shut(s,h,-1.,12.5)", "12")} ${add("brow(s,h,92.,10.,32.,.004,-.42)", "4")}`,
  }),
  shock: mood({
    defines: looking("0.", "0.", "19."),
    mouth: openMouth("vec2 q=p-vec2(0,650); return length(q*vec2(1.,.82))-58.;", {
      tongue: "0,722",
    }),
    face: `${add("ell(onEye(p),vec3(76,86,34))", "20")} ${add("brow(s,h,134.,9.,30.,.010,-.12)", "4")}`,
    decal: "float a=smoothstep(560.,250.,p.y); return vec4(.72,.90,1.,a*.45);",
  }),
  angry: mood({
    defines: "#define DEEP 44.",
    mouth: openMouth(
      "float y=p.y-(612.+p.x*p.x*.0026); return length(max(vec2(abs(p.x)-84.,abs(y)-16.),0.))-24.;",
      {
        teeth: "-min(min(abs(p.x),abs(abs(p.x)-46.)),abs(p.y-(612.+p.x*p.x*.0026)))+2.4",
      },
    ),
    face: `vec3 R=vec3(54,64,24); vec2 e=s.xy-EYE.xy; ${add("ell(onEye(p),R)", "21")} ${add("lid(p,R,e.y+20.+e.x*.55)", "SKIN")}
      ${add("brow(s,h,58.,16.,50.,.0005,.50)", "4")}`,
    decal: "float a=smoothstep(600.,250.,p.y); return vec4(1.,.06,.04,a*.88);",
  }),
  party: mood({
    defines: "#define STARRY",
    mouth: BIG_LAUGH,
    face: `${add("ell(onEye(p),vec3(58,68,22))", "21")} ${add("brow(s,h,124.,9.,30.,.010,-.05)", "4")}`,
  }),
  sideeye: mood({
    defines: looking("30.", "6.", "27."),
    mouth: thick(shutMouth("float x=clamp(p.x,-52.,62.); return length(p-vec2(x,622.-x*.10));")),
    face: `vec3 R=vec3(68,68,30); vec2 e=s.xy-EYE.xy; ${add("ell(onEye(p),R)", "20")} ${add("lid(p,R,e.y+16.)", "SKIN")}
      float up=p.x>0.?126.:84.; ${add("brow(s,h,up,11.,40.,p.x>0.?.006:.0005,0.)", "4")}`,
  }),
  finished: mood({
    defines: `#define DEEP 44.\n${looking("0.", "8.", "24.")}`,
    mouth: openMouth(
      "float u=p.x/150., bot=640.-p.x*p.x*.0036+26., top=604.-p.x*p.x*.0036; return max(max(top-p.y,p.y-bot)*.8-6.,abs(p.x)-142.);",
      {
        teeth: "-min(abs(mod(p.x+22.,44.)-22.),1e3)+2.4",
      },
    ),
    face: `vec3 R=vec3(66,62,28); vec2 e=s.xy-EYE.xy; ${add("ell(onEye(p),R)", "20")} ${add("lid(p,R,e.y+12.+e.x*.42)", "SKIN")}
      ${add("brow(s,h,54.,14.,52.,.0005,.42)", "4")}`,
    decal: "float a=smoothstep(560.,330.,p.y); return vec4(.10,.0,.12,a*.62);",
  }),
  love: mood({
    mouth: openMouth(smileShape("128.", "108.", ".0018"), {
      teeth: "length(vec2(p.x*.40,min(p.y-590.,0.)+max(p.y-590.,0.)*.95))-31.",
      tongue: "0,700",
    }),
    face: `vec2 e=s.xy-EYE.xy-vec2(4,-4); e=rot(-.12*sign(p.x)*sign(p.x))*e; vec3 o=onEye(p); float d=heart(e,142.); ${add("smax(d+14.,abs(o.z)-14.,26.)*.8-6.", "19")}`,
  }),
  think: mood({
    defines: looking("-22.", "-26.", "27."),
    mouth: thick(
      shutMouth("float x=clamp(p.x,-50.,44.); return length(p-vec2(x,606.+x*.16+5.*sin(x*.09)));"),
    ),
    face: `${add("ell(onEye(p),vec3(66,72,30))", "20")} float up=p.x>0.?142.:92.; ${add("brow(s,h,up,11.,38.,p.x>0.?.008:.001,p.x>0.?0.:.22)", "4")}
      vec3 q=p-vec3(30,690,0); float z=235.; float f=ell(q-vec3(34,44,z-10.),vec3(76,58,50)); f=smin(f,cap2(q,vec3(20,10,z),vec3(-104,-14,z-8.),30.,24.),16.); f=smin(f,cap2(q,vec3(74,22,z),vec3(104,-74,z-30.),32.,25.),18.);
      f=smin(f,cap(q,vec3(-34,40,z+18.),vec3(20,44,z+24.),24.),7.); f=smin(f,cap(q,vec3(-22,76,z+8.),vec3(26,80,z+14.),22.),7.); ${add("f*.9", "1")}`,
  }),
  sleep: mood({
    mouth: openMouth("vec2 q=p-vec2(-8,630); return length(q*vec2(1.,1.1))-30.;"),
    face: `${add("shut(s,h,-1.,11.5)", "12")} ${add("brow(s,h,96.,8.,28.,.008,-.10)", "4")}
      vec2 t=p.xy-vec2(34,626); ${add("drop(t,h-4.,20.)", "14")}`,
  }),
  cool: mood({
    // Without their arms, which would stick out past the head.
    setup: glasses.shades
      .replace("vec2 part(", "vec2 shades(")
      .replace(/r=pick\(r,vec2\(cap\(s,vec3\(EYE\.x\+88\.[^;]*;/, ""),
    mouth: openMouth(
      "vec2 q=p-vec2(20,620); q=rot(-.16)*q; return max(length(q*vec2(1.,1.25)+vec2(0,14))-84.,-(q.y-(-4.-q.x*q.x*.0016)));",
      { teeth: "p.y-(628.-p.x*.16)", tongue: "18,700" },
    ),
    face: `r=pick(r,shades(p)); float up=p.x>0.?136.:112.; ${add("brow(s,h,up,11.,36.,.005,0.)", "4")}`,
  }),
  dead: mood({
    mouth: openMouth(
      "vec2 q=p-vec2(0,622); return length(max(vec2(abs(q.x)-70.,abs(q.y+q.x*q.x*.001)-8.),0.))-20.;",
    ),
    face: `vec2 e=abs(s.xy-EYE.xy); float k=clamp((e.x+e.y)*.5,0.,40.); ${add("cord(length(e-k),h,14.)", "12")} ${add("brow(s,h,104.,9.,28.,.004,-.34)", "4")}
      vec3 q=vec3(p.x-30.,p.y+MY-672.,h-4.); q.xy=rot(.10)*q.xy; float t=ell(q,vec3(40,64,20)); t=smax(t,-(length(vec2(q.x,q.z-22.))-6.),6.); t=smax(t,-q.y-46.,5.); ${add("t", "17")}`,
  }),
};

// Props ------------------------------------------------------------------------------------------
const Z =
  "float zed(vec3 q,float r){ vec2 v=q.xy/r; float l=min(max(abs(abs(v.y)-.8)-.0,abs(v.x)-.72),length(v-vec2(.72,-.8)*clamp(dot(v,vec2(.72,-.8))/1.158,-1.,1.))); l=min(l,length(vec2(max(abs(v.x)-.72,0.),abs(v.y)-.8))); return length(vec2(max(l*r-r*.13,0.),max(abs(q.z)-r*.1,0.)))-r*.15; }";
// Flames: from the middle, y down, how big, and which way the tip leans.
const FLAMES = [
  [-235, 90, 120, 330, -75],
  [235, 90, 120, 330, 75],
  [-255, -30, 125, 390, -20],
  [255, -30, 125, 390, 20],
  [-190, -130, 120, 360, 40],
  [190, -130, 120, 390, -30],
  [0, -170, 140, 430, 40],
];
const FIRE = `float flame(vec2 q,vec2 at,float r,float tall,float lean,float k){ q-=at; r*=k; tall*=k; float t=clamp(-q.y/tall,0.,1.); float x=q.x-lean*t*t*1.4-r*.30*sin(t*5.); float w=r*(1.-pow(t,1.4)); return q.y>0.?length(q)-r:(q.y<-tall?length(vec2(x,q.y+tall)):(abs(x)-w)*.72); }
float fire(vec2 q,float k){ float d=ell(vec3(q,0),vec3(330.*k,250.*k,200)); ${FLAMES.map(([x, y, r, tall, lean]) => `d=smin(d,flame(q,vec2(${x}.,${y}.),${r}.,${tall}.,${lean}.,k),14.);`).join(" ")} return d; }`;
const CONFETTI = (() => {
  // By hand, so none hides the face: x, y, size, turn and colour.
  const bits = [
    [-500, -90, 0, 0.5, 15],
    [-400, 20, 1, 1.2, 24],
    [-545, 120, 1, 0.2, 14],
    [-250, -120, 1, 0.8, 27],
    [-515, 330, 0, 2.0, 27],
    [-560, 560, 1, 1.0, 15],
    [-470, 720, 0, 0.4, 14],
    [-390, 850, 1, 0.1, 24],
    [505, -80, 1, 0.9, 14],
    [400, 30, 0, 2.3, 27],
    [548, 140, 0, 0.7, 24],
    [255, -130, 0, 0.3, 14],
    [525, 350, 1, 1.4, 15],
    [560, 590, 0, 0.2, 24],
    [470, 740, 1, 2.0, 27],
    [380, 860, 0, 0.9, 15],
  ];
  return bits
    .map(
      ([x, y, round, turn, m]) =>
        `{ vec3 q=p-vec3(${x}.,${y}.,0.); q.xy=rot(${turn.toFixed(1)})*q.xy; q.yz=rot(.7)*q.yz; ${add(round ? "ell(q,vec3(30,30,14))" : "box(q,vec3(38,22,9),8.)", m)} }`,
    )
    .join("\n");
})();
const prop = (body, setup = "") =>
  `${setup}\nvec2 part(vec3 p){ vec2 r=vec2(1e4,0); ${body} return r; }`;
export const PROPS = {
  confetti: prop(CONFETTI),
  zzz: prop(
    `${add("zed(p-vec3(330,130,0),62.)", "14")} ${add("zed(p-vec3(470,-50,0),88.)", "14")}`,
    Z,
  ),
  // Behind the head, drawn to fit it.
  fire: prop(
    `vec2 q=p.xy-vec2(0,470);
     ${add("smax(fire(q,1.),abs(p.z)-14.,14.)", "28")} ${add("smax(fire(q-vec2(0,14),.84),abs(p.z-26.)-14.,14.)", "27")} ${add("smax(fire(q-vec2(0,30),.66),abs(p.z-52.)-14.,14.)", "24")}`,
    FIRE,
  ),
};

export const MOOD_PARTS = [
  ...Object.keys(SHAPES).flatMap((shape) =>
    Object.entries(MOODS).map(([id, { glsl }]) => ({
      out: `${shape}/mood/${id}`,
      glsl: program(shape, "whizzy", glsl, false, "1.", HEAD_ONLY),
      pass: 1,
      area: { top: 200, bottom: 860, left: 150, right: 874 },
      files: ["front", "details"],
      pixels: EMOJI_PIXELS,
    })),
  ),
  ...Object.entries(PROPS).map(([id, glsl]) => ({
    out: `prop/${id}`,
    glsl: program("wide", "whizzy", glsl).replace(
      "vec2 creature(vec3 p){",
      "vec2 creature(vec3 p){ return vec2(1e4,0); }\nvec2 unused(vec3 p){",
    ),
    pass: 1,
    files: ["details"],
    pixels: EMOJI_PIXELS,
  })),
];
