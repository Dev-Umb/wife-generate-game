import { test } from 'node:test';
import assert from 'node:assert/strict';
import { append, fake, fresh, proposal } from './fixtures.ts';
import {
  availableMemories,
  episodeText,
  original,
  recall,
  rememberTurn,
  reopen,
  replaySources,
  selectByMeaning,
} from '../story/memory.ts';
import { command, lastTurn, type Episode } from '../story/types.ts';
import { packContext, observeDraft, estimateTokens } from '../story/context.ts';
import { sceneTask } from '../story/engine.ts';
import { createModel, defaults } from '../story/model.ts';
import { archiveText, restoreArchive } from '../services/archive.ts';
import { forkAt } from '../services/novelStore.ts';
import { monster } from './monster-session.ts';
import { reflect } from '../story/director.ts';
import { pacing } from '../story/continuity.ts';

function past() {
  const s = fresh();
  for (let i = 0; i < 6; i++) {
    const c = command(i ? 'talk' : 'begin', i === 0 ? '我喜欢把杯子叫作小火车。' : '聊聊别的 ' + i);
    append(
      s,
      c,
      proposal({ change: i === 0 ? '给杯子取名' : '旁边的桌子', cues: i === 0 ? ['小火车'] : ['桌子'] })
    );
    s.episodes.push(rememberTurn(lastTurn(s)));
  }
  s.day = 2;
  return s;
}
const recorded = (day: number, id: string, src: string[] = []) => ({
  id,
  owner: 'shared' as const,
  day,
  title: '旧片段',
  source: src,
  cues: ['索引'],
});
test('an old search result cannot bypass the active branch, current text or visibility', () => {
  const s = past(),
    c = command('talk', '那杯子怎么样？');
  const chosen = recall(s, '小火车', [])[0];
  assert.ok(chosen.original.includes('小火车'));
  const stale = { ...chosen, title: '另一个分支', cues: ['海蟹'], original: '另一个分支里有海蟹。' };
  const refreshed = sceneTask(s, c, [stale, chosen]);
  assert.doesNotMatch(JSON.stringify(refreshed), /海蟹|另一个分支/);
  assert.equal(refreshed.memories.filter((m) => m.id === chosen.id).length, 1);
  assert.equal(refreshed.memories[0].original, original(s.turns[0]));
  const ep = s.episodes.find((e) => e.id === chosen.id)!;
  s.turns[0].text = '我喜欢把杯子叫作小橘子。';
  assert.match(reopen(s, [chosen])[0].original, /小橘子/);
  ep.suppressed = true;
  assert.equal(reopen(s, [chosen]).length, 0);
  assert.doesNotMatch(JSON.stringify(sceneTask(s, c, [chosen])), /小火车|小橘子/);
  assert.match(episodeText(s, ep), /小橘子/);
  const later = monster.episodes.find((e) => e.source.includes(monster.turns[9].id))!;
  assert.equal(reopen(forkAt(monster, monster.turns[8].id), [later]).length, 0);
});
test('permissions apply to an entire day, backstory, personal impressions and standalone revisions', () => {
  const s = past();
  const ids = s.turns.map((t) => t.id);
  const day = recorded(1, 'day:1', ids);
  const diary: Episode = {
    ...recorded(1, 'self:1'),
    owner: 'character',
    body: '私人日记',
    impression: { source: ids[0], quote: '杯子叫作', idea: '避开茶具' },
  };
  s.episodes.push(
    day,
    diary,
    { ...recorded(0, 'legacy:1'), body: '封存词', supersededBy: 'legacy:2', pinned: true },
    { ...recorded(0, 'legacy:2'), body: '前篇原话' },
    { ...recorded(2, 'mine:1'), owner: 'player', body: '只限手写笔记', notedAt: ids[4] },
    { ...recorded(1, 'broken', [ids[0], 'missing']), title: '悬空' },
    { ...recorded(2, 'wrong-day', [ids[0]]) },
    { ...recorded(1, 'wrong-order', [ids[1], ids[0]]) },
    { ...recorded(1, 'mixed', [ids[0]]), body: '替换内容' },
    { ...recorded(3, 'future'), owner: 'character', body: '尚未写下' }
  );
  const normal = availableMemories(s);
  for (const id of ['legacy:1', 'mine:1', 'broken', 'wrong-day', 'wrong-order', 'mixed', 'future'])
    assert.equal(normal.resolve(id), undefined, id);
  assert.equal(availableMemories(s, 'shared').resolve('self:1'), undefined);
  assert.equal(availableMemories(s, 'diary').resolve('legacy:2'), undefined);
  assert.equal(normal.resolve('legacy:2')?.original, '前篇原话');
  assert.equal(normal.impression(diary), '避开茶具');
  diary.impression!.quote = '凭空添加';
  assert.equal(availableMemories(s).impression(diary), undefined);
  diary.impression!.quote = '杯子叫作';
  s.episodes.find((e) => e.id === 'scene:' + ids[0])!.suppressed = true;
  assert.equal(availableMemories(s).impression(diary), undefined);
  assert.equal(availableMemories(s).resolve(day.id), undefined);
  assert.ok(availableMemories(s).resolve('scene:' + ids[1]));
  assert.doesNotMatch(
    JSON.stringify(recall(s, '封存词 私人日记', [])),
    /封存词|替换内容|悬空|尚未写下|只限手写/
  );
});
test('a mute during an asynchronous selector call also stops the result', async () => {
  const s = past();
  const m = fake((task) => {
    const rows = (task.data as { 索引: string[][] }).索引;
    const id = rows.find((v) => v[3] === '给杯子取名')![0];
    s.episodes.find((e) => e.id === 'scene:' + s.turns[0].id)!.suppressed = true;
    return { ids: [id] };
  });
  assert.deepEqual(await selectByMeaning(s, '你还记得小火车吗？', m, () => {}), []);
  assert.equal(m.requests.length, 1);
  assert.doesNotMatch(JSON.stringify(m.requests), /我喜欢把杯子/);
});
test('shrink the request to the low watermark in whole entries without mutating the transcript', () => {
  const bounds = {
    capacity: 3300,
    system: '说话规则'.repeat(24),
    output: 500,
    declaration: '字段'.repeat(55),
  };
  const latest = '最后刚说的完整一句';
  const data = {
    世界法则: '没有魔法',
    有效约定: ['你必须先问我'],
    玩家本轮输入: '请留下',
    最近原文: ['第一句', '第二句', latest],
    想起的片段: [
      { 日: 3, 原文: latest },
      { 日: 1, 原文: '保存证据' },
    ],
    早前进展: Array.from({ length: 12 }, (_, i) => [i, '长篇旧事'.repeat(43) + i]),
  };
  const before = JSON.stringify(data);
  const { prompt, receipt } = packContext(data, bounds);
  assert.ok(receipt.compacted && receipt.dropped > 0);
  assert.ok(receipt.input <= 0.72 * (bounds.capacity - bounds.output));
  assert.equal(receipt.reserved, 500);
  const out = JSON.parse(prompt);
  assert.equal(out.世界法则, data.世界法则);
  assert.deepEqual(out.有效约定, data.有效约定);
  assert.equal(out.玩家本轮输入, data.玩家本轮输入);
  assert.equal(prompt.split(latest).length, 2);
  assert.ok(receipt.originals.has('保存证据') && receipt.originals.has(latest));
  assert.deepEqual(out.早前进展, data.早前进展.slice(-out.早前进展.length));
  assert.equal(JSON.stringify(data), before);
  const again = packContext(data, { ...bounds, capacity: 9000 });
  assert.ok(!again.receipt.compacted && !again.receipt.dropped);
  assert.ok(
    again.receipt.input >=
      estimateTokens(again.prompt) + estimateTokens(bounds.system) + estimateTokens(bounds.declaration)
  );
  assert.throws(() => packContext({ ...data, 玩家本轮输入: '绝不切到一半'.repeat(800) }, bounds), /窗口/);
});
test('the actual adapter counts output, rules and schema. A discarded or trimmed memory receives no credit', async () => {
  const s = past();
  const one = recall(s, '小火车', [])[0];
  const second = { ...one, id: 'large', original: '大段旧事'.repeat(12500) };
  const rows = [one, second].map((m) => [m.day, m.owner, m.original]);
  const model = createModel(defaults.aimon, async (body) => {
    assert.doesNotMatch(JSON.stringify(body), /大段旧事|onContext|originals/);
    return { result: '{"ok":"好"}' };
  });
  const request = {
    name: 'scene',
    data: { 想起: rows, 玩家本轮输入: '给你。' },
    fields: { ok: '答复' },
    instruction: '创作一句',
    maxTokens: 876,
  };
  const delivery = observeDraft();
  await delivery.ask(model, request);
  assert.deepEqual(delivery.delivered([one, second]), [one]);
  const context = delivery.summary([one, second], [one.id]);
  assert.equal(context.window?.dropped, 1);
  assert.equal(context.window?.reserved, 876);
  assert.equal(context.via[one.id], 'local');
  assert.doesNotMatch(JSON.stringify(context), /杯子|旧事|给你/);
  const revised = observeDraft();
  await revised.ask(model, { ...request, data: { 想起: undefined } });
  assert.deepEqual(revised.delivered([one, second]), []);
  const copy = structuredClone(monster);
  lastTurn(copy).context = context;
  assert.deepEqual(restoreArchive(archiveText(copy)).turns.at(-1)?.context, context);
});

test('a day and overlapping recent scenes are sent once, and evicting the day still protects the latest reply', () => {
  const s = past(),
    previous = original(s.turns[0]),
    latest = original(s.turns[1]);
  const group = ['旧事'.repeat(750), previous, latest].join('\n\n');
  const data = {
    本轮: '再说一次',
    最近原文: [previous, latest],
    想起的片段: [{ 原文: group }],
    重访: '昨天在这里',
  };
  const budget = { system: '说话规则', output: 450, capacity: 8200 };
  const full = packContext(data, budget);
  const visible = JSON.parse(full.prompt);
  assert.equal(visible.想起的片段[0].原文, group);
  assert.deepEqual(visible.最近原文, []);
  assert.ok(full.receipt.originals.has(group));
  const compact = packContext(data, { ...budget, capacity: 1450 });
  const after = JSON.parse(compact.prompt);
  assert.ok(compact.receipt.compacted && !compact.receipt.originals.has(group));
  assert.equal(after.最近原文.at(-1), latest);
  assert.equal(after.重访, undefined);
  assert.equal(data.最近原文.length, 2);
});
test('oversized imported cues are bounded for routing without abbreviating the source', async () => {
  const s = past(),
    ep = s.episodes.find((e) => e.id === 'scene:' + s.turns[0].id)!;
  ep.title = '索引'.repeat(1200);
  ep.cues = ['小火车'.repeat(1500)];
  const model = fake((task) => {
    const rows = (task.data as { 索引: [string, string, number, string, string[]][] }).索引;
    const target = rows.find((v) => v[3].startsWith('索引'))!;
    assert.ok(target[3].length <= 55 && target[4][0].length <= 18);
    return { ids: [target[0]] };
  });
  const selected = await selectByMeaning(s, '还记得小火车吗？', model, () => {});
  assert.equal(selected[0]?.original, original(s.turns[0]));
  assert.equal(ep.cues[0].length, 4500);
});

test('a long day keeps every source but only sends full recent turns that fit next to its index', async () => {
  const s = fresh(),
    m = fake();
  for (let i = 0; i < 26; i++) {
    append(s, command('talk', '玩家第' + i + '轮' + '白色'.repeat(590)), proposal({ change: '短索引' + i }));
    s.episodes.push(rememberTurn(lastTurn(s)));
  }
  await reflect(m, s);
  const { 片段: rows } = m.requests.find((t) => t.name === 'reflect')!.data as { 片段: string[][] };
  assert.equal(rows.length, 25);
  assert.ok(estimateTokens(JSON.stringify(rows)) <= 9300);
  assert.equal(rows.at(-1)![2], original(lastTurn(s)));
  assert.ok(rows.some((r, i) => i >= 15 && r[2].startsWith('短索引')));
  for (const [i, r] of rows.entries())
    assert.ok([original(s.turns[i + 1]), s.turns[i + 1].scene.change].includes(r[2]));
  const group = recorded(
    1,
    'day:1',
    s.turns.map((t) => t.id)
  );
  s.episodes.push(group);
  assert.equal(availableMemories(s).resolve(group.id)?.original, s.turns.map(original).join('\n\n'));
  assert.equal(lastTurn(s).text.length, 1186);
});
test('two questions in a row restrain the present conversation, not a new day', () => {
  const s = past();
  s.day = 1;
  for (const t of s.turns.slice(-2)) t.scene.line = '你看过吗？';
  assert.match(pacing(s, command('talk', '嗯')).收尾, /禁止/);
  s.day++;
  assert.doesNotMatch(pacing(s, command('advance')).收尾, /禁止/);
});

test('playback opens recorded evidence from before the scene only, without diary or future leaks', () => {
  const s = past(),
    t = s.turns[2],
    first = s.episodes.find((e) => e.id === 'scene:' + s.turns[0].id)!;
  const diary = { ...recorded(1, 'self:1'), owner: 'character' as const, body: '幕后私事' };
  const note = { ...recorded(1, 'mine:1'), owner: 'player' as const, body: '本人手记' };
  const day = recorded(
    1,
    'day:1',
    s.turns.map((t) => t.id)
  );
  s.episodes.push(diary, note, day);
  t.recalled = [
    diary.id,
    note.id,
    day.id,
    'scene:' + t.id,
    'scene:' + s.turns[5].id,
    'origin',
    'missing',
    first.id,
    first.id,
  ];
  assert.deepEqual(replaySources(s)(t), [first]);
  first.suppressed = true;
  assert.deepEqual(replaySources(s)(t), []);
  delete first.suppressed;
  first.supersededBy = 'scene:' + s.turns[1].id;
  assert.deepEqual(replaySources(s)(t), []);
});
