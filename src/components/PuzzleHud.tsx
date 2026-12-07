import type { PzHud } from '../puzzle/PuzzleGame';
import type { Dir } from '../puzzle/types';

export const StarIcon = ({ on, size = 18 }: { on: boolean; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden className={on ? 'ico-star on' : 'ico-star'}>
    <path d="M12 2.6l2.8 6 6.5.7-4.9 4.4 1.4 6.4L12 16.9 6.2 20.1l1.4-6.4L2.7 9.3l6.5-.7z" />
  </svg>
);
const Heart = ({ on }: { on: boolean }) => (
  <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden className={on ? 'ico-heart on' : 'ico-heart'}>
    <path d="M12 20.5s-7.5-4.6-9.3-9.2C1.4 8 3.6 4.5 7.1 4.5c2 0 3.6 1.1 4.9 2.9 1.3-1.8 2.9-2.9 4.9-2.9 3.5 0 5.7 3.5 4.4 6.8-1.8 4.6-9.3 9.2-9.3 9.2z" />
  </svg>
);
const PageIcon = ({ on }: { on: boolean }) => (
  <svg width="17" height="19" viewBox="0 0 20 22" aria-hidden className={on ? 'ico-page on' : 'ico-page'}>
    <path d="M3 2.5h9.5l4.5 4.5v12.5H3z" />
    <path d="M12.5 2.5V7H17" className="fold" />
    <path d="M6 11h7M6 14h5" className="ink" />
  </svg>
);
const Arrow = ({ deg }: { deg: number }) => (
  <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden style={{ transform: `rotate(${deg}deg)` }}>
    <path d="M12 4l6.5 7h-4.2v9h-4.6v-9H5.5z" fill="currentColor" />
  </svg>
);

/** 转动: a wind-up key; 翻页: an open book; 推动: a shelf with arrows */
const ActionIcon = ({ kind }: { kind: string }) => (
  <svg width="30" height="30" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    {kind === '翻页' ? (
      <>
        <path d="M12 6.5C10 5 6.5 4.6 3 5.2v13c3.5-.6 7-.2 9 1.3 2-1.5 5.5-1.9 9-1.3v-13c-3.5-.6-7-.2-9 1.3z" />
        <path d="M12 6.5v13" />
        <path d="M15 2.5c2 .2 3.6 1.1 4.4 2.4" />
      </>
    ) : kind === '推动' ? (
      <>
        <rect x="6.5" y="4" width="11" height="13" rx="1" />
        <path d="M6.5 10.5h11M9 17v2.5M15 17v2.5" />
        <path d="M2 10.5h2.5M21.5 10.5H19M3.5 9l-1.5 1.5L3.5 12M20.5 9l1.5 1.5-1.5 1.5" />
      </>
    ) : (
      <>
        <circle cx="12" cy="7" r="3.2" />
        <circle cx="7.4" cy="10" r="2.6" />
        <circle cx="16.6" cy="10" r="2.6" />
        <path d="M12 11v10M12 16h3M12 19h2" />
      </>
    )}
  </svg>
);

// screen layout of the four isometric directions: ↖ ↗ / ↙ ↘
const PAD: { d: Dir; deg: number; label: string }[] = [
  { d: 1, deg: -45, label: '向左上' },
  { d: 0, deg: 45, label: '向右上' },
  { d: 2, deg: -135, label: '向左下' },
  { d: 3, deg: 135, label: '向右下' },
];

interface Props {
  hud: PzHud;
  onDir(d: Dir): void;
  onRotate(): void;
  onRestart(): void;
  onExit(): void;
}

/** Puzzle-mode overlay: level title, star sand, pages and lives, restart/exit, direction pad, the action button and hints. */
export function PuzzleHud({ hud, onDir, onRotate, onRestart, onExit }: Props) {
  const playing = hud.phase === 'play';
  const [num, name] = hud.title.split(' · ');
  return (
    <>
      {hud.phase === 'intro' && (
        <div className="pz-title">
          <small>{num}</small>
          <b>{name}</b>
          <span>点击屏幕跳过</span>
        </div>
      )}
      <div className="pz-top" style={{ opacity: hud.phase === 'intro' ? 0 : 1 }}>
        <div className="pz-name">{hud.title}</div>
        <div className="pz-stats">
          <span className="pz-stars" aria-label={`星砂 ${hud.stars.filter(Boolean).length}/${hud.stars.length}`}>
            {hud.stars.map((s, i) => <StarIcon key={i} on={s} />)}
          </span>
          {hud.pages.length > 0 && (
            <span className="pz-pages" aria-label={`残页 ${hud.pages.filter(Boolean).length}/${hud.pages.length}`}>
              {hud.pages.map((p, i) => <PageIcon key={i} on={p} />)}
            </span>
          )}
          <span className="pz-lives" aria-label={`生命 ${hud.lives}`}>
            {Array.from({ length: hud.maxLives }, (_, i) => <Heart key={i} on={i < hud.lives} />)}
          </span>
        </div>
      </div>
      <div className="pz-ctrl">
        <button className="pz-small" data-ui onClick={onRestart} disabled={hud.phase === 'intro'}>重来</button>
        <button className="pz-small" data-ui onClick={onExit}>退出</button>
      </div>
      {playing && hud.hint && (
        <div className="pz-hint" key={hud.hintId}>{hud.hint}</div>
      )}
      <div className="dpad" data-ui style={{ opacity: playing ? 1 : 0, pointerEvents: playing ? 'auto' : 'none' }}>
        {PAD.map((p) => (
          <button key={p.d} className={'dp' + (hud.dir === p.d ? ' on' : '')} data-ui aria-label={p.label} aria-pressed={hud.dir === p.d} onClick={() => onDir(p.d)}>
            <Arrow deg={p.deg} />
          </button>
        ))}
      </div>
      {playing && hud.action && (
        <button className="pz-turn" data-ui disabled={hud.busy} onClick={onRotate}>
          <ActionIcon kind={hud.action} />
          <span>{hud.action}</span>
        </button>
      )}
    </>
  );
}
