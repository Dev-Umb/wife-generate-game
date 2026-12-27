import { grams } from './words.ts';
import type { Scene, Turn } from './types.ts';

/** A choice must be in the character's complete own utterance. The player
 * can name the task, but cannot supply one word of the decision. */
export function renewedWish(goal: string, words: string, line: string) {
  const voice = line.trim();
  if (
    !voice ||
    voice.length > 240 ||
    /[？?「」“”『』"]|如果|万一|要是|也许|说不定|可能|下周|下个星期|下星期|下个?月|明年|以后再|改天|没说|没答应|不想|不能|不打算|不再|不会|不愿|别再|还没|算了|替我|代我|你说|你来|你决定/.test(
      voice
    )
  )
    return;
  const choice =
    /我(?:还是|决定|要|打算|想|愿意|一定|会|这周)*(?:重新|再试|再去|再来|再争取|重来|再做|再挑战|再报名|接着|继续)|我(?:改(?:变)?主意了|反悔了|收回.{0,8}(?:放弃|延期|不去))|我还是(?:决定|打算|要|想要|要去)|我决定不等到/.test(
      voice
    );
  if (
    !choice ||
    !/我.{0,8}(?:决定|打算|还是要|要再|要去|想重新|想再|再来|再试|愿意|这次要|重新|继续|重来)/.test(voice)
  )
    return;
  const cues = [...grams(goal)].filter(
    (x) => !/自己|一次|一个|独自|我想|我要|这周|亲自|重新|再来|愿望|想要|希望|尝试|决定|一起|个人/.test(x)
  );
  const linked = (text: string) => cues.some((w) => text.includes(w));
  if (
    !linked(voice) &&
    !(linked(words) && /(?:这件事|原来那件事|这个心愿|这个愿望|那件事|再试一次[。！]?$)/.test(voice))
  )
    return;
  return voice;
}
export function confirmsReturn(goal: string, previous: Turn, turn: Pick<Turn, 'scene' | 'text'>) {
  const p: Scene = turn.scene;
  return (
    p.resumed === true &&
    p.resumeFrom === previous.id &&
    !!p.resumeProof &&
    (previous.scene.goalStatus === 'released' || previous.scene.goalStatus === 'deferred') &&
    p.resumeProof === renewedWish(goal, turn.text, p.line)
  );
}
