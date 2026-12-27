import { onStage } from './voices.ts';
import { grams, norm, isMuted, visibleTurns, availableMemories, settlement } from './memory.ts';
import { weekOf, type Save, type Command } from './types.ts';
import { currentConflict } from './nextChapter.ts';
import { isAddress } from './reference.ts';

/** Keep an established way of addressing someone without turning it into
 * a prefix on every single reply. Never rewrite recorded quotations. */
export function varyAddress(s: Save, c: Command, line: string) {
  const name = s.seed.player.trim();
  const addressed = (v: string) => v.startsWith(name) && /^[，,、]\s*\S/.test(v.slice(name.length));
  if (!name || !addressed(line) || /叫我|喊我|叫我的|全名|称呼我|我的名字|原话|原样|逐字|怎么叫/.test(c.text))
    return line;
  const prior = s.turns.filter((t) => t.scene.line && !isMuted(s, t.id)).slice(-2);
  if (!prior.length || !prior.some((t) => addressed(t.scene.line))) return line;
  const rest = line.slice(name.length + 1).trim();
  return norm(rest).length >= 2 ? rest : line;
}

/** A recurring incidental prop can take over both the narrator's imagery
 * and the character's offstage life. Count distinct appearances in actual
 * prose, not appearances in a summary, a rejected plan, or an option. */
export function restingTopics(s: Save, input = '') {
  if (
    /还记得|记不记得|想起来|接着说|继续讲|再来一|再讲|(?:刚才|上次|你说过|那天).{0,15}(?:原文|原话|来着|还记|再说)/.test(
      input
    )
  )
    return [];
  const visible = visibleTurns(s).slice(-32);
  const recent = visible.slice(-8);
  if (recent.length < 3) return [];
  const closed = settlement(s);
  const ongoing = [
    input,
    ...recent.slice(-2).map((t) => t.text),
    closed ? '' : s.goal,
    closed ? '' : s.criterion?.necessary,
    s.book.name,
    s.book.identity,
    s.book.world,
    s.book.law,
    s.seed.world,
    s.seed.rules,
    s.seed.player,
    s.seed.playerRole,
    ...s.book.cast,
    ...s.places,
    ...availableMemories(s)
      .entries.filter((e) => e.pinned)
      .flatMap((e) => e.cues),
    ...s.threads.filter((t) => t.state === 'open' && !isMuted(s, t.source)).map((t) => t.text),
  ].join(' ');
  const scenes = recent.map((t) => norm(onStage(t.scene) + t.scene.line));
  // The opening incident can still be in a character's backstory and
  // scene summaries long after it stopped being the player's concern.
  // Count its actual uses across the chapter, not mentions in the plan.
  const opening = norm(s.seed.premise || s.book.premise);
  const earlier = visible.slice(0, -8).map((t) => norm(onStage(t.scene) + t.scene.line));
  const keys = new Set(
    visible
      .flatMap((t) => t.scene.cues)
      .filter((key) => !isAddress(s, norm(key)))
      .flatMap((key) => {
        const word = norm(key);
        return [word, ...grams(word, 3)];
      })
  );
  const diaries = availableMemories(s, 'diary')
    .entries.filter((ep) => ep.day > 0)
    .slice(-3)
    .map((ep) => norm(ep.body || ''));
  const cooled: string[] = [];
  for (const w of keys) {
    if (
      w.length < 2 ||
      w.length > 12 ||
      ongoing.includes(w) ||
      isAddress(s, w) ||
      /我|你|她|他们|谁|打算|决定|还是|有点|刚才|新的|对方|手中|赶紧|夜晚|清晨|明天|昨天|今天|放下|拿起|看着|走向|知道|时候|准备|突然|紧张|犹豫|开心|没有|自己|再次/.test(
        w
      )
    )
      continue;
    const hits = scenes.filter((t) => t.includes(w)).length;
    const repeats = diaries.filter((t) => t.includes(w)).length;
    const usedLately = scenes.slice(-4).filter((t) => t.includes(w)).length;
    const motif = opening.includes(w) && hits + earlier.filter((t) => t.includes(w)).length >= 3;
    if (motif || (usedLately && (hits >= 3 || (hits >= 2 && repeats >= 2)))) cooled.push(w);
  }
  // Allow direct callbacks even under an abbreviated noun.
  return cooled
    .filter(
      (w) =>
        !cooled.some((short) => short !== w && w.includes(short)) &&
        !(input && w.length > 2 && (input.includes(w.slice(-2)) || input.includes(w.slice(0, 2))))
    )
    .slice(0, 10);
}

/** Retire only a spent opening image. Player rules, world and ongoing
 * conflicts stay in canon and the original premise stays in the save. */
export function openingContext(premise: string, resting: string[]) {
  if (!resting.length) return premise;
  return (
    premise
      .split(/(?<=[。！？\n])/u)
      .filter((part) => !containsTopic(resting, part))
      .join('') || undefined
  );
}
export const containsTopic = (topics: string[], text: string) => {
  const content = norm(text);
  return topics.some((w) => content.includes(w));
};

export function activePlan(s: Save, resting: string[]) {
  const keep = (part: string) => (containsTopic(resting, part) ? undefined : part);
  const prior = s.chapters[weekOf(s.day) - 2];
  const friction =
    prior?.conflictSource && prior.nextConflict === s.plan.friction ? currentConflict(s) : s.plan.friction;
  return { intent: keep(s.plan.intent), friction: keep(friction), pressure: keep(s.plan.pressure) };
}
