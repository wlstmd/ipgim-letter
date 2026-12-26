import type { Point } from "./letter";

/** 두 점 사이를 원호에 가깝게 잇는다. 한쪽 방향을 모르면 다른 쪽을 뒤집어 쓴다. */
function arc(a: Point, b: Point, ta: Point | null, tb: Point | null, out: Point[]) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (!len) return;
  const u = { x: dx / len, y: dy / len };
  const mirror = (t: Point) => {
    const d = 2 * (t.x * u.x + t.y * u.y);
    return { x: d * u.x - t.x, y: d * u.y - t.y };
  };
  const s = ta ?? (tb ? mirror(tb) : u);
  const e = tb ?? (ta ? mirror(ta) : u);
  const cs = Math.max(0, s.x * u.x + s.y * u.y);
  const ce = Math.max(0, e.x * u.x + e.y * u.y);
  const hs = (len * 2) / 3 / (1 + cs);
  const he = (len * 2) / 3 / (1 + ce);
  const steps = cs > 0.999 && ce > 0.999 ? 1 : Math.max(2, Math.min(24, Math.ceil(len / 4)));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const m = 1 - t;
    const p = m * m * m;
    const q = 3 * m * m * t;
    const r = 3 * m * t * t;
    const w = t * t * t;
    out.push({
      x: p * a.x + q * (a.x + s.x * hs) + r * (b.x - e.x * he) + w * b.x,
      y: p * a.y + q * (a.y + s.y * hs) + r * (b.y - e.y * he) + w * b.y,
    });
  }
}

/** 이웃한 세 점을 지나는 원의 접선. 크게 꺾이면 모서리로 보고 null */
function tangent(a: Point | undefined, b: Point, c: Point | undefined): Point | null {
  if (!a || !c) return null;
  const l1 = Math.hypot(b.x - a.x, b.y - a.y);
  const l2 = Math.hypot(c.x - b.x, c.y - b.y);
  if (!l1 || !l2) return null;
  const ux = (b.x - a.x) / l1;
  const uy = (b.y - a.y) / l1;
  const vx = (c.x - b.x) / l2;
  const vy = (c.y - b.y) / l2;
  if (ux * vx + uy * vy < 0.1) return null;
  const x = ux * l2 + vx * l1;
  const y = uy * l2 + vy * l1;
  const l = Math.hypot(x, y);
  return { x: x / l, y: y / l };
}

/** 마디 사이의 곡선 조각들. i번째가 마디 i → i+1 */
function pieces(knots: Point[]): Point[][] {
  const t = knots.map((k, i) => tangent(knots[i - 1], k, knots[i + 1]));
  return knots.slice(1).map((k, i) => {
    const out = [knots[i]];
    arc(knots[i], k, t[i], t[i + 1], out);
    return out;
  });
}

export function drawCurve(knots: Point[]): Point[] {
  return [knots[0], ...pieces(knots).flatMap((p) => p.slice(1))];
}

function distance(p: Point, line: Point[]): number {
  let best = Infinity;
  for (let i = 0; i < line.length; i++) {
    const a = line[i];
    const b = line[i + 1] ?? a;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l = dx * dx + dy * dy;
    const t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0;
    best = Math.min(best, Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy));
  }
  return best;
}

/** 원래 획에서 tol 안에 드는 곡선을 그릴 수 있는 가장 적은 마디(정수 좌표)를 고른다. */
export function fitCurve(pts: Point[], tol: number): Point[] {
  const round = (i: number) => ({ x: Math.round(pts[i].x), y: Math.round(pts[i].y) });
  /** 가장 많이 벗어난 곳. at은 새 마디로 삼을 점 */
  const worst = (idx: number[]) => {
    let err = 0;
    let at = -1;
    pieces(idx.map(round)).forEach((curve, n) => {
      const from = idx[n];
      const to = idx[n + 1];
      for (let i = from + 1; i < to; i++) {
        const d = distance(pts[i], curve);
        if (d > err) {
          err = d;
          at = i;
        }
      }
      const raw = pts.slice(from, to + 1);
      for (const p of curve) {
        const d = distance(p, raw);
        if (d > err) {
          err = d;
          at = to - from > 1 ? (from + to) >> 1 : -1;
        }
      }
    });
    return { err, at };
  };

  let idx = pts.length > 1 ? [0, pts.length - 1] : [0];
  for (;;) {
    const { err, at } = worst(idx);
    if (err <= tol || at < 0) break;
    idx = [...idx, at].sort((a, b) => a - b);
  }
  for (let i = 1; i < idx.length - 1; ) {
    const less = idx.filter((_, n) => n !== i);
    if (worst(less).err <= tol) idx = less;
    else i++;
  }
  const knots = idx.map(round);
  return knots.filter((k, i) => !i || k.x !== knots[i - 1].x || k.y !== knots[i - 1].y);
}
