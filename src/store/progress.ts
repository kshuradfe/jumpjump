/** Best result of one puzzle level. */
export interface PuzzleRecord {
  cleared: boolean;
  /** star sand ever collected, by index */
  stars: boolean[];
  /** fastest clear in seconds (0 = none yet) */
  best: number;
}

/** Player progress kept in this browser: point bank, best score, unlocked and selected characters, puzzle levels. */
export interface Progress {
  bank: number;
  best: number;
  owned: string[];
  selected: string;
  puzzle: Record<string, PuzzleRecord>;
}

const KEY = 'xuli-progress-v1';
const DEFAULT: Progress = { bank: 0, best: 0, owned: ['doudou'], selected: 'doudou', puzzle: {} };

function readPuzzle(v: unknown): Record<string, PuzzleRecord> {
  const out: Record<string, PuzzleRecord> = {};
  if (!v || typeof v !== 'object') return out;
  for (const [id, r] of Object.entries(v as Record<string, Partial<PuzzleRecord>>)) {
    if (!r || typeof r !== 'object') continue;
    out[id] = {
      cleared: !!r.cleared,
      stars: Array.isArray(r.stars) ? r.stars.map(Boolean) : [],
      best: Math.max(0, Number(r.best) || 0),
    };
  }
  return out;
}

export function loadProgress(): Progress {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<Progress>;
      const owned = Array.isArray(p.owned) ? p.owned.filter((x): x is string => typeof x === 'string') : [];
      if (!owned.includes('doudou')) owned.unshift('doudou');
      const selected = typeof p.selected === 'string' && owned.includes(p.selected) ? p.selected : 'doudou';
      return { bank: Math.max(0, Number(p.bank) || 0), best: Math.max(0, Number(p.best) || 0), owned, selected, puzzle: readPuzzle(p.puzzle) };
    }
    // carry over the best score from the single-file version
    const oldBest = Number(localStorage.getItem('xuli-best')) || 0;
    return { ...DEFAULT, puzzle: {}, best: oldBest };
  } catch {
    return { ...DEFAULT, puzzle: {} };
  }
}

export function saveProgress(p: Progress) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* storage unavailable: progress lasts for this visit only */
  }
}

/** First clear of a puzzle level pays this many points; each newly found star sand pays STAR_REWARD. */
export const CLEAR_REWARD = 100;
export const STAR_REWARD = 30;

export interface PuzzleReward {
  firstClear: boolean;
  newStars: number;
  points: number;
  newBest: boolean;
}

/** Merge a finished puzzle run into the progress and work out what it pays. */
export function applyPuzzle(p: Progress, id: string, stars: boolean[], time: number): { next: Progress; reward: PuzzleReward } {
  const old = p.puzzle[id] ?? { cleared: false, stars: [], best: 0 };
  const merged = stars.map((s, i) => s || !!old.stars[i]);
  const newStars = stars.filter((s, i) => s && !old.stars[i]).length;
  const firstClear = !old.cleared;
  const points = (firstClear ? CLEAR_REWARD : 0) + newStars * STAR_REWARD;
  const newBest = !old.best || time < old.best;
  const rec: PuzzleRecord = { cleared: true, stars: merged, best: newBest ? time : old.best };
  return { next: { ...p, bank: p.bank + points, puzzle: { ...p.puzzle, [id]: rec } }, reward: { firstClear, newStars, points, newBest } };
}
