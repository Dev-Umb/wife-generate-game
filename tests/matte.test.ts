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
