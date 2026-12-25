/** Display mask for an opaque portrait drawn on a plain white sheet.
 * Only traverse paper connected to the frame. Pale eyes, clothing and
 * highlights separated by an outline retain the original pixels.
 * A decorated frame, a background or an uncertain silhouette stays a card. */
export function paperMask(pixels: Uint8ClampedArray, width: number, height: number) {
  const size = width * height;
  if (width < 48 || height < 72 || size > 1536 * 1536 || width > height * 1.15 || pixels.length !== 4 * size)
    return;
  // Require a white surround, not just white corners or an interior light.
  const white = (i: number) => {
    const offset = i * 4;
    const r = pixels[offset],
      g = pixels[offset + 1],
      b = pixels[offset + 2],
      min = Math.min(r, g, b);
    return pixels[offset + 3] === 255 && min >= 240 && Math.max(r, g, b) - min <= 12;
  };
  let left = 0,
    right = 0,
    top = 0;
  for (let y = 0; y < height; y++) {
    if (white(y * width)) left++;
    if (white(y * width + width - 1)) right++;
  }
  for (let x = 0; x < width; x++) if (white(x)) top++;
  if (Math.min(left / height, right / height) < 0.88 || top / width < 0.8) return;
  const alpha = new Uint8ClampedArray(size);
  alpha.fill(255);
  const queue = new Uint32Array(size);
  let start = 0,
    end = 0;
  function visit(i: number) {
    if (alpha[i] !== 255) return;
    if (white(i)) {
      alpha[i] = 0;
      queue[end++] = i;
      return;
    }
    // Feather the outside edge only. Do not cross pale ink to erase
    // the inside of a light-coloured garment.
    const j = i * 4,
      light = Math.min(pixels[j], pixels[j + 1], pixels[j + 2]);
    if (light > 174) alpha[i] = Math.max(28, (246 - light) * 3.6);
  }
  for (let x = 0; x < width; x++) {
    visit(x);
    visit(size - width + x);
  }
  for (let y = 0; y < height; y++) {
    visit(y * width);
    visit(y * width + width - 1);
  }
  while (start < end) {
    const i = queue[start++],
      x = i % width;
    if (x > 0) visit(i - 1);
    if (x < width - 1) visit(i + 1);
    if (i >= width) visit(i - width);
    if (i < size - width) visit(i + width);
  }
  if (end < size * 0.19 || end > size * 0.92) return;
  let centre = 0;
  for (let y = Math.floor(height * 0.15); y < height * 0.84; y += 2)
    for (let x = Math.floor(width * 0.28); x < width * 0.72; x += 2) {
      const i = y * width + x;
      if (alpha[i] === 255 && !white(i)) centre++;
    }
  if (centre < size * 0.016) return;
  return alpha;
}
