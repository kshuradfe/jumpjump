import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { Game, type HudState } from './game/Game';
import { getCharacter } from './game/characters';
import type { Special, Trap } from './game/platforms';
import { applyPuzzle, loadProgress, saveProgress, type Progress } from './store/progress';
import { Hud } from './components/Hud';
import { Shop } from './components/Shop';
import { LevelSelect } from './components/LevelSelect';

type Screen = 'menu' | 'play' | 'over' | 'levels' | 'puzzle';
// the puzzle mode (engine, levels, builders) loads on first use
const PuzzleView = lazy(() => import('./components/PuzzleView').then((m) => ({ default: m.PuzzleView })));
interface Result {
  score: number;
  newBest: boolean;
  bank: number;
}

const SPECIAL_ROWS: { c: string; ring?: string; name: string; desc: string }[] = [
  { c: '#f0b93a', name: '金币塔', desc: '落上去 +10 分' },
  { c: '#e8503a', name: '弹弹菇', desc: '超软弹的菌盖，+5 分' },
  { c: '#7b5ce0', name: '幸运星', desc: '之后 3 跳中心判定范围 ×2' },
  { c: '#2d3142', ring: '#4fe3ff', name: '充能台', desc: '站稳 1.5 秒不动 +20 分' },
];

export default function App() {
  const stageRef = useRef<HTMLDivElement>(null);
  const fxRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<Game | null>(null);
  const [screen, setScreen] = useState<Screen>('menu');
  const [shopOpen, setShopOpen] = useState(false);
  const [progress, setProgress] = useState<Progress>(loadProgress);
  const [hud, setHud] = useState<HudState>({ score: 0, combo: 0, luck: 0, jumps: 0, skill: null, biome: '森林', buff: null, mult: 1 });
  const [result, setResult] = useState<Result | null>(null);
  const [puzzleId, setPuzzleId] = useState('clocktower');
  const progRef = useRef(progress);
  progRef.current = progress;

  useEffect(() => saveProgress(progress), [progress]);

  useEffect(() => {
    const stage = stageRef.current;
    const fx = fxRef.current;
    if (!stage || !fx) return;
    const g = new Game(stage, fx, {
      onHud: setHud,
      onGameOver: (score) => {
        const p = progRef.current;
        const next = { ...p, bank: p.bank + score, best: Math.max(p.best, score) };
        setProgress(next);
        setResult({ score, newBest: score > p.best && score > 0, bank: next.bank });
        setScreen('over');
      },
    });
    g.setCharacter(progRef.current.selected);
    gameRef.current = g;
    // test hook for development only; never shipped in the production build
    if (import.meta.env.DEV && location.search.includes('debug')) {
      Object.assign(window, {
        __g: g,
        __bank: (n: number) => setProgress((p) => ({ ...p, bank: p.bank + n })),
        __sp: (s: Special) => (g.forceSpecial = s),
        __score: (n: number) => g.debugSetScore(n),
        __trap: (t: Trap | null) => (g.forceTrap = t),
        __rabbit: () => g.debugRabbit(),
      });
    }
    return () => {
      g.dispose();
      gameRef.current = null;
    };
  }, []);

  useEffect(() => {
    gameRef.current?.setCharacter(progress.selected);
  }, [progress.selected]);

  // only one render loop at a time: the endless scene sleeps while a puzzle level runs
  useEffect(() => {
    if (screen === 'puzzle') gameRef.current?.pause();
    else gameRef.current?.resume();
  }, [screen]);

  const clearPuzzle = useCallback(
    (stars: boolean[], time: number) => {
      const { next, reward } = applyPuzzle(progRef.current, puzzleId, stars, time);
      progRef.current = next;
      setProgress(next);
      return reward;
    },
    [puzzleId],
  );

  const start = useCallback(() => {
    gameRef.current?.start();
    setResult(null);
    setScreen('play');
  }, []);
  const toMenu = useCallback((openShop = false) => {
    gameRef.current?.toMenu();
    setScreen('menu');
    setShopOpen(openShop);
  }, []);
  const buy = (id: string) => {
    const c = getCharacter(id);
    setProgress((p) =>
      p.owned.includes(id) || p.bank < c.price ? p : { ...p, bank: p.bank - c.price, owned: [...p.owned, id], selected: id },
    );
  };
  const select = (id: string) => setProgress((p) => (p.owned.includes(id) ? { ...p, selected: id } : p));

  const me = getCharacter(progress.selected);

  return (
    <>
      <div className="stage" ref={stageRef} />
      {screen === 'play' && <Hud hud={hud} onSkill={() => gameRef.current?.useSkill()} />}
      <div className="fx" ref={fxRef} />

      <div className={'panel menu' + (screen === 'menu' && !shopOpen ? '' : ' hide')}>
        <div className="title-block">
          <h1>蓄力跳</h1>
          <div className="sub">按住蓄力 · 松开起跳 · 连续跳中中心分数翻倍</div>
        </div>
        <div className="bottom">
          <div className="legend">
            <b>特殊站点</b>
            {SPECIAL_ROWS.map((r) => (
              <div className="row" key={r.name}>
                <i style={{ background: r.c, boxShadow: r.ring ? `inset 0 0 0 4px ${r.ring}` : undefined }} />
                <span><strong>{r.name}</strong>{r.desc}</span>
              </div>
            ))}
          </div>
          <div className="btn-row">
            <button className="btn play" onClick={start}>开始游戏</button>
            <button className="btn char" onClick={() => setShopOpen(true)} aria-label={`角色：${me.name}`}>
              <i style={{ background: me.color, boxShadow: `0 0 0 3px ${me.accent}` }} />
              <span>角色</span>
            </button>
          </div>
          <button className="btn wide pz-entry" onClick={() => setScreen('levels')}>
            <span className="pz-entry-ico" aria-hidden />谜境回廊<small>解谜模式</small>
          </button>
          <div className="meta">积分 {progress.bank}{progress.best ? ` · 历史最高 ${progress.best}` : ''}</div>
        </div>
      </div>

      {shopOpen && screen === 'menu' && (
        <Shop progress={progress} onClose={() => setShopOpen(false)} onBuy={buy} onSelect={select} />
      )}

      {screen === 'levels' && (
        <LevelSelect
          progress={progress}
          onClose={() => setScreen('menu')}
          onPlay={(id) => {
            setPuzzleId(id);
            setScreen('puzzle');
          }}
        />
      )}
      {screen === 'puzzle' && (
        <Suspense fallback={<div className="pz-stage pz-loading">正在展开谜境…</div>}>
          <PuzzleView key={puzzleId} levelId={puzzleId} charId={progress.selected} onClear={clearPuzzle} onExit={() => setScreen('levels')} />
        </Suspense>
      )}

      <div className={'panel over' + (screen === 'over' ? '' : ' hide')}>
        <div className="lbl">本局得分</div>
        <div className="big">{result?.score ?? 0}</div>
        <div className="rec">{result?.newBest ? '新纪录！' : ''}</div>
        <div className="earn">+{result?.score ?? 0} 积分 · 共 {result?.bank ?? progress.bank} 积分</div>
        <div className="lbl">历史最高 {progress.best}</div>
        <div className="btn-row">
          <button className="btn play" onClick={start}>再来一局</button>
          <button className="btn char" onClick={() => toMenu(true)}>
            <span>换角色</span>
          </button>
        </div>
        <button className="link" onClick={() => toMenu(false)}>回到首页</button>
      </div>
    </>
  );
}
