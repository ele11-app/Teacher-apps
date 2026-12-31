/*! Liquid Glass, (c) 2026 tombanaszek1-sketch, MIT license. https://github.com/tombanaszek1-sketch/liquid-glass-skill
    Changed for ILAW, marked "ILAW". */
// liquid-glass.js: real refracting glass for web pages (WebGL2, no dependencies).
//
//   import { initLiquidGlass } from './liquid-glass.js';
//   initLiquidGlass();
//
// <section data-glass-stage data-backdrop="silk|type|bokeh|grid|ember|city|pool|blue|code|gold|map|sunset|image">
//   ... any HTML; elements with data-glass="panel" or data-glass="lens" become glass ...
// </section>
//
// Every [data-glass] element is drawn by a shader that refracts the stage backdrop: SDF of the
// element's rounded rect (radius from CSS), backdrop pulled outward along a smooth normal (thick
// convex lens), per-channel dispersion, soft rim light. Lenses refract inward like a magnifier and
// also see panels and [data-fill] shapes (slider tracks, toggle tracks). data-glass="thick" is ray
// traced through a real slab (magnifies, mirrors at the rim, tilts in 3D, ripples). See SKILL.md.

const DPR_CAP = 1.75;
const MAX_P = 2, MAX_F = 2, MAX_L = 2, MAX_K = 16;   // ILAW: only thick slabs, but more of them (the sum must stay small for old phones)
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

// backdrop kinds, usable by name in data-backdrop / data-tile
const KIND = { silk: 0, type: 1, bokeh: 2, grid: 3, ember: 4, city: 5, pool: 6, blue: 7, code: 8, gold: 9, map: 10, sunset: 11, image: 12 };
const KINDS = ['SILK', 'TYPE', 'BOKEH', 'GRID', 'EMBER STRIPES', 'CITY AT NIGHT', 'POOL', 'BLUE STRIPES', 'CODE EDITOR', 'GOLD SILK', 'MAP', 'SUNSET', 'IMAGE'];
const kindOf = (v) => (v in KIND ? KIND[v] : Number.isFinite(+v) ? +v : 0);
const SHAPE = { sphere: 0, pill: 1, blob: 2 };
const makeCanvas = (el, cls) => {
  const c = document.createElement('canvas');
  c.className = cls;
  c.setAttribute('aria-hidden', 'true');
  el.prepend(c);
  return c;
};

const VS = `#version 300 es
layout(location=0) in vec2 a;
void main(){ gl_Position = vec4(a, 0., 1.); }`;

// Text rows: outlined GLASS / grey REFRACT alternate, the centre row is glowing orange GLASS.
const ROWS_GLSL = `
uniform sampler2D uText;
float gLod = 0.;   // > 0: read the lettering pre-blurred (CSS-blur side of the 3D split)
float textA(vec2 uv){ return gLod > 0. ? textureLod(uText, uv, gLod).a : texture(uText, uv).a; }
vec3 rowsAt(vec2 q, float rowH, float speed){
  float row = floor(q.y / rowH + .5);
  float yIn = fract(q.y / rowH + .5);
  float which = row == 0. ? 2. : (mod(row, 2.) > .5 ? 1. : 0.);
  float dir = mod(row, 2.) > .5 ? -1. : 1.;
  float x = (q.x + dir * uTime * speed + row * rowH * 1.3) / (rowH * 8.);
  float a = textA(vec2(fract(x), (which + 1. - yIn) / 4.));
  vec3 orange = vec3(1., .36, .1);
  vec3 ink = which > 1.5 ? orange : which > .5 ? vec3(.17) : vec3(.33);
  vec3 c = mix(vec3(.03), ink, a);
  float x0 = (q.x + uTime * speed) / (rowH * 8.);
  float halo = textureLod(uText, vec2(fract(x0), 2.5 / 4.), 6.).a;
  c += orange * exp(-abs(q.y) / rowH * 2.4) * (.18 + .5 * halo);
  return c;
}`;

const BG_FS = `#version 300 es
precision highp float;
out vec4 o;
uniform vec2 uRes; uniform float uTime; uniform int uKind; uniform float uDpr;
uniform sampler2D uCode;
uniform int uNT; uniform vec4 uTR[8]; uniform int uTK[8]; uniform float uTRad;
uniform sampler2D uImg; uniform vec2 uImgSize; uniform vec4 uCrop;   // ILAW: uCrop: the canvas is a window over a larger picture (offset, size)
// photo / video / canvas backdrop (kind 12)
vec2 gRes;   // size of the region being painted: the canvas, or one tile
${ROWS_GLSL}

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

// satin: curving folds of varying width, glossy crests, darker creases
vec3 silk(vec2 p, vec3 dark, vec3 mid, vec3 lime, vec3 hi){
  float t = uTime * .12;
  vec2 q = p;
  q += .42 * vec2(sin(p.y * 1.1 + t), sin(p.x * .9 - t * .8));
  q += .18 * vec2(sin(q.y * 2.3 - t * 1.3), sin(q.x * 2.1 + t));
  float ph = 26. * (q.x * .5 + q.y * .87) + 3.2 * sin(length(q - vec2(-1.3, -1.1)) * 2.4 - t * 2.) + 1.2 * sin(q.x * 3.1 + t);
  float h = sin(ph), s = cos(ph);
  vec3 c = mix(dark, mid, smoothstep(-1., .9, h));
  c += lime * pow(max(s, 0.), 2.) * .38 + hi * pow(max(s, 0.), 14.) * .3;
  c *= .8 + .2 * sin(ph * .37 + q.y * 2.);
  float glow = smoothstep(1.8, -.4, length(p - vec2(.35, -.3)));
  c *= .62 + .55 * glow;
  c *= smoothstep(1.4, .25, p.y) * .45 + .55;
  return c;
}

vec3 bokeh(vec2 p){
  vec3 c = vec3(.02, .015, .012);
  for (int i = 0; i < 22; i++) {
    float fi = float(i);
    vec2 o2 = vec2(hash(vec2(fi, 1.)) * 3.2 - 1.6, hash(vec2(fi, 7.)) * 2.4 - 1.2);
    o2 += .08 * vec2(sin(uTime * .3 + fi), cos(uTime * .25 + fi * 1.7));
    float r = .08 + .17 * hash(vec2(fi, 3.));
    vec3 col = mix(vec3(1., .38, .1), vec3(1., .78, .55), hash(vec2(fi, 9.)));
    c += col * smoothstep(r, r * .8, length(p - o2)) * (.25 + .5 * hash(vec2(fi, 5.)));
  }
  return c;
}

vec3 grid(vec2 q){
  vec2 g = (q + vec2(uTime * 14., uTime * 5.)) / 56.;
  vec2 id = floor(g);
  vec3 base = mod(id.x + id.y, 2.) > .5 ? vec3(.92, .91, .87) : vec3(.06);
  return mix(base, vec3(1., .36, .1), step(.86, hash(id)));
}

vec3 stripes(vec2 q, vec3 dark, vec3 base, vec3 hi){
  float s = (q.x * .7 + q.y + uTime * 12.) / 52.;
  float v = sin(s * 6.2832), d = cos(s * 6.2832);
  vec3 c = mix(dark, base, smoothstep(-.7, .9, v));
  c += hi * pow(max(d, 0.), 10.) * .7;
  vec2 p = q / gRes * uDpr - .5;
  return c * (1. - dot(p, p) * 1.1);
}

vec3 city(vec2 q){
  float H = gRes.y / uDpr;
  vec3 c = mix(vec3(.05, .07, .16), vec3(.01, .015, .04), q.y / H);
  float col = floor(q.x / 64.);
  float top = H * (.18 + .42 * hash(vec2(col, 2.)));
  if (q.y < top) {
    c = vec3(.02, .025, .05);
    vec2 cell = floor(vec2(q.x, q.y) / vec2(9., 13.));
    vec2 f = fract(vec2(q.x, q.y) / vec2(9., 13.));
    float lit = step(.66, hash(cell + col * 13.1));
    float win = step(.2, f.x) * step(f.x, .8) * step(.25, f.y) * step(f.y, .75);
    vec3 wc = hash(cell * 1.7) > .3 ? vec3(1., .78, .42) : vec3(.55, .8, 1.);
    c += wc * lit * win * .9;
  }
  float road = smoothstep(70., 0., q.y);
  float streak = smoothstep(.85, 1., sin(q.x * .05 - uTime * 3. + floor(q.y / 9.) * 2.));
  c += road * streak * (mod(floor(q.y / 9.), 2.) > .5 ? vec3(1., .15, .1) : vec3(1., .95, .85)) * .9;
  return c;
}

vec3 pool(vec2 q){
  float t = uTime * .8;
  vec3 c = vec3(.04, .58, .7);
  vec2 f = abs(fract(q / 44.) - .5);
  c = mix(c, vec3(.02, .38, .5), smoothstep(.46, .5, max(f.x, f.y)) * .8);
  vec2 w = q / 70. + .5 * vec2(sin(q.y / 60. + t), cos(q.x / 75. + t * 1.2));
  float k = abs(sin(w.x * 2.4 + sin(w.y * 1.7 + t)) + sin(w.y * 2.7 + sin(w.x * 1.3 - t)));
  c += vec3(.75, 1., 1.) * pow(1. - min(k, 1.), 5.) * .75;
  float W = gRes.x / uDpr;
  c = mix(c, vec3(.03, .12, .45), smoothstep(14., 10., abs(q.x - W * .62)) * .9);
  return c;
}

// light street map: blocks, roads, a few parks, a river with bridges, slow pan
vec3 mapTiles(vec2 q){
  vec2 p = q + vec2(uTime * 6., uTime * 3.);
  vec2 r = mat2(.966, -.259, .259, .966) * p;
  vec2 cell = floor(r / 86.), f = fract(r / 86.);
  float h = hash(cell);
  vec3 c = h > .84 ? vec3(.7, .86, .6) : h > .76 ? vec3(.89, .86, .8) : vec3(.94, .92, .87);
  float minor = min(f.x, f.y);
  c = mix(c, vec3(.995), step(minor, .075));
  vec2 big = abs(fract(r / 344.) - .5);
  c = mix(c, vec3(1., .86, .52), step(.485, max(big.x, big.y)));
  float river = abs(p.y - gRes.y / uDpr * .3 - 70. * sin(p.x * .007));
  float bridge = step(minor, .075) * step(.5, mod(cell.x, 2.));
  c = mix(c, vec3(.62, .8, .96), smoothstep(40., 37., river) * (1. - bridge));
  return c;
}

// sunset over the sea: the "video" behind the player
vec3 sunset(vec2 q){
  float H = gRes.y / uDpr, W = gRes.x / uDpr, y = q.y / H, hz = .4;
  if (y > hz) {
    vec3 c = mix(vec3(1., .55, .24), vec3(.1, .09, .2), smoothstep(hz, 1., y));
    c += vec3(1., .78, .5) * exp(-(y - hz) * 14.) * .55;
    float ds = length(q - vec2(W * .5, H * (hz + .1)));
    return c + vec3(1., .88, .62) * smoothstep(44., 38., ds) + vec3(1., .6, .3) * exp(-ds / 90.) * .45;
  }
  vec3 sea = mix(vec3(.04, .07, .13), vec3(.38, .2, .16), smoothstep(0., hz, y));
  float wave = sin(q.y * .9 + sin(q.x * .02 + uTime) * 3. + uTime * 2.);
  float lane = exp(-abs(q.x - W * .5) / (40. + (hz * H - q.y) * .9));
  return sea + vec3(1., .7, .4) * smoothstep(.8, 1., wave) * lane * 1.3;
}

vec3 code(vec2 q){
  vec2 uv = vec2(q.x, gRes.y / uDpr - q.y + uTime * 18.) / 780.;
  vec4 s = texture(uCode, fract(uv));
  return mix(vec3(.035, .045, .07), s.rgb, s.a);
}

vec3 pattern(int kind, vec2 fc, vec2 org){
  vec2 q = (fc - org) / uDpr;
  vec2 p = (fc - org - .5 * gRes) / gRes.y * 2.;
  if (kind == 0) return silk(p, vec3(.02, .15, .04), vec3(.15, .66, .21), vec3(.42, 1., .36), vec3(.85, 1., .8));
  if (kind == 9) return silk(p * .8 + .3, vec3(.22, .08, 0.), vec3(.86, .46, .06), vec3(1., .74, .28), vec3(1., .95, .78)) * 1.15;
  if (kind == 1) return rowsAt(q - .5 * gRes / uDpr, clamp(gRes.y / uDpr / 7.5, 48., 150.), 26.);
  if (kind == 2) return bokeh(p);
  if (kind == 3) return grid(q);
  if (kind == 4) return stripes(q, vec3(.13, .02, 0.), vec3(.95, .3, .06), vec3(1., .7, .45));
  if (kind == 5) return city(q);
  if (kind == 6) return pool(q);
  if (kind == 7) return stripes(q, vec3(.01, .03, .2), vec3(.08, .32, 1.), vec3(.6, .8, 1.));
  if (kind == 10) return mapTiles(q);
  if (kind == 11) return sunset(q);
  if (kind == 12) {
    // object-fit: cover
    if (uImgSize.x < 1.) return vec3(.04);
    if (uCrop.z > 0.) return texture(uImg, 1. - abs(1. - mod((fc + uCrop.xy) / uCrop.zw, 2.))).rgb;
    float s = max(gRes.x / uImgSize.x, gRes.y / uImgSize.y);
    return texture(uImg, (fc - org - .5 * gRes) / (uImgSize * s) + .5).rgb;
  }
  return code(q);
}

float sdTile(vec2 p, vec4 R, float r){ vec2 q = abs(p - R.xy) - R.zw + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }

void main(){
  vec2 fc = gl_FragCoord.xy;
  gRes = uRes;
  if (uNT == 0) { o = vec4(pattern(uKind, fc, vec2(0.)), 1.); return; }
  // tiled stage: each [data-tile] frame gets its own backdrop, the page shows between them
  vec3 c = vec3(.039, .043, .039);
  for (int i = 0; i < 8; i++) {
    if (i >= uNT) break;
    vec4 R = uTR[i];
    float sd = sdTile(fc, R, uTRad);
    if (sd < 1.) {
      gRes = 2. * R.zw;
      c = mix(c, pattern(uTK[i], fc, R.xy - R.zw), clamp(.5 - sd, 0., 1.));
    }
  }
  o = vec4(c, 1.);
}`;

const COMP_FS = `#version 300 es
precision highp float;
out vec4 o;
uniform sampler2D uBg; uniform vec2 uRes; uniform float uDpr;
uniform int uNP; uniform vec4 uPR[${MAX_P}]; uniform vec4 uPP[${MAX_P}]; uniform vec4 uPT[${MAX_P}];
uniform int uNF; uniform vec4 uFR[${MAX_F}]; uniform vec4 uFC[${MAX_F}];
uniform int uNL; uniform vec4 uLR[${MAX_L}]; uniform vec4 uLP[${MAX_L}]; uniform vec4 uLT[${MAX_L}];
uniform float uSplit; uniform float uTime;
uniform vec4 uBlob; // 3D blob: centre xy, radius (0 = off)
uniform vec4 uG;   // refract scale, dispersion, rim light, frost add
uniform vec4 uG2;  // bezel scale, blur lod, tint scale, shadow
// thick glass: rect, (depth, bezel, mag, radius), tint, (tilt x, tilt y, tap x, tap y), (tap age, tap strength)
uniform int uNK; uniform vec4 uKR[${MAX_K}]; uniform vec4 uKP[${MAX_K}]; uniform vec4 uKT[${MAX_K}]; uniform vec4 uKQ[${MAX_K}]; uniform vec4 uKA[${MAX_K}];
uniform vec4 uCrop; uniform vec2 uFluid; uniform vec4 uDrop[10];   // ILAW: ripples under the hand: place on the glass, age, strength

float sdRR(vec2 p, vec4 R, float r){ vec2 q = abs(p - R.xy) - R.zw + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
vec2 gradRR(vec2 p, vec4 R, float r){
  vec2 e = vec2(.5, 0.);
  return normalize(vec2(sdRR(p + e.xy, R, r) - sdRR(p - e.xy, R, r), sdRR(p + e.yx, R, r) - sdRR(p - e.yx, R, r)) + 1e-5);
}
vec3 bgL(vec2 px, float lod){ return textureLod(uBg, px / uRes, lod).rgb; }
vec3 blurBg(vec2 px, float lod){
  vec3 s = vec3(0.); float rad = exp2(lod) * .9;
  for (int i = 0; i < 12; i++) { float fi = float(i); float a = fi * 2.39996; float r = sqrt((fi + .5) / 12.) * rad; s += bgL(px + vec2(cos(a), sin(a)) * r, lod); }
  return s / 12.;
}

// Smooth interior field: distance to the edge (>= 0 inside) and outward normal.
// The exact SDF of a rounded rect has a normal jump on the corner diagonals, which shows
// up as a hard crease in the glass; a soft-min of the two axis distances keeps contours
// and normals smooth. Pills and circles keep the exact SDF (smooth where the lens bends).
float field(vec2 px, vec4 R, float r, out vec2 n){
  vec2 q = px - R.xy;
  if (r > min(R.z, R.w) - 1.) { n = gradRR(px, R, r); return max(-sdRR(px, R, r), 0.); }
  float K = max(.42 * r, 1.);
  vec2 e = max(R.zw - abs(q), 0.);
  float m = min(e.x, e.y);
  vec2 w = exp(-(e - m) / K);
  n = normalize(vec2(q.x >= 0. ? w.x : -w.x, q.y >= 0. ? w.y : -w.y));
  return max(m - K * log(w.x + w.y), 0.);
}

// soft specular rim: strong top left, weaker bottom right, no hard outline
vec3 rimLight(vec2 n, float d, float k){
  float f = dot(n, normalize(vec2(-.62, .78)));
  float edge = exp(-d / (2.2 * uDpr));
  float hl = edge * (.08 + .85 * max(f, 0.) + .4 * max(-f, 0.));
  float glow = pow(k, 3.) * (.16 * max(f, 0.) + .06 * max(-f, 0.));
  return vec3(hl + glow) * uG.z;
}
// lens profile: 0 in the flat centre, 1 at the rim, steep near the edge
float bendAt(float k){ return mix(k * k, 1. - sqrt(max(1. - k * k, 0.)), .55); }

// CSS backdrop-filter: blur() + white wash + 1px border
vec3 cssBlur(vec3 c, vec4 T, float d, vec2 px, vec4 R){
  c = mix(c, vec3(1.), .13);
  c = mix(c, T.rgb, T.a * .7);
  c += .05 * clamp((px.y - R.y) / R.w, -1., 1.);
  return c + (1. - smoothstep(0., 1.2 * uDpr, d)) * .24;
}

vec3 panelGlass(int i, vec2 px){
  vec4 R = uPR[i], P = uPP[i], T = uPT[i];
  float d = max(-sdRR(px, R, P.w), 0.);
  if (px.x < uSplit) return cssBlur(blurBg(px, uG2.y), T, d, px, R);
  vec2 n;
  float fd = field(px, R, P.w, n);
  float bez = max(min(P.y * uG2.x, min(R.z, R.w)), 1.);
  float k = 1. - clamp(fd / bez, 0., 1.);
  float b = bendAt(k);
  // outward: the rim shows the backdrop around the panel, squeezed in
  vec2 o1 = n * P.x * uG.x * b;
  float ds = uG.y * b;   // dispersion grows toward the rim
  float lod = P.z + uG.w;
  vec3 c;
  if (lod > .3) c = vec3(blurBg(px + o1 * (1. + ds), lod).r, blurBg(px + o1, lod).g, blurBg(px + o1 * (1. - ds), lod).b);
  else c = vec3(bgL(px + o1 * (1. + ds), 0.).r, bgL(px + o1, 0.).g, bgL(px + o1 * (1. - ds), 0.).b);
  c *= 1. - .2 * b - .1 * b * max(-n.y, 0.);
  c = mix(c, T.rgb, T.a * uG2.z);
  return c + rimLight(gradRR(px, R, P.w), d, k);
}

float panelShadow(vec2 px){
  float s = 0.;
  for (int i = 0; i < ${MAX_P}; i++) {
    if (i >= uNP) break;
    float sd = sdRR(px + vec2(0., 12. * uDpr), uPR[i], uPP[i].w);
    s = max(s, 1. - smoothstep(-10. * uDpr, 34. * uDpr, sd));
  }
  return s * uG2.w;
}

// backdrop + panels + flat fills: what the lenses look through
vec3 sceneAt(vec2 px){
  vec3 c = bgL(px, 0.) * (1. - panelShadow(px));
  int top = -1; float tsd = 1e9;
  for (int i = 0; i < ${MAX_P}; i++) {
    if (i >= uNP) break;
    float sd = sdRR(px, uPR[i], uPP[i].w);
    if (sd < 1.) { top = i; tsd = sd; }
  }
  if (top >= 0) c = mix(c, panelGlass(top, px), clamp(.5 - tsd, 0., 1.));
  for (int i = 0; i < ${MAX_F}; i++) {
    if (i >= uNF) break;
    vec4 R = uFR[i];
    float sd = sdRR(px, R, min(R.z, R.w));
    c = mix(c, uFC[i].rgb, clamp(.5 - sd, 0., 1.) * uFC[i].a);
  }
  return c;
}

vec3 lensGlass(int i, vec2 px){
  vec4 R = uLR[i], P = uLP[i], T = uLT[i];
  float d = max(-sdRR(px, R, P.w), 0.);
  if (px.x < uSplit) {
    vec3 s = vec3(0.); float rad = 9. * uDpr;
    for (int j = 0; j < 8; j++) { float fj = float(j); float a = fj * 2.39996; float r = sqrt((fj + .5) / 8.) * rad; s += sceneAt(px + vec2(cos(a), sin(a)) * r); }
    return cssBlur(s / 8., T, d, px, R);
  }
  vec2 n;
  float fd = field(px, R, P.w, n);
  float hmin = min(R.z, R.w);
  float bez = max(min(P.y * uG2.x, hmin), 1.);
  float k = 1. - clamp(fd / bez, 0., 1.);
  float b = bendAt(k);
  // inward (magnifier): a lens sitting on a panel must not pull in what lies outside it,
  // capped so the rim never samples past the centre
  vec2 sp = R.xy + (px - R.xy) / P.z;
  vec2 o1 = -n * min(P.x * uG.x, hmin * .55) * b;
  float ds = uG.y * b;
  vec3 c = vec3(sceneAt(sp + o1 * (1. + ds)).r, sceneAt(sp + o1).g, sceneAt(sp + o1 * (1. - ds)).b);
  c *= 1. - .22 * b;
  c = c * 1.04 + .02;
  c = mix(c, T.rgb, T.a * uG2.z);
  float spec = pow(max(1. - length((px - R.xy - vec2(-.38, .42) * R.zw) / (R.zw * .28)), 0.), 2.) * .45;
  return c + rimLight(gradRR(px, R, P.w), d, k) + spec * uG.z;
}

// Thick glass: a real slab per pixel. View ray -> curved top face (quarter-round rim) -> flat
// bottom face -> backdrop plane below. The rim bends rays inward, so the image grows toward the
// edge and flips in a mirrored band; per-channel IOR fans bright lines into rainbows. Tilt
// rotates the slab in 3D (perspective), a tap sends a ring of waves and wobbles the outline.
mat3 tiltM(vec2 a){
  float cx = cos(a.x), sx = sin(a.x), cy = cos(a.y), sy = sin(a.y);
  return mat3(cy, 0., -sy, 0., 1., 0., sy, 0., cy) * mat3(1., 0., 0., 0., cx, sx, 0., -sx, cx);
}
// jelly outline after a tap: decaying lobes around the rim
float wobble(int i, vec2 p){
  vec4 A = uKA[i];
  if (A.y <= 0.) return 0.;
  float th = atan(p.y, p.x);
  return A.y * exp(-A.x * 1.6) * min(uKR[i].z, uKR[i].w) * .09 * (sin(3. * th + A.x * 11.) + .6 * sin(5. * th - A.x * 8. + 1.3));
}
// ray from a per-element eye through the pixel, hit point on the tilted glass plane (local px)
float thickHit(int i, vec2 px, out vec2 p, out mat3 M, out vec3 d){
  vec4 R = uKR[i];
  float D = 5. * max(R.z, R.w);
  M = tiltM(uKQ[i].xy);
  mat3 Mt = transpose(M);
  vec3 o = Mt * vec3(0., 0., D);
  d = Mt * normalize(vec3(px - R.xy, -D));
  p = o.xy + d.xy * (-o.z / d.z);
  return sdRR(p, vec4(0., 0., R.zw), uKP[i].w) - wobble(i, p);
}
// what the outer face reflects: blurred surroundings + two soft boxes (top left strong)
vec3 envAt(vec3 rw, vec2 px){
  vec3 c = bgL(px + rw.xy * 60. * uDpr, uG2.y + 1.) * .8;
  c += vec3(1.) * pow(max(dot(rw, normalize(vec3(-.5, .62, .6))), 0.), 24.) * 1.1;
  c += vec3(.9) * pow(max(dot(rw, normalize(vec3(.55, -.5, .67))), 0.), 40.) * .5;
  return c;
}
// ILAW: all slabs as one body of water. uFluid.x: how far they reach for each other. Gives outline and depth; the
// glass of the place (refraction, rim, frost, tint) is a blend of the slabs near it.
float gDeep; vec2 gN; vec4 gMix;
vec2 water(vec2 px, out int near, out vec4 mixed){
  vec2 s = vec2(1e4); float best = 1e9, sum = 0., K = uFluid.x; near = 0; mixed = vec4(0.);
  for (int i = 0; i < ${MAX_K}; i++) {
    if (i >= uNK) break;
    vec4 R = uKR[i], P = uKP[i], A = uKA[i];
    vec2 v = px - R.xy; float hm = min(R.z, R.w), out1 = sdRR(px, R, P.w), dep = out1;
    if (P.w <= hm - 1.) {
      float K2 = max(.42 * P.w, 1.);
      vec2 e = max(R.zw - abs(v), 0.); float m = min(e.x, e.y); vec2 w2 = exp(-(e - m) / K2);
      if (out1 < 0.) dep = -max(m - K2 * log(w2.x + w2.y), 0.);
    }
    if (A.y > 0.) {
      float th = atan(v.y, v.x);
      float lobe = A.y * min(1., length(v) / (.7 * hm)) * (.5 * sin(2. * th + uTime * 2.3 + A.x) + .34 * sin(3. * th - uTime * 3.1 + A.x * 2.) + .16 * sin(5. * th + uTime * 4.3 + A.x));
      out1 -= lobe; dep -= lobe;
    }
    vec2 b = vec2(out1, dep), h = clamp(.5 + .5 * (s - b) / K, 0., 1.);
    s = mix(s, b, h) - K * h * (1. - h);
    float w = exp(-clamp(out1, -60. * uDpr, 400. * uDpr) / (12. * uDpr));
    mixed += w * vec4(P.x, P.y, A.z, uKT[i].a); sum += w;
    if (out1 < best) { best = out1; near = i; }
  }
  mixed /= max(sum, 1e-9);
  return s;
}
vec3 thickGlass(int i, vec2 px, vec2 p, mat3 M, vec3 d, float sd){
  vec4 R = uKR[i], P = uKP[i], T = uKT[i], Q = uKQ[i], A = uKA[i];
  bool wet = uFluid.x > 0.;
  if (wet) { P.xy = gMix.xy; A.z = gMix.z; T.a = gMix.w; A.y = 0.; P.z = mix(1., P.z, uFluid.y); }
  float hmin = min(R.z, R.w);
  if (px.x < uSplit) return cssBlur(blurBg(px, uG2.y), T, max(-sd, 0.), px, R);
  vec2 n;
  float fd;
  if (wet) { n = gN; fd = gDeep; hmin = 90. * uDpr; hmin = mix(hmin, min(R.z, R.w), uFluid.y); }
  else fd = max(field(p, vec4(0., 0., R.zw), P.w, n) + wobble(i, p), 0.);
  float bez = max(wet ? P.y * uG2.x : min(P.y * uG2.x, hmin), 1.);
  float k = 1. - clamp(fd / bez, 0., 1.);
  // surface slope: quarter round, vertical at the very edge
  vec2 g = n * .85 * k / sqrt(max(1. - k * k, .015));
  if (A.y > 0.) {   // tap: a wave packet runs out from the tap point and fades
    vec2 v = p - Q.zw; float r = length(v) + 1e-3;
    float w = (r - A.x * hmin * 1.1) / (hmin * 1.05);
    g += v / r * A.y * exp(-A.x * 1.) * .75 * cos(w * 4.5) * exp(-w * w);
  }
  // ILAW: rings that run out from where the hand passed, as on water
  vec2 rip = vec2(0.); float high = 0.;
  for (int j = 0; j < 10; j++) {
    vec4 W = uDrop[j];
    if (W.w <= 0.) continue;
    vec2 v = p - (W.xy - R.xy); float r = length(v) + 1e-3, x = (r - W.z * 200. * uDpr) / (15. * uDpr);
    float amp = W.w * exp(-W.z * 1.5) * exp(-x * x * .1) * smoothstep(0., 18. * uDpr, r);
    rip += v / r * amp * cos(x * 1.9);
    high += amp * sin(x * 1.9);
  }
  g += rip * .85;
  vec3 N = normalize(vec3(g, 1.));
  // magnified centre, easing back to 1:1 toward the rim so the glass still shows what lies near its outline
  float u = 1. - clamp(fd / hmin, 0., 1.);
  vec2 base = p * mix(1. / P.z, 1., u * u);
  float depth = P.x * uG.x / 1.8, gap = depth * .5;
  vec3 c; float tir = 0.;
  float fl = A.z * (1. - k * k) * (1. - .75 * clamp(length(rip) * 1.6 + abs(high), 0., 1.));   // ILAW: frosted in the middle, clear at the rim
  int rays = uG.y < .001 ? 1 : 3;   // ILAW: without dispersion one ray is enough
  for (int ch = 0; ch < rays; ch++) {
    float ior = 1.5 + (rays == 1 ? 0. : float(ch) - 1.) * uG.y * .12;
    vec3 r1 = refract(d, N, 1. / ior);
    vec3 pe = vec3(base + r1.xy * depth / max(-r1.z, .05), -depth);
    vec3 r2 = refract(r1, vec3(0., 0., 1.), ior);
    if (dot(r2, r2) < .01) { r2 = normalize(vec3(r1.xy * .3, -1.)); tir += 1. / float(rays); }   // total internal reflection
    vec3 pw = M * pe, rw = M * r2;
    vec2 s = R.xy + pw.xy + rw.xy * ((-depth - gap - pw.z) / min(rw.z, -.05));
    vec3 seen = fl > .05 ? blurBg(s, fl) : sceneAt(s);
    if (rays == 1) c = seen; else c[ch] = seen[ch];
  }
  c *= 1. - .18 * k - .25 * tir;
  c = mix(c, T.rgb, T.a * uG2.z);
  // Water: each ring has a side in the light and a side in the shade, gathers light on its crest, and glints
  float lit = dot(rip, vec2(-.53, .85));
  c *= 1. - .42 * clamp(-lit * .8 - high * .45, 0., 1.);
  c = mix(c, vec3(1.), clamp(lit * .75 + pow(max(high, 0.), 2.) * .9, 0., .85));
  vec3 Nw = normalize(vec3(rip * 1.5, 1.));
  float glint = pow(max(dot(reflect(vec3(0., 0., -1.), Nw), normalize(vec3(-.46, .68, .57))), 0.), 26.) + .7 * pow(max(dot(reflect(vec3(0., 0., -1.), Nw), normalize(vec3(.5, -.42, .76))), 0.), 40.);
  c += vec3(1.) * glint * 1.15;
  float F = .04 + .96 * pow(1. - clamp(dot(-d, N), 0., 1.), 5.);
  // glancing angles mirror the surroundings: a silver rim on light backdrops, dark on dark ones
  c = mix(c, envAt(M * reflect(d, N), px), max(F, pow(k, 3.) * .45) * uG.z);
  // thin iridescent seam on the outer edge
  vec3 iri = .5 + .5 * cos(6.2832 * (atan(n.y, n.x) / 6.2832 * 1.5 + vec3(0., .33, .67)));
  return c + iri * exp(-fd / (1.6 * uDpr)) * uG.y * 2.;
}

// Bonus: ray-traced glass ball. A sphere seen head-on inverts what is behind it; the
// wobble, Fresnel and dispersion make it read as a liquid blob.
vec3 blobGlass(vec2 px, vec2 bq, float rr, float rl){
  float z = sqrt(max(1. - rl * rl, 0.));
  vec3 N = normalize(vec3(bq / rr, z));
  vec2 inv = uBlob.xy - bq * .62;
  vec2 off = N.xy * uBlob.z * .5 * (1. - z);
  float ds = .07 + .1 * (1. - z);
  vec3 c = vec3(sceneAt(inv - off * (1. + ds)).r, sceneAt(inv - off).g, sceneAt(inv - off * (1. - ds)).b);
  c *= .92 - .25 * (1. - z);
  float F = .04 + .96 * pow(1. - z, 5.);
  vec3 rf = reflect(vec3(0., 0., -1.), N);
  vec3 env = vec3(.08) + vec3(.8) * pow(max(rf.y, 0.), 3.);
  c = mix(c, env, F * .7);
  c += vec3(1.) * pow(max(dot(rf, normalize(vec3(-.45, .6, .65))), 0.), 60.) * 1.3;
  c += vec3(1.) * pow(max(dot(rf, normalize(vec3(.6, -.45, .65))), 0.), 90.) * .6;
  float ang = atan(bq.y, bq.x);
  vec3 rainbow = .5 + .5 * cos(ang * 2. + uTime * .6 + vec3(0., 2.1, 4.2));
  c += rainbow * smoothstep(.78, 1., rl) * .35;
  return c;
}

void main(){
  vec2 px = gl_FragCoord.xy;
  if (uCrop.z > 0.) {   // ILAW: only the slab is painted; the page shows around it
    o = vec4(0.);
    int hit = -1; vec2 p; mat3 M; vec3 d; float sd = 1e4;
    if (uFluid.x > 0.) {
      vec2 w = water(px, hit, gMix);
      sd = w.x;
      if (sd > .5) return;
      gDeep = max(-w.y, 0.);
      int q; vec4 m; float e = 1.5 * uDpr;
      gN = vec2(water(px + vec2(e, 0.), q, m).y - water(px - vec2(e, 0.), q, m).y, water(px + vec2(0., e), q, m).y - water(px - vec2(0., e), q, m).y);
      float gl = length(gN); gN = gl > 1e-4 ? gN / gl : vec2(0., 1.);
      vec4 R = uKR[hit];
      M = mat3(1.); p = px - R.xy;
      d = normalize(vec3(p * uFluid.y, -5. * max(R.z, R.w)));
    } else {
      // the glass itself is painted after the search, not in it: a loop with the whole ray inside takes some PCs seconds to compile
      for (int i = 0; i < ${MAX_K}; i++) {
        if (i >= uNK) break;
        if (any(greaterThan(abs(px - uKR[i].xy), uKR[i].zw + 34. * uDpr))) continue;
        vec2 p1; mat3 M1; vec3 d1;
        float s1 = thickHit(i, px, p1, M1, d1);
        if (s1 < .5) { hit = i; p = p1; M = M1; d = d1; sd = s1; break; }
      }
      if (hit < 0) return;
    }
    float a = clamp(.5 - sd, 0., 1.) * uKA[hit].w;
    if (a > 0.) o = vec4(clamp(thickGlass(hit, px, p, M, d, sd), 0., 1.) * a, a);
    return;
  }
  vec3 c = sceneAt(px);
  float ls = 0.; int top = -1; float tsd = 1e9;
  for (int i = 0; i < ${MAX_L}; i++) {
    if (i >= uNL) break;
    float sd = sdRR(px, uLR[i], uLP[i].w);
    ls = max(ls, 1. - smoothstep(-4. * uDpr, 14. * uDpr, sdRR(px + vec2(0., 5. * uDpr), uLR[i], uLP[i].w)));
    if (sd < 1.) { top = i; tsd = sd; }
  }
  c *= 1. - ls * uG2.w * .8;
  if (top >= 0) c = mix(c, lensGlass(top, px), clamp(.5 - tsd, 0., 1.));
  int kt = -1; float ksd = 1e9, ks = 0.; vec2 kp; mat3 kM; vec3 kd;
  for (int i = 0; i < ${MAX_K}; i++) {
    if (i >= uNK) break;
    vec2 p; mat3 M; vec3 d;
    float sd = thickHit(i, px, p, M, d);
    vec2 sp2; mat3 sM; vec3 sdv;   // shadow follows the tilted outline
    ks = max(ks, 1. - smoothstep(-6. * uDpr, 24. * uDpr, thickHit(i, px + vec2(0., 12. * uDpr), sp2, sM, sdv)));
    if (sd < 1.) { kt = i; ksd = sd; kp = p; kM = M; kd = d; }
  }
  c *= 1. - ks * uG2.w;
  if (kt >= 0) c = mix(c, thickGlass(kt, px, kp, kM, kd, ksd), clamp(.5 - ksd, 0., 1.));
  if (uBlob.z > 0.) {
    vec2 bq = px - uBlob.xy;
    float ang = atan(bq.y, bq.x);
    float rr = uBlob.z * (1. + .06 * sin(3. * ang + uTime * 1.3) + .04 * sin(5. * ang - uTime * .9));
    float rl = length(bq) / rr;
    c *= 1. - .45 * exp(-max(length(bq - vec2(0., -.12 * rr)) - rr, 0.) / (rr * .18)) * step(1., rl);
    if (rl < 1.02) c = mix(c, blobGlass(px, bq, rr, min(rl, 1.)), clamp((1. - rl) * rr * .5, 0., 1.));
  }
  o = vec4(c, 1.);
}`;

// Ray-traced solid glass: sphere, pill or morphing blob, split against a CSS-blur disc.
const SOLID_FS = `#version 300 es
precision highp float;
out vec4 o;
uniform vec2 uRes; uniform float uTime; uniform vec2 uRot; uniform int uShape; uniform float uSplit; uniform float uMorph;
uniform int uScene; // 0 warm studio with LIGHT lettering, 1 text rows
${ROWS_GLSL}
mat3 M;
mat3 rotX(float a){ float c = cos(a), s = sin(a); return mat3(1, 0, 0, 0, c, s, 0, -s, c); }
mat3 rotY(float a){ float c = cos(a), s = sin(a); return mat3(c, 0, -s, 0, 1, 0, s, 0, c); }
float sdPill(vec3 p){
  const float L = 1.05, R = .6, H = .36, rr = .32;
  float d2 = length(vec2(max(abs(p.x) - L, 0.), p.y)) - R;
  vec2 w = vec2(d2 + rr, abs(p.z) - H + rr);
  return min(max(w.x, w.y), 0.) + length(max(w, 0.)) - rr;
}
float map(vec3 p){
  p = M * p;
  if (uShape == 1) return sdPill(p);
  float s = length(p) - 1.15;
  if (uShape == 0) return s;
  float w = sin(2.4 * p.x + uTime * .9) * sin(2.1 * p.y + uTime * 1.1) * sin(2.2 * p.z + uTime * .7);
  return (s + .16 * uMorph * w) * .75;
}
vec3 nor(vec3 p){
  vec2 e = vec2(.0012, 0.);
  return normalize(vec3(map(p + e.xyy) - map(p - e.xyy), map(p + e.yxy) - map(p - e.yxy), map(p + e.yyx) - map(p - e.yyx)));
}
// warm studio: vertical light strings, glowing horizon, big LIGHT lettering
vec3 studio(vec2 q){
  float hz = .08;
  vec3 c = q.y > hz ? mix(vec3(.3, .16, .07), vec3(.06, .03, .012), smoothstep(hz, 2.2, q.y))
                    : mix(vec3(.16, .08, .03), vec3(.03, .015, .008), smoothstep(hz, -2., q.y));
  float lx = abs(fract(q.x * 6.5) - .5) / 6.5;
  float k = 700. / (1. + gLod * gLod * 4.);   // blurred: wider, dimmer strings with the same energy
  float strings = exp(-lx * k) * k / 700. * smoothstep(2.4, hz, q.y) * step(hz, q.y);
  c += vec3(1., .72, .45) * strings * .55;
  c += vec3(1., .66, .35) * exp(-abs(q.y - hz) * 16.) * .8;
  vec2 t = vec2((q.x + 6.) / 12., 1. - (q.y + 1.45) / 1.5);
  if (t.x > 0. && t.x < 1. && t.y > 0. && t.y < 1.) {
    float a = textA(vec2(t.x, (3. + t.y) / 4.));
    vec3 ink = mix(vec3(1., .62, .32), vec3(1., .93, .82), t.y < .5 ? 1. : 1. - (t.y - .5) * 1.6);
    c = mix(c, ink, a);
  }
  c += vec3(1., .5, .2) * exp(-length(q - vec2(0., -.45)) * 1.6) * .12;
  return c;
}
vec3 backdrop(vec3 ro, vec3 rd){
  float z = uScene == 1 ? -1.6 : -2.2;
  float t = (z - ro.z) / rd.z;
  if (t < 0.) return vec3(.03);
  vec3 h = ro + rd * t;
  return uScene == 1 ? rowsAt(h.xy, .62, .2) : studio(h.xy);
}
vec3 env(vec3 r){
  vec3 c = vec3(.04) + vec3(.7, .6, .5) * pow(smoothstep(0., 1., r.y), 3.);
  c += vec3(1.4) * smoothstep(.965, .995, dot(r, normalize(vec3(-.6, .7, .55))));
  c += vec3(.9) * smoothstep(.98, .998, dot(r, normalize(vec3(.7, -.2, .7))));
  c += vec3(1., .5, .2) * .2 * smoothstep(0., -.8, r.y);
  return c;
}
float inside(vec3 ro, vec3 rd){
  float t = 0.;
  for (int i = 0; i < 56; i++) { float d = -map(ro + rd * t); if (d < .0015) break; t += max(d, .008); }
  return t;
}
vec3 refrPath(vec3 p, vec3 rd, vec3 n, float ior, out float len){
  vec3 r1 = refract(rd, n, 1. / ior);
  vec3 q = p - n * .004;
  float t = inside(q, r1); len = t;
  vec3 pe = q + r1 * t; vec3 ne = -nor(pe);
  vec3 r2 = refract(r1, ne, ior);
  if (dot(r2, r2) < .01) {
    vec3 rb = reflect(r1, ne); vec3 q2 = pe + ne * .004;
    float t2 = inside(q2, rb); len += t2;
    vec3 pe2 = q2 + rb * t2; vec3 ne2 = -nor(pe2);
    vec3 r3 = refract(rb, ne2, ior);
    if (dot(r3, r3) < .01) r3 = reflect(rb, ne2);
    return backdrop(pe2, r3);
  }
  return backdrop(pe, r2);
}
void main(){
  vec2 uv = (gl_FragCoord.xy - .5 * uRes) / uRes.y;
  float zoom = uRes.x < uRes.y ? uRes.y / uRes.x * 1.25 : 1.;
  M = rotX(uRot.y) * rotY(uRot.x);
  vec3 ro = vec3(0., uRes.x > uRes.y ? .3 : -.05,(uShape == 1 ? 5.4 : 7.2) * zoom), rd = normalize(vec3(uv, -1.9));
  float t = 0.; bool hit = false; float dmin = 1e9;
  for (int i = 0; i < 120; i++) { float d = map(ro + rd * t); dmin = min(dmin, d); if (d < .0008) { hit = true; break; } t += d; if (t > 40.) break; }
  vec3 col = backdrop(ro, rd);
  if (hit && gl_FragCoord.x < uSplit) {
    // CSS backdrop-filter: blur() + white wash: a flat frosted disc, nothing bends.
    // Pre-blurred lettering (mip level) + a gaussian-weighted disc of taps = smooth, no mosaic.
    gLod = 5.5;
    vec3 s = vec3(0.); float wsum = 0.;
    for (int j = 0; j < 64; j++) {
      float fj = float(j), a = fj * 2.39996, r = sqrt((fj + .5) / 64.);
      float w = exp(-r * r * 2.);
      s += w * backdrop(ro, normalize(rd + vec3(cos(a), sin(a), 0.) * r * .09)); wsum += w;
    }
    gLod = 0.;
    col = mix(s / wsum, vec3(1.), .1);
  } else if (hit) {
    vec3 p = ro + rd * t; vec3 n = nor(p);
    float l1, l2, l3;
    vec3 cr = refrPath(p, rd, n, 1.45, l1);
    vec3 cg = refrPath(p, rd, n, 1.48, l2);
    vec3 cb = refrPath(p, rd, n, 1.52, l3);
    vec3 absorb = uShape == 1 ? vec3(.03, .5, .8) : vec3(.04, .05, .07);
    vec3 refr = vec3(cr.r, cg.g, cb.b) * exp(-vec3(l1, l2, l3) * absorb) * 1.1;
    float F = .04 + .96 * pow(1. - max(dot(-rd, n), 0.), 5.);
    vec3 rf = reflect(rd, n);
    col = mix(refr, env(rf), F) + .35 * pow(max(dot(rf, normalize(vec3(-.6, .7, .55))), 0.), 90.);
    if (uShape == 1) col += vec3(1., .3, .08) * pow(F, .6) * .25;
  } else if (uShape == 1) {
    col += vec3(1., .3, .06) * exp(-dmin * 3.) * .18;
  }
  vec2 vq = gl_FragCoord.xy / uRes - .5;
  col *= 1. - dot(vq, vq) * .55;
  o = vec4(col, 1.);
}`;

/* ---------- GL helpers ---------- */
function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}
// ILAW: begins a program without waiting for it; program() takes it when it is done, so the page does not stop meanwhile
function begin(gl, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  return p;
}
function program(gl, fs, begun) {
  const p = begun || gl.createProgram();
  if (!begun) {
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, VS));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
  }
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const name = gl.getActiveUniform(p, i).name;
    u[name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, name);
  }
  return { p, u };
}
function fullscreenTri(gl) {
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
}
function uploadTex(gl, unit, canvas) {
  const t = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  return t;
}

// four strips: outlined GLASS, grey REFRACT, orange GLASS (all seamless), centred LIGHT
function textAtlas() {
  const W = 2048, H = 256;
  const c = document.createElement('canvas');
  c.width = W; c.height = H * 4;
  const g = c.getContext('2d');
  g.textBaseline = 'middle';
  g.fillStyle = g.strokeStyle = '#fff';
  [['GLASS', true], ['REFRACT', false], ['GLASS', false]].forEach(([word, outline], i) => {
    g.save();
    g.font = '900 196px Geist, "Arial Black", sans-serif';
    const unit = word + ' ';
    const uw = g.measureText(unit).width;
    const k = Math.max(1, Math.round(W / uw));
    g.translate(0, i * H);
    g.scale(W / (k * uw), 1);
    g.lineWidth = 4;
    for (let j = 0; j < k; j++) outline ? g.strokeText(unit, j * uw, H / 2 + 8) : g.fillText(unit, j * uw, H / 2 + 8);
    g.restore();
  });
  g.font = '900 230px Geist, "Arial Black", sans-serif';
  g.textAlign = 'center';
  g.fillText('LIGHT', W / 2, H * 3 + H / 2 + 10);
  return c;
}

// own code sample for the "code editor" backdrop
function codeAtlas() {
  const S = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const lines = [
    ['k', '.glass {'], ['p', '  backdrop-filter: blur(24px);'], ['p', '  border-radius: 28px;'], ['p', '  background: rgb(255 255 255 / .08);'],
    ['k', '}'], ['c', '/* blur only averages, it never bends */'], ['f', 'const lens = refract(view, normal, 1 / ior);'],
    ['f', 'for (const el of document.querySelectorAll("[data-glass]")) {'], ['p', '  const r = el.getBoundingClientRect();'],
    ['p', '  rects.push(r.x, r.y, r.width, r.height);'], ['k', '}'], ['s', 'uniform vec4 uRects[24];'],
    ['s', 'float bend = 1. - sqrt(1. - k * k);'], ['s', 'vec2 offset = normal * strength * bend;'], ['c', '// red, green and blue bend apart'],
    ['s', 'col.r = sample(px + offset * 1.2).r;'], ['s', 'col.b = sample(px + offset * 0.8).b;'], ['f', 'requestAnimationFrame(frame);'],
    ['k', '.time { font: 650 170px/1 Geist; }'], ['k', '.date { font: 560 30px Geist; }'], ['f', "const wallpapers = ['silk', 'ember', 'pool'];"],
    ['f', 'function next() { index = (index + 1) % wallpapers.length; }'], ['c', '/* the rim catches light top left */'], ['p', '  box-shadow: inset 0 1px rgb(255 255 255 / .4);'],
  ];
  const col = { k: '#ff7b72', p: '#c9d1d9', c: '#6e7681', f: '#d2a8ff', s: '#79c0ff' };
  g.font = '500 26px "Geist Mono", monospace';
  g.textBaseline = 'top';
  const lh = S / lines.length;
  lines.forEach(([t, s], i) => {
    g.fillStyle = '#484f58';
    g.fillText(String(i + 1).padStart(2, ' '), 14, i * lh + 6);
    g.fillStyle = col[t];
    g.fillText(s, 70, i * lh + 6);
  });
  return c;
}

const rgba = (s) => {
  if (!s) return [0, 0, 0, 0];
  const [r, g, b, a = 1] = s.split(',').map(Number);
  return [r / 255, g / 255, b / 255, a];
};

const DEFAULTS = { refract: 1.8, bezel: 1.5, disp: .14, frost: 0, spec: 1, shadow: .3, tint: 1 };

// Browsers drop the oldest WebGL context past ~16, and GPUs reset. Fall back to CSS blur while
// lost, rebuild the GL resources when the context comes back.
function watchContext(stage) {
  stage.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); stage.gl = null; stage.el.classList.add('no-gl'); });
  stage.canvas.addEventListener('webglcontextrestored', () => stage.setupGL());
}

/* ---------- divider shared by 2D and 3D stages ---------- */
function bindDivider(stage) {
  const d = stage.divider;
  const knob = d.querySelector('.knob');
  const set = (v) => {
    stage.userSplit = true;
    stage.split = Math.min(.97, Math.max(.03, v));
    knob?.setAttribute('aria-valuenow', Math.round(stage.split * 100));
  };
  const move = (e) => {
    const r = stage.el.getBoundingClientRect();
    set((e.clientX - r.left) / r.width);
  };
  d.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    d.setPointerCapture(e.pointerId);
    move(e);
    const up = () => { d.removeEventListener('pointermove', move); d.removeEventListener('pointerup', up); d.removeEventListener('pointercancel', up); };
    d.addEventListener('pointermove', move);
    d.addEventListener('pointerup', up);
    d.addEventListener('pointercancel', up);
  });
  if (!knob) return;
  // the knob is the keyboard handle: a slider from 0 to 100 (percent of the stage width)
  if (!knob.hasAttribute('tabindex')) knob.tabIndex = 0;
  if (!knob.hasAttribute('role')) knob.setAttribute('role', 'slider');
  if (!knob.hasAttribute('aria-label')) knob.setAttribute('aria-label', 'Compare: drag or use arrow keys');
  knob.setAttribute('aria-valuemin', '0');
  knob.setAttribute('aria-valuemax', '100');
  knob.setAttribute('aria-valuenow', Math.round(stage.split * 100));
  knob.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -.03, ArrowDown: -.03, ArrowRight: .03, ArrowUp: .03 }[e.key];
    const to = { Home: 0, End: 1 }[e.key];
    if (step === undefined && to === undefined) return;
    e.preventDefault();
    set(to ?? stage.split + step);
  });
}
function tickDivider(stage, t) {
  if (!stage.divider) return;
  const show = stage.mode === 'split';
  stage.divider.hidden = !show;
  if (!show) return;
  // idle swing stays over the anchor (card / device), else a narrow card on a wide stage shows only one side
  if (!stage.userSplit && !reduced) stage.split = (stage.sweepC ?? .5) + (stage.sweepA ?? stage.sweep) * Math.sin(t * .55);
  stage.divider.style.setProperty('--split', stage.split.toFixed(4));
}
// line runs from just above the anchor (device / card) to just below it, knob on top
function layoutDivider(stage) {
  const anchor = stage.el.querySelector('[data-anchor]');
  if (!anchor || !stage.divider) return;
  const s = stage.el.getBoundingClientRect(), a = anchor.getBoundingClientRect();
  // the line spans the whole stage; the knob sits just above the anchor, the sweep centres on it
  stage.divider.style.setProperty('--ky', (a.top - s.top - 62) + 'px');
  stage.sweepC = (a.left + a.width / 2 - s.left) / s.width;
  stage.sweepA = Math.min(stage.sweep, .3 * a.width / s.width);
}

/* ---------- 2D glass stage ---------- */
class GlassStage {
  constructor(el, atlas, codeTex) {
    this.el = el;
    this.atlas = atlas; this.codeTex = codeTex;
    this.canvas = el.querySelector(':scope > canvas.gl') || makeCanvas(el, 'gl');
    // photo / video / canvas backdrop: <img|video|canvas data-glass-backdrop> inside the stage, or data-src
    this.src = el.querySelector('[data-glass-backdrop]');
    if (!this.src && el.dataset.src) {
      this.src = new Image();
      this.src.crossOrigin = 'anonymous';   // cross-origin images need CORS or WebGL refuses them
      this.src.src = el.dataset.src;
    }
    this.kind = kindOf(el.dataset.backdrop || (this.src ? 'image' : 'silk'));
    this.imgSize = [0, 0];
    this.params = { ...DEFAULTS };
    this.mode = el.dataset.mode || (el.hasAttribute('data-split') ? 'split' : 'glass');
    const fixed = parseFloat(el.dataset.split);
    this.split = Number.isFinite(fixed) ? fixed : .5;
    this.userSplit = Number.isFinite(fixed);
    this.sweep = .2;
    this.radii = new WeakMap();
    this.visible = false;
    new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; }, { rootMargin: '120px' }).observe(el);
    this.divider = el.querySelector('[data-divider]');
    if (this.divider) bindDivider(this);
    this.blob = el.querySelector('[data-blob]');
    if (this.blob) this.initBlob();
    // thick glass: pointer drives data-tilt, a press sends a ripple
    this.thick = new WeakMap();
    this.now = 0;
    el.addEventListener('pointermove', (e) => { this.pointer = [e.clientX, e.clientY]; });
    el.addEventListener('pointerleave', () => { this.pointer = null; });
    el.addEventListener('pointerdown', (e) => {
      for (const g of el.querySelectorAll('[data-glass="thick"]:not([data-ripple="off"])')) {
        const r = g.getBoundingClientRect();
        if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) this.tap(g, e.clientX, e.clientY);
      }
    });
    watchContext(this);
    this.setupGL();
  }

  // GL resources; runs again after a lost context comes back
  setupGL() {
    const gl = this.gl = this.canvas.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
    if (!gl) { this.el.classList.add('no-gl'); return; }
    this.live = false;
    this.begun = [begin(gl, BG_FS), begin(gl, COMP_FS)];
    this.par = gl.getExtension('KHR_parallel_shader_compile');
  }
  // ILAW: true when the shaders are compiled; until then nothing is painted
  prepared() {
    const gl = this.gl;
    if (this.live) return true;
    if (this.par && !this.begun.every((p) => gl.getProgramParameter(p, this.par.COMPLETION_STATUS_KHR))) return false;
    try {
      this.bg = program(gl, BG_FS, this.begun[0]);
      this.comp = program(gl, COMP_FS, this.begun[1]);
      fullscreenTri(gl);
      this.text = uploadTex(gl, 1, this.atlas);
      this.code = uploadTex(gl, 2, this.codeTex);
      this.tex = gl.createTexture();
      this.fbo = gl.createFramebuffer();
      this.img = gl.createTexture();
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, this.img);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([10, 10, 10, 255]));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    } catch (e) {
      console.warn('[liquid-glass] WebGL setup failed, falling back to CSS blur:', e);
      this.gl = null; this.el.classList.add('no-gl'); return false;
    }
    this.el.classList.remove('no-gl');
    this.w = this.h = 0;      // forces resize() to allocate the render target
    this.imgDone = false;     // re-upload the photo backdrop
    return (this.live = true);
  }

  // 3D glass ball over the UI. The shader draws it; a 2D canvas above the DOM copies those
  // pixels inside the same wobbly outline so the ball sits in front of the HTML content.
  // shortcut: DOM text under the ball is hidden, not refracted.
  initBlob() {
    const blob = this.blob;
    const over = makeCanvas(this.el, 'glass-over');
    this.el.append(over);
    const ctx = over.getContext('2d');
    let drag = null;
    this.blobHeld = false;
    const put = (x, y) => { blob.style.left = x + 'px'; blob.style.top = y + 'px'; };
    blob.addEventListener('pointerdown', (e) => {
      const r = blob.getBoundingClientRect();
      drag = [e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2];
      this.blobHeld = true;
      blob.setPointerCapture(e.pointerId);
    });
    blob.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const s = this.el.getBoundingClientRect();
      put(e.clientX - s.left - drag[0], e.clientY - s.top - drag[1]);
    });
    blob.addEventListener('pointerup', () => { drag = null; });
    this.blobDrift = (t) => {
      if (this.blobHeld || reduced) return;
      const s = this.el.getBoundingClientRect(), a = (this.el.querySelector('[data-anchor]') || this.el).getBoundingClientRect();
      put(a.left - s.left + a.width / 2 + Math.sin(t * .42) * a.width * .3, a.top - s.top + a.height * .45 + Math.sin(t * .67) * a.height * .22);
    };
    this.after = (t) => {
      const src = this.canvas;
      if (over.width !== src.width || over.height !== src.height) { over.width = src.width; over.height = src.height; }
      ctx.clearRect(0, 0, over.width, over.height);
      const s = this.el.getBoundingClientRect(), b = blob.getBoundingClientRect(), k = this.dpr;
      const cx = (b.left + b.width / 2 - s.left) * k, cy = (b.top + b.height / 2 - s.top) * k, R = b.width / 2 * k;
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i <= 96; i++) {
        const a = i / 96 * Math.PI * 2, g = -a;
        const r = R * (1 + .06 * Math.sin(3 * g + t * 1.3) + .04 * Math.sin(5 * g - t * .9)) - .5;
        ctx[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      }
      ctx.clip();
      ctx.drawImage(src, 0, 0);
      ctx.restore();
    };
  }

  resize() {
    const dpr = Math.min(devicePixelRatio || 1, this.cap ?? DPR_CAP);   // ILAW: a slow phone can ask for fewer pixels
    const r = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (w === this.w && h === this.h && dpr === this.dpr) return;
    Object.assign(this, { w, h, dpr });
    this.canvas.width = w; this.canvas.height = h;
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    // glass near the stage edge samples past it; mirroring continues the backdrop, clamping smears the last row
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.radii = new WeakMap();
    layoutDivider(this);
  }

  stateOf(el) {
    let s = this.thick.get(el);
    if (!s) { s = { rx: 0, ry: 0, vx: 0, vy: 0, tap: -1e9, tx: 0, ty: 0 }; this.thick.set(el, s); }
    return s;
  }

  // Ripple a thick glass element from a point (client px), as a press does.
  tap(el, x, y) {
    if (reduced) return;
    const r = el.getBoundingClientRect(), s = this.stateOf(el), d = this.dpr || 1;
    Object.assign(s, { tap: this.now, tx: (x - r.left - r.width / 2) * d, ty: (r.top + r.height / 2 - y) * d });
  }

  // ILAW: where this canvas lies over `behind`, the element that shows the whole picture (device px)
  cropNow() {
    if (!this.behind) return [0, 0, 0, 0];
    const a = this.canvas.getBoundingClientRect(), b = this.behind.getBoundingClientRect(), d = this.dpr;
    return [(a.left - b.left) * d, (b.bottom - a.bottom) * d, b.width * d, b.height * d];
  }

  // ILAW: a small ring on the glass at a point (client px); up to ten at a time
  drop(x, y, strength) {
    if (reduced) return;
    const r = this.canvas.getBoundingClientRect(), d = this.dpr || 1;
    this.drops = [...(this.drops || []).slice(-9), [(x - r.left) * d, (y - r.top) * d, this.now, strength]];
  }
  dropsAt(t) {
    const out = new Float32Array(40);
    (this.drops || []).forEach(([x, y, at, k], i) => { if (t - at < 2.4) out.set([x, this.h - y, Math.max(0, t - at), k], i * 4); });
    return out;
  }

  // tilt of a thick element: data-rx / data-ry (deg) set it, data-tilt (max deg) follows the
  // pointer; a spring with a little overshoot moves it there
  tiltOf(el, r, dt) {
    const s = this.stateOf(el), ds = el.dataset, rad = Math.PI / 180, max = (+ds.tilt || 0) * rad;
    let gx = (+ds.rx || 0) * rad, gy = (+ds.ry || 0) * rad;
    if (max && this.pointer) {
      const dx = (this.pointer[0] - r.left - r.width / 2) / (r.width / 2), dy = (this.pointer[1] - r.top - r.height / 2) / (r.height / 2);
      const c = (v) => Math.max(-1, Math.min(1, v));
      if (Math.abs(dx) < 1.6 && Math.abs(dy) < 1.6) { gx += c(dy) * max; gy += c(dx) * max; }   // the side under the pointer dips
    }
    if (reduced || !dt) { s.rx = gx; s.ry = gy; return s; }
    s.vx += ((gx - s.rx) * 170 - s.vx * 13) * dt; s.rx += s.vx * dt;
    s.vy += ((gy - s.ry) * 170 - s.vy * 13) * dt; s.ry += s.vy * dt;
    return s;
  }

  collect(t = this.now) {
    const cr = this.canvas.getBoundingClientRect(), d = this.dpr;
    const dt = Math.min(Math.max(t - (this.lastT ?? t), 0), .05);
    this.lastT = t;
    const P = { R: [], P: [], T: [] }, L = { R: [], P: [], T: [] }, F = { R: [], C: [] }, K = { R: [], P: [], T: [], Q: [], A: [] };
    for (const el of this.only || this.el.querySelectorAll('[data-glass],[data-fill]')) {
      const fly = this.at?.get(el);   // ILAW: { left, top, width, height, rad, wob, frost, tint, bezel, refract, seed } in client px
      const r = fly ? { ...fly, right: fly.left + fly.width, bottom: fly.top + fly.height } : el.getBoundingClientRect();
      if (!r.width || !r.height || r.bottom < cr.top || r.top > cr.bottom || r.right < cr.left || r.left > cr.right) continue;
      const box = [(r.left + r.width / 2 - cr.left) * d, (cr.bottom - r.top - r.height / 2) * d, r.width / 2 * d, r.height / 2 * d];
      const ds = el.dataset;
      if (ds.fill !== undefined) {
        if (F.C.length < MAX_F * 4) { F.R.push(...box); F.C.push(...rgba(ds.fill)); }
        if (ds.glass === undefined) continue;
      }
      if (fly) {
        if (K.R.length >= MAX_K * 4) continue;
        const tint = rgba(el.dataset.tint);
        K.R.push(...box);
        K.P.push(fly.refract * d, fly.bezel * d, +el.dataset.mag || 1, Math.min(fly.rad * d, box[2], box[3]));
        K.T.push(tint[0], tint[1], tint[2], tint[3] * fly.tint);
        K.Q.push(0, 0, 0, 0);
        K.A.push(fly.seed, fly.wob * d, fly.frost, 1);
        continue;
      }
      const k = (el.offsetWidth ? r.width / el.offsetWidth : 1) * d;
      let rad = this.radii.get(el);
      if (rad === undefined) { rad = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0; this.radii.set(el, rad); }
      rad = Math.min(rad * k, box[2], box[3]);
      if (ds.glass === 'thick') {
        if (K.R.length >= MAX_K * 4) continue;
        const s = this.tiltOf(el, r, dt), hmin = Math.min(box[2], box[3]), age = t - s.tap;
        K.R.push(...box);
        K.P.push(ds.refract ? +ds.refract * k : hmin * .5, ds.bezel ? +ds.bezel * k : hmin * .28, +ds.mag || 1.35, rad);
        K.T.push(...rgba(ds.tint));
        K.Q.push(s.rx, s.ry, s.tx, s.ty);
        K.A.push(age, age < 4 ? +ds.ripple || 1 : 0, +ds.frost || 0, el.parentElement.style.opacity === '' ? 1 : +el.parentElement.style.opacity);   // ILAW: frost, and how much of the box is there   // ILAW: data-ripple may be a strength
        continue;
      }
      const lens = ds.glass === 'lens';
      const dst = lens ? L : P;
      if (dst.R.length >= (lens ? MAX_L : MAX_P) * 4) continue;
      dst.R.push(...box);
      dst.P.push((+ds.refract || 16) * k, (+ds.bezel || 16) * k, lens ? (+ds.mag || 1) : (+ds.frost || 0), rad);
      dst.T.push(...rgba(ds.tint));
    }
    return { P, L, F, K };
  }

  // [data-tile] frames: each one paints its own backdrop kind (value of the attribute)
  tiles() {
    const els = this.el.querySelectorAll('[data-tile]');
    if (!els.length) return { n: 0 };
    const cr = this.canvas.getBoundingClientRect(), d = this.dpr, R = [], K = [];
    for (const el of els) {
      if (K.length >= 8) break;
      const r = el.getBoundingClientRect();
      R.push((r.left + r.width / 2 - cr.left) * d, (cr.bottom - r.top - r.height / 2) * d, r.width / 2 * d, r.height / 2 * d);
      K.push(kindOf(el.dataset.tile));
    }
    this.tileRad ??= parseFloat(getComputedStyle(els[0]).borderTopLeftRadius) || 0;
    return { n: K.length, R, K, rad: this.tileRad * d };
  }

  render(t) {
    if (!this.gl || !this.visible || !this.prepared()) return;
    this.painted = true;
    tickDivider(this, t);
    this.blobDrift?.(t);
    this.onTick?.(t);
    this.resize();
    const gl = this.gl, p = this.params;

    // refresh the photo / video backdrop (images once, video and canvas every frame)
    const s = this.src;
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.img);
    if (s) {
      const live = s instanceof HTMLVideoElement || s instanceof HTMLCanvasElement;
      const ready = s instanceof HTMLVideoElement ? s.readyState >= 2 : s instanceof HTMLImageElement ? s.complete && s.naturalWidth > 0 : true;
      if (ready && (live || !this.imgDone)) {
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        try {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, s);
          this.imgSize = [s.videoWidth || s.naturalWidth || s.width, s.videoHeight || s.naturalHeight || s.height];
        } catch (e) {
          // cross-origin pixels without CORS throw a SecurityError; drop the source instead of failing every frame
          console.warn('[liquid-glass] backdrop source not usable by WebGL (serve it from the same origin or with CORS):', e);
          this.src = null;
          if (this.kind === KIND.image) this.kind = KIND.silk;
        } finally {
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        }
        this.imgDone = true;
      }
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, this.w, this.h);
    gl.useProgram(this.bg.p);
    let u = this.bg.u;
    gl.uniform2f(u.uRes, this.w, this.h);
    gl.uniform1f(u.uTime, t);
    gl.uniform1i(u.uKind, this.kind);
    gl.uniform1f(u.uDpr, this.dpr);
    const tl = this.tiles();
    gl.uniform1i(u.uNT, tl.n);
    if (tl.n) { gl.uniform4fv(u.uTR, tl.R); gl.uniform1iv(u.uTK, tl.K); gl.uniform1f(u.uTRad, tl.rad); }
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.text);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.code);
    gl.uniform1i(u.uText, 1);
    gl.uniform1i(u.uCode, 2);
    gl.uniform1i(u.uImg, 3);   // never leave it on unit 0: that is the render target (feedback loop)
    gl.uniform2f(u.uImgSize, this.imgSize[0], this.imgSize[1]);
    const crop = this.cropNow();
    gl.uniform4f(u.uCrop, ...crop);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.useProgram(this.comp.p);
    u = this.comp.u;
    gl.uniform1i(u.uBg, 0);
    gl.uniform4f(u.uCrop, ...crop);
    gl.uniform2f(u.uRes, this.w, this.h);
    gl.uniform1f(u.uDpr, this.dpr);
    this.now = t;
    const g = this.collect(t);
    const set = (loc, arr) => { if (arr.length && loc) gl.uniform4fv(loc, arr); };
    gl.uniform1i(u.uNK, g.K.R.length / 4); set(u.uKR, g.K.R); set(u.uKP, g.K.P); set(u.uKT, g.K.T); set(u.uKQ, g.K.Q); set(u.uKA, g.K.A);
    gl.uniform2f(u.uFluid, this.fluid ? Math.max(1, this.fluid.k * this.dpr) : 0, this.fluid ? this.fluid.land : 0);
    if (u.uDrop) gl.uniform4fv(u.uDrop, this.dropsAt(t));
    gl.uniform1i(u.uNP, g.P.R.length / 4); set(u.uPR, g.P.R); set(u.uPP, g.P.P); set(u.uPT, g.P.T);
    gl.uniform1i(u.uNL, g.L.R.length / 4); set(u.uLR, g.L.R); set(u.uLP, g.L.P); set(u.uLT, g.L.T);
    gl.uniform1i(u.uNF, g.F.R.length / 4); set(u.uFR, g.F.R); set(u.uFC, g.F.C);
    gl.uniform1f(u.uSplit, this.mode === 'blur' ? 1e6 : this.mode === 'split' ? this.split * this.w : -1e6);
    gl.uniform1f(u.uTime, t);
    const blob = this.el.querySelector('[data-blob]');
    if (blob) {
      const cr = this.canvas.getBoundingClientRect(), r = blob.getBoundingClientRect(), d = this.dpr;
      gl.uniform4f(u.uBlob, (r.left + r.width / 2 - cr.left) * d, (cr.bottom - r.top - r.height / 2) * d, r.width / 2 * d, 1);
    } else gl.uniform4f(u.uBlob, 0, 0, 0, 0);
    gl.uniform4f(u.uG, p.refract, p.disp, p.spec, p.frost);
    gl.uniform4f(u.uG2, p.bezel, Math.log2(24 * this.dpr) - .6, p.tint, p.shadow);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.after?.(t);
  }
}

/* ---------- ray-traced solid glass ---------- */
class SolidStage {
  constructor(el, atlas) {
    this.el = el;
    this.atlas = atlas;
    this.canvas = el.querySelector(':scope > canvas.gl3d') || makeCanvas(el, 'gl3d');
    watchContext(this);
    this.setupGL();
    this.shape = SHAPE[el.dataset.shape] ?? 0;
    this.scene = el.dataset.scene ? (el.dataset.scene === 'type' ? 1 : 0) : null;   // null: pill -> type, else studio
    this.morph = 0;
    this.rot = { x: 0, y: 0 }; this.drag = { x: 0, y: 0 };
    this.divider = el.querySelector('[data-divider]');
    this.mode = this.divider ? 'split' : 'glass';
    this.split = .5; this.userSplit = false; this.sweep = .14;
    this.visible = false;
    new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; }, { rootMargin: '120px' }).observe(el);
    if (this.divider) bindDivider(this);
    let last = null;
    el.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; last = [e.clientX, e.clientY]; el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointermove', (e) => {
      if (!last) return;
      this.drag.x += (e.clientX - last[0]) * .008;
      this.drag.y += (e.clientY - last[1]) * .008;
      last = [e.clientX, e.clientY];
    });
    const end = () => { last = null; };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }
  setupGL() {
    const gl = this.gl = this.canvas.getContext('webgl2', { antialias: false, alpha: false });
    if (!gl) { this.el.classList.add('no-gl'); return; }
    try {
      this.prog = program(gl, SOLID_FS);
      fullscreenTri(gl);
      this.text = uploadTex(gl, 1, this.atlas);
    } catch (e) {
      console.warn('[liquid-glass] WebGL setup failed:', e);
      this.gl = null; this.el.classList.add('no-gl'); return;
    }
    this.el.classList.remove('no-gl');
  }
  render(t) {
    if (!this.gl || !this.visible) return;
    tickDivider(this, t);
    const gl = this.gl;
    const dpr = Math.min(devicePixelRatio || 1, 1.25);
    const r = this.canvas.getBoundingClientRect();
    const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    const idle = this.shape === 1 ? .45 : .25;
    const tx = this.drag.x + (reduced ? .3 : idle * Math.sin(t * .45));
    const ty = this.drag.y + (reduced ? .15 : .2 + .12 * Math.sin(t * .31));
    this.rot.x += (tx - this.rot.x) * .08;
    this.rot.y += (ty - this.rot.y) * .08;
    this.morph += ((this.shape === 2 ? 1 : 0) - this.morph) * .05;
    gl.viewport(0, 0, w, h);
    gl.useProgram(this.prog.p);
    const u = this.prog.u;
    gl.uniform2f(u.uRes, w, h);
    gl.uniform1f(u.uTime, t);
    gl.uniform2f(u.uRot, this.rot.x, this.rot.y);
    gl.uniform1i(u.uShape, this.shape);
    gl.uniform1i(u.uScene, this.scene ?? (this.shape === 1 ? 1 : 0));
    gl.uniform1f(u.uMorph, this.morph);
    gl.uniform1f(u.uSplit, this.mode === 'split' ? this.split * w : -1);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.text);
    gl.uniform1i(u.uText, 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

/* ---------- UI wiring ---------- */
function placeLens(group, btn, animate = true) {
  const lens = group.querySelector('[data-glass="lens"]');
  if (!lens) return;
  lens.style.left = btn.offsetLeft + 'px';
  lens.style.width = btn.offsetWidth + 'px';
  if (group.classList.contains('nav-tabs')) lens.style.top = (btn.offsetTop + btn.offsetHeight / 2 - 17) + 'px';
  if (!animate) return;
  lens.classList.add('moving');
  lens.dataset.mag = '1.18';
  clearTimeout(lens._t);
  lens._t = setTimeout(() => { lens.classList.remove('moving'); lens.dataset.mag = '1'; }, 260);
}

// Press and drag on top of click: under 5px of travel it stays a normal click,
// beyond that the pointer is captured and the click that follows is swallowed.
function draggable(el, { move, end }) {
  let s = null, swallow = false;
  el.addEventListener('pointerdown', (e) => { if (e.button === 0) s = { id: e.pointerId, x0: e.clientX, x: e.clientX, on: false }; });
  el.addEventListener('pointermove', (e) => {
    if (!s || e.pointerId !== s.id) return;
    s.x = e.clientX;
    if (!s.on) {
      if (Math.abs(s.x - s.x0) < 5) return;
      s.on = true;
      try { el.setPointerCapture(e.pointerId); } catch { /* pointer already gone (released between events) */ }
    }
    move(s.x);
  });
  const stop = () => {
    if (s?.on) { swallow = true; end(s.x); setTimeout(() => { swallow = false; }, 0); }
    s = null;
  };
  el.addEventListener('pointerup', stop);
  el.addEventListener('pointercancel', stop);
  el.addEventListener('click', (e) => { if (swallow) { e.stopPropagation(); e.preventDefault(); } }, true);
}

function wireLensGroups(root, onPick) {
  for (const group of root.querySelectorAll('[data-lens-group]')) {
    const buttons = [...group.querySelectorAll(':scope > button')];
    const lens = group.querySelector(':scope > [data-glass="lens"]');
    const pick = (btn, animate) => {
      buttons.forEach((b) => { const on = b === btn; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
      placeLens(group, btn, animate);
      onPick?.(group, btn);
    };
    const nearest = (x) => {
      let best = buttons[0], dist = Infinity;
      for (const b of buttons) {
        const r = b.getBoundingClientRect(), d = Math.abs(r.left + r.width / 2 - x);
        if (d < dist) { dist = d; best = b; }
      }
      return best;
    };
    buttons.forEach((b) => b.addEventListener('click', () => pick(b, true)));
    // grab the glass and slide it to an option; it snaps to the nearest one on release
    if (lens) draggable(group, {
      move(x) {
        const g = group.getBoundingClientRect(), w = lens.offsetWidth, last = buttons[buttons.length - 1];
        const left = Math.min(last.offsetLeft + last.offsetWidth - w, Math.max(buttons[0].offsetLeft, x - g.left - w / 2));
        clearTimeout(lens._t);
        lens.classList.add('dragging');
        lens.dataset.mag = '1.25';
        lens.style.left = left + 'px';
        const near = nearest(x);
        buttons.forEach((b) => b.classList.toggle('near', b === near));
      },
      end(x) {
        lens.classList.remove('dragging');
        buttons.forEach((b) => b.classList.remove('near'));
        pick(nearest(x), true);
      },
    });
    const init = () => placeLens(group, group.querySelector('button.on') || buttons[0], false);
    init();
    new ResizeObserver(init).observe(group);
  }
}

// track colours of a toggle: data-on / data-off ("r,g,b,a"), defaults orange / translucent white
const ON_FILL = '255,104,46,1', OFF_FILL = '255,255,255,.22';
function setToggle(tg, on) {
  tg.classList.toggle('on', on);
  tg.setAttribute('aria-checked', on);
  tg.dataset.fill = on ? (tg.dataset.on || ON_FILL) : (tg.dataset.off || OFF_FILL);
}

function wireControls(root) {
  // .lg-slider: track + fill ([data-fill]) + thumb lens + a transparent range input on top
  for (const s of root.querySelectorAll('.lg-slider')) {
    const input = s.querySelector('input');
    const out = s.parentElement.querySelector('[data-slider-out]');
    input.addEventListener('input', () => {
      s.style.setProperty('--v', input.value);
      if (out) out.textContent = input.value + (out.dataset.sliderOut || '');
    });
  }
  // .lg-toggle: click or drag the glass knob
  for (const tg of root.querySelectorAll('.lg-toggle')) {
    const knob = tg.querySelector('.lg-knob');
    const mag = knob.dataset.mag;
    let frac = 0;
    tg.addEventListener('click', () => setToggle(tg, !tg.classList.contains('on')));
    // drag the knob across; the track colour follows, release decides on/off
    draggable(tg, {
      move(x) {
        const r = tg.getBoundingClientRect(), w = knob.offsetWidth, pad = 3, max = tg.clientWidth - w - pad;
        const left = Math.min(max, Math.max(pad, x - r.left - w / 2));
        frac = (left - pad) / Math.max(max - pad, 1);
        knob.classList.add('dragging');
        knob.style.left = left + 'px';
        knob.dataset.mag = '1.35';
        const a = (tg.dataset.off || OFF_FILL).split(',').map(Number), b = (tg.dataset.on || ON_FILL).split(',').map(Number);
        tg.dataset.fill = a.map((v, i) => (v + (b[i] - v) * frac).toFixed(i < 3 ? 0 : 2)).join(',');
      },
      end() {
        knob.classList.remove('dragging');
        knob.style.left = '';
        knob.dataset.mag = mag;
        setToggle(tg, frac > .5);
      },
    });
  }
  // glass toggle buttons: aria-pressed + data-on tint ("r,g,b,a") while pressed
  for (const b of root.querySelectorAll('button[data-glass][aria-pressed][data-on]')) {
    if (b.closest('[data-lens-group]')) continue;
    b.addEventListener('click', () => {
      const on = b.getAttribute('aria-pressed') !== 'true';
      b.setAttribute('aria-pressed', on);
      if (on) b.dataset.tint = b.dataset.on; else delete b.dataset.tint;
    });
  }
}

/* ---------- SVG variant for floating elements (fixed nav, toolbars over HTML) ---------- */
// A fixed element sits above every stage canvas, so a stage cannot draw it. Instead an SVG
// feDisplacementMap runs as backdrop-filter, fed with a displacement map built from the same
// lens profile as the shader. It refracts real HTML (text too). Only Chromium renders url()
// backdrop filters; other browsers get the .lg-css-glass blur fallback.
let svgHost = null, svgCount = 0;
// Chromium engines expose userAgentData (desktop + Android); Safari, Firefox and every iOS browser do not
const renderSvgBackdrop = !!navigator.userAgentData?.brands?.some((b) => b.brand === 'Chromium');
function svgGlass(el, { refract = 16 } = {}) {
  if (el.classList.contains('lg-svg-glass') || el.classList.contains('lg-css-glass')) return;   // already wired
  if (!renderSvgBackdrop) { el.classList.add('lg-css-glass'); return; }
  if (!svgHost) {
    svgHost = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svgHost.setAttribute('width', '0');
    svgHost.setAttribute('height', '0');
    svgHost.setAttribute('aria-hidden', 'true');
    svgHost.style.position = 'absolute';
    document.body.append(svgHost);
  }
  const id = `lg-svg-${++svgCount}`;
  svgHost.insertAdjacentHTML('beforeend',
    `<filter id="${id}" x="0" y="0" width="100%" height="100%" primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB">` +
    `<feImage x="0" y="0" width="1" height="1" preserveAspectRatio="none" result="map"/>` +
    `<feDisplacementMap in="SourceGraphic" in2="map" scale="0" xChannelSelector="R" yChannelSelector="G"/></filter>`);
  const filter = svgHost.lastElementChild, img = filter.firstElementChild, disp = filter.lastElementChild;
  const build = () => {
    const w = el.offsetWidth, h = el.offsetHeight;
    if (!w || !h) return;
    const hw = w / 2, hh = h / 2, hmin = Math.min(hw, hh);
    const r = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, hmin);
    const bez = hmin * .95, K = Math.max(.42 * r, 1);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d'), data = g.createImageData(w, h), d = data.data;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const qx = x + .5 - hw, qy = y + .5 - hh;
      let fd, nx, ny;
      if (r > hmin - 1) {   // pill / circle: exact distance
        const ax = Math.max(Math.abs(qx) - (hw - r), 0) * Math.sign(qx), ay = Math.max(Math.abs(qy) - (hh - r), 0) * Math.sign(qy);
        const len = Math.hypot(ax, ay) || 1;
        fd = r - len; nx = ax / len; ny = ay / len;
      } else {              // rounded rect: soft-min field, no creases on the diagonals
        const ex = hw - Math.abs(qx), ey = hh - Math.abs(qy), m = Math.min(ex, ey);
        const wx = Math.exp(-(ex - m) / K), wy = Math.exp(-(ey - m) / K), l = Math.hypot(wx, wy);
        fd = m - K * Math.log(wx + wy); nx = Math.sign(qx) * wx / l; ny = Math.sign(qy) * wy / l;
      }
      const k = 1 - Math.min(Math.max(fd / bez, 0), 1);
      const b = k * k * .45 + (1 - Math.sqrt(Math.max(1 - k * k, 0))) * .55;
      const i = (y * w + x) * 4;
      d[i] = 128 + nx * b * 127;
      d[i + 1] = 128 + ny * b * 127;
      d[i + 2] = 128;
      d[i + 3] = 255;
    }
    g.putImageData(data, 0, 0);
    img.setAttribute('href', c.toDataURL());
    img.setAttribute('width', w);
    img.setAttribute('height', h);
    disp.setAttribute('scale', refract * 2);
  };
  el.classList.add('lg-svg-glass');
  el.style.backdropFilter = `url(#${id}) saturate(1.5) brightness(1.04)`;
  new ResizeObserver(build).observe(el);
}

/* ---------- boot ---------- */
// Finds every [data-glass-stage] (2D glass) and [data-glass-solid] (ray-traced 3D) element,
// wires lens groups, sliders, toggles, dividers and [data-svg-glass] elements, starts one loop.
// Safe to call again (React StrictMode, SPA route changes): elements that already have a stage
// are skipped, new ones are picked up, stages whose element left the DOM release their context.
const live = { stages: [], solids: [] }, owned = new WeakSet();
let atlases = null, looping = false;
async function initLiquidGlass(root = document) {
  if (!atlases) {
    await Promise.all([document.fonts?.load('900 196px Geist'), document.fonts?.load('500 26px "Geist Mono"')]).catch(() => {});
    atlases ??= { text: textAtlas(), code: codeAtlas() };
  }
  const fresh = (sel) => [...root.querySelectorAll(sel)].filter((el) => !owned.has(el) && owned.add(el));
  const stages = fresh('[data-glass-stage]').map((el) => new GlassStage(el, atlases.text, atlases.code));
  const solids = fresh('[data-glass-solid]').map((el) => new SolidStage(el, atlases.text));
  for (const s of stages) {
    wireLensGroups(s.el, (group, btn) => {
      if (btn.dataset.backdrop) s.kind = kindOf(btn.dataset.backdrop);
      if (btn.dataset.mode && group.hasAttribute('data-mode-group')) s.mode = btn.dataset.mode;
      group.dispatchEvent(new CustomEvent('lg:pick', { detail: btn, bubbles: true }));
    });
    wireControls(s.el);
    layoutDivider(s);
  }
  live.stages.push(...stages);
  live.solids.push(...solids);
  for (const el of root.querySelectorAll('[data-svg-glass]')) svgGlass(el, { refract: +el.dataset.refract || 16 });
  if (!looping) {
    looping = true;
    new ResizeObserver(() => live.stages.forEach(layoutDivider)).observe(document.body);
    const step = (list, t) => {
      for (let i = list.length - 1; i >= 0; i--) {
        const s = list[i];
        if (!s.el.isConnected) {   // element removed: free the WebGL context for new stages
          s.gl?.getExtension('WEBGL_lose_context')?.loseContext();
          owned.delete(s.el);
          list.splice(i, 1);
          continue;
        }
        try { s.render(t); } catch (e) {
          if (!s.failed) console.error('[liquid-glass] render failed:', e);
          s.failed = true;
        }
      }
    };
    const frame = (now) => {
      requestAnimationFrame(frame);   // first, so one failing stage never stops the loop
      const t = reduced ? 0 : now / 1000;
      step(live.stages, t);
      step(live.solids, t);
    };
    requestAnimationFrame(frame);
  }
  return { stages: live.stages, solids: live.solids };
}

export {
  initLiquidGlass, GlassStage, SolidStage, svgGlass, KIND, SHAPE, DEFAULTS,
  wireLensGroups as lensGroups, wireControls, draggable, setToggle, placeLens,
};

