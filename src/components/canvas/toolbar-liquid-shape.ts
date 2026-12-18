type Point = [number, number];
type Curve = [Point, Point, Point, Point];
const lerp = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
function split([a, b, c, d]: Curve, t: number): [Curve, Curve] {
  const ab = lerp(a, b, t), bc = lerp(b, c, t), cd = lerp(c, d, t);
  const abc = lerp(ab, bc, t), bcd = lerp(bc, cd, t), mid = lerp(abc, bcd, t);
  return [[a, ab, abc, mid], [mid, bcd, cd, d]];
}
function thirds(curve: Curve): Curve[] {
  const [first, rest] = split(curve, 1 / 3);
  return [first, ...split(rest, .5)];
}
const line = (a: Point, b: Point): Curve => [a, lerp(a, b, 1 / 3), lerp(a, b, 2 / 3), b];
function path(curves: Curve[], height: number, flipped: boolean): string {
  const point = ([x, y]: Point) => `${x.toFixed(2)} ${(flipped ? height - y : y).toFixed(2)}`;
  return `path("M ${point(curves[0][0])} ${curves.map(c => `C ${c.slice(1).map(point).join(' ')}`).join(' ')} Z")`;
}
/** 每种形态都保持12段三次贝塞尔，插值时轮廓连续，文字无需缩放。 */
export function toolbarLiquidShapes(width: number, height: number, flipped = false) {
  const cx = width / 2, cy = height / 2, r = Math.min(10, height / 2), k = .55228475;
  const rect: Curve[] = [
    line([cx, 0], [width - r, 0]), [[width - r, 0], [width - r + k * r, 0], [width, r - k * r], [width, r]], line([width, r], [width, cy]),
    line([width, cy], [width, height - r]), [[width, height - r], [width, height - r + k * r], [width - r + k * r, height], [width - r, height]], line([width - r, height], [cx, height]),
    line([cx, height], [r, height]), [[r, height], [r - k * r, height], [0, height - r + k * r], [0, height - r]], line([0, height - r], [0, cy]),
    line([0, cy], [0, r]), [[0, r], [0, r - k * r], [r - k * r, 0], [r, 0]], line([r, 0], [cx, 0])
  ];
  const dropHeight = Math.min(28, height * .85), rx = Math.min(12, width * .12), top = height - dropHeight, middle = height - dropHeight * .55;
  const drop: Curve[] = [
    [[cx, top], [cx + rx * .72, top], [cx + rx, middle - 5], [cx + rx, middle]],
    [[cx + rx, middle], [cx + rx, height - 5], [cx + rx * .25, height - 3], [cx, height]],
    [[cx, height], [cx - rx * .25, height - 3], [cx - rx, height - 5], [cx - rx, middle]],
    [[cx - rx, middle], [cx - rx, middle - 5], [cx - rx * .72, top], [cx, top]]
  ].flatMap(curve => thirds(curve as Curve));
  const dot = drop.map(curve => curve.map(([x, y]) => [cx + (x - cx) * .035, height + (y - height) * .035] as Point) as Curve);
  // 表面张力释放后略微压扁，再回到实际工具条轮廓。
  const settle = rect.map(curve => curve.map(([x, y]) => [cx + (x - cx) * .985, height + (y - height) * .9] as Point) as Curve);
  return { dot: path(dot, height, flipped), drop: path(drop, height, flipped), settle: path(settle, height, flipped), full: path(rect, height, flipped) };
}
