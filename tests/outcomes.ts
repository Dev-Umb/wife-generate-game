/** Genuine sentence-level regression readings. These excerpts never ship in the game engine. */
import assert from 'node:assert/strict';
import { createModel, localDefaults } from '../story/model.ts';
import { command, type Save } from '../story/types.ts';
import { checkWish } from '../story/wish.ts';
import { fresh, proposal } from './fixtures.ts';
import { at } from './cloud-session.ts';

const base = createModel(localDefaults);
const model: typeof base = {
  label: base.label,
  async ask(task, signal) {
    const answer = await base.ask(task, signal);
    if (process.env.STORY_TRACE) console.log(task.name, JSON.stringify(answer));
    return answer;
  },
};
async function judge(s: Save, action: string, line: string, complete: boolean) {
  const draft = proposal({ action, line, goalStatus: 'achieved', goalProof: action });
  await checkWish(model, s, command('advance'), draft);
  console.log(s.book.name, draft.goalStatus, draft.goalProof || action);
  assert.equal(draft.goalStatus, complete ? 'achieved' : 'advanced');
  if (complete) assert.ok(draft.goalProof && [action, line].some((v) => v.includes(draft.goalProof!)));
  else assert.equal(draft.goalProof, '');
}
const clock = fresh();
clock.book.name = '千粒';
clock.goal = '修好一只走得过快的怀表';
clock.criterion = {
  goal: clock.goal,
  necessary: '怀表走时恢复正常节奏，不再过快',
  insufficient: '更换了零件',
};
await judge(
  clock,
  '千粒将表壳重重合拢，指尖抹去齿轮缝隙里的机油，表盘秒针平稳跳动。',
  '成了。这老伙计比某些只会换零件的机器靠谱多了。',
  true
);
await judge(clock, '她给断开的表链补上了最后一个扣，指针却还在飞转。', '表链修好了，别再蹭到水。', false);
const movie = fresh();
movie.book.name = '许汐';
movie.goal = '从片头看到片尾做一回观众';
movie.criterion = {
  goal: movie.goal,
  necessary: '本人从片头到片尾完整看完一次电影',
  insufficient: '在电影院工作或在场',
};
await judge(movie, '她把散在座椅间的票根收起来。', '散场了。', false);
await judge(
  movie,
  '银幕光灭，她起身拍了拍衣角，独自走向出口台阶。',
  '片尾曲响完，我盯着黑屏发愣，没听见你叹气。',
  false
);
await judge(movie, '影院顶灯亮了。', '这是我第一次坐在台下，从片头一直看到片尾。', true);
const letter = at(26);
await judge(letter, '趁慢信筒还没升空，迟棠把写给一年后自己的第一封信投进了筒里。', '明年再见。', true);
await judge(letter, '闻秋把自己的信投入慢信筒。迟棠让开一步。', '明年再见。', false);
await judge(letter, '她把写给自己的信举到了慢信筒的投口。', '再等一会。', false);
await judge(letter, '迟棠把信收回衣兜。', '算了，改天再投。', false);
