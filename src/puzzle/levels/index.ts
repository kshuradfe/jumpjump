import type { LevelInfo } from '../types';

/** All puzzle levels in order. Levels without `load` are shown as coming soon. */
export const LEVELS: LevelInfo[] = [
  { id: 'clocktower', num: 1, name: '钟楼苏醒', story: '黄昏的云海上，一座钟楼睡着了。拧动发条，敲响大钟。', load: () => import('./clocktower').then((m) => m.clocktower()), winText: '钟楼苏醒了！', loseText: '钟楼还在沉睡…', missText: '还有星砂藏在钟楼周围…' },
  { id: 'library', num: 2, name: '倒悬图书馆', story: '一座图书馆倒挂在天空里，书架都长在天花板上。', load: () => import('./library').then((m) => m.library()), winText: '天空地图完整了！', loseText: '书页又散落了…', missText: '还有星砂藏在图书馆里…' },
  { id: 'mirrorlake', num: 3, name: '镜湖', story: '倒影里藏着另一条路。', load: null, teaser: '倒影之路 · 弹射门' },
  { id: 'papercity', num: 4, name: '纸折城', story: '一踩开关，整座城啪地立起来。', load: null, teaser: '折纸建筑' },
  { id: 'lighthouse', num: 5, name: '潮汐灯塔', story: '转动绞盘，让海水退去。', load: null, teaser: '升降水位' },
  { id: 'observatory', num: 6, name: '星图天文台', story: '转动星盘，传送门也跟着转。', load: null, teaser: '旋转 + 传送' },
];
