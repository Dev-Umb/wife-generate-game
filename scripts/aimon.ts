/** Server-only relay. The browser can request game text or one illustration,
 * never an arbitrary API path or upstream host. Key material stays here. */
import type { Connect, Plugin } from 'vite';

const base = 'https://aimon.umb.ink/v1';
const hostPattern = /^(127\.0\.0\.1|localhost):(?:3000|4173)$/;
const loopback = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const modelName = /^[a-zA-Z0-9_.-]{1,100}$/;

export function gameRequest(body: Record<string, unknown>) {
  if (body.kind === 'catalog') return { url: base + '/models', data: undefined };
  const { model, prompt, instruction, size } = body;
  if (typeof model !== 'string' || !modelName.test(model) || typeof prompt !== 'string' || !prompt.trim())
    return;
  if (
    body.kind === 'text' &&
    prompt.length <= 68000 &&
    typeof instruction === 'string' &&
    instruction.length <= 14000
  )
    return {
      url: base + '/chat/completions',
      data: {
        model,
        stream: false,
        store: false,
        messages: [
          { role: 'system', content: instruction },
          { role: 'user', content: prompt },
        ],
        response_format: { type: 'json_object' },
      },
    };
  if (
    body.kind === 'art' &&
    prompt.length <= 3000 &&
    typeof size === 'string' &&
    ['1024x1536', '1024x1024', '1536x1024'].includes(size)
  )
    return {
      url: base + '/images/generations',
      data: { model, prompt, size, n: 1, response_format: 'b64_json' },
    };
}
export function localOrigin(host: string, origin: string, peer: string) {
  return loopback.has(peer) && hostPattern.test(host) && origin === 'http://' + host;
}
export function aimon(): Plugin {
  const mount = (server: { middlewares: Connect.Server }) => {
    server.middlewares.use('/__after-seven/aimon', async (req, res) => {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Cache-Control', 'no-store');
      const end = (data: object, status = 200) => {
        if (res.destroyed) return;
        res.statusCode = status;
        res.end(JSON.stringify(data));
      };
      if (
        req.method !== 'POST' ||
        !req.headers['content-type']?.startsWith('application/json') ||
        !localOrigin(req.headers.host || '', req.headers.origin || '', req.socket.remoteAddress || '')
      )
        return end({}, 403);
      const key = process.env.AIMON_API_KEY?.trim();
      if (!key) return end({ error: '本机游戏服务未配置 AIMON_API_KEY。可先使用本机模型。' });
      const abort = new AbortController();
      res.once('close', () => abort.abort());
      try {
        req.setEncoding('utf8');
        let raw = '';
        for await (const chunk of req) {
          raw += chunk;
          if (raw.length > 125000) return end({}, 413);
        }
        const body = JSON.parse(raw);
        const spec = gameRequest(body);
        if (!spec) return end({}, 400);
        const signal = AbortSignal.any([
          abort.signal,
          AbortSignal.timeout(body.kind === 'art' ? 285000 : 145000),
        ]);
        const upstream = await fetch(spec.url, {
          method: spec.data ? 'POST' : 'GET',
          headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
          body: spec.data ? JSON.stringify(spec.data) : undefined,
          redirect: 'error',
          signal,
        });
        if (!upstream.ok) {
          await upstream.body?.cancel();
          return end({}, upstream.status >= 400 ? upstream.status : 502);
        }
        const data = await upstream.json();
        if (body.kind === 'catalog') {
          const models = Array.isArray(data?.data)
            ? data.data
                .map((m: { id: string }) => m.id)
                .filter((m: unknown) => typeof m === 'string' && modelName.test(m))
            : [];
          return end({ models });
        }
        const result = body.kind === 'art' ? data?.data?.[0]?.b64_json : data?.choices?.[0]?.message?.content;
        if (typeof result !== 'string' || result.includes(key))
          return end({ error: '上游未返回可用内容，请检查所选模型和接口。' });
        end({ result });
      } catch {
        end({ error: 'Aimon 请求未完成，请检查服务和模型。' });
      }
    });
  };
  return { name: 'after-seven-aimon', configureServer: mount, configurePreviewServer: mount };
}
