import { chroma } from '../services/chroma.ts';
export function hasAlpha(pixels: Uint8ClampedArray) {
  for (let i = 3; i < pixels.length; i += 4) if (pixels[i] !== 255) return true;
  return false;
}
/** Display mask for an opaque portrait drawn on paper or a saturated key colour.
 * Only traverse paper connected to the frame. Pale eyes, clothing and
 * highlights separated by an outline retain the original pixels.
 * A decorated frame, a background or an uncertain silhouette stays a card. */
export function paperMask(pixels: Uint8ClampedArray, width: number, height: number) {
  const size = width * height;
  if (width < 48 || height < 72 || size > 1536 * 1536 || width > height * 1.15 || pixels.length !== 4 * size)
    return;
  if (hasAlpha(pixels)) return;
  const distance = (i: number, rgb: number[]) => {
    const offset = i * 4;
    return Math.max(
      Math.abs(pixels[offset] - rgb[0]),
      Math.abs(pixels[offset + 1] - rgb[1]),
      Math.abs(pixels[offset + 2] - rgb[2])
    );
  };
  // A coloured surface has to match the requested key at both upper
  // corners and across nearly all three outer edges. Never infer an
  // arbitrary matte colour from e.g. a portrait framed by an autumn sky.
  const key = chroma.find(({ rgb }) => distance(0, rgb) <= 36 && distance(width - 1, rgb) <= 36);
  const background = (i: number) => {
    if (key) return distance(i, key.rgb) <= 36;
    const offset = i * 4;
    const r = pixels[offset],
      g = pixels[offset + 1],
      b = pixels[offset + 2],
      min = Math.min(r, g, b);
    return min >= 249 && Math.max(r, g, b) - min <= 5;
  };
  let left = 0,
    right = 0,
    top = 0;
  for (let y = 0; y < height; y++) {
    if (background(y * width)) left++;
    if (background(y * width + width - 1)) right++;
  }
  for (let x = 0; x < width; x++) if (background(x)) top++;
  if (Math.min(left / height, right / height) < 0.88 || top / width < 0.8) return;
  const alpha = new Uint8ClampedArray(size);
  alpha.fill(255);
  const queue = new Uint32Array(size);
  let start = 0,
    end = 0;
  function visit(i: number) {
    if (alpha[i] !== 255) return;
    if (background(i)) {
      alpha[i] = 0;
      queue[end++] = i;
      return;
    }
    // Feather the outside edge only. Do not cross pale ink to erase
    // the inside of a light-coloured garment.
    if (key) {
      const d = distance(i, key.rgb);
      if (d < 110) alpha[i] = Math.round((255 * (d - 36)) / 74);
    } else {
      const j = i * 4,
        light = Math.min(pixels[j], pixels[j + 1], pixels[j + 2]);
      if (light > 174 && light < 230) alpha[i] = Math.max(95, (246 - light) * 3.6);
    }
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
      if (alpha[i] === 255 && !background(i)) centre++;
    }
  if (centre < size * 0.016) return;
  return alpha;
}
