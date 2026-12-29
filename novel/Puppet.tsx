import React, { useEffect, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import type { Puppet, Emotion, Save } from '../story/types.ts';

interface Player {
  expression: (id: string | null) => void;
  behaviors: (flags: number) => void;
  setParameter: (id: string, value: number) => void;
  lipSync: (level: number) => void;
  update: (seconds: number) => void;
  draw: () => void;
  dispose: () => void;
}
const expression: Record<Emotion, string | null> = {
  calm: null,
  glad: 'smile',
  pensive: 'sad',
  firm: 'angry',
  surprised: 'surprised',
  shy: 'shy',
};
const root = '/__after-seven/runtime/';
let modulePromise: Promise<WebAssembly.Module> | undefined;
function bytes(data: string) {
  return Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
}
export function puppetFor(s: Save, portrait: string) {
  return portrait && portrait === s.portrait ? s.puppet : undefined;
}
export function DownloadRig({ puppet }: { puppet: Puppet }) {
  const save = () => {
    const url = URL.createObjectURL(new Blob([bytes(puppet.bundle)], { type: 'application/zip' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'after-seven-live2d.zip';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 10000);
  };
  return (
    <button className="bare rig-download" onClick={save}>
      <Download />
      下载 Live2D 模型
    </button>
  );
}

async function mount(canvas: HTMLCanvasElement, data: string, signal: AbortSignal): Promise<Player> {
  const entry = root + 'p2l.js';
  const [api, mod] = await Promise.all([
    import(/* @vite-ignore */ entry),
    (modulePromise ??= WebAssembly.compileStreaming(
      fetch(root + 'p2l_runtime.wasm', { credentials: 'omit', redirect: 'error' })
    ).catch((e) => {
      modulePromise = undefined;
      throw e;
    })),
  ]);
  signal.throwIfAborted();
  const wasm = await WebAssembly.instantiate(mod, {});
  signal.throwIfAborted();
  return api.P2LPlayer.fromBytes(canvas, wasm.exports, bytes(data));
}
const clamp = (n: number) => Math.min(1, Math.max(-1, n));
export function LivePortrait({
  puppet,
  mood = 'calm',
  line = '',
  motion = true,
}: {
  puppet: Puppet;
  mood?: Emotion;
  line?: string;
  motion?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [available, set] = useState(false);
  const acting = useRef({ mood, line, start: 0 });
  useEffect(() => {
    acting.current = { mood, line, start: performance.now() };
  }, [line, mood]);
  useEffect(() => {
    const canvas = ref.current;
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    if (!canvas || !motion) return;
    const ctl = new AbortController();
    const signal = ctl.signal;
    let frame = 0,
      player: Player | undefined,
      exposed = true;
    let x = 0,
      y = 0,
      goalX = 0,
      goalY = 0,
      last = 0,
      lastMove = 0,
      pose: Emotion | undefined;
    const center = () => {
      goalX = 0;
      goalY = 0;
    };
    const point = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' && !e.buttons) return;
      const r = canvas.getBoundingClientRect();
      goalX = clamp((e.clientX - (r.left + r.width * 0.5)) / Math.max(200, r.width * 0.8));
      goalY = clamp((r.top + r.height * 0.22 - e.clientY) / Math.max(160, r.height * 0.54));
      lastMove = performance.now();
    };
    const update = (now: number) => {
      if (!player || signal.aborted || media.matches || !exposed || document.hidden) return;
      frame = requestAnimationFrame(update);
      if (now - last < 1000 / 45) return;
      const dt = Math.min(0.075, (now - last) * 0.001);
      last = now;
      if (now - lastMove > 3200) center();
      const { mood, line, start } = acting.current;
      const elapsed = now - start;
      if (pose !== mood) {
        pose = mood;
        player.expression(expression[mood] ?? null);
      }
      const smooth = 1 - Math.exp(-6 * dt);
      x += (goalX - x) * smooth;
      y += (goalY - y) * smooth;
      // One shared gaze target. The head follows less than the pupils.
      // Stay inside the range that preserves the far eye under yaw.
      player.setParameter('ParamAngleX', x * 10);
      player.setParameter('ParamAngleY', y * 6);
      player.setParameter('ParamAngleZ', -x * 2.8);
      player.setParameter('ParamBodyAngleX', x * 2.7);
      player.setParameter('ParamEyeBallX', x * 0.33);
      player.setParameter('ParamEyeBallY', y * 0.24);
      const syllable = line[Math.floor(elapsed / 145)];
      const level =
        !syllable || /[、，。？！……“”\s,.!?]/.test(syllable)
          ? 0
          : 0.13 + 0.45 * Math.sin(elapsed * 0.021) ** 2;
      player.lipSync(level);
      player.update(dt);
      player.draw();
    };
    const resume = () => {
      cancelAnimationFrame(frame);
      const visible = !!player && !media.matches && !document.hidden && exposed;
      set(visible);
      if (visible) update(performance.now());
    };
    const observe = new IntersectionObserver((entries) => {
      exposed = entries[0].isIntersecting;
      resume();
    });
    observe.observe(canvas);
    const load = () => {
      if (media.matches || player) return;
      void mount(canvas, puppet.runtime, signal)
        .then((p) => {
          if (signal.aborted) {
            p.dispose();
            return;
          }
          player = p;
          player.behaviors(3);
          resume();
        })
        .catch(() => {
          if (!signal.aborted) set(false);
        });
    };
    media.addEventListener(
      'change',
      () => {
        load();
        resume();
      },
      { signal }
    );
    window.addEventListener('pointermove', point, { signal, passive: true });
    window.addEventListener('pointerdown', point, { signal, passive: true });
    window.addEventListener(
      'pointerout',
      (e) => {
        if (!e.relatedTarget) center();
      },
      { signal }
    );
    canvas.addEventListener(
      'webglcontextlost',
      () => {
        set(false);
        cancelAnimationFrame(frame);
      },
      { signal }
    );
    document.addEventListener('visibilitychange', resume, { signal });
    load();
    return () => {
      ctl.abort();
      observe.disconnect();
      cancelAnimationFrame(frame);
      player?.dispose();
    };
  }, [motion, puppet.runtime]);
  return motion ? (
    <canvas ref={ref} aria-hidden="true" className="live-portrait" data-live={available} />
  ) : null;
}
