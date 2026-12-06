import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { perfectPoints, type HudState } from '../game/Game';

/** In-game overlay: score, combo/luck badges, the character's skill, the first-jump tip and the biome banner. */
export function Hud({ hud, onSkill }: { hud: HudState; onSkill: () => void }) {
  const s = hud.skill;
  const [banner, setBanner] = useState<{ name: string; key: number } | null>(null);
  const prevBiome = useRef(hud.biome);

  useEffect(() => {
    if (hud.biome === prevBiome.current) return;
    prevBiome.current = hud.biome;
    if (hud.jumps === 0) return; // a fresh run resets to the first biome quietly
    setBanner({ name: hud.biome, key: Date.now() });
    const id = setTimeout(() => setBanner(null), 2600);
    return () => clearTimeout(id);
  }, [hud.biome, hud.jumps]);

  return (
    <>
      <div className="hud">
        <div className="score" key={hud.score}>{hud.score}</div>
        {hud.combo > 0 && <div className="badge combo">完美连击 ×{hud.combo} · 下次完美 +{perfectPoints(hud.combo + 1) * hud.mult}</div>}
        {hud.luck > 0 && <div className="badge luck">幸运星：还剩 {hud.luck} 跳 · 中心判定 ×2</div>}
        {hud.buff && (
          <div className="badge buff" style={{ '--c': hud.buff.color } as CSSProperties}>
            限时技能 {hud.buff.name} · {hud.buff.left}s
          </div>
        )}
      </div>
      {banner && (
        <div className="biome-banner" key={banner.key}>
          <small>进入新场景</small>
          {banner.name}
        </div>
      )}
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
