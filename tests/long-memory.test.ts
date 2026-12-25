import { test } from 'node:test';
import assert from 'node:assert/strict';
import { append, fake, fresh, proposal } from './fixtures.ts';
import { command, lastTurn } from '../story/types.ts';
import {
  episodeText,
  original,
  recall,
  recollectionDay,
  rememberTurn,
  selectByMeaning,
} from '../story/memory.ts';
import { testimony } from '../story/testimony.ts';

test('same event and speaker, different week: use the seat specified on the requested day', () => {
  const s = fresh();
  for (const [day, seat] of [
    [2, '第五排'],
    [9, '第四排'],
    [16, '第三排'],
  ] as const) {
    s.day = day;
    append(s, command('talk', '电影票买好了吗？'), proposal({ line: '我坐在' + seat + '。' }));
    s.episodes.push(rememberTurn(lastTurn(s)));
  }
  s.day = 18;
  for (const [when, day, seat] of [
    ['上周第二天', 9, '第四排'],
    ['第二周的第二天', 9, '第四排'],
    ['第九天', 9, '第四排'],
    ['第２日', 2, '第五排'],
    ['本周第二天', 16, '第三排'],
    ['两天前', 16, '第三排'],
    ['第十六天', 16, '第三排'],
  ] as const) {
    const q = command('talk', when + '你说你坐在哪一排？');
    assert.equal(recollectionDay(s, q.text), day);
    assert.deepEqual(testimony(s, q).exact, [seat]);
    assert.equal(recall(s, q.text, [])[0].day, day);
  }
  assert.equal(testimony(s, command('talk', '第四天你说你坐在哪一排？')).quotes.length, 0);
  assert.equal(testimony(s, command('talk', '第二十天你说你坐在哪一排？')).quotes.length, 0);
});

test('a large book keeps early, pinned, date-specific and related entries within the semantic index budget', async () => {
  const s = fresh();
  for (let day = 1; day <= 120; day++) {
    s.day = day;
    const title =
      day === 1
        ? '水母'
        : day === 2
          ? '旧日游乐园'
          : day === 7
            ? '晚风风筝'
            : day === 3
              ? '保密的暗号'
              : '普通活动' + day;
    append(s, command('talk', '归档于第' + day + '天。'), proposal({ change: title }));
    const t = lastTurn(s);
    s.episodes.push({ ...rememberTurn(t), pinned: day === 1 || day === 3, suppressed: day === 3 });
    s.episodes.push({ id: 'day:' + day, owner: 'shared', day, cues: [title], title, source: [t.id] });
  }
  const m = fake((t) => {
    const index = (t.data as { 索引: string[][] }).索引;
    assert.ok(index.length <= 42);
    const titles = index.map((e) => e[3]);
    assert.ok(titles.includes('水母') && titles.includes('旧日游乐园') && titles.includes('晚风风筝'));
    assert.ok(!titles.includes('保密的暗号'));
    return { ids: [index.find((e) => e[3] === '旧日游乐园')![0]] };
  });
  const found = await selectByMeaning(s, '第二天你把晚风风筝放在哪儿了？', m, () => {});
  assert.equal(found.length, 1);
  assert.equal(found[0].original, original(s.turns[1]));
  assert.doesNotMatch(JSON.stringify(m.requests), /归档于|保密的暗号/);
});

test('a selected day larger than the context resolves to complete child scenes, without truncated dialogue', async () => {
  const s = fresh();
  for (let i = 0; i < 12; i++) {
    const clue = i === 6 ? '我把蓝鸟胸针别在了你的书包上。' : '剧院的大门被风推开了。';
    append(
      s,
      command('talk', '第' + i + '幕。' + '西窗传来排练的声音。'.repeat(30)),
      proposal({ action: clue })
    );
    s.episodes.push(rememberTurn(lastTurn(s)));
  }
  const group = {
    id: 'day:1',
    owner: 'shared' as const,
    day: 1,
    title: '书包上别了一只蓝鸟',
    cues: ['蓝鸟', '胸针'],
    source: s.turns.map((t) => t.id),
  };
  s.episodes.push(group);
  s.day = 9;
  const m = fake((t) => {
    const rows = (t.data as { 索引: string[][] }).索引;
    return { ids: rows.filter((r) => r[3] === group.title).map((r) => r[0]) };
  });
  const result = await selectByMeaning(s, '初见那天你送的那只鸟还记得吗？', m, () => {});
  assert.ok(episodeText(s, group).length > 2300);
  assert.equal(result[0].id, 'scene:' + s.turns[6].id);
  assert.equal(result[0].original, original(s.turns[6]));
  assert.equal(episodeText(s, group), s.turns.map(original).join('\n\n'));
  assert.doesNotMatch(JSON.stringify(m.requests), /西窗/);
});
