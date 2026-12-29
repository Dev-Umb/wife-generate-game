import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const version = '4.1.4';
const sha256 = 'c41bd8328170d750f689d28c7d67123036dbbaac083dc8bef1fae74d541e5c1b';
const name = `PSD2Live-${version}-headless.jar`;
const url = `https://github.com/tsunehimatoi/psd2live/releases/download/v${version}/${name}`;
export const root = resolve(process.env.ANIMA_HOME || '../.anima-local');
export const jar = resolve(root, name);
export function java() {
  const osx = [
    '/opt/homebrew/opt/openjdk@26/bin/java',
    '/opt/homebrew/opt/openjdk/bin/java',
    '/opt/homebrew/opt/openjdk@25/bin/java',
  ];
  return (
    process.env.P2L_JAVA ||
    (process.env.JAVA_HOME && resolve(process.env.JAVA_HOME, 'bin/java')) ||
    osx.find((p) => existsSync(p)) ||
    'java'
  );
}

function verify(data) {
  if (createHash('sha256').update(data).digest('hex') !== sha256)
    throw new Error('PSD2Live 文件校验失败，请重新安装。');
  return data;
}
export async function verified() {
  return verify(await readFile(jar));
}
async function download() {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(180_000) });
    if (!response.ok) throw new Error('下载失败');
    return verify(Buffer.from(await response.arrayBuffer()));
  } catch {
    // GitHub CLI can access release assets on networks where the release CDN is unreliable.
    return new Promise((ok, fail) => {
      const child = spawn(
        'gh',
        [
          'api',
          '-H',
          'Accept: application/octet-stream',
          'repos/tsunehimatoi/psd2live/releases/assets/952718413',
        ],
        { stdio: ['ignore', 'pipe', 'ignore'], timeout: 180000 }
      );
      const parts = [];
      child.stdout.on('data', (b) => parts.push(b));
      child.on('error', fail);
      child.on('close', (code) => (code === 0 ? ok(Buffer.concat(parts)) : fail(new Error('下载失败'))));
    });
  }
}

async function install() {
  if (existsSync(jar)) await verified();
  else {
    const bytes = verify(process.argv[2] ? await readFile(resolve(process.argv[2])) : await download());
    await mkdir(dirname(jar), { recursive: true, mode: 0o700 });
    await writeFile(jar, bytes, { flag: 'wx', mode: 0o600 });
  }
  console.log(`PSD2Live ${version} 校验通过。请使用 Java 25 或更高版本。`);
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  install().catch(() => {
    console.error(`请从 ${url} 下载，运行 npm run live2d -- 文件路径。已存在的文件不会被覆盖。`);
    process.exitCode = 1;
  });
