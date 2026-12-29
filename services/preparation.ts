import { sendJson } from '../story/model.ts';
import type { BoundPortrait, Materials, Submission, Ticket } from '../story/preparation.ts';
import { emptySeed } from '../story/types.ts';

export type Action = 'submit' | 'pause' | 'status' | 'retry' | 'sheet' | 'keep' | 'remove';

// A standalone commission belongs to this browser, never to an exported
// save or a fork. Keep its capability out of the model and the archive.
const studioKey = (id: string) => 'after-seven.rig.' + id;
export function studioJob(id: string) {
  try {
    return localStorage.getItem(studioKey(id)) || undefined;
  } catch {
    // A browser with local storage disabled can still read a book.
    return undefined;
  }
}
export function attachStudio(id: string, ticket: string) {
  localStorage.setItem(studioKey(id), ticket);
}
export function detachStudio(id: string, ticket?: string) {
  if (ticket && studioJob(id) === ticket) localStorage.removeItem(studioKey(id));
}
/** Reserve the new slot before opening the reader. A failed save must
 * leave the commission attached to the draft. */
export async function openWithStudio(draft: string, book: string, open: () => Promise<void>) {
  const ticket = studioJob(draft);
  if (ticket) attachStudio(book, ticket);
  try {
    await open();
  } catch (e) {
    detachStudio(book, ticket);
    throw e;
  }
  detachStudio(draft, ticket);
}
/** Only after the revision-checked deletion has succeeded. */
export async function removePreparations(id: string, main?: string) {
  const portrait = studioJob(id);
  const jobs = [main, portrait].filter((t): t is string => !!t);
  const results = await Promise.allSettled(jobs.map((t) => preparation.change(t, 'remove')));
  detachStudio(id, portrait);
  if (results.some((r) => r.status === 'rejected')) throw new Error('已从书架删除，未能确认后台任务已停止。');
}
async function call(
  ticket: string,
  action: Action | 'result',
  signal?: AbortSignal,
  input?: Submission,
  reference?: string
) {
  const value = await sendJson(
    '/__after-seven/preparation',
    { action, ticket, input, reference },
    reference ? { 'X-After-Seven-Reference': '1' } : {},
    signal,
    30000
  );
  if (value.error) throw new Error(value.error);
  return value;
}
export const preparation = {
  submitPortrait(
    ticket: string,
    look: string,
    style: string,
    signal: AbortSignal,
    reference?: string
  ): Promise<Ticket> {
    const seed = { ...emptySeed(), appearance: reference ? '' : look, style: reference ? '' : style };
    return call(ticket, 'submit', signal, { mode: 'portrait', seed }, reference);
  },
  portraitResult: (ticket: string, signal?: AbortSignal): Promise<BoundPortrait> =>
    call(ticket, 'result', signal),
  submit(ticket: string, input: Submission, signal?: AbortSignal): Promise<Ticket> {
    // Strip the visual-only description even on the hop to the local server.
    const { playerLook: _, ...seed } = input.seed;
    return call(ticket, 'submit', signal, { ...input, seed });
  },
  status: (ticket: string, signal?: AbortSignal): Promise<Ticket | { missing: true }> =>
    call(ticket, 'status', signal),
  result: (ticket: string, signal?: AbortSignal): Promise<Materials> => call(ticket, 'result', signal),
  change: (
    ticket: string,
    action: Exclude<Action, 'status' | 'submit'>,
    signal?: AbortSignal,
    reference?: string
  ) => call(ticket, action, signal, undefined, reference),
};
