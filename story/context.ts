import type { Model, Task } from './model.ts';
import type { Recalled } from './memory.ts';
import type { Turn } from './types.ts';

/** Budget the actual serialized prompt. This is an estimate, not a
 * provider's tokenizer. Count Chinese generously and reserve framing,
 * the schema (including decoder constraints), and the entire response. */
export function estimateTokens(text: string) {
  let units = 0;
  for (const letter of text) {
    const code = letter.codePointAt(0)!;
    units += code > 0xffff ? 12 : code > 127 ? 5 : /[a-zA-Z0-9 ]/.test(letter) ? 2 : 3;
  }
  return Math.ceil(units / 4);
}

type Data = Record<string, unknown>;
interface Bounds {
  system: string;
  declaration?: string;
  output: number;
  capacity: number;
}
export interface ContextRead {
  input: number;
  reserved: number;
  recent: number;
  dropped: number;
  compacted: boolean;
  /** Transient, only for resolving which indexed episodes made the cut.
   * No raw prompt or index is persisted by the accounting layer. */
  originals: Set<string>;
}

const recollections = ['想起的片段', '相关回忆', '较早经历', '想起', '相关往事只用来理解'];
function rawOf(item: unknown) {
  const value = Array.isArray(item)
    ? item.at(-1)
    : item && typeof item === 'object'
      ? (item as Data).原文
      : item;
  return typeof value === 'string' ? value : undefined;
}
export function included(data: Data) {
  const originals = new Set<string>();
  // A quote deliberately attached to the current message is required
  // input, unlike automatically ranked recollections below.
  if (typeof data.本轮引用的共同经历 === 'string') originals.add(data.本轮引用的共同经历);
  for (const k of recollections) {
    const list = data[k];
    if (Array.isArray(list))
      for (const item of list) {
        const text = rawOf(item);
        if (text) originals.add(text);
      }
  }
  return originals;
}

// Only explicitly optional groups may shrink. Never elide a party to an
// agreement, a location, a schema choice, an evidence ID, a rule or the
// current message. Remove whole entries, most relevant memories last.
const optional: [string, number, 'first' | 'last'][] = [
  ['早前进展', 1, 'first'],
  ['上章余波', 1, 'first'],
  ['这一周', 2, 'first'],
  ['已经演过禁止重演', 2, 'first'],
  ['她自己的相处打算只影响举止不照读', 1, 'first'],
  ['近期相处给她的感受只作参考', 1, 'first'],
  ['最近原文', 2, 'first'],
  ['最近发生', 2, 'first'],
  ['现状', 1, 'first'],
  ...recollections.map((k): [string, number, 'last'] => [k, 1, 'last']),
  ['早前进展', 0, 'first'],
  ['最近原文', 1, 'first'],
  ['最近发生', 1, 'first'],
  ...recollections.map((k): [string, number, 'last'] => [k, 0, 'last']),
];

export function packContext(source: unknown, bounds: Bounds) {
  const framing = 192;
  const fixed = framing + estimateTokens(bounds.system) + estimateTokens(bounds.declaration || '');
  const max = bounds.capacity - bounds.output;
  const high = Math.floor(max * 0.9),
    low = Math.floor(max * 0.72);
  const structured = source !== null && typeof source === 'object' && !Array.isArray(source);
  const data: Data = structured ? { ...(source as Data) } : {};
  let dropped = 0;
  // Resolve overlaps against the current window each time it changes. A
  // day may contain the last scene, but losing that day under pressure
  // must not lose the conversation which the player is replying to.
  const raw = included(data);
  const latest = Array.isArray(data.最近原文) ? data.最近原文.at(-1) : undefined;
  if (typeof latest === 'string' && raw.has(latest)) {
    for (const k of recollections) {
      const list = data[k];
      if (Array.isArray(list)) data[k] = list.filter((x) => rawOf(x) !== latest);
    }
  }
  function render() {
    const view = { ...data };
    const originals = included(view);
    if (Array.isArray(view.最近原文)) {
      const episodes = [...originals].map((text) => '\n\n' + text + '\n\n');
      view.最近原文 = view.最近原文.filter(
        (row) => typeof row !== 'string' || !episodes.some((group) => group.includes('\n\n' + row + '\n\n'))
      );
      if (typeof latest === 'string' && raw.has(latest)) originals.add(latest);
    }
    if (view.重访 && Array.isArray(view.想起的片段) && !view.想起的片段.length) delete view.重访;
    const prompt = JSON.stringify(structured ? view : source);
    const recent = Array.isArray(view.最近原文)
      ? view.最近原文.length
      : Array.isArray(view.最近发生)
        ? view.最近发生.length
        : 0;
    return { prompt, originals, recent, input: fixed + estimateTokens(prompt) };
  }
  let packed = render();
  const compacted = packed.input > high;
  if (compacted)
    for (const [key, min, side] of optional) {
      if (packed.input <= low) break;
      const value = data[key];
      if (!Array.isArray(value)) continue;
      const rows = value.slice();
      while (rows.length > min && packed.input > low) {
        side === 'first' ? rows.shift() : rows.pop();
        data[key] = rows;
        const next = render();
        // An overlapping recent turn that is still in a day's original
        // hasn't actually disappeared from the prompt.
        if (next.prompt !== packed.prompt) dropped++;
        packed = next;
      }
    }
  if (packed.input > max)
    throw new Error(
      '这一轮的必要设定和原文超过模型可用窗口。已保留原档，可以缩短这次输入，或切换上下文更长的模型。'
    );
  const { prompt, originals, recent, input } = packed;
  const receipt: ContextRead = { input, reserved: bounds.output, dropped, compacted, originals, recent };
  return { prompt, receipt };
}

/** One instance per attempt. A discarded draft cannot donate its
 * recollections to the one the player actually reads. */
export function observeDraft() {
  let sent = new Set<string>();
  let window: NonNullable<Turn['context']>['window'];
  return {
    ask<T extends object>(model: Model, task: Task<T>, signal?: AbortSignal) {
      sent = included(task.data as Data);
      return model.ask(
        {
          ...task,
          onContext: ({ originals, ...stats }) => {
            sent = originals;
            window = stats;
          },
        },
        signal
      );
    },
    delivered(memories: Recalled[]) {
      return memories.filter((m) => sent.has(m.original));
    },
    summary(memories: Recalled[], ids: string[]): NonNullable<Turn['context']> {
      const via = Object.fromEntries(
        ids.map(
          (id) => [id, memories.find((m) => m.id === id && sent.has(m.original))?.via ?? 'source'] as const
        )
      );
      return { via, ...(window ? { window } : {}) };
    },
  };
}
