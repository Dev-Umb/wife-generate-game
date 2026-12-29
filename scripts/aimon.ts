/** Server-only relay. The browser can request game text or one illustration,
 * never an arbitrary API path or upstream host. Key material stays here. */
import type { Connect, Plugin } from 'vite';
import { execFile } from 'node:child_process';
import { banana, director, gameArt, writer } from '../story/collaboration.ts';
import { chatRequest } from '../story/sampling.ts';

const base = 'https://aimon.umb.ink/v1';
const hostPattern = /^(127\.0\.0\.1|localhost):(?:3000|4173)$/;
const loopback = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const modelName = /^[a-zA-Z0-9_.-]{1,100}$/;
const maxArt = 8 * 1024 * 1024;

// No UI, configuration file or generated bundle has access to the game
// credentials. Read just one, after validating the task and model.
function gameCredential(scope: 'story' | 'image'): Promise<string> {
  const injected = (
    scope === 'story' ? process.env.AIMON_STORY_API_KEY : process.env.AIMON_IMAGE_API_KEY
  )?.trim();
  if (injected) return Promise.resolve(injected);
  if (process.platform !== 'darwin') return Promise.resolve('');
  return new Promise((resolve) => {
    execFile(
      '/usr/bin/security',
      ['find-generic-password', '-s', 'ink.umb.aimon.after-seven.' + scope, '-a', 'after-seven', '-w'],
      { encoding: 'utf8', timeout: 12000, maxBuffer: 4096 },
      (err, stdout) => {
        resolve(err ? '' : stdout.trim());
      }
    );
  });
}
export function credentialScope(body: Record<string, unknown>) {
  if (body.kind === 'art' && gameArt(body.model)) return 'image';
  if (body.kind === 'text' && (body.model === writer || body.model === director)) return 'story';
  if (body.kind === 'text' || body.kind === 'catalog') return 'text';
}

/** Only a single inline portrait. Never follow a reference URL, path or
 * filename supplied by the browser, even on a trusted loopback request. */
function referenceForm(input: unknown, fields: Record<string, string | number>) {
  if (typeof input !== 'string' || input.length > (maxArt * 4) / 3 + 48) return;
  const prefix = /^data:image\/(png|jpeg|webp);base64,/.exec(input);
  if (!prefix) return;
  const raw = input.slice(prefix[0].length);
  if (raw.length % 4 !== 0 || /[^a-zA-Z0-9+/=]/.test(raw)) return;
  const data = Buffer.from(raw, 'base64');
  if (data.length > maxArt || data.length < 24 || data.toString('base64') !== raw) return;
  const type = prefix[1];
  if (
    type === 'png'
      ? data.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a'
      : type === 'jpeg'
        ? data.subarray(0, 3).toString('hex') !== 'ffd8ff'
        : data.toString('ascii', 0, 4) !== 'RIFF' || data.toString('ascii', 8, 12) !== 'WEBP'
  )
    return;
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.set(k, String(v));
  form.append('image[]', new Blob([new Uint8Array(data)], { type: 'image/' + type }), 'portrait.' + type);
  return form;
}

export function gameRequest(body: Record<string, unknown>) {
  if (
    body.reference !== undefined &&
    (body.kind !== 'art' || body.model !== 'gpt-image' || body.size === '1024x1024')
  )
    return;
  if (body.kind === 'catalog') return { url: base + '/models', data: undefined };
  const { model, prompt, instruction, size } = body;
  if (typeof model !== 'string' || !modelName.test(model) || typeof prompt !== 'string' || !prompt.trim())
    return;
  if (
    body.kind === 'text' &&
    (body.temperature === undefined ||
      (typeof body.temperature === 'number' && body.temperature >= 0 && body.temperature <= 1)) &&
    (body.maxTokens === undefined ||
      (typeof body.maxTokens === 'number' &&
        Number.isInteger(body.maxTokens) &&
        body.maxTokens >= 1 &&
        body.maxTokens <= 4096)) &&
    prompt.length <= 68000 &&
    typeof instruction === 'string' &&
    instruction.length <= 14000
  )
    return {
      url: base + '/chat/completions',
      data: {
        model,
        stream: false,
        ...(body.temperature !== undefined ? { temperature: body.temperature } : {}),
        ...(body.maxTokens !== undefined ? { max_tokens: body.maxTokens } : {}),
        // Model aliases share one endpoint but their upstream protocols differ.
        ...(/^(?:gemini-|claude-)/i.test(model) ? {} : { store: false }),
        // The director already handles planning and verification. Keep Neon
        // focused on the short piece of prose before the first-byte timeout.
        ...(model === writer ? { reasoning_effort: 'low' } : {}),
        messages: [
          { role: 'system', content: instruction },
          { role: 'user', content: prompt },
        ],
        ...(/^claude-/i.test(model) ? {} : { response_format: { type: 'json_object' } }),
      },
    };
  if (
    body.kind === 'art' &&
    gameArt(model) &&
    prompt.length <= 3000 &&
    typeof size === 'string' &&
    ['1024x1536', '1024x1024', '1536x1024'].includes(size)
  ) {
    const data = { model, prompt, size, n: 1, response_format: 'b64_json', output_format: 'png' };
    if (body.reference === undefined) return { url: base + '/images/generations', data };
    const form = referenceForm(body.reference, data);
    if (form) return { url: base + '/images/edits', data: undefined, form };
  }
}
export function localOrigin(host: string, origin: string, peer: string) {
  return loopback.has(peer) && hostPattern.test(host) && origin === 'http://' + host;
}
export function hitOutputLimit(data: { choices?: { finish_reason?: unknown }[] } | null) {
  const reason = data?.choices?.[0]?.finish_reason;
  return typeof reason === 'string' && /^(?:length|max_tokens)$/i.test(reason);
}
/** One validated request path for interactive calls and persisted preparation jobs.
 * Never echo an upstream body, user-provided URL, or arbitrary exception message. */
export class RelayFailure extends Error {
  constructor(
    message: string,
    readonly temporary = false,
    readonly status = 200
  ) {
    super(message);
  }
}
export async function dispatchAimon(input: object, abort = new AbortController().signal) {
  const body = input as Record<string, unknown>;
  const spec = gameRequest(body);
  if (!spec) throw new RelayFailure('不支持这个请求或图像格式。', false, 400);
  const scope = credentialScope(body);
  const image = scope === 'image';
  const key =
    scope === 'story' || scope === 'image' ? await gameCredential(scope) : process.env.AIMON_API_KEY?.trim();
  if (!key)
    throw new RelayFailure(
      image
        ? '未找到 Aimon 绘图凭据。请解锁本机钥匙串或在服务端设置 AIMON_IMAGE_API_KEY。你可以继续上传图片。'
        : scope === 'story'
          ? '未找到故事专用凭据。请解锁本机钥匙串或在服务端设置 AIMON_STORY_API_KEY。'
          : '自选模型和目录需要在服务端配置 AIMON_API_KEY，故事专用凭据只支持 Opus 5.6 与 Gemini Neon。'
    );
  abort.throwIfAborted();
  const signal = AbortSignal.any([abort, AbortSignal.timeout(image ? 285000 : 145000)]);
  const post = (data?: Record<string, unknown>) =>
    fetch(spec.url, {
      method: spec.data || spec.form ? 'POST' : 'GET',
      headers: {
        Authorization: 'Bearer ' + key,
        ...(spec.form ? {} : { 'Content-Type': 'application/json' }),
      },
      body: spec.form ?? (data ? JSON.stringify(data) : undefined),
      redirect: 'error',
      signal,
    });
  try {
    let { response: upstream, omitted } =
      spec.data && 'messages' in spec.data
        ? await chatRequest(spec.data, post, signal)
        : { response: await post(spec.data), omitted: undefined };
    let used = body.model;
    // The gateway rejects this request *before* dispatch. Never replay an
    // ambiguous timeout, an edit, a different 409, or any other provider failure.
    if (image && body.model === 'gpt-image' && upstream.status === 409) {
      const code = (await upstream.json().catch(() => null))?.error?.code;
      if (code === 'session_restart_required') {
        if (spec.form || !spec.data)
          throw new RelayFailure(
            'Aimon 未能建立 GPT 参考图会话（409）。已保留原画。可取消「参考立绘」改用文字绘制，或稍后再试。'
          );
        signal.throwIfAborted();
        used = banana;
        upstream = await post({ ...spec.data, model: banana });
      }
    }
    if (!upstream.ok) {
      if (!upstream.bodyUsed) await upstream.body?.cancel();
      const status = upstream.status >= 400 ? upstream.status : 502;
      const msg: Record<number, string> = {
        400: '服务不支持这次请求，请检查模型和输入。',
        401: '请检查服务端凭据。',
        403: '服务端凭据无权使用此模型。',
        409: '模型会话冲突，请稍后重试或更换模型。',
        429: '请求过多或余额不足，请稍后再试。',
        502: '上游没有正常返回，已保留进度。',
        503: '模型尚未就绪，请稍后再试。',
        504: '上游等待超时，已保留进度。',
      };
      throw new RelayFailure(
        `Aimon ${status} · ${msg[status] || '请求未完成，请稍后再试。'}`,
        [408, 500, 502, 503, 504].includes(status)
      );
    }
    const data = await upstream.json();
    if (body.kind === 'catalog') {
      const models = Array.isArray(data?.data)
        ? data.data
            .map((m: { id: string }) => m.id)
            .filter((m: unknown) => typeof m === 'string' && modelName.test(m))
        : [];
      return { models };
    }
    if (!image && hitOutputLimit(data))
      throw new RelayFailure('模型达到输出上限，未收到完整内容。当前进度已保留。');
    const result = image ? data?.data?.[0]?.b64_json : data?.choices?.[0]?.message?.content;
    if (typeof result !== 'string' || result.includes(key) || (image && result.length > 16 * 1024 * 1024))
      throw new RelayFailure('上游未返回可用内容，请检查所选模型和接口。');
    return { result, omitted, ...(image ? { model: used } : {}) };
  } catch (err) {
    abort.throwIfAborted();
    if (err instanceof RelayFailure) throw err;
    throw new RelayFailure('Aimon 请求未完成，请检查服务和模型。', true);
  }
}

type Handler = (body: Record<string, unknown>, signal: AbortSignal) => Promise<unknown>;
export function localJson(handler: Handler, references = false): Connect.NextHandleFunction {
  return async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    const end = (data: unknown, status = 200) => {
      if (res.destroyed) return;
      res.statusCode = status;
      res.end(JSON.stringify(data));
    };
    if (
      req.method !== 'POST' ||
      !/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '') ||
      !localOrigin(req.headers.host || '', req.headers.origin || '', req.socket.remoteAddress || '')
    )
      return end({}, 403);
    const abort = new AbortController();
    res.once('close', () => abort.abort());
    try {
      req.setEncoding('utf8');
      let raw = '';
      const limit =
        references && req.headers['x-after-seven-reference'] === '1' ? (maxArt * 4) / 3 + 16000 : 125000;
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > limit) return end({}, 413);
      }
      const body = JSON.parse(raw);
      if (
        !body ||
        typeof body !== 'object' ||
        Array.isArray(body) ||
        (raw.length > 125000 && !body.reference)
      )
        return end({}, 400);
      end(await handler(body, abort.signal));
    } catch (err) {
      if (err instanceof RelayFailure) end({ error: err.message, temporary: err.temporary }, err.status);
      else if (err instanceof SyntaxError) end({}, 400);
      else end({ error: '本机服务未完成这次请求，请稍后再试。', temporary: true });
    }
  };
}
export function aimon(): Plugin {
  const mount = (server: { middlewares: Connect.Server }) => {
    server.middlewares.use('/__after-seven/aimon', localJson(dispatchAimon, true));
  };
  return { name: 'after-seven-aimon', configureServer: mount, configurePreviewServer: mount };
}
