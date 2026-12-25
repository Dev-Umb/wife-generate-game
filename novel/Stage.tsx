import React, { useEffect, useRef, useState } from 'react';
import { builtInPortrait, paper } from '../services/illustration.ts';
import type { Emotion } from '../story/types.ts';

/** Only the camera/card moves. Keep the artwork intact. */
function useCutout(src: string) {
  const [transparent, found] = useState('');
  useEffect(() => {
    if (!src.startsWith('data:image/png') && !src.startsWith('data:image/webp')) return;
    const image = new Image();
    let active = true;
    image.onload = () => {
      if (!active) return;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 12;
      const ctx = canvas.getContext('2d');
      ctx?.drawImage(image, 0, 0, 12, 12);
      const pixels = ctx?.getImageData(0, 0, 12, 12).data;
      let clear = 0;
      if (pixels) for (let i = 3; i < pixels.length; i += 4) if (pixels[i] < 96) clear++;
      if (clear >= 8) found(src);
    };
    image.src = src;
    return () => {
      active = false;
      image.onload = null;
    };
  }, [src]);
  return builtInPortrait(src) || transparent === src;
}
interface Props {
  background?: string;
  illustration?: boolean;
  portrait?: string;
  name?: string;
  mood?: Emotion;
  period?: number;
  home?: boolean;
  motion: boolean;
  click?: () => void;
  remote?: boolean;
}
export function Stage({
  background,
  illustration,
  portrait = '',
  name,
  mood = 'calm',
  period = 3,
  home,
  motion,
  click,
  remote,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  const cutout = useCutout(portrait);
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
      <img className="land" key={background || paper} alt="" src={background || paper} />
      <div className="light" />
      {portrait && !remote && (
        <div className={'hero ' + (cutout ? 'cutout' : 'cameo')}>
          <img src={portrait} alt={name || ''} draggable={false} />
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
