import type { TextConfig, ArtConfig } from './types.ts';
import { packContext, type ContextRead } from './context.ts';
import { assignedModel, banana, director, together, writer, writingTeam } from './collaboration.ts';
import { chatRequest } from './sampling.ts';

export const localDefaults: TextConfig = {
  provider: 'llama',
  base: 'http://127.0.0.1:8790/v1',
  model: 'qwen3.6-35b-a3b',
  key: '',
};
export function storyPreference(
  previous: TextConfig | undefined,
  preferred?: string,
  savedVersion?: number
): TextConfig {
  if (preferred === 'local') return { ...localDefaults };
  const oldDefault =
    previous?.provider === localDefaults.provider &&
    previous.base === localDefaults.base &&
    previous.model === localDefaults.model;
  if (preferred === 'team' && (!previous || (oldDefault && !savedVersion))) return { ...together };
  return previous ? { ...previous, key: '' } : { ...localDefaults };
}
export const artDefaults: ArtConfig = {
  provider: 'aimon',
  base: '',
  model: 'gpt-image',
  key: '',
  size: '1K',
};
export const artProviders: Record<ArtConfig['provider'], ArtConfig> = {
  aimon: artDefaults,
  gemini: { ...artDefaults, provider: 'gemini', model: 'gemini-2.5-flash-image' },
  openai: { ...artDefaults, provider: 'openai', model: 'gpt-image-1', base: 'https://api.openai.com/v1' },
  gradio: { ...artDefaults, provider: 'gradio', model: '', base: '' },
};
export function remoteArtEndpoint(value: string) {
  const target = endpoint(value);
  const url = new URL(target);
  if (
    url.protocol !== 'https:' ||
    /^(?:localhost\.?|127\.|0\.|\[::|10\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.|192\.168\.|.*\.local\.?$)/i.test(
      url.hostname
    )
  )
    throw new Error('不使用本机绘图。请选择 Aimon · gpt-image，或指定云端 HTTPS 绘图服务。');
  return target;
}
// Only an explicit new selection can change the cloud service. Never
// restore the retired local renderer or inherit a key from another URL.
export function savedArt(config?: Partial<ArtConfig>, version?: number): ArtConfig {
  if (version === 2 && config?.provider === 'aimon' && config.model === banana)
    return { ...artDefaults, model: banana };
  if (version === 2 && config?.provider && ['openai', 'gemini', 'gradio'].includes(config.provider)) {
    try {
      if (config.provider !== 'gemini') remoteArtEndpoint(config.base ?? '');
      return { ...artProviders[config.provider], ...config, key: '' };
    } catch {}
  }
  return { ...artDefaults };
}
export const defaults: Record<TextConfig['provider'], TextConfig> = {
  llama: localDefaults,
  aimon: { ...together, director: undefined },
  openai: { provider: 'openai', base: 'https://api.openai.com/v1', model: 'gpt-4.1-mini', key: '' },
  gemini: { provider: 'gemini', base: '', model: 'gemini-3-flash-preview', key: '' },
};

type Field =
  | string
  | { optionalRecord: Record<string, string>; description: string }
  | { list: string; min: number; max: number; letters?: boolean }
  | { one: readonly string[] };
export type Fields<T> = { [K in keyof T]: Field };
export interface Task<T> {
  name: string;
  instruction: string;
  data: unknown;
  fields: Fields<T>;
  temperature?: number;
  maxTokens?: number;
  /** Local observation only. The callback is never sent to a provider. */
  onContext?: (receipt: ContextRead) => void;
}
export interface Model {
  label: string;
  parallelReview?: boolean;
  splitDirection?: boolean;
  ask<T extends object>(task: Task<T>, signal?: AbortSignal): Promise<T>;
}
export const list = (description: string, min: number, max: number) => ({ list: description, min, max });
export class FormatError extends Error {}
export class TemporaryModelError extends Error {}
const localLimit: Record<string, number> = { title: 14, action: 112, line: 80, next: 48 };

/** A JSON grammar can terminate a string halfway through a sentence and
 * still return syntactically valid JSON. Reject that draft before using
 * any of its promises, evidence, or scene descriptions. */
export function checkSentenceLengths(reply: object) {
  for (const key of ['action', 'line']) {
    const text = (reply as Record<string, unknown>)[key];
    if (
      typeof text === 'string' &&
      Array.from(text).length === localLimit[key] &&
      !/[。！？?!….”」』]$/u.test(text)
    )
      throw new FormatError(
        '句子过长，结尾没有写完。删去神态和多余修饰，动作和台词各只写一句完整的短句，带句号。'
      );
  }
}

function schema<T extends object>(fields: Fields<T>, localTask = '') {
  const properties: Record<string, object> = {};
  // llama.cpp can limit the prose while sampling. Apply these caps only
  // to the local decoder. The player is free to write much longer messages.
  const caps: Record<string, number> = localTask === 'scene' ? localLimit : {};
  for (const [key, field] of Object.entries<Field>(fields)) {
    if (typeof field === 'string')
      properties[key] = {
        type: 'string',
        description: field,
        ...(caps[key] ? { maxLength: caps[key] } : {}),
      };
    else if ('optionalRecord' in field)
      properties[key] = {
        description: field.description,
        anyOf: [schema(field.optionalRecord), { type: 'null' }],
      };
    else if ('one' in field) properties[key] = { type: 'string', enum: field.one };
    else
      properties[key] = {
        type: 'array',
        items: {
          type: 'string',
          ...(localTask && field.letters
            ? { minLength: 1, maxLength: 1 }
            : localTask === 'options'
              ? { maxLength: 54 }
              : {}),
        },
        minItems: field.min,
        maxItems: field.max,
        description: field.list,
      };
  }
  return { type: 'object', properties, required: Object.keys(fields), additionalProperties: false };
}

export function readObject<T extends object>(raw: string, fields: Fields<T>): T {
  const value = raw
    .replace(/^\s*<think>[\s\S]*?<\/think>/i, '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  let obj: unknown;
  try {
    obj = JSON.parse(value);
  } catch {
    throw new FormatError('模型返回的 JSON 不完整');
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new FormatError('需要 JSON 对象');
  const out: Record<string, unknown> = {};
  const clean = (s: string) => s.trim().replace(/\u0000/g, '');
  for (const [k, spec] of Object.entries<Field>(fields)) {
    const val: unknown = (obj as Record<string, unknown>)[k];
    if (typeof spec !== 'string' && 'optionalRecord' in spec) {
      // A speculative index is disposable. Missing or malformed evidence
      // must not discard good prose or charge for another inference.
      if (!val || typeof val !== 'object' || Array.isArray(val)) continue;
      const pairs = Object.keys(spec.optionalRecord).map(
        (name) => [name, (val as Record<string, unknown>)[name]] as const
      );
      if (
        pairs.every(([, v]) => typeof v === 'string' && v.length <= 500 && v.trim() && !v.includes('\u0000'))
      )
        out[k] = Object.fromEntries(pairs);
    } else if (typeof spec !== 'string' && 'list' in spec) {
      if (!Array.isArray(val) || !val.every((x) => typeof x === 'string' && x.length <= 500))
        throw new FormatError(k + ' 需要文字列表');
      if (spec.letters) {
        const chars = val.map(clean);
        if (chars.length !== spec.max || chars.some((x) => !/^\p{Script=Han}$/u.test(x)))
          throw new FormatError('每格只能写一个汉字');
        out[k] = chars;
        continue;
      }
      // Some local decoders echo the array schema as its two literal
      // bounds. Don't pollute a diary index or discard a name like Max.
      const echoed = val.includes('min') && val.includes('max');
      const words = [
        ...new Set<string>(
          val
            .map(clean)
            .filter(
              (x) =>
                x &&
                !(echoed && /^(min|max)$/.test(x)) &&
                !/^(?:list|array|options?|undefined|null|string)$/i.test(x)
            )
        ),
      ].slice(0, spec.max);
      if (words.length < spec.min) throw new FormatError(k + ' 缺少不重复的内容');
      out[k] = words;
    } else {
      // A gateway may encode a numbered evidence selector as a JSON integer.
      // Accept it only if that exact token appears in the enumerated choices.
      const value =
        typeof spec !== 'string' && typeof val === 'number' && Number.isSafeInteger(val) ? String(val) : val;
      if (
        typeof value !== 'string' ||
        value.length > 3200 ||
        (typeof spec !== 'string' && !spec.one.includes(value.trim()))
      )
        throw new FormatError(k + ' 格式错误');
      out[k] = clean(value);
    }
  }
  return out as T;
}

export function endpoint(base: string) {
  let url: URL;
  try {
    url = new URL(base);
  } catch {
    throw new Error('请输入完整的服务地址');
  }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (
    (url.protocol !== 'https:' && !(loopback && url.protocol === 'http:')) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw new Error('仅支持 HTTPS 或本机 HTTP 地址，请把密钥单独填写');
  return url.href.replace(/\/+$/, '');
}

export async function sendJson(
  url: string,
  body: unknown,
  headers: Record<string, string>,
  signal?: AbortSignal,
  ms = 150000
) {
  const timeout = AbortSignal.timeout(ms);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let response: Response;
  try {
    const post = (payload: unknown) =>
      fetch(url, {
        method: 'POST',
        signal: combined,
        redirect: 'error',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(payload),
      });
    response =
      body && typeof body === 'object' && 'max_completion_tokens' in body
        ? (await chatRequest(body, post, combined)).response
        : await post(body);
  } catch (err) {
    if (signal?.aborted) throw err;
    if (timeout.aborted) throw new TemporaryModelError('模型响应超时，进度没有改变。请重试或更换模型。');
    throw new TemporaryModelError('服务未连接。请检查模型服务是否已启动、地址和跨域设置。');
  }
  if (!response.ok) {
    const msg: Record<number, string> = {
      400: '请求格式不兼容，请检查模型是否支持 JSON',
      401: '密钥无效',
      403: '没有访问权限',
      404: '请检查模型名与接口地址',
      409: '服务端会话冲突。已保留当前内容，请更换模型或稍后重试。',
      429: '请求过多或余额不足',
      502: '上游没有正常返回。当前进度已保留，可稍后重试。',
      503: '模型尚未就绪',
      504: '上游等待超时。当前进度已保留，可稍后重试。',
    };
    const Problem = [408, 500, 502, 503, 504].includes(response.status) ? TemporaryModelError : Error;
    throw new Problem(`服务错误 ${response.status} · ${msg[response.status] ?? '暂时无法生成'}`);
  }
  return response.json();
}

export async function askAimon(body: object, signal?: AbortSignal, ms?: number) {
  const data = await sendJson(
    '/__after-seven/aimon',
    body,
    'reference' in body && body.reference ? { 'X-After-Seven-Reference': '1' } : {},
    signal,
    ms
  );
  if (data?.error) {
    if (data.temporary) throw new TemporaryModelError(data.error);
    throw new Error(data.error);
  }
  return data;
}
export function geminiURL(model: string) {
  return (
    'https://generativelanguage.googleapis.com/v1beta/models/' +
    encodeURIComponent(model.trim()) +
    ':generateContent'
  );
}
export function createModel(config: TextConfig, relay = askAimon): Model {
  const { provider, key, base } = config;
  return {
    label: writingTeam(config) ? 'Opus 5.6 · Gemini Neon' : config.model,
    parallelReview: provider === 'aimon',
    splitDirection: provider === 'aimon' && !!config.director && config.director !== config.model,
    async ask<T extends object>(task: Task<T>, signal?: AbortSignal): Promise<T> {
      const model = assignedModel(config, task.name);
      if (!model.trim()) throw new Error('请先填写模型名称');
      const spec = schema(task.fields, provider === 'llama' ? task.name : '');
      const system =
        task.instruction +
        '\n只输出一个完整的 JSON 对象，按字段顺序填充，不写分析。所有文案用自然中文。' +
        (provider === 'aimon' || provider === 'openai'
          ? '所有字段必填。enum 必须从可选字符串中原样取一个值，编号也用字符串。array 必须是字符串数组。返回符合如下 JSON Schema 的实例，不能返回定义本身：' +
            JSON.stringify(spec)
          : '字段说明：' + JSON.stringify(task.fields));
      // The task budgets visible JSON. On Aimon, Neon exhausted 420 tokens
      // before returning a single scene field even at low reasoning effort.
      // The director also hit the cap during review. Reserve extra room
      // once, inside both the window and the relay cap.
      const output = task.maxTokens ?? 1250;
      const allowance = model === writer ? 2048 : model === director ? 1024 : 0;
      const extra = provider === 'aimon' ? Math.max(0, Math.min(allowance, 4096 - output)) : 0;
      const { prompt, receipt } = packContext(task.data, {
        system,
        declaration: provider === 'gemini' || provider === 'llama' ? JSON.stringify(spec) : undefined,
        output,
        capacity: provider === 'llama' ? 16384 : 65536 - extra,
      });
      task.onContext?.(receipt);
      const temperature = task.temperature ?? 0.85;
      let raw: string | undefined;
      if (provider === 'aimon') {
        // Aimon aliases differ in native JSON support. Repair malformed shapes
        // once, before the story writer counts this as a failed scene.
        for (let attempt = 0; ; attempt++) {
          const instruction = attempt
            ? system + '\n上一次返回格式有误。请遵循以上取值范围，逐个填写所有字段，不用 Markdown。'
            : system;
          const reply = await relay(
            { kind: 'text', model, prompt, instruction, temperature, maxTokens: output + extra },
            signal
          ).catch((err: unknown) => {
            if (signal?.aborted || !writingTeam(config) || !(err instanceof Error)) throw err;
            const Problem = err instanceof TemporaryModelError ? TemporaryModelError : Error;
            throw new Problem(
              (model === config.director ? 'Opus 5.6 导演' : 'Gemini Neon 写作') + ' · ' + err.message
            );
          });
          try {
            if (typeof reply.result !== 'string') throw new FormatError('没有可用的模型输出');
            return readObject(reply.result, task.fields);
          } catch (error) {
            if (!(error instanceof FormatError) || attempt > 0 || signal?.aborted) throw error;
          }
        }
      } else if (provider === 'gemini') {
        if (!key) throw new Error('请在设置里填写 Gemini 密钥');
        const data = await sendJson(
          geminiURL(model),
          {
            systemInstruction: { parts: [{ text: system }] },
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: 'application/json', responseJsonSchema: spec, temperature },
          },
          { 'x-goog-api-key': key },
          signal
        );
        raw = data?.candidates?.[0]?.content?.parts
          ?.filter((p: { thought?: boolean }) => !p.thought)
          .map((p: { text?: string }) => p.text)
          .join('');
      } else {
        const local = provider === 'llama';
        const data = await sendJson(
          endpoint(base) + '/chat/completions',
          {
            model,
            messages: [
              { role: 'system', content: system },
              { role: 'user', content: prompt },
            ],
            ...(local
              ? {
                  temperature,
                  max_tokens: task.maxTokens ?? 1250,
                  top_p: 0.9,
                  repeat_penalty: 1.06,
                  chat_template_kwargs: { enable_thinking: false },
                  response_format: {
                    type: 'json_schema',
                    json_schema: { name: task.name, strict: true, schema: spec },
                  },
                }
              : {
                  temperature,
                  max_completion_tokens: task.maxTokens ?? 1250,
                  response_format: { type: 'json_object' },
                }),
          },
          key ? { Authorization: 'Bearer ' + key } : {},
          signal
        );
        raw = data?.choices?.[0]?.message?.content;
      }
      if (typeof raw !== 'string' || !raw.trim()) throw new FormatError('没有可用的模型输出');
      const reply = readObject(raw, task.fields);
      if (provider === 'llama' && task.name === 'scene') checkSentenceLengths(reply);
      return reply;
    },
  };
}
export async function testConnection(config: TextConfig, signal?: AbortSignal) {
  const service = createModel(config);
  const greet = async (name: string) => {
    const answer = await service.ask<{ word: string }>(
      {
        name,
        instruction: '按要求写一句十字以内的中文问候。',
        data: { language: 'zh' },
        fields: { word: '一句简短问候' },
        maxTokens: 100,
      },
      signal
    );
    if (!answer.word) throw new Error('模型没有返回问候');
    return answer.word;
  };
  if (!service.splitDirection) return greet('hello');
  const [stage, prose] = await Promise.all([greet('director_hello'), greet('hello')]);
  return '导演「' + stage + '」 · 写作「' + prose + '」';
}
