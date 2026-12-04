import {
  FusionDefinition,
  FusionId,
  SkillDefinition,
  SkillId,
} from './types';

/**
 * 8 张 100% 纯控场 & 生存手感技能（每张 1~3 级，零自动秒杀，全部服务于盲打走位空间与节奏掌控！）
 */
export const SKILL_POOL: readonly SkillDefinition[] = [
  {
    id: 'blade_wave',
    name: '居合气浪',
    icon: '⚔️',
    accentColor: '#38bdf8',
    maxLevel: 3,
    getDescription: (lv) =>
      `每次处决向四周扩散 ${130 + lv * 35}px 强力冲击气浪，将周围逼近的敌群大幅震退（击退力 +${lv * 25}%）！`,
  },
  {
    id: 'frost_nova',
    name: '寒冰新星',
    icon: '❄️',
    accentColor: '#7dd3fc',
    maxLevel: 3,
    getDescription: (lv) =>
      `每次处决扩散 ${120 + lv * 30}px 寒冰环，将周围敌人冻结定身 ${(1.1 + lv * 0.35).toFixed(2)}s！`,
  },
  {
    id: 'corpse_pyre',
    name: '焦土泥潭',
    icon: '🔥',
    accentColor: '#fb923c',
    maxLevel: 3,
    getDescription: (lv) =>
      `怪物阵亡处留下 ${(2.8 + lv * 0.6).toFixed(1)}s 灼热焦土（${85 + lv * 22}px），踏入的地面怪物移速大幅降低 ${45 + lv * 8}%！`,
  },
  {
    id: 'holy_orbit',
    name: '护体圣环',
    icon: '🛡️',
    accentColor: '#60a5fa',
    maxLevel: 3,
    getDescription: (lv) =>
      `召唤 ${lv === 3 ? 4 : lv} 枚高速旋转圣典绕身护体，自动弹飞所有企图贴脸的近身敌人！`,
  },
  {
    id: 'gravity_well',
    name: '引力黑洞',
    icon: '🌑',
    accentColor: '#a78bfa',
    maxLevel: 3,
    getDescription: (lv) =>
      `每 ${Math.max(2, 5 - lv)} 次处决生成持续 ${(2.4 + lv * 0.4).toFixed(1)}s 的引力漩涡，把散乱敌群拉向漩涡中心束缚，结束时震退！`,
  },
  {
    id: 'ricochet_prism',
    name: '风雷折射',
    icon: '💎',
    accentColor: '#38bdf8',
    maxLevel: 3,
    getDescription: (lv) =>
      `每次敲字额外折射 ${lv} 道追踪魔球弹开周围冲得最近的敌人，并直接打断盗贼冲刺！`,
  },
  {
    id: 'emp_blast',
    name: '空格 EMP',
    icon: '💥',
    accentColor: '#22d3ee',
    maxLevel: 3,
    getDescription: (lv) =>
      lv === 1
        ? '解锁按 [SPACE] 释放全屏救命电磁脉冲：将全屏敌人强力震飞并麻痹定身 1.2s（冷却 12s）！'
        : `EMP 冷却缩短至 ${Math.max(7, 13.5 - lv * 2).toFixed(1)}s，全屏麻痹定身延长至 ${(1.0 + lv * 0.35).toFixed(2)}s！`,
  },
  {
    id: 'chrono_freeze',
    name: '心流时停',
    icon: '⏳',
    accentColor: '#e879f9',
    maxLevel: 3,
    getDescription: (lv) =>
      `连击 ≥ 8 激活子弹时间全场减速 ${18 + lv * 6}%、卡壳时间 -35%；受伤或每 ${Math.max(8, 14 - lv * 2)} 连杀触发 ${(2.2 + lv * 0.4).toFixed(1)}s 全屏时停！`,
  },
];

/** 4 组纯控场金色融合进化（前置各 Lv.1 即可在下次升级必刷！零秒杀、极致控场！） */
export const FUSION_POOL: readonly FusionDefinition[] = [
  {
    id: 'absolute_blade_domain',
    name: '绝对剑域',
    icon: '🌟',
    requires: ['blade_wave', 'holy_orbit'],
    desc: '护体圣环扩张为 5 枚高速旋刃并附带微冻，且居合气浪范围扩大 40%、击退力度再 +35%！',
  },
  {
    id: 'arctic_permafrost',
    name: '极寒冻土',
    icon: '☄️',
    requires: ['frost_nova', 'corpse_pyre'],
    desc: '焦土泥潭扩大 35% 并化为极寒霜火带（移速降低 65%），消失瞬间自动爆开冰环冻结周围敌群！',
  },
  {
    id: 'electromagnetic_vortex',
    name: '电磁引力场',
    icon: '🕳️',
    requires: ['gravity_well', 'ricochet_prism'],
    desc: '引力黑洞牵引半径扩大 35%，且每次风雷折射命中敌人均附带 0.6s 感电麻痹定身！',
  },
  {
    id: 'the_world',
    name: 'THE WORLD · 终焉时停',
    icon: '🕰️',
    requires: ['emp_blast', 'chrono_freeze'],
    desc: '按 [SPACE] 释放 EMP 时强制冻结全屏所有敌人 3.5 秒，且 EMP 冷却缩短 30%！',
  },
];

export function getSkillById(id: SkillId): SkillDefinition {
  return SKILL_POOL.find((s) => s.id === id) ?? SKILL_POOL[0];
}

export function getFusionById(id: FusionId): FusionDefinition {
  return FUSION_POOL.find((f) => f.id === id) ?? FUSION_POOL[0];
}

/** 找出当前满足前置条件（双前置 Lv.1+）且尚未激活的纯控场金色融合 */
export function getAvailableFusions(
  skillLevels: Map<SkillId, number>,
  activeFusions: Set<FusionId>
): FusionDefinition[] {
  return FUSION_POOL.filter(
    (f) =>
      !activeFusions.has(f.id) &&
      (skillLevels.get(f.requires[0]) ?? 0) >= 1 &&
      (skillLevels.get(f.requires[1]) ?? 0) >= 1
  );
}
