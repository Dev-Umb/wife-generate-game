import type { PreparationMode } from '../story/preparation.ts';
import {
  newId,
  type Book,
  type Edition,
  type Emotion,
  type Expressions,
  type Puppet,
  type Seed,
} from '../story/types.ts';

export interface Manuscript {
  seed: Seed;
  /** For the reader's notebook only. Never part of a seed or art brief. */
  openingNote?: string;
  book: Book | null;
  generated?: Book;
  /** A retained proof while the seed editor is open. */
  beforeEdit?: Seed;
  legacyId?: string;
  placeArt: boolean;
  openingOnly?: boolean;
  preparation?: string;
  preparationMode?: PreparationMode;
  /** The world & appearance used to build the current set of cards. */
  prepared?: Book;
}
export interface Study {
  kind: 'portrait' | 'background';
  face?: Emotion;
  image: string;
  prompt: string;
}
export interface DraftPictures {
  puppet?: Puppet;
  edition?: Edition;
  study?: Study;
  portrait: string;
  ground: string;
  faces: Expressions;
  places: Record<string, string>;
}
// Store one recoverable version beside the images, never in shelf metadata.
export interface DraftArt extends DraftPictures {
  previous?: { text: Manuscript; pictures: DraftPictures };
}
type Revision = { id: string; revision: number };
export type Draft = Manuscript & Revision & { updated: number };
export type Workspace = Draft & { art: DraftArt };

// Keep unpublished work separate from playable saves. The shelf and a
// keystroke only touch text. A new illustration commits with its revision.
async function useStore<T>(
  mode: IDBTransactionMode,
  work: (notes: IDBObjectStore, art: IDBObjectStore, tx: IDBTransaction) => () => T
) {
  const conn = await new Promise<IDBDatabase>((resolve, reject) => {
    const db = indexedDB.open('AfterSevenDrafts', 1);
    db.onupgradeneeded = () => {
      db.result.createObjectStore('drafts', { keyPath: 'id' });
      db.result.createObjectStore('art');
    };
    db.onsuccess = () => resolve(db.result);
    db.onerror = () => reject(db.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = conn.transaction(['drafts', 'art'], mode);
      const done = work(tx.objectStore('drafts'), tx.objectStore('art'), tx);
      tx.oncomplete = () => {
        try {
          resolve(done());
        } catch (e) {
          reject(e);
        }
      };
      tx.onabort = () => reject(tx.error ?? new Error('草稿已在别处改动或删除，请回书架确认。'));
    });
  } finally {
    conn.close();
  }
}
export const drafts = () =>
  useStore('readonly', (notes) => {
    const list = notes.getAll();
    return () => (list.result as Draft[]).sort((a, b) => b.updated - a.updated);
  });
export const recoverDraft = (id: string) =>
  useStore<Workspace>('readonly', (notes, art) => {
    const meta = notes.get(id),
      assets = art.get(id);
    return () => {
      if (!meta.result || !assets.result) throw new Error('找不到这份草稿，请重新打开书架。');
      return { ...meta.result, art: assets.result };
    };
  });

function revise(key: Revision, next?: Manuscript, images?: DraftArt) {
  return useStore('readwrite', (notes, art, tx) => {
    const check = notes.get(key.id);
    check.onsuccess = () => {
      const found: Draft | undefined = check.result;
      if (found ? found.revision !== key.revision : key.revision !== 0 || !next) return tx.abort();
      if (!next) {
        notes.delete(key.id);
        art.delete(key.id);
        return;
      }
      notes.put({ ...next, id: key.id, revision: key.revision + 1, updated: Date.now() });
      if (images) art.put(images, key.id);
    };
    return () => undefined;
  });
}
export const dropDraft = (key: Revision) => revise(key);

// Coalesce rapid typing while a write is pending. Never resurrect a draft
// someone finished or removed in another tab.
export function makeWriter(initial?: Workspace) {
  const id = initial?.id || newId();
  let revision = initial?.revision ?? 0;
  let art = initial?.art;
  let last = Promise.resolve();
  let pending = 0;
  return {
    id,
    save(text: Manuscript, images: DraftArt) {
      const seq = ++pending;
      last = last
        .catch(() => {})
        .then(async () => {
          if (seq !== pending) return;
          await revise({ id, revision }, text, images === art ? undefined : images);
          revision++;
          art = images;
        });
      return last;
    },
    flush: () => last,
    async finish() {
      await last;
      if (revision) await dropDraft({ id, revision });
    },
  };
}
