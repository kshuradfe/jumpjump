import { useEffect, useRef, useState } from 'react';
import { PuzzleGame, type PzHud, type PzResult } from '../puzzle/PuzzleGame';
import { LEVELS } from '../puzzle/levels';
import type { PuzzleReward } from '../store/progress';
import { PuzzleHud, StarIcon } from './PuzzleHud';

interface Props {
  levelId: string;
  charId: string;
  /** record a clear and return what it paid */
  onClear(stars: boolean[], time: number): PuzzleReward;
  onExit(): void;
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Hosts one puzzle level: its own 3D canvas, HUD and the result card. */
export function PuzzleView({ levelId, charId, onClear, onExit }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const fxRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<PuzzleGame | null>(null);
  const clearRef = useRef(onClear);
  clearRef.current = onClear;
  const [hud, setHud] = useState<PzHud | null>(null);
  const [result, setResult] = useState<{ r: PzResult; reward: PuzzleReward | null } | null>(null);
  const info = LEVELS.find((l) => l.id === levelId)!;

  useEffect(() => {
    const host = hostRef.current;
    const fx = fxRef.current;
    if (!host || !fx || !info.load) return;
    let gone = false;
    void info.load().then((level) => {
      if (gone) return;
      const g = new PuzzleGame(host, fx, level, charId, {
        onHud: setHud,
        onEnd: (r) => setResult({ r, reward: r.cleared ? clearRef.current(r.stars, r.time) : null }),
      });
      gameRef.current = g;
      // test hook for development only; never shipped in the production build
      if (import.meta.env.DEV && location.search.includes('debug')) Object.assign(window, { __pz: g });
    });
    return () => {
      gone = true;
      gameRef.current?.dispose();
      gameRef.current = null;
    };
  }, [info, charId]);

  const again = () => {
    setResult(null);
    gameRef.current?.restart();
  };

  return (
    <>
      <div className="pz-stage" ref={hostRef} />
      <div className="fx" ref={fxRef} />
      {hud && (
        <PuzzleHud
          hud={hud}
          onDir={(d) => gameRef.current?.setDir(d)}
          onRotate={() => gameRef.current?.act()}
          onRestart={again}
          onExit={onExit}
        />
      )}
      {result && (
        <div className={'panel pz-result' + (result.r.cleared ? ' win' : '')}>
          {result.r.cleared ? (
            <>
              <div className="lbl">{hud?.title.split(' · ')[0]}</div>
              <div className="pz-res-title">{info.winText ?? '通关！'}</div>
              <div className="pz-res-stars">
                {result.r.stars.map((s, i) => (
                  <span key={i} style={{ animationDelay: `${0.25 + i * 0.22}s` }}><StarIcon on={s} size={46} /></span>
                ))}
              </div>
              <div className="pz-res-stats">
                用时 {fmt(result.r.time)}{result.reward?.newBest ? '（最快）' : ''} · 剩余生命 {result.r.lives}
              </div>
              {result.reward && result.reward.points > 0 ? (
                <div className="earn">
                  {result.reward.firstClear ? '首次通关 +100' : ''}
                  {result.reward.firstClear && result.reward.newStars ? ' · ' : ''}
                  {result.reward.newStars ? `新星砂 +${result.reward.newStars * 30}` : ''}
                  {' 积分'}
                </div>
              ) : (
                <div className="earn dim">{result.r.stars.every(Boolean) ? '三颗星砂全收集！' : info.missText ?? '还有星砂没找到…'}</div>
              )}
            </>
          ) : (
            <>
              <div className="pz-res-title">{info.loseText ?? '再试一次'}</div>
              <div className="pz-res-stats">生命用完了，再试一次吧</div>
            </>
          )}
          <div className="btn-row">
            <button className="btn play" onClick={again}>{result.r.cleared ? '再玩一次' : '重新挑战'}</button>
            <button className="btn char" onClick={onExit}><span>选择关卡</span></button>
          </div>
        </div>
      )}
    </>
  );
}
