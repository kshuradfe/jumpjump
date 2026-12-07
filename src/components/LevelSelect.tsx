import { LEVELS } from '../puzzle/levels';
import type { Progress } from '../store/progress';
import { StarIcon } from './PuzzleHud';

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Puzzle level picker: one card per level, unfinished levels shown as coming soon. */
export function LevelSelect({ progress, onPlay, onClose }: { progress: Progress; onPlay(id: string): void; onClose(): void }) {
  return (
    <div className="levels">
      <div className="levels-card">
        <div className="shop-head">
          <button className="back" onClick={onClose}>‹ 返回</button>
          <div className="bank">积分<b>{progress.bank}</b></div>
        </div>
        <h2>谜境回廊</h2>
        <p className="levels-sub">转动建筑、穿过钟面门，找到通往终点的路。解谜模式中角色技能不生效。</p>
        <div className="level-list">
          {LEVELS.map((l) => {
            const rec = progress.puzzle[l.id];
            const open = !!l.load;
            return (
              <button
                key={l.id}
                className={'level' + (open ? '' : ' locked')}
                disabled={!open}
                onClick={() => onPlay(l.id)}
                aria-label={`第 ${l.num} 关 ${l.name}${open ? (rec?.cleared ? '，已通关' : '') : '，敬请期待'}`}
              >
                <span className="lv-num">{l.num}</span>
                <span className="lv-body">
                  <span className="lv-name">{l.name}{rec?.cleared && <em>已通关</em>}</span>
                  <span className="lv-story">{open ? l.story : `敬请期待 · ${l.teaser}`}</span>
                  {open && (
                    <span className="lv-meta">
                      {[0, 1, 2].map((i) => <StarIcon key={i} on={!!rec?.stars[i]} size={16} />)}
                      {rec?.best ? <span className="lv-time">最快 {fmt(rec.best)}</span> : null}
                    </span>
                  )}
                </span>
                {open && <span className="lv-go">开始</span>}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
