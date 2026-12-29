import sharp from 'sharp';
import { eyeLayers } from './eyes.ts';

export function sheetPrompt(look: string, style: string) {
  const green = !/绿|翠|墨玉|green|emerald/iu.test(look);
  const key = green ? 'green' : 'magenta';
  return `Create a production-ready anime Live2D paper doll kit on a single wide 3:2 sprite sheet. Solid chroma key ${key} ${green ? '#00ff00' : '#ff00ff'} background everywhere. ONE original fully clothed adult character. Hand painted cel shaded Japanese visual novel, elegant clean dark outlines, soft gradient hair, luminous eyes. Character description only: ${JSON.stringify(look.slice(0, 650))}. Drawing style only: ${JSON.stringify(style.slice(0, 240))}.
EXACT grid: left HALF full height = one detached front-facing headless torso from exposed neck to thighs, arms down, neck centered and fully painted all the way up, NO hair, no head, fully clothed. Right HALF top 60 percent = one large floating front-facing COMPLETE HEAD including hairstyle and ears, FLAT blank face skin with subtle nose only, NO eyes NO eyebrows NO mouth NO neck, no shoulders. Keep hair away from eyebrows and eyes. Long hair flows out beside face. Right HALF bottom 40 percent contains exactly three centered horizontal rows of isolated matching face parts on ${key} at correct relative scale for this head: top row two separate eyebrows, middle row two separate open anime eyes with lashes, irises, highlights and whites, bottom row one small smiling slightly open mouth with pink interior.
All cells centered with ${key} margins. Separate disjoint cutouts at least 15 pixels apart. No key colour in the art itself. No dividers, no shadows on background, no extra props, no swatches, NO TEXT, no guides, no boxes. Pure ${key} BETWEEN every part. Strict frontal orthographic pose, adult anatomy.`;
}

type Box = { x: number; y: number; w: number; h: number };
type Island = Box & { area: number };
type Pixels = { rgba: Buffer; w: number; h: number };
const cx = (b: Box) => b.x + b.w / 2;
const cy = (b: Box) => b.y + b.h / 2;
const round = Math.round;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export class SheetError extends Error {}
function rejectSheet(): never {
  throw new SheetError('这张拆件图的头身或五官没有分开。其他素材已保留，可以只重绘拆件。');
}

// The actual dimensions and gutters vary by provider. Key the dominant
// border, then work in source pixels; never slice through a part at 50%.
async function pixels(bytes: Buffer): Promise<Pixels> {
  const {
    data: rgba,
    info: { width: w, height: h },
  } = await sharp(bytes, { limitInputPixels: 12_000_000 })
    .toColourspace('srgb')
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (w < 420 || h < 280 || w / h < 1.12 || w / h > 2.15) rejectSheet();
  let vote = 0;
  for (let x = 0; x < w; x++) {
    const i = x * 4;
    vote += rgba[i + 1] > Math.max(rgba[i], rgba[i + 2]) ? 1 : -1;
  }
  for (let i = 0; i < rgba.length; i += 4) {
    const r = rgba[i],
      g = rgba[i + 1],
      b = rgba[i + 2];
    const excess = vote > 0 ? g - Math.max(r, b) : Math.min(r, b) - g;
    if (excess < 24) continue;
    const a = clamp(1 - (excess - 24) / 160, 0, 1);
    rgba[i + 3] = round(rgba[i + 3] * a);
    if (vote > 0) rgba[i + 1] = Math.max(r, b);
    else {
      rgba[i] -= excess;
      rgba[i + 2] -= excess;
    }
  }
  return { rgba, w, h };
}
function components({ rgba, w, h }: Pixels) {
  const seen = new Uint8Array(w * h),
    queue = new Uint32Array(w * h);
  const found: Island[] = [];
  for (let j = 0; j < seen.length; j++) {
    if (seen[j] || rgba[4 * j + 3] < 120) continue;
    let l = w,
      t = h,
      r = 0,
      b = 0,
      tail = 1;
    queue[0] = j;
    seen[j] = 1;
    for (let pos = 0; pos < tail; pos++) {
      const at = queue[pos],
        x = at % w,
        y = Math.floor(at / w);
      l = Math.min(l, x);
      r = Math.max(r, x);
      t = Math.min(t, y);
      b = Math.max(b, y);
      for (let yy = Math.max(y - 1, 0); yy <= Math.min(y + 1, h - 1); yy++)
        for (let xx = Math.max(0, x - 1); xx <= Math.min(w - 1, x + 1); xx++) {
          const k = yy * w + xx;
          if (!seen[k] && rgba[k * 4 + 3] >= 120) {
            seen[k] = 1;
            queue[tail++] = k;
          }
        }
    }
    if (tail > Math.max(9, (w * h) / 50000))
      found.push({ x: l, y: t, w: r - l + 1, h: b - t + 1, area: tail });
    if (found.length > 500) rejectSheet();
  }
  return found.sort((a, b) => b.area - a.area);
}
function padded({ x, y, w, h }: Box, p: Pixels, pad = 2): Box {
  const l = Math.max(0, x - pad),
    t = Math.max(0, y - pad);
  return { x: l, y: t, w: Math.min(p.w, x + w + pad) - l, h: Math.min(p.h, y + h + pad) - t };
}
function identify(p: Pixels) {
  const { w, h } = p,
    pieces = components(p);
  const torso = pieces.find((i) => cx(i) < 0.51 * w && i.h > 0.48 * h);
  const head = pieces.find((i) => cx(i) > 0.5 * w && cy(i) < 0.48 * h && i.h > 0.24 * h);
  if (!torso || !head || torso.x + torso.w > head.x + 6 || head.y + head.h > 0.81 * h) rejectSheet();
  const features = pieces.filter(
    (i) =>
      i.y >= head.y + head.h - 4 && cx(i) > 0.49 * w && i.w > w * 0.024 && i.w < 0.225 * w && i.h < 0.2 * h
  );
  const middle = cx(head);
  const pair = (faces: Island[]) => {
    const left = faces.find((i) => cx(i) < middle - w * 0.018);
    const right = faces.find((i) => cx(i) > middle + w * 0.018);
    if (
      !left ||
      !right ||
      Math.abs(cy(left) - cy(right)) > h * 0.055 ||
      left.x + left.w > right.x ||
      Math.max(left.w / right.w, right.w / left.w) > 1.65
    )
      rejectSheet();
    return [left, right].map((i) => padded(i, p));
  };
  const eyes = pair(features.filter((i) => i.h > h * 0.023));
  const brows = pair(features.filter((i) => cy(i) < eyes[0].y && i.w > eyes[0].w * 0.44));
  const lips = features.find((i) => cy(i) > eyes[0].y + eyes[0].h && Math.abs(cx(i) - middle) < 0.092 * w);
  if (!lips) rejectSheet();
  return { torso: padded(torso, p), head: padded(head, p), eyes, brows, lips: padded(lips, p) };
}
// Use the visible jaw and neck as registration points. Face width, rather
// than total head height (which includes hats and ears), sets the eye line.
function register(p: Pixels, torso: Box, head: Box) {
  const at = (x: number, y: number) => (round(y) * p.w + round(x)) * 4;
  const opaque = (x: number, y: number) => p.rgba[at(x, y) + 3] > 150;
  const spans = (b: Box, dy: number) => {
    const y = b.y + round(dy * b.h);
    let x = b.x,
      r = b.x + b.w - 1;
    while (x < r && !opaque(x, y)) x++;
    while (r > x && !opaque(r, y)) r--;
    return { mid: (x + r) / 2, width: r - x + 1 };
  };
  const neck = spans(torso, 0.016);
  const neckX = Math.abs(neck.mid - cx(torso)) < 0.18 * torso.w ? neck.mid : cx(torso);
  const faceX = spans(head, 0.58).mid;
  const sample = at(faceX, head.y + head.h * 0.72);
  function isFace(x: number, y: number) {
    const i = at(x, y);
    return (
      p.rgba[i + 3] > 175 &&
      Math.abs(p.rgba[i] - p.rgba[sample]) +
        Math.abs(p.rgba[i + 1] - p.rgba[sample + 1]) +
        Math.abs(p.rgba[i + 2] - p.rgba[sample + 2]) <
        115
    );
  }
  let chin = head.y + head.h - 1;
  while (chin > head.y + head.h * 0.7 && !isFace(faceX, chin)) chin--;
  if (chin <= head.y + 0.7 * head.h) rejectSheet();
  function skinWidth(y: number) {
    const edge = (direction: number) => {
      let dx = 0,
        gap = 0;
      for (; dx < head.w * 0.41; dx++) {
        if (isFace(faceX + direction * dx, y)) gap = 0;
        else if (++gap > head.w * 0.025) break;
      }
      return dx - gap;
    };
    return edge(1) + edge(-1);
  }
  const span = clamp(
    Math.max(...[0.17, 0.23, 0.3, 0.34].map((y) => skinWidth(chin - head.w * y))),
    head.w * 0.4,
    head.w * 0.715
  );
  const width = clamp(neck.width * 2.12, torso.h * 0.201, torso.h * 0.269);
  const scale = width / span;
  const targetChin = width * 0.21;
  const offsetX = faceX - head.x;
  const faceLeft = neckX - torso.x - offsetX * scale;
  const faceTop = targetChin - (chin - head.y) * scale;
  const eyeY = targetChin - width * 0.583;
  const pad = round(torso.h * 0.045);
  const top = round(pad - faceTop);
  const left = round(pad - Math.min(0, faceLeft));
  const w = round(Math.max(torso.w, faceLeft + head.w * scale)) + left + pad;
  const h = top + torso.h;
  if (top < 0 || w > p.w * 2 || h > p.h * 2.5 || h < w || head.h * scale < 0.22 * torso.h) rejectSheet();
  return {
    canvas: { width: w, height: h },
    left,
    top,
    faceLeft: left + faceLeft,
    faceTop: pad,
    scale,
    width,
    eyeY: eyeY + top,
    mid: neckX - torso.x + left,
    lipY: top + targetChin - width * 0.263,
  };
}

type Layer = {
  name: string;
  id: string;
  image: { path: string; width: number; height: number };
  rect: { left: number; top: number; width: number; height: number };
  tags: string[];
  visible: boolean;
  opacity: number;
};
export type Parts = {
  layout: {
    format: 'psd2live-layout';
    version: 1;
    name: string;
    canvas: { width: number; height: number };
    groups: never[];
    layers: Layer[];
  };
  files: Record<string, Buffer>;
  portrait: Buffer;
};
export async function extractParts(bytes: Buffer): Promise<Parts> {
  const p = await pixels(bytes);
  const { torso, head, eyes, brows, lips } = identify(p);
  const f = register(p, torso, head);
  const layers: Layer[] = [],
    files: Record<string, Buffer> = {};
  const paint: sharp.OverlayOptions[] = [];
  const crop = (b: Box) =>
    sharp(p.rgba, { raw: { width: p.w, height: p.h, channels: 4 } }).extract({
      left: b.x,
      top: b.y,
      width: b.w,
      height: b.h,
    });
  const add = async (
    name: string,
    tags: string,
    source: sharp.Sharp,
    x: number,
    y: number,
    width: number,
    height?: number,
    center = true,
    preview?: Buffer
  ) => {
    const { data, info } = await source
      .resize(round(width), height ? round(height) : undefined, { fit: 'fill' })
      .png()
      .toBuffer({ resolveWithObject: true });
    const left = round(x - (center ? info.width / 2 : 0)),
      top = round(y - (center ? info.height / 2 : 0));
    if (left < 0 || top < 0 || left + info.width > f.canvas.width || top + info.height > f.canvas.height)
      rejectSheet();
    const size = { width: info.width, height: info.height };
    const path = 'parts/' + name + '.png';
    files[path] = data;
    paint.push({ input: preview ?? data, left, top });
    layers.push({
      name,
      id: name,
      image: { path, ...size },
      rect: { left, top, ...size },
      tags: tags.split(' '),
      visible: true,
      opacity: 1,
    });
  };
  await add('top', 'top', crop(torso), f.left, f.top, torso.w, torso.h, false);
  await add('face', 'face', crop(head), f.faceLeft, f.faceTop, head.w * f.scale, head.h * f.scale, false);
  for (const [i, side] of ['right', 'left'].entries()) {
    const direction = i === 0 ? -1 : 1;
    const x = f.mid + direction * f.width * 0.245;
    const y = f.eyeY;
    const eye = eyes[i],
      brow = brows[i];
    const ew = f.width * 0.3;
    const eh = clamp((ew * eye.h) / eye.w, ew * 0.42, ew * 0.76);
    const layer = await eyeLayers(
      await crop(eye).resize(round(ew), round(eh), { fit: 'fill' }).png().toBuffer(),
      i === 0
    );
    await add('white_' + side, 'eye white ' + side, sharp(layer.base), x, y, ew, eh);
    await add('iris_' + side, 'eye iris ' + side, sharp(layer.pupil), x, y, ew, eh, true, layer.masked);
    await add('lash_' + side, 'eye lash ' + side, sharp(layer.stroke), x, y, ew, eh);
    await add(
      'brow_' + side,
      'brow ' + side,
      crop(brow),
      x + direction * f.width * 0.008,
      y - eh * 0.8,
      ew * 0.93,
      clamp((ew * brow.h) / brow.w, ew * 0.075, ew * 0.25)
    );
  }
  await add(
    'mouth',
    'mouth open',
    crop(lips),
    f.mid,
    f.lipY,
    f.width * 0.21,
    clamp((f.width * 0.21 * lips.h) / lips.w, f.width * 0.054, f.width * 0.127)
  );
  const portrait = await sharp({ create: { ...f.canvas, channels: 4, background: '#00000000' } })
    .composite(paint)
    .png()
    .toBuffer();
  return {
    layout: {
      format: 'psd2live-layout',
      version: 1,
      name: 'Companion',
      canvas: f.canvas,
      groups: [],
      layers,
    },
    files,
    portrait,
  };
}
