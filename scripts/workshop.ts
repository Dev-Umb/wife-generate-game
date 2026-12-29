import sharp from 'sharp';
import { createBook } from '../story/director.ts';
import { createAtlas, positions } from '../story/atlas.ts';
import { together, banana } from '../story/collaboration.ts';
import { createModel, FormatError } from '../story/model.ts';
import { openingBrief } from '../story/openings.ts';
import { atlasSchema, bookSchema } from '../services/archive.ts';
import type { Atlas, Book, Puppet, Seed } from '../story/types.ts';
import type { Submission } from '../story/preparation.ts';
import { dispatchAimon, RelayFailure } from './aimon.ts';
import { extractParts, sheetPrompt, SheetError } from './puppet/parts.ts';
import { bind, RigError } from './puppet/export.ts';

export interface ArtBrief {
  book: Book;
  seed: Seed;
  atlas: Atlas;
}
const model = createModel(together, dispatchAimon);
const toImage = (bytes: Buffer, format = 'webp') =>
  'data:image/' + format + ';base64,' + bytes.toString('base64');
export interface Workshop {
  book: (p: Submission, signal: AbortSignal) => Promise<Book>;
  atlas: (b: Book, s: Seed, signal: AbortSignal) => Promise<Atlas>;
  map: (p: ArtBrief, signal: AbortSignal) => Promise<string>;
  objects: (p: ArtBrief, signal: AbortSignal) => Promise<string[]>;
  prologue: (p: ArtBrief, signal: AbortSignal) => Promise<string>;
  parts: (look: string, style: string, signal: AbortSignal) => Promise<string>;
  puppet: (data: string, signal: AbortSignal) => Promise<{ portrait: string; puppet: Puppet }>;
}
async function paint(prompt: string, signal: AbortSignal, size = '1536x1024') {
  const result = await dispatchAimon(
    { kind: 'art', model: banana, size, prompt: prompt.slice(0, 3000) },
    signal
  );
  if (!('result' in result) || !result.result) throw new RelayFailure('Banana 3 没有返回图像，请稍后重试。');
  const bytes = Buffer.from(result.result, 'base64');
  await sharp(bytes, { limitInputPixels: 12_000_000 }).metadata();
  return bytes;
}
const world = ({ book: b, seed: s }: ArtBrief) =>
  [b.world, b.law, s.tone, s.style]
    .filter(Boolean)
    .map((t) => t?.slice(0, 220))
    .join('。');
export function mapPrompt(p: ArtBrief) {
  const sites = positions(p.atlas)
    .map(({ place, x, y }) => `${place.slice(0, 65)} at (${x}%, ${y}%)`)
    .join(', ');
  return `Landscape 3:2, richly detailed hand painted anime illustrated world map for an original visual novel. A coherent aerial bird's eye view like a gouache travel journal. Interconnected streets and walking paths, lovely miniature architecture, natural atmosphere and light. Environment: ${world(p)}. Distinct landmarks, x from left and y from top: ${sites}. NO written text, labels, pins, symbols, borders, UI, letters or numbers. Full bleed art only.`;
}
export function objectPrompt({ atlas, seed }: ArtBrief) {
  const rows = atlas.spots.map(
    (s, i) =>
      ['top left', 'top right', 'bottom left', 'bottom right'][i] +
      ' = ' +
      s.object.slice(0, 50) +
      ' (' +
      s.provenance.slice(0, 90) +
      ')'
  );
  return `Square inventory art for a Japanese visual novel, precisely 2 by 2 equal square cells. Same ivory paper background in every quadrant. One individual, tangible prop per cell at its center with wide empty margins. Elegant colored pencil shadows, inked edges, finely detailed, collection quality. No extra items, no people, no letters, text, divider lines, UI, card frames or labels. Empty cells remain blank. ${seed.style.slice(0, 130)}. Exact placement: ${rows.join('; ')}.`;
}
export function prologuePrompt(p: ArtBrief) {
  const b = p.book;
  return `原创剧情插图。日系视觉小说电影镜头，宽银幕构图、细腻手绘，光影有层次。只描绘相遇的此刻，角色在做自己的事。只画这位虚构且衣着完整的成年角色。画面从玩家视角看到，玩家本人不入镜。无文字、边框、水印或界面。地点 ${b.places[0].slice(0, 120)}，${b.startTime || ''}。角色 ${b.identity.slice(0, 150)}，${b.look.slice(0, 540)}。环境 ${world(p)}。缘起 ${b.premise.slice(0, 500)}`;
}
const wide = async (prompt: string, signal: AbortSignal) =>
  toImage(
    await sharp(await paint(prompt, signal))
      .resize({ width: 1536, withoutEnlargement: true })
      .webp({ quality: 91 })
      .toBuffer()
  );

export const workshop: Workshop = {
  book: async (input, signal) =>
    bookSchema.parse(await createBook(model, input.seed, signal, openingBrief(input.previous))),
  atlas: async (b, s, signal) => atlasSchema.parse(await createAtlas(model, b, s, signal)),
  map: (p, signal) => wide(mapPrompt(p), signal),
  prologue: (p, signal) => wide(prologuePrompt(p), signal),
  async objects(p, signal) {
    const bytes = await paint(objectPrompt(p), signal, '1024x1024');
    const { width = 0, height = 0 } = await sharp(bytes).metadata();
    const w = Math.floor(width / 2),
      h = Math.floor(height / 2);
    if (Math.min(w, h) < 120 || Math.abs(w / h - 1) > 0.22)
      throw new RelayFailure('道具图的画幅有误，请重新绘制。');
    return Promise.all(
      p.atlas.spots.map(async (_, i) =>
        toImage(
          await sharp(bytes)
            .extract({ left: (i % 2) * w, top: Math.floor(i / 2) * h, width: w, height: h })
            .resize(448, 448)
            .webp({ quality: 90 })
            .toBuffer()
        )
      )
    );
  },
  async parts(look, style, signal) {
    return (await paint(sheetPrompt(look, style), signal)).toString('base64');
  },
  async puppet(data, signal) {
    const parts = await extractParts(Buffer.from(data, 'base64'));
    return { portrait: toImage(parts.portrait, 'png'), puppet: await bind(parts, signal) };
  },
};
export function safeProblem(error: unknown) {
  if (error instanceof RelayFailure || error instanceof RigError || error instanceof SheetError)
    return error.message;
  if (error instanceof FormatError) return '生成的内容不完整或和设定冲突，请重试这一步。';
  return '这一步没有完成，可以保留其他成果，单独重试。';
}
