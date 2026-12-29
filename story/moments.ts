import { hiddenSources } from './memory.ts';
import { canReconsider } from './alternatives.ts';
import type { Save } from './types.ts';

/** An index into witnessed turns only. The atlas is a set of possibilities.
 * A pivot must still have its quoted evidence in the original scene. */
export function memoryScenes(s: Save) {
  const hidden = hiddenSources(s);
  const marked = new Set(
    s.episodes
      .filter((e) => e.owner === 'shared' && e.pinned && !e.suppressed && !e.supersededBy)
      .flatMap((e) => e.source)
  );
  const days = new Set<number>();
  return s.turns.flatMap((t, index) => {
    if (hidden.has(t.id)) return [];
    const p = t.scene;
    const proof = p.goalProof || p.pivot?.quote;
    const pivot =
      proof &&
      (p.action.includes(proof) || p.line.includes(proof)) &&
      !p.goalSources?.some((id) => hidden.has(id));
    const art = s.frames[t.id];
    const title =
      t.kind === 'begin'
        ? '序章'
        : t.kind === 'resolve'
          ? '章末'
          : marked.has(t.id)
            ? '已置顶'
            : pivot
              ? '心愿转折'
              : p.meeting
                ? '约定'
                : p.guest
                  ? '相遇'
                  : p.bond !== 'steady'
                    ? '关系变化'
                    : art
                      ? '插图'
                      : !days.has(t.day)
                        ? '当日相见'
                        : t.kind === 'move' && t.text
                          ? '旅途选择'
                          : '';
    days.add(t.day);
    return [{ t, index, title, art, canChange: canReconsider(s, index, hidden) }];
  });
}
