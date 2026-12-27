import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paperMask } from '../novel/matte.ts';

function portrait() {
  const w = 90,
    h = 120;
  const pixels = new Uint8ClampedArray(w * h * 4).fill(255);
  function fill(x: number, y: number, width: number, height: number, rgb: number[]) {
    for (let j = y; j < y + height; j++) for (let i = x; i < x + width; i++) pixels.set(rgb, (j * w + i) * 4);
  }
  fill(22, 8, 46, 112, [32, 42, 64]);
  fill(25, 27, 13, 10, [255, 255, 255]);
  fill(43, 16, 5, 6, [242, 243, 244]);
  fill(21, 30, 1, 50, [197, 200, 203]);
  return { w, h, pixels, fill };
}

test('stage paper mask preserves pale eyes, enclosed highlights, and source pixels', () => {
  const { w, h, pixels } = portrait(),
    original = pixels.slice();
  const alpha = paperMask(pixels, w, h)!;
  assert.equal(alpha[0], 0);
  assert.equal(alpha[w * h - 2], 0);
  assert.equal(alpha[w * 51 + 44], 255);
  assert.equal(alpha[w * 30 + 32], 255);
  assert.equal(alpha[w * 18 + 46], 255);
  assert.ok(alpha[w * 46 + 21] > 0 && alpha[w * 46 + 21] < 255);
  assert.deepEqual(pixels, original);
});
test('plain pages, decorated frames and coloured backgrounds stay as cards', () => {
  const { w, h, pixels, fill } = portrait();
  fill(0, 0, 4, h, [129, 175, 242]);
  assert.equal(paperMask(pixels, w, h), undefined);
  pixels.fill(255);
  assert.equal(paperMask(pixels, w, h), undefined);
  fill(0, 0, w, h, [250, 230, 247]);
  assert.equal(paperMask(pixels, w, h), undefined);
  assert.equal(paperMask(pixels, 0, 0), undefined);
});
test('any real alpha is authoritative, even a single partial pixel inside a white surround', () => {
  const { w, h, pixels } = portrait();
  pixels[4 * (38 * w + 26) + 3] = 182;
  assert.equal(paperMask(pixels, w, h), undefined);
});
test('a silver fringe close to the paper colour is retained at the outer edge', () => {
  const { w, h, pixels, fill } = portrait();
  fill(22, 12, 9, 22, [243, 246, 249]);
  const alpha = paperMask(pixels, w, h)!;
  assert.equal(alpha[20 * w + 23], 255);
});
for (const key of [
  [0, 255, 0],
  [255, 0, 255],
  [0, 78, 255],
]) {
  test(
    'edge-connected key ' +
      key.join(',') +
      ' preserves a white coat, silver hair, and enclosed matching colours',
    () => {
      const { w, h, pixels, fill } = portrait();
      fill(0, 0, 22, h, key);
      fill(68, 0, 22, h, key);
      fill(22, 0, 46, 8, key);
      fill(22, 13, 13, 22, [247, 249, 250]);
      fill(29, 63, 39, 57, [254, 254, 254]);
      fill(41, 75, 8, 8, key);
      const copy = pixels.slice();
      const alpha = paperMask(pixels, w, h);
      assert.ok(alpha);
      assert.equal(alpha[0], 0);
      assert.equal(alpha[w * h - 1], 0);
      assert.equal(alpha[22 + w * 15], 255);
      assert.equal(alpha[42 + w * 75], 255);
      assert.equal(alpha[67 + w * 88], 255);
      assert.equal(alpha[60 + w * 89], 255);
      assert.deepEqual(copy, pixels);
    }
  );
}
