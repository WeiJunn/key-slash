import {
  HeroId,
  WeaponDefinition,
  WeaponId,
} from './types';

/**
 * 6 把 CC0 32×32 精绘控场传奇神器（零自动秒杀，每把代表一种独特的盲打控场流派）
 */
export const WEAPON_POOL: readonly WeaponDefinition[] = [
  {
    id: 'singing_sword',
    name: '黄金圣歌剑',
    rarity: 'rare',
    rarityLabel: '初始神器',
    rarityColor: '#facc15',
    icon: '🗡️',
    iconSrc: '/sprites/art_singing_sword.png',
    typeLabel: '圣光震退流',
    style: 'blade_wave',
    color: '#38bdf8',
    desc: '每次敲字挥斩圣歌剑气稳健击退目标，处决释放 125px 圣光气浪推开贴脸敌群。',
    evolveSkillId: 'blade_wave',
    evolvedName: '圣歌裁决巨剑',
    evolvedDesc: '双发巨幅黄金剑气，处决砸出 210px 圣光大震晕（击退翻倍 + 眩晕 1.2s）！',
  },
  {
    id: 'arc_blade',
    name: '电弧能量光剑',
    rarity: 'epic',
    rarityLabel: '科幻神器',
    rarityColor: '#22d3ee',
    icon: '⚡',
    iconSrc: '/sprites/art_arc_blade.png',
    typeLabel: '贯穿麻痹流',
    style: 'pierce_laser',
    color: '#22d3ee',
    desc: '每次敲字射出贯穿全屏的青色电弧，顺带击退并短暂麻痹身后整条直线上的敌人！',
    evolveSkillId: 'emp_blast',
    evolvedName: '超载双生光剑',
    evolvedDesc: '双道交叉贯穿电弧齐射，整条路径强力击退 + 麻痹定身，处决扩散感电磁场！',
  },
  {
    id: 'pulse_cannon',
    name: '紫晶脉冲手炮',
    rarity: 'epic',
    rarityLabel: '重炮神器',
    rarityColor: '#c084fc',
    icon: '💥',
    iconSrc: '/sprites/art_pulse_cannon.png',
    typeLabel: '重力轰退流',
    style: 'rocket',
    color: '#c084fc',
    desc: '单字命中即轰出 85px 脉冲气浪震退周围怪；处决在目标处生成引力漩涡聚拢牵制敌群！',
    evolveSkillId: 'gravity_well',
    evolvedName: '虚空坍缩重炮',
    evolvedDesc: '双发重型紫晶脉冲弹，处决生成超大半径强引力黑洞长时间束缚大片怪潮！',
  },
  {
    id: 'reaper_scythe',
    name: '诅咒死神巨镰',
    rarity: 'epic',
    rarityLabel: '暗黑神器',
    rarityColor: '#fb7185',
    icon: '💀',
    iconSrc: '/sprites/art_reaper_scythe.png',
    typeLabel: '横扫汲取流',
    style: 'blood_whip',
    color: '#fb7185',
    desc: '每次敲字向左右双向横扫暗黑巨镰震退两侧敌群；每 10 次处决汲取灵魂回复 1 HP！',
    evolveSkillId: 'holy_orbit',
    evolvedName: '冥府噬魂巨镰',
    evolvedDesc: '双向双连巨镰大范围横扫，处决释放恐惧减速波，且每 6 次处决回复 1 HP！',
  },
  {
    id: 'frost_starblade',
    name: '凛冬星辰冰刃',
    rarity: 'legendary',
    rarityLabel: '传说神器',
    rarityColor: '#7dd3fc',
    icon: '❄️',
    iconSrc: '/sprites/art_frost_starblade.png',
    typeLabel: '直线冰封流',
    style: 'crystal_katana',
    color: '#7dd3fc',
    desc: '挥斩附带星辰寒气减速；处决沿攻击方向延伸 5 根寒冰地刺，冻结整条直线敌人！',
    evolveSkillId: 'frost_nova',
    evolvedName: '永恒凛冬神刃',
    evolvedDesc: '双倍星辰冰斩，处决释放三叉戟式 3 路扇形寒冰地刺阵，大面积控住正面怪海！',
  },
  {
    id: 'storm_bow',
    name: '雷霆风暴神弓',
    rarity: 'legendary',
    rarityLabel: '传说神器',
    rarityColor: '#38bdf8',
    icon: '🏹',
    iconSrc: '/sprites/art_storm_bow.png',
    typeLabel: '弹射牵制流',
    style: 'prism_bow',
    color: '#38bdf8',
    desc: '敲击当前目标时自动向周围 2 名最近敌人折射风暴雷矢，同时推开多方向围攻！',
    evolveSkillId: 'ricochet_prism',
    evolvedName: '苍穹万钧神弓',
    evolvedDesc: '每次齐射 3 支风暴雷矢并向周围 4 名敌人连锁弹射麻痹，全方位压制四面怪潮！',
  },
];

export function getWeaponById(id: WeaponId): WeaponDefinition {
  const base = WEAPON_POOL.find((w) => w.id === id) ?? WEAPON_POOL[0];
  return { ...base };
}

/** 创建觉醒后的金色终极控场神器实例 */
export function createEvolvedWeapon(weapon: WeaponDefinition): WeaponDefinition {
  return {
    ...weapon,
    name: weapon.evolvedName,
    rarity: 'legendary',
    rarityLabel: '觉醒神器',
    rarityColor: '#facc15',
    typeLabel: '👑 终极控场神器',
    color: '#facc15',
    desc: weapon.evolvedDesc,
    evolved: true,
  };
}

/** 默认开局手持初始神器：黄金圣歌剑 */
export function getStarterWeaponForHero(_heroId?: HeroId): WeaponDefinition {
  return getWeaponById('singing_sword');
}
