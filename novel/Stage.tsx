import React, { useEffect, useRef, useState } from 'react';
import { builtInPortrait, paper } from '../services/illustration.ts';
import type { Emotion, Puppet } from '../story/types.ts';
import { LivePortrait } from './Puppet.tsx';

import { useGame } from './ui.tsx';
import { hasAlpha, paperMask } from './matte.ts';

/** The stage may mask plain paper or a key colour at display time. Keep the file,
 * its alpha, its aspect ratio and its data in the archive untouched. */
export function useCutout(src: string) {
  const { isolate } = useGame();
  const [visual, show] = useState<{ src: string; mask?: string }>();
  useEffect(() => {
    show(undefined);
    if (!/^data:image\/(?:png|webp|jpeg);/i.test(src)) return;
    const image = new Image();
    let active = true,
      url: string | undefined;
    image.onload = () => {
      if (!active) return;
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      const ratio = Math.min(1, 1536 / Math.max(image.naturalHeight, image.naturalWidth));
      const width = (canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio)));
      const height = (canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio)));
      ctx.drawImage(image, 0, 0, width, height);
      const frame = ctx.getImageData(0, 0, width, height);
      if (hasAlpha(frame.data)) {
        show({ src });
        return;
      }
      if (!isolate || image.naturalWidth > image.naturalHeight * 1.15) return;
      const alpha = paperMask(frame.data, width, height);
      if (!alpha) return;
      frame.data.fill(255);
      for (let i = 0; i < alpha.length; i++) frame.data[i * 4 + 3] = alpha[i];
      ctx.putImageData(frame, 0, 0);
      canvas.toBlob((blob) => {
        if (!active || !blob) return;
        url = URL.createObjectURL(blob);
        show({ src, mask: url });
      });
    };
    image.src = src;
    return () => {
      active = false;
      image.onload = null;
      if (url) URL.revokeObjectURL(url);
    };
  }, [src, isolate]);
  const current = visual?.src === src && (!visual.mask || isolate) ? visual : undefined;
  return { cutout: builtInPortrait(src) || !!current, mask: current?.mask };
}
interface Props {
  background?: string;
  brightness?: number;
  illustration?: boolean;
  portrait?: string;
  name?: string;
  mood?: Emotion;
  period?: number;
  home?: boolean;
  motion: boolean;
  click?: () => void;
  remote?: boolean;
  puppet?: Puppet;
  line?: string;
}
export function Stage({
  background,
  brightness,
  illustration,
  portrait = '',
  name,
  mood = 'calm',
  period = 3,
  home,
  motion,
  click,
  remote,
  puppet,
  line,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  const { cutout, mask } = useCutout(portrait);
  useEffect(() => {
    const stage = ref.current;
    if (!motion || !stage) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    function reset() {
      stage?.style.removeProperty('--x');
      stage?.style.removeProperty('--y');
      stage?.removeAttribute('data-dragging');
      drag.current = null;
    }
    const move = (e: PointerEvent) => {
      if (reduced.matches) return;
      const start = drag.current;
      if (start && e.pointerId === start.id && e.pointerType !== 'mouse') {
        const dx = e.clientX - start.x,
          dy = e.clientY - start.y;
        if (!start.moved && Math.hypot(dx, dy) < 9) return;
        start.moved = true;
        stage.dataset.dragging = 'true';
        const limit = (value: number) => String(Math.min(0.86, Math.max(-0.86, value)));
        stage.style.setProperty('--x', limit((dx * 2) / innerWidth));
        stage.style.setProperty('--y', limit((dy * 2) / innerHeight));
      } else if (e.pointerType === 'mouse') {
        stage.style.setProperty('--x', String(e.clientX / innerWidth - 0.5));
        stage.style.setProperty('--y', String(e.clientY / innerHeight - 0.5));
      }
    };
    window.addEventListener('pointermove', move);
    reduced.addEventListener('change', reset);
    return () => {
      window.removeEventListener('pointermove', move);
      reduced.removeEventListener('change', reset);
      reset();
    };
  }, [motion]);
  const release = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (drag.current?.id !== e.pointerId) return;
    // A following compatibility click is a tap only if we never dragged.
    drag.current.id = -1;
    ref.current?.style.removeProperty('--x');
    ref.current?.style.removeProperty('--y');
    ref.current?.removeAttribute('data-dragging');
  };
  return (
    <div
      ref={ref}
      className={[
        'stage',
        home ? 'jacket' : 'story-stage',
        illustration ? 'illustrated' : '',
        'clock-' + period,
        'feel-' + mood,
        remote ? 'remote' : '',
        motion ? 'moving' : '',
      ].join(' ')}
    >
      <img
        className="land"
        style={brightness ? { filter: 'brightness(' + brightness + ')' } : undefined}
        key={background || paper}
        alt=""
        src={background || paper}
      />
      <div className="light" />
      {portrait && !remote && (
        <div className={'hero ' + (puppet || cutout ? 'cutout' : 'cameo')}>
          <img
            src={portrait}
            alt={name || ''}
            draggable={false}
            style={
              mask
                ? {
                    mask: `url("${mask}") center / contain no-repeat`,
                    WebkitMask: `url("${mask}") center / contain no-repeat`,
                  }
                : undefined
            }
          />
          {puppet && <LivePortrait puppet={puppet} mood={mood} line={line} motion={motion} />}
          {click && (
            <button
              aria-label="与角色互动"
              title="与角色互动"
              onPointerDown={(e) => {
                if (!e.isPrimary) return;
                drag.current = null;
                if (
                  !motion ||
                  e.pointerType === 'mouse' ||
                  matchMedia('(prefers-reduced-motion: reduce)').matches
                )
                  return;
                drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
                if (e.currentTarget.hasPointerCapture(e.pointerId)) return;
                if (e.isTrusted) e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerUp={release}
              onPointerCancel={release}
              onClick={(e) => {
                const moved = drag.current?.moved;
                drag.current = null;
                if (!moved || e.detail === 0) click();
              }}
            />
          )}
        </div>
      )}
      <div className="shade" />
    </div>
  );
}
