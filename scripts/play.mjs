/** Local play server. Starting it never downloads a model or invokes a hosted provider. */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

const root = fileURLToPath(new URL('../', import.meta.url));
const home = process.env.ANIMA_HOME || path.resolve(root, '../.anima-local');
const server = process.env.LLAMA_SERVER || path.join(home, 'llama-b13702', 'llama-server');
const weights = process.env.ANIMA_GGUF || path.join(home, 'Qwen3.6-35B-A3B-UD-Q3_K_XL.gguf');
const alias = process.env.ANIMA_MODEL || 'qwen3.6-35b-a3b';
const {
  AIMON_API_KEY: unused,
  AIMON_IMAGE_API_KEY: unusedArt,
  AIMON_STORY_API_KEY: storyKey,
  ...inferenceEnv
} = process.env;
const local = process.argv.includes('--local');
// Check only whether this machine is configured. Never request the secret
// when launching, reading a sample, reopening a save or building the app.
const team =
  !local &&
  (Boolean(storyKey?.trim()) ||
    (process.platform === 'darwin' &&
      spawnSync(
        '/usr/bin/security',
        ['find-generic-password', '-s', 'ink.umb.aimon.after-seven.story', '-a', 'after-seven'],
        { stdio: 'ignore', timeout: 4000 }
      ).status === 0));
let child,
  web,
  closing = false;
function close(code) {
  if (closing) return;
  closing = true;
  child?.kill('SIGTERM');
  web?.kill('SIGTERM');
  process.exitCode = code;
}
for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, () => close(0));
async function ready() {
  try {
    const r = await fetch('http://127.0.0.1:8790/v1/models', {
      signal: AbortSignal.timeout(1500),
      redirect: 'error',
    });
    return r.ok && (await r.json()).data?.some((m) => m.id === alias);
  } catch {
    return false;
  }
}
function start(cmd, args, options = {}, onExit = (code) => close(code || 0)) {
  const proc = spawn(cmd, args, { cwd: root, stdio: 'inherit', ...options });
  proc.once('error', (err) => {
    console.error('启动失败', err.message);
    close(1);
  });
  proc.once('exit', onExit);
  return proc;
}
if (team) console.log('Aimon · Opus 5.6 导演 / Gemini Neon 写作。不启动本机模型。');
else if (await ready()) console.log('已连接本机模型。');
else if (existsSync(server) && existsSync(weights)) {
  console.log('正在加载本机语言模型…');
  child = start(
    server,
    [
      '-m',
      weights,
      '-a',
      alias,
      '--port',
      '8790',
      '--host',
      '127.0.0.1',
      '--cors-origins',
      'http://127.0.0.1:3000,http://localhost:3000,http://127.0.0.1:4173,http://localhost:4173',
      '--no-webui',
      '-c',
      '16384',
      '-np',
      '1',
      '-ngl',
      '99',
      '--jinja',
      '--reasoning',
      'off',
      '--sleep-idle-seconds',
      '180',
      '--cache-ram',
      '256',
      '--log-disable',
    ],
    { env: inferenceEnv }
  );
  let up = false;
  for (let i = 0; i < 180 && !closing; i++) {
    if (await ready()) {
      up = true;
      break;
    }
    await wait(500);
  }
  if (!up && !closing) {
    console.error('本机模型启动超时。可运行 npm run dev 后手动配置服务。');
    close(1);
  }
} else console.warn('未找到本机权重。在游戏设置中选择已运行的语言模型。');
// A long generation can outlive the dev server's HMR websocket (e.g. laptop
// sleep). A frozen build won't reload the page midway through a scene. Keep
// it separate from dist, which developers and browser tests can rebuild.
if (!closing) {
  const vite = path.join(root, 'node_modules/vite/bin/vite.js');
  const out = ['--outDir', 'node_modules/.cache/after-seven/play'];
  console.log('正在准备本次游玩的页面…');
  web = start(
    process.execPath,
    [vite, 'build', ...out, '--logLevel', 'error'],
    { env: { ...inferenceEnv, VITE_AFTER_SEVEN_STORY: team ? 'team' : local ? 'local' : '' } },
    (code) => {
      if (closing) return;
      if (code !== 0) return close(code || 1);
      web = start(process.execPath, [
        vite,
        'preview',
        ...out,
        '--host',
        '127.0.0.1',
        '--port',
        '3000',
        '--strictPort',
      ]);
    }
  );
}
