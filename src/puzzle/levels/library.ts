import type { LevelDef } from '../types';
import { buildLibrary, MIR } from './libraryScene';

/**
 * Level 2 「倒悬图书馆」: a library hanging upside down in the sky, mirrored about y = MIR / 2.
 * Below are fallen-book islets you walk on normally; above, bookcases grow from the ceiling and
 * become your floor once you turn the page (gravity flips). Pressure books slide steps out of the
 * great book pillars, a rolling shelf carries you across the aisle, two giant books are a doorway
 * between the two sides (and turn gravity with you), and a paper plane circles over the clouds.
 * Three lost pages of the sky map let the ink draw a bridge to the sky door.
 */

/** level-space bottom of a library block whose flipped stand height is h */
const libB = (h: number) => MIR - h;

const SKY_NIGHT =
  'radial-gradient(circle at 12% 18%, rgba(255,255,255,.95) 0 1.4px, transparent 2.2px), radial-gradient(circle at 78% 12%, rgba(255,255,255,.9) 0 1.6px, transparent 2.4px),' +
  'radial-gradient(circle at 34% 8%, rgba(255,255,255,.8) 0 1.1px, transparent 2px), radial-gradient(circle at 62% 28%, rgba(255,246,200,.9) 0 1.5px, transparent 2.3px),' +
  'radial-gradient(circle at 90% 40%, rgba(255,255,255,.8) 0 1.2px, transparent 2px), radial-gradient(circle at 8% 52%, rgba(255,255,255,.75) 0 1.2px, transparent 2px),' +
  'radial-gradient(circle at 48% 46%, rgba(255,255,255,.6) 0 1px, transparent 1.8px), radial-gradient(circle at 24% 70%, rgba(255,246,200,.7) 0 1.3px, transparent 2px),' +
  'radial-gradient(circle at 70% 64%, rgba(255,255,255,.65) 0 1.1px, transparent 1.9px), linear-gradient(180deg, #0f1435 0%, #1d2660 38%, #383c8c 72%, #6656a8 100%)';

const BLOCKS: LevelDef['blocks'] = [
  // beat 1 · fallen-book islets (normal gravity)
  { id: 'S', shape: 'box', x: 0, z: 0, w: 2, d: 2, top: 1.5, bot: -0.8 },
  { id: 'A', shape: 'box', x: 3.4, z: 0, w: 1.6, d: 1.6, top: 2.1, bot: 1.0 },
  { id: 'SW1', shape: 'box', x: 3.4, z: -3.4, w: 1.8, d: 1.8, top: 2.0, bot: 1.5, switch: 'sw1', frame: { at: [6.4, 3.6, -5.4], zoom: 0.86 } },
  { id: 'BC1', shape: 'box', x: 7.4, z: -5.0, w: 1.4, d: 4.4, top: 8.2, bot: 0.2 },
  { id: 'B1', shape: 'box', x: 6.0, z: -3.4, w: 1.4, d: 1.1, top: 3.0, bot: 2.7, when: 'sw1', hide: [1.4, 0, 0], dur: 0.55 },
  { id: 'B2', shape: 'box', x: 6.0, z: -5.3, w: 1.4, d: 1.1, top: 4.1, bot: 3.8, when: 'sw1', hide: [1.4, 0, 0], delay: 0.35, dur: 0.55 },
  // beat 2 · the page-turn book, halfway between the two sides
  { id: 'P1', shape: 'box', x: 5.6, z: -8.2, w: 1.8, d: 1.8, top: 5.15, bot: 4.85, flip: true, frame: { at: [6.4, 5.6, -10.6], zoom: 0.84 } },
  // beat 3 · the hanging stacks (stand on their undersides once flipped)
  { id: 'L1', shape: 'box', x: 5.6, z: -11.6, w: 1.8, d: 1.8, top: libB(4.2) + 2.0, bot: libB(4.2) },
  { id: 'L2', shape: 'box', x: 9.0, z: -11.6, w: 1.8, d: 1.8, top: libB(4.6) + 2.2, bot: libB(4.6), frame: { at: [13.6, 5.4, -11.6], zoom: 0.8 } },
  { id: 'CART', shape: 'box', x: 12.4, z: -11.6, w: 1.6, d: 1.6, top: libB(4.6) + 2.0, bot: libB(4.6), slider: { to: [17.6, -11.6], dur: 1.7 }, frame: { at: [15.4, 5.4, -11.6], zoom: 0.78 } },
  { id: 'N', shape: 'box', x: 19.8, z: -11.6, w: 2.4, d: 2, top: libB(4.2) + 2.0, bot: libB(4.2), frame: { at: [20.6, 4.6, -10.2], zoom: 0.84 } },
  { id: 'SW2', shape: 'box', x: 19.8, z: -8.2, w: 1.8, d: 1.8, top: libB(4.6) + 1.8, bot: libB(4.6), switch: 'sw2' },
  // beat 5 · the dock and the paper plane (normal gravity)
  { id: 'D', shape: 'box', x: 14.2, z: -1.6, w: 3, d: 2, top: 2.2, bot: 1.0, frame: { at: [18.2, 3.4, -2.2], zoom: 0.72 } },
  { id: 'PL', shape: 'cyl', x: 19.9, z: -1.2, w: 1.6, d: 1.6, top: 2.4, bot: 2.0, path: { cx: 19.9, cz: -1.2, a: 3.2, b: 1.8, period: 10, phase: 0.5 } },
  { id: 'F', shape: 'box', x: 25.5, z: -1.2, w: 1.8, d: 1.8, top: 2.6, bot: 1.4 },
  { id: 'Q', shape: 'box', x: 19.9, z: 4.2, w: 1.2, d: 1.2, top: 2.2, bot: 1.8 },
  // beat 6 · the second pillar, its hidden steps and the lectern
  // (pillar ends are kept short of the islets: once flipped they would tower over the library and hide you)
  { id: 'BC2', shape: 'box', x: 15.2, z: -6.0, w: 4.4, d: 1.2, top: 8.2, bot: 2.5 },
  { id: 'C1', shape: 'box', x: 14.2, z: -4.8, w: 1.2, d: 1.2, top: 3.3, bot: 3.0, when: 'sw2', hide: [0, 0, -1.2], delay: 0.5, dur: 0.6 },
  { id: 'C2', shape: 'box', x: 16.4, z: -4.8, w: 1.2, d: 1.2, top: 4.4, bot: 4.1, when: 'sw2', hide: [0, 0, -1.2], delay: 0.9, dur: 0.6 },
  { id: 'H', shape: 'box', x: 18.8, z: -4.8, w: 1.6, d: 1.6, top: 5.5, bot: 3.2, frame: { at: [23.4, 6.6, -4.8], zoom: 0.7 } },
  // beat 7 · the ink bridge and the sky door
  { id: 'I1', shape: 'box', x: 22.2, z: -4.8, w: 1.4, d: 1.4, top: 6.3, bot: 6.0, when: 'ink', delay: 0.6, dur: 0.9 },
  { id: 'I2', shape: 'box', x: 25.6, z: -4.8, w: 1.4, d: 1.4, top: 7.1, bot: 6.8, when: 'ink', delay: 1.5, dur: 0.9 },
  { id: 'G', shape: 'box', x: 29, z: -4.8, w: 2.4, d: 2.4, top: 7.6, bot: 5.0, goal: true },
];

const HINTS: LevelDef['hints'] = [
  { on: 'start', text: '馆长：咕……书架都长在天花板上啦。先往 ↗ 跳到书堆上' },
  { on: 'A', text: '↖ 那本平躺的大书是个开关，踩上去试试' },
  { on: 'sw1', text: '书柱里滑出了台阶！一级一级跳上去' },
  { on: 'P1', text: '站在发光的翻页书上，点「翻页」' },
  { on: 'flip', text: '世界翻过来了！头顶的书架现在就在脚下' },
  { on: 'L2', text: '↗ 那个带轮子的书架，可以载着你过去' },
  { on: 'CART', text: '点「推动」，书架会沿着滑轨滑过去' },
  { on: 'slide', text: '到了！↗ 阅览角的书桌上有一张残页' },
  { on: 'page1', text: '找到第一张残页！↗ 那本立着的大书是一扇门' },
  { on: 'gflip', text: '穿过倒着的书，重力也跟着倒过来了' },
  { on: 'D', text: '纸飞机绕着圈飞，看准时机跳上去' },
  { on: 'PL', text: '纸飞机载着你飞，到远处的小岛跳下去' },
  { on: 'page2', text: '第二张！书柱那排空书槽的开关……好像挂在天花板上？' },
  { on: 'sw2', text: '书柱那边滑出了台阶！穿过书门回到下面去' },
  { on: 'page3', text: '三张残页都找齐了！' },
  { on: 'ink', text: '墨水画出了一条路，去天空之门吧' },
];

export function library(): LevelDef {
  return {
    id: 'library',
    num: 2,
    name: '倒悬图书馆',
    subtitle: '找回天空地图的三张残页',
    story: '一座图书馆倒挂在天空里，书架都长在天花板上。',
    sky: 'linear-gradient(180deg, #2e3a6e 0%, #5d5498 30%, #b98bb0 60%, #f6c3a0 84%, #ffe6c6 100%)',
    skyFlip: SKY_NIGHT,
    skyWin: 'linear-gradient(180deg, #6f86e0 0%, #a9a3ee 28%, #ffc8b8 58%, #ffe8a6 84%, #fffbe6 100%)',
    light: { sky: '#fff0dc', ground: '#6a5c9e', sun: '#ffe2bd', sunI: 2.1, hemiI: 1.45 },
    start: { block: 'S', dir: 0 },
    mirror: MIR,
    fall: { lo: -1.6, hi: MIR + 1.6 },
    blocks: BLOCKS,
    rotors: [],
    portals: [
      // U stands on the reading nook's far edge (upright when flipped); V on the dock's near edge
      { id: 'U', x: 21.05, y: MIR - (4.2 + 1.6), z: -11.6, n: [-1, 0], r: 0.8, to: 'V', up: -1 },
      { id: 'V', x: 12.65, y: 2.2 + 1.6, z: -1.6, n: [1, 0], r: 0.8, to: 'U', up: 1 },
    ],
    stars: [
      // ★1 stuck under the pressure book: only reachable by walking its underside
      { x: 3.4, y: 1.5 - 0.45, z: -3.4 },
      // ★2 in the air past the bottom of the plane's loop
      { x: 19.9, y: 4.1, z: 2.35 },
      // ★3 high over the reading nook: a full charge through the book door from the dock
      { x: 20.0, y: MIR - 6.45, z: -11.6 },
    ],
    pages: [
      { x: 19.8, y: MIR - (4.2 + 0.55), z: -11.6 },
      { x: 25.5, y: 2.6 + 0.55, z: -1.2 },
      { x: 18.8, y: 5.5 + 0.55, z: -4.8 },
    ],
    shots: {
      sw1: { at: [6.2, 3.4, -4.6], zoom: 0.9, dur: 1.7 },
      sw2: { at: [15.6, 3.8, -4.6], zoom: 0.74, dur: 2.3 },
      ink: { at: [24.2, 6.6, -4.8], zoom: 0.64, dur: 3.3 },
    },
    hints: HINTS,
    intro: { from: [14, 7.2, -10.5], zoom: 0.56 },
    outro: { at: [15.5, 4, -3.5], fit: 14.5 },
    lives: 3,
    winCry: '天空之门打开了！',
    build: buildLibrary,
  };
}
