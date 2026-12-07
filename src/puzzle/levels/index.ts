import type { LevelInfo } from '../types';

/** All puzzle levels in order. Levels without `load` are shown as coming soon. */
export const LEVELS: LevelInfo[] = [
  { id: 'clocktower', num: 1, name: '钟楼苏醒', story: '黄昏的云海上，一座钟楼睡着了。拧动发条，敲响大钟。', load: () => import('./clocktower').then((m) => m.clocktower()), winText: '钟楼苏醒了！', loseText: '钟楼还在沉睡…' },
  { id: 'library', num: 2, name: '倒悬图书馆', story: '书架长在天花板上。', load: null, teaser: '重力翻转 · 书本开关' },
  { id: 'mirrorlake', num: 3, name: '镜湖', story: '倒影里藏着另一条路。', load: null, teaser: '倒影之路 · 弹射门' },
  { id: 'papercity', num: 4, name: '纸折城', story: '一踩开关，整座城啪地立起来。', load: null, teaser: '折纸建筑' },
  { id: 'lighthouse', num: 5, name: '潮汐灯塔', story: '转动绞盘，让海水退去。', load: null, teaser: '升降水位' },
  { id: 'observatory', num: 6, name: '星图天文台', story: '转动星盘，传送门也跟着转。', load: null, teaser: '旋转 + 传送' },
];
