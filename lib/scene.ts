import type { View } from "./letter";

/** 창밖 풍경과 성에를 코드로 그린다. 이미지 파일은 쓰지 않는다. */

function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Palette = {
  sky: [number, string][];
  hills: [string, string];
  far: string;
  mid: string;
  near: string;
  snow: string;
  snowShade: string;
  lights: string[];
  lit: number;
  stars: number;
  moon: boolean;
  tint: [number, number, number];
};

export const PALETTES: Record<View, Palette> = {
  dusk: {
    sky: [[0, "#171b45"], [0.3, "#3a3269"], [0.48, "#7c4b7f"], [0.6, "#c1717f"], [0.7, "#eba588"]],
    hills: ["#8a5b7e", "#5c4472"],
    far: "#46386a",
    mid: "#2f2a56",
    near: "#1b1b3d",
    snow: "#a99fce",
    snowShade: "#6d67a0",
    lights: ["#ffd28a", "#ffbf73", "#ffe6b8", "#ffa96b"],
    lit: 0.4,
    stars: 26,
    moon: false,
    tint: [0.8, 0.77, 0.87],
  },
  night: {
    sky: [[0, "#050a1e"], [0.35, "#0d1c40"], [0.58, "#1e3766"], [0.72, "#3b5a8c"]],
    hills: ["#21365f", "#172a50"],
    far: "#152547",
    mid: "#0f1b38",
    near: "#090f24",
    snow: "#7f9acb",
    snowShade: "#40588c",
    lights: ["#ffd894", "#ffc878", "#fff0cf", "#a9d2ff"],
    lit: 0.3,
    stars: 150,
    moon: true,
    tint: [0.68, 0.76, 0.88],
  },
  dawn: {
    sky: [[0, "#0a2436"], [0.3, "#174a5e"], [0.5, "#45838c"], [0.62, "#9dbfa8"], [0.72, "#efdda4"]],
    hills: ["#4f8587", "#32656f"],
    far: "#28525f",
    mid: "#1b3d4c",
    near: "#102633",
    snow: "#b4d2d3",
    snowShade: "#6f9ba3",
    lights: ["#ffe3a0", "#ffd485", "#fff3d2"],
    lit: 0.16,
    stars: 14,
    moon: false,
    tint: [0.78, 0.87, 0.87],
  },
};

type Light = { x: number; y: number; r: number; c: string; a: number };

const makeCanvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
};

export function paintScene(view: View, w: number, h: number) {
  const p = PALETTES[view];
  const cv = makeCanvas(w, h);
  const g = cv.getContext("2d")!;
  const u = h / 100;
  const rand = rng(20261);
  const lights: Light[] = [];

  const sky = g.createLinearGradient(0, 0, 0, h);
  p.sky.forEach(([at, c]) => sky.addColorStop(at, c));
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);

  // 별
  for (let i = 0; i < p.stars; i++) {
    const y = rand() ** 1.5 * 50 * u;
    g.globalAlpha = (0.25 + rand() * 0.75) * (1 - y / (58 * u));
    g.fillStyle = "#fff";
    g.beginPath();
    g.arc(rand() * w, y, (0.06 + rand() * 0.1) * u, 0, 7);
    g.fill();
  }
  g.globalAlpha = 1;

  // 달
  if (p.moon) {
    const mx = w * 0.76;
    const my = 21 * u;
    const halo = g.createRadialGradient(mx, my, 0, mx, my, 24 * u);
    halo.addColorStop(0, "rgba(190,212,255,.4)");
    halo.addColorStop(0.25, "rgba(150,185,245,.14)");
    halo.addColorStop(1, "rgba(150,185,245,0)");
    g.fillStyle = halo;
    g.fillRect(0, 0, w, h);
    g.fillStyle = "#f3f1e2";
    g.beginPath();
    g.arc(mx, my, 3 * u, 0, 7);
    g.fill();
    lights.push({ x: mx, y: my, r: 5 * u, c: "#eef0e8", a: 0.7 });
  }

  // 산 능선
  const ridge = (base: number, amp: number, seed: number, color: string) => {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, h);
    for (let x = 0; x <= w + 4; x += 4) {
      const t = x / u / 100 + seed;
      const y =
        Math.sin(t * 4.1) * 0.5 + Math.sin(t * 9.7 + 1) * 0.26 + Math.sin(t * 23 + 2) * 0.1 + Math.sin(t * 61) * 0.03;
      g.lineTo(x, (base - y * amp) * u);
    }
    g.lineTo(w, h);
    g.fill();
  };
  ridge(64, 7, 0.3, p.hills[0]);
  ridge(70, 5, 2.1, p.hills[1]);

  const windowLight = (x: number, y: number, ww: number, wh: number, chance: number) => {
    if (rand() > chance) return;
    const c = p.lights[Math.floor(rand() * p.lights.length)];
    const a = 0.55 + rand() * 0.45;
    g.globalAlpha = a;
    g.fillStyle = c;
    g.fillRect(x, y, ww, wh);
    g.globalAlpha = 1;
    if (rand() < 0.3) lights.push({ x: x + ww / 2, y: y + wh / 2, r: (1 + rand() * 1.5) * u, c, a: a * 0.5 });
  };

  // 아파트 단지
  const blocks = (top: number, spread: number, color: string, cell: number, chance: number) => {
    let x = -rand() * 8 * u;
    while (x < w) {
      const bw = (8 + rand() * 8) * u;
      const y = (top + rand() * spread) * u;
      const body = g.createLinearGradient(0, y, 0, h);
      body.addColorStop(0, color);
      body.addColorStop(1, p.near);
      g.fillStyle = body;
      g.fillRect(x, y, bw, h - y);
      // 옥탑과 눈
      const tx = x + bw * (0.2 + rand() * 0.4);
      g.fillRect(tx, y - 1.5 * u, 2.6 * u, 1.6 * u);
      g.fillStyle = p.snowShade;
      g.fillRect(tx - 0.1 * u, y - 1.7 * u, 2.8 * u, 0.3 * u);
      g.fillRect(x, y - 0.25 * u, bw, 0.35 * u);
      const cols = Math.floor((bw - cell * u) / (cell * u));
      const pad = (bw - cols * cell * u) / 2;
      for (let row = 0; y + (row + 1.4) * cell * 1.25 * u < 94 * u; row++)
        for (let c = 0; c < cols; c++) {
          const wx = x + pad + (c + 0.17) * cell * u;
          const wy = y + (row + 0.7) * cell * 1.25 * u;
          g.fillStyle = "rgba(0,0,20,.2)";
          g.fillRect(wx, wy, cell * 0.66 * u, cell * 0.56 * u);
          windowLight(wx, wy, cell * 0.66 * u, cell * 0.56 * u, chance);
        }
      x += bw + (rand() < 0.35 ? (2 + rand() * 7) * u : 0.7 * u);
    }
  };
  blocks(61, 10, p.far, 1.25, p.lit * 0.8);
  // 층 사이 옅은 안개
  const haze = g.createLinearGradient(0, 62 * u, 0, 92 * u);
  haze.addColorStop(0, "rgba(255,255,255,0)");
  haze.addColorStop(1, p.hills[0]);
  g.globalAlpha = 0.4;
  g.fillStyle = haze;
  g.fillRect(0, 62 * u, w, 38 * u);
  g.globalAlpha = 1;
  blocks(72, 8, p.mid, 1.8, p.lit);

  const snowCap = (x: number, y: number, bw: number, t: number) => {
    const c = g.createLinearGradient(0, y - t, 0, y + t * 0.6);
    c.addColorStop(0, p.snow);
    c.addColorStop(1, p.snowShade);
    g.fillStyle = c;
    g.beginPath();
    g.moveTo(x - 0.3 * u, y);
    g.quadraticCurveTo(x, y - t, x + 1.5 * u, y - t);
    g.lineTo(x + bw - 1.5 * u, y - t * 0.9);
    g.quadraticCurveTo(x + bw, y - t, x + bw + 0.3 * u, y);
    const n = Math.max(2, Math.round(bw / (3 * u)));
    for (let i = n; i > 0; i--) {
      const x1 = x + (bw * (i - 1)) / n;
      g.quadraticCurveTo(x1 + bw / n / 2, y + (0.3 + rand() * 0.7) * u, x1, y);
    }
    g.fill();
  };

  // 앞 동네 빌라 옥상
  let x = -4 * u;
  while (x < w) {
    const bw = (17 + rand() * 10) * u;
    const y = (87 + rand() * 6) * u;
    g.fillStyle = p.near;
    g.fillRect(x, y, bw, h - y);
    // 계단실
    const sx = x + bw * 0.12;
    g.fillRect(sx, y - 4.4 * u, 5 * u, 4.6 * u);
    windowLight(sx + 1.7 * u, y - 3 * u, 1.5 * u, 1.7 * u, 0.85);
    snowCap(sx, y - 4.3 * u, 5 * u, 0.9 * u);
    // 물탱크
    if (rand() < 0.75) {
      const kx = x + bw * 0.62;
      g.fillStyle = p.mid;
      g.beginPath();
      g.roundRect(kx, y - 3.3 * u, 4 * u, 3 * u, 0.5 * u);
      g.fill();
      snowCap(kx + 0.2 * u, y - 3.1 * u, 3.6 * u, 0.8 * u);
    }
    // 안테나
    g.strokeStyle = p.near;
    g.lineWidth = 0.18 * u;
    g.beginPath();
    const ax = x + bw * 0.48;
    g.moveTo(ax, y);
    g.lineTo(ax, y - 7 * u);
    for (let i = 0; i < 3; i++) {
      g.moveTo(ax - (1.4 - i * 0.3) * u, y - (6.6 - i * 0.8) * u);
      g.lineTo(ax + (1.4 - i * 0.3) * u, y - (6.6 - i * 0.8) * u);
    }
    g.stroke();
    snowCap(x, y, bw, 1.3 * u);
    for (let i = 0; i < Math.floor(bw / (4 * u)); i++)
      windowLight(x + (1.6 + i * 4) * u, y + 3 * u, 2 * u, 2.2 * u, p.lit * 1.3);
    x += bw + 0.6 * u;
  }

  // 전봇대와 전깃줄
  const px = w * 0.16;
  g.strokeStyle = p.near;
  g.fillStyle = p.near;
  g.fillRect(px - 0.4 * u, 57 * u, 0.8 * u, 43 * u);
  g.fillRect(px - 4 * u, 59 * u, 8 * u, 0.55 * u);
  g.fillRect(px - 3 * u, 62 * u, 6 * u, 0.5 * u);
  g.beginPath();
  g.roundRect(px + 0.5 * u, 65 * u, 1.8 * u, 3.4 * u, 0.4 * u);
  g.fill();
  g.fillStyle = p.snow;
  g.fillRect(px - 4 * u, 58.7 * u, 8 * u, 0.32 * u);
  g.lineWidth = Math.max(1, 0.13 * u);
  for (const [dx, y0] of [[-3.7, 59], [0, 57.4], [3.7, 59], [2.6, 62.2]]) {
    for (const [ex, ey] of [[w * 1.05, y0 - 5], [-w * 0.2, y0 - 2]]) {
      g.beginPath();
      g.moveTo(px + dx * u, y0 * u);
      g.quadraticCurveTo((px + ex) / 2, (y0 + 4) * u, ex, ey * u);
      g.stroke();
    }
  }
  // 가로등
  const lx = px + 6.6 * u;
  const ly = 71 * u;
  g.lineWidth = 0.35 * u;
  g.beginPath();
  g.moveTo(px, 72.5 * u);
  g.quadraticCurveTo(px + 3 * u, 69.8 * u, lx, 70.4 * u);
  g.stroke();
  g.globalCompositeOperation = "lighter";
  const glow = g.createRadialGradient(lx, ly, 0, lx, ly, 13 * u);
  glow.addColorStop(0, "rgba(255,214,150,.85)");
  glow.addColorStop(0.08, "rgba(255,190,115,.38)");
  glow.addColorStop(0.4, "rgba(255,170,95,.1)");
  glow.addColorStop(1, "rgba(255,170,95,0)");
  g.fillStyle = glow;
  g.fillRect(lx - 13 * u, ly - 13 * u, 26 * u, 26 * u);
  g.globalCompositeOperation = "source-over";
  g.fillStyle = "#fff4dc";
  g.beginPath();
  g.ellipse(lx, ly, 0.9 * u, 0.42 * u, 0, 0, 7);
  g.fill();
  lights.push({ x: lx, y: ly, r: 5.5 * u, c: "#ffd08c", a: 0.8 });

  return { scene: cv, bokeh: paintBokeh(cv, lights) };
}

/** 김 너머로 보이는 창밖: 뭉갠 풍경 위에 불빛 번짐을 얹는다. */
function paintBokeh(scene: HTMLCanvasElement, lights: Light[]) {
  const k = 512 / Math.max(scene.width, scene.height);
  const cv = makeCanvas(scene.width * k, scene.height * k);
  const g = cv.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  let src: HTMLCanvasElement = scene;
  while (Math.max(src.width, src.height) > 40) {
    const half = makeCanvas(src.width / 2, src.height / 2);
    const hg = half.getContext("2d")!;
    hg.imageSmoothingQuality = "high";
    hg.drawImage(src, 0, 0, half.width, half.height);
    src = half;
  }
  g.drawImage(src, 0, 0, cv.width, cv.height);
  g.globalCompositeOperation = "lighter";
  for (const l of lights) {
    const r = l.r * k;
    const d = g.createRadialGradient(l.x * k, l.y * k, 0, l.x * k, l.y * k, r);
    d.addColorStop(0, l.c);
    d.addColorStop(0.75, l.c);
    d.addColorStop(1, "transparent");
    g.globalAlpha = l.a * 0.5;
    g.fillStyle = d;
    g.beginPath();
    g.arc(l.x * k, l.y * k, r, 0, 7);
    g.fill();
  }
  return cv;
}

/** 창 가장자리에서 자라는 고사리 모양 성에 */
export function paintFrost(w: number, h: number) {
  const cv = makeCanvas(w, h);
  const g = cv.getContext("2d")!;
  g.fillStyle = "#000";
  g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = "lighter";
  g.lineCap = "round";
  const rand = rng(77);
  const s = Math.min(w, h);

  const fern = (x: number, y: number, a: number, len: number, depth: number, bend: number) => {
    const n = Math.max(4, Math.round(len / (s * 0.0085)));
    const step = len / n;
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const nx = x + Math.cos(a) * step;
      const ny = y + Math.sin(a) * step;
      g.strokeStyle = `rgba(255,255,255,${(1 - t * 0.75) * [0.5, 0.36, 0.26][depth]})`;
      g.lineWidth = Math.max(0.5, s * 0.0024 * (1 - t * 0.7) * [1, 0.62, 0.42][depth]);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(nx, ny);
      g.stroke();
      x = nx;
      y = ny;
      a += bend / n + (rand() - 0.5) * 0.05;
      if (depth < 2 && i > 0) {
        const sub = len * (depth ? 0.26 : 0.34) * (1 - t) * (0.7 + rand() * 0.5);
        if (sub > s * 0.006)
          for (const side of [-1, 1]) fern(x, y, a + side * (0.95 + rand() * 0.15), sub, depth + 1, -side * 0.35);
      }
    }
  };

  // 모서리에 가까울수록 크게
  const corners = [[0, 0, 0.8], [w, 0, 2.35], [0, h, -0.8], [w, h, -2.35]];
  corners.forEach(([cx, cy, dir], c) => {
    const big = c === 0 || c === 3 ? 1 : 0.72;
    const count = 9;
    for (let i = 0; i < count; i++) {
      const spread = (i / (count - 1) - 0.5) * 2;
      const along = Math.abs(spread) * s * 0.3 * big;
      const x = cx + (spread < 0 ? Math.sign(Math.cos(dir)) * along : 0);
      const y = cy + (spread > 0 ? Math.sign(Math.sin(dir)) * along : 0);
      fern(x, y, dir + (rand() - 0.5) * 0.9, s * big * (0.3 - Math.abs(spread) * 0.16) * (0.75 + rand() * 0.5), 0, (rand() - 0.5) * 1.3);
    }
  });
  const edge = (x: number, y: number, a: number) =>
    fern(x, y, a + (rand() - 0.5) * 0.9, s * (0.035 + rand() ** 2 * 0.075), 0, (rand() - 0.5) * 1.4);
  for (let x = 0; x < w; x += s * 0.045) {
    edge(x, 0, Math.PI / 2);
    edge(x, h, -Math.PI / 2);
  }
  for (let y = 0; y < h; y += s * 0.045) {
    edge(0, y, 0);
    edge(w, y, Math.PI);
  }
  return cv;
}
