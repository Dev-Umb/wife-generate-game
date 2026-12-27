import { placeFrames } from './backdrop.ts';
import type { Save, Seed, Book, Episode } from '../story/types.ts';
import { emptySeed, lastTurn, newId, newSave, weekOf } from '../story/types.ts';
import { recoverReceipts } from '../story/inventory.ts';
import { currentConflict } from '../story/nextChapter.ts';
import type { GameState } from '../types.ts';

const name = 'AfterSevenLibrary';
const storeName = 'books';
export class StaleSave extends Error {
  constructor() {
    super('存档已在其他地方更新或删除。为避免覆盖，请回到书架重新打开。');
  }
}

async function db() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(storeName, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
export async function books(): Promise<Save[]> {
  const conn = await db();
  return new Promise((resolve, reject) => {
    const tx = conn.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    tx.oncomplete = () => {
      conn.close();
      resolve(req.result.map(recoverReceipts).sort((a, b) => b.updated - a.updated));
    };
    tx.onabort = () => {
      conn.close();
      reject(tx.error);
    };
  });
}

async function write(s: Save, remove: boolean, signal?: AbortSignal): Promise<Save> {
  const conn = await db();
  return new Promise((resolve, reject) => {
    const tx = conn.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    let stale = false;
    const next = { ...s, revision: s.revision + 1, updated: Date.now() };
    const abort = () => {
      try {
        tx.abort();
      } catch {
        /* already committed */
      }
    };
    signal?.addEventListener('abort', abort, { once: true });
    const done = () => {
      signal?.removeEventListener('abort', abort);
      conn.close();
    };
    tx.oncomplete = () => {
      done();
      resolve(next);
    };
    tx.onabort = () => {
      done();
      reject(stale ? new StaleSave() : (signal?.reason ?? tx.error ?? new Error('无法写入存档')));
    };
    if (signal?.aborted) {
      abort();
      return;
    }
    const check = store.get(s.id);
    check.onsuccess = () => {
      const prev: Save | undefined = check.result;
      if (prev ? prev.revision !== s.revision : s.revision !== 0 || remove) {
        stale = true;
        abort();
        return;
      }
      if (remove) store.delete(s.id);
      else {
        // Hints may have been attached after this tab displayed its page.
        // They do not advance the revision or change any narrative state.
        const index = (prev?.turns.length ?? 0) - 1;
        const old = prev?.turns[index];
        const same = next.turns[index];
        if (old?.scene.options.length && same?.id === old.id && !same.scene.options.length) {
          next.turns = next.turns.slice();
          next.turns[index] = { ...same, scene: { ...same.scene, options: old.scene.options } };
        }
        store.put(next);
      }
    };
  });
}
export const commit = (s: Save, signal?: AbortSignal) => write(s, false, signal);
export const removeBook = (s: Save) => write(s, true);

/** Cache a reading aid, never a stale copy of the book. A late response
 * may neither recreate a deleted book nor overwrite a later edit. */
export async function cacheSuggestions(
  book: string,
  turn: string,
  revision: number,
  options: string[],
  signal: AbortSignal
) {
  if (signal.aborted || !options.length) return;
  const conn = await db();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = conn.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      const read = store.get(book);
      read.onsuccess = () => {
        const latest: Save | undefined = read.result;
        const page = latest?.turns.at(-1);
        if (signal.aborted || latest?.revision !== revision || page?.id !== turn || page.scene.options.length)
          return;
        page.scene.options = options;
        store.put(latest);
      };
    });
  } finally {
    conn.close();
  }
}
export const fork = (s: Save): Save => ({ ...structuredClone(s), id: newId(), revision: 0, parent: s.id });

/** A personal note stays on this page without making the scene private. */
export function playerNote(s: Save, body: string): Episode {
  return {
    id: 'mine:' + newId(),
    owner: 'player',
    day: s.day,
    notedAt: lastTurn(s).id,
    title: body.slice(0, 32),
    body,
    source: [],
    cues: [],
  };
}

/** Fork an earlier page without replaying the future through a model.
 * The player's current character design stays. Only visited/discovered
 * destinations, scenes and remembered events up to this page are retained. */
export function forkAt(s: Save, id: string): Save {
  const index = s.turns.findIndex((t) => t.id === id);
  if (index < 0) throw new Error('找不到这一幕');
  const out = fork(s);
  if (index === s.turns.length - 1) return out;
  out.turns = out.turns.slice(0, index + 1);
  const ids = new Set(out.turns.map((t) => t.id));
  const last = out.turns[index];
  out.day = last.day;
  out.period = last.period;
  out.location = last.location;
  out.remote = last.remote;
  const week = weekOf(last.day);
  out.chapters = out.chapters.slice(0, week - 1 + Number(last.kind === 'resolve'));
  out.goal = week === 1 ? out.book.goal : out.chapters[week - 2].nextGoal;
  const chapterStart = out.turns.find((t) => weekOf(t.day) === week);
  out.criterion =
    chapterStart?.checkpoint?.criterion ??
    (s.criterion?.goal === out.goal ? structuredClone(s.criterion) : undefined);
  const start = out.turns.find((t) => t.day === last.day);
  out.plan = start?.checkpoint?.plan ?? {
    intent: last.scene.next || out.goal,
    friction: currentConflict(out),
    pressure: '',
  };
  out.score =
    last.checkpoint?.score ??
    out.turns.reduce(
      (score, t) =>
        t.kind !== 'talk' || !t.text || /拒绝|不要|不想|不行|不去/.test(t.text)
          ? score
          : score + (t.scene.bond === 'closer' ? 3 : t.scene.bond === 'apart' ? -1 : 0),
      40
    );
  out.places = [
    ...new Set([
      ...out.book.places,
      ...out.turns.flatMap((t) => [t.location, t.scene.discovery]).filter(Boolean),
    ]),
  ];
  out.items = out.items.filter((item) => item.day === 0 || ids.has(item.id));
  out.episodes = out.episodes.filter((ep) => {
    if (
      ep.day > last.day ||
      ep.source.some((x) => !ids.has(x)) ||
      (ep.impression && !ids.has(ep.impression.source))
    )
      return false;
    if (ep.notedAt) return ids.has(ep.notedAt);
    if (ep.day < last.day) return true;
    if (ep.id.startsWith('day:')) return last.kind === 'resolve';
    // No end-of-day diary or undated private notes from later the same day.
    return !!ep.source.length;
  });
  const kept = new Set(out.episodes.map((e) => e.id));
  for (const ep of out.episodes) if (ep.supersededBy && !kept.has(ep.supersededBy)) delete ep.supersededBy;
  out.threads = out.threads.filter((x) => ids.has(x.source));
  for (const thread of out.threads) {
    if (thread.changes) {
      thread.changes = thread.changes.filter((x) => ids.has(x.at));
      const update = thread.changes.at(-1);
      thread.state = update?.state || 'open';
      if (update?.resolution) thread.resolution = update.resolution;
      else delete thread.resolution;
    } else if (thread.resolution && !out.turns.some((t) => t.text.includes(thread.resolution!))) {
      // Early saves only recorded the player's cancellation text.
      thread.state = 'open';
      delete thread.resolution;
    }
  }
  const visited = new Set(out.turns.map((t) => t.location));
  const days = new Set(out.turns.map((t) => String(t.day)));
  const backgrounds = placeFrames(out.frames, visited);
  out.frames = Object.fromEntries(
    Object.entries(out.frames).filter(
      ([key]) =>
        ids.has(key) ||
        kept.has(key) ||
        Object.hasOwn(backgrounds, key) ||
        (key.startsWith('outfit:') && days.has(key.split(':')[1]))
    )
  );
  return out;
}

// The legacy record stays in its original store. Only user-selected records are adapted.
export function legacySeed(g: GameState): Seed {
  const b = g.waifu!;
  return {
    ...emptySeed(),
    name: b.name,
    player: g.userName,
    playerRole: g.playerPersona,
    race: b.race,
    job: b.job,
    persona: b.personality,
    appearance: b.appearance,
    style: g.artStyle,
    premise: [b.backstory, b.initialScenario, g.currentSceneVisual].filter(Boolean).join('\n'),
  };
}
export function fromLegacy(g: GameState, book: Book): Save {
  const s = newSave(legacySeed(g), book, g.waifuImage || '', g.initialSceneImage || '');
  s.parent = 'classic:' + g.sessionId;
  s.score = g.affectionScore;
  s.known = [...(g.unlockedSecrets ?? [])];
  s.remote = !!g.isSeparated;
  s.items = (g.inventory || []).map((i) => ({ id: i.id, label: i.name, day: 0, image: i.imageUrl }));
  for (const m of g.memories || []) {
    if (!m.description) continue;
    const id = 'legacy:' + m.id;
    s.episodes.push({
      owner: 'shared',
      id,
      title: m.title,
      body: m.description,
      cues: [m.title],
      source: [],
      day: 0,
    });
    if (m.imageUrl) s.frames[id] = m.imageUrl;
  }
  const messages = g.chatHistory.filter(
    (m) => m.text && m.text !== '...' && m.text !== '(Connection Error...)'
  );
  for (let offset = 0; offset < messages.length; offset += 6) {
    const chunk = messages.slice(offset, offset + 6);
    s.episodes.push({
      id: 'classic:' + offset,
      day: 0,
      owner: 'shared',
      title: '前篇 · ' + chunk[0].text.slice(0, 24),
      cues: [g.waifu!.name],
      source: [],
      pinned: offset + 6 >= messages.length,
      body: chunk
        .map(
          (m) =>
            (m.sender === 'user' ? g.userName : m.sender === 'waifu' ? g.waifu!.name : '旁白') + '：' + m.text
        )
        .join('\n'),
    });
  }
  return s;
}
