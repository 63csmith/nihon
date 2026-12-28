/* The hidden pattern machine. Loaded only when someone taps the logo.
   One shader draws everything. Each pattern is a "field": for any point it says how far along the rings you are.
   Turning that distance into stripes, color, light and motion is the same job for all of them, so every control works on every pattern. */

const VERT = `#version 300 es
void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(p,0,1);}`;

const FRAG = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;
uniform vec2 uRes,uPan,uLight,uWipeAt;
uniform float uDpr,uScale,uTurn,uT,uN,uW,uSwell,uBend,uDepth,uMir,uWipe,uSeed,uSeed0,uRings,uDrift;
uniform int uShape,uShape0,uAA,uPick;
uniform vec4 uRip[6];
uniform vec3 uPal[5];
uniform sampler2D uGrid,uGrid0;
out vec4 o;
const float PI=3.14159265;

struct F{float d;vec2 dir;float g;float sh;vec2 id;float ph;};   // distance, direction, steepness, shadow, piece, shift

float h1(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 h2(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
float turnOf(vec2 id,bool old){ivec2 i=ivec2(mod(id,64.));vec2 v=old?texelFetch(uGrid0,i,0).rg:texelFetch(uGrid,i,0).rg;return (v.r*255.*256.+v.g*255.)/65536.*4.;}

/* 1. Ribbons: square pieces, rings from two opposite corners. An odd number of stripes reads the same from both ends, so pieces always meet. */
F ribbons(vec2 p,bool old){
  vec2 c=floor(p),f=p-c-.5;float a=turnOf(c,old)*PI*.5;vec2 g=rot(-a)*f;
  float dA=length(g+.5),dB=length(g-.5);bool top=dA<1.;vec2 v=top?g+.5:g-.5;float d=top?dA:dB;
  float e=.5-max(abs(g.x),abs(g.y)),sh=top?0.:smoothstep(.3,0.,dA-1.)*smoothstep(0.,.14,e);
  return F(d,rot(a)*(v/max(d,1e-4)),1.,sh,c,0.);
}
/* 2. Waves: seigaiha. Rows half a radius apart, lower fans in front. */
F waves(vec2 p,bool old){
  float k0=floor((p.y+1.)*2.),sh=0.;
  for(int i=0;i<5;i++){float k=k0-float(i),off=mod(k,2.),cx=round((p.x-off)*.5)*2.+off;vec2 v=p-vec2(cx,k*.5);float d=length(v);
    if(d<1.||i==4){vec2 id=vec2((cx-off)*.5,k);return F(d,v/max(d,1e-4),1.,sh,id,turnOf(id,old)*.5);}
    sh=max(sh,smoothstep(.3,0.,d-1.));}
  return F(0.,vec2(1,0),1.,0.,vec2(0),0.);
}
/* 3. Zen garden: raked sand, with rings around the stones. */
F garden(vec2 p,bool old,float seed){
  const float S=2.6;vec2 b=floor(p/S);float best=-1.,sh=0.;F r;
  float y=p.y+.16*sin(p.x*.7+seed)+.06*sin(p.x*1.9+seed*2.);float sl=.112*cos(p.x*.7+seed)+.114*cos(p.x*1.9+seed*2.);
  r=F(y+40.,normalize(vec2(sl,1.)),length(vec2(sl,1.)),0.,b,0.);
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 c=b+vec2(i,j);vec2 h=h2(c+seed*17.3);float z=h1(c+seed*5.1+9.);if(z<.18)continue;
    float R=.55+1.15*h.x*h.x+.35*h.y;vec2 v=p-(c+.5+(h-.5)*.75)*S;float d=length(v);
    if(d<R&&z>best){best=z;r=F(d,v/max(d,1e-4),1.,0.,c,turnOf(c,old)*.5);}}
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 c=b+vec2(i,j);vec2 h=h2(c+seed*17.3);float z=h1(c+seed*5.1+9.);if(z<.18||z<=best)continue;
    float R=.55+1.15*h.x*h.x+.35*h.y;sh=max(sh,smoothstep(.3,0.,length(p-(c+.5+(h-.5)*.75)*S)-R));}
  r.sh=sh;return r;
}
/* 4. Mountains: the height lines of a map. */
float vn(vec2 p){vec2 i=floor(p),f=p-i,u=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(h1(i),h1(i+vec2(1,0)),u.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),u.x),u.y);}
float hill(vec2 p,float s){p=p*.42+s*31.7;return 3.4*vn(p)+1.1*vn(p*2.03+7.)+.28*vn(p*4.1+3.);}
F mountains(vec2 p,float seed){
  float e=.02,h=hill(p,seed);vec2 g=vec2(hill(p+vec2(e,0),seed)-h,hill(p+vec2(0,e),seed)-h)/e;float m=max(length(g),1e-3);
  return F(h+20.-uT*.05,g/m,m,0.,floor(p),0.);
}
F field(int s,vec2 p,bool old,float seed){if(s==0)return ribbons(p,old);if(s==1)return waves(p,old);if(s==2)return garden(p,old,seed);return mountains(p,seed);}

vec3 shade(F f,vec2 p,int s,float px){
  float sw=uSwell*.2*sin(dot(p,vec2(.92,.62))-uT*1.5)+uSwell*.07*sin(dot(p,vec2(-.7,1.3))+uT*.9);
  float hw=clamp(.5-uW*.5+sw*.9,.03,.47),u=f.d*uN*.5+f.ph,x=fract(u),q=abs(fract(x+.25)-.5),aa=max(uN*.5*f.g*px*.75,1e-4);
  float li=mix(smoothstep(-aa,aa,q-hw),1.-2.*hw,smoothstep(.22,.55,aa));
  float b=floor(u-.25);if(s==0){float m=floor(uN*.5);b=min(b,m-1.-b);}
  vec3 one=uPal[1],ring=uPal[1+int(mod(b,4.))];
  float c=2.+2.*sin(p.x*.33+1.2*sin(p.y*.29+uT*.23)+uT*.31),ci=clamp(floor(c),0.,3.);
  vec3 dr=mix(uPal[1+int(ci)],uPal[1+int(min(ci+1.,3.))],smoothstep(0.,1.,c-ci));
  vec3 col=mix(uPal[0],mix(mix(one,ring,uRings),dr,uDrift),li);
  if(uDepth>.002){
    float s1=-sin(2.*PI*(x-.75));vec3 n=normalize(vec3(-f.dir*s1*1.5*uDepth,1.)),L=normalize(vec3((uLight-p)*.28,1.));
    float df=max(dot(n,L),0.)/max(L.z,.35),sp=pow(max(dot(n,normalize(L+vec3(0,0,1))),0.),60.);
    col*=mix(1.,.22+.86*df,uDepth);col+=sp*uDepth*(.1+.45*li)*mix(vec3(1),col,.35);
    col*=1.-f.sh*.6*uDepth;
  }
  return col;
}

vec3 sampleAt(vec2 at,out vec2 id){
  vec2 q=at-.5*uRes;float px=1./uScale;
  bool old=length(q-uWipeAt)>uWipe;
  for(int i=0;i<6;i++){vec4 r=uRip[i];if(r.w<=0.)continue;vec2 v=q-r.xy;float l=length(v)+1e-3,x=(l-r.z)/(70.*uDpr);q-=v/l*r.w*exp(-x*x)*sin(x*3.);}
  if(uMir>.5){float m=PI/floor(uMir+.5),a=atan(q.y,q.x)+PI*.5,l=length(q);a=abs(mod(a,2.*m)-m);q=l*vec2(cos(a),sin(a));}
  vec2 p=rot(-uTurn)*q/uScale+uPan;
  if(uBend>.002){p+=uBend*.42*vec2(sin(p.y*.8+uT*.7)+.45*sin(p.y*1.9-uT*.5),cos(p.x*.7-uT*.6)+.45*sin(p.x*1.7+uT*.4));px*=1.+uBend*.4;}
  int s=old?uShape0:uShape;F f=field(s,p,old,old?uSeed0:uSeed);id=f.id;
  return shade(f,p,s,px);
}
void main(){
  vec2 at=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y),id;
  if(uPick==1){sampleAt(at,id);id=mod(id,64.);o=vec4(id/255.,0,1);return;}
  vec3 c=vec3(0);
  if(uAA>=4){c+=sampleAt(at+vec2(-.125,-.375),id)+sampleAt(at+vec2(.375,-.125),id)+sampleAt(at+vec2(.125,.375),id)+sampleAt(at+vec2(-.375,.125),id);c*=.25;}
  else if(uAA>=2)c=.5*(sampleAt(at+vec2(-.25,-.25),id)+sampleAt(at+vec2(.25,.25),id));
  else c=sampleAt(at,id);
  c=pow(clamp(c,0.,1.),vec3(1./2.2));
  o=vec4(c+(h1(gl_FragCoord.xy)+h1(gl_FragCoord.xy+71.)-1.)/255.,1);   // a grain too fine to see, so color fades stay smooth on big screens
}`;

const SHAPES = ['Ribbons', 'Waves', 'Zen garden', 'Mountains'];
// background, then four line colors
const PALETTES = [
  ['Ink', '#111111', '#ffffff', '#d5d5d5', '#9a9a9a', '#ffffff'],
  ['Indigo', '#16265a', '#f3d9a4', '#f7b4c3', '#8ea3da', '#ffffff'],
  ['Sakura', '#5c1f42', '#f9bccb', '#ffffff', '#ef84a6', '#ffd9b8'],
  ['Torii', '#b72a1b', '#fff0dc', '#ffb48f', '#ffd166', '#3a0f0b'],
  ['Matcha', '#1d3425', '#c0d982', '#f3f4da', '#83ab5c', '#eccf96'],
  ['Gold lacquer', '#0e0a0a', '#e3b657', '#f8e6a8', '#a8742a', '#c5402f'],
  ['Fuji at dusk', '#251b50', '#ffa07c', '#f7b4c3', '#ffdb8f', '#8f7bea'],
  ['Shinjuku', '#0b0724', '#27e7e0', '#ff46a8', '#ffe352', '#8c5cff'],
  ['Blue and white', '#f5f8ff', '#27407f', '#4f74c9', '#8ea3da', '#1b2342'],
];
const START = { shape: 0, size: 0, turn: 0, mir: 0, n: 7, w: .5, depth: 0, bend: 0, swell: .3, speed: .4, mode: 0, c: PALETTES[0].slice(1), sound: false };

const CSS = `
#egg{position:fixed;inset:0;width:100vw;height:100dvh;max-width:none;max-height:none;margin:0;padding:0;border:0;border-radius:0;background:#111;overflow:hidden;color:var(--ink)}
#egg canvas{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;outline:0;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
#pm{position:absolute;left:10px;right:10px;bottom:max(10px,calc(env(safe-area-inset-bottom,0px) - 12px));max-width:440px;background:var(--bg);border-radius:24px;padding:10px;display:grid;gap:8px;transition:transform .35s cubic-bezier(.3,1.1,.4,1),background .15s;box-shadow:0 6px 30px #0007}
#fs{position:absolute;inset:0;background:#111}#egg.nofs .dock{grid-template-columns:1fr 1fr repeat(2,50px)}#egg.nofs [data-do=full]{display:none}
#egg.hid #pm{transform:translateY(calc(100% + 40px));visibility:hidden;transition:transform .3s,visibility 0s .3s}#egg.hid canvas,#egg.idle canvas{cursor:none}#egg.idle #pm{opacity:0;visibility:hidden;transition:opacity .5s,visibility 0s .5s}
#pm button{min-height:44px;border:0;background:none;border-radius:14px;padding:6px 10px;font-size:15px}
#pm .tabs{display:grid;grid-template-columns:repeat(4,1fr);background:var(--soft);border-radius:16px;padding:3px}#pm .tabs button{border-radius:13px;min-height:40px;padding:4px}#pm .tabs [aria-selected=true]{background:light-dark(#fff,#4a5a96)}
#pp{height:min(190px,34dvh);overflow-y:auto;overscroll-behavior:contain;padding:0 4px}#pp>div{display:grid;gap:1px;align-content:start}#pp>div:has(.pals){gap:9px}#pp .pair{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:6px}#pp .pair button{background:var(--soft)}#pp .pair [aria-pressed=true]{background:var(--pink);color:var(--deep)}
.sl{display:grid;grid-template-columns:92px 1fr 62px;gap:10px;align-items:center;min-height:45px;font-weight:700;font-size:15px}.sl output{text-align:right;font-weight:500;color:var(--mute);font-variant-numeric:tabular-nums}
#egg input[type=range]{appearance:none;-webkit-appearance:none;width:100%;min-height:44px;height:44px;margin:0;padding:0;border:0;background:none;cursor:pointer;touch-action:pan-y}
#egg input[type=range]::-webkit-slider-runnable-track{height:8px;border-radius:4px;background:linear-gradient(90deg,#f2849f var(--at),light-dark(#d3dcf0,#3a4573) var(--at))}
#egg input[type=range]::-moz-range-track{height:8px;border-radius:4px;background:linear-gradient(90deg,#f2849f var(--at),light-dark(#d3dcf0,#3a4573) var(--at))}
#egg input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:28px;height:28px;margin-top:-10px;border-radius:50%;background:#fff;border:6px solid #f2849f;box-shadow:0 1px 4px #0005}
#egg input[type=range]::-moz-range-thumb{width:16px;height:16px;border-radius:50%;background:#fff;border:6px solid #f2849f}
#pm .shp{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-bottom:2px}#pm .shp button{background:var(--soft);padding:4px 2px;font-size:14px;line-height:1.15}#pm .shp [aria-pressed=true]{background:var(--pink);color:var(--deep)}
#pm .pals{display:flex;gap:4px;overflow-x:auto;margin:0 -4px;padding:3px 4px 4px;scrollbar-width:none}#pm .pals button{flex:none;width:52px;height:46px;padding:4px;border-radius:14px}#pm .pals span{display:flex;height:100%;border-radius:10px;overflow:hidden;box-shadow:inset 0 0 0 1px #8886}#pm .pals i{flex:1}#pm .pals i:first-child{flex:2}#pm .pals [aria-pressed=true]{box-shadow:0 0 0 3px #f2849f}
.cus{display:grid;grid-template-columns:auto repeat(5,1fr);gap:6px;align-items:center;font-weight:700;font-size:15px;min-height:50px}#egg input[type=color]{appearance:none;-webkit-appearance:none;width:100%;min-height:38px;height:38px;padding:0;border:0;border-radius:12px;background:none;cursor:pointer;overflow:hidden;box-shadow:0 0 0 1px #8888}#egg input[type=color]::-webkit-color-swatch-wrapper{padding:0}#egg input[type=color]::-webkit-color-swatch{border:0}#egg input[type=color]::-moz-color-swatch{border:0}
#pm .md{display:grid;grid-template-columns:repeat(3,1fr);background:var(--soft);border-radius:16px;padding:3px}#pm .md button{min-height:42px;border-radius:13px}#pm .md [aria-pressed=true]{background:light-dark(#fff,#4a5a96)}
#pm .dock{display:grid;grid-template-columns:1fr 1fr repeat(3,46px);gap:6px}#pm .dock button{min-height:50px;background:var(--soft);display:grid;place-items:center;padding:4px;white-space:nowrap}#pm .dock .a{background:var(--pink);color:var(--deep)}#pm .dock svg{width:23px;height:23px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}
#pm .bgs{display:flex;gap:6px}#pm .bgs button{flex:1;min-height:46px;padding:4px 8px;background:var(--soft);white-space:nowrap}
#pm .keys{display:none;font-size:14px;color:var(--mute);text-align:center;margin:0 0 2px}#pm kbd{font:inherit;font-weight:700;color:var(--ink)}
@media(hover:hover) and (min-width:700px){#pm{left:20px;bottom:20px;width:430px}#pm .keys{display:block}}
/* while a slider moves, the panel clears so you can watch the pattern */
#pm.peek{background:none;box-shadow:none}#pm.peek>*:not(#pp),#pm.peek #pp>div>*:not(.now){visibility:hidden}#pm.peek .now{background:var(--bg);border-radius:18px;padding-inline:12px;margin-inline:-4px}
#ph{position:absolute;left:50%;top:calc(18px + env(safe-area-inset-top,0px));translate:-50% 0;margin:0;background:var(--bg);color:var(--ink);border-radius:18px;padding:10px 18px;font-weight:700;width:max-content;max-width:calc(100vw - 30px);text-align:center;opacity:0;transition:opacity .3s;pointer-events:none;box-shadow:0 4px 18px #0006}#ph.on{opacity:1}`;

const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), rnd = (a, b) => a + Math.random() * (b - a), pick = (a) => a[Math.floor(Math.random() * a.length)];
const lin = (h) => [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2);
const calm = matchMedia('(prefers-reduced-motion:reduce)');
const G = 64;

/* ---------- plucked strings, for the sound switch ---------- */
let ac, notes = {};
function pluck(i, late = 0, loud = .5) {
  ac ||= new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume();
  const step = ((i % 15) + 15) % 15, f = 146.83 * 2 ** ((Math.floor(step / 5) * 12 + [0, 1, 5, 7, 8][step % 5]) / 12), sr = ac.sampleRate;   // a Japanese five-note scale
  if (!notes[step]) {
    const len = Math.floor(sr * 1.8), buf = ac.createBuffer(1, len, sr), o = buf.getChannelData(0), P = Math.round(sr / f), ring = new Float32Array(P).map(() => Math.random() * 2 - 1);
    for (let k = 0, j = 0; k < len; k++) { const n = (j + 1) % P; o[k] = ring[j] * (1 - k / len); ring[j] = (ring[j] + ring[n]) * .4985; j = n; }
    notes[step] = buf;
  }
  const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = notes[step]; g.gain.value = loud * .5; s.connect(g).connect(ac.destination); s.start(ac.currentTime + late);
}

let app;
let host;   // the trip page: where a background is kept, and its pop-up message
export function start(dlg, page) {
  host = page;
  if (!app) { try { app = build(dlg); } catch (e) { console.warn('Pattern machine: using the simple version.', e); app = simple(dlg); } }
  app.open();
}

/* For browsers with no 3D graphics (an iPhone in Lockdown Mode, for one): the ribbons as plain shapes. Tap to turn, Space to shuffle, Esc to leave. */
function simple(dlg) {
  dlg.innerHTML = `<svg style="position:absolute;inset:0;width:100%;height:100%;touch-action:manipulation" aria-hidden="true"></svg><div style="position:absolute;left:0;right:0;bottom:max(16px,env(safe-area-inset-bottom,0px));display:flex;gap:10px;justify-content:center"><button data-do="shuffle" style="background:var(--pink);color:var(--deep);border:4px solid #111;min-height:54px;padding-inline:22px">Shuffle</button><button data-do="exit" style="background:var(--pink);color:var(--deep);border:4px solid #111;min-height:54px;padding-inline:22px">Close</button></div>`;
  const sv = dlg.querySelector('svg'); let ps = [];
  const turn = () => sv.querySelectorAll('.p').forEach((e, i) => e.style.transform = `translate(${ps[i].x}px,${ps[i].y}px) rotate(${ps[i].r * 90}deg)`);
  const lay = () => {
    const W = innerWidth, H = innerHeight, u = Math.max(10, Math.round(Math.sqrt(W * H / 110) / 7)), Z = u * 7, h = Z / 2, C = Math.ceil(W / Z) + 1, R = Math.ceil(H / Z) + 1, box = `x="${-h}" y="${-h}" width="${Z}" height="${Z}"`;
    const ring = (c) => [7, 6, 5, 4, 3, 2, 1].map((k) => `<circle cx="${c}" cy="${c}" r="${k * u}" fill="${k % 2 ? '#111' : '#fff'}"/>`).join('');
    ps = []; for (let y = 0; y < R; y++) for (let x = 0; x < C; x++) ps.push({ x: x * Z, y: y * Z, r: layout(x, y) });
    sv.innerHTML = `<defs><clipPath id="ec"><rect ${box}/></clipPath><g id="ep" clip-path="url(#ec)"><rect ${box} fill="#fff"/>${ring(h)}${ring(-h)}</g></defs>` + ps.map((_, i) => `<use href="#ep" class="p" data-i="${i}" style="cursor:pointer;transition:transform ${calm.matches ? 0 : .45}s cubic-bezier(.3,1.3,.5,1)"/>`).join(''); turn();
  };
  const shuffle = () => { for (const p of ps) p.r += Math.floor(Math.random() * 4); turn(); };
  dlg.addEventListener('click', (e) => { const d = e.target.dataset; if (d.do === 'shuffle') shuffle(); else if (d.do === 'exit') dlg.close(); else if (d.i) { ps[d.i].r++; turn(); } });
  dlg.addEventListener('keydown', (e) => { if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) shuffle(); } }); dlg.addEventListener('keyup', (e) => { if (e.code === 'Space') e.preventDefault(); });
  addEventListener('resize', () => dlg.open && lay());
  return { open() { dlg.showModal(); lay(); } };
}
// how the ribbons start out: full rings at every other crossing, winding bands between them
const layout = (x, y) => { const a = x >> 1, b = y >> 1, t = [[0, 1], [3, 2]][y % 2][x % 2]; return (a + b) % 2 === 0 ? (t + 2) % 4 : (a % 2 ? 1 : 0) + (x % 2 === y % 2 ? 0 : 2); };

function build(dlg) {
  const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
  dlg.innerHTML = `<div id="fs"><canvas tabindex="-1" aria-label="Pattern. Tap a piece to turn it, drag to move, pinch to resize."></canvas><p id="ph" role="status"></p>
<div id="pm"><div class="tabs" role="tablist" aria-label="Controls">${['Shape', 'Lines', 'Color', 'Motion'].map((t, i) => `<button role="tab" data-tab="${i}">${t}</button>`).join('')}</div><div id="pp"></div>
<div class="dock"><button class="a" data-do="shuffle">Shuffle</button><button data-do="surprise">Surprise me</button><button data-do="full" aria-label="Full screen"></button><button data-do="hide" aria-label="Hide the controls">${svg('<path d="M3 3l18 18M10 6a9 9 0 0 1 11 6 13 13 0 0 1-2.5 3.7M6.5 7.7A13 13 0 0 0 3 12a9.5 9.5 0 0 0 13 5.3M10 10a3 3 0 0 0 4 4"/>')}</button><button data-do="exit" aria-label="Back to the trip">${svg('<path d="M5 5l14 14M19 5L5 19"/>')}</button></div>
<div class="bgs"><button data-do="save">Save as background</button><button data-do="waves">Back to the waves</button></div>
<p class="keys"><kbd>Space</kbd> shuffles, <kbd>F</kbd> full screen, <kbd>H</kbd> hides this, <kbd>Esc</kbd> goes back</p></div></div>`;
  const $ = (q) => dlg.querySelector(q), cv = $('canvas'), pm = $('#pm'), pp = $('#pp');
  const gl = cv.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('no webgl2');

  /* ---------- graphics setup ---------- */
  let prog, U, tex;
  const setup = () => {
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(o)); return o; };
    prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(prog); gl.useProgram(prog);
    gl.bindVertexArray(gl.createVertexArray()); U = new Proxy({}, { get: (c, k) => k in c ? c[k] : (c[k] = gl.getUniformLocation(prog, k)) });
    tex = [0, 1].map((i) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); return t; });
    gl.uniform1i(U.uGrid, 0); gl.uniform1i(U.uGrid0, 1); gridDirty = oldDirty = true;
  };
  cv.addEventListener('webglcontextlost', (e) => e.preventDefault()); cv.addEventListener('webglcontextrestored', () => { setup(); wake(); });

  /* ---------- what is on screen ---------- */
  let S = { ...START }; try { const s = JSON.parse(localStorage.getItem('jp-art') || 'null'); if (s && s.c?.length === 5) S = { ...S, ...s }; } catch { }
  const keep = () => { try { localStorage.setItem('jp-art', JSON.stringify(S)); } catch { } };
  if (calm.matches) S.speed = 0;
  // the pieces: where each one is turned to, and how it gets there
  const mk = (f) => ({ a: new Float32Array(G * G).map((_, i) => f(i % G, i >> 6)), from: new Float32Array(G * G), to: new Float32Array(G * G), t0: new Float64Array(G * G).fill(-1), live: 0 });
  const first = layout;
  const grids = [mk(first), mk(() => 0), mk(() => 0), mk(() => 0)]; let oldGrid = grids[0], gridDirty = true, oldDirty = true; const bytes = new Uint8Array(G * G * 4);
  const now = { size: 90, turn: 0, mir: 0, n: 7, w: .5, depth: 0, bend: 0, swell: 0, rings: 0, drift: 0, c: S.c.map(lin) };
  const pan = { x: 2, y: 3, vx: 0, vy: 0 }, light = { x: 0, y: 0, by: 0 };
  let seed = 1.37, seed0 = 1.37, shape0 = S.shape, wipe = null, rips = [], T = 0, W = 1, H = 1, dpr = 1, q = 1, aa = 2, level = 4, best = 5, tried = 0, slow = 0, quick = 0, beat = 16.7, full = null, idle = 0, awake = null, raf = 0, last = 0, crisp = 0, shown = false;

  const upload = (g, unit) => { for (let i = 0; i < G * G; i++) { const v = Math.round((((g.a[i] % 4) + 4) % 4) / 4 * 65536) % 65536; bytes[i * 4] = v >> 8; bytes[i * 4 + 1] = v & 255; bytes[i * 4 + 3] = 255; } gl.activeTexture(gl.TEXTURE0 + unit); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, G, G, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes); };
  const fitSize = () => clamp(Math.sqrt(innerWidth * innerHeight / 110), 60, 130);
  const size = () => { W = innerWidth; H = innerHeight; const real = devicePixelRatio || 1; dpr = full ? Math.min(real, Math.sqrt(8.4e6 / (W * H))) : Math.min(real, 2); };   // full screen: every pixel the display has, up to 4K
  const base = () => S.size || fitSize();
  const zoom = () => full ? Math.sqrt(W * H / (full.w * full.h)) : 1;   // like a video: a bigger screen shows the same picture larger, not more of it
  // picture quality, worst to best: [share of the screen's pixels, samples per pixel]
  const LEVELS = [[.4, 1], [.55, 1], [.75, 1], [1, 1], [1, 2], [1, 4]], setLevel = (n) => { level = clamp(n, 0, 5); [q, aa] = LEVELS[level]; slow = quick = 0; };

  function draw(k, samples, tapAt) {   // k = pixels per screen point
    const w = Math.round(W * k), h = Math.round(H * k); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    gl.viewport(0, 0, w, h);
    if (gridDirty) { upload(grids[S.shape], 0); gridDirty = false; } if (oldDirty) { upload(oldGrid, 1); oldDirty = false; }
    const f = (n, v) => gl.uniform1f(U[n], v);
    gl.uniform2f(U.uRes, w, h); gl.uniform2f(U.uPan, pan.x, pan.y); f('uDpr', k); f('uScale', now.size * k); f('uTurn', now.turn); f('uT', T); f('uN', now.n); f('uW', now.w); f('uSwell', now.swell); f('uBend', now.bend); f('uDepth', now.depth); f('uMir', S.mir ? S.mir : 0); f('uRings', now.rings); f('uDrift', now.drift);
    f('uSeed', seed); f('uSeed0', seed0); f('uWipe', wipe ? wipe.r * k : 1e6); gl.uniform2f(U.uWipeAt, wipe ? wipe.x * k : 0, wipe ? wipe.y * k : 0);
    gl.uniform1i(U.uShape, S.shape); gl.uniform1i(U.uShape0, shape0); gl.uniform1i(U.uAA, samples); gl.uniform1i(U.uPick, tapAt ? 1 : 0);
    const l = toField(light.x, light.y); gl.uniform2f(U.uLight, l[0], l[1]);
    const R = new Float32Array(24); rips.slice(-6).forEach((r, i) => R.set([r.x * k, r.y * k, r.r * k, r.a * k], i * 4)); gl.uniform4fv(U['uRip[0]'], R); gl.uniform3fv(U['uPal[0]'], now.c.flat());
    if (tapAt) { gl.enable(gl.SCISSOR_TEST); gl.scissor(tapAt[0], tapAt[1], 1, 1); }
    gl.drawArrays(gl.TRIANGLES, 0, 3); if (tapAt) gl.disable(gl.SCISSOR_TEST);
  }
  const toField = (x, y) => { const c = Math.cos(now.turn), s = Math.sin(now.turn); return [(x * c + y * s) / now.size + pan.x, (-x * s + y * c) / now.size + pan.y]; };
  // Ask the graphics chip which piece is under a point, so mirrors, bends and ripples are all taken into account.
  const pieceAt = (x, y) => { const k = dpr * q; draw(k, 1, [clamp(Math.floor(x * k), 0, cv.width - 1), clamp(cv.height - 1 - Math.floor(y * k), 0, cv.height - 1)]); const o = new Uint8Array(4); gl.readPixels(clamp(Math.floor(x * k), 0, cv.width - 1), clamp(cv.height - 1 - Math.floor(y * k), 0, cv.height - 1), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, o); return [o[0], o[1]]; };

  /* ---------- the clock: runs only while something is moving ---------- */
  const back = (t) => { const c = 1.35; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; };
  function tick(ms) {
    raf = 0; if (!shown) return; const dt = Math.min(.05, (ms - last) / 1000 || .016), raw = ms - last; last = ms; let busy = false;
    const e = 1 - Math.exp(-dt * 9), go = (k, v, tol = .0008) => { const d = v - now[k]; if (Math.abs(d) > tol) { now[k] += d * e; busy = true; } else now[k] = v; };
    go('size', base() * zoom(), .02); go('turn', S.turn); go('n', S.n, .004); go('w', S.w); go('depth', S.depth); go('bend', S.bend); go('swell', S.swell); go('rings', S.mode === 1 ? 1 : 0, .004); go('drift', S.mode === 2 ? 1 : 0, .004);
    S.c.forEach((h, i) => lin(h).forEach((v, j) => { const d = v - now.c[i][j]; if (Math.abs(d) > .002) { now.c[i][j] += d * e; busy = true; } else now.c[i][j] = v; }));
    for (const g of new Set([grids[S.shape], oldGrid])) if (g.live) {
      let n = 0; const D = calm.matches ? 1 : 620; for (let i = 0; i < G * G; i++) { if (g.t0[i] < 0) continue; const t = (ms - g.t0[i]) / D; if (t < 0) { n++; continue; } if (t >= 1) { g.a[i] = ((g.to[i] % 4) + 4) % 4; g.t0[i] = -1; } else { g.a[i] = g.from[i] + (g.to[i] - g.from[i]) * back(t); n++; } }
      g.live = n; if (g === grids[S.shape]) gridDirty = true; if (g === oldGrid) oldDirty = true; busy = true;
    }
    if (pan.vx || pan.vy) { if (!hands.size) { pan.x += pan.vx * dt; pan.y += pan.vy * dt; const f = Math.exp(-dt * 2.6); pan.vx *= f; pan.vy *= f; if (Math.hypot(pan.vx, pan.vy) < .02) pan.vx = pan.vy = 0; } busy = true; }
    for (const r of rips) { r.r += dt * r.v; r.a *= Math.exp(-dt * 1.5); } rips = rips.filter((r) => r.a > .25 && r.r < Math.hypot(W, H) * 1.2); if (rips.length) busy = true;
    if (wipe) { wipe.r += dt * wipe.v; wipe.v += dt * 900; if (wipe.r > Math.hypot(W, H) * 1.05) { wipe = null; } busy = true; }
    const alive = S.speed > 0 && (S.swell > 0 || S.bend > 0 || S.mode === 2 || S.shape === 3 || S.depth > 0);
    if (alive) { T += dt * S.speed * 2.2; if (S.depth > 0 && ms - light.by > 2500) { const x = Math.cos(T * .5) * W * .33, y = Math.sin(T * .37) * H * .3; light.x += (x - light.x) * dt; light.y += (y - light.y) * dt; } busy = true; }
    // Best picture that still keeps up with the display, whatever its refresh rate. Late frames step quality down; a smooth stretch tries one step up.
    if (busy && raw > 3 && raw < 250) {
      beat = clamp(Math.min(beat * 1.002, raw), 6.8, 16.9);
      if (raw > beat * 1.55) { slow++; quick = 0; } else { slow = Math.max(0, slow - .34); quick++; }
      if (slow > 7) { best = Math.max(level - 1, 0); setLevel(level - 1); tried = ms; } else if (quick * beat > 1600 && level < 5 && (level < best || ms - tried > 20000)) { best = Math.max(best, level + 1); setLevel(level + 1); tried = ms; }
    }
    draw(dpr * q, aa); clearTimeout(crisp);
    if (busy) raf = requestAnimationFrame(tick); else crisp = setTimeout(() => shown && !raf && draw(dpr, 4), 120);   // at rest, one last frame at full quality
  }
  const wake = () => { if (shown && !raf) { last = performance.now(); raf = requestAnimationFrame(tick); } };

  /* ---------- things you can do ---------- */
  const ripple = (x, y, a = 16, v = 620) => { if (!calm.matches) rips.push({ x: x - W / 2, y: y - H / 2, r: 0, a, v }); };
  const turn = (g, i, by, wait = 0) => { const t = performance.now(); g.from[i] = g.a[i]; g.to[i] = Math.round(g.t0[i] >= 0 ? g.to[i] : g.a[i]) + by; g.t0[i] = t + wait; g.live++; };
  const swap = (shape, x = W / 2, y = H / 2) => { shape0 = S.shape; seed0 = seed; oldGrid = grids[S.shape]; S.shape = shape; seed = rnd(1, 40); gridDirty = oldDirty = true; wipe = calm.matches ? null : { x: x - W / 2, y: y - H / 2, r: 0, v: 500 }; ripple(x, y, 26, 720); };
  function shuffle(x = W / 2, y = H / 2) {
    if (S.shape >= 2) swap(S.shape, x, y);
    else { const g = grids[S.shape], c = toField(x - W / 2, y - H / 2), fan = S.shape === 1; const cx = fan ? c[0] / 2 : c[0], cy = fan ? c[1] * 2 : c[1];
      for (let i = 0; i < G * G; i++) { const near = (v, m) => { const d = Math.abs((((v - m) % G) + G) % G); return Math.min(d, G - d); }, d = Math.hypot(near(i % G + .5, cx) * (fan ? 2 : 1), near((i >> 6) + .5, cy) * (fan ? .5 : 1)); turn(g, i, pick(fan ? [0, 0, 1, 2] : [-2, -1, 1, 2, 0]), calm.matches ? 0 : d * 52); }
      ripple(x, y, 14, now.size * 19); }
    if (S.sound) [0, 1, 2, 3, 4, 5].forEach((i) => pluck(Math.floor(Math.random() * 15), i * .085, .32)); wake();
  }
  function surprise() {
    const to = Math.floor(Math.random() * 4); if (to !== S.shape) swap(to);
    Object.assign(S, { n: pick([3, 5, 7, 7, 9, 11, 13]), w: rnd(.25, .75), mir: Math.random() < .3 ? pick([3, 4, 5, 6, 8]) : 0, depth: Math.random() < .5 ? rnd(.4, 1) : 0, bend: Math.random() < .4 ? rnd(.1, .7) : 0, swell: rnd(0, .9), speed: calm.matches ? 0 : rnd(.25, .8), mode: pick([0, 1, 1, 2, 2]), turn: pick([0, 0, 45, 30, -20]) * Math.PI / 180, size: Math.round(fitSize() * rnd(.7, 1.7)), c: pick(PALETTES.filter((p) => p[1] !== S.c[0])).slice(1) });
    if (to < 2) shuffle(); view(); keep(); wake();
  }
  let hintT; const hint = (t, ms = 2800) => { const p = $('#ph'); p.textContent = t; p.classList.add('on'); clearTimeout(hintT); hintT = setTimeout(() => p.classList.remove('on'), ms); };
  const mouse = matchMedia('(hover:hover)');
  /* full screen, the way a video player does it: controls fade when the mouse rests, and the screen stays awake */
  const stage = $('#fs'), FS = () => document.fullscreenElement || document.webkitFullscreenElement || null, goFull = stage.requestFullscreen || stage.webkitRequestFullscreen; let leftAt = 0;
  if (!goFull || !(document.fullscreenEnabled || document.webkitFullscreenEnabled)) dlg.classList.add('nofs');
  const toggleFull = () => { if (FS()) return (document.exitFullscreen || document.webkitExitFullscreen).call(document); if (!goFull) return; full0 = { w: innerWidth, h: innerHeight }; const r = goFull.call(stage, { navigationUI: 'hide' }); r?.catch?.(() => hint('This browser didn’t allow full screen')); };
  const stir = () => { dlg.classList.remove('idle'); clearTimeout(idle); if (full) idle = setTimeout(function rest() { if (hands.size || pm.matches(':hover') || pm.classList.contains('peek') || document.activeElement?.type === 'color') idle = setTimeout(rest, 1200); else dlg.classList.add('idle'); }, 2600); };
  const keepAwake = async (on) => { try { if (on && !awake) { awake = await navigator.wakeLock?.request('screen'); awake?.addEventListener('release', () => awake = null); } else if (!on) { await awake?.release(); awake = null; } } catch { awake = null; } };
  const fullChanged = () => { const on = FS() === stage; if (!on && full) leftAt = performance.now(); full = on ? full0 : null; dlg.classList.toggle('full', on); const b = $('[data-do=full]'); b.innerHTML = svg(on ? '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>' : '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'); b.setAttribute('aria-label', on ? 'Leave full screen' : 'Full screen'); if (!on) dlg.classList.remove('hid'); setLevel(4); best = 5; size(); keepAwake(on); stir(); cv.focus({ preventScroll: true }); wake(); };
  let full0 = null; document.addEventListener('fullscreenchange', fullChanged); document.addEventListener('webkitfullscreenchange', fullChanged);
  dlg.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse' || e.movementX || e.movementY) stir(); }); dlg.addEventListener('pointerdown', stir);
  const hide = (h) => { dlg.classList.toggle('hid', h); if (h) { cv.focus(); hint(mouse.matches ? 'Press H or Esc to bring the controls back' : 'Press and hold to bring the controls back'); } else $('#ph').classList.remove('on'); };
  const hidden = () => dlg.classList.contains('hid');
  const shut = () => dlg.close();
  /* Save what is on screen as the trip's background: one still picture, darkened just enough for white text to read on it. */
  function save() {
    draw(Math.min(dpr, Math.sqrt(2e6 / (W * H))), 4);
    const w = cv.width, h = cv.height, c = document.createElement('canvas'), x = c.getContext('2d'); c.width = w; c.height = h; x.drawImage(cv, 0, 0); wake();
    const lum = (p) => p.reduce((s, v, i) => s + (v <= 10 ? v / 3295 : ((v / 255 + .055) / 1.055) ** 2.4) * [.2126, .7152, .0722][i], 0), mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
    const t = document.createElement('canvas'), y = t.getContext('2d'); t.width = t.height = 96; y.imageSmoothingEnabled = false; y.drawImage(c, 0, 0, 96, 96);
    const d = y.getImageData(0, 0, 96, 96).data, px = []; for (let i = 0; i < d.length; i += 4) px.push([d[i], d[i + 1], d[i + 2]]); px.sort((a, b) => lum(a) - lum(b));
    let dark = px[Math.floor(px.length * .03)]; while (lum(dark) > .03) dark = dark.map((v) => v * .9);
    const top = px[Math.floor(px.length * .98)]; let a = 0; while (a < .9 && lum(mix(top, dark, a)) > .18) a += .02;   // .18 is where white text reaches 4.5 to 1
    const rgb = dark.map(Math.round), hex = '#' + rgb.map((v) => v.toString(16).padStart(2, '0')).join('');
    x.fillStyle = `rgba(${rgb},${a})`; x.fillRect(0, 0, w, h);
    if (!host.art.set({ i: c.toDataURL('image/jpeg', .82), c: hex })) return hint('There’s no room on this device to save it');
    shut(); host.toast('Saved as your background');
  }
  const waves = () => { host.art.set(null); shut(); host.toast('The waves are back'); };
  const acts = { shuffle: () => shuffle(), surprise, save, waves, full: toggleFull, hide: () => hide(true), exit: shut };

  /* ---------- the controls ---------- */
  const pct = (v) => Math.round(v * 100) + '%';
  const SL = {
    size: ['Size', 30, 320, 1, () => Math.round(base()), (v) => S.size = v, (v) => Math.round(v / fitSize() * 100) + '%'],
    mir: ['Mirrors', 0, 12, 1, () => S.mir, (v) => S.mir = v === 1 ? 2 : v, (v) => v ? String(v) : 'Off'],
    turn: ['Angle', -90, 90, 1, () => Math.round(S.turn * 180 / Math.PI), (v) => S.turn = v * Math.PI / 180, (v) => v + '°'],
    n: ['Wavelength', 1, 10, 1, () => (23 - S.n) / 2, (v) => S.n = 23 - v * 2, (v) => ['Tiny', 'Tiny', 'Short', 'Short', 'Short', 'Medium', 'Medium', 'Medium', 'Long', 'Huge'][v - 1]],
    w: ['Thickness', .08, .92, .01, () => S.w, (v) => S.w = v, pct], depth: ['3D depth', 0, 1, .01, () => S.depth, (v) => S.depth = v, pct],
    speed: ['Speed', 0, 1, .01, () => S.speed, (v) => S.speed = v, (v) => v ? pct(v) : 'Still'], swell: ['Swell', 0, 1, .01, () => S.swell, (v) => S.swell = v, pct], bend: ['Bend', 0, 1, .01, () => S.bend, (v) => S.bend = v, pct],
  };
  const slider = (k) => { const [l, a, b, st, get, , say] = SL[k], v = clamp(get(), a, b); return `<label class="sl"><span>${l}</span><input type="range" data-k="${k}" min="${a}" max="${b}" step="${st}" value="${v}" style="--at:${(v - a) / (b - a) * 100}%" aria-valuetext="${say(v)}"><output>${say(v)}</output></label>`; };
  let tab = 1;
  const PANES = [
    () => `<div class="shp">${SHAPES.map((n, i) => `<button data-shape="${i}" aria-pressed="${S.shape === i}">${n}</button>`).join('')}</div>` + slider('size') + slider('mir') + slider('turn'),
    () => slider('n') + slider('w') + slider('depth'),
    () => `<div class="pals">${PALETTES.map((p, i) => `<button data-pal="${i}" aria-label="${p[0]}" title="${p[0]}" aria-pressed="${p.slice(1).join() === S.c.join()}"><span>${p.slice(1).map((c) => `<i style="background:${c}"></i>`).join('')}</span></button>`).join('')}</div><div class="cus"><span>Your own</span>${S.c.map((c, i) => `<input type="color" data-c="${i}" value="${c}" aria-label="${i ? 'Line color ' + i : 'Background color'}">`).join('')}</div><div class="md" role="group" aria-label="How colors are used">${['Solid', 'By ring', 'Drifting'].map((t, i) => `<button data-mode="${i}" aria-pressed="${S.mode === i}">${t}</button>`).join('')}</div>`,
    () => slider('speed') + slider('swell') + slider('bend') + `<div class="pair"><button data-do="sound" aria-pressed="${S.sound}">${S.sound ? 'Sound is on' : 'Turn on sound'}</button><button data-do="reset">Start over</button></div>`,
  ];
  function view() { const y = pp.scrollTop, x = pp.querySelector('.pals')?.scrollLeft || 0, f = document.activeElement, key = f && pp.contains(f) && ['shape', 'pal', 'mode', 'do', 'c', 'k'].map((k) => f.dataset[k] !== undefined && `[data-${k}="${f.dataset[k]}"]`).find(Boolean); pm.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', +b.dataset.tab === tab)); pp.innerHTML = `<div>${PANES[tab]()}</div>`; pp.scrollTop = y; if (pp.querySelector('.pals')) pp.querySelector('.pals').scrollLeft = x; if (key) pp.querySelector(key)?.focus({ preventScroll: true }); }
  pm.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.tab) { tab = +d.tab; view(); pp.scrollTop = 0; } else if (d.do === 'sound') { S.sound = !S.sound; if (S.sound) pluck(5); view(); } else if (d.do === 'reset') { const from = S.shape; S = { ...START, shape: from, speed: calm.matches ? 0 : START.speed }; pan.vx = pan.vy = 0; if (from) swap(0); grids[0].a.forEach((_, i) => turn(grids[0], i, 0)); grids[0].to = Float32Array.from(grids[0].to, (_, i) => first(i % G, i >> 6)); view(); } else if (d.do) return acts[d.do]();
    else if (d.shape) { if (+d.shape !== S.shape) swap(+d.shape); view(); } else if (d.pal) { S.c = PALETTES[d.pal].slice(1); view(); } else if (d.mode) { S.mode = +d.mode; view(); }
    keep(); wake();
  });
  pm.addEventListener('input', (e) => {
    const t = e.target, d = t.dataset; if (d.k) { const c = SL[d.k], v = +t.value; c[5](v); const o = c[6](v); t.nextElementSibling.textContent = o; t.setAttribute('aria-valuetext', o); t.style.setProperty('--at', (v - c[1]) / (c[2] - c[1]) * 100 + '%'); } else if (d.c) { S.c = S.c.map((c, i) => i === +d.c ? t.value : c); pp.querySelectorAll('[data-pal]').forEach((b) => b.setAttribute('aria-pressed', false)); }
    keep(); wake();
  });
  pm.addEventListener('pointerdown', (e) => { if (e.target.type !== 'range') return; const row = e.target.closest('.sl'); row.classList.add('now'); const t = setTimeout(() => pm.classList.add('peek'), 160), end = () => { clearTimeout(t); pm.classList.remove('peek'); row.classList.remove('now'); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); }; addEventListener('pointerup', end); addEventListener('pointercancel', end); });

  /* ---------- fingers and mouse: tap turns a piece, drag moves, pinch resizes and twists ---------- */
  const hands = new Map(); let moved = false, hold = 0, pinch = null;
  const two = () => { const [a, b] = [...hands.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), a: Math.atan2(b.y - a.y, b.x - a.x) }; };
  const shift = (dx, dy) => { const c = Math.cos(now.turn), s = Math.sin(now.turn); return [(dx * c + dy * s) / now.size, (-dx * s + dy * c) / now.size]; };
  cv.addEventListener('pointerdown', (e) => {
    try { cv.setPointerCapture(e.pointerId); } catch { } hands.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: e.timeStamp }); pan.vx = pan.vy = 0; clearTimeout(hold);
    if (hands.size === 1) { moved = false; if (hidden()) hold = setTimeout(() => { if (!moved && hands.size === 1) { moved = true; hide(false); } }, 550); } else { moved = true; pinch = { ...two(), size: base(), turn: S.turn }; }
  });
  cv.addEventListener('pointermove', (e) => {
    if (S.depth > 0 && (hands.size || e.pointerType === 'mouse')) { light.x = e.clientX - W / 2; light.y = e.clientY - H / 2; light.by = performance.now(); wake(); }
    const h = hands.get(e.pointerId); if (!h) return; const dx = e.clientX - h.x, dy = e.clientY - h.y;
    if (hands.size === 1) { if (!moved && Math.hypot(e.clientX - h.sx, e.clientY - h.sy) < 9) return; if (!moved) { moved = true; clearTimeout(hold); } const [a, b] = shift(dx, dy), dt = Math.max(.008, (e.timeStamp - h.t) / 1000); pan.x -= a; pan.y -= b; pan.vx = pan.vx * .6 - a / dt * .4; pan.vy = pan.vy * .6 - b / dt * .4; h.x = e.clientX; h.y = e.clientY; h.t = e.timeStamp; wake(); }
    else { h.x = e.clientX; h.y = e.clientY; if (pinch && hands.size === 2) { const t = two(); S.size = clamp(pinch.size * t.d / pinch.d, 30, 320); let a = t.a - pinch.a; a = Math.atan2(Math.sin(a), Math.cos(a)); if (Math.abs(a) > .12 || pinch.tw) { pinch.tw = true; S.turn = clamp(pinch.turn + a, -Math.PI / 2, Math.PI / 2); } wake(); } }
  });
  const lift = (e) => {
    const h = hands.get(e.pointerId); if (!h) return; hands.delete(e.pointerId); clearTimeout(hold);
    if (!hands.size) { if (e.type === 'pointerup' && !moved) tap(e.clientX, e.clientY); else if (e.timeStamp - h.t > 90) pan.vx = pan.vy = 0; if (pinch) { pinch = null; view(); keep(); } wake(); } else { moved = true; for (const v of hands.values()) v.t = e.timeStamp; }
  };
  cv.addEventListener('pointerup', lift); cv.addEventListener('pointercancel', lift); cv.addEventListener('contextmenu', (e) => e.preventDefault());
  function tap(x, y) { const [a, b] = pieceAt(x, y); if (S.shape < 3) turn(grids[S.shape], b * G + a, 1); ripple(x, y); if (S.sound) pluck(a + b * 2); wake(); }
  cv.addEventListener('wheel', (e) => { e.preventDefault(); S.size = clamp(base() * Math.exp(-e.deltaY * .0016), 30, 320); if (tab === 0) view(); keep(); wake(); }, { passive: false });

  /* ---------- keyboard ---------- */
  const space = (e) => e.key === ' ' || e.code === 'Space';
  dlg.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (space(e)) { e.preventDefault(); if (!e.repeat) shuffle(); return; }
    if (e.key === 'Escape') { e.preventDefault(); if (FS()) return toggleFull(); if (performance.now() - leftAt < 400) return; return hidden() ? hide(false) : shut(); }
    if (e.target.type === 'color') return; const k = e.key.toLowerCase();
    if (k === 'f') { if (!e.repeat) toggleFull(); } else if (k === 'h') hide(!hidden()); else if (k === 'r') surprise(); else if (k === 'c') { const i = PALETTES.findIndex((p) => p.slice(1).join() === S.c.join()); S.c = PALETTES[(i + 1) % PALETTES.length].slice(1); view(); keep(); wake(); } else if (k >= '1' && k <= '4') { if (+k - 1 !== S.shape) { swap(+k - 1); view(); keep(); wake(); } } else return;
    e.preventDefault();
  });
  dlg.addEventListener('keyup', (e) => { if (space(e)) e.preventDefault(); });   // so Space never also presses the focused button
  dlg.addEventListener('cancel', (e) => { if (FS() || performance.now() - leftAt < 400) e.preventDefault(); else if (hidden()) { e.preventDefault(); hide(false); } });
  dlg.addEventListener('close', () => { shown = false; if (FS()) toggleFull(); clearTimeout(idle); dlg.classList.remove('idle'); cancelAnimationFrame(raf); raf = 0; clearTimeout(crisp); dlg.classList.remove('hid'); hands.clear(); });
  addEventListener('resize', () => { if (shown) { size(); wake(); } });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') return; if (full) keepAwake(true); wake(); });

  setup(); fullChanged();
  return { open() { $('[data-do=waves]').hidden = !host.art.get(); size(); shown = true; dlg.classList.remove('hid'); dlg.showModal(); view(); cv.focus({ preventScroll: true }); setLevel(4); now.size = base() * (calm.matches ? 1 : 1.35); now.w = calm.matches ? S.w : .08; wake(); } };
}
