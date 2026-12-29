import { restoreArchive } from './archive.ts';
import { contrast } from '../story/alternatives.ts';
import type { Save } from '../story/types.ts';

export type ReadingChoice = {
  question: string;
  original: string;
  alternate: string;
};
export type RecordedPath = ReadingChoice & { book: Save; from: string };
export type PathFile = ReadingChoice & { file: URL };

/** Optional recordings bundled with a reading. Their archives contain
 * their own state and transcript, minus large pieces of shared artwork.
 * Keep only images that existed on that route. Live play never sees an
 * unchosen reply or the labels used to browse these recordings. */
export function readPath(main: Save, raw: string, labels: ReadingChoice): RecordedPath {
  const book = restoreArchive(raw);
  book.parent = main.id;
  const pair = contrast(main, book);
  if (
    !pair ||
    pair.alternate !== book.turns.at(-1) ||
    book.turns.slice(0, -1).some((turn, i) => JSON.stringify(main.turns[i]) !== JSON.stringify(turn)) ||
    JSON.stringify(book.book) !== JSON.stringify(main.book) ||
    JSON.stringify(book.edition?.atlas) !== JSON.stringify(main.edition?.atlas)
  )
    throw new Error('这份分支和实玩记录不匹配。');
  book.edition = main.edition;
  book.portrait = main.portrait;
  book.puppet = main.puppet;
  for (const t of book.turns) if (main.frames[t.id]) book.frames[t.id] = main.frames[t.id];
  return {
    question: labels.question,
    original: labels.original,
    alternate: labels.alternate,
    book,
    from: pair.from.id,
  };
}

export async function openReading(file: URL, paths: PathFile[] | undefined, signal: AbortSignal) {
  const read = async (url: URL) => {
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error('暂时打不开实玩存档。');
    return response.text();
  };
  const s = restoreArchive(await read(file));
  const choices = await Promise.all(
    (paths ?? []).map(async (path) => readPath(s, await read(path.file), path))
  );
  signal.throwIfAborted();
  return { s, choices };
}
