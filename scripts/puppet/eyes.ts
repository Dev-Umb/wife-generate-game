import sharp from 'sharp';

const clamp = (x: number, l: number, r: number) => Math.max(l, Math.min(x, r));
const median = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];

/** The outside lash is much longer than the inside one. Centering the
 * sprite by its bounds leaves both pupils looking toward the nose. Measure
 * the opening from its two pale margins instead, separating the original
 * iris (highlights included), sclera and eyelash for independent motion. */
export async function eyeLayers(source: Buffer, screenLeft: boolean) {
  const {
    data,
    info: { width: w, height: h },
  } = await sharp(source).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const offset = (x: number, y: number) => 4 * (w * y + x);
  const pale = (i: number) => {
    const r = data[i],
      g = data[i + 1],
      b = data[i + 2];
    return data[i + 3] > 150 && Math.min(r, g, b) > 156 && Math.max(r, g, b) - Math.min(r, g, b) < 52;
  };
  const dark = (i: number) => data[i + 3] > 115 && (data[i] + data[i + 1] + data[i + 2]) / 3 < 125;
  const measurements: { x: number; width: number; center: number }[] = [];
  for (let y = Math.round(h * 0.42); y < h * 0.75; y++) {
    const ids = Array.from({ length: w }, (_, x) => x).filter((x) => pale(offset(x, y)));
    if (ids.length < 3) continue;
    const left = ids[0],
      right = ids.at(-1)!;
    if (right - left < w * 0.43) continue;
    let l = left,
      r = right;
    while (l < r && pale(offset(l, y))) l++;
    while (r > l && pale(offset(r, y))) r--;
    if (r - l < w * 0.22 || r - l > w * 0.72) continue;
    measurements.push({ x: (l + r) / 2, width: r - l + 1, center: (left + right) / 2 });
  }
  const facing = screenLeft ? 1 : -1;
  const good = measurements.length >= 2;
  const x0 = good ? median(measurements.map((m) => m.x)) : w * 0.5;
  const radius = good ? median(measurements.map((m) => m.width)) * 0.5 : w * 0.224;
  const center = good ? median(measurements.map((m) => m.center)) : w * 0.5;
  // Remove the nasal bias without overcorrecting into a divergent gaze.
  const target = clamp(
    center - w * 0.025 * facing,
    w * 0.5 - 1 + Math.min(0, facing * w * 0.048),
    w * 0.5 + Math.max(0, facing * w * 0.048)
  );
  const dx = Math.round(clamp(target - x0, -0.14 * w, 0.14 * w));
  const iris = Buffer.alloc(data.length),
    lash = Buffer.alloc(data.length),
    white = Buffer.from(data);
  const edge = new Int32Array(w);
  for (let x = 0; x < w; x++) {
    let y = 0;
    while (y < h && !dark(offset(x, y))) y++;
    edge[x] = y;
  }
  const under = new Int32Array(w);
  for (let x = 0; x < w; x++) {
    const d = Math.abs(x - x0) / radius;
    let base = median([...edge.slice(Math.max(0, x - 2), x + 3)]);
    if (base > h * 0.65) base = Math.min(base, Math.round(h * 0.48));
    const thickness = Math.round(h * (0.16 + 0.035 * Math.min(d, 1)));
    let y = Math.min(h, base + thickness);
    if (d > 0.74) {
      for (let j = base; j < Math.min(h * 0.77, y + thickness); j++) {
        if (pale(offset(x, j))) {
          y = j;
          break;
        }
      }
    }
    if (d < 0.85) y = Math.max(y, Math.round(h * (0.2 + 0.067 * d * d)));
    under[x] = y;
    for (let j = 0; j < y; j++) {
      const i = offset(x, j);
      data.copy(lash, i, i, i + 4);
      if (j < y - 1) white[i + 3] = 0;
    }
  }
  for (let y = 0; y < h; y++) {
    const ry = (y - h * 0.56) / (h * 0.438);
    const span = radius * Math.sqrt(Math.max(0.01, 1 - ry * ry));
    // Follow the changing contour of the iris (including its dark limbal
    // ring), keeping the eyelid above it rather than on the moving pupil.
    let l = clamp(Math.round(x0 - span), 1, w - 2),
      r = clamp(Math.round(x0 + span), 1, w - 2);
    const search = Math.ceil(w * 0.085);
    for (let x = Math.max(0, l - search); x < Math.min(w, l + search); x++)
      if (pale(offset(x, y)) && !pale(offset(x + 1, y))) {
        l = x + 1;
        break;
      }
    for (let x = Math.min(w - 1, r + search); x > Math.max(r - search, 0); x--)
      if (pale(offset(x, y)) && !pale(offset(x - 1, y))) {
        r = x - 1;
        break;
      }
    const whites: number[] = [];
    const bleed = Math.max(1, Math.round(w * 0.026));
    for (let x = 1; x < w - 1; x++)
      if ((x < l - bleed || x > r + bleed) && pale(offset(x, y))) whites.push(offset(x, y));
    const shade = [0, 1, 2].map((c) =>
      whites.length
        ? Math.round(whites.reduce((a, i) => a + data[i + c], 0) / whites.length)
        : Math.round(197 + 54 * clamp((y / h - 0.18) * 3, 0, 1))
    );
    for (let x = Math.max(l - bleed, 0); x <= Math.min(r + bleed, w - 1); x++) {
      const i = offset(x, y);
      if (y < under[x] - 1 || y < h * 0.11) continue;
      if (x >= l && x <= r && x + dx >= 0 && x + dx < w) data.copy(iris, i + dx * 4, i, i + 4);
      for (let c = 0; c < 3; c++) white[i + c] = shade[c];
    }
  }
  const png = (pixels: Buffer) =>
    sharp(pixels, { raw: { width: w, height: h, channels: 4 } })
      .png()
      .toBuffer();
  const [base, pupil, stroke] = await Promise.all([png(white), png(iris), png(lash)]);
  const masked = await sharp(pupil)
    .composite([{ input: base, blend: 'dest-in' }])
    .png()
    .toBuffer();
  return { base, pupil, stroke, masked, dx, x0, center, good };
}
