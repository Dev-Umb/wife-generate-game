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
  const cutout = useCutout(portrait);
  useEffect(() => {
    if (!motion || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const move = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      ref.current?.style.setProperty('--x', String(e.clientX / innerWidth - 0.5));
      ref.current?.style.setProperty('--y', String(e.clientY / innerHeight - 0.5));
    };
    window.addEventListener('pointermove', move);
    return () => window.removeEventListener('pointermove', move);
  }, [motion]);
  return (
    <div
      ref={ref}
      className={[
        'stage',
        home ? 'jacket' : 'story-stage',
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
          {click && <button aria-label="与角色互动" title="与角色互动" onClick={click} />}
        </div>
      )}
      <div className="shade" />
    </div>
  );
}
