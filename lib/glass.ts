import { CENTER_Y, type Point, type View } from "./letter";
import { PALETTES, paintFrost, paintScene } from "./scene";

const VERT = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p,0.,1.); }`;

const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes; uniform float uDpr, uTime, uMix, uSnow;
uniform vec3 uTintA, uTintB;
uniform sampler2D uSceneA, uSceneB, uBokehA, uBokehB, uMask, uFog, uFrost;
out vec4 o;

float hash(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float noise(vec2 p){
  vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y);
}
float fbm(vec2 p){ return noise(p)*.55 + noise(p*2.1+7.)*.3 + noise(p*4.3+3.)*.15; }

float snow(vec2 px){
  float s = 0.;
  for (int i=0;i<4;i++){
    float k = float(i), size = 62.+k*44.;
    vec2 p = px + vec2(sin(uTime*.35+k*2.+px.y*.004)*22. + uTime*(5.+k*4.), -uTime*(26.+k*24.));
    vec2 id = floor(p/size), f = fract(p/size)-.5;
    float h = hash(id+k*17.3);
    if (h < .5) continue;
    vec2 c = vec2(hash(id+3.7+k), hash(id+9.1+k))*.6-.3;
    float r = (1.+k*.75)*(.6+h*.6);
    s += smoothstep(r+1.+k*.7, r*.25, length(f-c)*size)*(.85-k*.13);
  }
  return s;
}
vec3 scene(vec2 uv){ return mix(texture(uSceneA,uv).rgb, texture(uSceneB,uv).rgb, uMix); }
vec3 bokeh(vec2 uv){ return mix(textureLod(uBokehA,uv,1.5).rgb, textureLod(uBokehB,uv,1.5).rgb, uMix); }

void main(){
  vec2 px = vec2(gl_FragCoord.x, uRes.y-gl_FragCoord.y)/uDpr;
  vec2 res = uRes/uDpr, uv = px/res;

  float wipe = texture(uMask,uv).r;
  vec2 e = 1.6/res;
  vec2 grad = vec2(texture(uMask,uv+vec2(e.x,0)).r - texture(uMask,uv-vec2(e.x,0)).r,
                   texture(uMask,uv+vec2(0,e.y)).r - texture(uMask,uv-vec2(0,e.y)).r);

  float f = texture(uFog,uv).r*1.4;
  float n = fbm(px*.018);
  float fog = smoothstep(.12,.82, f + (n-.5)*.2);
  float clear = wipe*(.96-.06*noise(px*.35));
  float d = fog*(1.-clear);

  // 닦인 자리에는 얇은 물막이 남아 풍경이 살짝 휜다
  vec2 bend = -grad*fog*7./res;
  vec3 sharp = scene(uv+bend);
  sharp += snow(px)*uSnow*vec3(.9,.95,1.);

  vec3 tint = mix(uTintA,uTintB,uMix);
  vec3 blur = bokeh(uv + (vec2(noise(px*.9),noise(px*.9+40.))-.5)*5./res);
  float dens = .66 + .1*(n-.5) + .05*(1.-uv.y);
  vec3 mist = mix(blur, tint, dens);
  mist += (hash(floor(px*uDpr))-.5)*.028 + (noise(px*1.3)-.5)*.03;

  vec3 col = mix(sharp, mist, d);
  // 물기 어린 테두리
  float rim = dot(grad, normalize(vec2(.5,.85)));
  col += fog*(max(rim,0.)*.2 - max(-rim,0.)*.13);

  float ice = texture(uFrost,uv).r*(1.-wipe*fog);
  vec3 iceCol = mix(tint*1.08, vec3(1.), .5);
  col = mix(col, iceCol, min(ice*.62,.62));

  float v = length((uv-.5)*vec2(.9,1.));
  col *= 1.-.28*smoothstep(.4,.8,v);
  col += (hash(gl_FragCoord.xy+.5)-.5)/255.;
  o = vec4(col,1.);
}`;

type Drip = { x: number; y: number; from: number; to: number; w: number; speed: number; wait: number; seed: number };
type Stroke = { pts: Point[]; brush: number; alpha: number; goal: number; drips: Drip[] };

export const brushFor = (w: number, h: number) => Math.max(13, Math.min(25, Math.min(w, h) * 0.034));

export class Glass {
  private gl: WebGL2RenderingContext;
  private prog: WebGLProgram;
  private loc: Record<string, WebGLUniformLocation | null> = {};
  private tex: Record<string, WebGLTexture> = {};
  private maskCv = document.createElement("canvas");
  private mask = this.maskCv.getContext("2d")!;
  private maskScale = 1;
  private maskDirty = true;
  private fogW = 1;
  private fogH = 1;
  private fog = new Float32Array(1);
  private fogBytes = new Uint8Array(1);
  private strokes: Stroke[] = [];
  private view: View;
  private prevView: View;
  private mixT = 1;
  private quality = 1;
  private dpr = 1;
  private slow = 0.016;
  private frames = 0;
  private raf = 0;
  private last = 0;
  private time = 40;
  private blowFor = 0;
  private calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  private ro: ResizeObserver;

  w = 1;
  h = 1;
  /** full: 김이 가득 찬다 · melt: 천천히 마른다 · clear: 빨리 걷힌다 */
  mode: "full" | "melt" | "clear" = "melt";
  /** 매 프레임 불리는 입김. 세기 0~1 */
  breath: ((now: number) => { level: number; x: number; y: number; rx: number; ry: number }) | null = null;
  onFrame: ((fogAtCenter: number) => void) | null = null;
  onResize: (() => void) | null = null;

  constructor(private canvas: HTMLCanvasElement, view: View, startFogged: boolean) {
    const gl = canvas.getContext("webgl2", { antialias: false, alpha: false });
    if (!gl) throw new Error("webgl2 unavailable");
    this.gl = gl;
    this.view = this.prevView = view;
    this.prog = this.link();
    gl.useProgram(this.prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(this.prog, "p");
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    for (const n of ["uRes", "uDpr", "uTime", "uMix", "uSnow", "uTintA", "uTintB"]) this.loc[n] = gl.getUniformLocation(this.prog, n);
    ["uSceneA", "uSceneB", "uBokehA", "uBokehB", "uMask", "uFog", "uFrost"].forEach((n, i) => {
      this.tex[n] = gl.createTexture();
      gl.uniform1i(gl.getUniformLocation(this.prog, n), i);
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, this.tex[n]);
    });
    if (startFogged) this.mode = "full";
    this.resize();
    if (startFogged) this.fog.fill(1.1);
    this.ro = new ResizeObserver(() => {
      if (canvas.clientWidth !== this.w || canvas.clientHeight !== this.h) {
        this.resize();
        this.onResize?.();
      }
    });
    this.ro.observe(canvas);
    this.raf = requestAnimationFrame(this.frame);
  }

  private link() {
    const gl = this.gl;
    const prog = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(prog, s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
    }
    gl.linkProgram(prog);
    return prog;
  }

  private upload(name: string, src: HTMLCanvasElement, mip: boolean) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + ["uSceneA", "uSceneB", "uBokehA", "uBokehB", "uMask", "uFog", "uFrost"].indexOf(name));
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    this.sampling(mip);
  }

  private sampling(mip: boolean) {
    const gl = this.gl;
    if (mip) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  private paintView(slot: "A" | "B", view: View) {
    const { scene, bokeh } = paintScene(view, this.canvas.width, this.canvas.height);
    this.upload("uScene" + slot, scene, true);
    this.upload("uBokeh" + slot, bokeh, true);
  }

  private resize() {
    this.w = this.canvas.clientWidth || 1;
    this.h = this.canvas.clientHeight || 1;
    const long = Math.max(this.w, this.h);
    const dpr = Math.min(devicePixelRatio || 1, 2, 2200 / long);
    this.dpr = dpr;
    this.quality = 1;
    this.frames = 0;
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
    this.maskScale = Math.min(dpr, 1500 / long);
    this.maskCv.width = Math.round(this.w * this.maskScale);
    this.maskCv.height = Math.round(this.h * this.maskScale);
    this.maskDirty = true;

    const cell = long / 80;
    this.fogW = Math.max(8, Math.round(this.w / cell));
    this.fogH = Math.max(8, Math.round(this.h / cell));
    this.fog = new Float32Array(this.fogW * this.fogH).fill(this.mode === "full" ? 1.1 : 0);
    this.fogBytes = new Uint8Array(this.fogW * this.fogH);

    this.mixT = 1;
    this.paintView("A", this.view);
    this.paintView("B", this.view);
    this.prevView = this.view;
    this.upload("uFrost", paintFrost(this.canvas.width, this.canvas.height), true);
  }

  setView(view: View) {
    if (view === this.view) return;
    this.paintView("A", this.view);
    this.prevView = this.view;
    this.view = view;
    this.paintView("B", view);
    this.mixT = 0;
  }

  begin(p: Point, brush: number) {
    this.strokes.push({ pts: [p], brush, alpha: 1, goal: 1, drips: [] });
    this.maskDirty = true;
  }

  extend(p: Point) {
    const s = this.strokes[this.strokes.length - 1];
    if (!s) return;
    const q = s.pts[s.pts.length - 1];
    if (Math.hypot(p.x - q.x, p.y - q.y) < 2) return;
    s.pts.push({ x: q.x + (p.x - q.x) * 0.72, y: q.y + (p.y - q.y) * 0.72 });
    this.maskDirty = true;
  }

  /** 획을 마치면 가끔 물방울이 맺혀 흘러내린다. */
  end() {
    const s = this.strokes[this.strokes.length - 1];
    if (s) this.maybeDrip(s, 0.4);
    return s?.pts ?? [];
  }

  private maybeDrip(s: Stroke, chance: number) {
    if (this.calm || Math.random() > chance) return;
    const low = s.pts.reduce((a, b) => (b.y > a.y ? b : a));
    s.drips.push({
      x: low.x,
      y: low.y,
      from: low.y,
      to: low.y + s.brush * (2 + Math.random() * 6),
      w: s.brush * (0.13 + Math.random() * 0.08),
      speed: 10 + Math.random() * 22,
      wait: 0.5 + Math.random() * 1.6,
      seed: Math.random() * 9,
    });
  }

  get letter() {
    return this.strokes.filter((s) => s.goal).map((s) => s.pts);
  }

  undo() {
    const s = this.strokes.findLast((s) => s.goal);
    if (s) s.goal = 0;
  }

  wipeAll() {
    for (const s of this.strokes) s.goal = 0;
  }

  setLetter(strokes: Point[][], brush: number) {
    this.strokes = strokes.map((pts) => ({ pts, brush, alpha: 1, goal: 1, drips: [] }));
    this.maskDirty = true;
  }

  /** 김이 서린 뒤 받은 글씨에서도 물이 흐르게 */
  weep() {
    for (const s of this.strokes) if (!s.drips.length) this.maybeDrip(s, 0.18);
  }

  dry() {
    for (const s of this.strokes) s.drips = [];
    this.maskDirty = true;
  }

  private drawMask(dt: number) {
    let moving = false;
    for (const s of this.strokes) {
      if (s.alpha > s.goal) {
        s.alpha = Math.max(0, s.alpha - dt * 3);
        moving = true;
      }
      for (const d of s.drips) {
        if (d.wait > 0) d.wait -= dt;
        else if (d.y < d.to) {
          d.y += d.speed * dt * (0.35 + 0.65 * Math.abs(Math.sin(d.y * 0.09 + d.seed)));
          moving = true;
        }
      }
    }
    this.strokes = this.strokes.filter((s) => s.alpha > 0);
    if (!moving && !this.maskDirty) return;
    this.maskDirty = false;

    const g = this.mask;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.fillStyle = "#000";
    g.fillRect(0, 0, this.maskCv.width, this.maskCv.height);
    g.setTransform(this.maskScale, 0, 0, this.maskScale, 0, 0);
    g.strokeStyle = g.fillStyle = "#fff";
    g.lineCap = g.lineJoin = "round";
    for (const s of this.strokes) {
      const path = smoothPath(s.pts);
      for (const [k, a] of [[1.14, 0.22], [1.04, 0.45], [0.93, 1]]) {
        g.globalAlpha = a * s.alpha;
        g.lineWidth = s.brush * k;
        g.stroke(path);
      }
      for (const d of s.drips) {
        if (d.y <= d.from) continue;
        g.globalAlpha = 0.85 * s.alpha;
        g.lineWidth = d.w;
        g.beginPath();
        g.moveTo(d.x, d.from);
        for (let y = d.from; y < d.y; y += 5) g.lineTo(d.x + Math.sin(y * 0.05 + d.seed) * 0.9, y);
        g.stroke();
        g.globalAlpha = s.alpha;
        g.beginPath();
        g.ellipse(d.x + Math.sin(d.y * 0.05 + d.seed) * 0.9, d.y, d.w * 0.95, d.w * 1.25, 0, 0, 7);
        g.fill();
      }
    }
    this.upload("uMask", this.maskCv, false);
  }

  private stepFog(dt: number, now: number) {
    const b = this.breath?.(now);
    const blowing = !!b && b.level > 0;
    this.blowFor = blowing ? this.blowFor + dt : Math.max(0, this.blowFor - dt * 2);
    const { fogW: W, fogH: H, fog } = this;
    const sx = this.w / W;
    const sy = this.h / H;
    // 불수록 넓게 번진다
    const grow = 0.5 + 0.5 * Math.min(1, this.blowFor / 1.4);
    const loss = dt * { full: 0, melt: 0.14, clear: 0.9 }[this.mode];
    for (let y = 0, i = 0; y < H; y++)
      for (let x = 0; x < W; x++, i++) {
        let v = fog[i];
        if (this.mode === "full") v += (1.1 - v) * Math.min(1, dt * 1.6);
        else if (v > 0) v = Math.max(0, v - loss);
        if (blowing) {
          const dx = ((x + 0.5) * sx - b.x) / (b.rx * grow);
          const dy = ((y + 0.5) * sy - b.y) / (b.ry * grow);
          v = Math.min(1.35, v + b.level * dt * 2.6 * Math.exp(-dx * dx - dy * dy));
        }
        fog[i] = v;
        this.fogBytes[i] = Math.min(255, (v / 1.4) * 255);
      }
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE5);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, W, H, 0, gl.RED, gl.UNSIGNED_BYTE, this.fogBytes);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    this.sampling(false);
    this.onFrame?.(fog[Math.floor(H * CENTER_Y) * W + (W >> 1)]);
  }

  /** 버거운 기기에서는 해상도를 낮춰 움직임을 지킨다 */
  private pace(dt: number) {
    this.slow += (dt - this.slow) * 0.04;
    if (++this.frames < 90 || this.slow < 0.026 || this.quality < 0.5) return;
    this.quality *= 0.78;
    this.frames = 0;
    this.canvas.width = Math.round(this.w * this.dpr * this.quality);
    this.canvas.height = Math.round(this.h * this.dpr * this.quality);
  }

  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0.016;
    this.last = now;
    this.pace(dt);
    this.time += dt;
    this.mixT = Math.min(1, this.mixT + dt * 1.4);
    this.stepFog(dt, now);
    this.drawMask(dt);
    const { gl, loc } = this;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.uniform2f(loc.uRes, this.canvas.width, this.canvas.height);
    gl.uniform1f(loc.uDpr, this.canvas.width / this.w);
    gl.uniform1f(loc.uTime, this.time);
    gl.uniform1f(loc.uMix, this.mixT * this.mixT * (3 - 2 * this.mixT));
    gl.uniform1f(loc.uSnow, this.calm ? 0 : 1);
    gl.uniform3fv(loc.uTintA, PALETTES[this.prevView].tint);
    gl.uniform3fv(loc.uTintB, PALETTES[this.view].tint);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  destroy() {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    Object.values(this.tex).forEach((t) => this.gl.deleteTexture(t));
    this.gl.deleteProgram(this.prog);
  }
}

/** 점을 지나는 매끄러운 곡선. 꺾인 곳(ㄱ, ㄴ)은 꺾인 채로 둔다. */
function smoothPath(pts: Point[]) {
  const path = new Path2D();
  path.moveTo(pts[0].x, pts[0].y);
  if (pts.length === 1) {
    path.lineTo(pts[0].x + 0.01, pts[0].y);
    return path;
  }
  const tangent = (i: number): Point => {
    const a = pts[i - 1];
    const b = pts[i];
    const c = pts[i + 1];
    if (!a || !c) return { x: 0, y: 0 };
    const l1 = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const l2 = Math.hypot(c.x - b.x, c.y - b.y) || 1;
    const ux = (b.x - a.x) / l1;
    const uy = (b.y - a.y) / l1;
    const vx = (c.x - b.x) / l2;
    const vy = (c.y - b.y) / l2;
    if (ux * vx + uy * vy < 0.3) return { x: 0, y: 0 };
    // 가까운 쪽 점의 방향을 더 따른다
    const tx = ux * l2 + vx * l1;
    const ty = uy * l2 + vy * l1;
    const l = Math.hypot(tx, ty) || 1;
    return { x: tx / l, y: ty / l };
  };
  let t = tangent(0);
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const next = tangent(i);
    const k = Math.hypot(b.x - a.x, b.y - a.y) / 3;
    path.bezierCurveTo(a.x + t.x * k, a.y + t.y * k, b.x - next.x * k, b.y - next.y * k, b.x, b.y);
    t = next;
  }
  return path;
}
