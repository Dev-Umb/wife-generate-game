import { test } from 'node:test';
import assert from 'node:assert/strict';
import { artPrompt } from '../services/illustration.ts';
test('a chosen medium replaces the default style, without losing composition or safety constraints', () => {
  for (const kind of ['portrait', 'background', 'scene', 'item'] as const) {
    const p = artPrompt(kind, '深蓝色卷发', '小剧场', ' 铅笔线稿 ');
    assert.ok(p.startsWith('铅笔线稿\n'));
    assert.doesNotMatch(p, /赛璐璐/);
    assert.match(p, /衣着完整.*成年人/);
    assert.equal(artPrompt(kind, '', '', ' '), artPrompt(kind, '', '', ''));
  }
  assert.equal(
    artPrompt('background', '', '小剧场', ''),
    [
      '原创日系视觉小说，手绘动画电影质感，细腻赛璐璐，通透光影。',
      '纯景空镜，无人。宽银幕，丰富的前中远景，留出人物站位，精致的天空与环境光。',
      '小剧场',
      '所有出场者均为虚构的衣着完整的成年人，非写实。无文字、无水印、无界面、无边框。',
    ].join('\n')
  );
});
