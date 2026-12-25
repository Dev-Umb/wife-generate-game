import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Connect, Plugin } from 'vite';

const sizes = new Map([
  ['portrait', [784, 1152]],
  ['scene', [1280, 720]],
  ['background', [1280, 720]],
  ['item', [864, 864]],
]);
const loopbacks = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];

// This endpoint is available only to the game on this computer. No URLs, file
// names, model options, or command-line arguments come from generated text.
export function localArt(): Plugin {
  const dir = process.env.ANIMA_HOME || path.resolve(process.cwd(), '../.anima-local');
  const cli = path.join(dir, 'art-env', 'bin', 'mflux-generate-z-image');
  const weights = path.join(dir, 'z-image');
  let active = false;
  const mount = (server: { middlewares: Connect.Server }) => {
    server.middlewares.use('/__after-seven/draw', async (req, res) => {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Cache-Control', 'no-store');
      const end = (data: object, status = 200) => {
        if (res.destroyed) return;
        res.statusCode = status;
        res.end(JSON.stringify(data));
      };
      const host = req.headers.host || '';
      if (
        req.method !== 'POST' ||
        !req.headers['content-type']?.startsWith('application/json') ||
        !loopbacks.includes(req.socket.remoteAddress || '') ||
        !/^((127\.0\.0\.1)|localhost):\d+$/.test(host) ||
        req.headers.origin !== 'http://' + host
      )
        return end({}, 403);
      if (active) return end({ error: '本机正在绘图，请稍后再试。' });
      if (!existsSync(cli) || !existsSync(path.join(weights, 'vae/0.safetensors')))
        return end({ error: '未找到本机绘图引擎，可在设置中更换绘图服务，或上传立绘。' });
      let temporary = '';
      active = true;
      try {
        let raw = '';
        req.setEncoding('utf8');
        for await (const bytes of req) {
          raw += bytes;
          if (raw.length > 10000) return end({}, 413);
        }
        const { kind, prompt } = JSON.parse(raw);
        const size = sizes.get(kind);
        if (!size || typeof prompt !== 'string' || !prompt.trim() || prompt.length > 3000)
          return end({}, 400);
        temporary = await mkdtemp(path.join(tmpdir(), 'after-seven-'));
        const input = path.join(temporary, 'prompt.txt');
        const output = path.join(temporary, 'image.png');
        await writeFile(input, prompt, { mode: 0o600 });
        if (res.destroyed) return;
        const { AIMON_API_KEY: unused, ...inferenceEnv } = process.env;
        const child = spawn(
          cli,
          [
            '--model',
            weights,
            '--base-model',
            'z-image-turbo',
            '--prompt-file',
            input,
            '--width',
            String(size[0]),
            '--height',
            String(size[1]),
            '--steps',
            '9',
            '--no-exif',
            '--output',
            output,
          ],
          {
            env: {
              ...inferenceEnv,
              HF_HUB_OFFLINE: '1',
              HF_HUB_DISABLE_TELEMETRY: '1',
              TRANSFORMERS_OFFLINE: '1',
            },
            cwd: temporary,
            stdio: 'ignore',
            timeout: 270000,
          }
        );
        const abort = () => child.kill();
        res.once('close', abort);
        const code = await new Promise<number | null>((resolve, reject) => {
          child.once('error', reject);
          child.once('close', resolve);
        });
        res.off('close', abort);
        if (res.destroyed) return;
        if (code !== 0) throw new Error('Generation failed');
        const image = await readFile(output);
        end({ image: image.toString('base64') });
      } catch {
        end({ error: '本机绘图失败。请检查权重、可用内存和推理环境。' });
      } finally {
        if (temporary) await rm(temporary, { recursive: true, force: true }).catch(() => {});
        active = false;
      }
    });
  };
  return { name: 'after-seven-local-art', configureServer: mount, configurePreviewServer: mount };
}
