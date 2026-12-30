import { SpriteSheetConfig } from './SpriteAnimator';
import { EnemyKind } from './types';

/** 出战主角视觉与生命配置（单一纯打字街机主角） */
export interface HeroDefinition {
  maxHp: number;
  swordColor: string;
  /** 默认精灵图朝向是否朝左（Mark 默认朝右） */
  defaultFacingLeft: boolean;
  drawWidth: number;
  drawHeight: number;
  offsetY: number;
  sheets: {
    idle: SpriteSheetConfig;
    attack1: SpriteSheetConfig;
    attack2: SpriteSheetConfig;
    hit: SpriteSheetConfig;
    death: SpriteSheetConfig;
  };
}

/** 默认出战主角（CC0 像素序列帧 Martial Hero） */
export const DEFAULT_HERO: HeroDefinition = {
  maxHp: 5,
  swordColor: '#38bdf8',
  defaultFacingLeft: false,
  drawWidth: 152,
  drawHeight: 152,
  offsetY: -4,
  sheets: {
    idle: { src: '/sprites/hero_idle.png', frameWidth: 200, frameHeight: 200, frameCount: 8, fps: 10, loop: true },
    attack1: { src: '/sprites/hero_attack.png', frameWidth: 200, frameHeight: 200, frameCount: 6, fps: 24, loop: false },
    attack2: { src: '/sprites/hero_attack2.png', frameWidth: 200, frameHeight: 200, frameCount: 6, fps: 24, loop: false },
    hit: { src: '/sprites/hero_hit.png', frameWidth: 200, frameHeight: 200, frameCount: 4, fps: 16, loop: false },
    death: { src: '/sprites/hero_death.png', frameWidth: 200, frameHeight: 200, frameCount: 6, fps: 10, loop: false },
  },
};

/** 10 种差异化普通怪生态模板 */
export interface EnemyArchetype {
  kind: Exclude<EnemyKind, 'elite'>;
  name: string;
  speedMult: number;
  minWordLen: number;
  maxWordLen: number;
  radius: number;
  knockResist: number;
  flying: boolean;
  xpScale: number;
  curveAmp: number;
  curveFreq: number;
  hasDash: boolean;
  hasEnrage: boolean;
  /** 最低登场波次 */
  minWave: number;
  weight: number;
}

export const ENEMY_ARCHETYPES: readonly EnemyArchetype[] = [
  {
    kind: 'goblin',
    name: '哥布林',
    speedMult: 1.35,
    minWordLen: 3,
    maxWordLen: 4,
    radius: 15,
    knockResist: 1.35, // 脆皮极易击退
    flying: false,
    xpScale: 1.0,
    curveAmp: 0,
    curveFreq: 0,
    hasDash: false,
    hasEnrage: false,
    minWave: 1,
    weight: 28,
  },
  {
    kind: 'skeleton',
    name: '重甲骷髅',
    speedMult: 0.72,
    minWordLen: 5,
    maxWordLen: 7,
    radius: 18,
    knockResist: 0.4, // 重甲抗击退（衰减 60%）
    flying: false,
    xpScale: 1.4,
    curveAmp: 0,
    curveFreq: 0,
    hasDash: false,
    hasEnrage: false,
    minWave: 1,
    weight: 20,
  },
  {
    kind: 'flying_eye',
    name: '飞行魔眼',
    speedMult: 1.1,
    minWordLen: 4,
    maxWordLen: 5,
    radius: 15,
    knockResist: 1.05,
    flying: true, // 空中单位免疫地面业火，弱冰霜
    xpScale: 1.2,
    curveAmp: 58,
    curveFreq: 3.1,
    hasDash: false,
    hasEnrage: false,
    minWave: 1,
    weight: 18,
  },
  {
    kind: 'mushroom',
    name: '毒菇怪',
    speedMult: 0.88,
    minWordLen: 4,
    maxWordLen: 6,
    radius: 17,
    knockResist: 0.85,
    flying: false,
    xpScale: 1.25,
    curveAmp: 0,
    curveFreq: 0,
    hasDash: false,
    hasEnrage: false,
    minWave: 1,
    weight: 16,
  },
  {
    kind: 'light_bandit',
    name: '轻甲盗贼',
    speedMult: 1.05,
    minWordLen: 3,
    maxWordLen: 5,
    radius: 16,
    knockResist: 1.1,
    flying: false,
    xpScale: 1.25,
    curveAmp: 0,
    curveFreq: 0,
    hasDash: true, // 周期加速冲刺
    hasEnrage: false,
    minWave: 1,
    weight: 14,
  },
  {
    kind: 'heavy_bandit',
    name: '重甲强盗',
    speedMult: 0.8,
    minWordLen: 5,
    maxWordLen: 7,
    radius: 18,
    knockResist: 0.55,
    flying: false,
    xpScale: 1.45,
    curveAmp: 0,
    curveFreq: 0,
    hasDash: false,
    hasEnrage: true, // 半进度红眼狂暴加速
    minWave: 2,
    weight: 14,
  },
  {
    kind: 'slime',
    name: '黏胶史莱姆',
    speedMult: 0.58,
    minWordLen: 3,
    maxWordLen: 4,
    radius: 16,
    knockResist: 0.45, // 软体但重心沉，难以推远
    flying: false,
    xpScale: 1.15,
    curveAmp: 0,
    curveFreq: 0,
    hasDash: true, // 周期弹跳前扑
    hasEnrage: false,
    minWave: 1,
    weight: 15,
  },
  {
    kind: 'bat',
    name: '暗影蝙蝠',
    speedMult: 1.5,
    minWordLen: 3,
    maxWordLen: 5,
    radius: 13,
    knockResist: 1.45,
    flying: true,
    xpScale: 1.15,
    curveAmp: 44,
    curveFreq: 4.6,
    hasDash: false,
    hasEnrage: false,
    minWave: 2,
    weight: 14,
  },
  {
    kind: 'rat',
    name: '腐巷鼠群',
    speedMult: 1.25,
    minWordLen: 3,
    maxWordLen: 4,
    radius: 13,
    knockResist: 1.6,
    flying: false,
    xpScale: 0.9,
    curveAmp: 16,
    curveFreq: 9.2,
    hasDash: true, // 贴地短冲
    hasEnrage: false,
    minWave: 1,
    weight: 14,
  },
  {
    kind: 'mimic',
    name: '噬人宝箱',
    speedMult: 0.62,
    minWordLen: 6,
    maxWordLen: 8,
    radius: 20,
    knockResist: 0.35,
    flying: false,
    xpScale: 1.9,
    curveAmp: 0,
    curveFreq: 0,
    hasDash: true, // 稀有长词怪，周期性扑咬
    hasEnrage: false,
    minWave: 3,
    weight: 6,
  },
];

/** 按当前波次加权随机抽取普通怪生态模板 */
export function rollEnemyArchetype(wave: number): EnemyArchetype {
  const eligible = ENEMY_ARCHETYPES.filter((a) => wave >= a.minWave);
  const totalWeight = eligible.reduce((sum, a) => sum + a.weight, 0);
  let r = Math.random() * totalWeight;
  for (const arch of eligible) {
    r -= arch.weight;
    if (r <= 0) return arch;
  }
  return eligible[0];
}
