import type { Book, Seed } from './types.ts';
import { grams, norm } from './words.ts';

// Rotate a question for the author, never a plot point or a prescribed
// outcome. The only state shared across new books is the next question.
const angles = [
  '在这里生活的人有什么习以为常的规矩？从这条规矩怎样影响她的安排写起，让没来过这里的读者也看得懂。',
  '同场的另一个人也有自己的打算。那个人做了什么，恰好让她换了一个做法？让读者看到她的回应。',
  '她今天已经独自作了一个有取舍的决定。先写眼前的后果，再带出她为什么这样选。玩家可以有不同看法。',
  '她撇开本职工作，平时最喜欢做什么？从她今天为这份爱好腾出时间引出的事写起，本周的愿望可以晚一点再谈。',
  '从一件她做得比别人熟练的日常小事切入。让她先注意到别人的难处，出于自己的理由做出回应。',
  '她本想照平常的习惯做，今天却主动破了一次例。让玩家在此刻看见具体的原因和影响。',
];
let cursor = Math.floor(Math.random() * angles.length);

/** One draw per deliberate click. A network retry reuses the same brief.
 * Only compare the current editor's draft, without sending it upstream. */
export function openingBrief(previous?: Pick<Book, 'title' | 'premise'>) {
  const angle = angles[cursor];
  cursor = (cursor + 1 + Math.floor(Math.random() * (angles.length - 1))) % angles.length;
  const title = norm(previous?.title || '');
  const premise = previous?.premise || '';
  return {
    angle,
    alternative: angles[cursor],
    repeats(seed: Seed, next: Book) {
      if (!premise || seed.premise.trim()) return false;
      if (norm(next.premise) === norm(premise)) return true;
      // Require the same title motif AND overlapping prose, discounting
      // the words that the player explicitly selected.
      const other = norm(next.title);
      const shared = title.length <= other.length ? title : other;
      const longer = shared === title ? other : title;
      if (shared.length < 4 || !longer.includes(shared)) return false;
      const fixed = Object.values(seed).join(' ');
      if (fixed.includes(shared)) return false;
      const before = grams(premise);
      const matches = [...grams(next.premise)].filter(
        (w) => before.has(w) && !fixed.includes(w) && !longer.includes(w)
      );
      return matches.length >= 2;
    },
  };
}
