/*! The thick glass of Liquid Glass, (c) 2026 tombanaszek1-sketch, MIT license.
    https://github.com/tombanaszek1-sketch/liquid-glass-skill (see LICENSE)
    Changed for ILAW: only the thick slab is kept, so that the program is small and every graphics card prepares it quickly.
    Added: frosted middle, rings under the hand, and slabs that join and split like water (a program of its own). */

export interface Flying {
    left: number;
    top: number;
    width: number;
    height: number;
    rad: number;
    /** How much the outline wobbles (px), and its own rhythm. */
    wob: number;
    seed: number;
    frost: number;
    /** Part of the tint (0 to 1). */
    tint: number;
    bezel: number;
    refract: number;
}

const MAX = 16;
const RINGS = 10;

const VS = `#version 300 es
layout(location=0) in vec2 a;
void main(){ gl_Position = vec4(a, 0., 1.); }`;

/** The part of the background that lies behind this canvas. */
const COPY = `#version 300 es
precision highp float;
uniform sampler2D uImg; uniform vec4 uCrop; out vec4 o;
void main(){ o = vec4(textureLod(uImg, 1. - abs(1. - mod((gl_FragCoord.xy + uCrop.xy) / uCrop.zw, 2.)), 0.).rgb, 1.); }`;

const GLASS = `#version 300 es
precision highp float;
uniform sampler2D uBg; uniform vec2 uRes; uniform float uDpr, uTime, uSpec, uBlur;
uniform int uN; uniform vec4 uR[${MAX}]; uniform vec4 uP[${MAX}]; uniform vec4 uT[${MAX}]; uniform vec4 uA[${MAX}];
uniform vec4 uDrop[${RINGS}];
out vec4 o;
float sdRR(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
vec3 bgL(vec2 px, float lod){ return textureLod(uBg, px / uRes, lod).rgb; }
vec3 blurBg(vec2 px, float lod){
  vec3 s = vec3(0.); float rad = exp2(lod) * .9;
  for (int i = 0; i < 8; i++) { float f = float(i), a = f * 2.39996, r = sqrt((f + .5) / 8.) * rad; s += bgL(px + vec2(cos(a), sin(a)) * r, lod); }
  return s / 8.;
}
// Distance to the edge (>= 0 inside) and the outward normal, soft over the corner diagonals.
float field(vec2 v, vec2 b, float r, out vec2 n){
  vec2 s = vec2(v.x >= 0. ? 1. : -1., v.y >= 0. ? 1. : -1.);
  if (r > min(b.x, b.y) - 1.) {
    vec2 q = abs(v) - b + r;
    n = q.x > 0. && q.y > 0. || max(q.x, q.y) > 0. ? s * normalize(max(q, 0.) + 1e-5) : (q.x > q.y ? vec2(s.x, 0.) : vec2(0., s.y));
    return max(-sdRR(v, b, r), 0.);
  }
  float K = max(.42 * r, 1.);
  vec2 e = max(b - abs(v), 0.); float m = min(e.x, e.y);
  vec2 w = exp(-(e - m) / K);
  n = normalize(w * s);
  return max(m - K * log(w.x + w.y), 0.);
}
vec3 envAt(vec3 rw, vec2 px){
  return bgL(px + rw.xy * 60. * uDpr, uBlur + 1.) * .8
    + pow(max(dot(rw, normalize(vec3(-.5, .62, .6))), 0.), 24.) * 1.1
    + pow(max(dot(rw, normalize(vec3(.55, -.5, .67))), 0.), 40.) * .45;
}
// View ray -> curved top face (quarter-round rim) -> flat bottom -> background below. fd: depth from the edge, n: outward,
// p: place on the slab, c: its middle on the screen, g3: refraction, rim width, frost; mag: magnified middle
vec3 slab(vec2 px, vec2 p, vec2 c, mat3 M, vec3 d, float fd, vec2 n, vec3 g3, vec4 T, float mag, float hmin){
  float bez = max(g3.y * 1.5, 1.), k = 1. - clamp(fd / bez, 0., 1.);
  vec2 g = n * .85 * k / sqrt(max(1. - k * k, .015));
  vec2 rip = vec2(0.); float high = 0.;
  for (int j = 0; j < ${RINGS}; j++) {
    vec4 W = uDrop[j];
    if (W.w > 0.) {
      vec2 v = p + c - W.xy; float r = length(v) + 1e-3, x = (r - W.z * 200. * uDpr) / (15. * uDpr);
      float amp = W.w * exp(-W.z * 1.5 - x * x * .1) * smoothstep(0., 18. * uDpr, r);
      rip += v / r * amp * cos(x * 1.9); high += amp * sin(x * 1.9);
    }
  }
  g += rip * .85;
  vec3 N = normalize(vec3(g, 1.));
  float u = 1. - clamp(fd / hmin, 0., 1.), depth = g3.x;
  vec2 base = p * mix(1. / mag, 1., u * u);
  float fl = g3.z * (1. - k * k) * (1. - .75 * clamp(length(rip) * 1.6 + abs(high), 0., 1.)), tir = 0.;
  vec3 r1 = refract(d, N, 1. / 1.5);
  vec3 pe = vec3(base + r1.xy * depth / max(-r1.z, .05), -depth);
  vec3 r2 = refract(r1, vec3(0., 0., 1.), 1.5);
  if (dot(r2, r2) < .01) { r2 = normalize(vec3(r1.xy * .3, -1.)); tir = 1.; }
  vec3 pw = M * pe, rw = M * r2;
  vec2 s = c + pw.xy + rw.xy * ((-depth * 1.5 - pw.z) / min(rw.z, -.05));
  vec3 col = fl > .05 ? blurBg(s, fl) : bgL(s, 0.);
  col *= 1. - .18 * k - .25 * tir;
  col = mix(col, T.rgb, T.a);
  // Water: each ring has a side in the light and a side in the shade, gathers light on its crest, and glints
  float lit = dot(rip, vec2(-.53, .85));
  col *= 1. - .42 * clamp(-lit * .8 - high * .45, 0., 1.);
  col = mix(col, vec3(1.), clamp(lit * .75 + max(high, 0.) * max(high, 0.) * .9, 0., .85));
  vec3 rf = reflect(vec3(0., 0., -1.), normalize(vec3(rip * 1.5, 1.)));
  col += 1.15 * (pow(max(dot(rf, normalize(vec3(-.46, .68, .57))), 0.), 26.) + .7 * pow(max(dot(rf, normalize(vec3(.5, -.42, .76))), 0.), 40.));
  float F = .04 + .96 * pow(1. - clamp(dot(-d, N), 0., 1.), 5.);
  return mix(col, envAt(M * reflect(d, N), px), clamp(max(F, k * k * k * .45) * uSpec, 0., 1.));
}
`;

/** Slabs at rest: each leans in 3D. uA: lean x, lean y, frost, how much of it is there. */
const REST = `${GLASS}
mat3 tiltM(vec2 a){
  float cx = cos(a.x), sx = sin(a.x), cy = cos(a.y), sy = sin(a.y);
  return mat3(cy, 0., -sy, 0., 1., 0., sy, 0., cy) * mat3(1., 0., 0., 0., cx, sx, 0., -sx, cx);
}
void main(){
  vec2 px = gl_FragCoord.xy; o = vec4(0.);
  // Find the slab first; the ray is traced once, after the search.
  int hit = -1;
  for (int i = 0; i < ${MAX}; i++) {
    if (i < uN && hit < 0) { vec2 v = abs(px - uR[i].xy) - uR[i].zw - 9. * uDpr; if (max(v.x, v.y) < 0.) hit = i; }
  }
  if (hit < 0) return;
  vec4 R = uR[hit], P = uP[hit], A = uA[hit];
  float D = 5. * max(R.z, R.w);
  mat3 M = tiltM(A.xy), Mt = transpose(M);
  vec3 e = Mt * vec3(0., 0., D), d = Mt * normalize(vec3(px - R.xy, -D));
  vec2 p = e.xy + d.xy * (-e.z / d.z);
  float a = clamp(.5 - sdRR(p, R.zw, P.w), 0., 1.) * A.w;
  if (a <= 0.) return;
  vec2 n; float fd = field(p, R.zw, P.w, n), hmin = min(R.z, R.w);
  o = vec4(clamp(slab(px, p, R.xy, M, d, fd, n, vec3(P.x, min(P.y, hmin / 1.5), A.z), uT[hit], P.z, hmin), 0., 1.) * a, a);
}`;

/** All slabs as one body of water. uFluid: how far they reach for each other, how close they are to being slabs again.
 *  uA: rhythm, wobble, frost. The normal comes out of the same pass, so there is no second search. */
const WATER = `${GLASS}
uniform vec2 uFluid;
void main(){
  vec2 px = gl_FragCoord.xy; o = vec4(0.);
  float sd = 1e4, dep = 1e4, best = 1e9, sum = 0., K = uFluid.x; vec2 gr = vec2(0., 1.); vec4 mixed = vec4(0.); int hit = 0;
  for (int i = 0; i < ${MAX}; i++) {
    if (i < uN) {
      vec4 R = uR[i], P = uP[i], A = uA[i];
      vec2 v = px - R.xy, n; float r = length(v) + 1e-3, hm = min(R.z, R.w), b1 = sdRR(v, R.zw, P.w);
      float f = field(v, R.zw, P.w, n), b2 = b1 < 0. ? -f : b1;
      float th = atan(v.y, v.x), near = min(1., r / (.7 * hm));
      float a1 = 2. * th + uTime * 2.3 + A.x, a2 = 3. * th - uTime * 3.1 + A.x * 2., a3 = 5. * th + uTime * 4.3 + A.x;
      float lobe = A.y * near * (.5 * sin(a1) + .34 * sin(a2) + .16 * sin(a3));
      float turn = A.y * near * (cos(a1) + 1.02 * cos(a2) + .8 * cos(a3)) / max(r, .5 * hm);
      b1 -= lobe; b2 -= lobe; n -= vec2(-v.y, v.x) / r * turn;
      float h1 = clamp(.5 + .5 * (sd - b1) / K, 0., 1.), h2 = clamp(.5 + .5 * (dep - b2) / K, 0., 1.);
      sd = mix(sd, b1, h1) - K * h1 * (1. - h1);
      dep = mix(dep, b2, h2) - K * h2 * (1. - h2); gr = mix(gr, n, h2);
      float w = exp(-clamp(b1, -60. * uDpr, 400. * uDpr) / (12. * uDpr));
      mixed += w * vec4(P.x, P.y, A.z, uT[i].a); sum += w;
      if (b1 < best) { best = b1; hit = i; }
    }
  }
  float a = clamp(.5 - sd, 0., 1.);
  if (a <= 0.) return;
  mixed /= max(sum, 1e-9);
  float gl = length(gr), land = uFluid.y; vec2 n = gl > 1e-4 ? gr / gl * min(1., gl * 1.6) : vec2(0.);
  vec4 R = uR[hit]; vec2 p = px - R.xy;
  vec3 d = normalize(vec3(p * land, -5. * max(R.z, R.w)));
  o = vec4(clamp(slab(px, p, R.xy, mat3(1.), d, max(-dep, 0.), n, mixed.xyz, vec4(uT[hit].rgb, mixed.a), mix(1., uP[hit].z, land), mix(90. * uDpr, min(R.z, R.w), land)), 0., 1.) * a, a);
}`;

interface Program {
    p: WebGLProgram;
    u: Record<string, WebGLUniformLocation | null>;
}
type Lean = { rx: number; ry: number; vx: number; vy: number };

const color = (s = ''): [number, number, number, number] => {
    const [r = 0, g = 0, b = 0, a = 0] = s.split(',').map(Number);
    return [r / 255, g / 255, b / 255, a];
};

export class GlassStage {
    readonly canvas = document.createElement('canvas');
    gl: WebGL2RenderingContext | null = null;
    /** The boxes are looked for in here. */
    el: HTMLElement = document.createElement('div');
    slabs = '.gl > [data-glass]';
    /** The glass of a slab that does not say what it is like. */
    plain = { refract: 34, bezel: 15, mag: 1, frost: 2, tint: '255,255,255,.4' };
    /** Only these, and where they fly (client px). */
    only?: HTMLElement[];
    at?: Map<Element, Flying>;
    fluid?: { k: number; land: number };
    /** At most this many dots for each px. */
    cap = 2;
    spec = 1.3;
    painted = false;
    /** Why there is no glass, in words. */
    trouble = '';
    private begun: Partial<Record<'copy' | 'rest' | 'water', WebGLProgram>> = {};
    private done: Partial<Record<'copy' | 'rest' | 'water', Program>> = {};
    private since: Partial<Record<'copy' | 'rest' | 'water', number>> = {};
    private par: { COMPLETION_STATUS_KHR: number } | null = null;
    private tex!: WebGLTexture;
    private fbo!: WebGLFramebuffer;
    private w = 0;
    private h = 0;
    private dpr = 1;
    private now = 0;
    private last = 0;
    private rings: [x: number, y: number, at: number, k: number][] = [];
    private leans = new WeakMap<Element, Lean>();
    private radii = new WeakMap<Element, number>();

    constructor(private behind: HTMLCanvasElement) {
        this.canvas.className = 'gl';
        this.canvas.setAttribute('aria-hidden', 'true');
        this.canvas.addEventListener('webglcontextlost', (e) => {
            e.preventDefault();
            this.gl = null;
            this.trouble = 'context lost';
        });
        this.setup();
    }

    private setup() {
        const gl = (this.gl = this.canvas.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' }));
        if (!gl) return void (this.trouble = 'no WebGL2');
        this.par = gl.getExtension('KHR_parallel_shader_compile');
        this.begin('copy', COPY);
        this.begin('rest', REST);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        const texture = (unit: number) => {
            const t = gl.createTexture()!;
            gl.activeTexture(gl.TEXTURE0 + unit);
            gl.bindTexture(gl.TEXTURE_2D, t);
            return t;
        };
        this.tex = texture(0);
        texture(1);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        this.fbo = gl.createFramebuffer()!;
    }

    /** Begins a program without waiting for it, so the page does not stop meanwhile. */
    private begin(name: 'copy' | 'rest' | 'water', fs: string) {
        const gl = this.gl!;
        const p = gl.createProgram()!;
        for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]] as const) {
            const s = gl.createShader(type)!;
            gl.shaderSource(s, src);
            gl.compileShader(s);
            gl.attachShader(p, s);
        }
        gl.linkProgram(p);
        gl.flush();
        this.begun[name] = p;
        this.since[name] = performance.now();
    }
    private has(name: 'copy' | 'rest' | 'water'): Program | null {
        const ready = this.done[name];
        if (ready) return ready;
        const gl = this.gl;
        const p = this.begun[name];
        if (!gl || !p) return null;
        // Some drivers never say that they are done. After a while the program is asked for directly.
        const late = performance.now() - this.since[name]! > (name === 'water' ? 9000 : 4000);
        if (this.par && !late && !gl.getProgramParameter(p, this.par.COMPLETION_STATUS_KHR)) return null;
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
            const why = gl.getAttachedShaders(p)!.map((s) => gl.getShaderInfoLog(s)).join(' ') + gl.getProgramInfoLog(p);
            console.warn('[glass] ' + name + ': ' + why);
            this.trouble = name + ' did not compile: ' + why.slice(0, 160);
            delete this.begun[name];
            // Without the drop ILAW goes on; without the glass itself it takes the still picture.
            if (name !== 'water') this.gl = null;
            return null;
        }
        const u: Program['u'] = {};
        const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
        for (let i = 0; i < n; i++) {
            const full = gl.getActiveUniform(p, i)!.name;
            u[full.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, full);
        }
        return (this.done[name] = { p, u });
    }

    /** Whether the glass can be painted now. */
    get ready() {
        return !!(this.has('copy') && this.has('rest'));
    }
    /** Whether the slabs can turn into water. That program is prepared after the glass is on the screen. */
    get wet() {
        return !!this.gl && !!this.has('water');
    }

    look(el: HTMLElement) {
        const { refract, bezel, frost } = el.dataset;
        const p = this.plain;
        return { refract: +(refract ?? p.refract), bezel: +(bezel ?? p.bezel), frost: +(frost ?? p.frost) };
    }

    leanOf(el: Element): Lean {
        let s = this.leans.get(el);
        if (!s) this.leans.set(el, (s = { rx: 0, ry: 0, vx: 0, vy: 0 }));
        return s;
    }

    /** A ring at a point (client px); up to ten at a time. */
    drop(x: number, y: number, k: number) {
        const r = this.canvas.getBoundingClientRect();
        this.rings = [...this.rings.slice(1 - RINGS), [(x - r.left) * this.dpr, (y - r.top) * this.dpr, this.now, k]];
    }
    /** The canvas went down by so many px: the rings stay where they are on the page. */
    shift(by: number) {
        for (const r of this.rings) r[1] -= by * this.dpr;
    }
    /** How many rings run now. */
    get running() {
        return this.rings.filter((r) => this.now - r[2] < 2.4).length;
    }

    private resize(r: DOMRect) {
        const dpr = Math.min(window.devicePixelRatio || 1, this.cap);
        const w = Math.max(1, Math.round(r.width * dpr));
        const h = Math.max(1, Math.round(r.height * dpr));
        if (w === this.w && h === this.h && dpr === this.dpr) return;
        this.rings = [];
        Object.assign(this, { w, h, dpr });
        this.canvas.width = w;
        this.canvas.height = h;
        this.radii = new WeakMap();
        const gl = this.gl!;
        gl.activeTexture(gl.TEXTURE0);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        // Past the edge the background goes on, mirrored.
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex, 0);
    }

    render(t: number) {
        const gl = this.gl;
        if (!gl || !this.ready) return;
        const water = this.fluid ? this.has('water') : null;
        if (this.fluid && !water) return;
        const box = this.canvas.getBoundingClientRect();
        if (!box.width || !box.height) return;
        this.resize(box);
        const { w, h, dpr: d } = this;
        const dt = Math.min(Math.max(t - (this.last || t), 0), 0.05);
        this.last = this.now = t;

        gl.activeTexture(gl.TEXTURE1);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.behind);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.viewport(0, 0, w, h);
        const copy = this.done.copy!;
        const b = this.behind.getBoundingClientRect();
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
        gl.useProgram(copy.p);
        gl.uniform1i(copy.u.uImg, 1);
        gl.uniform4f(copy.u.uCrop, (box.left - b.left) * d, (b.bottom - box.bottom) * d, b.width * d, b.height * d);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.activeTexture(gl.TEXTURE0);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);

        const R: number[] = [];
        const P: number[] = [];
        const T: number[] = [];
        const A: number[] = [];
        for (const el of this.only || this.el.querySelectorAll<HTMLElement>(this.slabs)) {
            if (R.length === MAX * 4) break;
            const fly = this.at?.get(el);
            const r = fly || el.getBoundingClientRect();
            if (!r.width || !r.height || r.top + r.height < box.top || r.top > box.bottom) continue;
            const ds = el.dataset;
            const tint = color(ds.tint ?? this.plain.tint);
            const look = this.look(el);
            const half = [(r.width / 2) * d, (r.height / 2) * d];
            R.push((r.left + r.width / 2 - box.left) * d, (box.bottom - r.top - r.height / 2) * d, half[0], half[1]);
            let rad = fly ? fly.rad : this.radii.get(el);
            if (rad === undefined) this.radii.set(el, (rad = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0));
            const g = fly || { ...look, tint: 1 };
            P.push(g.refract * d, g.bezel * d, +(ds.mag ?? this.plain.mag), Math.min(rad * d, half[0], half[1]));
            T.push(tint[0], tint[1], tint[2], tint[3] * g.tint);
            if (fly) A.push(fly.seed, fly.wob * d, fly.frost, 1);
            else {
                // A spring with a little overshoot moves the slab to its lean.
                const s = this.leanOf(el);
                const rad1 = Math.PI / 180;
                s.vx += (((+ds.rx! || 0) * rad1 - s.rx) * 170 - s.vx * 13) * dt;
                s.vy += (((+ds.ry! || 0) * rad1 - s.ry) * 170 - s.vy * 13) * dt;
                s.rx += s.vx * dt;
                s.ry += s.vy * dt;
                A.push(s.rx, s.ry, look.frost, 1);
            }
        }
        const { p, u } = water || this.done.rest!;
        gl.useProgram(p);
        gl.uniform1i(u.uBg, 0);
        gl.uniform2f(u.uRes, w, h);
        gl.uniform1f(u.uDpr, d);
        gl.uniform1f(u.uTime, t % 3600);
        gl.uniform1f(u.uSpec, this.spec);
        gl.uniform1f(u.uBlur, Math.log2(24 * d) - 0.6);
        if (this.fluid) gl.uniform2f(u.uFluid, Math.max(1, this.fluid.k * d), this.fluid.land);
        gl.uniform1i(u.uN, R.length / 4);
        if (R.length) for (const [name, list] of [['uR', R], ['uP', P], ['uT', T], ['uA', A]] as const) gl.uniform4fv(u[name], list);
        const rings = new Float32Array(RINGS * 4);
        this.rings.forEach(([x, y, at, k], i) => t - at < 2.4 && rings.set([x, h - y, Math.max(0, t - at), k], i * 4));
        gl.uniform4fv(u.uDrop, rings);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        if (!this.painted) {
            this.painted = true;
            this.begin('water', WATER);
        }
    }

    end() {
        this.gl?.getExtension('WEBGL_lose_context')?.loseContext();
        this.gl = null;
        this.canvas.remove();
    }
}
