import { violation } from './commitments.ts';
import { recallProposal } from './composition.ts';
import { limitsIssue } from './constraints.ts';
import { continuityIssue } from './continuity.ts';
import { evidenceIssue, unsupportedClaim } from './evidence.ts';
import { declarativeText, grams, norm } from './memory.ts';
import type { Model } from './model.ts';
import type { quietQuestion } from './questions.ts';
import { discreetMoments } from './recollection.ts';
import { chooseDraft, type DraftObserver } from './revision.ts';
import type { Command, Save, Scene } from './types.ts';
import { onStage } from './voices.ts';

type Request = NonNullable<ReturnType<typeof quietQuestion>>;

/** These two answers can be in the very same sentence. A turn id alone
 * is not a safe unit to forward to the writer. Keep both excerpts local
 * to this turn and never write a new index of the sensitive detail. */
async function readPrivately(model: Model, s: Save, request: Request, signal?: AbortSignal) {
  const pool = discreetMoments(s, request.silent, request.open);
  if (!pool.length) return {};
  const copies = pool.map((t) => [declarativeText(t.text), onStage(t.scene), t.scene.line]);
  const ids = ['0', ...pool.map((_, i) => String(i + 1))];
  const result = await model.ask<{ privateSource: string; withheld: string; source: string; quote: string }>(
    {
      name: 'verify_memory',
      temperature: 0.03,
      maxTokens: 240,
      instruction:
        '只做证据摘录。两问的答案可能出自同一幕。先找玩家要求默记的那件事的核心事实，再核对能公开回答的问题。两者不可互换。每项仅摘录一处原文中最小的连续实词，不能照抄问题、指代词或保密要求。找不到选0并留空。',
      data: {
        只可默记: request.silent,
        允许回答: request.open || '无，source 必须选0',
        旧事: copies.map(([玩家, 现场, 角色], i) => ({
          编号: ids[i + 1],
          日: pool[i].day,
          玩家,
          现场,
          角色,
        })),
      },
      fields: {
        privateSource: { one: ids },
        withheld: '保密对象本身的核心词，逐字2至12字，不加人称，不能用「那件事」代替。',
        source: { one: request.open ? ids : ['0'] },
        quote: '只摘录公开问题的直接答案，逐字2至16字。没有公开问题或与保密对象重合时留空。',
      },
    },
    signal
  );
  const read = (index: string, quote: string) => {
    const i = ids.indexOf(index) - 1;
    const text = quote.trim();
    if (i < 0 || norm(text).length < 2 || text.length > 16 || !copies[i].some((copy) => copy.includes(text)))
      return;
    return { text, turn: pool[i] };
  };
  const held = read(result.privateSource, result.withheld);
  const answer = request.open && held ? read(result.source, result.quote) : undefined;
  return { held, answer };
}

export async function discreetReply(
  model: Model,
  s: Save,
  c: Command,
  request: Request,
  signal?: AbortSignal,
  observe?: DraftObserver
) {
  const { held, answer } = await readPrivately(model, s, request, signal);
  const forbidden = held ? new Set([norm(held.text), ...grams(held.text)]) : new Set<string>();
  const allowed = (text: string) => ![...forbidden].some((word) => norm(text).includes(word));
  const shared = answer && allowed(answer.text) && allowed(request.open) ? answer : undefined;
  const evidence = [...new Set([...(held ? [held.turn] : []), ...(shared ? [shared.turn] : [])])];
  const recalled = evidence.map((t) => 'scene:' + t.id);
  const selection = await chooseDraft(
    async (attempt, _, checks) => {
      const shot = await model.ask<Pick<Scene, 'title' | 'mood' | 'action' | 'line'>>(
        {
          name: 'discreet_reply',
          temperature: attempt === 1 ? 0.52 : 0.28,
          maxTokens: 300,
          instruction:
            '扮演角色。玩家有件事只希望你默记。禁止猜测、暗示、解释或复述那件事，包括标题、动作和台词。只写此刻的反应。若有另一个可以回答的问题，用角色的口吻简短回答，保留答案原词。不替玩家行动。',
          data: {
            角色: [s.book.name, s.book.voice],
            玩家: s.seed.player,
            只可默记: held ? '确实记得。' : '没有依据。表现出不确定，不能点头、假装记得或猜答案。',
            回应方式: s.remote
              ? '只发回简短信号，不写现场动作。'
              : held && request.gesture
                ? '用动作回应对方的要求：' + request.gesture
                : '只用一个能看到的无声动作。',
            可另行回答: shared ? [request.open, shared.text] : undefined,
          },
          fields: {
            title: '只根据眼前取一个短标题，最多6字',
            mood: { one: ['calm', 'glad', 'pensive', 'surprised', 'firm', 'shy'] },
            action: s.remote ? { one: [''] } : '一个当面的无声动作，明确写出角色，不带台词、心理或解释。',
            line:
              shared || s.remote
                ? '仅限获准回答的话，最多30字。远程无公开问题时只发一个回应信号。'
                : { one: [''] },
          },
        },
        signal
      );
      const { title, action, line } = shot;
      if (
        ![title, action, line].every(allowed) ||
        (s.remote ? !!action : !action || /[“「『"]/.test(action) || (!shared && line)) ||
        (shared && !line.includes(shared.text)) ||
        (!held && /点.{0,4}头|没忘|当然|还记得|记得[呢啊呀。！]|[👌👍✅]/u.test(action + line))
      ) {
        return checks.reject('discretion', '请用不泄露往事的方式回应。');
      }
      const proposal = recallProposal(shot, shared ? [shared.text] : []);
      const prose = [title, action, line];
      // Give the final editor the scope of this turn's ban as well, so a
      // paraphrase can be rejected. Do not mutate the author's exclusions.
      const seed = held
        ? {
            ...s.seed,
            limits: [s.seed.limits, '本幕禁止提及或暗示「' + held.text + '」'].filter(Boolean).join('。'),
          }
        : s.seed;
      const issue =
        evidenceIssue(c, evidence, proposal) ||
        unsupportedClaim(s, c, line) ||
        violation(s, prose.join('。')) ||
        continuityIssue(proposal, s, c, true, checks) ||
        (await limitsIssue(model, seed, s.book, prose, signal, s, c));
      if (issue) return checks.reject('discretion', '这次回应没有守住约定。');
      return { proposal, recalled };
    },
    signal,
    observe
  );
  if (typeof selection === 'string') throw new Error('这次回应没能守住约定，已停在原处。可以重试。');
  return { ...selection, allowOption: allowed };
}
