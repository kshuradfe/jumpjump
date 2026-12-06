/** Player progress kept in this browser: point bank, best score, unlocked and selected characters. */
export interface Progress {
  bank: number;
  best: number;
  owned: string[];
  selected: string;
}

const KEY = 'xuli-progress-v1';
const DEFAULT: Progress = { bank: 0, best: 0, owned: ['doudou'], selected: 'doudou' };

export function loadProgress(): Progress {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<Progress>;
      const owned = Array.isArray(p.owned) ? p.owned.filter((x): x is string => typeof x === 'string') : [];
      if (!owned.includes('doudou')) owned.unshift('doudou');
      const selected = typeof p.selected === 'string' && owned.includes(p.selected) ? p.selected : 'doudou';
      return { bank: Math.max(0, Number(p.bank) || 0), best: Math.max(0, Number(p.best) || 0), owned, selected };
    }
    // carry over the best score from the single-file version
    const oldBest = Number(localStorage.getItem('xuli-best')) || 0;
    return { ...DEFAULT, best: oldBest };
  } catch {
    return { ...DEFAULT };
  }
}

export function saveProgress(p: Progress) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* storage unavailable: progress lasts for this visit only */
  }
}
