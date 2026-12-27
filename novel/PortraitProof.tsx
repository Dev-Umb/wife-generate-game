import React from 'react';
import { useCutout } from './Stage.tsx';

/** Same mask as the reader. The original data URL always remains the
 * download, the file adopted into the save, and the next reference. */
export function PortraitProof({ src, alt }: { src: string; alt: string }) {
  const { cutout, mask } = useCutout(src);
  return (
    <div className={'portrait-proof' + (mask ? ' compare-mask' : '')}>
      <figure>
        <img src={src} alt={alt} />
        <figcaption>{mask ? '原图' : cutout ? '原图透明 · 直接使用' : '保留原图 · 肖像卡'}</figcaption>
      </figure>
      {mask && (
        <figure>
          <img
            src={src}
            alt="去底预览"
            style={{
              mask: 'url("' + mask + '") center / contain no-repeat',
              WebkitMask: 'url("' + mask + '") center / contain no-repeat',
            }}
          />
          <figcaption>舞台去底预览</figcaption>
        </figure>
      )}
    </div>
  );
}
