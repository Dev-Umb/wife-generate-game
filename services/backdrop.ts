import { timeOf, times, type Save } from '../story/types.ts';

export const placeKey = (name: string, period?: number) =>
  'place:' + name + (period === undefined ? '' : '@' + timeOf(period));

/** Match whole keys; a place can contain punctuation including '@'. */
export function placeFrames(frames: Save['frames'], places: Iterable<string>) {
  const keep: Save['frames'] = {};
  for (const name of places) {
    for (const key of [placeKey(name), ...times.map((_, p) => placeKey(name, p))]) {
      if (frames[key]) keep[key] = frames[key];
    }
  }
  return keep;
}

type Backdrop = {
  image: string;
  source: 'exact' | 'legacy' | 'borrowed' | 'general';
  period?: number;
  brightness?: number;
};

export function backdrop(s: Pick<Save, 'frames' | 'background'>, name: string, period: number): Backdrop {
  const at = (p?: number) => s.frames[placeKey(name, p)];
  const exact = at(period);
  if (exact) return { image: exact, source: 'exact', period };
  const legacy = at();
  if (legacy) return { image: legacy, source: 'legacy' };
  // Prefer an adjacent period. Brighten a borrowed night painting at dawn,
  // but never wash out a painting that already has its own correct light.
  const near = times
    .map((_, p) => p)
    .filter((p) => at(p))
    .sort((a, b) => Math.abs(a - period) - Math.abs(b - period))[0];
  if (near === undefined) return { image: s.background, source: 'general' };
  const light = [1, 1.1, 1.06, 0.95, 0.82, 0.72];
  const brightness = Math.max(0.82, Math.min(1.15, light[period] / light[near]));
  return { image: at(near), source: 'borrowed', period: near, brightness };
}
