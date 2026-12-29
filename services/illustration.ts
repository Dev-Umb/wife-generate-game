import { plainBackdrop } from './chroma.ts';
import { gameArt } from '../story/collaboration.ts';
import { askAimon, remoteArtEndpoint, geminiURL, sendJson } from '../story/model.ts';
import type { ArtConfig, Emotion, Expressions, Save } from '../story/types.ts';

export type CanvasKind = 'portrait' | 'background' | 'scene' | 'item';
export const paper = '/art/twilight.png';
export const artist = '/art/artist.png';
export const artistFaces: Expressions = {
  glad: '/art/artist-glad.png',
  pensive: '/art/artist-pensive.png',
  firm: '/art/artist-firm.png',
  surprised: '/art/artist-surprised.png',
  shy: '/art/artist-shy.png',
};
export const expressionNames: Record<Emotion, string> = {
  calm: '平静',
  glad: '开心',
  pensive: '沉思',
  surprised: '惊讶',
  firm: '坚定',
  shy: '害羞',
};
export function expressionFor(portrait: string, faces: Expressions | undefined, mood: Emotion) {
  const builtin = portrait === artist ? artistFaces[mood] : undefined;
  return (faces?.[mood] ?? builtin) || portrait;
}
/** Use the absolute story day, including in later chapters. A day with a
 * different outfit must not fall back to an expression in the old clothes. */
export const outfitKey = (day: number, face?: Emotion) => 'outfit:' + day + (face ? ':' + face : '');
export function dayLook(s: Pick<Save, 'frames'>, day: number) {
  const faces: Expressions = {};
  for (const face of Object.keys(expressionNames) as Emotion[]) {
    const image = s.frames[outfitKey(day, face)];
    if (image) faces[face] = image;
  }
  return { day, portrait: s.frames[outfitKey(day)] || '', faces };
}
export function stagePortrait(s: Pick<Save, 'frames' | 'portrait' | 'faces'>, day: number, mood: Emotion) {
  return (
    s.frames[outfitKey(day, mood)] || s.frames[outfitKey(day)] || expressionFor(s.portrait, s.faces, mood)
  );
}
export function builtInPortrait(url: string) {
  return url === artist || Object.values(artistFaces).includes(url);
}
const formats = ['image/png', 'image/webp', 'image/jpeg'];
const maxBytes = 12 * 1024 * 1024;

export function fileImage(blob: Blob): Promise<string> {
  if (!formats.includes(blob.type) || blob.size > maxBytes)
    throw new Error('请选择 12 MB 内的 PNG、WebP 或 JPG');
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('无法读取这张图'));
    reader.readAsDataURL(blob);
  });
}
function inline(data: unknown, mime = 'image/png') {
  if (
    !formats.includes(mime) ||
    typeof data !== 'string' ||
    data.length < 24 ||
    data.length > (maxBytes * 4) / 3 ||
    !/^[A-Za-z0-9+/=\s]+$/.test(data)
  )
    throw new Error('绘图服务没有返回有效图片');
  return 'data:' + mime + ';base64,' + data;
}
export async function checkedImage(url: string) {
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
  } catch {
    throw new Error('无法解码图片，保留原画');
  }
  if (image.naturalWidth * image.naturalHeight > 26000000) throw new Error('图片像素过大，请换一张');
  return url;
}
export interface Framing {
  aimonPortrait?: boolean;
  includePlayer?: boolean;
  playerLook?: string;
}
export function playerFraming({ includePlayer, playerLook }: Framing) {
  if (!includePlayer) return '画面从玩家视角看过去，玩家本人不入镜。';
  return playerLook?.trim()
    ? '双人构图。玩家是另一位成年人，外貌与衣装独立于主角：' + playerLook.trim()
    : '双人构图。玩家仅以背影、手部或第一人称视角入镜，不画玩家正脸。';
}
function features(look: string) {
  // Keep quantity and side with the user's exact phrase. Never manufacture
  // a left/right placement, a colour or the number of an accessory.
  const parts = look
    .split(/[。！？，,；;\n]/u)
    .map((x) => x.trim())
    .filter((x) =>
      /发|鬓|辫|马尾|眼|瞳|虹膜|肤色|雀斑|痣|疤|角|兽耳|尾巴|羽翼|翅膀|配饰|饰品|耳环|耳钉|耳坠|项链|缎带|丝带|胸针|镜框|枚|对称/u.test(
        x
      )
    );
  return parts.length ? '主角不可改变的特征（保留方位、颜色和数量）：' + [...new Set(parts)].join('，') : '';
}
export function artPrompt(
  kind: CanvasKind,
  look: string,
  scene: string,
  style: string,
  extra = '',
  framing: Framing = {}
) {
  const composition = {
    portrait:
      '原创单人角色立绘，正面四分之三视角，发顶和双肩完整，取景到大腿，眼睛看向观众，轮廓清晰，人物居中，无道具遮脸。' +
      (framing.aimonPortrait
        ? plainBackdrop(look)
        : '透明底 PNG，人物以外的像素全透明，保留头发边缘。不要白底、色块、阴影底板或棋盘格。'),
    background: '纯景空镜，无人。宽银幕，丰富的前中远景，留出人物站位，精致的天空与环境光。',
    scene: '电影感宽银幕故事插画，抓住动作与情绪的转折，具有纵深的完整环境。',
    item: '单件物品的概念插画，主体居中，方形构图，简洁背景。',
  };
  return [
    style.trim() || '原创日系视觉小说，手绘动画电影质感，细腻赛璐璐，通透光影。',
    (kind === 'portrait' || kind === 'scene') && features(look),
    kind === 'scene' && playerFraming(framing),
    composition[kind],
    (kind === 'portrait' || kind === 'scene') && look && '成年角色外貌及衣装：' + look,
    kind !== 'portrait' && scene,
    extra,
    '所有出场者均为虚构的衣着完整的成年人，非写实。无文字、无水印、无界面、无边框。',
  ]
    .filter(Boolean)
    .join('\n');
}

export function canGuide(config: ArtConfig, kind: CanvasKind, portrait: string) {
  return (
    config.provider === 'aimon' &&
    config.model === 'gpt-image' &&
    (kind === 'portrait' || kind === 'scene') &&
    (builtInPortrait(portrait) || /^data:image\/(?:png|jpeg|webp);base64,/.test(portrait))
  );
}

async function referenceData(portrait: string, signal?: AbortSignal) {
  if (builtInPortrait(portrait)) {
    const response = await fetch(portrait, { signal, redirect: 'error', credentials: 'omit' });
    if (!response.ok) throw new Error('读取原画失败，尚未发送。');
    portrait = await fileImage(await response.blob());
  }
  // The game can display 12 MiB portraits locally. The gateway accepts
  // only 8 MiB in a multipart edit request.
  const bytes =
    ((portrait.length - portrait.indexOf(',') - 1) * 3) / 4 -
    (portrait.endsWith('==') ? 2 : portrait.endsWith('=') ? 1 : 0);
  if (bytes > 8 * 1024 * 1024)
    throw new Error('参考立绘超过 Aimon 的 8 MB 限制，尚未发送。请换小图或只用文字生成。');
  return portrait;
}

export async function illustrate(
  config: ArtConfig,
  kind: CanvasKind,
  prompt: string,
  signal?: AbortSignal,
  guide?: string,
  onModel?: (name: string) => void
) {
  const { provider, key, model, base } = config;
  const portrait = kind === 'portrait',
    square = kind === 'item';
  const auth: Record<string, string> = key ? { Authorization: 'Bearer ' + key } : {};
  const stop = AbortSignal.timeout(300000);
  const timer = signal ? AbortSignal.any([stop, signal]) : stop;
  if (guide && !canGuide(config, kind, guide))
    throw new Error('目前仅支持在 Aimon 选择 gpt-image 后参考常驻立绘。');
  if (provider === 'aimon') {
    if (!gameArt(model)) throw new Error('请选择 Aimon 的 GPT Image 或 Banana 3。');
    const size = portrait ? '1024x1536' : square ? '1024x1024' : '1536x1024';
    const reference = guide ? await referenceData(guide, timer) : undefined;
    const data = await askAimon({ kind: 'art', model, prompt, size, reference }, timer, 300000);
    if (gameArt(data.model)) onModel?.(data.model);
    return inline(data.result);
  }
  if (!['gemini', 'openai', 'gradio'].includes(provider))
    throw new Error('本机绘图已关闭，请使用 Aimon · gpt-image。');
  if (provider === 'gemini') {
    if (!key) throw new Error('请在设置中填写绘图用的 Gemini 密钥');
    const result = await sendJson(
      geminiURL(model),
      {
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseModalities: ['TEXT', 'IMAGE'],
          imageConfig: {
            aspectRatio: portrait ? '3:4' : square ? '1:1' : '16:9',
            ...(/gemini-3/.test(model) ? { imageSize: config.size } : {}),
          },
        },
      },
      { 'x-goog-api-key': key },
      timer,
      300000
    );
    const image = result?.candidates?.[0]?.content?.parts?.find(
      (part: { inlineData?: unknown }) => part.inlineData
    )?.inlineData;
    return inline(image?.data, image?.mimeType);
  }
  const api = remoteArtEndpoint(base);
  if (provider === 'openai') {
    const result = await sendJson(
      api + '/images/generations',
      {
        model,
        prompt,
        n: 1,
        size: portrait ? '1024x1536' : square ? '1024x1024' : '1536x1024',
        ...(portrait && /^gpt-image-1/.test(model)
          ? { background: 'transparent', output_format: 'png' }
          : {}),
      },
      auth,
      timer,
      300000
    );
    return inline(result?.data?.[0]?.b64_json);
  }
  const [width, height] = portrait ? [768, 1024] : square ? [1024, 1024] : [1280, 720];
  const ticket = await sendJson(api, { data: [prompt, height, width] }, auth, timer);
  if (!ticket.event_id) throw new Error('请填写已命名的 Gradio /call 接口');
  const options: RequestInit = { headers: auth, signal: timer, credentials: 'omit', redirect: 'error' };
  const stream = await fetch(api + '/' + encodeURIComponent(ticket.event_id), options);
  if (!stream.ok) throw new Error('无法读取绘图任务');
  const complete = (await stream.text()).split(/\r?\n\r?\n/).find((row) => /event:\s*complete/.test(row));
  const content = complete?.match(/^data:\s*(\[.*\])/m)?.[1];
  if (!content) throw new Error('绘图服务未完成任务');
  const file = JSON.parse(content)?.[0]?.url;
  if (!file || new URL(file, api).origin !== new URL(api).origin)
    throw new Error('请在同一个 Gradio 服务返回图片');
  const response = await fetch(new URL(file, api), options);
  if (!response.ok) throw new Error('未取回图片');
  return fileImage(await response.blob());
}
