import { drawCurve, fitCurve } from "./curve";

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
  /** 좌표와 같은 단위. 그릴 때 화면에 맞춰 함께 늘린다 */
  brush: number;
  strokes: Point[][];
  width: number;
  height: number;
};

/** 붓 굵기를 이만큼으로 나눈 칸에 좌표를 맞춘다. */
const GRID = 8;
/** 원래 획에서 벗어나도 되는 정도(칸) */
const TOLERANCE = 0.8;
const MAX_SPAN = 4096;
/** 메신저에서 링크가 잘리지 않는 선 */
export const MAX_CODE_LENGTH = 2000;

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

const zigzag = (n: number) => (n < 0 ? -n * 2 - 1 : n * 2);
/** 지수 골롬 부호: 작은 수일수록 짧다. k는 흔한 크기 */
const cost = (n: number, k: number) => 2 * (31 - Math.clz32(n + (1 << k))) - k + 1;
const bestK = (all: number[]) => {
  let best = 0;
  let least = Infinity;
  for (let k = 0; k < 8; k++) {
    const c = all.reduce((sum, n) => sum + cost(n, k), 0);
    if (c < least) [best, least] = [k, c];
  }
  return best;
};
const checksum = (digits: number[]) => digits.reduce((h, d) => (h * 37 + d + 1) % 61, 7);

/**
 * 첫 글자 = 1 + 풍경(2비트) + 획 좌표 k(3비트), 끝 글자 = 검사값.
 * 그 사이는 이동 k, 획 수, 획마다 [앞 획에서 옮겨온 거리, 마디 수, 마디 간격].
 */
export function encodeLetter(strokes: Point[][], brush: number, view: View): string {
  const k = GRID / brush;
  const fitted = strokes.map((s) => fitCurve(s.map((p) => ({ x: p.x * k, y: p.y * k })), TOLERANCE));

  const moves: number[] = [];
  const steps: number[] = [];
  let at = fitted[0][0];
  for (const s of fitted)
    s.forEach((p, i) => {
      if (p !== fitted[0][0]) (i ? steps : moves).push(zigzag(p.x - at.x), zigzag(p.y - at.y));
      at = p;
    });
  const kMove = bestK(moves);
  const kStep = bestK(steps);

  const bits: number[] = [];
  const raw = (n: number, size: number) => {
    for (let i = size - 1; i >= 0; i--) bits.push((n >> i) & 1);
  };
  const put = (n: number, order: number) => {
    const v = n + (1 << order);
    const size = 32 - Math.clz32(v);
    raw(0, size - order - 1);
    raw(v, size);
  };
  raw(1, 1);
  raw(VIEWS.findIndex((v) => v.id === view), 2);
  raw(kStep, 3);
  raw(kMove, 3);
  put(fitted.length - 1, 3);
  let m = 0;
  let n = 0;
  fitted.forEach((s, i) => {
    if (i) for (let j = 0; j < 2; j++) put(moves[m++], kMove);
    put(s.length - 1, 1);
    for (let j = 2; j < s.length * 2; j++) put(steps[n++], kStep);
  });

  const digits: number[] = [];
  for (let i = 0; i < bits.length; i += 6) {
    let d = 0;
    for (let j = 0; j < 6; j++) d = d * 2 + (bits[i + j] ?? 0);
    digits.push(d);
  }
  return [...digits, checksum(digits)].map((d) => ALPHABET[d]).join("");
}

/** 잘리거나 깨진 링크면 null */
export function decodeLetter(code: string): Letter | null {
  // 옛 링크는 버전 바이트 1로 시작해서 늘 "AQ"로 열린다
  if (code.startsWith("AQ")) return decodeV1(code);
  const digits = Array.from(code, (c) => ALPHABET.indexOf(c));
  const sum = digits.pop();
  if (digits.length < 2 || digits.includes(-1) || digits[0] < 32 || checksum(digits) !== sum) return null;

  let i = 0;
  const raw = (size: number) => {
    let n = 0;
    while (size--) {
      if (i >= digits.length * 6) throw new Error("truncated");
      n = n * 2 + ((digits[Math.floor(i / 6)] >> (5 - (i % 6))) & 1);
      i++;
    }
    return n;
  };
  const uint = (order: number) => {
    let size = order;
    while (!raw(1)) if (++size > 16) throw new Error("overflow");
    return (1 << size) + raw(size) - (1 << order);
  };
  const sint = (order: number) => {
    const n = uint(order);
    return n & 1 ? -(n + 1) / 2 : n / 2;
  };

  try {
    raw(1);
    const view = VIEWS[raw(2)]?.id;
    const kStep = raw(3);
    const kMove = raw(3);
    if (!view) return null;
    const count = uint(3) + 1;
    const strokes: Point[][] = [];
    let x = 0;
    let y = 0;
    for (let s = 0; s < count; s++) {
      if (s) {
        x += sint(kMove);
        y += sint(kMove);
      }
      const knots = [{ x, y }];
      for (let n = uint(1); n > 0; n--) {
        x += sint(kStep);
        y += sint(kStep);
        knots.push({ x, y });
      }
      strokes.push(drawCurve(knots));
    }
    if (digits.length * 6 - i >= 6) return null;

    let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const s of strokes)
      for (const p of s) {
        minX = Math.min(minX, p.x);
        minY = Math.min(minY, p.y);
        maxX = Math.max(maxX, p.x);
        maxY = Math.max(maxY, p.y);
      }
    if (maxX - minX > MAX_SPAN || maxY - minY > MAX_SPAN) return null;
    return {
      view,
      brush: GRID,
      strokes: strokes.map((s) => s.map((p) => ({ x: p.x - minX, y: p.y - minY }))),
      width: maxX - minX,
      height: maxY - minY,
    };
  } catch {
    return null;
  }
}

/** 처음 버전의 링크: 획마다 [점 수, 간격…]을 바이트로 적었다. */
const V1_UNITS = 1600;
function decodeV1(code: string): Letter | null {
  let bin: string;
  try {
    bin = atob(code.replace(/-/g, "+").replace(/_/g, "/"));
  } catch {
    return null;
  }
  if (bin.length < 6 || bin.charCodeAt(0) !== 1) return null;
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
        if (x < 0 || y < 0 || x > V1_UNITS * 2 || y > V1_UNITS * 2) return null;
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
