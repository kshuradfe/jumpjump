import { useState, type CSSProperties } from 'react';
import { CHARACTERS, getCharacter } from '../game/characters';
import type { Progress } from '../store/progress';
import { CharacterPreview } from './CharacterPreview';

interface Props {
  progress: Progress;
  onClose: () => void;
  onBuy: (id: string) => void;
  onSelect: (id: string) => void;
}

/** Character gallery: preview, skill details, unlock with points, equip. */
export function Shop({ progress, onClose, onBuy, onSelect }: Props) {
  const [viewId, setViewId] = useState(progress.selected);
  const d = getCharacter(viewId);
  const owned = progress.owned.includes(d.id);
  const equipped = progress.selected === d.id;
  const short = d.price - progress.bank;

  let action;
  if (equipped) action = <button className="btn wide ghost" disabled>使用中</button>;
  else if (owned) action = <button className="btn wide" onClick={() => onSelect(d.id)}>使用这个角色</button>;
  else if (short <= 0) action = <button className="btn wide gold" onClick={() => onBuy(d.id)}>用 {d.price} 积分兑换</button>;
  else action = <button className="btn wide ghost" disabled>还差 {short} 积分</button>;

  return (
    <div className="shop" data-ui>
      <div className="shop-card">
        <div className="shop-head">
          <button className="back" onClick={onClose} aria-label="返回">‹ 返回</button>
          <div className="bank">积分 <b>{progress.bank}</b></div>
        </div>

        <div className="hero" style={{ '--c': d.color, '--a': d.accent } as CSSProperties}>
          <CharacterPreview id={d.id} />
          <div className="hero-info">
            <div className="hero-name">{d.name}</div>
            <div className="hero-intro">{d.intro}</div>
          </div>
        </div>

        <div className="skill-box">
          <div className="skill-title">
            <span className="tag" style={{ background: d.accent }}>{d.skill.kind}</span>
            <b>{d.skill.name}</b>
          </div>
          <p>{d.skill.desc}</p>
        </div>
        {action}

        <div className="roster">
          {CHARACTERS.map((c) => {
            const has = progress.owned.includes(c.id);
            return (
              <button
                key={c.id}
                className={'pick' + (c.id === viewId ? ' on' : '')}
                onClick={() => setViewId(c.id)}
                aria-pressed={c.id === viewId}
              >
                <i style={{ background: c.color, boxShadow: `inset 0 -5px 0 rgba(0,0,0,.16), 0 0 0 3px ${c.accent}` }} />
                <span className="pick-name">{c.name}</span>
                <span className="pick-sub">
                  {progress.selected === c.id ? '使用中' : has ? '已拥有' : `${c.price} 分`}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
