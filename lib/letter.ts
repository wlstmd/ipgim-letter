/** 편지 = 획의 모음. 서버 없이 URL 해시에 통째로 담는다. */
export type Point = { x: number; y: number };
export type View = "dusk" | "night" | "dawn";
export const VIEWS: { id: View; label: string }[] = [
  { id: "dusk", label: "해질녘" },
  { id: "night", label: "한밤" },
  { id: "dawn", label: "새벽" },
];

export type Letter = {
  view: View;
  /** 좌표·붓 굵기 단위는 보낸 화면의 긴 변을 1600으로 나눈 값 */
  brush: number;
  strokes: Point[][];
  width: number;
  height: number;
};

const VERSION = 1;
const UNITS = 1600;
/** 메신저에서 링크가 잘리지 않는 선 */
export const MAX_CODE_LENGTH = 4000;

function simplify(pts: Point[], tol: number): Point[] {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const dx = pts[b].x - pts[a].x;
    const dy = pts[b].y - pts[a].y;
    const len2 = dx * dx + dy * dy;
    let worst = tol;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const px = pts[i].x - pts[a].x;
      const py = pts[i].y - pts[a].y;
      const t = len2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / len2)) : 0;
      const d = Math.hypot(px - t * dx, py - t * dy);
      if (d > worst) {
        worst = d;
        at = i;
      }
    }
    if (at > 0) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

export function encodeLetter(
  strokes: Point[][],
  brush: number,
  screen: { w: number; h: number },
  view: View,
): string {
  const k = UNITS / Math.max(screen.w, screen.h);
  let minX = Infinity;
  let minY = Infinity;
  for (const s of strokes)
    for (const p of s) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
    }

  const bytes: number[] = [
    VERSION,
    VIEWS.findIndex((v) => v.id === view),
    Math.max(1, Math.min(255, Math.round(brush * k * 4))),
  ];
  const uint = (n: number) => {
    while (n > 127) {
      bytes.push((n & 127) | 128);
      n >>>= 7;
    }
    bytes.push(n);
  };
  const sint = (n: number) => uint(n < 0 ? -n * 2 - 1 : n * 2);

  let cx = 0;
  let cy = 0;
  for (const s of strokes) {
    const pts = simplify(
      s.map((p) => ({ x: (p.x - minX) * k, y: (p.y - minY) * k })),
      0.9,
    );
    uint(pts.length);
    for (const p of pts) {
      const x = Math.round(p.x);
      const y = Math.round(p.y);
      sint(x - cx);
      sint(y - cy);
      cx = x;
      cy = y;
    }
  }

  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** 잘리거나 깨진 링크면 null */
export function decodeLetter(code: string): Letter | null {
  let bin: string;
  try {
    bin = atob(code.replace(/-/g, "+").replace(/_/g, "/"));
  } catch {
    return null;
  }
  if (bin.length < 6 || bin.charCodeAt(0) !== VERSION) return null;
  const view = VIEWS[bin.charCodeAt(1)]?.id;
  const brush = bin.charCodeAt(2) / 4;
  if (!view || !brush) return null;

  let i = 3;
  const uint = () => {
    let n = 0;
    for (let shift = 0; shift < 28; shift += 7) {
      if (i >= bin.length) throw new Error("truncated");
      const b = bin.charCodeAt(i++);
      n |= (b & 127) << shift;
      if (b < 128) return n;
    }
    throw new Error("overflow");
  };
  const sint = () => {
    const n = uint();
    return n & 1 ? -(n + 1) / 2 : n / 2;
  };

  const strokes: Point[][] = [];
  let x = 0;
  let y = 0;
  let width = 0;
  let height = 0;
  try {
    while (i < bin.length) {
      const count = uint();
      if (!count) return null;
      const s: Point[] = [];
      for (let n = 0; n < count; n++) {
        x += sint();
        y += sint();
        if (x < 0 || y < 0 || x > UNITS * 2 || y > UNITS * 2) return null;
        width = Math.max(width, x);
        height = Math.max(height, y);
        s.push({ x, y });
      }
      strokes.push(s);
    }
  } catch {
    return null;
  }
  return strokes.length ? { view, brush, strokes, width, height } : null;
}

/** 건물에 가리지 않게 하늘 쪽에 */
export const CENTER_Y = 0.38;

/** 받는 화면 크기에 맞춰 편지를 가운데(살짝 위)에 놓는다. */
export function placeLetter(letter: Letter, w: number, h: number, baseBrush: number) {
  const bw = letter.width + letter.brush;
  const bh = letter.height + letter.brush;
  const scale = Math.min((w * 0.88) / bw, (h * 0.5) / bh, (baseBrush * 1.2) / letter.brush);
  const ox = (w - letter.width * scale) / 2;
  const oy = h * CENTER_Y - (letter.height * scale) / 2;
  return {
    brush: letter.brush * scale,
    strokes: letter.strokes.map((s) => s.map((p) => ({ x: ox + p.x * scale, y: oy + p.y * scale }))),
    center: { x: w / 2, y: h * CENTER_Y },
    half: { x: (bw * scale) / 2, y: (bh * scale) / 2 },
  };
}
