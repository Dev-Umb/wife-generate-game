import { z } from 'zod';
import { recoverReceipts } from '../story/inventory.ts';
import { dayOf, lastTurn, newId, references, weekOf, type Save } from '../story/types.ts';
import { privateTurn, validInspiration } from '../story/memory.ts';
import { readBond } from '../story/relationship.ts';
import { confirmsReturn } from '../story/resumption.ts';
import { localGuest } from '../story/cast.ts';
import { builtInPortrait, paper } from './illustration.ts';

export const ARCHIVE_LIMIT = 128 * 1024 * 1024;
const text = z.string().max(20000);
const label = z.string().min(1).max(3200);
const id = z
  .string()
  .min(1)
  .max(600)
  .refine((v) => !['constructor', '__proto__', 'prototype'].includes(v));
const tags = z.array(text).max(500);
const day = z.int().min(1).max(20000);
const period = z.int().min(0).max(5);
const yes = z.boolean();
const validImage = (value: string) =>
  !value ||
  value === paper ||
  builtInPortrait(value) ||
  (value.length <= 17 * 1024 * 1024 &&
    /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value));
const image = z.string().refine(validImage);
const face = image.optional();
const faces = z.object({ calm: face, glad: face, pensive: face, surprised: face, firm: face, shy: face });
export const seedSchema = z.object({
  reference: z.enum(['', ...references]).optional(),
  player: text,
  playerRole: text,
  playerLook: text.optional(),
  name: text,
  race: text,
  job: text,
  persona: text,
  interests: text.optional(),
  appearance: text,
  style: text,
  world: text,
  rules: text,
  premise: text,
  desire: text,
  relation: text,
  tone: text,
  limits: text,
  places: text,
  cast: text,
  start: text,
  startTime: text.optional(),
});
export const bookSchema = z.object({
  title: label,
  name: label,
  identity: text,
  voice: text,
  interests: text.optional(),
  look: text,
  past: text,
  world: label,
  law: text,
  premise: text,
  goal: label,
  conflict: text,
  secret: text,
  relation: text,
  places: z.array(label).min(1).max(1500),
  cast: tags,
  first: label,
  startTime: text.optional(),
});
const scene = z.object({
  title: label,
  action: text,
  guest: z.object({ name: z.string().min(1).max(15), line: z.string().trim().min(1).max(85) }).optional(),
  line: text,
  change: label,
  mood: z.enum(['calm', 'glad', 'pensive', 'surprised', 'firm', 'shy']),
  options: z.array(label).max(2),
  cues: tags,
  anchors: tags.optional(),
  goalStatus: z.enum(['open', 'advanced', 'achieved', 'released', 'deferred']).optional(),
  goalProof: text.optional(),
  resumed: z.literal(true).optional(),
  resumeProof: label.optional(),
  resumeFrom: id.optional(),
  goalSources: z.array(id).max(5).optional(),
  meeting: z
    .object({
      proposer: z.enum(['player', 'character']),
      day: z.string().regex(/^[1-9]\d{0,4}$/),
      period: label,
      place: label,
      offer: label,
      answer: label,
    })
    .optional(),
  pivot: z.object({ kind: z.enum(['step', 'setback', 'choice']), quote: label }).optional(),
  observation: z
    .object({
      subject: z.string().min(2).max(20),
      state: z.enum(['gone', 'here', 'packed', 'placed', 'changed']),
      quote: label,
    })
    .optional(),
  next: text,
  item: text,
  discovery: text,
  bond: z.enum(['closer', 'apart', 'steady']),
});
const plan = z.object({ intent: text, friction: text, pressure: text });
const criterion = z.object({ goal: label, necessary: text, insufficient: text });
const turn = z.object({
  id,
  kind: z.enum([
    'begin',
    'talk',
    'move',
    'leave',
    'meet',
    'act',
    'quiet',
    'advance',
    'resolve',
    'continue',
    'use',
    'divert',
  ]),
  day,
  period,
  location: label,
  remote: yes,
  text,
  scene,
  recalled: tags,
  replyTo: id.optional(),
  context: z
    .object({
      via: z.record(id, z.enum(['local', 'index', 'place', 'source'])),
      window: z
        .object({
          input: z.int().nonnegative(),
          reserved: z.int().nonnegative(),
          dropped: z.int().nonnegative(),
          recent: z.int().nonnegative(),
          compacted: yes,
        })
        .optional(),
    })
    .optional(),
  at: z.number(),
  model: text,
  attempts: z.int().min(1).max(20),
  checkpoint: z
    .object({ score: z.number(), plan: plan.optional(), criterion: criterion.optional() })
    .optional(),
});
const episode = z.object({
  id,
  owner: z.enum(['shared', 'character', 'about', 'player']),
  day: z.int().nonnegative(),
  title: text,
  cues: tags,
  source: z.array(id).max(20000),
  consequence: id.optional(),
  aftermath: yes.optional(),
  inspiredBy: id.optional(),
  body: text.optional(),
  notedAt: id.optional(),
  pinned: yes.optional(),
  suppressed: yes.optional(),
  supersededBy: id.optional(),
  impression: z.object({ source: id, quote: label, idea: label }).optional(),
});
const chapter = z.object({
  week: day,
  title: text,
  outcome: label,
  after: text,
  echo: text,
  nextGoal: label,
  nextTitle: text,
  nextConflict: label.optional(),
  conflictSource: z.object({ id, quote: label }).optional(),
  bond: z.object({ text: label, source: z.array(id).min(1).max(2) }).optional(),
});
const thread = z.object({
  id,
  manual: z.boolean().optional(),
  text,
  day,
  source: id,
  kind: z.enum(['private', 'share']).optional(),
  state: z.enum(['open', 'resolved', 'cancelled']),
  resolution: text.optional(),
  changes: z
    .array(
      z.object({ at: id, state: z.enum(['open', 'resolved', 'cancelled']), resolution: text.optional() })
    )
    .max(20000)
    .optional(),
});
const short = z.string().trim().min(1).max(500);
export const atlasSchema = z.object({
  layout: z.int().min(0).max(0xffffffff),
  spots: z
    .array(
      z.object({
        place: label,
        event: short,
        cause: short,
        object: short,
        provenance: short,
        use: short,
        action: short.optional(),
        resident: z.string().min(1).max(12).optional(),
      })
    )
    .min(1)
    .max(4),
});
const edition = z.object({
  atlas: atlasSchema,
  map: face,
  prologue: face,
  objects: z.array(image).max(4).optional(),
});
const puppet = z.object({
  runtime: z
    .string()
    .max(12_000_000)
    .regex(/^UDJMUlQ[A-Za-z0-9+/]+={0,2}$/),
  bundle: z
    .string()
    .max(16_000_000)
    .regex(/^UEsDB[A-Za-z0-9+/]+={0,2}$/),
  layers: z.int().min(1).max(128),
  parameters: z.int().min(1).max(1000),
});
const archive = z.object({
  version: z.literal(1),
  id,
  seed: seedSchema,
  book: bookSchema,
  edition: edition.optional(),
  puppet: puppet.optional(),
  day,
  period,
  remote: yes,
  location: label,
  places: z.array(label).min(1).max(4000),
  goal: label,
  plan,
  turns: z.array(turn).min(1).max(20000),
  criterion: criterion.optional(),
  episodes: z.array(episode).max(60000),
  chapters: z.array(chapter).max(3000),
  items: z.array(z.object({ id, label, day: z.int().nonnegative(), image: image.optional() })).max(5000),
  threads: z.array(thread).max(20000),
  score: z.number(),
  portrait: image,
  faces: faces.optional(),
  background: image,
  frames: z.record(id, image),
  known: tags,
});

const invalid = () => new Error('这份存档不完整，或格式不兼容。请使用《第八日》的完整备份文件。');
export function archiveText(s: Save) {
  // The format is an allowlist. It never serializes connection settings.
  const result = archive.safeParse(s);
  if (!result.success) throw invalid();
  const output = JSON.stringify(result.data);
  if (new Blob([output]).size > ARCHIVE_LIMIT) throw new Error('本档已超过 128 MB，请把插画另存后再备份。');
  return output;
}

export function restoreArchive(raw: string): Save {
  if (new Blob([raw]).size > ARCHIVE_LIMIT) throw new Error('请选择 128 MB 以内的备份。');
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw invalid();
  }
  const result = archive.safeParse(value);
  if (!result.success) throw invalid();
  const s: Save = { ...result.data, id: newId(), parent: result.data.id, revision: 0, updated: Date.now() };
  if (
    s.edition &&
    (s.edition.atlas.spots.some((p) => !s.book.places.includes(p.place)) ||
      (s.edition.objects && s.edition.objects.length !== s.edition.atlas.spots.length))
  )
    throw invalid();
  const seen = new Map<string, number>();
  let date = 1,
    closed = false,
    n = 0;
  for (const [i, t] of s.turns.entries()) {
    if ((t.kind === 'begin') !== (i === 0) || closed !== (t.kind === 'continue') || seen.has(t.id))
      throw invalid();
    if (t.kind === 'advance' && dayOf(date) === 7) throw invalid();
    if (t.kind === 'advance' || t.kind === 'continue') date++;
    if (t.day !== date || !s.places.includes(t.location)) throw invalid();
    if (t.replyTo) {
      const idx = seen.get(t.replyTo);
      if (
        t.kind !== 'talk' ||
        idx === undefined ||
        privateTurn(s.turns[idx]) ||
        !t.recalled.includes('scene:' + t.replyTo)
      )
        throw invalid();
    }
    if (t.scene.guest) {
      const speaker = localGuest(s, t.text, t.location);
      if (
        t.remote ||
        (t.kind !== 'talk' && !(t.kind === 'move' && speaker?.local)) ||
        speaker?.name !== t.scene.guest.name
      )
        throw invalid();
    }
    closed = t.kind === 'resolve';
    if (closed) {
      if (dayOf(date) !== 7 || s.chapters[n]?.week !== n + 1) throw invalid();
      n++;
    }
    const supporting = t.scene.goalSources;
    if (t.scene.resumed || t.scene.resumeFrom || t.scene.resumeProof) {
      const week = weekOf(t.day);
      const prior = s.turns[seen.get(t.scene.resumeFrom ?? '') ?? -1];
      const goal = week === 1 ? s.book.goal : s.chapters[week - 2]?.nextGoal;
      if (
        !goal ||
        !prior ||
        privateTurn(prior) ||
        privateTurn(t) ||
        weekOf(prior.day) !== week ||
        t.scene.goalStatus !== 'open' ||
        !confirmsReturn(goal, prior, t)
      )
        throw invalid();
    }
    if (
      supporting &&
      (t.scene.goalStatus !== 'achieved' ||
        !t.scene.goalProof ||
        privateTurn(t) ||
        ![t.scene.line, t.scene.action].some((x) => x.includes(t.scene.goalProof!)) ||
        supporting.some((source, j) => {
          const at = seen.get(source);
          return (
            at === undefined ||
            (j > 0 && at <= seen.get(supporting[j - 1])!) ||
            weekOf(s.turns[at].day) !== weekOf(t.day) ||
            privateTurn(s.turns[at])
          );
        }))
    )
      throw invalid();
    seen.set(t.id, i);
  }
  const last = lastTurn(s);
  if (
    s.day !== date ||
    s.chapters.length !== n ||
    s.location !== last.location ||
    s.remote !== last.remote ||
    s.period !== last.period
  )
    throw invalid();
  const indexes = new Map<string, (typeof s.episodes)[number]>();
  for (const e of s.episodes) {
    if (!validInspiration(e, indexes)) throw invalid();
    indexes.set(e.id, e);
  }
  if (
    indexes.size !== s.episodes.length ||
    s.chapters.some((ch) => {
      if (
        ch.bond &&
        !readBond(
          s.turns.filter((t) => weekOf(t.day) === ch.week && !privateTurn(t)),
          ch.bond
        )
      )
        return true;
      if (!ch.conflictSource) return false;
      const { id, quote } = ch.conflictSource;
      const t = s.turns[seen.get(id) ?? -1];
      return (
        !ch.nextConflict ||
        !t ||
        weekOf(t.day) !== ch.week ||
        privateTurn(t) ||
        !(t.scene.action.includes(quote) || t.scene.line.includes(quote))
      );
    }) ||
    s.episodes.some(
      (ep) =>
        ep.day > date ||
        ep.source.some((x) => !seen.has(x)) ||
        (ep.consequence && (ep.owner !== 'shared' || !ep.source.includes(ep.consequence))) ||
        (ep.notedAt && !seen.has(ep.notedAt)) ||
        (ep.impression && !seen.has(ep.impression.source)) ||
        (ep.supersededBy && !indexes.has(ep.supersededBy))
    ) ||
    s.threads.some((t) => !seen.has(t.source) || t.day > date || t.changes?.some((x) => !seen.has(x.at)))
  )
    throw invalid();
  return recoverReceipts(s);
}
