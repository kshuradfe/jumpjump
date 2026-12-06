import type { CSSProperties } from 'react';
import type { HudState } from '../game/Game';

/** In-game overlay: score, combo/luck badges, the character's skill and the first-jump tip. */
export function Hud({ hud, onSkill }: { hud: HudState; onSkill: () => void }) {
  const s = hud.skill;
  return (
    <>
      <div className="hud">
        <div className="score" key={hud.score}>{hud.score}</div>
        {hud.combo > 0 && <div className="badge combo">完美连击 ×{hud.combo} · 下次完美 +{2 ** (hud.combo + 1)}</div>}
        {hud.luck > 0 && <div className="badge luck">幸运星：还剩 {hud.luck} 跳 · 中心判定 ×2</div>}
      </div>
      {s && (
        <div className="skill" style={{ '--c': s.color } as CSSProperties}>
          <div className="sk-text">
            <div><b>{s.name}</b><span className="sk-kind">{s.kind}</span></div>
            <div className="sk-status">{s.status}</div>
          </div>
          {s.button && (
            <button className="sk-btn" data-ui disabled={!s.usable} onClick={onSkill}>{s.button}</button>
          )}
        </div>
      )}
      <div className="tip" style={{ opacity: hud.jumps === 0 ? 1 : 0 }}>按住屏幕蓄力，松开起跳</div>
    </>
  );
}
