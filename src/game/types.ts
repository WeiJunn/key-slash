import { Letter } from '../engine/types';
import type { BossBeamStyle, BossProjectileStyle } from './bossMechanics';

/** 可选出战主角 ID */
export type HeroId = 'samurai' | 'assassin' | 'knight';

/** 8 张 100% 纯控场与打字手感天赋 ID（零自动秒怪，全部服务于盲打控场） */
export type SkillId =
  | 'blade_wave'
  | 'frost_nova'
  | 'corpse_pyre'
  | 'holy_orbit'
  | 'gravity_well'
  | 'ricochet_prism'
  | 'emp_blast'
  | 'chrono_freeze';

/** 4 组纯控场金色融合进化 ID */
export type FusionId =
  | 'absolute_blade_domain'
  | 'arctic_permafrost'
  | 'electromagnetic_vortex'
  | 'the_world';

/** 基础天赋定义 */
export interface SkillDefinition {
  id: SkillId;
  name: string;
  icon: string;
  accentColor: string;
  maxLevel: number;
  getDescription: (nextLevel: number) => string;
}

/** 金色融合进化定义（双前置天赋 Lv.1 即可融合） */
export interface FusionDefinition {
  id: FusionId;
  name: string;
  icon: string;
  requires: [SkillId, SkillId];
  desc: string;
}

/** 武器稀有度（元气骑士五档配色 + 金色超武） */
export type WeaponRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';

/** 6 把 CC0 32×32 精绘控场传奇神器 ID */
export type WeaponId =
  | 'singing_sword'
  | 'arc_blade'
  | 'pulse_cannon'
  | 'reaper_scythe'
  | 'frost_starblade'
  | 'storm_bow';

/** 武器进化阶段：0 = 基础，1~3 = 心流进化 */
export type WeaponStage = 0 | 1 | 2 | 3;

/** 武器定义（支持自动进化形态） */
export interface WeaponDefinition {
  id: WeaponId;
  name: string;
  rarity: WeaponRarity;
  rarityLabel: string;
  rarityColor: string;
  icon: string;
  /** 真实 CC0 像素武器图标 PNG 路径 */
  iconSrc: string;
  typeLabel: string;
  style: AttackStyle;
  color: string;
  desc: string;
  /** 进化为超武所需的共鸣基础天赋 */
  evolveSkillId: SkillId;
  /** 超武进化后的名称 */
  evolvedName: string;
  /** 超武进化后的强化说明 */
  evolvedDesc: string;
  /** 是否已完成超武进化 */
  evolved?: boolean;
}

/** 怪物视觉与生态种类（10 种差异化普通怪 + 暗黑精英/Boss） */
export type EnemyKind =
  | 'goblin'
  | 'skeleton'
  | 'flying_eye'
  | 'mushroom'
  | 'light_bandit'
  | 'heavy_bandit'
  | 'slime'
  | 'bat'
  | 'rat'
  | 'mimic'
  | 'elite'
  | 'boss_wizard'
  | 'boss_prism'
  | 'boss_golem'
  | 'boss_executioner'
  | 'boss_bringer'
  | 'boss_nightborne'
  | 'boss_wraith';

/** 植物大战僵尸式波次状态机 */
export type WavePhase = 'spawning' | 'clearing' | 'boss_intro' | 'boss_fight';

/** 敌人实体 */
export interface Enemy {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  word: string;
  typedIndex: number;
  speed: number;
  /** 击退倍率（>1 脆皮易击飞，<1 重甲抗击退） */
  knockResist: number;
  /** 是否空中单位（免疫地面业火池灼烧，但弱冰霜冻结时长 +50%） */
  flying: boolean;
  /** 经验值倍率 */
  xpScale: number;
  /** 蛇形侧翼轨迹振幅（飞行魔眼专属） */
  curveAmp: number;
  curveFreq: number;
  /** 轻甲盗贼周期冲刺计时器 */
  dashCooldown: number;
  dashActiveTimer: number;
  /** 重甲强盗半血狂暴状态 */
  enraged: boolean;
  isElite: boolean;
  /** 是否为波次大 Boss（多段连词血条） */
  isBoss?: boolean;
  /** 是否为 Boss 暗影飞弹（参与索敌/词框，但无尸体、拦截即爆碎） */
  isBossProjectile?: boolean;
  /** Boss 剩余词段数（含当前词，击破当前词切换下一词） */
  bossPhasesRemaining?: number;
  bossPhasesTotal?: number;
  /** Boss 分裂技能剩余冷却（秒） */
  bossSkillCooldown?: number;
  /** Boss 分裂技能完整冷却（秒） */
  bossSkillCooldownMax?: number;
  /** 技能减 CD / 施放后的短促高亮计时（秒） */
  bossSkillCdFlashTimer?: number;
  /** Boss 施法动作 attack1 播放计时（秒） */
  bossCastAnimTimer?: number;
  /** Boss 下一次施放的技能（虚空光束 / 致盲 / 分裂 / 暗影飞弹轮换） */
  bossNextSkill?: 'split' | 'missiles' | 'beam' | 'blind';
  /** 波次 Boss 技能轮换步进索引 */
  bossSkillStep?: number;
  /** Boss 投射物视觉风格 */
  bossProjectileStyle?: BossProjectileStyle;
  /** Boss 蓄力大招视觉风格 */
  bossBeamStyle?: BossBeamStyle;
  /** 是否为亡灵处刑者的处刑死印 */
  isBossDeathMark?: boolean;
  /** 是否为死亡使者的暗影咒柱 */
  isBossPillar?: boolean;
  /** 是否为暗夜魔剑士的幻影分身 */
  isBossClone?: boolean;
  /** Boss 破招眩晕剩余时间（秒） */
  bossStunTimer?: number;
  /** 棱镜 Boss 虚空光束蓄力剩余时间（秒） */
  bossBeamCharge?: number;
  /** 棱镜 Boss 虚空光束蓄力总时长（秒） */
  bossBeamChargeMax?: number;
  /** 棱镜 Boss 虚空光束发射视觉残留时间（秒） */
  bossBeamFireTimer?: number;
  /** 棱镜 Boss 虚空光束瞄准角度（弧度） */
  bossBeamTargetAngle?: number;
  /** 是否为 Boss 虚空光束的打断核心（敲完即打断光束） */
  isBossBeamCore?: boolean;
  /** 归属 Boss ID（用于光束打断联动） */
  bossBeamOwnerId?: number;
  /** 是否由 Boss 分裂技能召唤出的小怪 */
  isBossMinion?: boolean;
  /** Boss 召唤小怪 / 飞弹登场缓冲剩余时间（秒），期间移速 0.5× */
  spawnGraceTimer?: number;
  /** 石魔 Boss 当前施法动作序列帧 */
  bossActionAnim?: 'ranged' | 'slam' | 'laser_cast' | 'armor_buff' | null;
  /** 半血转阶段无敌：期间不可锁定、不可打字、不可受伤 */
  bossInvulnerable?: boolean;
  /** 转阶段是否已触发（每位 Boss 仅一次） */
  bossIntermissionDone?: boolean;
  /** 顺时针最外圈巡航进度 [0, 4) */
  bossPerimeterT?: number;
  /** 是否为转阶段星渊水晶 */
  isBossCrystal?: boolean;
  /** 星渊水晶归属 Boss ID */
  crystalOwnerId?: number;
  /** 星渊水晶自爆倒计时（秒） */
  crystalTimer?: number;
  /** 星渊水晶倒计时上限（秒） */
  crystalMaxTimer?: number;
  /** 精英怪是否仍持有能量护盾（击破时触发碎盾特效） */
  shieldActive: boolean;
  /** 触发精英怪的薄弱字母 */
  weakKey?: Letter;
  /** 受击闪白计时器（秒） */
  flashTimer: number;
  /** 受击动作序列帧计时器（秒） */
  hitAnimTimer: number;
  /** 冰霜冻结剩余时间（秒） */
  freezeTimer: number;
  /** 解冻后的冰冻免疫计时（防止被 6 武器/圣环无限永冻在原地） */
  freezeImmuneTimer?: number;
  /** 业火灼烧累计时长（满阈值直接焚毁普通怪） */
  burnAccum: number;
  /** 挤压拉伸缩放 */
  scaleX: number;
  scaleY: number;
  /** 击退速度 */
  knockX: number;
  knockY: number;
  /** 视觉动画相位 */
  animPhase: number;
  /** 是否已完整进入可视战斗区（入场后受空气墙限制，不会被击退飞出屏幕） */
  hasEnteredArena?: boolean;
  /** 是否存活 */
  alive: boolean;
}

/** 攻击弹道形态（6 把传奇神器差异化渲染） */
export type AttackStyle =
  | 'blade_wave'
  | 'pierce_laser'
  | 'rocket'
  | 'blood_whip'
  | 'crystal_katana'
  | 'prism_bow'
  | 'homing_orb';

/** 重力黑洞漩涡实体（持续牵引附近敌人向中心聚拢，融合后结束时核爆） */
export interface GravityWell {
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
  supernova: boolean;
}

/** 贯穿全屏离子激光特效 */
export interface LaserBeamFx {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  life: number;
  maxLife: number;
}

/** 战场互动机关类型 */
export type PropKind = 'barrel' | 'frost_totem' | 'chest_mimic';

/** 战场互动机关实体（与怪物共享严格唯一首字母池，绝不误锁） */
export interface ArenaProp {
  id: number;
  kind: PropKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  word: string;
  typedIndex: number;
  life: number;
  maxLife: number;
  flashTimer: number;
  alive: boolean;
}

/** 晶蟹太刀像素寒冰地刺特效 */
export interface IceSpikeFx {
  x: number;
  y: number;
  height: number;
  life: number;
  maxLife: number;
}

/** 子弹 / 剑气 / 苦无 / 冰枪（对象池复用） */
export interface Bullet {
  active: boolean;
  startX: number;
  startY: number;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
  maxLife: number;
  style: AttackStyle;
  spin: number;
}

/** 粒子（对象池复用，支持火花与细长条状定向喷射粒子） */
export interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  length: number;
  color: string;
  life: number;
  maxLife: number;
  gravity: number;
  drag: number;
  elongated: boolean;
}

/** 浮动文字（对象池复用） */
export interface FloatingText {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

/** 经验球 */
export interface XpOrb {
  x: number;
  y: number;
  vx: number;
  vy: number;
  value: number;
  isEliteDrop: boolean;
  /** 掉落散开短暂延迟后全图自动吸附 */
  age: number;
}

/** 业火地面火池（🔥 业火羁绊：持续灼烧减速，4/6 层蓄能引爆尸爆） */
export interface FireZone {
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
  /** 距离尸爆引爆的倒计时（null 表示仅灼烧不引爆） */
  detonateIn: number | null;
  canChain: boolean;
}

/** 全屏十字居合斩特效（⚔️ 剑气 6 层终极质变） */
export interface CrossSlashFx {
  x: number;
  y: number;
  life: number;
  maxLife: number;
  color: string;
}

/** 刀光残影（支持像素序列帧 PNG 播放） */
export interface SlashEffect {
  x: number;
  y: number;
  angle: number;
  radius: number;
  color: string;
  isElite: boolean;
  life: number;
  maxLife: number;
}

/** 地面像素溅射残痕（随尸体一同在地面层渐隐） */
export interface GroundDecal {
  x: number;
  y: number;
  color: string;
  life: number;
  maxLife: number;
  dots: Array<{ dx: number; dy: number; size: number }>;
}

/** 怪物死亡倒地与 2 秒尸体残留实体 */
export interface Corpse {
  kind: EnemyKind;
  x: number;
  y: number;
  flipX: boolean;
  isElite: boolean;
  animElapsed: number;
  animDuration: number;
  lingerRemaining: number;
  lingerTotal: number;
}

/** 闪电弧线 */
export interface LightningArc {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  life: number;
  maxLife: number;
}

/** 冲击波圆环（EMP / 冰环 / 尸爆） */
export interface ShockwaveRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
}

/** 顶层 HUD 实时快照 */
export interface HudSnapshot {
  heroId: HeroId;
  heroName: string;
  hp: number;
  maxHp: number;
  level: number;
  wave: number;
  bossActive: boolean;
  xp: number;
  xpToNext: number;
  kills: number;
  killStreak: number;
  combo: number;
  maxCombo: number;
  wpm: number;
  accuracy: number;
  elapsedSec: number;
  jamRemaining: number;
  /** Boss 致盲剩余时长（秒） */
  blindRemaining: number;
  empUnlocked: boolean;
  empCooldownRatio: number;
  /** 击杀 Boss 奖励的主动清屏技能次数（按空格触发） */
  screenClearCharges: number;
  slowMoActive: boolean;
  weakestKey: Letter;
  /** 当前心流槽进度 */
  flow: number;
  /** 当前阶段的心流槽上限 */
  flowTarget: number;
  /** 武器自动进化阶段 */
  weaponStage: WeaponStage;
  weapons: WeaponDefinition[];
  activeWeaponIndex: number;
  paused: boolean;
  gameOver: boolean;
}

/** 本局单键诊断统计 */
export interface RunKeyDiagnosis {
  letter: Letter;
  hits: number;
  misses: number;
  avgLatencyMs: number;
  errorRate: number;
  riskScore: number;
}

/** 战后盲打诊断报告 */
export interface GameOverReport {
  victory: boolean;
  survivedSec: number;
  kills: number;
  eliteKills: number;
  level: number;
  weaponStage: WeaponStage;
  wpm: number;
  accuracy: number;
  maxCombo: number;
  totalKeystrokes: number;
  culprits: RunKeyDiagnosis[];
  recommendedFocusKey: Letter;
}
