import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { Connect, Plugin } from 'vite';
import { atlasSchema, bookSchema, seedSchema } from '../services/archive.ts';
import {
  stagesFor,
  stages,
  phaseLabel,
  type BoundPortrait,
  type Materials,
  type StageId,
  type Ticket,
  type Submission,
} from '../story/preparation.ts';
import { safeProblem, workshop, type Workshop } from './workshop.ts';
import { localJson, RelayFailure } from './aimon.ts';
import { root } from './puppet/tool.mjs';
import { serveRuntime } from './puppet/export.ts';
import { SheetError } from './puppet/parts.ts';

const form = z.object({
  mode: z.enum(['full', 'keep', 'text', 'portrait']),
  seed: seedSchema.omit({ playerLook: true }),
  book: bookSchema.optional(),
  previous: bookSchema.pick({ title: true, premise: true }).optional(),
});
const request = z.object({
  action: z.enum(['submit', 'status', 'pause', 'retry', 'result', 'remove', 'keep', 'sheet']),
  ticket: z.string().uuidv4(),
  input: form.optional(),
  reference: z
    .string()
    .max(11_185_000)
    .regex(
      /^data:image\/(?:png;base64,iVBORw0KGgo|jpeg;base64,\/9j\/|webp;base64,UklGR)[A-Za-z0-9+/]+={0,2}$/
    )
    .optional(),
});

type RecordOnDisk = Ticket & { input: Submission; updated: number };
const manifest = z
  .object({
    input: form,
    updated: z.int().positive(),
    phase: z.enum(Object.keys(phaseLabel)),
    mode: form.shape.mode,
    current: z.enum(Object.keys(stages)).optional(),
    done: z.array(z.enum(Object.keys(stages))).max(7),
    manual: z.boolean().optional(),
    errors: z.record(z.string(), z.string().max(512)),
    book: bookSchema.optional(),
    atlas: atlasSchema.optional(),
  })
  .refine((d) => {
    // A damaged file must not cause a paid call, or skip directly to artwork.
    if (!d.done.length) return !d.book && !d.atlas;
    return (
      !!d.book === d.done.includes('book') &&
      !!d.atlas === d.done.includes('atlas') &&
      (!d.atlas || !!d.book) &&
      (d.mode !== 'portrait' || (!d.book && !d.atlas))
    );
  });
type Entry = { data: RecordOnDisk; dir: string; stop?: AbortController };
const day = 86_400_000;
const expiry = 14 * day;
const digest = (id: string) => createHash('sha256').update(id).digest('hex');
const paused = '服务已中断。已完成的步骤保留，继续前请确认上一次请求是否已计费。';
function saveFile(path: string, content: unknown) {
  writeFileSync(path + '.new', JSON.stringify(content), { mode: 0o600 });
  renameSync(path + '.new', path);
}
function update(e: Entry, change: Partial<RecordOnDisk>) {
  const data = { ...e.data, ...change, updated: Date.now() };
  saveFile(join(e.dir, 'progress.json'), data);
  e.data = data;
}
function report({ phase, mode, current, done, errors, book, atlas, manual }: RecordOnDisk): Ticket {
  return { phase, mode, current, done, errors, book, atlas, manual };
}

/** One worker per local game server. Only a draft holding the high-entropy
 * ticket can access its job. Nothing is placed in the public/Vite cache.
 * Server restart resumes queued work, never an ambiguous paid request. */
export class PreparationQueue {
  private jobs = new Map<string, Entry>();
  private active?: Entry;
  private closing = false;
  constructor(
    private dir: string,
    private services: Workshop = workshop
  ) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    for (const item of readdirSync(dir, { withFileTypes: true })) {
      if (!item.isDirectory() || !/^[a-f0-9]{64}$/.test(item.name)) continue;
      const path = join(dir, item.name);
      try {
        const data = manifest.parse(
          JSON.parse(readFileSync(join(path, 'progress.json'), 'utf8'))
        ) as RecordOnDisk;
        if (data.updated < Date.now() - expiry) {
          rmSync(path, { recursive: true, force: true });
          continue;
        }
        const entry: Entry = { dir: path, data };
        if (data.phase === 'running')
          update(entry, { phase: 'paused', errors: { ...data.errors, [data.current || 'book']: paused } });
        this.jobs.set(item.name, entry);
      } catch {
        /* A damaged manifest cannot trigger network requests. */
      }
    }
    this.pump();
  }
  close() {
    this.closing = true;
    this.active?.stop?.abort();
  }
  async handle(body: unknown): Promise<Ticket | Materials | BoundPortrait | { missing: true }> {
    const req = request.safeParse(body);
    if (!req.success) throw new RelayFailure('筹备请求缺少有效的草稿信息。', false, 400);
    const { ticket, action, input, reference } = req.data;
    const manual = action === 'submit' && input?.mode === 'portrait' && !!reference;
    if (
      !!reference !== (action === 'sheet' || manual) ||
      !!input !== (action === 'submit') ||
      (input?.mode === 'portrait' && (input.book || (!reference && !input.seed.appearance.trim())))
    )
      throw new RelayFailure('不支持这次提交。', false, 400);
    const key = digest(ticket);
    let entry = this.jobs.get(key);
    if (action === 'submit' && input && !entry) {
      this.prune();
      if (
        [...this.jobs.values()].filter((x) => ['queued', 'running'].includes(x.data.phase)).length >= 5 ||
        this.jobs.size >= 40
      )
        throw new RelayFailure('筹备中的故事太多，请先领取成稿或清理旧任务。');
      const path = join(this.dir, key);
      mkdirSync(path, { mode: 0o700 });
      const data: RecordOnDisk = {
        phase: 'queued',
        input,
        updated: Date.now(),
        mode: input.mode,
        errors: {},
        book: input.book,
        manual,
        done: manual ? ['parts'] : input.book ? ['book'] : [],
      };
      entry = { data, dir: path };
      try {
        if (manual) saveFile(join(path, 'parts.json'), reference!.split(',')[1]);
        update(entry, {});
      } catch {
        rmSync(path, { recursive: true, force: true });
        throw new RelayFailure('无法建立筹备任务，请检查磁盘空间。');
      }
      this.jobs.set(key, entry);
      this.pump();
    }
    if (!entry) return { missing: true };
    const { data } = entry;
    if (action === 'remove') {
      entry.stop?.abort();
      this.jobs.delete(key);
      rmSync(entry.dir, { recursive: true, force: true });
      return { missing: true };
    }
    if (action === 'pause' && ['running', 'queued'].includes(data.phase)) {
      entry.stop?.abort();
      update(entry, { phase: 'paused' });
    }
    if (action === 'retry' || action === 'keep' || action === 'sheet') {
      if (!['paused', 'failed'].includes(data.phase)) return report(data);
      if (action === 'sheet' && reference) {
        if (
          (data.mode !== 'portrait' && (!data.atlas || data.mode !== 'full')) ||
          data.done.includes('puppet')
        )
          throw new RelayFailure('当前步骤不接收拆件图。');
        saveFile(join(entry.dir, 'parts.json'), reference.split(',')[1]);
        update(entry, { manual: true, done: [...new Set<StageId>([...data.done, 'parts'])] });
      }
      if (action === 'keep' && data.mode === 'full') update(entry, { mode: 'keep' });
      if (entry.data.manual && entry.data.mode !== 'keep' && !entry.data.done.includes('parts'))
        throw new RelayFailure('请重新选择本机拆件图。');
      // A local replacement or skipping the portrait is not permission
      // to re-issue a failed map/CG request. Wait for an explicit retry.
      if (
        (action === 'sheet' || action === 'keep') &&
        entry.data.mode !== 'portrait' &&
        stagesFor('keep').some((id) => !entry.data.done.includes(id))
      ) {
        const { parts: _parts, puppet: _puppet, ...errors } = entry.data.errors;
        update(entry, { phase: 'paused', current: undefined, errors });
        return report(entry.data);
      }
      update(entry, { phase: 'queued', current: undefined, errors: {} });
      this.pump();
    }
    if (action === 'result') {
      if (data.mode === 'portrait' && data.phase === 'ready')
        return JSON.parse(await readFile(join(entry.dir, 'puppet.json'), 'utf8'));
      if (data.phase !== 'ready' || !data.book || !data.atlas) throw new RelayFailure('筹备尚未完成。');
      const get = async (k: StageId) =>
        data.done.includes(k) ? JSON.parse(await readFile(join(entry.dir, k + '.json'), 'utf8')) : undefined;
      const [map, objects, prologue, rig] = await Promise.all([
        get('map'),
        get('objects'),
        get('prologue'),
        get('puppet'),
      ]);
      return {
        book: data.book,
        edition: { atlas: data.atlas, map, objects, prologue },
        puppet: rig?.puppet,
        portrait: rig?.portrait,
      };
    }
    return report(entry.data);
  }
  private prune() {
    for (const [key, e] of this.jobs)
      if (e !== this.active && e.data.updated < Date.now() - expiry) {
        rmSync(e.dir, { recursive: true, force: true });
        this.jobs.delete(key);
      }
  }
  private pump() {
    if (this.active || this.closing) return;
    const entry = [...this.jobs.values()].find((e) => e.data.phase === 'queued');
    if (!entry) return;
    this.active = entry;
    const stop = (entry.stop = new AbortController());
    void this.run(entry, stop.signal)
      .catch(() => {
        if (stop.signal.aborted) return;
        // An I/O failure must not schedule another paid call.
        entry.data.phase = 'failed';
        entry.data.errors[entry.data.current || 'book'] = '无法保存到磁盘，请检查剩余空间。';
      })
      .finally(() => {
        entry.stop = undefined;
        this.active = undefined;
        this.pump();
      });
  }
  private async run(e: Entry, signal: AbortSignal) {
    const api = this.services;
    const { seed } = e.data.input;
    for (const id of stagesFor(e.data.mode)) {
      signal.throwIfAborted();
      if (e.data.done.includes(id)) continue;
      if (id === 'puppet' && !e.data.done.includes('parts')) continue;
      update(e, { phase: 'running', current: id });
      try {
        const { input, book, atlas } = e.data;
        const change: Partial<RecordOnDisk> = { done: [...e.data.done, id] };
        if (id === 'book') change.book = await api.book(input, signal);
        else if (id === 'atlas' && book) change.atlas = await api.atlas(book, seed, signal);
        else if (id !== 'atlas') {
          let result: unknown;
          if (id === 'puppet')
            result = await api.puppet(JSON.parse(await readFile(join(e.dir, 'parts.json'), 'utf8')), signal);
          else if (id === 'parts') {
            if (e.data.manual) throw new SheetError('请重新选择本机拆件图。');
            const look = book ? [book.look, book.identity.slice(0, 125)].join('。') : seed.appearance;
            result = await api.parts(look, seed.style, signal);
          } else if (book && atlas) result = await api[id]({ book, atlas, seed }, signal);
          else throw new Error();
          signal.throwIfAborted();
          saveFile(join(e.dir, id + '.json'), result);
        } else throw new Error();
        signal.throwIfAborted();
        update(e, change);
        if (id === 'puppet') rmSync(join(e.dir, 'parts.json'), { force: true });
      } catch (err) {
        signal.throwIfAborted();
        const badSheet = err instanceof SheetError;
        const failed = badSheet ? 'parts' : id;
        update(e, {
          errors: { ...e.data.errors, [failed]: safeProblem(err) },
          ...(badSheet ? { done: e.data.done.filter((s) => s !== 'parts') } : {}),
        });
        if (id === 'book' || id === 'atlas' || (err instanceof RelayFailure && !err.temporary)) break;
      }
    }
    signal.throwIfAborted();
    const ready = stagesFor(e.data.mode).every((s) => e.data.done.includes(s));
    update(e, { phase: ready ? 'ready' : 'failed', current: undefined });
  }
}

export function preparation(): Plugin {
  const mount = (server: { middlewares: Connect.Server; httpServer?: import('node:net').Server | null }) => {
    let queue: PreparationQueue | undefined;
    const start = () => {
      const address = server.httpServer?.address();
      const port = address && typeof address !== 'string' ? address.port : 0;
      // An unsuccessful bind or another preview port must never start the same worker.
      if (!queue && (port === 3000 || port === 4173))
        queue = new PreparationQueue(join(root, 'after-seven-jobs-v1', String(port)));
    };
    server.httpServer?.once('listening', start);
    server.httpServer?.once('close', () => queue?.close());
    server.middlewares.use('/__after-seven/runtime', serveRuntime);
    server.middlewares.use(
      '/__after-seven/preparation',
      localJson(async (body) => {
        start();
        if (!queue) throw new RelayFailure('请使用游戏的本机启动端口。');
        return queue.handle(body);
      }, true)
    );
  };
  return { name: 'after-seven-preparation', configureServer: mount, configurePreviewServer: mount };
}
