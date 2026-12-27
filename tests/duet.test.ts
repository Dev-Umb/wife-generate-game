import { test } from 'node:test';
import assert from 'node:assert/strict';
import { artPrompt } from '../services/illustration.ts';
import { createBook } from '../story/director.ts';
import { archiveText, restoreArchive } from '../services/archive.ts';
import { play } from '../story/engine.ts';
import { command } from '../story/types.ts';
import { fresh, fake } from './fixtures.ts';

const look = '灰蓝色齐肩短发，左鬓两枚海星发卡，浅茶色眼睛。白衬衫，蓝裙。';
const playerLook = '浅棕色自然卷，松绿色旧风衣。';
test('the lead keeps exact visual anchors and only an opted-in shared painting sees the player design', () => {
  const scene = artPrompt('scene', look, '分吃蛋糕', '水彩', '', { playerLook, includePlayer: true });
  assert.match(scene, /不可改变的特征.*灰蓝色齐肩短发.*左鬓两枚海星发卡.*浅茶色眼睛/);
  assert.ok(scene.indexOf('左鬓两枚海星发卡') < scene.indexOf('宽银幕'));
  assert.ok(scene.includes(playerLook));
  assert.match(scene, /两人|双人/);
  for (const kind of ['portrait', 'item', 'background', 'scene'] as const) {
    const plain = artPrompt(kind, look, '甜品店', '', '', { playerLook, includePlayer: kind !== 'scene' });
    assert.ok(!plain.includes(playerLook));
    if (kind === 'portrait') assert.match(plain, /不可改变的特征.*两枚海星发卡/);
    if (kind === 'background') assert.ok(!plain.includes('海星发卡'));
  }
  const hidden = artPrompt('scene', look, '分吃蛋糕', '', '', { playerLook: ' ', includePlayer: true });
  assert.match(hidden, /背影|手部|第一人称/);
  assert.match(hidden, /不.*正脸|不.*面容/);
});
test('the player design survives reload but stays out of the story and planning requests', async () => {
  const s = fresh(),
    model = fake();
  s.seed.playerLook = playerLook;
  s.book = await createBook(model, s.seed);
  const next = await play(s, command('begin'), model);
  assert.equal(restoreArchive(archiveText(next)).seed.playerLook, playerLook);
  assert.ok(!JSON.stringify(model.requests).includes(playerLook));
  delete next.seed.playerLook;
  assert.equal(restoreArchive(archiveText(next)).seed.playerLook, undefined);
});
