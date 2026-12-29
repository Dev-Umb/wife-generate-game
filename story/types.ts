/** Persisted domain types. Model secrets and uncommitted drafts never enter a Save. */
export const references = ['她', '他', '它', '姓名'] as const;
export interface Seed {
  reference?: '' | (typeof references)[number];
  player: string;
  playerRole: string;
  /** Optional visual reference. Never part of a text model's seed. */
  playerLook?: string;
  name: string;
  race: string;
  job: string;
  persona: string;
  interests?: string;
  appearance: string;
  style: string;
  world: string;
  rules: string;
  premise: string;
  desire: string;
  relation: string;
  tone: string;
  limits: string;
  places: string;
  cast: string;
  start: string;
  startTime?: string;
}

export interface Book {
  title: string;
  name: string;
  identity: string;
  voice: string;
  interests?: string;
  look: string;
  past: string;
  world: string;
  law: string;
  premise: string;
  goal: string;
  conflict: string;
  secret: string;
  relation: string;
  places: string[];
  cast: string[];
  first: string;
  startTime?: string;
}

export type Kind =
  | 'begin'
  | 'talk'
  | 'move'
  | 'leave'
  | 'meet'
  | 'act'
  | 'quiet'
  | 'advance'
  | 'resolve'
  | 'continue'
  | 'use'
  | 'divert';

export interface Command {
  id: string;
  kind: Kind;
  text: string;
  /** Only explicit navigation may relocate the player. */
  destination?: string;
  /** The player has chosen to follow the character's morning itinerary. */
  follow?: boolean;
  itemId?: string;
  /** Explicitly follow this public clue at its location. Not a possession. */
  lead?: string;
  /** A quoted shared turn, resolved from this branch at the time of speaking. */
  replyTo?: string;
  /** Explicitly start a private action, even if the pair were together. */
  alone?: boolean;
  /** The caller has separated a sent message from the player's own actions. */
  delivered?: boolean;
}

export type Emotion = 'calm' | 'glad' | 'pensive' | 'surprised' | 'firm' | 'shy';
export type Expressions = Partial<Record<Emotion, string>>;
export type GoalStatus = 'open' | 'advanced' | 'achieved' | 'released' | 'deferred';
/** Source excerpts only. Either this turn's offer and response or the
 * previous companion line followed by this turn's player answer. */
export type MeetingProof = {
  proposer: 'player' | 'character';
  day: string;
  period: string;
  place: string;
  offer: string;
  answer: string;
};
export interface Scene {
  title: string;
  action: string;
  /** Only a present, directly addressed cast member can speak here. */
  guest?: { name: string; line: string };
  line: string;
  change: string;
  mood: Emotion;
  options: string[];
  cues: string[];
  anchors?: string[];
  goalStatus?: GoalStatus;
  goalProof?: string;
  resumed?: true;
  resumeProof?: string;
  resumeFrom?: string;
  /** Earlier visible scenes supporting this attempt. The proof itself
   * still has to be a verbatim sentence from the final action. */
  goalSources?: string[];
  meeting?: MeetingProof;
  /** The independent reader chooses a visible sentence, never a synopsis. */
  pivot?: { kind: 'step' | 'setback' | 'choice'; quote: string };
  /** An index into this exact action. Never a free-form rewritten fact. */
  observation?: { subject: string; state: 'gone' | 'here' | 'packed' | 'placed' | 'changed'; quote: string };
  next: string;
  item: string;
  discovery: string;
  bond: 'closer' | 'apart' | 'steady';
}

export interface Reflection {
  summary: string;
  cues: string[];
  consequence?: string;
  /** Scene direction only. Never evidence that a wish was granted. */
  aftermath?: boolean;
  inspiredBy?: string;
  // Offstage events are private. Only a deliberately shared scene is player-facing.
  personal: string;
  index: string;
  keys: string[];
  intent: string;
  friction: string;
  pressure: string;
  evidence?: string;
  stance?: string;
  nextTime?: string;
  nextPlace?: string;
}

export interface Chapter {
  week: number;
  title: string;
  outcome: string;
  after: string;
  echo: string;
  nextGoal: string;
  nextTitle: string;
  nextConflict?: string;
  conflictSource?: { id: string; quote: string };
  bond?: { text: string; source: string[] };
}

export interface Turn {
  id: string;
  kind: Kind;
  day: number;
  period: number;
  location: string;
  remote: boolean;
  text: string;
  scene: Scene;
  recalled: string[];
  replyTo?: string;
  /** IDs, routes and counts only. No hidden text or serialized prompt. */
  context?: {
    via: Record<string, 'local' | 'index' | 'place' | 'source'>;
    window?: { input: number; reserved: number; dropped: number; recent: number; compacted: boolean };
  };
  at: number;
  model: string;
  attempts: number;
  /** Only changing scalar state is captured. Plans once per day, goals once
   * per chapter. Images, scenes and diary bodies are never duplicated. */
  checkpoint?: { score: number; plan?: Save['plan']; criterion?: Save['criterion'] };
}

export type Owner = 'shared' | 'character' | 'about' | 'player';
export interface Episode {
  id: string;
  owner: Owner;
  day: number;
  title: string;
  cues: string[];
  /** Store either references to real turns or the original standalone text. */
  source: string[];
  /** One witnessed turn that changed tomorrow's possibilities. */
  consequence?: string;
  /** Scene direction only. Never evidence that a wish was granted. */
  aftermath?: boolean;
  /** Prior episode used to write this private entry, never a public source. */
  inspiredBy?: string;
  body?: string;
  notedAt?: string;
  impression?: { source: string; quote: string; idea: string };
  pinned?: boolean;
  suppressed?: boolean;
  supersededBy?: string;
}
export interface Thread {
  id: string;
  manual?: boolean;
  text: string;
  day: number;
  source: string;
  kind?: 'private' | 'share';
  state: 'open' | 'resolved' | 'cancelled';
  resolution?: string;
  changes?: { at: string; state: Thread['state']; resolution?: string }[];
}

/** A field guide describes possibilities. It grants neither inventory nor
 * memories. Those still require a visible, committed turn. */
export interface Landmark {
  place: string;
  event: string;
  cause: string;
  object: string;
  provenance: string;
  use: string;
  action?: string;
  resident?: string;
}
export interface Atlas {
  layout: number;
  spots: Landmark[];
}
export interface Puppet {
  runtime: string;
  bundle: string;
  layers: number;
  parameters: number;
}
export interface Edition {
  atlas: Atlas;
  map?: string;
  objects?: string[];
  prologue?: string;
}
export interface Save {
  /** A single portrait upgrade also works on editions predating world cards. */
  puppet?: Puppet;
  version: 1;
  id: string;
  revision: number;
  updated: number;
  parent?: string;
  seed: Seed;
  book: Book;
  edition?: Edition;
  day: number;
  period: number;
  remote: boolean;
  location: string;
  places: string[];
  goal: string;
  criterion?: { goal: string; necessary: string; insufficient: string };
  /** Today's private goal and obstacle. Never presented as an accomplished fact. */
  plan: { intent: string; friction: string; pressure: string };
  turns: Turn[];
  episodes: Episode[];
  chapters: Chapter[];
  items: { id: string; label: string; day: number; image?: string }[];
  threads: Thread[];
  score: number;
  portrait: string;
  faces?: Expressions;
  background: string;
  frames: Record<string, string>;
  /** Imported legacy secrets the player has already seen. */
  known: string[];
}

export interface TextConfig {
  provider: 'llama' | 'openai' | 'gemini' | 'aimon';
  director?: string;
  base: string;
  model: string;
  key: string;
}
export interface ArtConfig {
  provider: 'gemini' | 'openai' | 'gradio' | 'aimon';
  base: string;
  model: string;
  key: string;
  size: '1K' | '2K' | '4K';
}

export type Progress = (label: string) => void;
export const weekOf = (day: number) => Math.floor((day - 1) / 7) + 1;
export const dayOf = (day: number) => ((day - 1) % 7) + 1;
export const isClosed = (s: Save) => s.chapters.length >= weekOf(s.day);
export const times = ['清晨', '午前', '午后', '薄暮', '夜晚', '深夜'];
export const timeOf = (p: number) => times[Math.min(p, times.length - 1)];
export const lastTurn = (s: Save) => s.turns[s.turns.length - 1];
export const newId = () => crypto.randomUUID();
export const command = (kind: Kind, text = ''): Command => ({ id: newId(), kind, text });
export const emptySeed = (): Seed => ({
  player: '',
  playerRole: '',
  name: '',
  race: '',
  job: '',
  persona: '',
  interests: '',
  appearance: '',
  style: '',
  world: '',
  rules: '',
  premise: '',
  desire: '',
  relation: '',
  tone: '',
  limits: '',
  places: '',
  cast: '',
  start: '',
});

export function newSave(seed: Seed, book: Book, portrait = '', background = ''): Save {
  return {
    version: 1,
    id: newId(),
    revision: 0,
    updated: Date.now(),
    seed,
    book,
    day: 1,
    period: Math.max(0, times.indexOf(book.startTime || '')),
    location: book.places[0],
    places: [...book.places],
    goal: book.goal,
    remote: false,
    plan: { intent: book.first, friction: book.conflict, pressure: '' },
    turns: [],
    episodes: book.secret
      ? [
          {
            id: 'origin',
            owner: 'character',
            day: 0,
            title: '相遇前的一件私事',
            cues: [book.name, book.identity],
            body: book.secret,
            source: [],
          },
        ]
      : [],
    chapters: [],
    items: [],
    threads: [],
    score: 40,
    portrait,
    background,
    frames: {},
    known: [],
  };
}
