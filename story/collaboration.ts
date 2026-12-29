import type { TextConfig } from './types.ts';

/** Public Aimon aliases only. A game-specific server credential may be
 * used for these two models and never for an arbitrary catalogue entry. */
export const writer = 'gemini-4-neon';
export const director = 'claude-opus-5-6';
export const banana = 'gemini-nano-banana-3';
export const gameArt = (model: unknown) => model === 'gpt-image' || model === banana;
export const together: TextConfig = { provider: 'aimon', base: '', model: writer, director, key: '' };

// Classify work by what it produces. All reader-facing dialogue, prose,
// character notes, letters, coda and options stay with the writer.
const editorial = new Set([
  'world_cards',
  'world',
  'premise',
  'criterion',
  'decision',
  'itinerary',
  'new_goal',
  'sequel_review',
  'fulfillment',
  'reflect',
  'recall',
  'verify_memory',
  'limits',
  'permission',
  'permit',
  'invitation',
  'usage',
  'review',
  'scene_index',
  'outcome',
  'sequence',
  'wish',
  'same_event',
  'turning_point',
  'arrival',
  'travel',
  'object',
  'departed_object',
  'director_hello',
]);
export function assignedModel(config: TextConfig, task: string) {
  return config.provider === 'aimon' && config.director && editorial.has(task)
    ? config.director
    : config.model;
}
export function writingTeam(config: TextConfig) {
  return config.provider === 'aimon' && config.director === director && config.model === writer;
}
