import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { zipSync, unzipSync } from 'fflate';
import type { Connect } from 'vite';
import { jar, java, verified } from './tool.mjs';
import type { Parts } from './parts.ts';
import { localOrigin } from '../aimon.ts';

export class RigError extends Error {}
const missing =
  '尚未安装或校验通过 PSD2Live。请在游戏目录运行 npm run live2d，安装 Java 25 以上版本，再继续绑定。';
const failure = '立绘绑定未完成。请检查 Java 25 和 PSD2Live 后重试，已画好的拆件会保留。';
const runtime = 'io/github/psd2live/targets/web/';
let assets: Record<string, Uint8Array> | undefined;

// Only the pinned distribution supplies executable code. A save contains
// data, never a script URL. Runtime requests cannot read arbitrary JAR files.
export const serveRuntime: Connect.NextHandleFunction = async (req, res) => {
  const file = req.url?.slice(1);
  const host = req.headers.host || '';
  if (
    req.method !== 'GET' ||
    (file !== 'p2l.js' && file !== 'p2l_runtime.wasm') ||
    !localOrigin(host, 'http://' + host, req.socket.remoteAddress || '') ||
    (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')
  ) {
    res.statusCode = 403;
    res.end();
    return;
  }
  try {
    assets ??= unzipSync(await verified(), {
      filter: (f) => f.name === runtime + 'p2l.js' || f.name === runtime + 'p2l_runtime.wasm',
    });
    res.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : 'application/wasm');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.end(assets[runtime + file]);
  } catch {
    res.statusCode = 503;
    res.end();
  }
};

async function compile(dir: string, signal: AbortSignal) {
  const token = crypto.randomUUID();
  const proc = spawn(
    java(),
    [
      '-Xmx1024m',
      '-Djava.awt.headless=true',
      '-Duser.home=' + dir,
      '-jar',
      jar,
      'mcp',
      '--port',
      '0',
      '--store',
      join(dir, 'store'),
      '--shape',
      'flat',
      '--no-register-instance',
      '--parent-pid',
      String(process.pid),
      '--idle-timeout',
      '90',
      '--locale',
      'en',
    ],
    {
      cwd: dir,
      env: { PATH: process.env.PATH, HOME: dir, P2L_MCP_TOKEN: token },
      stdio: ['ignore', 'pipe', 'ignore'],
      signal,
    }
  );
  proc.on('error', () => {}); // abort, missing or incompatible JRE
  const closed = once(proc, 'close').catch(() => {});
  try {
    let endpoint = '',
      session = '',
      id = 0;
    for await (const line of createInterface({ input: proc.stdout })) {
      if (/^endpoint http:\/\/127\.0\.0\.1:\d+\/mcp$/.test(line)) {
        endpoint = line.slice(9);
        break;
      }
    }
    if (!endpoint) throw new RigError(failure);
    const send = async (method: string, params: object) => {
      const response = await fetch(endpoint, {
        method: 'POST',
        signal,
        redirect: 'error',
        headers: {
          Authorization: 'Bearer ' + token,
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          ...(session ? { 'Mcp-Session-Id': session } : {}),
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          method,
          id: method.startsWith('notifications/') ? undefined : ++id,
          params,
        }),
      });
      session = response.headers.get('mcp-session-id') || session;
      if (response.status === 202) return;
      const rpc = await response.json();
      if (!response.ok || rpc.error) throw new RigError(failure);
      return rpc.result;
    };
    const run = async (name: string, request: object) => {
      const argumentsForTool =
        name === 'workspace_inspect' || name === 'job_wait' ? { request } : { request, wait_ms: 30000 };
      const r = await send('tools/call', { name, arguments: argumentsForTool });
      const answer = r.structuredContent ?? JSON.parse(r.content[0].text);
      if (r.isError || !answer?.ok) throw new RigError(failure);
      return answer.data;
    };
    await send('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'after-seven', version: '1' },
    });
    await send('notifications/initialized', {});
    const step = async (name: string, args: object = {}) => {
      const { state, project_id } = await run('workspace_inspect', { scope: 'project' });
      let job = await run(name, { request_id: crypto.randomUUID(), state, project_id, ...args });
      while (job.id && job.terminal === false) job = await run('job_wait', { id: job.id, timeout_ms: 30000 });
      if (job.status && job.status !== 'completed') throw new RigError(failure);
    };
    await step('project_import_layout', { path: join(dir, 'character.json') });
    await step('rig_generate');
    await step('atlas_set_budget', { page_size: 1024, max_pages: 4, auto: true });
    for (const target of ['moc3', 'p2lrt'])
      await step('project_export_target', { target, output_directory: join(dir, target) });
  } finally {
    proc.kill();
    await closed;
  }
}

export async function bind(parts: Parts, abort: AbortSignal) {
  await verified().catch(() => {
    throw new RigError(missing);
  });
  const dir = await mkdtemp(join(tmpdir(), 'after-seven-rig-'));
  try {
    const layout = Buffer.from(JSON.stringify(parts.layout, null, 2));
    await mkdir(join(dir, 'parts'));
    for (const [file, bytes] of Object.entries(parts.files)) await writeFile(join(dir, file), bytes);
    await writeFile(join(dir, 'character.json'), layout);
    await compile(dir, AbortSignal.any([abort, AbortSignal.timeout(100000)]));
    abort.throwIfAborted();
    const out = join(dir, 'moc3');
    const report = JSON.parse(await readFile(join(out, 'character.moc3.report.json'), 'utf8'));
    const files: Record<string, Uint8Array> = {
      ...parts.files,
      'character.json': layout,
      'portrait.png': parts.portrait,
    };
    for (const path of report.files) {
      if (!/^character\.(?:[a-z0-9_.]+|[0-9]+\/texture_\d+\.png)$/i.test(path)) throw new RigError(failure);
      files[path] = await readFile(join(out, path));
    }
    const model = JSON.parse(Buffer.from(files['character.model3.json']).toString());
    const cdi = JSON.parse(Buffer.from(files['character.cdi3.json']).toString());
    const ids = cdi.Parameters.map((p: { Id: string }) => p.Id);
    const web = await readFile(join(dir, 'p2lrt', 'character.p2lrt'));
    if (
      web.subarray(0, 5).toString() !== 'P2LRT' ||
      web.length > 9_000_000 ||
      Buffer.from(files['character.moc3']).subarray(0, 4).toString() !== 'MOC3' ||
      !model.FileReferences.Textures?.length ||
      !model.FileReferences.Textures.every((t: string) => Object.hasOwn(files, t)) ||
      !['ParamAngleX', 'ParamEyeLOpen', 'ParamEyeROpen', 'ParamMouthOpenY'].every((n) => ids.includes(n))
    )
      throw new RigError(failure);
    const packed = Buffer.from(zipSync(files, { level: 3 }));
    if (packed.length > 12_000_000) throw new RigError(failure);
    return {
      runtime: web.toString('base64'),
      bundle: packed.toString('base64'),
      layers: parts.layout.layers.length,
      parameters: ids.length,
    };
  } catch (err) {
    abort.throwIfAborted();
    if (err instanceof RigError) throw err;
    throw new RigError(failure);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
