import { audioManager } from '../audio/AudioManager';
import { chiptuneBgm } from '../audio/ChiptuneBgm';
import { KeybrEngine } from '../engine/KeybrEngine';
import { LETTER_UNLOCK_ORDER, Letter } from '../engine/types';
import { DungeonBackground } from './DungeonBackground';
import {
  applyBossSkillMistakePenalty,
  BOSS_COUNTER_STUN_SEC,
  BOSS_CRYSTAL_COUNT,
  BOSS_CRYSTAL_WORD_MAX_LEN,
  BOSS_CRYSTAL_WORD_MIN_LEN,
  BOSS_ENRAGED_CD_TICK_SCALE,
  BOSS_INTERMISSION_INITIAL_HARASS_CD,
  BOSS_MINION_CAP,
  BOSS_MISTAKE_CD_PENALTY,
  BOSS_P2_INITIAL_SKILL_CD,
  BOSS_PILLAR_BREAK_CD_DELAY,
  BOSS_PILLAR_CD_BOOST,
  BOSS_PILLAR_COUNT,
  BOSS_SKILL_COOLDOWN_MAX,
  BOSS_SKILL_FLASH_DURATION,
  BOSS_SPAWN_GRACE_SEC,
  BOSS_SPAWN_GRACE_SPEED_SCALE,
  BOSS_SPLIT_COUNT,
  BossBeamStyle,
  BossProjectileStyle,
  BossSkillId,
  buildBossPhrase,
  getBossNextSkillPreview,
  getBossPatrolBounds as computeBossPatrolBounds,
  getBossSkillKit,
  getPerimeterPoint,
  getSpriteAnchorOffset,
  getWaveConfig,
  getWaveBossKind,
  getWaveBossName,
  pickShortMissileWord,
  pickThreeLetterWord,
  pickTwoLetterWord,
  resolveSpacebarAction,
  tickBossSkillCooldown,
  WaveBossKind,
} from './bossMechanics';
import {
  ENEMY_ARCHETYPES,
  getHeroById,
  HeroDefinition,
  rollEnemyArchetype,
} from './heroes';
import { JuiceManager } from './JuiceManager';
import { ObjectPool } from './ObjectPool';
import {
  getAvailableFusions,
  SKILL_POOL,
} from './skills';
import { SpriteAnimator, SpriteSheetConfig } from './SpriteAnimator';
import {
  getTintedSpriteCanvas,
  getWhiteSilhouetteCanvas,
} from './spriteTintCache';
import {
  ArenaProp,
  AttackStyle,
  Bullet,
  Corpse,
  CrossSlashFx,
  Enemy,
  EnemyKind,
  FireZone,
  FusionId,
  GameOverReport,
  GravityWell,
  HeroId,
  HudSnapshot,
  IceSpikeFx,
  LaserBeamFx,
  PropKind,
  RunKeyDiagnosis,
  SkillId,
  WeaponDefinition,
  WeaponStage,
  WavePhase,
  XpOrb,
} from './types';
import {
  createEvolvedWeapon,
  getStarterWeaponForHero,
} from './weapons';

export interface RoguelikeCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onGameOver: (report: GameOverReport) => void;
}

const BOSS_INTRO_DURATION = 1.4;
const BOSS_CAST_ANIM_DURATION = 0.62;

interface RunLetterBucket {
  hits: number;
  misses: number;
  latencySum: number;
  latencyCount: number;
}

interface EnemyDashProfile {
  interval: number;
  duration: number;
  speedMult: number;
}

interface EnemyVisualProfile {
  /** 可见像素宽度 / 绘制尺寸 */
  width: number;
  /** 可见像素高度 / 绘制尺寸 */
  height: number;
  /** 可见像素中心相对帧中心的横向偏移 / 绘制尺寸 */
  centerX: number;
  /** 可见像素中心相对帧中心的纵向偏移 / 绘制尺寸 */
  centerY: number;
}

interface EnemyVisualBounds {
  cx: number;
  cy: number;
  halfW: number;
  halfH: number;
}

const ENEMY_DASH_PROFILES: Partial<Record<EnemyKind, EnemyDashProfile>> = {
  light_bandit: { interval: 2.8, duration: 0.42, speedMult: 2.05 },
  slime: { interval: 2.45, duration: 0.32, speedMult: 1.55 },
  rat: { interval: 1.75, duration: 0.22, speedMult: 2.35 },
  mimic: { interval: 4.6, duration: 0.56, speedMult: 1.8 },
};

const ENEMY_ACCENT_COLORS: Record<EnemyKind, string> = {
  goblin: '#4ade80',
  skeleton: '#cbd5e1',
  flying_eye: '#c084fc',
  mushroom: '#a3e635',
  light_bandit: '#fbbf24',
  heavy_bandit: '#fb7185',
  slime: '#86efac',
  bat: '#a78bfa',
  rat: '#f59e0b',
  mimic: '#fde047',
  elite: '#f43f5e',
  boss_wizard: '#c084fc',
  boss_prism: '#f59e0b',
  boss_golem: '#22d3ee',
  boss_executioner: '#4ade80',
  boss_bringer: '#a855f7',
  boss_nightborne: '#d946ef',
  boss_wraith: '#4ade80',
};

const NORMAL_ENEMY_DRAW_SIZES: Record<Exclude<EnemyKind, 'elite'>, number> = {
  goblin: 112,
  skeleton: 112,
  flying_eye: 112,
  mushroom: 112,
  light_bandit: 64,
  heavy_bandit: 64,
  slime: 300,
  bat: 112,
  rat: 92,
  mimic: 280,
  boss_wizard: 280,
  boss_prism: 196,
  boss_golem: 270,
  boss_executioner: 230,
  boss_bringer: 310,
  boss_nightborne: 260,
  boss_wraith: 108,
};

/** 从实际序列帧的 alpha 包围盒测得，只用于视觉标记，不参与碰撞判定 */
const ENEMY_VISUAL_PROFILES: Record<EnemyKind, EnemyVisualProfile> = {
  goblin: { width: 0.2533, height: 0.2533, centerX: 0, centerY: 0.0467 },
  skeleton: { width: 0.3, height: 0.34, centerX: 0.05, centerY: 0.0033 },
  flying_eye: { width: 0.28, height: 0.22, centerX: 0.0133, centerY: 0.01 },
  mushroom: { width: 0.1733, height: 0.26, centerX: 0, centerY: 0.0433 },
  light_bandit: {
    width: 0.7292,
    height: 0.75,
    centerX: -0.0104,
    centerY: 0.1042,
  },
  heavy_bandit: {
    width: 0.7083,
    height: 0.7708,
    centerX: -0.0208,
    centerY: 0.0938,
  },
  slime: { width: 0.25, height: 0.1218, centerX: -0.0288, centerY: -0.0032 },
  bat: { width: 0.7701, height: 0.6322, centerX: 0.046, centerY: 0 },
  rat: { width: 0.8429, height: 0.2857, centerX: -0.0357, centerY: 0 },
  mimic: { width: 0.3219, height: 0.2329, centerX: 0.0377, centerY: -0.0479 },
  elite: { width: 0.22, height: 0.25, centerX: 0.03, centerY: 0.02 },
  boss_wizard: {
    width: 0.228,
    height: 0.416,
    centerX: 0.046,
    centerY: -0.04,
  },
  boss_prism: {
    width: 0.9,
    height: 0.92,
    centerX: 0,
    centerY: 0,
  },
  boss_golem: {
    width: 0.48,
    height: 0.47,
    centerX: -0.01,
    centerY: -0.035,
  },
  boss_executioner: {
    width: 0.45,
    height: 0.62,
    centerX: 0.065,
    centerY: 0.02,
  },
  boss_bringer: {
    width: 0.34,
    height: 0.6,
    centerX: 0.242,
    centerY: 0.192,
  },
  boss_nightborne: {
    width: 0.47,
    height: 0.37,
    centerX: -0.052,
    centerY: 0.119,
  },
  boss_wraith: {
    width: 0.22,
    height: 0.42,
    centerX: -0.02,
    centerY: 0.06,
  },
};

const DEFAULT_FACING_LEFT = new Set<EnemyKind>([
  'elite',
  'light_bandit',
  'heavy_bandit',
  'boss_bringer',
]);

function isWaveBossKind(kind: EnemyKind): kind is WaveBossKind {
  return (
    kind === 'boss_golem' ||
    kind === 'boss_executioner' ||
    kind === 'boss_bringer' ||
    kind === 'boss_nightborne'
  );
}

const ENEMY_TAG_CHAR_WIDTH = 9.6;
const ENEMY_TAG_PAD_X = 9;
const ENEMY_TAG_WORD_H = 24;
const ENEMY_TAG_BAR_GAP = 2;
const ENEMY_TAG_BAR_H = 5;
const ENEMY_TAG_HEIGHT =
  ENEMY_TAG_WORD_H + ENEMY_TAG_BAR_GAP + ENEMY_TAG_BAR_H;
const BOSS_SKILL_BAR_GAP = 2;
const BOSS_SKILL_BAR_H = 4;
const BOSS_TAG_SKILL_EXTRA = BOSS_SKILL_BAR_GAP + BOSS_SKILL_BAR_H;
const ENEMY_TAG_OFFSET_Y = 40;

/**
 * 原生 HTML5 Canvas 2D 一次性打字街机引擎
 * 词库、精英怪与敌人速度完全由 KeybrEngine 的盲打数据驱动。
 */
export class RoguelikeGame {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly engine: KeybrEngine;
  private readonly callbacks: RoguelikeCallbacks;

  private readonly juice = new JuiceManager();
  private readonly dungeonBg = new DungeonBackground();
  private readonly bulletPool: ObjectPool<Bullet>;

  /** 序列帧播放器（默认内置加载 CC0 暗黑像素风 Martial Hero & Monsters Creatures Fantasy） */
  public readonly playerSprite = new SpriteAnimator({
    src: '/sprites/hero_idle.png',
    frameWidth: 200,
    frameHeight: 200,
    frameCount: 8,
    fps: 10,
    loop: true,
  });
  public readonly playerAttackSprite = new SpriteAnimator({
    src: '/sprites/hero_attack.png',
    frameWidth: 200,
    frameHeight: 200,
    frameCount: 6,
    fps: 24,
    loop: false,
  });
  public readonly playerAttack2Sprite = new SpriteAnimator({
    src: '/sprites/hero_attack2.png',
    frameWidth: 200,
    frameHeight: 200,
    frameCount: 6,
    fps: 24,
    loop: false,
  });
  public readonly playerHitSprite = new SpriteAnimator({
    src: '/sprites/hero_hit.png',
    frameWidth: 200,
    frameHeight: 200,
    frameCount: 4,
    fps: 16,
    loop: false,
  });
  public readonly playerDeathSprite = new SpriteAnimator({
    src: '/sprites/hero_death.png',
    frameWidth: 200,
    frameHeight: 200,
    frameCount: 6,
    fps: 10,
    loop: false,
  });

  public readonly goblinSprite = new SpriteAnimator({
    src: '/sprites/goblin_run.png',
    frameWidth: 150,
    frameHeight: 150,
    frameCount: 8,
    fps: 12,
    loop: true,
  });
  public readonly goblinHitSprite = new SpriteAnimator({
    src: '/sprites/goblin_hit.png',
    frameWidth: 150,
    frameHeight: 150,
    frameCount: 4,
    fps: 18,
    loop: false,
  });
  public readonly goblinDeathSprite = new SpriteAnimator({
    src: '/sprites/goblin_death.png',
    frameWidth: 150,
    frameHeight: 150,
    frameCount: 4,
    fps: 11,
    loop: false,
  });

  public readonly skeletonSprite = new SpriteAnimator({
    src: '/sprites/skeleton_walk.png',
    frameWidth: 150,
    frameHeight: 150,
    frameCount: 4,
    fps: 9,
    loop: true,
  });
  public readonly skeletonHitSprite = new SpriteAnimator({
    src: '/sprites/skeleton_hit.png',
    frameWidth: 150,
    frameHeight: 150,
    frameCount: 4,
    fps: 18,
    loop: false,
  });
  public readonly skeletonDeathSprite = new SpriteAnimator({
    src: '/sprites/skeleton_death.png',
    frameWidth: 150,
    frameHeight: 150,
    frameCount: 4,
    fps: 11,
    loop: false,
  });

  public readonly flyingEyeSprite = new SpriteAnimator({
    src: '/sprites/flying_eye.png',
    frameWidth: 150,
    frameHeight: 150,
    frameCount: 8,
    fps: 12,
    loop: true,
  });
  public readonly flyingEyeHitSprite = new SpriteAnimator({
    src: '/sprites/flying_eye_hit.png',
    frameWidth: 150,
    frameHeight: 150,
    frameCount: 4,
    fps: 18,
    loop: false,
  });
  public readonly flyingEyeDeathSprite = new SpriteAnimator({
    src: '/sprites/flying_eye_death.png',
    frameWidth: 150,
    frameHeight: 150,
    frameCount: 4,
    fps: 11,
    loop: false,
  });

  public readonly eliteSprite = new SpriteAnimator({
    src: '/sprites/elite_run.png',
    frameWidth: 200,
    frameHeight: 200,
    frameCount: 8,
    fps: 12,
    loop: true,
  });
  public readonly eliteHitSprite = new SpriteAnimator({
    src: '/sprites/elite_hit.png',
    frameWidth: 200,
    frameHeight: 200,
    frameCount: 3,
    fps: 18,
    loop: false,
  });
  public readonly eliteDeathSprite = new SpriteAnimator({
    src: '/sprites/elite_death.png',
    frameWidth: 200,
    frameHeight: 200,
    frameCount: 7,
    fps: 12,
    loop: false,
  });

  // 新增 3 种差异化普通怪序列帧：毒菇怪、轻甲盗贼、重甲强盗
  public readonly mushroomSprite = new SpriteAnimator({
    src: '/sprites/mushroom_run.png',
    frameWidth: 150,
    frameHeight: 150,
    frameCount: 8,
    fps: 11,
    loop: true,
  });
  public readonly mushroomHitSprite = new SpriteAnimator({
    src: '/sprites/mushroom_hit.png',
    frameWidth: 150,
    frameHeight: 150,
    frameCount: 4,
    fps: 18,
    loop: false,
  });
  public readonly mushroomDeathSprite = new SpriteAnimator({
    src: '/sprites/mushroom_death.png',
    frameWidth: 150,
    frameHeight: 150,
    frameCount: 4,
    fps: 11,
    loop: false,
  });

  public readonly lightBanditSprite = new SpriteAnimator({
    src: '/sprites/light_bandit_sheet.png',
    frameWidth: 48,
    frameHeight: 48,
    frameCount: 8,
    row: 1,
    startCol: 0,
    fps: 12,
    loop: true,
  });
  public readonly lightBanditHitSprite = new SpriteAnimator({
    src: '/sprites/light_bandit_sheet.png',
    frameWidth: 48,
    frameHeight: 48,
    frameCount: 2,
    row: 4,
    startCol: 0,
    fps: 16,
    loop: false,
  });
  public readonly lightBanditDeathSprite = new SpriteAnimator({
    src: '/sprites/light_bandit_sheet.png',
    frameWidth: 48,
    frameHeight: 48,
    frameCount: 3,
    row: 4,
    startCol: 1,
    fps: 10,
    loop: false,
  });

  public readonly heavyBanditSprite = new SpriteAnimator({
    src: '/sprites/heavy_bandit_sheet.png',
    frameWidth: 48,
    frameHeight: 48,
    frameCount: 8,
    row: 1,
    startCol: 0,
    fps: 10,
    loop: true,
  });
  public readonly heavyBanditHitSprite = new SpriteAnimator({
    src: '/sprites/heavy_bandit_sheet.png',
    frameWidth: 48,
    frameHeight: 48,
    frameCount: 2,
    row: 4,
    startCol: 0,
    fps: 16,
    loop: false,
  });
  public readonly heavyBanditDeathSprite = new SpriteAnimator({
    src: '/sprites/heavy_bandit_sheet.png',
    frameWidth: 48,
    frameHeight: 48,
    frameCount: 3,
    row: 4,
    startCol: 1,
    fps: 10,
    loop: false,
  });

  // 新增 4 种 CC0 怪物：史莱姆、蝙蝠、鼠群、噬人宝箱
  public readonly slimeSprite = new SpriteAnimator({
    src: '/assets/third-party/luizmelo/monsters-creatures-fantasy-2/slime/walk.png',
    frameWidth: 156,
    frameHeight: 156,
    frameCount: 6,
    fps: 9,
    loop: true,
  });
  public readonly slimeHitSprite = new SpriteAnimator({
    src: '/assets/third-party/luizmelo/monsters-creatures-fantasy-2/slime/hurt.png',
    frameWidth: 156,
    frameHeight: 156,
    frameCount: 3,
    fps: 18,
    loop: false,
  });
  public readonly slimeDeathSprite = new SpriteAnimator({
    src: '/assets/third-party/luizmelo/monsters-creatures-fantasy-2/slime/death.png',
    frameWidth: 156,
    frameHeight: 156,
    frameCount: 11,
    fps: 12,
    loop: false,
  });

  public readonly batSprite = new SpriteAnimator({
    src: '/assets/third-party/luizmelo/monsters-creatures-fantasy-2/bat/fly.png',
    frameWidth: 87,
    frameHeight: 87,
    frameCount: 11,
    fps: 14,
    loop: true,
  });
  public readonly batHitSprite = new SpriteAnimator({
    src: '/assets/third-party/luizmelo/monsters-creatures-fantasy-2/bat/hurt.png',
    frameWidth: 87,
    frameHeight: 87,
    frameCount: 3,
    fps: 18,
    loop: false,
  });
  public readonly batDeathSprite = new SpriteAnimator({
    src: '/assets/third-party/luizmelo/monsters-creatures-fantasy-2/bat/death.png',
    frameWidth: 87,
    frameHeight: 87,
    frameCount: 4,
    fps: 12,
    loop: false,
  });

  public readonly ratSprite = new SpriteAnimator({
    src: '/assets/third-party/luizmelo/monsters-creatures-fantasy-2/rat/run.png',
    frameWidth: 70,
    frameHeight: 70,
    frameCount: 8,
    fps: 16,
    loop: true,
  });
  public readonly ratHitSprite = new SpriteAnimator({
    src: '/assets/third-party/luizmelo/monsters-creatures-fantasy-2/rat/hurt.png',
    frameWidth: 70,
    frameHeight: 70,
    frameCount: 3,
    fps: 18,
    loop: false,
  });
  public readonly ratDeathSprite = new SpriteAnimator({
    src: '/assets/third-party/luizmelo/monsters-creatures-fantasy-2/rat/death.png',
    frameWidth: 70,
    frameHeight: 70,
    frameCount: 6,
    fps: 12,
    loop: false,
  });

  public readonly mimicSprite = new SpriteAnimator({
    src: '/assets/third-party/luizmelo/monsters-creatures-fantasy-2/mimic/walk.png',
    frameWidth: 146,
    frameHeight: 146,
    frameCount: 6,
    fps: 8,
    loop: true,
  });
  public readonly mimicHitSprite = new SpriteAnimator({
    src: '/assets/third-party/luizmelo/monsters-creatures-fantasy-2/mimic/hurt.png',
    frameWidth: 146,
    frameHeight: 146,
    frameCount: 3,
    fps: 18,
    loop: false,
  });
  public readonly mimicDeathSprite = new SpriteAnimator({
    src: '/assets/third-party/luizmelo/monsters-creatures-fantasy-2/mimic/death.png',
    frameWidth: 146,
    frameHeight: 146,
    frameCount: 6,
    fps: 11,
    loop: false,
  });

  // 巨型 Evil Wizard 2 Boss（LuizMelo CC0，250×250 单帧，默认朝右）
  public readonly bossWizardIdleSprite = new SpriteAnimator({
    src: '/assets/third-party/luizmelo/evil-wizard-2/idle.png',
    frameWidth: 250,
    frameHeight: 250,
    frameCount: 8,
    fps: 9,
    loop: true,
  });
  public readonly bossWizardRunSprite = new SpriteAnimator({
    src: '/assets/third-party/luizmelo/evil-wizard-2/run.png',
    frameWidth: 250,
    frameHeight: 250,
    frameCount: 8,
    fps: 10,
    loop: true,
  });
  public readonly bossWizardAttackSprite = new SpriteAnimator({
    src: '/assets/third-party/luizmelo/evil-wizard-2/attack1.png',
    frameWidth: 250,
    frameHeight: 250,
    frameCount: 8,
    fps: 13,
    loop: false,
  });
  public readonly bossWizardHitSprite = new SpriteAnimator({
    src: '/assets/third-party/luizmelo/evil-wizard-2/hit.png',
    frameWidth: 250,
    frameHeight: 250,
    frameCount: 3,
    fps: 16,
    loop: false,
  });
  public readonly bossWizardDeathSprite = new SpriteAnimator({
    src: '/assets/third-party/luizmelo/evil-wizard-2/death.png',
    frameWidth: 250,
    frameHeight: 250,
    frameCount: 7,
    fps: 10,
    loop: false,
  });

  // 远古机甲石魔 Boss（Kronovi-，100×100 单帧，10×10 网格，默认朝右）
  public readonly bossGolemIdleSprite = new SpriteAnimator({
    src: '/assets/third-party/kronovi/mecha-stone-golem/character_sheet.png',
    frameWidth: 100,
    frameHeight: 100,
    frameCount: 4,
    row: 0,
    fps: 8,
    loop: true,
  });
  public readonly bossGolemGlowingSprite = new SpriteAnimator({
    src: '/assets/third-party/kronovi/mecha-stone-golem/character_sheet.png',
    frameWidth: 100,
    frameHeight: 100,
    frameCount: 8,
    row: 1,
    fps: 12,
    loop: true,
  });
  public readonly bossGolemRangedSprite = new SpriteAnimator({
    src: '/assets/third-party/kronovi/mecha-stone-golem/character_sheet.png',
    frameWidth: 100,
    frameHeight: 100,
    frameCount: 9,
    row: 2,
    fps: 14,
    loop: false,
  });
  public readonly bossGolemBlockSprite = new SpriteAnimator({
    src: '/assets/third-party/kronovi/mecha-stone-golem/character_sheet.png',
    frameWidth: 100,
    frameHeight: 100,
    frameCount: 8,
    row: 3,
    fps: 10,
    loop: true,
  });
  public readonly bossGolemSlamSprite = new SpriteAnimator({
    src: '/assets/third-party/kronovi/mecha-stone-golem/character_sheet.png',
    frameWidth: 100,
    frameHeight: 100,
    frameCount: 7,
    row: 4,
    fps: 12,
    loop: false,
  });
  public readonly bossGolemLaserCastSprite = new SpriteAnimator({
    src: '/assets/third-party/kronovi/mecha-stone-golem/character_sheet.png',
    frameWidth: 100,
    frameHeight: 100,
    frameCount: 7,
    row: 5,
    fps: 12,
    loop: false,
  });
  public readonly bossGolemArmorBuffSprite = new SpriteAnimator({
    src: '/assets/third-party/kronovi/mecha-stone-golem/character_sheet.png',
    frameWidth: 100,
    frameHeight: 100,
    frameCount: 10,
    row: 6,
    fps: 12,
    loop: false,
  });
  public readonly bossGolemDeathSprite = new SpriteAnimator({
    src: '/assets/third-party/kronovi/mecha-stone-golem/character_sheet.png',
    frameWidth: 100,
    frameHeight: 100,
    frameCount: 10,
    row: 7,
    fps: 12,
    loop: false,
  });

  // 亡灵处刑者 Boss（Kronovi-，100×100 单帧，默认朝右）
  public readonly bossExecutionerIdleSprite = new SpriteAnimator({
    src: '/assets/third-party/kronovi/undead-executioner/idle.png',
    frameWidth: 100,
    frameHeight: 100,
    frameCount: 4,
    fps: 7,
    loop: true,
  });
  public readonly bossExecutionerEnragedSprite = new SpriteAnimator({
    src: '/assets/third-party/kronovi/undead-executioner/idle2.png',
    frameWidth: 100,
    frameHeight: 100,
    frameCount: 8,
    fps: 9,
    loop: true,
  });
  public readonly bossExecutionerAttackSprite = new SpriteAnimator({
    src: '/assets/third-party/kronovi/undead-executioner/attacking.png',
    frameWidth: 100,
    frameHeight: 100,
    frameCount: 13,
    fps: 14,
    loop: false,
  });
  public readonly bossExecutionerSkillSprite = new SpriteAnimator({
    src: '/assets/third-party/kronovi/undead-executioner/skill1.png',
    frameWidth: 100,
    frameHeight: 100,
    frameCount: 12,
    fps: 13,
    loop: false,
  });
  public readonly bossExecutionerSummonSprite = new SpriteAnimator({
    src: '/assets/third-party/kronovi/undead-executioner/summon.png',
    frameWidth: 100,
    frameHeight: 100,
    frameCount: 5,
    fps: 10,
    loop: false,
  });
  public readonly bossExecutionerDeathSprite = new SpriteAnimator({
    src: '/assets/third-party/kronovi/undead-executioner/death.png',
    frameWidth: 100,
    frameHeight: 100,
    frameCount: 18,
    fps: 13,
    loop: false,
  });

  // 死亡使者 Boss（Clembod，140×93 宽幅单帧，默认朝左，必须保持 140:93）
  public readonly bossBringerIdleSprite = new SpriteAnimator({
    src: '/assets/third-party/clembod/bringer-of-death/idle.png',
    frameWidth: 140,
    frameHeight: 93,
    frameCount: 8,
    fps: 8,
    loop: true,
  });
  public readonly bossBringerWalkSprite = new SpriteAnimator({
    src: '/assets/third-party/clembod/bringer-of-death/walk.png',
    frameWidth: 140,
    frameHeight: 93,
    frameCount: 8,
    fps: 10,
    loop: true,
  });
  public readonly bossBringerAttackSprite = new SpriteAnimator({
    src: '/assets/third-party/clembod/bringer-of-death/attack.png',
    frameWidth: 140,
    frameHeight: 93,
    frameCount: 10,
    fps: 13,
    loop: false,
  });
  public readonly bossBringerCastSprite = new SpriteAnimator({
    src: '/assets/third-party/clembod/bringer-of-death/cast.png',
    frameWidth: 140,
    frameHeight: 93,
    frameCount: 9,
    fps: 11,
    loop: false,
  });
  public readonly bossBringerHurtSprite = new SpriteAnimator({
    src: '/assets/third-party/clembod/bringer-of-death/hurt.png',
    frameWidth: 140,
    frameHeight: 93,
    frameCount: 3,
    fps: 16,
    loop: false,
  });
  public readonly bossBringerDeathSprite = new SpriteAnimator({
    src: '/assets/third-party/clembod/bringer-of-death/death.png',
    frameWidth: 140,
    frameHeight: 93,
    frameCount: 10,
    fps: 11,
    loop: false,
  });

  // 暗夜魔剑士 Boss（CreativeKind，80×80 单帧，5 行序列帧，默认朝右）
  public readonly bossNightborneIdleSprite = new SpriteAnimator({
    src: '/assets/third-party/creativekind/nightborne-warrior/sheet.png',
    frameWidth: 80,
    frameHeight: 80,
    frameCount: 9,
    row: 0,
    fps: 10,
    loop: true,
  });
  public readonly bossNightborneRunSprite = new SpriteAnimator({
    src: '/assets/third-party/creativekind/nightborne-warrior/sheet.png',
    frameWidth: 80,
    frameHeight: 80,
    frameCount: 6,
    row: 1,
    fps: 12,
    loop: true,
  });
  public readonly bossNightborneAttackSprite = new SpriteAnimator({
    src: '/assets/third-party/creativekind/nightborne-warrior/sheet.png',
    frameWidth: 80,
    frameHeight: 80,
    frameCount: 12,
    row: 2,
    fps: 16,
    loop: false,
  });
  public readonly bossNightborneHurtSprite = new SpriteAnimator({
    src: '/assets/third-party/creativekind/nightborne-warrior/sheet.png',
    frameWidth: 80,
    frameHeight: 80,
    frameCount: 5,
    row: 3,
    fps: 16,
    loop: false,
  });
  public readonly bossNightborneDeathSprite = new SpriteAnimator({
    src: '/assets/third-party/creativekind/nightborne-warrior/sheet.png',
    frameWidth: 80,
    frameHeight: 80,
    frameCount: 23,
    row: 4,
    fps: 15,
    loop: false,
  });

  // 亡灵处刑者专属幽灵侍从（Kronovi-，50×50 单帧）
  public readonly bossWraithIdleSprite = new SpriteAnimator({
    src: '/assets/third-party/kronovi/undead-executioner/summonIdle.png',
    frameWidth: 50,
    frameHeight: 50,
    frameCount: 4,
    fps: 9,
    loop: true,
  });
  public readonly bossWraithDeathSprite = new SpriteAnimator({
    src: '/assets/third-party/kronovi/undead-executioner/summonDeath.png',
    frameWidth: 50,
    frameHeight: 50,
    frameCount: 5,
    fps: 12,
    loop: false,
  });

  // 真实 CC0 / 开源像素弹道、特效与旋转金币贴图
  private readonly fxFireballImg = new Image();
  private readonly fxMagicOrbImg = new Image();
  private readonly fxSlashImg = new Image();
  private readonly fxLightningImg = new Image();
  private readonly fxFireImg = new Image();
  private readonly fxIceBlockImg = new Image();
  private readonly fxRingImg = new Image();
  private readonly wpnKunaiImg = new Image();
  private readonly wpnBibleImg = new Image();
  private readonly xpCoinImgs: HTMLImageElement[] = [];
  private readonly propBarrelImg = new Image();
  private readonly propTotemImg = new Image();
  private readonly propChestImg = new Image();
  private readonly bossPrismIdleImg = new Image();
  private readonly bossPrismCastImg = new Image();
  private readonly bossGolemArmImg = new Image();

  private currentHero: HeroDefinition = getHeroById('samurai');
  private playerAttackTimer = 0;
  private playerAttackVariant: 1 | 2 = 1;
  private playerHitAnimTimer = 0;
  private playerFacingLeft = false;

  private rafId: number | null = null;
  private lastFrameMs = 0;
  private width = 960;
  private height = 600;
  private dpr = 1;

  // 游戏核心状态
  private running = false;
  private paused = false;
  private gameOver = false;
  private elapsedSec = 0;

  // 玩家状态（居中）
  private playerHp = 5;
  private playerMaxHp = 5;
  private playerInvulnTimer = 0;
  private playerScaleX = 1;
  private playerScaleY = 1;
  private playerAimAngle = 0;
  private playerRecoil = 0;

  // 单局进度、波次、自动技能与心流进化
  private level = 1;
  private wave = 1;
  private wavePhase: WavePhase = 'spawning';
  private waveQuota = getWaveConfig(1).quota;
  private waveSpawnedCount = 0;
  private bossIntroTimer = 0;
  private bossIntroX = 0;
  private bossIntroY = 0;
  private xp = 0;
  private xpToNext = 130;
  private flow = 0;
  private flowTarget = 100;
  private weaponStage: WeaponStage = 0;
  private autoSkillCursor = 0;
  private skillLevels = new Map<SkillId, number>();
  private activeFusions = new Set<FusionId>();

  // 唯一手持主武器（取消副手与 6 武器齐射，专注单把传奇控场神器）
  private weapons: WeaponDefinition[] = [getStarterWeaponForHero('samurai')];
  private activeWeaponIndex = 0;

  // 战斗实体
  private nextEnemyId = 1;
  private enemies: Enemy[] = [];
  private corpses: Corpse[] = [];
  private fireZones: FireZone[] = [];
  private gravityWells: GravityWell[] = [];
  private crossSlashes: CrossSlashFx[] = [];
  private laserBeams: LaserBeamFx[] = [];
  private iceSpikes: IceSpikeFx[] = [];
  private props: ArenaProp[] = [];
  private nextPropId = 1;
  private lockedEnemyId: number | null = null;
  private lockedPropId: number | null = null;
  private xpOrbs: XpOrb[] = [];
  private holyOrbitAngle = 0;
  private holyOrbitHitCooldown = new Map<number, number>();
  /** 击杀 Boss 奖励的一次性全屏清屏技能次数（按空格触发） */
  private screenClearCharges = 0;

  // 刷怪器、互动机关与技能计时
  private spawnTimer = 0.6;
  private propSpawnTimer = 11;
  private propNextIsBarrel = true;
  private mimicSpawnTimer = 18;
  private jamTimer = 0;
  /** Boss 致盲技能剩余时间（秒），期间主角视野收窄为聚光圈 */
  private blindTimer = 0;
  /** 致盲触发瞬间的强闪光计时（秒） */
  private blindFlashTimer = 0;
  /** Boss 空间瞬移残影 */
  private bossAfterimages: Array<{
    x: number;
    y: number;
    life: number;
    maxLife: number;
    kind?: EnemyKind;
    drawWidth?: number;
    drawHeight?: number;
    flipX?: boolean;
  }> = [];
  private empCooldown = 0;

  // 本局盲打统计与战后诊断
  private kills = 0;
  /** 手动敲词击杀数（用于触发万剑归宗/炎核/狂战，防止技能清屏无限滚雪球） */
  private manualKills = 0;
  /** 连续无失误/无受伤击杀数（驱动右上角连杀勋章与阶位短音） */
  private killStreak = 0;
  private eliteKills = 0;
  private combo = 0;
  private maxCombo = 0;
  private runHits = 0;
  private runMisses = 0;
  private runLetterStats = new Map<Letter, RunLetterBucket>();

  private lastHudEmitMs = 0;

  constructor(
    canvas: HTMLCanvasElement,
    engine: KeybrEngine,
    callbacks: RoguelikeCallbacks
  ) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('无法初始化 Canvas 2D 上下文');
    }
    this.ctx = ctx;
    this.engine = engine;
    this.callbacks = callbacks;

    this.bulletPool = new ObjectPool<Bullet>(
      () => ({
        active: false,
        startX: 0,
        startY: 0,
        x: 0,
        y: 0,
        targetX: 0,
        targetY: 0,
        vx: 0,
        vy: 0,
        color: '#38bdf8',
        life: 0,
        maxLife: 0.14,
        style: 'blade_wave',
        spin: 0,
      }),
      64
    );

    this.fxFireballImg.src = '/sprites/fx_fireball.png';
    this.fxMagicOrbImg.src = '/sprites/fx_magic_orb.png';
    this.fxSlashImg.src = '/sprites/fx_whip_slash.png';
    this.fxLightningImg.src = '/sprites/fx_lightning.png';
    this.fxFireImg.src = '/sprites/fx_fire.png';
    this.fxIceBlockImg.src = '/sprites/fx_ice_block.png';
    this.fxRingImg.src = '/sprites/fx_ring.png';
    this.wpnKunaiImg.src = '/sprites/wpn_kunai.png';
    this.wpnBibleImg.src = '/sprites/wpn_bible.png';
    for (let i = 0; i < 4; i++) {
      const coin = new Image();
      coin.src = `/sprites/xp_coin_${i}.png`;
      this.xpCoinImgs.push(coin);
    }
    this.propBarrelImg.src = '/sprites/prop_barrel.png';
    this.propTotemImg.src = '/sprites/fx_ice_block.png';
    this.propChestImg.src = '/sprites/prop_chest.png';
    this.bossPrismIdleImg.src = '/sprites/boss_prism_idle.png';
    this.bossPrismCastImg.src = '/sprites/boss_prism_cast.png';
    this.bossGolemArmImg.src =
      '/assets/third-party/kronovi/mecha-stone-golem/arm_projectile_glowing.png';

    this.resize();
  }

  /** 挂载自定义等宽等高网格 PNG 序列帧素材 */
  public setSpriteSheets(sheets: {
    player?: SpriteSheetConfig;
    playerAttack?: SpriteSheetConfig;
    goblin?: SpriteSheetConfig;
    skeleton?: SpriteSheetConfig;
    flyingEye?: SpriteSheetConfig;
    elite?: SpriteSheetConfig;
  }): void {
    if (sheets.player) this.playerSprite.loadSheet(sheets.player);
    if (sheets.playerAttack) this.playerAttackSprite.loadSheet(sheets.playerAttack);
    if (sheets.goblin) this.goblinSprite.loadSheet(sheets.goblin);
    if (sheets.skeleton) this.skeletonSprite.loadSheet(sheets.skeleton);
    if (sheets.flyingEye) this.flyingEyeSprite.loadSheet(sheets.flyingEye);
    if (sheets.elite) this.eliteSprite.loadSheet(sheets.elite);
  }

  private getEnemyAnimator(kind: EnemyKind, isTakingHit: boolean): SpriteAnimator {
    switch (kind) {
      case 'elite':
        return isTakingHit ? this.eliteHitSprite : this.eliteSprite;
      case 'goblin':
        return isTakingHit ? this.goblinHitSprite : this.goblinSprite;
      case 'skeleton':
        return isTakingHit ? this.skeletonHitSprite : this.skeletonSprite;
      case 'flying_eye':
        return isTakingHit ? this.flyingEyeHitSprite : this.flyingEyeSprite;
      case 'mushroom':
        return isTakingHit ? this.mushroomHitSprite : this.mushroomSprite;
      case 'light_bandit':
        return isTakingHit ? this.lightBanditHitSprite : this.lightBanditSprite;
      case 'heavy_bandit':
        return isTakingHit ? this.heavyBanditHitSprite : this.heavyBanditSprite;
      case 'slime':
        return isTakingHit ? this.slimeHitSprite : this.slimeSprite;
      case 'bat':
        return isTakingHit ? this.batHitSprite : this.batSprite;
      case 'rat':
        return isTakingHit ? this.ratHitSprite : this.ratSprite;
      case 'mimic':
        return isTakingHit ? this.mimicHitSprite : this.mimicSprite;
      case 'boss_wizard':
      case 'boss_prism':
        return isTakingHit ? this.bossWizardHitSprite : this.bossWizardIdleSprite;
      case 'boss_golem':
        return isTakingHit
          ? this.bossGolemArmorBuffSprite
          : this.bossGolemIdleSprite;
      case 'boss_executioner':
        return isTakingHit
          ? this.bossExecutionerSkillSprite
          : this.bossExecutionerIdleSprite;
      case 'boss_bringer':
        return isTakingHit
          ? this.bossBringerHurtSprite
          : this.bossBringerIdleSprite;
      case 'boss_nightborne':
        return isTakingHit
          ? this.bossNightborneHurtSprite
          : this.bossNightborneIdleSprite;
      case 'boss_wraith':
        return this.bossWraithIdleSprite;
    }
  }

  private getEnemyDeathAnimator(kind: EnemyKind): SpriteAnimator {
    switch (kind) {
      case 'elite':
        return this.eliteDeathSprite;
      case 'goblin':
        return this.goblinDeathSprite;
      case 'skeleton':
        return this.skeletonDeathSprite;
      case 'flying_eye':
        return this.flyingEyeDeathSprite;
      case 'mushroom':
        return this.mushroomDeathSprite;
      case 'light_bandit':
        return this.lightBanditDeathSprite;
      case 'heavy_bandit':
        return this.heavyBanditDeathSprite;
      case 'slime':
        return this.slimeDeathSprite;
      case 'bat':
        return this.batDeathSprite;
      case 'rat':
        return this.ratDeathSprite;
      case 'mimic':
        return this.mimicDeathSprite;
      case 'boss_wizard':
      case 'boss_prism':
        return this.bossWizardDeathSprite;
      case 'boss_golem':
        return this.bossGolemDeathSprite;
      case 'boss_executioner':
        return this.bossExecutionerDeathSprite;
      case 'boss_bringer':
        return this.bossBringerDeathSprite;
      case 'boss_nightborne':
        return this.bossNightborneDeathSprite;
      case 'boss_wraith':
        return this.bossWraithDeathSprite;
    }
  }

  private getEnemyDrawSize(
    kind: EnemyKind,
    isElite: boolean,
    isBoss: boolean
  ): number {
    if (kind === 'boss_golem') return 270;
    if (kind === 'boss_executioner') return 230;
    if (kind === 'boss_bringer') return 310;
    if (kind === 'boss_nightborne') return 260;
    if (kind === 'boss_prism') return 196;
    if (isBoss || kind === 'boss_wizard') return 280;
    if (isElite || kind === 'elite') return 156;
    return NORMAL_ENEMY_DRAW_SIZES[kind];
  }

  /** 绘制宽高：宽幅帧（死亡使者 140:93）保持宽高比，其余方形帧取 size×size */
  private getEnemyDrawDimensions(
    kind: EnemyKind,
    isElite: boolean,
    isBoss: boolean
  ): { width: number; height: number } {
    if (kind === 'boss_bringer') {
      return { width: 310, height: 206 };
    }
    const size = this.getEnemyDrawSize(kind, isElite, isBoss);
    return { width: size, height: size };
  }

  private getWaveBossIdleAnimator(
    kind: WaveBossKind,
    enraged: boolean
  ): SpriteAnimator {
    switch (kind) {
      case 'boss_golem':
        return enraged ? this.bossGolemGlowingSprite : this.bossGolemIdleSprite;
      case 'boss_executioner':
        return enraged
          ? this.bossExecutionerEnragedSprite
          : this.bossExecutionerIdleSprite;
      case 'boss_bringer':
        return enraged ? this.bossBringerWalkSprite : this.bossBringerIdleSprite;
      case 'boss_nightborne':
        return enraged
          ? this.bossNightborneRunSprite
          : this.bossNightborneIdleSprite;
    }
  }

  private getWaveBossSkillAnimator(
    kind: WaveBossKind,
    action: NonNullable<Enemy['bossActionAnim']>
  ): SpriteAnimator {
    switch (kind) {
      case 'boss_golem':
        switch (action) {
          case 'ranged':
            return this.bossGolemRangedSprite;
          case 'slam':
            return this.bossGolemSlamSprite;
          case 'laser_cast':
            return this.bossGolemLaserCastSprite;
          case 'armor_buff':
            return this.bossGolemArmorBuffSprite;
        }
      case 'boss_executioner':
        if (action === 'slam') return this.bossExecutionerSummonSprite;
        if (action === 'laser_cast' || action === 'ranged') {
          return this.bossExecutionerAttackSprite;
        }
        return this.bossExecutionerSkillSprite;
      case 'boss_bringer':
        return action === 'laser_cast' || action === 'armor_buff'
          ? this.bossBringerCastSprite
          : this.bossBringerAttackSprite;
      case 'boss_nightborne':
        return this.bossNightborneAttackSprite;
    }
  }

  private getWaveBossIntermissionAnimator(
    kind: WaveBossKind
  ): SpriteAnimator {
    switch (kind) {
      case 'boss_golem':
        return this.bossGolemBlockSprite;
      case 'boss_executioner':
        return this.bossExecutionerSkillSprite;
      case 'boss_bringer':
        return this.bossBringerCastSprite;
      case 'boss_nightborne':
        return this.bossNightborneAttackSprite;
    }
  }

  private getEnemySpriteOffsetY(e: Enemy): number {
    return e.isElite ? -4 : e.kind === 'slime' ? 2 : -2;
  }

  private getWaveBossSpriteOffset(
    kind: WaveBossKind,
    flipX: boolean
  ): { x: number; y: number } {
    const dimensions = this.getEnemyDrawDimensions(kind, false, true);
    const profile = ENEMY_VISUAL_PROFILES[kind];
    return getSpriteAnchorOffset(
      dimensions.width,
      dimensions.height,
      profile.centerX,
      profile.centerY,
      flipX
    );
  }

  /** 当前精灵帧的实际可见范围，供锁定框、护盾、光环等视觉标记使用 */
  private getEnemyVisualBounds(e: Enemy): EnemyVisualBounds {
    if (e.isBossClone) {
      return { cx: 0, cy: 0, halfW: 35, halfH: 28 };
    }
    const dimensions = this.getEnemyDrawDimensions(
      e.kind,
      e.isElite,
      !!e.isBoss
    );
    const profile = ENEMY_VISUAL_PROFILES[e.kind];
    if (isWaveBossKind(e.kind)) {
      return {
        cx: 0,
        cy: 0,
        halfW: (profile.width * dimensions.width) / 2,
        halfH: (profile.height * dimensions.height) / 2,
      };
    }
    return {
      cx: profile.centerX * dimensions.width,
      cy: profile.centerY * dimensions.height + this.getEnemySpriteOffsetY(e),
      halfW: (profile.width * dimensions.width) / 2,
      halfH: (profile.height * dimensions.height) / 2,
    };
  }

  private getEnemyDeathDuration(kind: EnemyKind, isElite: boolean): number {
    if (kind === 'boss_golem') return 0.86;
    if (kind === 'boss_executioner') return 1.38;
    if (kind === 'boss_bringer') return 0.9;
    if (kind === 'boss_nightborne') return 1.53;
    if (kind === 'boss_wraith') return 0.42;
    if (kind === 'boss_wizard') return 0.7;
    if (isElite || kind === 'elite') return 0.56;
    if (kind === 'slime') return 0.82;
    if (kind === 'mimic') return 0.64;
    if (kind === 'rat') return 0.42;
    if (kind === 'bat') return 0.34;
    return 0.36;
  }

  /** DPR 适配画布尺寸，确保像素风和单词文字高清锐利 */
  public resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    this.width = Math.max(320, Math.floor(rect.width || 960));
    this.height = Math.max(240, Math.floor(rect.height || 580));
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.ctx.imageSmoothingEnabled = false;
  }

  /** 开始/重开一局实战（可指定出战主角） */
  public start(heroId?: HeroId): void {
    this.stop();

    if (heroId) {
      this.currentHero = getHeroById(heroId);
    }
    const hero = this.currentHero;
    this.playerSprite.loadSheet(hero.sheets.idle);
    this.playerAttackSprite.loadSheet(hero.sheets.attack1);
    this.playerAttack2Sprite.loadSheet(hero.sheets.attack2);
    this.playerHitSprite.loadSheet(hero.sheets.hit);
    this.playerDeathSprite.loadSheet(hero.sheets.death);

    this.running = true;
    this.paused = false;
    this.gameOver = false;
    this.elapsedSec = 0;

    this.playerMaxHp = hero.maxHp;
    this.playerHp = this.playerMaxHp;
    this.playerInvulnTimer = 0;
    this.playerScaleX = 1;
    this.playerScaleY = 1;
    this.playerAimAngle = 0;
    this.playerRecoil = 0;

    this.level = 1;
    this.wave = 1;
    this.wavePhase = 'spawning';
    this.waveQuota = getWaveConfig(1).quota;
    this.waveSpawnedCount = 0;
    this.bossIntroTimer = 0;
    this.bossIntroX = this.width / 2;
    this.bossIntroY = this.height / 2;
    this.xp = 0;
    this.xpToNext = 130;
    this.flow = 0;
    this.flowTarget = 100;
    this.weaponStage = 0;
    this.autoSkillCursor = 0;
    this.skillLevels.clear();
    this.activeFusions.clear();
    this.weapons = [getStarterWeaponForHero(hero.id)];
    this.activeWeaponIndex = 0;

    this.enemies = [];
    this.corpses = [];
    this.fireZones = [];
    this.gravityWells = [];
    this.crossSlashes = [];
    this.laserBeams = [];
    this.iceSpikes = [];
    this.props = [];
    this.lockedEnemyId = null;
    this.lockedPropId = null;
    this.xpOrbs = [];
    this.holyOrbitAngle = 0;
    this.holyOrbitHitCooldown.clear();
    this.screenClearCharges = 0;
    this.playerAttackTimer = 0;
    this.playerHitAnimTimer = 0;
    this.playerDeathSprite.reset();
    this.bulletPool.clear();
    this.juice.clear();
    this.dungeonBg.reset();

    this.spawnTimer = 0.4;
    this.propSpawnTimer = 11;
    this.propNextIsBarrel = true;
    this.mimicSpawnTimer = 18;
    this.jamTimer = 0;
    this.blindTimer = 0;
    this.blindFlashTimer = 0;
    this.bossAfterimages = [];
    this.empCooldown = 0;

    this.kills = 0;
    this.manualKills = 0;
    this.killStreak = 0;
    this.eliteKills = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.runHits = 0;
    this.runMisses = 0;
    this.runLetterStats.clear();

    this.engine.resetKeystrokeTimer();

    // 开局立即刷出 3 只初始怪物，无需干等
    for (let i = 0; i < 3; i++) {
      if (this.spawnEnemy(false)) this.waveSpawnedCount += 1;
    }

    this.emitHud(true);
    chiptuneBgm.setCombatState(0, false);
    chiptuneBgm.start();
    this.lastFrameMs = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  /** 停止主循环并释放 RAF 与 BGM */
  public stop(): void {
    this.running = false;
    chiptuneBgm.stop();
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  /** 暂停或恢复战斗 */
  public togglePause(): void {
    if (this.gameOver) return;
    this.paused = !this.paused;
    if (this.paused) {
      chiptuneBgm.stop();
    } else {
      chiptuneBgm.start();
    }
    this.engine.resetKeystrokeTimer();
    this.emitHud(true);
  }

  /** 对敌人施加击退（精英破盾前霸体免疫；随波次增强抗击退，防止被无限推墙过不来） */
  private applyKnockback(
    enemy: Enemy,
    dirX: number,
    dirY: number,
    force: number,
    fromPlayerBlade = false
  ): void {
    if (enemy.isElite && enemy.shieldActive) {
      return;
    }
    const heroBonus =
      fromPlayerBlade && this.currentHero.id === 'samurai' ? 1.2 : 1;
    const waveLv = this.skillLevels.get('blade_wave') ?? 0;
    const waveBonus = 1 + waveLv * 0.1;
    // 波次越高怪物韧性越强，且全局击退系数收敛至 0.62，保证怪群能顶着控场推进！
    const waveTenacity = 1 / (1 + (this.wave - 1) * 0.12);
    const scaled = force * 0.62 * enemy.knockResist * heroBonus * waveBonus * waveTenacity;
    // 钳制单次叠加击退上限，避免击飞出边界
    enemy.knockX = Math.max(-230, Math.min(230, enemy.knockX + dirX * scaled));
    enemy.knockY = Math.max(-230, Math.min(230, enemy.knockY + dirY * scaled));
  }

  /** 对敌人施加冰冻（精英破盾前霸体免疫；解冻后自带 1.8s 冰冻免疫期，杜绝无限永冻！） */
  private applyFreeze(enemy: Enemy, duration: number): void {
    if (enemy.isElite && enemy.shieldActive) {
      return;
    }
    if ((enemy.freezeImmuneTimer ?? 0) > 0) {
      return;
    }
    const mult = enemy.isElite ? 0.38 : enemy.flying ? 1.2 : 0.78;
    const finalDur = Math.min(1.6, duration * mult);
    if (finalDur > enemy.freezeTimer) {
      enemy.freezeTimer = finalDur;
    }
    if (enemy.dashActiveTimer > 0) {
      enemy.dashActiveTimer = 0;
    }
  }

  /** 获取当前唯一手持主武器 */
  private getCurrentWeapon(): WeaponDefinition {
    return this.weapons[0];
  }

  /** 增加心流；满槽自动进化，不打断输入 */
  private awardFlow(amount: number): void {
    if (amount <= 0 || this.weaponStage >= 3) return;
    this.flow += amount;
    while (this.flow >= this.flowTarget && this.weaponStage < 3) {
      this.flow -= this.flowTarget;
      this.advanceWeaponStage();
    }
  }

  private loseFlow(amount: number): void {
    this.flow = Math.max(0, this.flow - amount);
  }

  /** 自动进化武器，给一次强反馈，但暂停世界时间 */
  private advanceWeaponStage(): void {
    if (this.weaponStage >= 3) return;
    this.weaponStage = (this.weaponStage + 1) as WeaponStage;
    this.flow = 0;
    this.flowTarget = 100 + this.weaponStage * 20;

    if (this.weaponStage === 3) {
      this.weapons = [createEvolvedWeapon(this.getCurrentWeapon())];
    }

    const stageNames = ['', '回声斩', '控场展开', '终局形态'];
    const cx = this.width / 2;
    const cy = this.height / 2;
    audioManager.playSynergyUnlock();
    this.juice.addDirectionalShake(0, 1, this.weaponStage === 3 ? 12 : 7);
    this.juice.spawnShockwave(
      cx,
      cy,
      this.weaponStage === 3 ? 360 : 240,
      this.weaponStage === 3 ? '#facc15' : '#38bdf8'
    );
    this.juice.spawnFloatingText(
      cx,
      cy - 58,
      `⚔️ 武器进化 ${this.weaponStage} · ${stageNames[this.weaponStage]}`,
      this.weaponStage === 3 ? '#fde047' : '#7dd3fc',
      1.35
    );
    this.dungeonBg.triggerKillRipple(true);
    this.emitHud(true);
  }

  /** 升级时自动选一个奖励，保持战斗连续 */
  private applyAutoLevelReward(): void {
    const fusion = getAvailableFusions(this.skillLevels, this.activeFusions)[0];
    if (fusion) {
      this.activeFusions.add(fusion.id);
      audioManager.playSynergyUnlock();
      this.juice.spawnShockwave(
        this.width / 2,
        this.height / 2,
        300,
        '#facc15'
      );
      this.emitHud(true);
      return;
    }

    for (let step = 0; step < SKILL_POOL.length; step++) {
      const idx = (this.autoSkillCursor + step) % SKILL_POOL.length;
      const skill = SKILL_POOL[idx];
      const currentLevel = this.skillLevels.get(skill.id) ?? 0;
      if (currentLevel >= skill.maxLevel) continue;
      const nextLevel = currentLevel + 1;
      this.skillLevels.set(skill.id, nextLevel);
      this.autoSkillCursor = idx + 1;
      this.juice.spawnShockwave(
        this.width / 2,
        this.height / 2,
        86,
        skill.accentColor
      );
      this.emitHud(true);
      return;
    }

    this.awardFlow(30);
  }

  /**
   * 键盘输入入口：
   * 注意：即便处于 Hitstop 顿帧期间，依然立即响应击键，绝不吞键或阻塞输入！
   */
  public handleKeyDown(e: KeyboardEvent): void {
    if (!this.running || this.gameOver || this.paused) {
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    // 空格键：优先消费 Boss 多词短语中的空格；否则回落为 EMP 震荡波
    if (e.code === 'Space' || e.key === ' ') {
      e.preventDefault();
      const now = performance.now();
      const lockedEnemy = this.getLockedEnemy();
      const lockedProp = this.getLockedProp();
      const hasLock = lockedEnemy !== null || lockedProp !== null;
      const lockedExpectsSpace =
        lockedEnemy?.word[lockedEnemy.typedIndex] === ' ' ||
        lockedProp?.word[lockedProp.typedIndex] === ' ';

      let target = lockedEnemy;
      let visibleEnemyExpectsSpace = false;
      if (!lockedExpectsSpace && !hasLock) {
        const pendingSpaceEnemy = this.findNearestEnemyByInitial(' ');
        if (pendingSpaceEnemy) {
          target = pendingSpaceEnemy;
          visibleEnemyExpectsSpace = true;
        }
      }

      const action = resolveSpacebarAction({
        jamActive: this.jamTimer > 0,
        lockedExpectsSpace,
        hasLock,
        visibleEnemyExpectsSpace,
      });
      if (action === 'emp') {
        if (!this.tryTriggerScreenClearSkill()) {
          this.tryTriggerEmp();
        }
        return;
      }
      if (action === 'jam') {
        audioManager.playWeaponJam();
        return;
      }
      if (!target) return;

      this.lockedEnemyId = target.id;
      this.engine.recordKeystroke(' ', ' ', now);
      this.runHits += 1;
      this.combo += 1;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;
      this.awardFlow(2);
      this.onLetterHit(target, ' ');
      return;
    }

    // Tab 或 Backspace 立即取消当前锁定（怪物或机关），不触发卡壳
    if (e.key === 'Tab' || e.key === 'Backspace') {
      e.preventDefault();
      if (this.lockedEnemyId !== null || this.lockedPropId !== null) {
        this.lockedEnemyId = null;
        this.lockedPropId = null;
        this.juice.spawnFloatingText(
          this.width / 2,
          this.height / 2 - 38,
          '切换锁定',
          '#94a3b8',
          0.9
        );
      }
      return;
    }

    // 仅处理单个英文字母
    if (e.key.length !== 1 || !/^[a-zA-Z]$/.test(e.key)) {
      return;
    }
    e.preventDefault();

    // 防乱按惩罚：卡壳期间拒绝输入
    if (this.jamTimer > 0) {
      audioManager.playWeaponJam();
      return;
    }

    const pressed = e.key.toLowerCase();
    const now = performance.now();

    // 优先检查是否已锁定战场互动机关
    const lockedProp = this.getLockedProp();
    if (lockedProp) {
      this.handlePropKeystroke(lockedProp, pressed, now);
      return;
    }

    let target = this.getLockedEnemy();
    if (target?.bossInvulnerable) {
      this.lockedEnemyId = null;
      target = null;
    }

    // 若当前未锁定任何目标，先检查首字母匹配的互动机关，再查最近匹配敌人（首字母全局严格唯一）
    if (!target) {
      const matchedProp = this.props.find(
        (p) => p.alive && p.word[p.typedIndex] === pressed
      );
      if (matchedProp) {
        this.lockedPropId = matchedProp.id;
        this.handlePropKeystroke(matchedProp, pressed, now);
        return;
      }

      const candidate = this.findNearestEnemyByInitial(pressed);
      if (!candidate) {
        this.triggerWeaponJam(null, pressed, now);
        return;
      }
      this.lockedEnemyId = candidate.id;
      target = candidate;
    }

    const expectedChar = target.word[target.typedIndex];
    if (!expectedChar) {
      this.lockedEnemyId = null;
      return;
    }

    // 同步向 KeybrEngine 上报击键数据，驱动全局盲打进度
    const ksResult = this.engine.recordKeystroke(expectedChar, pressed, now);
    this.recordRunLetterStat(
      expectedChar as Letter,
      ksResult.correct,
      ksResult.latencyMs
    );

    if (ksResult.correct) {
      this.runHits += 1;
      this.combo += 1;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;
      this.awardFlow(expectedChar === this.engine.getWeakestKey() ? 6 : 2);

      this.onLetterHit(target, expectedChar);
    } else {
      this.runMisses += 1;
      this.triggerWeaponJam(expectedChar, pressed, now);
    }
  }

  /** 记录本局单键表现（用于战后罪魁祸首诊断） */
  private recordRunLetterStat(
    letter: Letter,
    correct: boolean,
    latencyMs: number | null
  ): void {
    if (!(LETTER_UNLOCK_ORDER as readonly string[]).includes(letter)) return;
    let bucket = this.runLetterStats.get(letter);
    if (!bucket) {
      bucket = { hits: 0, misses: 0, latencySum: 0, latencyCount: 0 };
      this.runLetterStats.set(letter, bucket);
    }
    if (correct) {
      bucket.hits += 1;
      if (latencyMs !== null && latencyMs < 2000) {
        bucket.latencySum += latencyMs;
        bucket.latencyCount += 1;
      }
    } else {
      bucket.misses += 1;
    }
  }

  /** 敲错字母触发 0.3s 武器卡壳，中断连击（心流时停减少 35% 卡壳惩罚） */
  private triggerWeaponJam(
    expectedChar: string | null,
    _actual: string,
    _now: number
  ): void {
    let duration = 0.3;
    if ((this.skillLevels.get('chrono_freeze') ?? 0) > 0) {
      duration *= 0.65;
    }
    this.jamTimer = Math.max(0.12, duration);
    this.combo = 0;
    this.killStreak = 0;
    this.loseFlow(6);

    audioManager.playWeaponJam();
    this.dungeonBg.triggerJamPulse();
    const cx = this.width / 2;
    const cy = this.height / 2;
    this.juice.addDirectionalShake(Math.random() - 0.5, Math.random() - 0.5, 4);
    this.juice.spawnFloatingText(
      cx,
      cy - 34,
      expectedChar === ' '
        ? '卡壳! 应敲 [SPACE]'
        : expectedChar
        ? `卡壳! 应敲 [${expectedChar.toUpperCase()}]`
        : '武器卡壳!',
      '#fb7185',
      1.05
    );

    // 打错惩罚：当场上有存活 Boss 时，立即扣减其下一次技能剩余 CD。
    const boss = this.enemies.find(
      (e) =>
        e.alive &&
        e.isBoss &&
        !e.bossInvulnerable &&
        e.bossSkillCooldown !== undefined
    );
    if (boss) {
      boss.bossSkillCooldown = applyBossSkillMistakePenalty(
        boss.bossSkillCooldown ?? 0
      );
      boss.bossSkillCdFlashTimer = BOSS_SKILL_FLASH_DURATION;
      audioManager.playBossCdPenalty();
      this.juice.spawnShockwave(boss.x, boss.y, 46, '#fbbf24');
      this.juice.spawnFloatingText(
        boss.x,
        boss.y - 42,
        `技能 CD -${BOSS_MISTAKE_CD_PENALTY.toFixed(1)}s!`,
        '#fbbf24',
        1.0
      );
    }
    this.emitHud(true);
  }

  /** 按当前唯一主神器（含觉醒形态）发射单字控场弹道（100% 纯控场，零自动秒杀） */
  private fireMainWeaponShot(
    cx: number,
    cy: number,
    enemy: Enemy,
    _dirX: number,
    _dirY: number,
    dist: number
  ): void {
    const weapon = this.getCurrentWeapon();
    const isEvo = !!weapon.evolved;
    const stage = this.weaponStage;
    const rangeScale = 1 + stage * 0.12;
    const forceScale = 1 + stage * 0.15;
    const shotColor = isEvo ? '#facc15' : weapon.color;
    const baseAng = Math.atan2(enemy.y - cy, enemy.x - cx);

    if (weapon.style === 'pierce_laser') {
      // ⚡ 电弧能量光剑 / 觉醒【超载双生光剑】：全屏贯穿电弧，击退并麻痹直线上所有敌人！
      const maxLen = Math.hypot(this.width, this.height);
      const offsets = isEvo ? [-0.08, 0.08] : stage >= 2 ? [-0.05, 0.05] : [0];
      for (const off of offsets) {
        const ang = baseAng + off;
        const ldx = Math.cos(ang);
        const ldy = Math.sin(ang);
        this.laserBeams.push({
          x1: cx,
          y1: cy,
          x2: cx + ldx * maxLen,
          y2: cy + ldy * maxLen,
          color: shotColor,
          life: 0.16,
          maxLife: 0.16,
        });
        for (const other of this.enemies) {
          if (!other.alive || other.id === enemy.id || !this.isEnemyVisible(other)) continue;
          const vx = other.x - cx;
          const vy = other.y - cy;
          const proj = vx * ldx + vy * ldy;
          if (proj <= 0) continue;
          const perp = Math.abs(vx * -ldy + vy * ldx);
          if (perp <= other.radius + 22) {
            this.applyKnockback(other, ldx, ldy, (isEvo ? 185 : 135) * forceScale);
            this.applyFreeze(other, isEvo ? 0.55 : 0.35);
            other.flashTimer = 0.05;
          }
        }
      }
    } else if (weapon.style === 'rocket') {
      // 💥 紫晶脉冲手炮 / 觉醒【虚空坍缩重炮】：单字轰出脉冲气浪震退目标周围怪群！
      const offsets = isEvo ? [-0.09, 0.09] : stage >= 2 ? [-0.05, 0.05] : [0];
      for (const off of offsets) {
        const ang = baseAng + off;
        this.spawnBullet(
          cx,
          cy,
          cx + Math.cos(ang) * (dist + 16),
          cy + Math.sin(ang) * (dist + 16),
          shotColor,
          'rocket'
        );
      }
      const splashR = (isEvo ? 115 : 85) * rangeScale;
      this.juice.spawnShockwave(enemy.x, enemy.y, splashR, '#c084fc');
      for (const other of this.enemies) {
        if (!other.alive || other.id === enemy.id || !this.isEnemyVisible(other)) continue;
        const ox = other.x - enemy.x;
        const oy = other.y - enemy.y;
        const od = Math.hypot(ox, oy);
        if (od <= splashR) {
          this.applyKnockback(
            other,
            ox / (od || 1),
            oy / (od || 1),
            (isEvo ? 155 : 110) * forceScale
          );
          other.flashTimer = 0.04;
        }
      }
    } else if (weapon.style === 'blood_whip') {
      // 💀 诅咒死神巨镰 / 觉醒【冥府噬魂巨镰】：左右双向横扫巨镰震退两侧近身敌群！
      const range = (isEvo ? 280 : 215) * rangeScale;
      this.spawnBullet(cx, cy, cx + range, cy, shotColor, 'blood_whip');
      this.spawnBullet(cx, cy, cx - range, cy, shotColor, 'blood_whip');
      if (isEvo) {
        this.spawnBullet(cx, cy, cx + range, cy - 34, shotColor, 'blood_whip');
        this.spawnBullet(cx, cy, cx - range, cy + 34, shotColor, 'blood_whip');
      }
      for (const other of this.enemies) {
        if (!other.alive || other.id === enemy.id || !this.isEnemyVisible(other)) continue;
        if (Math.abs(other.x - cx) <= range && Math.abs(other.y - cy) <= (isEvo ? 96 : 66)) {
          const sx = other.x >= cx ? 1 : -1;
          this.applyKnockback(other, sx, 0, (isEvo ? 185 : 140) * forceScale);
          other.flashTimer = 0.04;
        }
      }
    } else if (weapon.style === 'prism_bow') {
      // 🏹 雷霆风暴神弓 / 觉醒【苍穹万钧神弓】：向周围 2~4 名最近敌人折射风暴雷矢推开牵制！
      const shots = isEvo ? 3 : stage >= 2 ? 2 : 1;
      for (let i = 0; i < shots; i++) {
        const ang = baseAng + (i - (shots - 1) / 2) * 0.14;
        this.spawnBullet(
          cx,
          cy,
          cx + Math.cos(ang) * dist,
          cy + Math.sin(ang) * dist,
          shotColor,
          'prism_bow'
        );
      }
      this.triggerRicochet(enemy, isEvo ? 4 : 2, isEvo, isEvo ? 145 : 110);
    } else {
      // 🗡️ 黄金圣歌剑 (blade_wave) & ❄️ 凛冬星辰冰刃 (crystal_katana)：单字挥斩溅射近身怪
      const offsets = isEvo ? [-0.09, 0.09] : stage >= 2 ? [-0.05, 0.05] : [0];
      for (const off of offsets) {
        const ang = baseAng + off;
        this.spawnBullet(
          cx,
          cy,
          cx + Math.cos(ang) * (dist + 20),
          cy + Math.sin(ang) * (dist + 20),
          shotColor,
          weapon.style
        );
      }
      if (weapon.style === 'crystal_katana') {
        this.applyFreeze(enemy, isEvo ? 0.6 : 0.35);
      }
      const cleaveR =
        (weapon.style === 'crystal_katana'
          ? isEvo
            ? 105
            : 80
          : isEvo
          ? 95
          : 66) * rangeScale;
      for (const other of this.enemies) {
        if (!other.alive || other.id === enemy.id || !this.isEnemyVisible(other)) continue;
        const ox = other.x - enemy.x;
        const oy = other.y - enemy.y;
        const od = Math.hypot(ox, oy);
        if (od <= cleaveR) {
          this.applyKnockback(
            other,
            ox / (od || 1),
            oy / (od || 1),
            (isEvo ? 130 : 90) * forceScale,
            true
          );
          if (weapon.style === 'crystal_katana') this.applyFreeze(other, 0.45);
          other.flashTimer = 0.03;
        }
      }
    }

    // 💎 天赋「风雷折射」 & 金色融合【电磁引力场】：单字额外折射追踪魔球弹开最近敌人并打断冲刺
    const prismLv = this.skillLevels.get('ricochet_prism') ?? 0;
    const hasEmVortex = this.activeFusions.has('electromagnetic_vortex');
    if (prismLv > 0) {
      this.triggerRicochet(enemy, prismLv, hasEmVortex, hasEmVortex ? 145 : 115);
    }
  }

  /** 向目标周围最近敌人折射弹射追踪魔球（纯击退 + 打断盗贼冲刺 + 可选感电麻痹，零秒杀） */
  private triggerRicochet(
    source: Enemy,
    bounces: number,
    paralyze: boolean,
    knockForce = 115
  ): void {
    const nearby = this.enemies
      .filter((e) => e.alive && e.id !== source.id && this.isEnemyVisible(e))
      .sort(
        (a, b) =>
          Math.hypot(a.x - source.x, a.y - source.y) -
          Math.hypot(b.x - source.x, b.y - source.y)
      )
      .slice(0, bounces);

    for (const target of nearby) {
      const dx = target.x - source.x;
      const dy = target.y - source.y;
      const d = Math.hypot(dx, dy) || 1;
      this.spawnBullet(source.x, source.y, target.x, target.y, '#38bdf8', 'homing_orb');
      if (target.dashActiveTimer > 0) {
        target.dashActiveTimer = 0;
      }
      this.applyKnockback(target, dx / d, dy / d, knockForce);
      if (paralyze) {
        this.applyFreeze(target, 0.6);
      }
      target.flashTimer = 0.04;
    }
  }

  /** ⏳ 触发全屏时空静止（强制冻结定身所有可视敌人，零秒杀） */
  private triggerChronoFreeze(duration: number, label: string): void {
    const cx = this.width / 2;
    const cy = this.height / 2;
    audioManager.playTimeStop();
    this.juice.spawnShockwave(cx, cy, Math.max(this.width, this.height) * 0.72, '#e879f9');
    this.juice.spawnFloatingText(cx, cy - 58, label, '#e879f9', 1.38);
    for (const e of this.enemies) {
      if (!e.alive || !this.isEnemyVisible(e)) continue;
      e.freezeTimer = Math.max(e.freezeTimer, e.isBoss ? duration * 0.55 : duration);
      e.flashTimer = 0.06;
    }
  }

  /** 字母命中反馈（轻击无顿帧；完成单词触发唯一手动处决） */
  private onLetterHit(enemy: Enemy, hitChar: string): void {
    const cx = this.width / 2;
    const cy = this.height / 2;
    const dx = enemy.x - cx;
    const dy = enemy.y - cy;
    const dist = Math.hypot(dx, dy) || 1;
    const dirX = dx / dist;
    const dirY = dy / dist;

    this.playerAimAngle = Math.atan2(dy, dx);
    this.playerFacingLeft = dx < 0;
    // 交替触发 Attack1 / Attack2 双段连斩
    this.playerAttackVariant = this.playerAttackVariant === 1 ? 2 : 1;
    this.playerAttackTimer = 0.25;
    if (this.playerAttackVariant === 1) {
      this.playerAttackSprite.reset();
    } else {
      this.playerAttack2Sprite.reset();
    }
    // 刀剑/巨镰类挥砍向前突进发力（负值 = 向目标方向前冲），远程武器保留后坐力
    const curStyle = this.getCurrentWeapon().style;
    const isMelee =
      curStyle === 'blade_wave' ||
      curStyle === 'crystal_katana' ||
      curStyle === 'blood_whip';
    this.playerRecoil = isMelee ? -12 : 7;
    this.playerScaleX = isMelee ? 1.24 : 1.18;
    this.playerScaleY = isMelee ? 0.82 : 0.86;

    this.fireMainWeaponShot(cx, cy, enemy, dirX, dirY, dist);

    enemy.typedIndex += 1;
    enemy.flashTimer = 0.075;
    enemy.hitAnimTimer = 0.19;
    this.applyKnockback(enemy, dirX, dirY, 145, true);
    enemy.scaleX = 1.34;
    enemy.scaleY = 0.7;

    // 重甲强盗生态特性：敲过半进度触发红眼狂暴（移速 +30%）
    if (
      enemy.kind === 'heavy_bandit' &&
      !enemy.enraged &&
      enemy.typedIndex >= Math.ceil(enemy.word.length / 2)
    ) {
      enemy.enraged = true;
      this.juice.spawnFloatingText(enemy.x, enemy.y - 34, '狂暴!', '#fb7185', 1.1);
    }

    // 薄弱键精英怪：敲中薄弱字母或进度过半时触发碎盾反馈（解除霸体）
    if (
      enemy.isElite &&
      enemy.shieldActive &&
      (hitChar === enemy.weakKey || enemy.typedIndex >= Math.ceil(enemy.word.length / 2))
    ) {
      enemy.shieldActive = false;
      audioManager.playShieldBreak();
      this.juice.spawnShockwave(enemy.x, enemy.y, 56, '#fde047');
      this.juice.triggerShieldBreakSlash(enemy.x, enemy.y, Math.atan2(dirY, dirX));
      this.juice.spawnFloatingText(enemy.x, enemy.y - 34, '破盾!', '#fde047', 1.1);
    }

    if (enemy.typedIndex >= enemy.word.length) {
      // Boss 多段连词血条：击破当前词后破防退后并切换下一词，直到全部击破才处决！
      if (enemy.isBoss && (enemy.bossPhasesRemaining ?? 1) > 1) {
        enemy.bossPhasesRemaining = (enemy.bossPhasesRemaining ?? 2) - 1;
        enemy.typedIndex = 0;
        const activeInitials = this.collectActiveInitials(enemy.id);
        enemy.word = this.createBossPhrase(activeInitials);
        enemy.knockX += dirX * 260;
        enemy.knockY += dirY * 260;
        enemy.flashTimer = 0.08;
        audioManager.playKillExecution(true);
        this.juice.triggerKillExecution(enemy.x, enemy.y, dirX, dirY, true);
        this.juice.spawnShockwave(enemy.x, enemy.y, 130, '#f43f5e');
        if (enemy.kind === 'boss_prism') {
          this.performBossPhaseBlink(enemy);
        }
        if (isWaveBossKind(enemy.kind)) {
          const totalPhases = enemy.bossPhasesTotal ?? 5;
          if (
            !enemy.bossIntermissionDone &&
            enemy.bossPhasesRemaining === Math.floor(totalPhases / 2)
          ) {
            this.triggerBossIntermission(enemy);
            this.emitHud(true);
            return;
          }
          this.juice.spawnFloatingText(
            enemy.x,
            enemy.y - 46,
            `BOSS 破防! 剩余 ${enemy.bossPhasesRemaining} 段`,
            '#fde047',
            1.25
          );
        } else if (enemy.bossPhasesRemaining === 1 && !enemy.enraged) {
          // 旧棱镜 Boss 进入最后一段血量：狂暴觉醒并倾泻一波暗影飞弹
          enemy.enraged = true;
          audioManager.playBossEntrance();
          this.juice.spawnShockwave(enemy.x, enemy.y, 240, '#f43f5e');
          this.juice.addDirectionalShake(0, 1, 12);
          this.juice.spawnFloatingText(
            this.width / 2,
            this.height / 2 - 74,
            '🔥 BOSS 狂暴 · 最终阶段!',
            '#fb7185',
            1.42
          );
          this.castBossMissileSkill(enemy);
        } else {
          this.juice.spawnFloatingText(
            enemy.x,
            enemy.y - 46,
            `BOSS 破防! 剩余 ${enemy.bossPhasesRemaining} 段`,
            '#fde047',
            1.25
          );
        }
        this.emitHud(true);
        return;
      }

      // 单词完整敲完：全场唯一击杀敌人的方式！
      this.executeEnemy(enemy, dirX, dirY);
    } else {
      // 单字轻击：空格衔接播专属换气脆音，其余按武器类型差异化轻击 + 星芒火花，严禁顿帧
      if (hitChar === ' ') {
        audioManager.playSpaceLink(this.combo);
        this.juice.triggerSpaceLinkHit(enemy.x, enemy.y, '#fde047');
      } else {
        const hitIntensity = Math.min(
          1.45,
          (enemy.isBoss ? 1.2 : enemy.isElite ? 1.12 : 1.0) +
            Math.min(this.combo, 20) * 0.012
        );
        audioManager.playWeaponLightHit(this.getCurrentWeapon().style, this.combo);
        this.juice.triggerLightSlash(
          enemy.x,
          enemy.y,
          dirX,
          dirY,
          enemy.isElite ? '#fde047' : this.getCurrentWeapon().color,
          this.playerAttackVariant,
          hitIntensity
        );
      }
      if (this.weaponStage >= 1) {
        audioManager.playWeaponEcho(this.combo, this.weaponStage);
        this.juice.triggerLightHit(
          enemy.x - dirX * (7 + this.weaponStage * 3),
          enemy.y - dirY * (7 + this.weaponStage * 3),
          -dirX,
          -dirY,
          this.weaponStage >= 3 ? '#fde047' : '#bae6fd',
          0.8
        );
      }
    }
  }

  /**
   * 玩家亲手敲完单词处决敌人：
   * Hitstop + 定向屏震 + 像素斩击 + 掉落经验 + 触发主神器与纯控场技能（绝不自动秒杀其他存活怪！）
   */
  private executeEnemy(enemy: Enemy, dirX: number, dirY: number): void {
    if (!enemy.alive) return;
    enemy.alive = false;
    if (this.lockedEnemyId === enemy.id) {
      this.lockedEnemyId = null;
    }

    // 转阶段星渊水晶：敲完词立即碎裂并检查是否全部破盾
    if (enemy.isBossCrystal) {
      this.shatterBossCrystal(enemy, dirX, dirY);
      return;
    }

    // 亡灵处刑者专属：处刑死印击破反噬并眩晕 Boss
    if (enemy.isBossDeathMark) {
      this.kills += 1;
      this.manualKills += 1;
      this.awardFlow(14);
      this.engine.recordWordCompleted();
      audioManager.playShieldBreak();
      this.juice.triggerKillExecution(enemy.x, enemy.y, dirX, dirY, true);
      this.juice.spawnShockwave(enemy.x, enemy.y, 128, '#4ade80');
      this.juice.spawnShockwave(this.width / 2, this.height / 2, 92, '#fde047');
      if (enemy.crystalOwnerId !== undefined) {
        const owner = this.enemies.find(
          (b) => b.alive && b.id === enemy.crystalOwnerId && b.isBoss
        );
        if (owner) {
          owner.bossStunTimer = BOSS_COUNTER_STUN_SEC;
          owner.flashTimer = 0.12;
          this.juice.spawnShockwave(owner.x, owner.y, 108, '#fde047');
        }
      }
      this.juice.spawnFloatingText(
        enemy.x,
        enemy.y - 28,
        '⚔️ 破印反噬 · BOSS 眩晕!',
        '#4ade80',
        1.32
      );
      this.emitHud(true);
      return;
    }

    // 死亡使者专属：暗影咒柱击破延缓 Boss 技能 CD
    if (enemy.isBossPillar) {
      this.kills += 1;
      this.manualKills += 1;
      this.awardFlow(12);
      this.engine.recordWordCompleted();
      audioManager.playShieldBreak();
      this.juice.triggerKillExecution(enemy.x, enemy.y, dirX, dirY, true);
      this.juice.spawnShockwave(enemy.x, enemy.y, 118, '#a855f7');
      this.juice.spawnShockwave(enemy.x, enemy.y, 68, '#fde047');
      if (enemy.crystalOwnerId !== undefined) {
        const owner = this.enemies.find(
          (b) => b.alive && b.id === enemy.crystalOwnerId && b.isBoss
        );
        if (owner && owner.bossSkillCooldown !== undefined) {
          const maxCd = owner.bossSkillCooldownMax ?? BOSS_SKILL_COOLDOWN_MAX;
          owner.bossSkillCooldown = Math.min(
            maxCd,
            owner.bossSkillCooldown + BOSS_PILLAR_BREAK_CD_DELAY
          );
          owner.bossSkillCdFlashTimer = BOSS_SKILL_FLASH_DURATION;
          this.juice.spawnShockwave(owner.x, owner.y, 92, '#c084fc');
        }
      }
      this.juice.spawnFloatingText(
        enemy.x,
        enemy.y - 30,
        `🟣 咒柱净化 · BOSS CD +${BOSS_PILLAR_BREAK_CD_DELAY.toFixed(1)}s!`,
        '#d8b4fe',
        1.28
      );
      this.emitHud(true);
      return;
    }

    // 暗影飞弹 / 虚空光束打断核心：凌空敲完短词即爆碎拦截
    if (enemy.isBossProjectile) {
      this.kills += 1;
      this.manualKills += 1;
      this.awardFlow(enemy.isBossBeamCore ? 14 : 8);
      audioManager.playFrostNova(true);
      audioManager.playShieldBreak();
      this.juice.triggerKillExecution(enemy.x, enemy.y, dirX, dirY, !!enemy.isBossBeamCore);
      let isNightNovaInterrupt = false;
      if (enemy.isBossBeamCore && enemy.bossBeamOwnerId !== undefined) {
        const owner = this.enemies.find(
          (b) => b.alive && b.id === enemy.bossBeamOwnerId
        );
        if (owner) {
          isNightNovaInterrupt = owner.bossBeamStyle === 'night_nova';
          owner.bossBeamCharge = 0;
          owner.bossCastAnimTimer = 0;
          owner.knockX += dirX * 210;
          owner.knockY += dirY * 210;
          owner.flashTimer = 0.1;
          if (isNightNovaInterrupt) {
            owner.bossStunTimer = BOSS_COUNTER_STUN_SEC;
            this.juice.spawnShockwave(owner.x, owner.y, 128, '#fde047');
          }
        }
      }
      this.juice.spawnShockwave(
        enemy.x,
        enemy.y,
        enemy.isBossBeamCore ? 115 : 58,
        isNightNovaInterrupt
          ? '#d946ef'
          : enemy.isBossBeamCore
          ? '#38bdf8'
          : '#e879f9'
      );
      this.juice.spawnFloatingText(
        enemy.x,
        enemy.y - 28,
        isNightNovaInterrupt
          ? '⚡ 坍缩破核 · BOSS 眩晕!'
          : enemy.isBossBeamCore
          ? '⚡ 光束打断!'
          : '拦截!',
        isNightNovaInterrupt
          ? '#f0abfc'
          : enemy.isBossBeamCore
          ? '#38bdf8'
          : '#fde047',
        enemy.isBossBeamCore ? 1.32 : 1.2
      );
      this.emitHud(true);
      return;
    }

    this.kills += 1;
    this.manualKills += 1;
    this.killStreak += 1;
    this.awardFlow(enemy.isBoss ? 40 : enemy.isElite ? 26 : 12);
    if (this.killStreak === 3) audioManager.playStreakMilestone(1);
    else if (this.killStreak === 6) audioManager.playStreakMilestone(2);
    else if (this.killStreak === 10) audioManager.playStreakMilestone(3);
    else if (this.killStreak === 16) audioManager.playStreakMilestone(4);
    else if (this.killStreak === 25) audioManager.playStreakMilestone(5);

    if (enemy.isElite) {
      this.eliteKills += 1;
    }

    this.engine.recordWordCompleted();
    audioManager.playKillExecution(enemy.isElite);
    this.juice.triggerKillExecution(enemy.x, enemy.y, dirX, dirY, enemy.isElite);
    this.dungeonBg.triggerKillRipple(enemy.isElite);

    // === 当前唯一手持传奇神器（含觉醒形态）的处决纯控场特效 ===
    const weapon = this.getCurrentWeapon();
    const isEvo = !!weapon.evolved;
    const cx0 = this.width / 2;
    const cy0 = this.height / 2;

    if (weapon.style === 'blade_wave') {
      // 🗡️ 黄金圣歌剑 / 觉醒【圣歌裁决巨剑】：释放 125px → 210px 圣光冲击气浪推开近身敌群（觉醒附带 1.2s 眩晕）
      const r = isEvo ? 210 : 125;
      this.triggerControlBladeWave(enemy.x, enemy.y, r, isEvo ? 310 : 210, isEvo ? 1.2 : 0);
    } else if (weapon.style === 'pierce_laser') {
      // ⚡ 电弧能量光剑 / 觉醒【超载双生光剑】：目标处爆开感电磁场麻痹定身并震退路径敌群
      const r = isEvo ? 175 : 130;
      const maxLen = Math.hypot(this.width, this.height);
      this.juice.spawnShockwave(enemy.x, enemy.y, r, '#22d3ee');
      for (const other of this.enemies) {
        if (!other.alive || other.id === enemy.id || !this.isEnemyVisible(other)) continue;
        const vx = other.x - cx0;
        const vy = other.y - cy0;
        const proj = vx * dirX + vy * dirY;
        const onLine = proj > 0 && proj <= maxLen && Math.abs(vx * -dirY + vy * dirX) <= other.radius + 34;
        const nearHit = Math.hypot(other.x - enemy.x, other.y - enemy.y) <= r;
        if (onLine || nearHit) {
          this.applyKnockback(other, dirX, dirY, isEvo ? 260 : 195);
          this.applyFreeze(other, isEvo ? 1.35 : 0.95);
          other.flashTimer = 0.05;
        }
      }
    } else if (weapon.style === 'rocket') {
      // 💥 紫晶脉冲手炮 / 觉醒【虚空坍缩重炮】：在处决点生成引力漩涡聚拢束缚周围敌群！
      audioManager.playGravityWell();
      this.gravityWells.push({
        x: enemy.x,
        y: enemy.y,
        radius: isEvo ? 185 : 140,
        life: isEvo ? 2.8 : 2.0,
        maxLife: isEvo ? 2.8 : 2.0,
        supernova: this.activeFusions.has('electromagnetic_vortex'),
      });
      if (this.gravityWells.length > 5) this.gravityWells.shift();
    } else if (weapon.style === 'blood_whip') {
      // 💀 诅咒死神巨镰 / 觉醒【冥府噬魂巨镰】：扩散暗黑恐惧震退波 + 定期汲取灵魂回血！
      const healEvery = isEvo ? 6 : 10;
      const r = isEvo ? 185 : 135;
      this.juice.spawnShockwave(enemy.x, enemy.y, r, '#fb7185');
      for (const other of this.enemies) {
        if (!other.alive || other.id === enemy.id || !this.isEnemyVisible(other)) continue;
        const ox = other.x - enemy.x;
        const oy = other.y - enemy.y;
        const od = Math.hypot(ox, oy);
        if (od <= r) {
          this.applyKnockback(other, ox / (od || 1), oy / (od || 1), isEvo ? 260 : 195);
          if (isEvo) this.applyFreeze(other, 0.75);
          other.flashTimer = 0.04;
        }
      }
      if (this.manualKills % healEvery === 0 && this.playerHp < this.playerMaxHp) {
        this.playerHp = Math.min(this.playerMaxHp, this.playerHp + 1);
        this.juice.spawnFloatingText(cx0, cy0 - 44, '💀 噬魂汲取 +1 HP', '#4ade80', 1.22);
      }
    } else if (weapon.style === 'crystal_katana') {
      // ❄️ 凛冬星辰冰刃 / 觉醒【永恒凛冬神刃】：1 路 → 三叉戟 3 路寒冰地刺冻结整条路径敌人！
      audioManager.playFrostNova(false);
      const baseAng = Math.atan2(dirY, dirX);
      const lanes = isEvo ? [-0.32, 0, 0.32] : [0];
      for (const laneOff of lanes) {
        const ldx = Math.cos(baseAng + laneOff);
        const ldy = Math.sin(baseAng + laneOff);
        for (let s = 1; s <= 5; s++) {
          const sx = enemy.x + ldx * s * 42;
          const sy = enemy.y + ldy * s * 42;
          this.iceSpikes.push({
            x: sx,
            y: sy,
            height: 22 + (s % 2) * 8,
            life: 0.65,
            maxLife: 0.65,
          });
          for (const other of this.enemies) {
            if (!other.alive || other.id === enemy.id || !this.isEnemyVisible(other)) continue;
            if (Math.hypot(other.x - sx, other.y - sy) <= 42) {
              this.applyFreeze(other, 1.8);
              this.applyKnockback(other, ldx, ldy, 200, true);
              other.flashTimer = 0.05;
            }
          }
        }
      }
    } else if (weapon.style === 'prism_bow') {
      // 🏹 雷霆风暴神弓 / 觉醒【苍穹万钧神弓】：处决向周围 4~6 名敌人连锁弹射风暴雷矢麻痹震退！
      this.triggerRicochet(enemy, isEvo ? 6 : 4, true, isEvo ? 200 : 160);
    }

    // 毒菇怪临终孢子爆裂：震退周围怪物，提供额外空间缓冲
    if (enemy.kind === 'mushroom') {
      this.juice.spawnShockwave(enemy.x, enemy.y, 115, '#4ade80');
      for (const other of this.enemies) {
        if (!other.alive || other.id === enemy.id) continue;
        const dx = other.x - enemy.x;
        const dy = other.y - enemy.y;
        const d = Math.hypot(dx, dy);
        if (d <= 115) {
          this.applyKnockback(other, dx / (d || 1), dy / (d || 1), 190);
        }
      }
    }

    // 暗影幻影分身碎裂为紫焰，不留哥布林尸体
    if (enemy.isBossClone) {
      this.juice.spawnShockwave(enemy.x, enemy.y, 72, '#d946ef');
      this.juice.spawnFloatingText(
        enemy.x,
        enemy.y - 30,
        '🟣 幻影击碎!',
        '#e879f9',
        1.15
      );
    } else {
      // 生成怪物倒地死亡动画 + 2 秒半透明尸体残留
      const defaultLeft = DEFAULT_FACING_LEFT.has(enemy.kind);
      const shouldFlip = defaultLeft
        ? enemy.x < this.width / 2
        : enemy.x > this.width / 2;
      this.corpses.push({
        kind: enemy.kind,
        x: enemy.x,
        y: enemy.y,
        flipX: shouldFlip,
        isElite: enemy.isElite,
        animElapsed: 0,
        animDuration: this.getEnemyDeathDuration(enemy.kind, enemy.isElite),
        lingerRemaining: 2.0,
        lingerTotal: 2.0,
      });
      if (this.corpses.length > 45) {
        this.corpses.shift();
      }
    }

    // 掉落经验球（全部由玩家亲手处决，100% 满额经验）
    const orbCount = enemy.isBoss ? 4 : enemy.isElite ? 2 : 1;
    const baseXp = enemy.isBoss
      ? 12
      : enemy.isElite
      ? 9
      : Math.round((4 + Math.floor(enemy.word.length * 0.4)) * enemy.xpScale);

    for (let i = 0; i < orbCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 55 + Math.random() * 65;
      this.xpOrbs.push({
        x: enemy.x,
        y: enemy.y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        value: baseXp,
        isEliteDrop: enemy.isElite,
        age: 0,
      });
    }

    // === 1. ⚔️ 居合气浪 & 金色融合【绝对剑域】：大范围冲击气浪强力推开周围敌群 ===
    const bladeWaveLv = this.skillLevels.get('blade_wave') ?? 0;
    const hasBladeDomain = this.activeFusions.has('absolute_blade_domain');
    if (bladeWaveLv > 0) {
      const waveRadius = (130 + bladeWaveLv * 35) * (hasBladeDomain ? 1.4 : 1);
      const waveForce = 215 * (1 + bladeWaveLv * 0.25) * (hasBladeDomain ? 1.35 : 1);
      this.triggerControlBladeWave(enemy.x, enemy.y, waveRadius, waveForce, 0);
    }

    // === 2. ❄️ 寒冰新星：扩散冰环将周围敌人冻结定身 ===
    const frostNovaLv = this.skillLevels.get('frost_nova') ?? 0;
    if (frostNovaLv > 0) {
      const radius = 120 + frostNovaLv * 30;
      const freezeDur = 1.1 + frostNovaLv * 0.35;
      this.triggerFrostNova(enemy.x, enemy.y, radius, freezeDur);
    }

    // === 3. 🔥 焦土泥潭 & 金色融合【极寒冻土】：留下高减速焦土区域，结束时可选释放冰环 ===
    const pyreLv = this.skillLevels.get('corpse_pyre') ?? 0;
    const hasArctic = this.activeFusions.has('arctic_permafrost');
    if (pyreLv > 0) {
      const life = 2.8 + pyreLv * 0.6;
      const radius = (85 + pyreLv * 22) * (hasArctic ? 1.35 : 1);
      this.fireZones.push({
        x: enemy.x,
        y: enemy.y,
        radius,
        life,
        maxLife: life,
        detonateIn: null,
        canChain: hasArctic,
      });
      if (this.fireZones.length > 18) {
        this.fireZones.shift();
      }
    }

    // === 4. 🌑 引力黑洞 & 金色融合【电磁引力场】：聚拢束缚散乱敌群 ===
    const gravLv = this.skillLevels.get('gravity_well') ?? 0;
    const hasEmVortex = this.activeFusions.has('electromagnetic_vortex');
    if (gravLv > 0) {
      const every = Math.max(2, 5 - gravLv);
      if (this.manualKills % every === 0) {
        audioManager.playGravityWell();
        const life = 2.4 + gravLv * 0.4;
        this.gravityWells.push({
          x: enemy.x,
          y: enemy.y,
          radius: (150 + gravLv * 22) * (hasEmVortex ? 1.35 : 1),
          life,
          maxLife: life,
          supernova: hasEmVortex,
        });
        if (this.gravityWells.length > 5) this.gravityWells.shift();
      }
    }

    // === 5. ⏳ 心流时停：达到连杀阶梯自动触发全屏时空静止 ===
    const chronoLv = this.skillLevels.get('chrono_freeze') ?? 0;
    if (chronoLv > 0) {
      const needStreak = Math.max(8, 14 - chronoLv * 2);
      if (this.killStreak > 0 && this.killStreak % needStreak === 0) {
        this.triggerChronoFreeze(2.2 + chronoLv * 0.4, '⏳ 心流时停!');
      }
    }

    // === 6. ⚔️ 心流进化：每阶段增加一种立刻能感知的处决余波 ===
    if (this.weaponStage > 0) {
      const stageRadius = 72 + this.weaponStage * 24;
      this.juice.spawnShockwave(
        enemy.x,
        enemy.y,
        stageRadius,
        this.weaponStage >= 2 ? '#7dd3fc' : '#38bdf8'
      );
      for (const other of this.enemies) {
        if (!other.alive || other.id === enemy.id || !this.isEnemyVisible(other)) continue;
        const dx = other.x - enemy.x;
        const dy = other.y - enemy.y;
        const d = Math.hypot(dx, dy);
        if (d > stageRadius) continue;
        this.applyKnockback(
          other,
          dx / (d || 1),
          dy / (d || 1),
          58 + this.weaponStage * 22
        );
        if (this.weaponStage >= 2) {
          this.applyFreeze(other, 0.35 + this.weaponStage * 0.15);
        }
      }
    }

    if (
      this.weaponStage >= 3 &&
      this.combo >= 10 &&
      this.manualKills % 5 === 0
    ) {
      this.triggerChronoFreeze(0.9, '⚔️ 终局共鸣!');
      this.juice.addDirectionalShake(0, 1, 8);
    }

    if (enemy.isBoss) {
      // Boss 击破：立即解除致盲，全屏清屏 + [SPACE] 清屏次数 +1 + 回血/强化，随后无尽推进下一波
      this.blindTimer = 0;
      this.blindFlashTimer = 0;
      this.screenClearCharges += 1;
      if (this.playerHp < this.playerMaxHp) {
        this.playerHp = Math.min(this.playerMaxHp, this.playerHp + 1);
      }
      this.applyAutoLevelReward();
      this.clearAllNonBossEnemies('boss_kill');
      this.wave += 1;
      this.waveQuota = getWaveConfig(this.wave).quota;
      this.waveSpawnedCount = 0;
      this.wavePhase = 'spawning';
      this.bossIntroTimer = 0;
      this.spawnTimer = 1.4;
      audioManager.playSynergyUnlock();
      this.juice.spawnShockwave(
        this.width / 2,
        this.height / 2,
        260,
        '#38bdf8'
      );
      this.juice.spawnFloatingText(
        this.width / 2,
        this.height / 2 - 86,
        `⚔️ WAVE ${this.wave} 开启!`,
        '#7dd3fc',
        1.48
      );
    }
    this.emitHud(true);
  }

  /** 🌟 按空格触发击杀 Boss 奖励的全屏清屏技能 */
  private tryTriggerScreenClearSkill(): boolean {
    if (this.screenClearCharges <= 0) return false;
    this.screenClearCharges -= 1;
    this.clearAllNonBossEnemies('skill');
    return true;
  }

  /** 🌟 清理全屏所有非 Boss 敌人（击杀 Boss 瞬间 / 按空格释放清屏技能） */
  private clearAllNonBossEnemies(source: 'boss_kill' | 'skill'): void {
    const cx = this.width / 2;
    const cy = this.height / 2;
    const maxRadius = Math.hypot(this.width, this.height) * 0.72;
    let cleared = 0;

    for (const e of this.enemies) {
      if (!e.alive || e.isBoss) continue;
      e.alive = false;
      if (this.lockedEnemyId === e.id) {
        this.lockedEnemyId = null;
      }
      cleared += 1;
      this.kills += 1;
      if (e.isElite) this.eliteKills += 1;

      const dx = e.x - cx;
      const dy = e.y - cy;
      const dist = Math.hypot(dx, dy) || 1;
      const dirX = dx / dist;
      const dirY = dy / dist;

      if (e.isBossProjectile) {
        this.juice.spawnShockwave(e.x, e.y, 34, '#e879f9');
      } else {
        this.corpses.push({
          kind: e.kind,
          x: e.x,
          y: e.y,
          flipX: e.x < cx,
          isElite: e.isElite,
          animElapsed: 0,
          animDuration: this.getEnemyDeathDuration(e.kind, e.isElite),
          lingerRemaining: 1.6,
          lingerTotal: 1.6,
        });
        this.xpOrbs.push({
          x: e.x,
          y: e.y,
          vx: dirX * 65,
          vy: dirY * 65,
          value: Math.max(8, Math.round(e.word.length * 4 * e.xpScale)),
          isEliteDrop: e.isElite,
          age: 0,
        });
      }
      this.juice.triggerLightSlash(e.x, e.y, dirX, dirY, '#fde047', 1, 1.35);
    }

    audioManager.playWardingPurify();
    audioManager.playCrossSlash();
    this.crossSlashes.push({
      x: cx,
      y: cy,
      life: 0.34,
      maxLife: 0.34,
      color: '#fde047',
    });
    this.juice.spawnShockwave(cx, cy, maxRadius, '#fde047');
    this.juice.addDirectionalShake(0, 1, source === 'boss_kill' ? 11 : 9);
    this.juice.spawnFloatingText(
      cx,
      cy - 60,
      source === 'boss_kill'
        ? `🌟 BOSS 击破 · 全屏清屏! 获得 [SPACE] 清屏 +1!`
        : cleared > 0
        ? `🌟 [SPACE] 全屏清屏! 净化 ${cleared} 敌!`
        : '🌟 [SPACE] 全屏荡魔!',
      '#fde047',
      1.32
    );
    this.emitHud(true);
  }

  /** ⚔️ 纯控场冲击气浪：强力推开范围内怪物（可选附带眩晕定身，零秒杀） */
  private triggerControlBladeWave(
    x: number,
    y: number,
    radius: number,
    force: number,
    stunSec: number
  ): void {
    audioManager.playSwordWave();
    this.juice.spawnShockwave(x, y, radius, stunSec > 0 ? '#facc15' : '#38bdf8');

    for (const other of this.enemies) {
      if (!other.alive || !this.isEnemyVisible(other)) continue;
      const ox = other.x - x;
      const oy = other.y - y;
      const od = Math.hypot(ox, oy);
      if (od > radius) continue;

      this.applyKnockback(other, ox / (od || 1), oy / (od || 1), force, true);
      if (stunSec > 0) {
        this.applyFreeze(other, stunSec);
      }
      other.flashTimer = 0.04;
    }
  }

  /** ❄️ 纯控场寒冰新星：冻结定身范围内所有敌人（零秒杀） */
  private triggerFrostNova(
    x: number,
    y: number,
    radius: number,
    freezeDur: number
  ): void {
    audioManager.playFrostNova(false);
    this.juice.spawnShockwave(x, y, radius, '#7dd3fc');

    for (const other of this.enemies) {
      if (!other.alive || !this.isEnemyVisible(other)) continue;
      const dx = other.x - x;
      const dy = other.y - y;
      const d = Math.hypot(dx, dy);
      if (d > radius) continue;
      this.applyFreeze(other, freezeDur);
      this.applyKnockback(other, dx / (d || 1), dy / (d || 1), 115);
    }
  }

  /** 主动技能：空格 EMP 救命电磁脉冲（全屏强力震飞 + 麻痹定身，融合【终焉时停】全屏冰封 3.5s！零秒杀） */
  private tryTriggerEmp(): void {
    const empLv = this.skillLevels.get('emp_blast') ?? 0;
    if (empLv <= 0 || this.empCooldown > 0) return;

    const hasTheWorld = this.activeFusions.has('the_world');
    let cooldownTotal = Math.max(7, 13.5 - empLv * 2);
    if (hasTheWorld) {
      cooldownTotal *= 0.7;
    }
    this.empCooldown = cooldownTotal;

    const cx = this.width / 2;
    const cy = this.height / 2;
    const stunDur = 1.0 + empLv * 0.35;

    if (hasTheWorld) {
      audioManager.playTimeStop();
    } else {
      audioManager.playEmpBlast();
    }
    this.juice.spawnShockwave(
      cx,
      cy,
      Math.max(this.width, this.height) * 0.68,
      hasTheWorld ? '#e879f9' : '#22d3ee'
    );
    this.juice.addDirectionalShake(0, 1, 9);
    this.juice.spawnFloatingText(
      cx,
      cy - 42,
      hasTheWorld ? '🕰️ THE WORLD · 终焉时停!' : '💥 EMP 全屏震飞麻痹!',
      hasTheWorld ? '#e879f9' : '#22d3ee',
      hasTheWorld ? 1.4 : 1.25
    );

    for (const enemy of this.enemies) {
      if (!enemy.alive || !this.isEnemyVisible(enemy)) continue;
      const dx = enemy.x - cx;
      const dy = enemy.y - cy;
      const d = Math.hypot(dx, dy) || 1;
      const nx = dx / d;
      const ny = dy / d;

      enemy.knockX += nx * 360;
      enemy.knockY += ny * 360;
      enemy.flashTimer = 0.08;
      if (enemy.dashActiveTimer > 0) enemy.dashActiveTimer = 0;

      if (hasTheWorld) {
        enemy.freezeTimer = Math.max(enemy.freezeTimer, enemy.isBoss ? 2.2 : 3.5);
      } else {
        this.applyFreeze(enemy, stunDur);
      }
    }

    this.emitHud(true);
  }

  /** 从对象池发射当前主神器的像素弹道 */
  private spawnBullet(
    x: number,
    y: number,
    tx: number,
    ty: number,
    color: string,
    style: AttackStyle
  ): void {
    const b = this.bulletPool.acquire();
    const duration = 0.14;
    b.startX = x;
    b.startY = y;
    b.x = x;
    b.y = y;
    b.targetX = tx;
    b.targetY = ty;
    const dx = tx - x;
    const dy = ty - y;
    b.vx = dx / duration;
    b.vy = dy / duration;
    b.color = color;
    b.life = duration;
    b.maxLife = duration;
    b.style = style;
    b.spin = Math.random() * Math.PI * 2;
  }

  /** 收集当前场上所有存活敌人与互动机关已占用的首字母（全局严格唯一防误锁） */
  private collectActiveInitials(excludeEnemyId?: number): Set<string> {
    const used = new Set<string>();
    for (const e of this.enemies) {
      if (e.alive && e.id !== excludeEnemyId && e.typedIndex < e.word.length) {
        used.add(e.word[0]);
      }
    }
    for (const p of this.props) {
      if (p.alive && p.typedIndex < p.word.length) {
        used.add(p.word[0]);
      }
    }
    return used;
  }

  /** 生成 Boss 阶段空格连词（已解锁词库 + weakestKey + 首词唯一首字母）。 */
  private createBossPhrase(excludeInitials: Set<string>): string {
    return buildBossPhrase({
      words: this.engine.getUnlockedWords(),
      unlockedLetters: this.engine.getUnlockedLetters(),
      excludeInitials,
      weakestKey: this.engine.getWeakestKey(),
    });
  }

  private getLockedProp(): ArenaProp | null {
    if (this.lockedPropId === null) return null;
    const found = this.props.find((p) => p.alive && p.id === this.lockedPropId);
    if (!found) {
      this.lockedPropId = null;
      return null;
    }
    return found;
  }

  /** 处理敲击互动机关的击键与引爆触发 */
  private handlePropKeystroke(prop: ArenaProp, pressed: string, now: number): void {
    const expected = prop.word[prop.typedIndex];
    if (!expected) {
      this.lockedPropId = null;
      return;
    }

    const ksResult = this.engine.recordKeystroke(expected, pressed, now);
    this.recordRunLetterStat(expected as Letter, ksResult.correct, ksResult.latencyMs);

    if (!ksResult.correct) {
      this.runMisses += 1;
      this.triggerWeaponJam(expected, pressed, now);
      return;
    }

    this.runHits += 1;
    this.combo += 1;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    this.awardFlow(expected === this.engine.getWeakestKey() ? 6 : 2);

    const cx = this.width / 2;
    const cy = this.height / 2;
    const dx = prop.x - cx;
    const dy = prop.y - cy;
    const dist = Math.hypot(dx, dy) || 1;
    const dirX = dx / dist;
    const dirY = dy / dist;

    this.playerAimAngle = Math.atan2(dy, dx);
    this.playerFacingLeft = dx < 0;
    this.playerAttackVariant = this.playerAttackVariant === 1 ? 2 : 1;
    this.playerAttackTimer = 0.25;
    if (this.playerAttackVariant === 1) this.playerAttackSprite.reset();
    else this.playerAttack2Sprite.reset();

    const w = this.getCurrentWeapon();
    this.spawnBullet(cx, cy, prop.x, prop.y, w.color, w.style);

    prop.typedIndex += 1;
    prop.flashTimer = 0.05;

    if (prop.typedIndex >= prop.word.length) {
      this.triggerPropEffect(prop, dirX, dirY);
    } else {
      audioManager.playWeaponLightHit(w.style, this.combo);
      this.juice.triggerLightHit(prop.x, prop.y, dirX, dirY, '#fde047');
    }
  }

  /** 引爆/触发互动机关的纯控场特效（零自动秒杀） */
  private triggerPropEffect(prop: ArenaProp, dirX: number, dirY: number): void {
    prop.alive = false;
    if (this.lockedPropId === prop.id) this.lockedPropId = null;
    this.engine.recordWordCompleted();
    this.awardFlow(15);

    if (prop.kind === 'barrel') {
      // 🔥 震荡火药桶：230px 巨力气浪，将范围内所有怪物强力震飞并眩晕 1.5s！
      const blastR = 230;
      audioManager.playCorpseExplode();
      this.juice.triggerKillExecution(prop.x, prop.y, dirX, dirY, true);
      this.juice.spawnShockwave(prop.x, prop.y, blastR, '#fb923c');
      this.juice.addDirectionalShake(dirX, dirY, 13);
      this.juice.spawnFloatingText(prop.x, prop.y - 34, '🔥 巨力震飞眩晕!', '#fb923c', 1.35);

      for (const e of this.enemies) {
        if (!e.alive || !this.isEnemyVisible(e)) continue;
        const dx = e.x - prop.x;
        const dy = e.y - prop.y;
        const d = Math.hypot(dx, dy);
        if (d <= blastR) {
          this.applyKnockback(e, dx / (d || 1), dy / (d || 1), 360);
          this.applyFreeze(e, 1.5);
          e.flashTimer = 0.08;
        }
      }
    } else if (prop.kind === 'frost_totem') {
      // ❄️ 寒冰图腾：全屏寒冰新星，强制冰封场上所有可视敌人 3.0 秒！
      audioManager.playFrostNova(true);
      this.juice.spawnShockwave(prop.x, prop.y, Math.max(this.width, this.height) * 0.75, '#7dd3fc');
      this.juice.addDirectionalShake(0, 1, 7);
      this.juice.spawnFloatingText(prop.x, prop.y - 34, '❄️ 全屏冰封 3s!', '#7dd3fc', 1.35);

      for (const e of this.enemies) {
        if (!e.alive || !this.isEnemyVisible(e)) continue;
        e.freezeTimer = Math.max(e.freezeTimer, e.isElite ? 1.8 : 3.0);
        e.flashTimer = 0.06;
      }
    } else {
      // 💰 逃跑的黄金宝箱：爆 6 颗经验球 + 回 1 HP + 触发一次自动强化
      audioManager.playSynergyUnlock();
      this.juice.triggerKillExecution(prop.x, prop.y, dirX, dirY, true);
      this.juice.spawnShockwave(prop.x, prop.y, 140, '#fde047');
      this.juice.spawnFloatingText(prop.x, prop.y - 36, '💰 黄金秘宝! +1 HP', '#fde047', 1.35);

      if (this.playerHp < this.playerMaxHp) {
        this.playerHp = Math.min(this.playerMaxHp, this.playerHp + 1);
      }
      for (let i = 0; i < 6; i++) {
        const ang = (i * Math.PI * 2) / 6;
        this.xpOrbs.push({
          x: prop.x,
          y: prop.y,
          vx: Math.cos(ang) * 85,
          vy: Math.sin(ang) * 85,
          value: 10,
          isEliteDrop: true,
          age: 0,
        });
      }
      this.awardFlow(35);
      this.applyAutoLevelReward();
    }

    this.emitHud(true);
  }

  /** 生成战场互动机关（炸药桶 / 寒冰图腾 / 逃跑黄金宝箱） */
  private spawnArenaProp(kind: PropKind): void {
    const used = this.collectActiveInitials();
    const isMimic = kind === 'chest_mimic';
    const word = this.engine.nextUniqueWord({
      excludeInitials: used,
      minLength: isMimic ? 5 : 3,
      maxLength: isMimic ? 6 : 4,
    });
    if (!word) return;

    const cx = this.width / 2;
    const cy = this.height / 2;

    if (isMimic) {
      // 横穿屏幕逃跑的黄金宝箱（从左向右或从右向左）
      const fromLeft = Math.random() < 0.5;
      const laneY =
        Math.random() < 0.5
          ? Math.max(84, cy - 150)
          : Math.min(this.height - 68, cy + 150);
      this.props.push({
        id: this.nextPropId++,
        kind,
        x: fromLeft ? 44 : this.width - 44,
        y: laneY,
        vx: fromLeft ? 68 : -68,
        vy: 0,
        radius: 18,
        word,
        typedIndex: 0,
        life: 14,
        maxLife: 14,
        flashTimer: 0,
        alive: true,
      });
      this.juice.spawnFloatingText(cx, 38, '💰 黄金宝箱正在逃跑，快敲词截停!', '#fde047', 1.15);
      return;
    }

    // 炸药桶 / 寒冰图腾：刷新在战场中圈安全位置（避开中心玩家与左上羁绊栏）
    let px = cx;
    let py = cy;
    for (let attempt = 0; attempt < 10; attempt++) {
      const ang = Math.random() * Math.PI * 2;
      const r = 130 + Math.random() * Math.min(130, Math.min(this.width, this.height) * 0.25);
      px = Math.max(165, Math.min(this.width - 70, cx + Math.cos(ang) * r));
      py = Math.max(80, Math.min(this.height - 70, cy + Math.sin(ang) * r));
      if (Math.hypot(px - cx, py - cy) >= 105) break;
    }

    this.props.push({
      id: this.nextPropId++,
      kind,
      x: px,
      y: py,
      vx: 0,
      vy: 0,
      radius: 17,
      word,
      typedIndex: 0,
      life: 12,
      maxLife: 12,
      flashTimer: 0,
      alive: true,
    });
  }

  /** 刷怪器：保证同屏首字母尽量不重复，并按玩家 WPM 动态缩放移速 */
  private spawnEnemy(
    forceElite: boolean,
    forcedKind?: Exclude<
      EnemyKind,
      | 'elite'
      | 'boss_wizard'
      | 'boss_prism'
      | 'boss_golem'
      | 'boss_executioner'
      | 'boss_bringer'
      | 'boss_nightborne'
      | 'boss_wraith'
    >
  ): boolean {
    const activeInitials = this.collectActiveInitials();

    const weakestKey = this.engine.getWeakestKey();
    const isElite = forceElite || (!forcedKind && Math.random() < 0.16);
    const arch = isElite
      ? null
      : forcedKind
      ? ENEMY_ARCHETYPES.find((a) => a.kind === forcedKind) ??
        rollEnemyArchetype(this.wave)
      : rollEnemyArchetype(this.wave);

    const minLen = isElite ? 5 : arch!.minWordLen;
    const maxLen = isElite ? 8 : arch!.maxWordLen;

    // 严格保证同屏所有存活敌人首字母唯一：若当前所有可用首字母均已被占用，则暂缓刷怪
    const word = this.engine.nextUniqueWord({
      focusKey: isElite ? weakestKey : null,
      excludeInitials: activeInitials,
      minLength: minLen,
      maxLength: maxLen,
    });
    if (!word) {
      return false;
    }

    // 动态速度：根据玩家历史平均 WPM + 每波次 +11% + 怪物生态速度倍率（拉升怪海冲脸压迫感！）
    const avgWpm = this.engine.getAverageWpm();
    const wpmScale = Math.max(0.75, Math.min(1.95, avgWpm / 34));
    const waveRamp = 1 + (this.wave - 1) * 0.11;
    const kindSpeed = isElite ? 44 : 52 * arch!.speedMult;
    const baseSpeed = kindSpeed * wpmScale * waveRamp;

    // 从四周屏幕外随机边缘生成
    const edge = Math.floor(Math.random() * 4);
    const margin = 28;
    let x = 0;
    let y = 0;
    if (edge === 0) {
      x = 60 + Math.random() * Math.max(120, this.width - 120);
      y = -margin;
    } else if (edge === 1) {
      x = this.width + margin;
      y = 40 + Math.random() * Math.max(100, this.height - 90);
    } else if (edge === 2) {
      x = 60 + Math.random() * Math.max(120, this.width - 120);
      y = this.height + margin;
    } else {
      x = -margin;
      y = 50 + Math.random() * Math.max(80, this.height - 100);
    }

    const kind: EnemyKind = isElite ? 'elite' : arch!.kind;
    const dashProfile = isElite ? null : ENEMY_DASH_PROFILES[arch!.kind];

    this.enemies.push({
      id: this.nextEnemyId++,
      kind,
      x,
      y,
      vx: 0,
      vy: 0,
      radius: isElite ? 22 : arch!.radius,
      word,
      typedIndex: 0,
      speed: baseSpeed,
      knockResist: isElite ? 0.65 : arch!.knockResist,
      flying: isElite ? false : arch!.flying,
      xpScale: isElite ? 1.0 : arch!.xpScale,
      curveAmp: isElite ? 0 : arch!.curveAmp,
      curveFreq: isElite ? 0 : arch!.curveFreq,
      dashCooldown: dashProfile
        ? dashProfile.interval * 0.72 + Math.random() * 0.65
        : 0,
      dashActiveTimer: 0,
      enraged: false,
      isElite,
      shieldActive: isElite,
      weakKey: isElite ? weakestKey : undefined,
      flashTimer: 0,
      hitAnimTimer: 0,
      freezeTimer: 0,
      burnAccum: 0,
      scaleX: 1,
      scaleY: 1,
      knockX: 0,
      knockY: 0,
      animPhase: Math.random() * Math.PI * 2,
      alive: true,
    });
    return true;
  }

  private getLockedEnemy(): Enemy | null {
    if (this.lockedEnemyId === null) return null;
    const found = this.enemies.find(
      (e) => e.alive && e.id === this.lockedEnemyId
    );
    if (!found) {
      this.lockedEnemyId = null;
      return null;
    }
    if (found.bossInvulnerable) {
      this.lockedEnemyId = null;
      return null;
    }
    return found;
  }

  /** 清空本波小怪后进入 1.4s 压迫感 Boss 登场演出 */
  private beginBossIntro(): void {
    this.wavePhase = 'boss_intro';
    this.bossIntroTimer = BOSS_INTRO_DURATION;
    this.lockedEnemyId = null;
    this.lockedPropId = null;
    this.props = [];
    const fromLeft = Math.random() < 0.5;
    const patrol = this.getBossPatrolBounds();
    this.bossIntroX = fromLeft ? patrol.minX : patrol.maxX;
    this.bossIntroY = Math.max(
      patrol.minY,
      Math.min(patrol.maxY, this.height * 0.5)
    );
    audioManager.playBossEntrance();
    this.emitHud(true);
  }

  /** 登场演出结束：巨型 Evil Wizard 2 震地现身并进入纯净 Boss 战 */
  private spawnWaveBoss(): void {
    this.wavePhase = 'boss_fight';
    this.spawnBoss(this.bossIntroX, this.bossIntroY);
    audioManager.playSeismicSlam();
    this.juice.spawnShockwave(
      this.bossIntroX,
      this.bossIntroY,
      250,
      '#f43f5e'
    );
    this.juice.spawnShockwave(
      this.bossIntroX,
      this.bossIntroY,
      150,
      '#fde047'
    );
    this.juice.addDirectionalShake(0, 1, 13);
    this.emitHud(true);
  }

  /** 刷出本波巨型 Boss（多段空格连词 + 双技能交替） */
  private spawnBoss(spawnX: number, spawnY: number): void {
    const bossKind = getWaveBossKind(this.wave);
    const bossName = getWaveBossName(bossKind);
    const activeInitials = this.collectActiveInitials();
    const word = this.createBossPhrase(activeInitials);
    const avgWpm = this.engine.getAverageWpm();
    const wpmScale = Math.max(0.65, Math.min(1.6, avgWpm / 35));
    const config = getWaveConfig(this.wave);
    const patrol = this.getBossPatrolBounds();
    const clampedSpawnY = Math.max(
      patrol.minY,
      Math.min(patrol.maxY, spawnY)
    );
    const edgeSpan = Math.max(1, patrol.maxY - patrol.minY);
    const startT =
      spawnX < this.width / 2
        ? 3 + (patrol.maxY - clampedSpawnY) / edgeSpan
        : 1 + (clampedSpawnY - patrol.minY) / edgeSpan;
    const startPoint = getPerimeterPoint(
      startT,
      patrol.minX,
      patrol.maxX,
      patrol.minY,
      patrol.maxY
    );
    const openingSkill: NonNullable<Enemy['bossNextSkill']> =
      bossKind === 'boss_executioner'
        ? 'split'
        : bossKind === 'boss_nightborne'
        ? 'missiles'
        : 'beam';

    this.enemies.push({
      id: this.nextEnemyId++,
      kind: bossKind,
      x: startPoint.x,
      y: startPoint.y,
      vx: 0,
      vy: 0,
      radius: 48,
      word,
      typedIndex: 0,
      speed: 30 * wpmScale * (bossKind === 'boss_nightborne' ? 1.25 : 1),
      knockResist: 0.28,
      flying: true,
      xpScale: 1.0,
      curveAmp: 0,
      curveFreq: 0,
      dashCooldown: 0,
      dashActiveTimer: 0,
      enraged: false,
      isElite: false,
      isBoss: true,
      bossPhasesRemaining: config.bossPhases,
      bossPhasesTotal: config.bossPhases,
      bossSkillCooldown: config.bossSkillInitialCooldown,
      bossSkillCooldownMax: config.bossSkillCooldownMax,
      bossSkillCdFlashTimer: 0,
      bossCastAnimTimer: 0,
      bossActionAnim: null,
      bossNextSkill: openingSkill,
      bossSkillStep: 0,
      bossBeamCharge: 0,
      bossBeamChargeMax: 0,
      bossBeamFireTimer: 0,
      bossBeamTargetAngle: 0,
      bossBeamStyle: undefined,
      bossStunTimer: 0,
      bossInvulnerable: false,
      bossIntermissionDone: false,
      bossPerimeterT: startT % 4,
      shieldActive: false,
      flashTimer: 0,
      hitAnimTimer: 0,
      freezeTimer: 0,
      burnAccum: 0,
      scaleX: 1,
      scaleY: 1,
      knockX: 0,
      knockY: 0,
      animPhase: 0,
      hasEnteredArena: true,
      alive: true,
    });

    this.juice.spawnFloatingText(
      startPoint.x,
      startPoint.y - 118,
      `⚡ ${bossName} 震地降临!`,
      '#fde047',
      1.25
    );
  }

  /**
   * 获取可视战斗区安全内边距（上下 HUD 均已移出画布）：
   * - 底部单词在怪物头顶，因此底部仅需 radius + 6 即可做到“一露身立刻亮词”
   * - 顶部留足 radius + 36 容纳头顶单词框
   */
  private getArenaBounds(radius: number): {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
  } {
    const padX = radius + 18;
    const padTop = radius + 36;
    const padBottom = radius + 6;
    return {
      minX: padX,
      maxX: Math.max(padX, this.width - padX),
      minY: padTop,
      maxY: Math.max(padTop, this.height - padBottom),
    };
  }

  /** Boss 最外圈顺时针巡航矩形：远离中心、避开顶部 Boss 血条与底部边缘 */
  private getBossPatrolBounds(): {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
  } {
    return computeBossPatrolBounds(this.width, this.height);
  }

  /** 播放 Boss 施法动作（attack1），让召唤/飞弹有明确的挥杖前摇 */
  private startBossCastAnimation(
    boss: Enemy,
    action?: Enemy['bossActionAnim']
  ): void {
    boss.bossCastAnimTimer = BOSS_CAST_ANIM_DURATION;
    if (boss.kind === 'boss_wizard' || boss.kind === 'boss_prism') {
      this.bossWizardAttackSprite.reset();
      return;
    }
    if (!isWaveBossKind(boss.kind) || !action) return;
    boss.bossActionAnim = action;
    this.getWaveBossSkillAnimator(boss.kind, action).reset();
  }

  /**
   * 四位波次 Boss 各自独立执行 3 技能 P1 轮换与 2 套 P2 狂暴复合连招；
   * 非波次旧 Boss 保留原有通用回退逻辑。
   */
  private castBossSkill(boss: Enemy): void {
    if (boss.bossInvulnerable) return;

    if (boss.kind === 'boss_nightborne') {
      this.performBossPhaseBlink(boss);
    }

    if (isWaveBossKind(boss.kind)) {
      const kit = getBossSkillKit(boss.kind);
      const step = boss.bossSkillStep ?? 0;
      if (boss.enraged) {
        const [primary, secondary] = kit.p2Combos[step % kit.p2Combos.length];
        boss.bossSkillStep = step + 1;
        this.executeBossSkill(boss, primary, false);
        this.executeBossSkill(boss, secondary, true);
      } else {
        const skill = kit.p1Rotation[step % kit.p1Rotation.length];
        boss.bossSkillStep = step + 1;
        this.executeBossSkill(boss, skill, false);
      }
      return;
    }

    if (boss.enraged) {
      const combo: 'blind' | 'beam' =
        boss.bossNextSkill === 'beam' ? 'beam' : 'blind';
      if (combo === 'blind') {
        this.castBossBlindSkill(boss);
        this.castBossMissileSkill(boss);
        boss.bossNextSkill = 'beam';
      } else {
        this.castBossBeamSkill(boss);
        this.castBossSplitSkill(boss);
        boss.bossNextSkill = 'blind';
      }
      return;
    }

    const next =
      boss.bossNextSkill === 'split' ||
      boss.bossNextSkill === 'missiles' ||
      boss.bossNextSkill === 'beam'
        ? boss.bossNextSkill
        : 'beam';
    if (next === 'beam') {
      this.castBossBeamSkill(boss);
      boss.bossNextSkill = 'split';
    } else if (next === 'split') {
      this.castBossSplitSkill(boss);
      boss.bossNextSkill = 'missiles';
    } else {
      this.castBossMissileSkill(boss);
      boss.bossNextSkill = 'beam';
    }
  }

  /** 将 Boss 专属技能 ID 分发到各自独特的实现与视觉形态 */
  private executeBossSkill(
    boss: Enemy,
    skill: BossSkillId,
    isSecondary: boolean
  ): void {
    switch (skill) {
      case 'golem_laser':
        this.castBossBeamSkill(boss, 'golem_cyan');
        break;
      case 'golem_arms':
        this.castBossMissileSkill(
          boss,
          'golem_arm',
          isSecondary ? 1 : undefined
        );
        break;
      case 'golem_quake':
        this.castBossSplitSkill(
          boss,
          'golem_quake',
          isSecondary ? 1 : undefined
        );
        break;
      case 'exec_wraiths':
        this.castBossSplitSkill(
          boss,
          'exec_wraiths',
          isSecondary ? 1 : undefined
        );
        break;
      case 'exec_scythes':
        this.castBossMissileSkill(boss, 'scythe', isSecondary ? 1 : undefined);
        break;
      case 'exec_mark':
        this.castBossDeathMarkSkill(boss);
        break;
      case 'bringer_pillars':
        this.castBossPillarsSkill(boss);
        break;
      case 'bringer_blind':
        this.castBossBlindSkill(boss, !isSecondary);
        break;
      case 'bringer_beam':
        this.castBossBeamSkill(boss, 'bringer_void');
        break;
      case 'night_blades':
        this.castBossMissileSkill(
          boss,
          'night_blade',
          isSecondary ? 2 : Math.min(3, getWaveConfig(this.wave).missileCount + 1)
        );
        break;
      case 'night_clones':
        this.castBossNightClonesSkill(boss);
        break;
      case 'night_nova':
        this.castBossBeamSkill(boss, 'night_nova');
        break;
    }
  }

  /** 半血转阶段：Boss 无敌蜷缩到正上方外缘，并刷出 3 颗星渊水晶 */
  private triggerBossIntermission(boss: Enemy): void {
    if (boss.bossIntermissionDone) return;
    boss.bossIntermissionDone = true;
    boss.bossInvulnerable = true;
    boss.bossBeamCharge = 0;
    boss.bossBeamFireTimer = 0;
    boss.bossCastAnimTimer = 0;
    boss.bossActionAnim = null;
    boss.bossStunTimer = 0;
    boss.bossSkillCooldown = BOSS_INTERMISSION_INITIAL_HARASS_CD;
    if (this.lockedEnemyId === boss.id) this.lockedEnemyId = null;

    // 转阶段聚焦水晶：清空残留召唤物/飞弹，保证 3 颗水晶首字母唯一且视线清晰
    for (const e of this.enemies) {
      if (!e.alive || e.id === boss.id) continue;
      if (e.isBossMinion || e.isBossProjectile) {
        e.alive = false;
        if (this.lockedEnemyId === e.id) this.lockedEnemyId = null;
      }
    }

    boss.x = this.width / 2;
    boss.y = this.getBossPatrolBounds().minY;
    boss.bossPerimeterT = 0.5;
    boss.vx = 0;
    boss.vy = 0;
    boss.knockX = 0;
    boss.knockY = 0;
    boss.scaleX = 1;
    boss.scaleY = 1;
    if (isWaveBossKind(boss.kind)) {
      this.getWaveBossIntermissionAnimator(boss.kind).reset();
    }

    audioManager.playBossEntrance();
    this.juice.spawnShockwave(boss.x, boss.y, 230, '#22d3ee');
    this.juice.spawnShockwave(boss.x, boss.y, 150, '#fde047');
    this.juice.spawnFloatingText(
      this.width / 2,
      this.height / 2 - 96,
      `🛡️ 转阶段! 限时击碎 ${BOSS_CRYSTAL_COUNT} 颗星渊水晶破盾!`,
      '#7dd3fc',
      1.42
    );

    this.spawnBossCrystals(boss);
    this.emitHud(true);
  }

  /** 在三角外围位置刷出 3 颗 4~5 字母星渊水晶，倒计时随波次收紧 */
  private spawnBossCrystals(boss: Enemy): void {
    const leftX = 86;
    const rightX = Math.max(leftX, this.width - 86);
    const upperY = Math.max(168, Math.round(this.height * 0.36));
    const lowerY = Math.max(upperY + 90, this.height - 92);
    const positions = [
      { x: leftX, y: upperY },
      { x: rightX, y: upperY },
      { x: Math.round(this.width / 2), y: lowerY },
    ];
    const crystalDuration = getWaveConfig(this.wave).crystalDuration;
    const excludeInitials = this.collectActiveInitials(boss.id);

    for (const pos of positions.slice(0, BOSS_CRYSTAL_COUNT)) {
      const word = this.pickBossCrystalWord(excludeInitials);
      if (!word) break;
      excludeInitials.add(word[0]);
      this.enemies.push({
        id: this.nextEnemyId++,
        kind: 'flying_eye',
        x: pos.x,
        y: pos.y,
        vx: 0,
        vy: 0,
        radius: 18,
        word,
        typedIndex: 0,
        speed: 0,
        knockResist: 0,
        flying: true,
        xpScale: 0,
        curveAmp: 0,
        curveFreq: 0,
        dashCooldown: 0,
        dashActiveTimer: 0,
        enraged: false,
        isElite: false,
        isBossProjectile: true,
        isBossCrystal: true,
        crystalOwnerId: boss.id,
        crystalTimer: crystalDuration,
        crystalMaxTimer: crystalDuration,
        shieldActive: false,
        flashTimer: 0,
        hitAnimTimer: 0,
        freezeTimer: 0,
        burnAccum: 0,
        scaleX: 1,
        scaleY: 1,
        knockX: 0,
        knockY: 0,
        animPhase: Math.random() * Math.PI * 2,
        hasEnteredArena: true,
        alive: true,
      });
      this.juice.spawnShockwave(pos.x, pos.y, 78, '#22d3ee');
      this.juice.spawnFloatingText(
        pos.x,
        pos.y - 44,
        '💎 星渊水晶!',
        '#67e8f9',
        1.15
      );
    }

    if (!this.enemies.some((e) => e.alive && e.isBossCrystal)) {
      // 极端词库兜底：没有可生成的水晶时直接破盾，避免转阶段软锁
      this.tryFinishBossIntermission(boss.id);
    }
  }

  /** 生成 4~5 字母、首字母未占用的水晶词；词库不可用时用已解锁字母合成。 */
  private pickBossCrystalWord(excludeInitials: Set<string>): string | null {
    const candidate = this.engine.nextUniqueWord({
      focusKey: this.engine.getWeakestKey(),
      excludeInitials,
      minLength: BOSS_CRYSTAL_WORD_MIN_LEN,
      maxLength: BOSS_CRYSTAL_WORD_MAX_LEN,
    });
    const normalized = (candidate ?? '').toLowerCase().replace(/[^a-z]/g, '');
    if (
      normalized.length >= BOSS_CRYSTAL_WORD_MIN_LEN &&
      normalized.length <= BOSS_CRYSTAL_WORD_MAX_LEN &&
      !excludeInitials.has(normalized[0])
    ) {
      return normalized;
    }

    const letters = this.engine
      .getUnlockedLetters()
      .map((letter) => letter.toLowerCase());
    const first = letters.find((letter) => !excludeInitials.has(letter));
    if (!first) return null;
    const rest = letters.filter((letter) => letter !== first);
    const pick = (idx: number) => rest[idx % Math.max(1, rest.length)] ?? first;
    return `${first}${pick(0)}${pick(1)}${pick(2)}`;
  }

  /** 转阶段护盾裂隙骚扰：发射 1 枚追踪暗影飞弹逼迫玩家切火保命 */
  private spawnIntermissionHarassMissile(boss: Enemy): void {
    const excludeInitials = this.collectActiveInitials();
    const word = pickShortMissileWord({
      words: this.engine.getUnlockedWords(),
      unlockedLetters: this.engine.getUnlockedLetters(),
      excludeInitials,
    });
    if (!word) return;

    const avgWpm = this.engine.getAverageWpm();
    const wpmScale = Math.max(0.75, Math.min(1.85, avgWpm / 34));
    const speed = (50 + (this.wave - 1) * 3.5) * wpmScale;
    const x = boss.x + (Math.random() - 0.5) * 60;
    const y = boss.y + 18;

    this.enemies.push({
      id: this.nextEnemyId++,
      kind: 'flying_eye',
      x,
      y,
      vx: 0,
      vy: 0,
      radius: 14,
      word,
      typedIndex: 0,
      speed,
      knockResist: 0.45,
      flying: true,
      xpScale: 0,
      curveAmp: 0,
      curveFreq: 0,
      dashCooldown: 0,
      dashActiveTimer: 0,
      enraged: false,
      isElite: false,
      isBossProjectile: true,
      bossProjectileStyle: isWaveBossKind(boss.kind)
        ? getBossSkillKit(boss.kind).harassStyle
        : 'orb',
      spawnGraceTimer: BOSS_SPAWN_GRACE_SEC,
      shieldActive: false,
      flashTimer: 0.08,
      hitAnimTimer: 0,
      freezeTimer: 0,
      burnAccum: 0,
      scaleX: 1,
      scaleY: 1,
      knockX: 0,
      knockY: 0,
      animPhase: Math.random() * Math.PI * 2,
      hasEnteredArena: true,
      alive: true,
    });
    audioManager.playBossMissileLaunch();
    this.juice.spawnShockwave(x, y, 52, '#e879f9');
  }

  /** 水晶敲碎或自爆后，若 Boss 已无存活水晶则破盾进入 P2 狂暴阶段 */
  private tryFinishBossIntermission(ownerId?: number): void {
    if (ownerId === undefined) return;
    const boss = this.enemies.find(
      (e) => e.alive && e.id === ownerId && e.isBoss
    );
    if (!boss || !boss.bossInvulnerable) return;
    if (
      this.enemies.some(
        (e) => e.alive && e.isBossCrystal && e.crystalOwnerId === ownerId
      )
    ) {
      return;
    }

    boss.bossInvulnerable = false;
    boss.enraged = true;
    boss.bossCastAnimTimer = 0.9;
    boss.bossActionAnim = 'armor_buff';
    boss.bossSkillCooldown = BOSS_P2_INITIAL_SKILL_CD;
    boss.bossSkillCdFlashTimer = BOSS_SKILL_FLASH_DURATION;
    boss.bossNextSkill = 'blind';
    boss.bossSkillStep = 0;
    boss.bossStunTimer = 0;
    boss.bossPerimeterT = 0.5;
    if (isWaveBossKind(boss.kind)) {
      this.getWaveBossSkillAnimator(boss.kind, 'armor_buff').reset();
    }
    audioManager.playShieldBreak();
    audioManager.playSeismicSlam();
    this.juice.spawnShockwave(boss.x, boss.y, 260, '#fb7185');
    this.juice.spawnShockwave(boss.x, boss.y, 170, '#fde047');
    this.juice.addDirectionalShake(0, 1, 13);
    this.juice.spawnFloatingText(
      this.width / 2,
      this.height / 2 - 96,
      '🔥 护盾破碎 · P2 狂暴阶段!',
      '#fb7185',
      1.5
    );
    this.emitHud(true);
  }

  /** 敲碎星渊水晶：碎盾音效、冲击波与破盾检查 */
  private shatterBossCrystal(
    crystal: Enemy,
    dirX: number,
    dirY: number
  ): void {
    this.kills += 1;
    this.manualKills += 1;
    this.awardFlow(16);
    this.engine.recordWordCompleted();
    audioManager.playShieldBreak();
    this.juice.triggerKillExecution(crystal.x, crystal.y, dirX, dirY, true);
    this.juice.spawnShockwave(crystal.x, crystal.y, 118, '#22d3ee');
    this.juice.spawnShockwave(crystal.x, crystal.y, 64, '#fde047');
    this.juice.spawnFloatingText(
      crystal.x,
      crystal.y - 34,
      '💎 水晶击碎!',
      '#67e8f9',
      1.35
    );
    this.tryFinishBossIntermission(crystal.crystalOwnerId);
  }

  /** Boss 空间瞬移：棱镜在中心周围换位，波次 Boss 沿外圈闪现，均留下残影 */
  private performBossPhaseBlink(boss: Enemy): void {
    if (boss.isBoss && boss.kind !== 'boss_prism') {
      const patrol = this.getBossPatrolBounds();
      const oldT = boss.bossPerimeterT ?? 0;
      const direction = Math.random() < 0.5 ? -1 : 1;
      const delta = direction * (0.45 + Math.random() * 0.7);
      const dimensions = this.getEnemyDrawDimensions(
        boss.kind,
        boss.isElite,
        true
      );
      const flipX = DEFAULT_FACING_LEFT.has(boss.kind)
        ? boss.x < this.width / 2
        : boss.x > this.width / 2;
      const fromX = boss.x;
      const fromY = boss.y;

      for (let i = 0; i < 3; i++) {
        const point = getPerimeterPoint(
          oldT + delta * (i / 4),
          patrol.minX,
          patrol.maxX,
          patrol.minY,
          patrol.maxY
        );
        this.bossAfterimages.push({
          x: point.x,
          y: point.y,
          life: 0.34 - i * 0.06,
          maxLife: 0.34,
          kind: boss.kind,
          drawWidth: dimensions.width,
          drawHeight: dimensions.height,
          flipX,
        });
      }

      const nextT = ((oldT + delta) % 4 + 4) % 4;
      const next = getPerimeterPoint(
        nextT,
        patrol.minX,
        patrol.maxX,
        patrol.minY,
        patrol.maxY
      );
      this.juice.spawnShockwave(fromX, fromY, 88, '#a855f7');
      boss.bossPerimeterT = nextT;
      boss.x = next.x;
      boss.y = next.y;
      boss.scaleX = 0.7;
      boss.scaleY = 1.3;
      boss.flashTimer = 0.08;
      audioManager.playBossBlink();
      this.juice.spawnShockwave(boss.x, boss.y, 110, '#fde047');
      return;
    }

    const cx = this.width / 2;
    const cy = this.height / 2;
    const curAngle = Math.atan2(boss.y - cy, boss.x - cx);
    const delta = (Math.random() < 0.5 ? 1 : -1) * (1.35 + Math.random() * 0.9);
    const targetAngle = curAngle + delta;
    const standoff = Math.min(205, Math.min(this.width, this.height) * 0.34);
    const bounds = this.getArenaBounds(boss.radius);
    const nextX = Math.max(
      bounds.minX,
      Math.min(bounds.maxX, cx + Math.cos(targetAngle) * standoff)
    );
    const nextY = Math.max(
      bounds.minY + 32,
      Math.min(bounds.maxY - 24, cy + Math.sin(targetAngle) * standoff)
    );

    for (let i = 0; i < 3; i++) {
      const t = i / 3;
      this.bossAfterimages.push({
        x: boss.x + (nextX - boss.x) * t,
        y: boss.y + (nextY - boss.y) * t,
        life: 0.32 - i * 0.05,
        maxLife: 0.32,
      });
    }
    this.juice.spawnShockwave(boss.x, boss.y, 88, '#c084fc');
    boss.x = nextX;
    boss.y = nextY;
    boss.scaleX = 0.65;
    boss.scaleY = 1.38;
    boss.flashTimer = 0.08;
    audioManager.playBossBlink();
    this.juice.spawnShockwave(boss.x, boss.y, 110, '#fde047');
  }

  /** 死亡使者 / 棱镜 Boss 技能：星渊致盲（收窄玩家视野为聚光圈） */
  private castBossBlindSkill(boss: Enemy, spawnSoloOrb = false): void {
    boss.bossSkillCooldown = boss.bossSkillCooldownMax ?? BOSS_SKILL_COOLDOWN_MAX;
    boss.bossSkillCdFlashTimer = BOSS_SKILL_FLASH_DURATION;
    boss.bossCastAnimTimer = 0.85;
    boss.bossActionAnim = 'armor_buff';
    if (isWaveBossKind(boss.kind)) {
      this.getWaveBossSkillAnimator(boss.kind, 'armor_buff').reset();
    }

    const duration = getWaveConfig(this.wave).blindDuration;
    this.blindTimer = Math.max(this.blindTimer, duration);
    this.blindFlashTimer = 0.34;

    if (boss.kind === 'boss_prism') {
      this.performBossPhaseBlink(boss);
    }

    if (spawnSoloOrb) {
      this.castBossMissileSkill(boss, 'orb', 1);
    }

    audioManager.playBossBlind();
    this.juice.spawnShockwave(this.width / 2, this.height / 2, 260, '#a855f7');
    this.juice.addDirectionalShake(0, 1, 7);
    this.juice.spawnFloatingText(
      this.width / 2,
      this.height / 2 - 64,
      '👁️ 星渊致盲! 视野受限!',
      '#e879f9',
      1.32
    );
    this.emitHud(true);
  }

  /** Boss 蓄力大招：支持离子激光 / 暗影死光 / 虚空坍缩三种差异化形态 */
  private castBossBeamSkill(
    boss: Enemy,
    style: BossBeamStyle = 'bringer_void'
  ): void {
    boss.bossSkillCooldown = boss.bossSkillCooldownMax ?? BOSS_SKILL_COOLDOWN_MAX;
    boss.bossSkillCdFlashTimer = BOSS_SKILL_FLASH_DURATION;

    // 若上一次蓄力尚未结束，不重复叠加
    if ((boss.bossBeamCharge ?? 0) > 0) return;

    const chargeDuration = getWaveConfig(this.wave).beamChargeDuration;
    boss.bossBeamChargeMax = chargeDuration;
    boss.bossBeamCharge = chargeDuration;
    boss.bossBeamStyle = style;
    boss.bossCastAnimTimer = chargeDuration;
    boss.bossActionAnim = 'laser_cast';
    if (isWaveBossKind(boss.kind)) {
      this.getWaveBossSkillAnimator(boss.kind, 'laser_cast').reset();
    }
    boss.bossBeamTargetAngle = Math.atan2(
      this.height / 2 - (boss.y + 38),
      this.width / 2 - boss.x
    );

    const activeInitials = this.collectActiveInitials();
    const isNova = style === 'night_nova';
    const interruptWord =
      this.engine.nextUniqueWord({
        focusKey: this.engine.getWeakestKey(),
        excludeInitials: activeInitials,
        minLength: isNova ? 4 : 3,
        maxLength: 4,
      }) ??
      pickShortMissileWord({
        words: this.engine.getUnlockedWords(),
        unlockedLetters: this.engine.getUnlockedLetters(),
        excludeInitials: activeInitials,
      });

    if (interruptWord) {
      this.enemies.push({
        id: this.nextEnemyId++,
        kind: 'flying_eye',
        x: boss.x,
        y: boss.y + 44,
        vx: 0,
        vy: 0,
        radius: 16,
        word: interruptWord,
        typedIndex: 0,
        speed: 0,
        knockResist: 0,
        flying: true,
        xpScale: 0.8,
        curveAmp: 0,
        curveFreq: 0,
        dashCooldown: 0,
        dashActiveTimer: 0,
        enraged: false,
        isElite: false,
        isBossProjectile: true,
        isBossBeamCore: true,
        bossBeamOwnerId: boss.id,
        shieldActive: false,
        flashTimer: 0.08,
        hitAnimTimer: 0,
        freezeTimer: 0,
        burnAccum: 0,
        scaleX: 1,
        scaleY: 1,
        knockX: 0,
        knockY: 0,
        animPhase: 0,
        hasEnteredArena: true,
        alive: true,
      });
    }

    audioManager.playBossBeamCharge();
    const waveColor =
      style === 'golem_cyan'
        ? '#22d3ee'
        : style === 'night_nova'
        ? '#d946ef'
        : '#a855f7';
    const castText =
      style === 'golem_cyan'
        ? '⚡ 离子激光蓄力! 敲词打断!'
        : style === 'night_nova'
        ? '🟣 虚空坍缩蓄力! 敲词破核!'
        : '☠️ 暗影死光蓄力! 敲词打断!';
    this.juice.spawnShockwave(boss.x, boss.y + 38, 120, waveColor);
    this.juice.spawnFloatingText(
      boss.x,
      boss.y - 76,
      castText,
      '#fde047',
      1.22
    );
  }

  /** Boss 远程投射物：机甲飞拳 / 旋风死神镰 / 虚空剑气 / 暗影飞弹 */
  private castBossMissileSkill(
    boss: Enemy,
    style: BossProjectileStyle = 'orb',
    countOverride?: number
  ): void {
    boss.bossSkillCooldown = boss.bossSkillCooldownMax ?? BOSS_SKILL_COOLDOWN_MAX;
    boss.bossSkillCdFlashTimer = BOSS_SKILL_FLASH_DURATION;
    this.startBossCastAnimation(boss, 'ranged');

    const config = getWaveConfig(this.wave);
    const count = countOverride ?? config.missileCount;
    const avgWpm = this.engine.getAverageWpm();
    const wpmScale = Math.max(0.7, Math.min(1.8, avgWpm / 34));
    const baseSpeed =
      style === 'golem_arm'
        ? 48
        : style === 'night_blade'
        ? 54
        : 50;
    const missileSpeed = baseSpeed * wpmScale * (1 + (this.wave - 1) * 0.04);
    const outAngle = Math.atan2(
      boss.y - this.height / 2,
      boss.x - this.width / 2
    );
    const spread = count > 1 ? Math.PI * 0.9 : 0;
    const fxColor =
      style === 'golem_arm'
        ? '#22d3ee'
        : style === 'scythe'
        ? '#4ade80'
        : style === 'night_blade'
        ? '#d946ef'
        : '#e879f9';

    for (let i = 0; i < count; i++) {
      const excludeInitials = this.collectActiveInitials();
      const word =
        style === 'night_blade'
          ? pickTwoLetterWord({
              words: this.engine.getUnlockedWords(),
              unlockedLetters: this.engine.getUnlockedLetters(),
              excludeInitials,
            })
          : pickShortMissileWord({
              words: this.engine.getUnlockedWords(),
              unlockedLetters: this.engine.getUnlockedLetters(),
              excludeInitials,
            });
      if (!word) break;

      const radius = 15;
      const bounds = this.getArenaBounds(radius);
      const angle =
        count > 1
          ? outAngle - spread / 2 + (i * spread) / (count - 1)
          : outAngle;
      const dist = boss.radius + 26;
      const x = Math.max(
        bounds.minX,
        Math.min(bounds.maxX, boss.x + Math.cos(angle) * dist)
      );
      const y = Math.max(
        bounds.minY,
        Math.min(bounds.maxY, boss.y + Math.sin(angle) * dist)
      );

      this.enemies.push({
        id: this.nextEnemyId++,
        kind: 'flying_eye',
        x,
        y,
        vx: Math.cos(angle) * missileSpeed,
        vy: Math.sin(angle) * missileSpeed,
        radius,
        word,
        typedIndex: 0,
        speed: missileSpeed,
        knockResist: 1,
        flying: true,
        xpScale: 0,
        curveAmp: style === 'scythe' ? 46 : 0,
        curveFreq: style === 'scythe' ? 3.4 : 0,
        dashCooldown: 0,
        dashActiveTimer: 0,
        enraged: false,
        isElite: false,
        isBossProjectile: true,
        bossProjectileStyle: style,
        spawnGraceTimer: BOSS_SPAWN_GRACE_SEC,
        shieldActive: false,
        flashTimer: 0.1,
        hitAnimTimer: 0,
        freezeTimer: 0,
        burnAccum: 0,
        scaleX: 1,
        scaleY: 1,
        knockX: 0,
        knockY: 0,
        animPhase: Math.random() * Math.PI * 2,
        hasEnteredArena: true,
        alive: true,
      });

      this.juice.spawnShockwave(x, y, 26, fxColor);
    }

    audioManager.playBossMissileLaunch();
    this.juice.spawnShockwave(boss.x, boss.y, 150, fxColor);
    const label =
      style === 'golem_arm'
        ? '🚀 机甲飞拳齐射!'
        : style === 'scythe'
        ? '🌙 旋风死神镰!'
        : style === 'night_blade'
        ? '⚔️ 瞬步虚空剑气!'
        : '☄️ 暗影飞弹!';
    this.juice.spawnFloatingText(boss.x, boss.y - 92, label, fxColor, 1.25);
    this.juice.addDirectionalShake(0, 1, 5);
  }

  /** Boss 召唤技能：震地裂岩 / 幽灵侍从 / 默认分裂 */
  private castBossSplitSkill(
    boss: Enemy,
    variant: 'default' | 'golem_quake' | 'exec_wraiths' = 'default',
    countOverride?: number
  ): void {
    boss.bossSkillCooldown = boss.bossSkillCooldownMax ?? BOSS_SKILL_COOLDOWN_MAX;
    boss.bossSkillCdFlashTimer = BOSS_SKILL_FLASH_DURATION;
    this.startBossCastAnimation(boss, 'slam');

    const aliveMinions = this.enemies.reduce(
      (count, e) => count + (e.alive && e.isBossMinion ? 1 : 0),
      0
    );
    const desiredCount = countOverride ?? BOSS_SPLIT_COUNT;
    const spawnCount = Math.max(
      0,
      Math.min(desiredCount, BOSS_MINION_CAP - aliveMinions)
    );
    const minionKinds: EnemyKind[] =
      variant === 'golem_quake'
        ? ['skeleton', 'slime']
        : variant === 'exec_wraiths'
        ? ['boss_wraith']
        : ['bat', 'rat', 'goblin'];
    const outAngle = Math.atan2(
      boss.y - this.height / 2,
      boss.x - this.width / 2
    );
    const spread = spawnCount > 1 ? Math.PI * 0.85 : 0;
    const fxColor =
      variant === 'golem_quake'
        ? '#fde047'
        : variant === 'exec_wraiths'
        ? '#4ade80'
        : '#c084fc';

    for (let i = 0; i < spawnCount; i++) {
      const word = pickThreeLetterWord({
        words: this.engine.getUnlockedWords(),
        unlockedLetters: this.engine.getUnlockedLetters(),
        excludeInitials: this.collectActiveInitials(),
      });
      if (!word) break;

      const kind = minionKinds[i % minionKinds.length];
      const isWraith = kind === 'boss_wraith';
      const arch =
        ENEMY_ARCHETYPES.find((a) => a.kind === kind) ?? ENEMY_ARCHETYPES[0];
      const radius = isWraith ? 15 : arch.radius;
      const bounds = this.getArenaBounds(radius);
      const angle =
        spawnCount > 1
          ? outAngle - spread / 2 + (i * spread) / (spawnCount - 1)
          : outAngle;
      const dist = boss.radius + radius + 32;
      const x = Math.max(
        bounds.minX,
        Math.min(bounds.maxX, boss.x + Math.cos(angle) * dist)
      );
      const y = Math.max(
        bounds.minY,
        Math.min(bounds.maxY, boss.y + Math.sin(angle) * dist)
      );
      const dashProfile = isWraith ? undefined : ENEMY_DASH_PROFILES[kind];
      const minionSpeed =
        variant === 'golem_quake'
          ? Math.max(38, boss.speed * 1.25)
          : Math.max(44, boss.speed * 1.45);

      this.enemies.push({
        id: this.nextEnemyId++,
        kind,
        x,
        y,
        vx: Math.cos(angle) * 45,
        vy: Math.sin(angle) * 45,
        radius,
        word,
        typedIndex: 0,
        speed: minionSpeed,
        knockResist: isWraith ? 1.25 : arch.knockResist,
        flying: isWraith ? true : arch.flying,
        xpScale: isWraith ? 0.65 : arch.xpScale * 0.6,
        curveAmp: isWraith ? 60 : arch.curveAmp,
        curveFreq: isWraith ? 3.4 : arch.curveFreq,
        dashCooldown: dashProfile
          ? dashProfile.interval * 0.6 + Math.random() * 0.5
          : 0,
        dashActiveTimer: 0,
        enraged: false,
        isElite: false,
        isBossMinion: true,
        spawnGraceTimer: BOSS_SPAWN_GRACE_SEC,
        shieldActive: false,
        flashTimer: 0.08,
        hitAnimTimer: 0,
        freezeTimer: 0,
        burnAccum: 0,
        scaleX: 1,
        scaleY: 1,
        knockX: 0,
        knockY: 0,
        animPhase: Math.random() * Math.PI * 2,
        hasEnteredArena: true,
        alive: true,
      });

      this.juice.spawnShockwave(x, y, 34, fxColor);
      this.juice.triggerLightHit(
        x,
        y,
        Math.cos(angle),
        Math.sin(angle),
        fxColor
      );
    }

    if (variant === 'golem_quake') {
      audioManager.playSeismicSlam();
    } else {
      audioManager.playBossSummon();
    }
    this.juice.spawnShockwave(
      boss.x,
      boss.y,
      130,
      variant === 'golem_quake' ? '#fde047' : fxColor
    );
    this.juice.spawnFloatingText(
      boss.x,
      boss.y - 48,
      variant === 'golem_quake'
        ? '🪨 震地裂岩!'
        : variant === 'exec_wraiths'
        ? '👻 幽灵侍从召唤!'
        : '分裂召唤!',
      fxColor,
      1.15
    );
    this.juice.addDirectionalShake(0, 1, variant === 'golem_quake' ? 7 : 4);
  }

  /** 生成 4 字母唯一首字母短词，供处刑死印 / 暗影咒柱使用 */
  private pickFourLetterMechanicWord(excludeInitials: Set<string>): string | null {
    const candidate = this.engine.nextUniqueWord({
      focusKey: this.engine.getWeakestKey(),
      excludeInitials,
      minLength: 4,
      maxLength: 4,
    });
    const normalized = (candidate ?? '').toLowerCase().replace(/[^a-z]/g, '');
    if (normalized.length === 4 && !excludeInitials.has(normalized[0])) {
      return normalized;
    }

    const letters = this.engine
      .getUnlockedLetters()
      .map((letter) => letter.toLowerCase());
    const first = letters.find((letter) => !excludeInitials.has(letter));
    if (!first) return null;
    const rest = letters.filter((letter) => letter !== first);
    const pick = (idx: number) => rest[idx % Math.max(1, rest.length)] ?? first;
    return `${first}${pick(0)}${pick(1)}${pick(2)}`;
  }

  /** 亡灵处刑者专属：在主角身上种下倒计时处刑死印，破印反噬眩晕 Boss */
  private castBossDeathMarkSkill(boss: Enemy): void {
    boss.bossSkillCooldown = boss.bossSkillCooldownMax ?? BOSS_SKILL_COOLDOWN_MAX;
    boss.bossSkillCdFlashTimer = BOSS_SKILL_FLASH_DURATION;
    this.startBossCastAnimation(boss, 'armor_buff');

    if (this.enemies.some((e) => e.alive && e.isBossDeathMark)) {
      this.castBossMissileSkill(boss, 'scythe', 1);
      return;
    }

    const excludeInitials = this.collectActiveInitials();
    const word = this.pickFourLetterMechanicWord(excludeInitials);
    if (!word) {
      this.castBossMissileSkill(boss, 'scythe', 1);
      return;
    }

    const duration = getWaveConfig(this.wave).beamChargeDuration;
    const markX = this.width / 2;
    const markY = Math.max(118, this.height / 2 - 68);
    this.enemies.push({
      id: this.nextEnemyId++,
      kind: 'flying_eye',
      x: markX,
      y: markY,
      vx: 0,
      vy: 0,
      radius: 18,
      word,
      typedIndex: 0,
      speed: 0,
      knockResist: 0,
      flying: true,
      xpScale: 0,
      curveAmp: 0,
      curveFreq: 0,
      dashCooldown: 0,
      dashActiveTimer: 0,
      enraged: false,
      isElite: false,
      isBossProjectile: true,
      isBossDeathMark: true,
      crystalOwnerId: boss.id,
      crystalTimer: duration,
      crystalMaxTimer: duration,
      shieldActive: false,
      flashTimer: 0.08,
      hitAnimTimer: 0,
      freezeTimer: 0,
      burnAccum: 0,
      scaleX: 1,
      scaleY: 1,
      knockX: 0,
      knockY: 0,
      animPhase: 0,
      hasEnteredArena: true,
      alive: true,
    });

    audioManager.playBossBeamCharge();
    this.juice.spawnShockwave(this.width / 2, this.height / 2, 138, '#4ade80');
    this.juice.spawnShockwave(this.width / 2, this.height / 2, 92, '#f43f5e');
    this.juice.spawnFloatingText(
      this.width / 2,
      this.height / 2 - 96,
      '☠️ 处刑死印! 敲词破印!',
      '#4ade80',
      1.3
    );
  }

  /** 死亡使者专属：左右升起暗影咒柱为 Boss 加速充能，击碎可延缓 Boss CD */
  private castBossPillarsSkill(boss: Enemy): void {
    boss.bossSkillCooldown = boss.bossSkillCooldownMax ?? BOSS_SKILL_COOLDOWN_MAX;
    boss.bossSkillCdFlashTimer = BOSS_SKILL_FLASH_DURATION;
    this.startBossCastAnimation(boss, 'armor_buff');

    const alivePillars = this.enemies.filter((e) => e.alive && e.isBossPillar);
    const toSpawn = Math.max(0, BOSS_PILLAR_COUNT - alivePillars.length);
    if (toSpawn <= 0) {
      this.castBossMissileSkill(boss, 'orb', 1);
      return;
    }

    const leftX = Math.max(120, Math.round(this.width * 0.18));
    const rightX = Math.min(this.width - 120, Math.round(this.width * 0.82));
    const pillarY = Math.round(this.height * 0.52);
    const candidateSlots = [
      { x: leftX, y: pillarY },
      { x: rightX, y: pillarY },
    ].filter(
      (slot) =>
        !alivePillars.some(
          (p) => Math.hypot(p.x - slot.x, p.y - slot.y) < 80
        )
    );
    const duration = Math.max(9.0, getWaveConfig(this.wave).crystalDuration - 1.0);
    const excludeInitials = this.collectActiveInitials();
    let spawned = 0;

    for (const slot of candidateSlots.slice(0, toSpawn)) {
      const word = this.pickFourLetterMechanicWord(excludeInitials);
      if (!word) break;
      excludeInitials.add(word[0]);
      this.enemies.push({
        id: this.nextEnemyId++,
        kind: 'flying_eye',
        x: slot.x,
        y: slot.y,
        vx: 0,
        vy: 0,
        radius: 18,
        word,
        typedIndex: 0,
        speed: 0,
        knockResist: 0,
        flying: true,
        xpScale: 0,
        curveAmp: 0,
        curveFreq: 0,
        dashCooldown: 0,
        dashActiveTimer: 0,
        enraged: false,
        isElite: false,
        isBossProjectile: true,
        isBossPillar: true,
        crystalOwnerId: boss.id,
        crystalTimer: duration,
        crystalMaxTimer: duration,
        shieldActive: false,
        flashTimer: 0.08,
        hitAnimTimer: 0,
        freezeTimer: 0,
        burnAccum: 0,
        scaleX: 1,
        scaleY: 1,
        knockX: 0,
        knockY: 0,
        animPhase: Math.random() * Math.PI * 2,
        hasEnteredArena: true,
        alive: true,
      });
      this.juice.spawnShockwave(slot.x, slot.y, 92, '#a855f7');
      spawned += 1;
    }

    if (spawned === 0) {
      this.castBossMissileSkill(boss, 'orb', 1);
      return;
    }

    audioManager.playBossSummon();
    this.juice.spawnFloatingText(
      boss.x,
      boss.y - 68,
      '🟣 暗影咒柱升起! 敲碎减缓充能!',
      '#d8b4fe',
      1.24
    );
  }

  /** 暗夜魔剑士专属：在场地对侧召唤紫色幻影分身夹击 */
  private castBossNightClonesSkill(boss: Enemy): void {
    boss.bossSkillCooldown = boss.bossSkillCooldownMax ?? BOSS_SKILL_COOLDOWN_MAX;
    boss.bossSkillCdFlashTimer = BOSS_SKILL_FLASH_DURATION;
    this.startBossCastAnimation(boss, 'slam');

    const aliveMinions = this.enemies.reduce(
      (count, e) => count + (e.alive && e.isBossMinion ? 1 : 0),
      0
    );
    const spawnCount = Math.max(
      0,
      Math.min(BOSS_SPLIT_COUNT, BOSS_MINION_CAP - aliveMinions)
    );
    const bounds = this.getArenaBounds(18);
    const mirrorX = Math.max(
      bounds.minX,
      Math.min(bounds.maxX, this.width - boss.x)
    );
    let spawned = 0;

    for (let i = 0; i < spawnCount; i++) {
      const word = pickThreeLetterWord({
        words: this.engine.getUnlockedWords(),
        unlockedLetters: this.engine.getUnlockedLetters(),
        excludeInitials: this.collectActiveInitials(),
      });
      if (!word) break;

      const offsetY =
        spawnCount === 1 ? 0 : i % 2 === 0 ? -64 : 64;
      const y = Math.max(
        bounds.minY,
        Math.min(bounds.maxY, boss.y + offsetY)
      );

      this.enemies.push({
        id: this.nextEnemyId++,
        kind: 'goblin',
        x: mirrorX,
        y,
        vx: 0,
        vy: 0,
        radius: 18,
        word,
        typedIndex: 0,
        speed: Math.max(46, boss.speed * 1.3),
        knockResist: 1.15,
        flying: false,
        xpScale: 0.65,
        curveAmp: 0,
        curveFreq: 0,
        dashCooldown: 0,
        dashActiveTimer: 0,
        enraged: false,
        isElite: false,
        isBossMinion: true,
        isBossClone: true,
        spawnGraceTimer: BOSS_SPAWN_GRACE_SEC,
        shieldActive: false,
        flashTimer: 0.08,
        hitAnimTimer: 0,
        freezeTimer: 0,
        burnAccum: 0,
        scaleX: 1,
        scaleY: 1,
        knockX: 0,
        knockY: 0,
        animPhase: Math.random() * Math.PI * 2,
        hasEnteredArena: true,
        alive: true,
      });

      this.juice.spawnShockwave(mirrorX, y, 56, '#d946ef');
      spawned += 1;
    }

    if (spawned === 0) {
      this.castBossMissileSkill(boss, 'night_blade', 1);
      return;
    }

    audioManager.playBossBlink();
    this.juice.spawnFloatingText(
      mirrorX,
      Math.max(96, boss.y - 84),
      '🟣 暗夜幻影分身!',
      '#f0abfc',
      1.24
    );
  }

  /**
   * 判断敌人是否可见：
   * - 未入场前：本体一接触可视区就显示单词并允许索敌，词框由绘制层钳制在边上；
   * - 一旦入场（或已被锁定）：受空气墙限制且永久保持可视，绝不会因击退丢词。
   */
  private isEnemyVisible(e: Enemy): boolean {
    if (e.hasEnteredArena || e.id === this.lockedEnemyId) {
      return true;
    }
    return (
      e.x + e.radius > 0 &&
      e.x - e.radius < this.width &&
      e.y + e.radius > 0 &&
      e.y - e.radius < this.height
    );
  }

  private findNearestEnemyByInitial(letter: string): Enemy | null {
    const cx = this.width / 2;
    const cy = this.height / 2;
    let best: Enemy | null = null;
    let bestDist = Infinity;

    // 优先只匹配已进入屏幕可视区域内的敌人，避免锁到屏幕外不可见目标
    for (const e of this.enemies) {
      if (!e.alive || !this.isEnemyVisible(e)) continue;
      if (e.bossInvulnerable) continue;
      if (e.word[e.typedIndex] === letter) {
        const d = Math.hypot(e.x - cx, e.y - cy);
        if (d < bestDist) {
          bestDist = d;
          best = e;
        }
      }
    }
    return best;
  }

  /** 是否处于心流子弹时间（心流时停触发：连击 ≥ 8 立即激活！） */
  private isSlowMoActive(): boolean {
    const chronoLv = this.skillLevels.get('chrono_freeze') ?? 0;
    return chronoLv > 0 && this.combo >= 8;
  }

  /** rAF 主循环 + dt 上限截断 Math.min(dt, 0.05) */
  private loop = (now: number): void => {
    if (!this.running) return;

    const dt = Math.min((now - this.lastFrameMs) / 1000, 0.05);
    this.lastFrameMs = now;

    if (!this.paused && !this.gameOver) {
      this.update(dt, now);
    } else if (this.gameOver) {
      // 阵亡后继续播放主角倒地动画与残余特效
      this.playerDeathSprite.update(dt);
      this.juice.update(dt);
    }
    this.render();

    this.rafId = requestAnimationFrame(this.loop);
  };

  private update(dt: number, now: number): void {
    // 特效、背景呼吸波纹与顿帧计时器始终推进
    this.juice.update(dt);
    this.dungeonBg.update(dt, this.combo);

    // 武器卡壳冷却始终推进（不受顿帧卡住）
    if (this.jamTimer > 0) {
      this.jamTimer = Math.max(0, this.jamTimer - dt);
    }
    if (this.blindTimer > 0) {
      this.blindTimer = Math.max(0, this.blindTimer - dt);
    }
    if (this.blindFlashTimer > 0) {
      this.blindFlashTimer = Math.max(0, this.blindFlashTimer - dt);
    }
    for (let i = this.bossAfterimages.length - 1; i >= 0; i--) {
      this.bossAfterimages[i].life -= dt;
      if (this.bossAfterimages[i].life <= 0) {
        this.bossAfterimages.splice(i, 1);
      }
    }

    // 处于 Hitstop 顿帧时暂停世界实体物理与移动，营造重击定格感
    if (this.juice.isHitstopped()) {
      return;
    }

    this.elapsedSec += dt;

    const guaranteedStage: WeaponStage =
      this.elapsedSec >= 170 ? 3 : this.elapsedSec >= 100 ? 2 : this.elapsedSec >= 40 ? 1 : 0;
    while (this.weaponStage < guaranteedStage) {
      this.advanceWeaponStage();
    }

    this.playerSprite.update(dt);
    if (this.playerAttackTimer > 0) {
      this.playerAttackTimer = Math.max(0, this.playerAttackTimer - dt);
      if (this.playerAttackVariant === 1) {
        this.playerAttackSprite.update(dt);
      } else {
        this.playerAttack2Sprite.update(dt);
      }
    }
    if (this.playerHitAnimTimer > 0) {
      this.playerHitAnimTimer = Math.max(0, this.playerHitAnimTimer - dt);
      this.playerHitSprite.update(dt);
    }
    this.goblinSprite.update(dt);
    this.skeletonSprite.update(dt);
    this.flyingEyeSprite.update(dt);
    this.mushroomSprite.update(dt);
    this.lightBanditSprite.update(dt);
    this.heavyBanditSprite.update(dt);
    this.eliteSprite.update(dt);
    this.bossWizardIdleSprite.update(dt);
    this.bossWizardRunSprite.update(dt);
    this.bossWizardAttackSprite.update(dt);
    this.bossWizardHitSprite.update(dt);
    this.bossGolemIdleSprite.update(dt);
    this.bossGolemGlowingSprite.update(dt);
    this.bossGolemRangedSprite.update(dt);
    this.bossGolemBlockSprite.update(dt);
    this.bossGolemSlamSprite.update(dt);
    this.bossGolemLaserCastSprite.update(dt);
    this.bossGolemArmorBuffSprite.update(dt);
    this.bossGolemDeathSprite.update(dt);
    this.bossExecutionerIdleSprite.update(dt);
    this.bossExecutionerEnragedSprite.update(dt);
    this.bossExecutionerAttackSprite.update(dt);
    this.bossExecutionerSkillSprite.update(dt);
    this.bossExecutionerSummonSprite.update(dt);
    this.bossExecutionerDeathSprite.update(dt);
    this.bossBringerIdleSprite.update(dt);
    this.bossBringerWalkSprite.update(dt);
    this.bossBringerAttackSprite.update(dt);
    this.bossBringerCastSprite.update(dt);
    this.bossBringerHurtSprite.update(dt);
    this.bossBringerDeathSprite.update(dt);
    this.bossNightborneIdleSprite.update(dt);
    this.bossNightborneRunSprite.update(dt);
    this.bossNightborneAttackSprite.update(dt);
    this.bossNightborneHurtSprite.update(dt);
    this.bossNightborneDeathSprite.update(dt);
    this.bossWraithIdleSprite.update(dt);

    // 更新尸体倒地动画与 2 秒半透明停留消散
    for (let i = this.corpses.length - 1; i >= 0; i--) {
      const c = this.corpses[i];
      if (c.animElapsed < c.animDuration) {
        c.animElapsed = Math.min(c.animDuration, c.animElapsed + dt);
      } else {
        c.lingerRemaining -= dt;
        if (c.lingerRemaining <= 0) {
          this.corpses.splice(i, 1);
        }
      }
    }

    if (this.playerInvulnTimer > 0) {
      this.playerInvulnTimer = Math.max(0, this.playerInvulnTimer - dt);
    }
    if (this.empCooldown > 0) {
      this.empCooldown = Math.max(0, this.empCooldown - dt);
    }

    // 玩家挤压拉伸与后坐力回弹
    this.playerScaleX += (1 - this.playerScaleX) * Math.min(1, dt * 16);
    this.playerScaleY += (1 - this.playerScaleY) * Math.min(1, dt * 16);
    this.playerRecoil *= Math.pow(0.01, dt);

    // === 植物大战僵尸式无尽波次状态机 ===
    // spawning 刷满配额 → clearing 等待清零 → boss_intro 1.4s 演出 → boss_fight 纯净 Boss 战
    if (this.wavePhase === 'boss_intro') {
      this.bossIntroTimer = Math.max(0, this.bossIntroTimer - dt);
      if (this.bossIntroTimer <= 0) {
        this.spawnWaveBoss();
      }
    } else if (this.wavePhase === 'spawning') {
      if (this.waveSpawnedCount >= this.waveQuota) {
        this.wavePhase = 'clearing';
      } else {
        const unlockedCount = this.engine.getUnlockedLetters().length;
        const maxEnemies = Math.min(
          Math.max(unlockedCount, 8),
          Math.min(20, 8 + Math.floor(this.wave * 1.2))
        );
        this.spawnTimer -= dt;
        if (this.spawnTimer <= 0 && this.enemies.length < maxEnemies) {
          const eliteEvery = Math.max(3, 7 - Math.floor((this.wave - 1) / 2));
          const forceElite = (this.waveSpawnedCount + 1) % eliteEvery === 0;
          if (this.spawnEnemy(forceElite)) {
            this.waveSpawnedCount += 1;
            const avgWpm = this.engine.getAverageWpm();
            const wpmFactor = Math.max(0.7, Math.min(1.5, avgWpm / 35));
            this.spawnTimer = Math.max(
              0.34,
              (1.25 - this.wave * 0.03) / wpmFactor
            );
          } else {
            this.spawnTimer = 0.25;
          }
        }
      }
    } else if (this.wavePhase === 'clearing') {
      if (this.enemies.length === 0) {
        this.beginBossIntro();
      }
    }
    // boss_fight 内绝不刷自然怪、精英或大潮，只保留 Boss 与其技能产物

    // 心流子弹时间减速倍率（心流时停驱动，保持稳健盲打心流）
    const chronoLv = this.skillLevels.get('chrono_freeze') ?? 0;
    const slowMo = this.isSlowMoActive();
    let enemyTimeScale = 1;
    if (slowMo) {
      const slowPct = 0.18 + chronoLv * 0.06;
      enemyTimeScale = Math.max(0.55, 1 - slowPct);
    }

    // 战场互动机关刷新：Boss 登场/战斗期间只保留 Boss 与技能产物，暂停机关刷新
    const canSpawnProps =
      this.wavePhase === 'spawning' || this.wavePhase === 'clearing';
    if (canSpawnProps) {
      this.propSpawnTimer -= dt;
      if (
        this.propSpawnTimer <= 0 &&
        this.props.filter((p) => p.kind !== 'chest_mimic').length < 2
      ) {
        this.spawnArenaProp(this.propNextIsBarrel ? 'barrel' : 'frost_totem');
        this.propNextIsBarrel = !this.propNextIsBarrel;
        this.propSpawnTimer = 14 + Math.random() * 6;
      }
      this.mimicSpawnTimer -= dt;
      if (
        this.mimicSpawnTimer <= 0 &&
        !this.props.some((p) => p.kind === 'chest_mimic')
      ) {
        this.spawnArenaProp('chest_mimic');
        this.mimicSpawnTimer = 34;
      }
    }

    // 更新互动机关位移与倒计时
    for (let i = this.props.length - 1; i >= 0; i--) {
      const p = this.props[i];
      if (!p.alive) {
        this.props.splice(i, 1);
        continue;
      }
      if (p.flashTimer > 0) p.flashTimer = Math.max(0, p.flashTimer - dt);
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      const escaped =
        p.kind === 'chest_mimic' && (p.x < 16 || p.x > this.width - 16);
      if (p.life <= 0 || escaped) {
        p.alive = false;
        if (this.lockedPropId === p.id) this.lockedPropId = null;
        if (escaped) {
          this.juice.spawnFloatingText(
            Math.max(70, Math.min(this.width - 70, p.x)),
            p.y - 20,
            '宝箱溜走了...',
            '#94a3b8',
            0.95
          );
        }
        this.props.splice(i, 1);
      }
    }

    // 更新斩击残影、电弧激光与寒冰地刺特效
    for (let i = this.crossSlashes.length - 1; i >= 0; i--) {
      this.crossSlashes[i].life -= dt;
      if (this.crossSlashes[i].life <= 0) {
        this.crossSlashes.splice(i, 1);
      }
    }
    for (let i = this.laserBeams.length - 1; i >= 0; i--) {
      this.laserBeams[i].life -= dt;
      if (this.laserBeams[i].life <= 0) {
        this.laserBeams.splice(i, 1);
      }
    }
    for (let i = this.iceSpikes.length - 1; i >= 0; i--) {
      this.iceSpikes[i].life -= dt;
      if (this.iceSpikes[i].life <= 0) {
        this.iceSpikes.splice(i, 1);
      }
    }

    // 更新焦土泥潭（高减速控场 + 金色融合【极寒冻土】消失瞬间爆开寒冰环冻结周围敌群！零秒杀）
    const pyreLv = this.skillLevels.get('corpse_pyre') ?? 0;
    const hasArctic = this.activeFusions.has('arctic_permafrost');

    for (let i = this.fireZones.length - 1; i >= 0; i--) {
      const fz = this.fireZones[i];
      fz.life -= dt;
      if (fz.life <= 0) {
        if (fz.canChain) {
          // 极寒冻土结束瞬间自动爆开寒冰环冻结周围敌群！
          this.triggerFrostNova(fz.x, fz.y, fz.radius * 1.15, 1.35);
        }
        this.fireZones.splice(i, 1);
      }
    }

    // 更新引力黑洞漩涡（持续牵引附近敌人向中心聚拢，结束瞬间向外震退控场！零秒杀）
    for (let i = this.gravityWells.length - 1; i >= 0; i--) {
      const gw = this.gravityWells[i];
      gw.life -= dt;
      for (const e of this.enemies) {
        if (!e.alive || !this.isEnemyVisible(e)) continue;
        const dx = gw.x - e.x;
        const dy = gw.y - e.y;
        const d = Math.hypot(dx, dy);
        if (d > 10 && d <= gw.radius) {
          const pull = (e.isElite ? 70 : 165) * dt;
          e.x += (dx / d) * pull;
          e.y += (dy / d) * pull;
        }
      }
      if (gw.life <= 0) {
        const blastR = gw.radius * 1.15;
        this.juice.spawnShockwave(gw.x, gw.y, blastR, gw.supernova ? '#22d3ee' : '#a78bfa');
        for (const e of this.enemies) {
          if (!e.alive || !this.isEnemyVisible(e)) continue;
          const d = Math.hypot(e.x - gw.x, e.y - gw.y);
          if (d <= blastR) {
            this.applyKnockback(e, (e.x - gw.x) / (d || 1), (e.y - gw.y) / (d || 1), 240);
            if (gw.supernova) {
              this.applyFreeze(e, 0.65);
            }
          }
        }
        this.gravityWells.splice(i, 1);
      }
    }

    // 更新护体圣环 & 金色融合【绝对剑域】（绕主角高速旋转纯弹飞近身敌人，零秒杀！）
    const orbitInfo = this.getHolyOrbitConfig();
    if (orbitInfo.count > 0) {
      this.holyOrbitAngle += dt * orbitInfo.speed;
      for (const [eid, cd] of this.holyOrbitHitCooldown.entries()) {
        if (cd <= dt) this.holyOrbitHitCooldown.delete(eid);
        else this.holyOrbitHitCooldown.set(eid, cd - dt);
      }
      const cx0 = this.width / 2;
      const cy0 = this.height / 2;
      for (let i = 0; i < orbitInfo.count; i++) {
        const ang = this.holyOrbitAngle + (i * Math.PI * 2) / orbitInfo.count;
        const ox = cx0 + Math.cos(ang) * orbitInfo.radius;
        const oy = cy0 + Math.sin(ang) * orbitInfo.radius;
        for (const e of this.enemies) {
          if (!e.alive || !this.isEnemyVisible(e)) continue;
          if (this.holyOrbitHitCooldown.has(e.id)) continue;
          if (Math.hypot(e.x - ox, e.y - oy) <= e.radius + 20) {
            this.holyOrbitHitCooldown.set(e.id, 0.45);
            const dx = e.x - cx0;
            const dy = e.y - cy0;
            const d = Math.hypot(dx, dy) || 1;
            audioManager.playOrbitHit();
            this.applyKnockback(e, dx / d, dy / d, orbitInfo.knockForce);
            if (orbitInfo.freezeSec > 0) this.applyFreeze(e, orbitInfo.freezeSec);
            e.flashTimer = 0.04;
            this.juice.triggerLightHit(
              e.x,
              e.y,
              dx / d,
              dy / d,
              orbitInfo.isIce ? '#7dd3fc' : '#fde047'
            );
          }
        }
      }
    }

    const cx = this.width / 2;
    const cy = this.height / 2;

    // 更新子弹
    this.bulletPool.forEachActive((b) => {
      b.life -= dt;
      if (b.life <= 0) {
        b.active = false;
        return;
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
    });

    // 更新敌人
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (!e.alive) {
        this.enemies.splice(i, 1);
        continue;
      }

      e.animPhase += dt * 6;
      if (e.flashTimer > 0) e.flashTimer = Math.max(0, e.flashTimer - dt);
      if (e.hitAnimTimer > 0) e.hitAnimTimer = Math.max(0, e.hitAnimTimer - dt);
      if ((e.freezeImmuneTimer ?? 0) > 0) {
        e.freezeImmuneTimer = Math.max(0, (e.freezeImmuneTimer ?? 0) - dt);
      }
      if ((e.spawnGraceTimer ?? 0) > 0) {
        e.spawnGraceTimer = Math.max(0, (e.spawnGraceTimer ?? 0) - dt);
      }
      if (e.freezeTimer > 0) {
        e.freezeTimer = Math.max(0, e.freezeTimer - dt);
        // 解冻瞬间进入 1.8s 冰冻免疫期，保证怪能顶着冰系武器冲过来！
        if (e.freezeTimer === 0) {
          e.freezeImmuneTimer = 1.8;
        }
      }
      if (e.isBoss && e.bossSkillCooldown !== undefined) {
        if ((e.bossSkillCdFlashTimer ?? 0) > 0) {
          e.bossSkillCdFlashTimer = Math.max(0, (e.bossSkillCdFlashTimer ?? 0) - dt);
        }
        if ((e.bossCastAnimTimer ?? 0) > 0) {
          e.bossCastAnimTimer = Math.max(0, (e.bossCastAnimTimer ?? 0) - dt);
        }
        if ((e.bossBeamFireTimer ?? 0) > 0) {
          e.bossBeamFireTimer = Math.max(0, (e.bossBeamFireTimer ?? 0) - dt);
        }
        if ((e.bossStunTimer ?? 0) > 0) {
          e.bossStunTimer = Math.max(0, (e.bossStunTimer ?? 0) - dt);
        }
        // 转阶段无敌期间：不放常规大招，定时从护盾裂隙发射 1 枚骚扰飞弹逼迫切火
        if (e.bossInvulnerable) {
          e.bossSkillCooldown = Math.max(0, e.bossSkillCooldown - dt);
          if (e.bossSkillCooldown <= 0) {
            e.bossSkillCooldown = getWaveConfig(this.wave).harassInterval;
            this.spawnIntermissionHarassMissile(e);
          }
        } else if ((e.bossStunTimer ?? 0) <= 0) {
          // Boss 蓄力大招推进：蓄满未被打断则发射光束 / 引爆虚空坍缩
          if ((e.bossBeamCharge ?? 0) > 0) {
            const chargeScale = e.freezeTimer > 0 ? 0.5 : 1;
            e.bossBeamCharge = Math.max(
              0,
              (e.bossBeamCharge ?? 0) - dt * chargeScale
            );
            e.bossBeamTargetAngle = Math.atan2(cy - (e.y + 38), cx - e.x);
            if (e.bossBeamCharge <= 0) {
              // 清除对应的打断核心
              for (const node of this.enemies) {
                if (
                  node.alive &&
                  node.isBossBeamCore &&
                  node.bossBeamOwnerId === e.id
                ) {
                  node.alive = false;
                  if (this.lockedEnemyId === node.id) {
                    this.lockedEnemyId = null;
                  }
                }
              }
              const beamStyle = e.bossBeamStyle ?? 'bringer_void';
              e.bossBeamFireTimer = 0.62;
              e.bossCastAnimTimer = 0.62;
              audioManager.playBossBeamFire();
              const hitColor =
                beamStyle === 'golem_cyan'
                  ? '#22d3ee'
                  : beamStyle === 'night_nova'
                  ? '#d946ef'
                  : '#c084fc';
              const hitText =
                beamStyle === 'golem_cyan'
                  ? '💥 离子激光命中!'
                  : beamStyle === 'night_nova'
                  ? '💥 虚空坍缩爆发!'
                  : '💥 暗影死光命中!';
              this.juice.spawnShockwave(
                cx,
                cy,
                beamStyle === 'night_nova'
                  ? Math.max(this.width, this.height) * 0.55
                  : 150,
                hitColor
              );
              this.juice.addDirectionalShake(
                Math.cos(e.bossBeamTargetAngle),
                Math.sin(e.bossBeamTargetAngle),
                14
              );
              this.juice.spawnFloatingText(cx, cy - 54, hitText, hitColor, 1.3);
              this.onPlayerHit(
                Math.cos(e.bossBeamTargetAngle),
                Math.sin(e.bossBeamTargetAngle)
              );
            }
          } else {
            const hasPillarBoost = this.enemies.some(
              (p) => p.alive && p.isBossPillar && p.crystalOwnerId === e.id
            );
            const cdSpeedScale =
              (e.enraged ? BOSS_ENRAGED_CD_TICK_SCALE : 1) *
              (hasPillarBoost ? BOSS_PILLAR_CD_BOOST : 1);
            const skillTick = tickBossSkillCooldown(
              e.bossSkillCooldown,
              e.bossSkillCooldownMax ?? BOSS_SKILL_COOLDOWN_MAX,
              dt * cdSpeedScale,
              e.freezeTimer > 0
            );
            e.bossSkillCooldown = skillTick.cooldown;
            if (skillTick.cast) {
              this.castBossSkill(e);
            }
          }
        }
      }
      e.scaleX += (1 - e.scaleX) * Math.min(1, dt * 14);
      e.scaleY += (1 - e.scaleY) * Math.min(1, dt * 14);

      const dx = cx - e.x;
      const dy = cy - e.y;
      const dist = Math.hypot(dx, dy) || 1;
      const nx = dx / dist;
      const ny = dy / dist;

      // 冲刺型敌人：盗贼突进 / 史莱姆弹跳 / 鼠群短冲 / 宝箱怪扑咬
      const dashProfile = ENEMY_DASH_PROFILES[e.kind];
      if (dashProfile && e.freezeTimer <= 0 && e.hasEnteredArena) {
        if (e.dashActiveTimer > 0) {
          e.dashActiveTimer = Math.max(0, e.dashActiveTimer - dt);
        } else if (e.dashCooldown > 0) {
          e.dashCooldown -= dt;
          if (e.dashCooldown <= 0) {
            e.dashActiveTimer = dashProfile.duration;
            e.dashCooldown = dashProfile.interval + Math.random() * 0.5;
          }
        }
      }

      // 计算冰冻、狂暴、冲刺与焦土泥潭高减速
      let localScale = enemyTimeScale;
      if (e.freezeTimer > 0) {
        localScale = e.isElite ? 0.42 : 0;
      } else {
        if (e.dashActiveTimer > 0 && dashProfile) {
          localScale *= dashProfile.speedMult;
        }
        if (e.enraged) {
          localScale *= 1.3;
        }
      }

      // 焦土泥潭强力减速判定（空中单位飞行魔眼免疫地面泥潭，零自动灼烧秒杀！）
      if (!e.flying) {
        for (const fz of this.fireZones) {
          if (Math.hypot(e.x - fz.x, e.y - fz.y) <= fz.radius) {
            const slowMult = hasArctic
              ? 0.35
              : Math.max(0.38, 1 - (0.45 + pyreLv * 0.08));
            localScale *= slowMult;
            break;
          }
        }
      }

      const spawnGraceScale =
        (e.spawnGraceTimer ?? 0) > 0 ? BOSS_SPAWN_GRACE_SPEED_SCALE : 1;

      // 星渊水晶：原地旋转悬浮，倒计时归零则自爆扣 1 HP 并检查破盾
      if (e.isBossCrystal) {
        e.crystalTimer = Math.max(0, (e.crystalTimer ?? 0) - dt);
        if (e.crystalTimer <= 0) {
          const ownerId = e.crystalOwnerId;
          const shotX = e.x - cx;
          const shotY = e.y - cy;
          const shotDist = Math.hypot(shotX, shotY) || 1;
          e.alive = false;
          if (this.lockedEnemyId === e.id) this.lockedEnemyId = null;
          // 水晶超时自爆：扣玩家 1 HP（不再给 Boss 回血）
          audioManager.playCorpseExplode();
          this.juice.spawnShockwave(e.x, e.y, 110, '#a855f7');
          this.juice.spawnFloatingText(
            e.x,
            e.y - 30,
            '💥 水晶自爆! -1 HP',
            '#fb7185',
            1.3
          );
          this.onPlayerHit(shotX / shotDist, shotY / shotDist);
          this.enemies.splice(i, 1);
          this.tryFinishBossIntermission(ownerId);
        }
        continue;
      }

      // 虚空光束打断核心：紧随 Boss 下方核心位置，随 Boss 一同移动
      if (e.isBossBeamCore) {
        const owner = this.enemies.find(
          (b) => b.alive && b.id === e.bossBeamOwnerId && (b.bossBeamCharge ?? 0) > 0
        );
        if (!owner) {
          e.alive = false;
          if (this.lockedEnemyId === e.id) this.lockedEnemyId = null;
          this.enemies.splice(i, 1);
          continue;
        }
        e.x = owner.x;
        e.y = owner.y + 44;
        continue;
      }

      // 亡灵处刑者处刑死印：倒计时归零斩落十字镰光扣 1 HP
      if (e.isBossDeathMark) {
        e.crystalTimer = Math.max(0, (e.crystalTimer ?? 0) - dt);
        if (e.crystalTimer <= 0) {
          e.alive = false;
          if (this.lockedEnemyId === e.id) this.lockedEnemyId = null;
          audioManager.playCrossSlash();
          this.crossSlashes.push({
            x: cx,
            y: cy,
            life: 0.42,
            maxLife: 0.42,
            color: '#4ade80',
          });
          this.juice.spawnShockwave(cx, cy, 128, '#f43f5e');
          this.juice.spawnFloatingText(
            cx,
            cy - 44,
            '☠️ 处刑斩落! -1 HP',
            '#fb7185',
            1.32
          );
          this.onPlayerHit(0, 1);
          this.enemies.splice(i, 1);
        }
        continue;
      }

      // 死亡使者暗影咒柱：存活期间加速充能，倒计时归零爆裂扣 1 HP
      if (e.isBossPillar) {
        e.crystalTimer = Math.max(0, (e.crystalTimer ?? 0) - dt);
        if (e.crystalTimer <= 0) {
          const shotX = e.x - cx;
          const shotY = e.y - cy;
          const shotDist = Math.hypot(shotX, shotY) || 1;
          e.alive = false;
          if (this.lockedEnemyId === e.id) this.lockedEnemyId = null;
          audioManager.playCorpseExplode();
          this.juice.spawnShockwave(e.x, e.y, 120, '#a855f7');
          this.juice.spawnFloatingText(
            e.x,
            e.y - 30,
            '💥 咒柱爆裂! -1 HP',
            '#fb7185',
            1.3
          );
          this.onPlayerHit(shotX / shotDist, shotY / shotDist);
          this.enemies.splice(i, 1);
        }
        continue;
      }

      // 暗影飞弹 / 飞拳 / 镰刀 / 剑气：稳定追踪主角，漏接撞上则爆裂并扣 1 HP
      if (e.isBossProjectile) {
        const missileSpeed =
          e.speed * Math.max(0.45, localScale) * spawnGraceScale;
        let swayX = 0;
        let swayY = 0;
        if (e.curveAmp > 0 && dist > 65) {
          const sway =
            Math.sin(e.animPhase * (e.curveFreq / 6)) *
            e.curveAmp *
            Math.max(0.45, localScale);
          swayX = -ny * sway;
          swayY = nx * sway;
        }
        e.vx = nx * missileSpeed + swayX;
        e.vy = ny * missileSpeed + swayY;
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        const hitDist = Math.hypot(cx - e.x, cy - e.y);
        if (hitDist < e.radius + 18) {
          e.alive = false;
          if (this.lockedEnemyId === e.id) this.lockedEnemyId = null;
          audioManager.playCorpseExplode();
          this.juice.spawnShockwave(e.x, e.y, 62, '#e879f9');
          const speed = Math.hypot(e.vx, e.vy) || 1;
          this.juice.triggerLightHit(
            e.x,
            e.y,
            -e.vx / speed,
            -e.vy / speed,
            '#f43f5e'
          );
          this.onPlayerHit(nx, ny);
          this.enemies.splice(i, 1);
        }
        continue;
      }

      // 飞行魔眼 S 形正弦侧翼绕行轨迹
      let swayX = 0;
      let swayY = 0;
      if (e.curveAmp > 0 && e.freezeTimer <= 0 && dist > 60) {
        const sway = Math.sin(e.animPhase * (e.curveFreq / 6)) * e.curveAmp * localScale;
        swayX = -ny * sway;
        swayY = nx * sway;
      }

      if (e.isBoss) {
        if (isWaveBossKind(e.kind)) {
          // 四位波次 Boss 沿最外圈顺时针巡航，绝不贴脸；转阶段无敌或眩晕时定格
          if (e.bossInvulnerable || (e.bossStunTimer ?? 0) > 0) {
            e.vx = 0;
            e.vy = 0;
          } else {
            const patrol = this.getBossPatrolBounds();
            const perimeterLength =
              2 *
                (patrol.maxX -
                  patrol.minX +
                  (patrol.maxY - patrol.minY)) || 1;
            const speedScale =
              ((e.speed * 4) / perimeterLength) *
              Math.max(0.2, localScale);
            e.bossPerimeterT =
              ((e.bossPerimeterT ?? 0) + dt * speedScale) % 4;
            const point = getPerimeterPoint(
              e.bossPerimeterT,
              patrol.minX,
              patrol.maxX,
              patrol.minY,
              patrol.maxY
            );
            const safeDt = Math.max(dt, 1e-4);
            e.vx = (point.x - e.x) / safeDt;
            e.vy = (point.y - e.y) / safeDt;
          }
        } else {
          // 旧棱镜 Boss：中心外围盘旋，本体不攻击玩家
          const standoff = Math.min(
            205,
            Math.min(this.width, this.height) * 0.34
          );
          let moveX = 0;
          let moveY = 0;
          if (dist > standoff + 18) {
            moveX = nx * e.speed * localScale;
            moveY = ny * e.speed * localScale;
          } else if (dist < standoff - 18) {
            moveX = -nx * e.speed * 0.85 * localScale;
            moveY = -ny * e.speed * 0.85 * localScale;
          } else {
            // 沿切线缓慢盘旋压迫，始终与主角保持距离
            moveX = -ny * e.speed * 0.72 * localScale;
            moveY = nx * e.speed * 0.72 * localScale;
          }
          e.vx = moveX + e.knockX;
          e.vy = moveY + e.knockY;
        }
      } else {
        e.vx =
          nx * e.speed * localScale * spawnGraceScale + swayX + e.knockX;
        e.vy =
          ny * e.speed * localScale * spawnGraceScale + swayY + e.knockY;
      }
      e.x += e.vx * dt;
      e.y += e.vy * dt;

      // 入场检测与空气墙限制：怪物一旦完整入场，击退撞到边缘即停在边界内，绝不飞出屏幕丢词
      const bounds = this.getArenaBounds(e.radius);
      if (
        !e.hasEnteredArena &&
        e.x >= bounds.minX &&
        e.x <= bounds.maxX &&
        e.y >= bounds.minY &&
        e.y <= bounds.maxY
      ) {
        e.hasEnteredArena = true;
      }
      if (e.hasEnteredArena) {
        if (e.x < bounds.minX) {
          e.x = bounds.minX;
          if (e.knockX < 0) e.knockX = 0;
        } else if (e.x > bounds.maxX) {
          e.x = bounds.maxX;
          if (e.knockX > 0) e.knockX = 0;
        }
        if (e.y < bounds.minY) {
          e.y = bounds.minY;
          if (e.knockY < 0) e.knockY = 0;
        } else if (e.y > bounds.maxY) {
          e.y = bounds.maxY;
          if (e.knockY > 0) e.knockY = 0;
        }
      }

      // 击退衰减
      const knockDecay = Math.pow(0.002, dt);
      e.knockX *= knockDecay;
      e.knockY *= knockDecay;

      // 碰撞检测（撞到中心玩家；Boss 主体不攻击人，只能通过技能威胁）
      if (!e.isBoss && dist < e.radius + 18) {
        const hitKind = e.kind;
        e.alive = false;
        if (this.lockedEnemyId === e.id) this.lockedEnemyId = null;
        this.onPlayerHit(nx, ny, hitKind);
        this.enemies.splice(i, 1);
      }
    }

    // 更新经验球：掉落散开 0.24s 后全图无视距离自动吸附
    const xpMultiplier = slowMo ? 1 + chronoLv * 0.1 : 1;

    for (let i = this.xpOrbs.length - 1; i >= 0; i--) {
      const orb = this.xpOrbs[i];
      orb.age += dt;
      const dx = cx - orb.x;
      const dy = cy - orb.y;
      const dist = Math.hypot(dx, dy) || 1;

      if (orb.age >= 0.24) {
        const pullSpeed = Math.min(920, 500 + (orb.age - 0.24) * 280);
        orb.vx = (dx / dist) * pullSpeed;
        orb.vy = (dy / dist) * pullSpeed;
      } else {
        orb.vx *= Math.pow(0.08, dt);
        orb.vy *= Math.pow(0.08, dt);
      }

      orb.x += orb.vx * dt;
      orb.y += orb.vy * dt;

      if (dist < 24) {
        audioManager.playCoinPickup();
        this.xp += Math.round(orb.value * xpMultiplier);
        this.xpOrbs.splice(i, 1);
        this.checkLevelUp();
      }
    }

    if (now - this.lastHudEmitMs >= 100) {
      this.emitHud(false);
      this.lastHudEmitMs = now;
    }
  }

  private onPlayerHit(nx: number, ny: number, hitKind?: EnemyKind): void {
    if (this.playerInvulnTimer > 0) return;

    this.playerHp -= 1;
    this.playerInvulnTimer = 0.7;
    this.playerHitAnimTimer = 0.28;
    this.playerHitSprite.reset();
    this.combo = 0;
    this.killStreak = 0;
    this.loseFlow(10);

    // 毒菇怪撞到主角附带短暂孢子干扰卡壳
    if (hitKind === 'mushroom') {
      this.jamTimer = Math.max(this.jamTimer, 0.25);
    }

    audioManager.playPlayerHurt();
    this.juice.addDirectionalShake(nx, ny, 12);
    this.juice.spawnShockwave(this.width / 2, this.height / 2, 110, '#f43f5e');
    this.juice.spawnFloatingText(
      this.width / 2,
      this.height / 2 - 36,
      '-1 HP',
      '#f43f5e',
      1.3
    );

    // 圣盾骑士被动「霜盾反震」：受伤且存活时自动释放免费寒冰新星冻结周围敌人 2.0s！
    if (this.playerHp > 0 && this.currentHero.id === 'knight') {
      const cx = this.width / 2;
      const cy = this.height / 2;
      audioManager.playFrostNova(false);
      this.juice.spawnShockwave(cx, cy, 195, '#7dd3fc');
      this.juice.spawnFloatingText(cx, cy - 60, '🛡️ 霜盾反震!', '#7dd3fc', 1.25);
      for (const other of this.enemies) {
        if (!other.alive || !this.isEnemyVisible(other)) continue;
        const dx = other.x - cx;
        const dy = other.y - cy;
        const d = Math.hypot(dx, dy);
        if (d <= 195) {
          this.applyFreeze(other, 2.0);
          this.applyKnockback(other, dx / (d || 1), dy / (d || 1), 280);
        }
      }
    }

    // 天赋「心流时停」：受伤且存活时自动触发全屏时空静止保命！
    const chronoLv = this.skillLevels.get('chrono_freeze') ?? 0;
    if (this.playerHp > 0 && chronoLv > 0) {
      this.triggerChronoFreeze(2.2 + chronoLv * 0.4, '⏳ 危急时停!');
    }

    if (this.playerHp <= 0) {
      this.finishRun(false);
    } else {
      this.emitHud(true);
    }
  }

  private checkLevelUp(): void {
    while (this.xp >= this.xpToNext) {
      this.xp -= this.xpToNext;
      this.level += 1;
      // 针对高速盲打标定的经验曲线：LV.1→2 需 130 XP，后续每级 ×1.55 + 65
      this.xpToNext = Math.round(this.xpToNext * 1.55 + 65);
      audioManager.playLevelUp();
      this.applyAutoLevelReward();
      this.emitHud(true);
    }
  }

  private finishRun(victory: boolean): void {
    if (this.gameOver) return;
    this.gameOver = true;
    chiptuneBgm.stop();
    if (!victory) {
      this.playerDeathSprite.reset();
    }
    this.emitHud(true);

    // 生成战后盲打诊断报告（找出延迟最高/错误最多的罪魁祸首）
    const culprits: RunKeyDiagnosis[] = [];
    for (const [letter, b] of this.runLetterStats.entries()) {
      const total = b.hits + b.misses;
      if (total === 0) continue;
      const avgLatencyMs =
        b.latencyCount > 0
          ? Math.round(b.latencySum / b.latencyCount)
          : Math.round(this.engine.getKeyStat(letter).emaLatency);
      const errorRate = b.misses / total;
      // 综合风险分：错误次数权重大，其次是超出目标速度的延迟
      const latencyPenalty = Math.max(
        0,
        (avgLatencyMs - this.engine.getTargetLatencyMs()) / 120
      );
      const riskScore = Number((b.misses * 3 + errorRate * 4 + latencyPenalty).toFixed(2));
      culprits.push({
        letter,
        hits: b.hits,
        misses: b.misses,
        avgLatencyMs,
        errorRate,
        riskScore,
      });
    }

    culprits.sort((a, b) => b.riskScore - a.riskScore);
    const recommendedFocusKey =
      culprits[0]?.letter ?? this.engine.getWeakestKey();

    const totalKeystrokes = this.runHits + this.runMisses;
    const elapsedMin = Math.max(this.elapsedSec / 60, 0.05);
    const report: GameOverReport = {
      victory,
      survivedSec: Math.round(this.elapsedSec),
      kills: this.kills,
      eliteKills: this.eliteKills,
      level: this.level,
      weaponStage: this.weaponStage,
      wpm: Math.round(this.runHits / 5 / elapsedMin),
      accuracy:
        totalKeystrokes > 0
          ? Math.round((this.runHits / totalKeystrokes) * 100)
          : 100,
      maxCombo: this.maxCombo,
      totalKeystrokes,
      culprits: culprits.slice(0, 4),
      recommendedFocusKey,
    };

    this.callbacks.onGameOver(report);
  }

  private emitHud(force: boolean): void {
    if (!force && !this.running) return;
    const empLv = this.skillLevels.get('emp_blast') ?? 0;
    let empTotal = Math.max(7, 13.5 - empLv * 2);
    if (this.activeFusions.has('the_world')) empTotal *= 0.7;

    const totalKs = this.runHits + this.runMisses;
    const elapsedMin = Math.max(this.elapsedSec / 60, 0.05);

    const bossActive = this.enemies.some((e) => e.alive && e.isBoss);
    chiptuneBgm.setCombatState(this.combo, bossActive);

    this.callbacks.onHudUpdate({
      heroId: this.currentHero.id,
      heroName: this.currentHero.name,
      hp: Math.max(0, this.playerHp),
      maxHp: this.playerMaxHp,
      level: this.level,
      wave: this.wave,
      bossActive,
      xp: this.xp,
      xpToNext: this.xpToNext,
      kills: this.kills,
      killStreak: this.killStreak,
      combo: this.combo,
      maxCombo: this.maxCombo,
      wpm:
        this.runHits >= 5
          ? Math.round(this.runHits / 5 / elapsedMin)
          : this.engine.getAverageWpm(),
      accuracy: totalKs > 0 ? Math.round((this.runHits / totalKs) * 100) : 100,
      elapsedSec: Math.floor(this.elapsedSec),
      jamRemaining: this.jamTimer,
      blindRemaining: this.blindTimer,
      empUnlocked: empLv > 0,
      empCooldownRatio: empLv > 0 ? Math.min(1, this.empCooldown / empTotal) : 0,
      screenClearCharges: this.screenClearCharges,
      slowMoActive: this.isSlowMoActive(),
      weakestKey: this.engine.getWeakestKey(),
      flow: this.flow,
      flowTarget: this.flowTarget,
      weaponStage: this.weaponStage,
      weapons: [...this.weapons],
      activeWeaponIndex: this.activeWeaponIndex,
      paused: this.paused,
      gameOver: this.gameOver,
    });
  }

  // ==================== Canvas 2D 渲染管线 ====================

  private render(): void {
    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;

    // 1. 0x72 像素地牢瓦片背景（原汁原味呈现，不压暗）
    const cam = this.juice.getCameraOffset();
    ctx.save();
    ctx.translate(cam.x, cam.y);

    this.dungeonBg.draw(ctx, this.width, this.height, this.combo);
    // 地面层：像素溅射残痕 + 业火灼烧池 + 2 秒半透明尸体残留（压在活怪与单词框下方）
    this.juice.renderGroundDecals(ctx);
    this.drawFireZones(ctx);
    this.drawGravityWells(ctx);
    this.drawCorpses(ctx);

    this.drawXpOrbs(ctx);
    this.drawProps(ctx);
    this.drawIceSpikes(ctx);
    this.drawBullets(ctx);
    this.drawLaserBeams(ctx);
    this.drawPlayer(ctx);
    this.drawHolyOrbit(ctx);
    this.drawEnemies(ctx);
    this.drawBossCrystals(ctx);
    this.drawBossPillars(ctx);
    this.drawBossDeathMarks(ctx);
    this.drawBossPrismBeams(ctx);
    this.drawBossMissiles(ctx);
    this.juice.render(ctx);
    this.drawCrossSlashes(ctx);

    // 致盲暗影帷幕（压在怪物之上、词框之下，收窄玩家视野）
    if (this.blindTimer > 0 || this.blindFlashTimer > 0) {
      this.drawBlindOverlay(ctx);
    }

    ctx.restore();

    if (this.wavePhase === 'boss_intro') {
      this.drawBossIntroCinematic(ctx);
    } else if (this.wavePhase === 'boss_fight') {
      this.drawBossFightBannerAndAtmosphere(ctx);
    }

    // 单词框放在全画面最顶层（含 Boss 顶部血条之上），绝不被任何 UI 或特效遮挡
    ctx.save();
    ctx.translate(cam.x, cam.y);
    this.drawEnemyWordTags(ctx);
    ctx.restore();

    // 精准暴击子弹时间微蓝晕影
    if (this.isSlowMoActive()) {
      ctx.save();
      const grad = ctx.createRadialGradient(
        this.width / 2,
        this.height / 2,
        this.height * 0.28,
        this.width / 2,
        this.height / 2,
        this.width * 0.65
      );
      grad.addColorStop(0, 'rgba(56, 189, 248, 0)');
      grad.addColorStop(1, 'rgba(56, 189, 248, 0.16)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.restore();
    }
  }

  /** 1.4s Boss 登场演出：暗角压暗 + 红金召唤法阵 + WARNING 横幅（纯 Canvas，零滤镜 / 零阴影） */
  private drawBossIntroCinematic(ctx: CanvasRenderingContext2D): void {
    const w = this.width;
    const h = this.height;
    const cx = this.bossIntroX;
    const cy = this.bossIntroY;
    const t = Math.max(
      0,
      Math.min(1, 1 - this.bossIntroTimer / BOSS_INTRO_DURATION)
    );
    const ease = 1 - Math.pow(1 - t, 2);

    ctx.save();
    const vignette = ctx.createRadialGradient(
      w / 2,
      h / 2,
      Math.min(w, h) * 0.2,
      w / 2,
      h / 2,
      Math.max(w, h) * 0.74
    );
    vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vignette.addColorStop(0.58, `rgba(16, 4, 12, ${0.18 + ease * 0.22})`);
    vignette.addColorStop(1, `rgba(0, 0, 0, ${0.56 + ease * 0.26})`);
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.42 + ease * 0.58;
    const radius = 34 + ease * 118;
    const spin = this.elapsedSec * 1.15;

    const floor = ctx.createRadialGradient(0, 0, 2, 0, 0, radius * 1.25);
    floor.addColorStop(0, 'rgba(244, 63, 94, 0.36)');
    floor.addColorStop(0.42, 'rgba(168, 85, 247, 0.18)');
    floor.addColorStop(1, 'rgba(244, 63, 94, 0)');
    ctx.fillStyle = floor;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 1.25, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.rotate(spin);
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.9)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.85)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.78, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const ang = (i * Math.PI * 2) / 6;
      const px = Math.cos(ang) * radius * 0.78;
      const py = Math.sin(ang) * radius * 0.78;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.66)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    for (let i = 0; i < 14; i++) {
      const ang = (i * Math.PI * 2) / 14 + spin * 0.35;
      const inner = radius * 0.84;
      const outer = radius * (i % 2 === 0 ? 1.06 : 0.98);
      ctx.strokeStyle =
        i % 2 === 0 ? 'rgba(253, 224, 71, 0.55)' : 'rgba(244, 63, 94, 0.5)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * inner, Math.sin(ang) * inner);
      ctx.lineTo(Math.cos(ang) * outer, Math.sin(ang) * outer);
      ctx.stroke();

      if (i % 2 === 0) {
        ctx.save();
        ctx.rotate(ang);
        ctx.translate(radius * 0.92, 0);
        ctx.fillStyle = 'rgba(253, 224, 71, 0.78)';
        ctx.fillRect(-1.5, -3.5, 3, 7);
        ctx.restore();
      }
    }
    ctx.restore();

    ctx.save();
    ctx.rotate(-spin * 0.7);
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.62)';
    ctx.lineWidth = 1;
    ctx.setLineDash([9, 7]);
    ctx.beginPath();
    ctx.arc(0, 0, radius * 1.14, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    const core = ctx.createRadialGradient(0, 0, 0, 0, 0, radius * 0.34);
    core.addColorStop(0, 'rgba(255, 250, 235, 0.85)');
    core.addColorStop(0.45, 'rgba(253, 224, 71, 0.4)');
    core.addColorStop(1, 'rgba(244, 63, 94, 0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const bossKind = getWaveBossKind(this.wave);
    const bossName = getWaveBossName(bossKind);
    const label = `⚠ WARNING · WAVE ${this.wave} ${bossName} 降临`;
    const fontSize = Math.max(13, Math.min(21, w / 32));
    ctx.save();
    ctx.font = `900 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const textWidth = ctx.measureText(label).width;
    const boxW = Math.min(w - 28, textWidth + 48);
    const boxH = fontSize + 22;
    const boxX = (w - boxW) / 2;
    const boxY = 30;
    const pulse = 0.88 + Math.sin(this.elapsedSec * 9) * 0.12;

    ctx.globalAlpha = 0.86 + pulse * 0.1;
    ctx.fillStyle = 'rgba(24, 3, 12, 0.88)';
    this.roundRect(ctx, boxX, boxY, boxW, boxH, 8);
    ctx.fill();
    ctx.strokeStyle = `rgba(244, 63, 94, ${0.7 + pulse * 0.25})`;
    ctx.lineWidth = 2;
    this.roundRect(ctx, boxX - 1, boxY - 1, boxW + 2, boxH + 2, 9);
    ctx.stroke();
    ctx.strokeStyle = `rgba(253, 224, 71, ${0.45 + pulse * 0.25})`;
    ctx.lineWidth = 1;
    this.roundRect(ctx, boxX + 3, boxY + 3, boxW - 6, boxH - 6, 6);
    ctx.stroke();

    const textFill = ctx.createLinearGradient(
      w / 2 - textWidth / 2,
      0,
      w / 2 + textWidth / 2,
      0
    );
    textFill.addColorStop(0, '#f43f5e');
    textFill.addColorStop(0.55, '#fde047');
    textFill.addColorStop(1, '#f43f5e');
    ctx.fillStyle = textFill;
    ctx.fillText(label, w / 2, boxY + boxH / 2 + 1);
    ctx.restore();
  }

  /** 计算当前环绕护体配置（护体圣环 + 金色融合【绝对剑域】纯控场弹飞） */
  private getHolyOrbitConfig(): {
    count: number;
    radius: number;
    speed: number;
    freezeSec: number;
    knockForce: number;
    isIce: boolean;
  } {
    const orbitLv = this.skillLevels.get('holy_orbit') ?? 0;
    const hasBladeDomain = this.activeFusions.has('absolute_blade_domain');
    if (orbitLv <= 0 && !hasBladeDomain) {
      return { count: 0, radius: 82, speed: 2.9, freezeSec: 0, knockForce: 155, isIce: false };
    }
    const count = hasBladeDomain ? 5 : orbitLv === 3 ? 4 : orbitLv;
    return {
      count,
      radius: hasBladeDomain ? 96 : 82,
      speed: hasBladeDomain ? 3.8 : 2.9,
      freezeSec: hasBladeDomain ? 0.55 : 0,
      knockForce: hasBladeDomain ? 205 : 160,
      isIce: hasBladeDomain,
    };
  }

  /** 渲染引力黑洞漩涡（使用真实 fx_ring.png 紫色双层脉动漩涡贴图） */
  private drawGravityWells(ctx: CanvasRenderingContext2D): void {
    if (this.gravityWells.length === 0) return;
    if (!this.fxRingImg.complete || this.fxRingImg.naturalWidth === 0) return;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.imageSmoothingEnabled = false;
    for (const gw of this.gravityWells) {
      const alpha = Math.min(1, gw.life / 0.5);
      const pulse = 0.86 + Math.sin(this.elapsedSec * 12 + gw.x) * 0.14;
      const outerSize = Math.round(gw.radius * 1.9 * pulse);
      const innerSize = Math.round(gw.radius * 0.9 * (1.1 - pulse * 0.25));
      const ringCanvas =
        getTintedSpriteCanvas(
          this.fxRingImg,
          gw.supernova ? '#a855f7' : '#7c3aed'
        ) ?? this.fxRingImg;

      ctx.save();
      ctx.globalAlpha = alpha * 0.72;
      ctx.drawImage(
        ringCanvas,
        Math.round(gw.x - outerSize / 2),
        Math.round(gw.y - outerSize / 2),
        outerSize,
        outerSize
      );
      ctx.globalAlpha = alpha * 0.9;
      ctx.drawImage(
        ringCanvas,
        Math.round(gw.x - innerSize / 2),
        Math.round(gw.y - innerSize / 2),
        innerSize,
        innerSize
      );
      ctx.restore();
    }
    ctx.restore();
  }

  /** 渲染绕身护体圣典 / 永冻星环（使用真实 wpn_bible.png 或 fx_ice_block.png） */
  private drawHolyOrbit(ctx: CanvasRenderingContext2D): void {
    const cfg = this.getHolyOrbitConfig();
    if (cfg.count <= 0) return;
    const img = cfg.isIce ? this.fxIceBlockImg : this.wpnBibleImg;
    if (!img.complete || img.naturalWidth === 0) return;

    const cx = this.width / 2;
    const cy = this.height / 2;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    for (let i = 0; i < cfg.count; i++) {
      const ang = this.holyOrbitAngle + (i * Math.PI * 2) / cfg.count;
      const x = Math.round(cx + Math.cos(ang) * cfg.radius);
      const y = Math.round(cy + Math.sin(ang) * cfg.radius);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang + Math.PI / 2);
      const sz = cfg.isIce ? 26 : 28;
      ctx.drawImage(img, -sz / 2, -sz / 2, sz, sz);
      ctx.restore();
    }
    ctx.restore();
  }

  /** 渲染焦土泥潭 / 极寒冻土带（真实 fx_fire.png 像素火焰，激活极寒冻土时转为冰蓝霜火色泽） */
  private drawFireZones(ctx: CanvasRenderingContext2D): void {
    if (this.fireZones.length === 0) return;
    const fireReady = this.fxFireImg.complete && this.fxFireImg.naturalWidth > 0;
    if (!fireReady) return;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.imageSmoothingEnabled = false;
    for (const fz of this.fireZones) {
      const alpha = Math.min(1, fz.life / 0.7);
      ctx.save();
      // 极寒冻土：冰蓝霜火视觉（离屏染色，避免每帧滤镜）
      const fireCanvas = fz.canChain
        ? getTintedSpriteCanvas(this.fxFireImg, '#7dd3fc') ?? this.fxFireImg
        : this.fxFireImg;
      const centerFlicker = 0.92 + Math.sin(this.elapsedSec * 14 + fz.x) * 0.12;
      const centerSize = Math.round(fz.radius * 1.1 * centerFlicker);
      ctx.globalAlpha = alpha * 0.68;
      ctx.drawImage(
        fireCanvas,
        Math.round(fz.x - centerSize / 2),
        Math.round(fz.y - centerSize * 0.62),
        centerSize,
        centerSize
      );

      const outerCount = 5;
      for (let k = 0; k < outerCount; k++) {
        const ang = (k * Math.PI * 2) / outerCount + this.elapsedSec * 0.8 + fz.y * 0.01;
        const dist = fz.radius * 0.56;
        const fx = fz.x + Math.cos(ang) * dist;
        const fy = fz.y + Math.sin(ang) * dist;
        const flick = 0.84 + Math.sin(this.elapsedSec * 16 + k * 2.1 + fz.x) * 0.18;
        const sz = Math.round(fz.radius * 0.65 * flick);
        ctx.globalAlpha = alpha * 0.5;
        ctx.drawImage(
          fireCanvas,
          Math.round(fx - sz / 2),
          Math.round(fy - sz * 0.62),
          sz,
          sz
        );
      }
      ctx.restore();
    }
    ctx.restore();
  }

  /** 渲染 ⚔️ 剑气 6 层终极质变：万剑归宗全屏十字居合斩（使用 fx_whip_slash.png 真实像素斩击） */
  private drawCrossSlashes(ctx: CanvasRenderingContext2D): void {
    if (this.crossSlashes.length === 0) return;
    if (!this.fxSlashImg.complete || this.fxSlashImg.naturalWidth === 0) return;

    const diag = Math.hypot(this.width, this.height) * 1.05;
    const diagAngle = Math.atan2(this.height, this.width);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.imageSmoothingEnabled = false;
    const slashCanvas =
      getTintedSpriteCanvas(this.fxSlashImg, '#38bdf8') ?? this.fxSlashImg;
    for (const cs of this.crossSlashes) {
      const progress = Math.max(0, Math.min(1, 1 - cs.life / cs.maxLife));
      const alpha = Math.max(0, cs.life / cs.maxLife);
      const slashH = Math.round(110 + progress * 90);
      const angles = [diagAngle, -diagAngle];

      for (const ang of angles) {
        ctx.save();
        ctx.translate(cs.x, cs.y);
        ctx.rotate(ang);
        ctx.globalAlpha = Math.min(1, alpha * 1.15);
        ctx.drawImage(slashCanvas, -diag / 2, -slashH / 2, diag, slashH);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  /** 渲染怪物死亡倒地序列帧 + 2 秒半透明战场残留尸体 */
  private drawCorpses(ctx: CanvasRenderingContext2D): void {
    for (const c of this.corpses) {
      const deathAnim = this.getEnemyDeathAnimator(c.kind);

      const totalFrames = deathAnim.getFrameCount();
      const progress = Math.min(1, c.animElapsed / Math.max(0.01, c.animDuration));
      const frameIdx =
        progress >= 1
          ? totalFrames - 1
          : Math.min(totalFrames - 1, Math.floor(progress * totalFrames));

      // 播完倒地后半透明停留 2 秒，最后 0.6 秒平滑渐隐
      let alpha = 0.92;
      if (progress >= 1) {
        const fadeRatio = Math.min(1, c.lingerRemaining / 0.6);
        alpha = 0.58 * fadeRatio;
      }

      if (isWaveBossKind(c.kind)) {
        const dimensions = this.getEnemyDrawDimensions(c.kind, c.isElite, true);
        const offset = this.getWaveBossSpriteOffset(c.kind, c.flipX);
        deathAnim.drawFrame(
          ctx,
          frameIdx,
          c.x + offset.x,
          c.y + offset.y,
          dimensions.width,
          dimensions.height,
          c.flipX,
          alpha,
          false
        );
      } else {
        const dimensions = this.getEnemyDrawDimensions(
          c.kind,
          c.isElite,
          false
        );
        deathAnim.drawFrame(
          ctx,
          frameIdx,
          c.x,
          c.y + (c.isElite ? -4 : c.kind === 'slime' ? 2 : -2),
          dimensions.width,
          dimensions.height,
          c.flipX,
          alpha,
          false
        );
      }
    }
  }

  private drawPlayer(ctx: CanvasRenderingContext2D): void {
    const cx = this.width / 2 - Math.cos(this.playerAimAngle) * this.playerRecoil;
    const cy = this.height / 2 - Math.sin(this.playerAimAngle) * this.playerRecoil;
    const jammed = this.jamTimer > 0;
    const hurtFlash =
      this.playerInvulnTimer > 0 && Math.floor(this.playerInvulnTimer * 20) % 2 === 0;

    // 锁定准星连线
    const locked = this.getLockedEnemy();
    if (locked) {
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(locked.x, locked.y);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(Math.round(cx), Math.round(cy));
    ctx.scale(this.playerScaleX, this.playerScaleY);

    const activePlayerAnim = this.gameOver
      ? this.playerDeathSprite
      : this.playerHitAnimTimer > 0
      ? this.playerHitSprite
      : this.playerAttackTimer > 0
      ? this.playerAttackVariant === 1
        ? this.playerAttackSprite
        : this.playerAttack2Sprite
      : this.playerSprite;

    const hero = this.currentHero;
    const heroFlip = hero.defaultFacingLeft
      ? !this.playerFacingLeft
      : this.playerFacingLeft;

    activePlayerAnim.draw(
      ctx,
      0,
      hero.offsetY,
      hero.drawWidth,
      hero.drawHeight,
      heroFlip,
      (c) => {
        // 占位矢量（PNG 加载失败时自动回退）
        c.fillStyle = jammed ? '#f43f5e' : hurtFlash ? '#ffffff' : hero.swordColor;
        c.fillRect(-12, -12, 24, 24);
        c.fillStyle = '#0f172a';
        c.fillRect(-8, -8, 16, 16);
        c.fillStyle = jammed ? '#fb7185' : '#e0f2fe';
        c.fillRect(-4, -4, 8, 8);
      },
      hurtFlash
    );

    // 卡壳红色警示圈
    if (jammed) {
      ctx.strokeStyle = '#f43f5e';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 24, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  /** 渲染战场互动机关（炸药罐 / 寒冰图腾 / 逃跑黄金宝箱） */
  private drawProps(ctx: CanvasRenderingContext2D): void {
    if (this.props.length === 0) return;
    ctx.save();
    ctx.imageSmoothingEnabled = false;

    for (const p of this.props) {
      if (!p.alive) continue;
      const isLocked = p.id === this.lockedPropId;
      const bob = Math.sin(this.elapsedSec * 5 + p.id) * 3;
      const x = Math.round(p.x);
      const y = Math.round(p.y + bob);
      const accent =
        p.kind === 'barrel'
          ? '#fb923c'
          : p.kind === 'frost_totem'
          ? '#7dd3fc'
          : '#fde047';

      // 呼吸光环底座
      ctx.save();
      ctx.strokeStyle = accent;
      ctx.globalAlpha = isLocked ? 0.95 : 0.55;
      ctx.lineWidth = isLocked ? 2.4 : 1.6;
      ctx.beginPath();
      ctx.arc(x, y, p.radius + 5, 0, Math.PI * 2);
      ctx.stroke();

      // 绘制真实 0x72 像素机关贴图（32×32）
      const img =
        p.kind === 'barrel'
          ? this.propBarrelImg
          : p.kind === 'frost_totem'
          ? this.propTotemImg
          : this.propChestImg;
      if (img.complete && img.naturalWidth > 0) {
        const renderImg =
          p.flashTimer > 0 ? getWhiteSilhouetteCanvas(img) ?? img : img;
        ctx.globalAlpha = 1;
        ctx.drawImage(renderImg, x - 16, y - 16, 32, 32);
      } else {
        ctx.fillStyle = accent;
        ctx.fillRect(x - 10, y - 10, 20, 20);
      }
      ctx.restore();

      // 炸药罐 / 冰冻图腾底部剩余倒计时条
      if (p.kind !== 'chest_mimic') {
        const ratio = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
        ctx.fillRect(x - 15, y + 20, 30, 3);
        ctx.fillStyle = accent;
        ctx.fillRect(x - 15, y + 20, Math.round(30 * ratio), 3);
      }
    }

    ctx.restore();
  }

  /** 使用 0x72 真实 4 帧旋转像素金币绘制经验球 */
  private drawXpOrbs(ctx: CanvasRenderingContext2D): void {
    const coinFrame = Math.floor(this.elapsedSec * 10) % 4;
    const coinImg = this.xpCoinImgs[coinFrame];
    const ready = coinImg && coinImg.complete && coinImg.naturalWidth > 0;

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    for (const orb of this.xpOrbs) {
      if (ready) {
        const w = orb.isEliteDrop ? 16 : 12;
        const h = orb.isEliteDrop ? 18 : 14;
        ctx.drawImage(coinImg, Math.round(orb.x - w / 2), Math.round(orb.y - h / 2), w, h);
      } else {
        const size = orb.isEliteDrop ? 7 : 5;
        ctx.fillStyle = orb.isEliteDrop ? '#fde047' : '#34d399';
        ctx.fillRect(Math.round(orb.x - size / 2), Math.round(orb.y - size / 2), size, size);
      }
    }
    ctx.restore();
  }

  /** 渲染离子穿透雷霆光束（使用 fx_lightning.png 真实像素闪电拉伸） */
  private drawLaserBeams(ctx: CanvasRenderingContext2D): void {
    if (this.laserBeams.length === 0) return;
    if (!this.fxLightningImg.complete || this.fxLightningImg.naturalWidth === 0) return;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.imageSmoothingEnabled = false;
    for (const lb of this.laserBeams) {
      const alpha = Math.max(0, lb.life / lb.maxLife);
      const dx = lb.x2 - lb.x1;
      const dy = lb.y2 - lb.y1;
      const dist = Math.hypot(dx, dy);
      if (dist < 4) continue;
      const angle = Math.atan2(dy, dx) - Math.PI / 2;
      const beamW = Math.round(18 + 22 * alpha);

      ctx.save();
      ctx.translate(lb.x1, lb.y1);
      ctx.rotate(angle);
      ctx.globalAlpha = Math.min(1, alpha * 1.15);
      ctx.drawImage(this.fxLightningImg, -beamW / 2, 0, beamW, dist);
      ctx.restore();
    }
    ctx.restore();
  }

  /** 渲染晶蟹太刀延伸出的寒冰地刺（使用 fx_ice_block.png 真实冰块贴图菱形竖立弹出） */
  private drawIceSpikes(ctx: CanvasRenderingContext2D): void {
    if (this.iceSpikes.length === 0) return;
    if (!this.fxIceBlockImg.complete || this.fxIceBlockImg.naturalWidth === 0) return;

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    for (const sp of this.iceSpikes) {
      const alpha = Math.min(1, sp.life / 0.25);
      const pop = Math.min(1, (sp.maxLife - sp.life) / 0.08);
      const h = Math.round((sp.height + 10) * pop);
      const w = Math.round(20 * pop);
      const x = Math.round(sp.x);
      const y = Math.round(sp.y);

      ctx.save();
      ctx.globalAlpha = alpha * 0.92;
      ctx.translate(x, y - h * 0.35);
      ctx.scale(0.65, 1.35);
      ctx.rotate(Math.PI / 4);
      ctx.drawImage(this.fxIceBlockImg, -w / 2, -w / 2, w, w);
      ctx.restore();
    }
    ctx.restore();
  }

  /**
   * 使用真实开源像素 PNG 差异化渲染 6 把传奇控场神器与折射魔球弹道
   */
  private drawBullets(ctx: CanvasRenderingContext2D): void {
    const fireballOk = this.fxFireballImg.complete && this.fxFireballImg.naturalWidth > 0;
    const orbOk = this.fxMagicOrbImg.complete && this.fxMagicOrbImg.naturalWidth > 0;
    const slashOk = this.fxSlashImg.complete && this.fxSlashImg.naturalWidth > 0;
    const kunaiOk = this.wpnKunaiImg.complete && this.wpnKunaiImg.naturalWidth > 0;

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    this.bulletPool.forEachActive((b) => {
      const alpha = Math.max(0.3, b.life / b.maxLife);
      const angle = Math.atan2(b.vy, b.vx);
      const speed = Math.hypot(b.vx, b.vy) || 1;
      const nx = b.vx / speed;
      const ny = b.vy / speed;

      if (b.style === 'homing_orb') {
        // 风雷折射追踪魔球：弧线飞行的真实像素冰蓝魔球
        const progress = 1 - b.life / b.maxLife;
        const curveOffset = Math.sin(progress * Math.PI) * 26;
        const ox = Math.round(b.x - ny * curveOffset);
        const oy = Math.round(b.y + nx * curveOffset);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.translate(ox, oy);
        ctx.rotate(b.spin);
        ctx.globalAlpha = alpha;
        if (orbOk) {
          ctx.drawImage(this.fxMagicOrbImg, -14, -14, 28, 28);
        }
        ctx.restore();
        return;
      }

      if (b.style === 'rocket') {
        // 紫晶脉冲手炮：真实像素能量炮弹（紫晶光晕滤镜）
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.translate(Math.round(b.x), Math.round(b.y));
        ctx.rotate(angle);
        ctx.globalAlpha = alpha;
        if (fireballOk) {
          const rocketCanvas =
            getTintedSpriteCanvas(this.fxFireballImg, '#a855f7') ??
            this.fxFireballImg;
          ctx.drawImage(rocketCanvas, -26, -16, 52, 32);
        }
        ctx.restore();
        return;
      }

      if (b.style === 'blood_whip') {
        // 诅咒死神巨镰：真实 fx_whip_slash.png 暗红宽幅镰影
        if (slashOk) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.translate(Math.round(b.x), Math.round(b.y));
          ctx.rotate(angle);
          ctx.globalAlpha = alpha;
          const bloodSlashCanvas =
            getTintedSpriteCanvas(this.fxSlashImg, '#dc2626') ?? this.fxSlashImg;
          ctx.drawImage(bloodSlashCanvas, -46, -18, 92, 36);
          ctx.restore();
        }
        return;
      }

      if (b.style === 'prism_bow') {
        // 雷霆风暴神弓：真实像素雷矢带青蓝光晕
        if (kunaiOk) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.translate(Math.round(b.x), Math.round(b.y));
          ctx.rotate(angle);
          ctx.globalAlpha = alpha;
          const prismCanvas =
            getTintedSpriteCanvas(this.wpnKunaiImg, '#38bdf8') ?? this.wpnKunaiImg;
          ctx.drawImage(prismCanvas, -20, -8, 40, 16);
          ctx.restore();
        }
        return;
      }

      // 黄金圣歌剑 (blade_wave) 与 凛冬星辰冰刃 (crystal_katana)：真实像素斩击弧光 PNG
      const isCrystal = b.style === 'crystal_katana';
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(Math.round(b.x), Math.round(b.y));
      ctx.rotate(angle);
      ctx.globalAlpha = alpha;
      if (slashOk) {
        const w = isCrystal ? 78 : 60;
        const h = isCrystal ? 40 : 30;
        let slashCanvas: HTMLImageElement | HTMLCanvasElement = this.fxSlashImg;
        if (isCrystal) {
          slashCanvas =
            getTintedSpriteCanvas(this.fxSlashImg, '#7dd3fc') ?? this.fxSlashImg;
        } else if (b.color === '#facc15') {
          slashCanvas =
            getTintedSpriteCanvas(this.fxSlashImg, '#facc15') ?? this.fxSlashImg;
        }
        ctx.drawImage(slashCanvas, -w / 2, -h / 2, w, h);
      }
      ctx.restore();
    });
    ctx.restore();
  }

  private drawEnemyLockBrackets(
    ctx: CanvasRenderingContext2D,
    b: EnemyVisualBounds,
    animPhase: number
  ): void {
    const pad = 8;
    const left = b.cx - b.halfW - pad;
    const right = b.cx + b.halfW + pad;
    const top = b.cy - b.halfH - pad;
    const bottom = b.cy + b.halfH + pad;
    const arm = Math.max(6, Math.min(13, Math.min(b.halfW, b.halfH) * 0.36));

    ctx.save();
    ctx.lineCap = 'square';
    ctx.globalAlpha = 0.8 + Math.sin(animPhase * 2) * 0.1;
    ctx.beginPath();
    ctx.moveTo(left, top + arm);
    ctx.lineTo(left, top);
    ctx.lineTo(left + arm, top);
    ctx.moveTo(right - arm, top);
    ctx.lineTo(right, top);
    ctx.lineTo(right, top + arm);
    ctx.moveTo(right, bottom - arm);
    ctx.lineTo(right, bottom);
    ctx.lineTo(right - arm, bottom);
    ctx.moveTo(left + arm, bottom);
    ctx.lineTo(left, bottom);
    ctx.lineTo(left, bottom - arm);

    // 双层描边模拟柔光：外层宽低透明 + 内层锐利高亮，替代高斯阴影。
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.3)';
    ctx.lineWidth = 4.5;
    ctx.stroke();

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.restore();
  }

  private drawEnemyFlyingShadow(
    ctx: CanvasRenderingContext2D,
    b: EnemyVisualBounds
  ): void {
    const baseY = b.cy + b.halfH + Math.max(5, b.halfH * 0.18);
    const rx = Math.max(9, b.halfW * 0.62);
    const ry = Math.max(2.5, rx * 0.2);
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
    ctx.beginPath();
    ctx.ellipse(b.cx, baseY, rx * 1.3, ry * 1.7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
    ctx.beginPath();
    ctx.ellipse(b.cx, baseY, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawEnemyBossAura(
    ctx: CanvasRenderingContext2D,
    b: EnemyVisualBounds,
    animPhase: number
  ): void {
    const pulse = 1 + Math.sin(animPhase * 1.4) * 0.05;
    const baseY = b.cy + b.halfH * 0.72;
    const rx = Math.max(24, b.halfW * 1.45) * pulse;
    const ry = Math.max(7, b.halfH * 0.38);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(b.cx, baseY);
    ctx.scale(1, ry / rx);
    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, rx);
    glow.addColorStop(0, 'rgba(244, 63, 94, 0.32)');
    glow.addColorStop(0.55, 'rgba(244, 63, 94, 0.13)');
    glow.addColorStop(1, 'rgba(244, 63, 94, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    const goldCore = ctx.createRadialGradient(0, 0, 1, 0, 0, rx * 0.58);
    goldCore.addColorStop(0, 'rgba(253, 224, 71, 0.16)');
    goldCore.addColorStop(1, 'rgba(253, 224, 71, 0)');
    ctx.fillStyle = goldCore;
    ctx.beginPath();
    ctx.arc(0, 0, rx * 0.58, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    for (let i = 0; i < 5; i++) {
      const phase = (animPhase * 0.32 + i / 5) % 1;
      const angle = animPhase * 0.45 + i * 2.4;
      const ex = b.cx + Math.cos(angle) * b.halfW * 0.9;
      const ey = baseY - phase * (b.halfH * 1.7 + 16);
      ctx.globalAlpha = (1 - phase) * 0.5;
      ctx.fillStyle = i % 2 === 0 ? '#f43f5e' : '#fde047';
      ctx.fillRect(Math.round(ex) - 1, Math.round(ey) - 2, 2, 3);
    }
    ctx.restore();
  }

  private drawEnemyArmorAura(
    ctx: CanvasRenderingContext2D,
    b: EnemyVisualBounds,
    animPhase: number
  ): void {
    const pulse = 1 + Math.sin(animPhase * 1.8) * 0.05;
    const rx = (Math.max(12, b.halfW) * 1.3 + 7) * pulse;
    const ry = (Math.max(12, b.halfH) * 1.22 + 7) * pulse;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(b.cx, b.cy);
    ctx.scale(1, ry / rx);
    const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, rx);
    glow.addColorStop(0, 'rgba(253, 224, 71, 0.13)');
    glow.addColorStop(0.58, 'rgba(253, 224, 71, 0.055)');
    glow.addColorStop(1, 'rgba(253, 224, 71, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.fillStyle = '#fde047';
    for (let i = 0; i < 3; i++) {
      const angle = animPhase * 0.5 + (i * Math.PI * 2) / 3;
      const ex = b.cx + Math.cos(angle) * (b.halfW + 7);
      const ey = b.cy + Math.sin(angle) * (b.halfH + 7);
      ctx.globalAlpha = 0.38 + Math.sin(animPhase * 2.4 + i) * 0.16;
      ctx.fillRect(Math.round(ex) - 1, Math.round(ey) - 1, 2, 2);
    }
    ctx.restore();
  }

  /** 转阶段无敌护盾：青金双层半透明六边形能量罩 + 无敌标识，纯 Canvas 零滤镜 */
  private drawBossGolemShield(
    ctx: CanvasRenderingContext2D,
    b: EnemyVisualBounds
  ): void {
    const cx = b.cx;
    const cy = b.cy;
    const pulse = 1 + Math.sin(this.elapsedSec * 4.4) * 0.035;
    const radius = Math.max(78, b.halfW * 1.32) * pulse;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const glow = ctx.createRadialGradient(
      cx,
      cy,
      radius * 0.48,
      cx,
      cy,
      radius * 1.06
    );
    glow.addColorStop(0, 'rgba(34, 211, 238, 0.04)');
    glow.addColorStop(0.72, 'rgba(34, 211, 238, 0.12)');
    glow.addColorStop(1, 'rgba(253, 224, 71, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 1.06, 0, Math.PI * 2);
    ctx.fill();

    for (let layer = 0; layer < 2; layer++) {
      const layerRadius = radius * (layer === 0 ? 1 : 0.84);
      const rotation =
        this.elapsedSec * (layer === 0 ? 0.72 : -1.05) + layer * 0.4;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const angle = rotation + (i * Math.PI) / 3;
        const px = cx + Math.cos(angle) * layerRadius;
        const py = cy + Math.sin(angle) * layerRadius * 0.94;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      if (layer === 0) {
        ctx.fillStyle = 'rgba(34, 211, 238, 0.07)';
        ctx.fill();
      }
      ctx.strokeStyle =
        layer === 0
          ? 'rgba(34, 211, 238, 0.78)'
          : 'rgba(253, 224, 71, 0.72)';
      ctx.lineWidth = layer === 0 ? 2.4 : 1.5;
      ctx.stroke();
    }

    for (let i = 0; i < 6; i++) {
      const angle = -this.elapsedSec * 1.4 + (i * Math.PI) / 3;
      const runeX = cx + Math.cos(angle) * radius * 1.02;
      const runeY = cy + Math.sin(angle) * radius * 0.96;
      ctx.fillStyle = i % 2 === 0 ? '#67e8f9' : '#fde047';
      ctx.globalAlpha = 0.66 + Math.sin(this.elapsedSec * 5 + i) * 0.24;
      ctx.fillRect(Math.round(runeX) - 1, Math.round(runeY) - 1, 2, 2);
    }
    ctx.restore();

    ctx.save();
    const label = '🛡️ 无敌护盾';
    ctx.font =
      '800 12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const textW = ctx.measureText(label).width;
    const boxY = cy - b.halfH - 34;
    const boxX = cx - textW / 2 - 7;
    ctx.fillStyle = 'rgba(8, 15, 26, 0.84)';
    this.roundRect(ctx, boxX, boxY, textW + 14, 18, 5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.82)';
    ctx.lineWidth = 1.2;
    this.roundRect(ctx, boxX, boxY, textW + 14, 18, 5);
    ctx.stroke();
    ctx.fillStyle = '#a5f3fc';
    ctx.fillText(label, cx, boxY + 9.5);
    ctx.restore();
  }

  private drawArmorShieldIcon(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number
  ): void {
    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.beginPath();
    ctx.moveTo(-4.5, -5);
    ctx.lineTo(0, -6.5);
    ctx.lineTo(4.5, -5);
    ctx.lineTo(4.2, 0.5);
    ctx.lineTo(0, 5.5);
    ctx.lineTo(-4.2, 0.5);
    ctx.closePath();
    const fill = ctx.createLinearGradient(0, -6.5, 0, 5.5);
    fill.addColorStop(0, '#fef08a');
    fill.addColorStop(0.55, '#fde047');
    fill.addColorStop(1, '#ca8a04');
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.fillStyle = 'rgba(69, 26, 3, 0.72)';
    ctx.fillRect(-1.5, -2.5, 3, 4.5);
    ctx.restore();
  }

  private drawEnemyDashTrail(
    ctx: CanvasRenderingContext2D,
    e: Enemy,
    b: EnemyVisualBounds
  ): void {
    const speed = Math.hypot(e.vx, e.vy);
    if (speed < 8) return;

    const nx = e.vx / speed;
    const ny = e.vy / speed;
    const px = -ny;
    const py = nx;
    const tailX = b.cx - nx * (b.halfW + 4);
    const tailY = b.cy - ny * (b.halfH + 4);
    const len = Math.min(34, 12 + speed * 0.12);
    const spreadStep = Math.max(4, b.halfH * 0.32);
    const accent = ENEMY_ACCENT_COLORS[e.kind];

    ctx.save();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    for (let i = -1; i <= 1; i++) {
      const spread = i * spreadStep;
      const sx = tailX + px * spread;
      const sy = tailY + py * spread;
      ctx.globalAlpha = i === 0 ? 0.5 : 0.28;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx - nx * len, sy - ny * len);
      ctx.stroke();
    }

    const profile = ENEMY_DASH_PROFILES[e.kind];
    if (profile && e.dashActiveTimer > 0) {
      const progress = Math.max(
        0,
        Math.min(1, 1 - e.dashActiveTimer / profile.duration)
      );
      const ringR = 6 + progress * (b.halfW + 10);
      ctx.globalAlpha = (1 - progress) * 0.4;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(
        b.cx,
        b.cy + b.halfH * 0.72,
        ringR,
        ringR * 0.34,
        0,
        0,
        Math.PI * 2
      );
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawEnemyEnragedAura(
    ctx: CanvasRenderingContext2D,
    b: EnemyVisualBounds,
    animPhase: number
  ): void {
    const baseY = b.cy + b.halfH * 0.72;
    const pulse = 1 + Math.sin(animPhase * 2.2) * 0.08;
    const rx = Math.max(18, b.halfW * 1.3) * pulse;
    const ry = Math.max(6, b.halfH * 0.36);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(b.cx, baseY);
    ctx.scale(1, ry / rx);
    const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, rx);
    glow.addColorStop(0, 'rgba(251, 113, 133, 0.3)');
    glow.addColorStop(1, 'rgba(251, 113, 133, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.fillStyle = '#fb7185';
    for (let i = 0; i < 3; i++) {
      const phase = (animPhase * 0.55 + i / 3) % 1;
      const ex = b.cx + Math.sin(animPhase * 2 + i * 2.1) * b.halfW * 0.5;
      const ey = baseY - phase * (b.halfH * 1.5 + 10);
      ctx.globalAlpha = (1 - phase) * 0.55;
      ctx.fillRect(Math.round(ex) - 1, Math.round(ey) - 2, 2, 3);
    }
    ctx.restore();
  }

  private drawEnemies(ctx: CanvasRenderingContext2D): void {
    // 绘制 Boss 瞬移残影：棱镜使用紫金法相，波次 Boss 使用紫色剪影
    if (this.bossAfterimages.length > 0) {
      for (const ghost of this.bossAfterimages) {
        const a = Math.max(0, ghost.life / ghost.maxLife) * 0.42;
        if (
          ghost.kind &&
          ghost.kind !== 'boss_prism' &&
          isWaveBossKind(ghost.kind)
        ) {
          const animator = this.getWaveBossIdleAnimator(ghost.kind, true);
          const width = ghost.drawWidth ?? 260;
          const height = ghost.drawHeight ?? 260;
          const frame =
            Math.floor(this.elapsedSec * 20 + ghost.x) %
            Math.max(1, animator.getFrameCount());

          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = a * 0.75;
          const glow = ctx.createRadialGradient(
            ghost.x,
            ghost.y,
            4,
            ghost.x,
            ghost.y,
            Math.max(width, height) * 0.46
          );
          glow.addColorStop(0, 'rgba(168, 85, 247, 0.42)');
          glow.addColorStop(0.6, 'rgba(217, 70, 239, 0.16)');
          glow.addColorStop(1, 'rgba(168, 85, 247, 0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(
            ghost.x,
            ghost.y,
            Math.max(width, height) * 0.46,
            0,
            Math.PI * 2
          );
          ctx.fill();
          ctx.restore();

          const offset = this.getWaveBossSpriteOffset(
            ghost.kind,
            ghost.flipX ?? false
          );
          animator.drawFrameTinted(
            ctx,
            frame,
            ghost.x + offset.x,
            ghost.y + offset.y,
            width,
            height,
            '#a855f7',
            ghost.flipX ?? false,
            a * 0.9
          );
          continue;
        }
        if (
          !this.bossPrismCastImg.complete ||
          this.bossPrismCastImg.naturalWidth <= 0
        ) {
          continue;
        }
        const ghostSize = 196;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = a;
        ctx.drawImage(
          this.bossPrismCastImg,
          Math.round(ghost.x - ghostSize / 2),
          Math.round(ghost.y - ghostSize / 2),
          ghostSize,
          ghostSize
        );
        ctx.restore();
      }
    }

    for (const e of this.enemies) {
      if (!e.alive || e.isBossProjectile) continue;
      const isLocked = e.id === this.lockedEnemyId;
      const isFlashing = e.flashTimer > 0;
      const bobY = Math.sin(e.animPhase) * 2;
      const flipX = e.x > this.width / 2;

      ctx.save();
      ctx.translate(Math.round(e.x), Math.round(e.y + bobY));
      ctx.scale(e.scaleX, e.scaleY);
      const visual = this.getEnemyVisualBounds(e);

      if (e.flying) {
        this.drawEnemyFlyingShadow(ctx, visual);
      }

      if (e.isBoss) {
        this.drawEnemyBossAura(ctx, visual, e.animPhase);
      }

      if (e.isElite && e.shieldActive) {
        this.drawEnemyArmorAura(ctx, visual, e.animPhase);
      }

      if (e.dashActiveTimer > 0) {
        this.drawEnemyDashTrail(ctx, e, visual);
      }

      if (e.enraged) {
        this.drawEnemyEnragedAura(ctx, visual, e.animPhase);
      }

      if (isLocked) {
        this.drawEnemyLockBrackets(ctx, visual, e.animPhase);
      }

      const isTakingHit = e.hitAnimTimer > 0;
      const drawSize = this.getEnemyDrawSize(e.kind, e.isElite, !!e.isBoss);
      if (e.isBossClone) {
        const cloneSize = 150;
        const cloneOffset = getSpriteAnchorOffset(
          cloneSize,
          cloneSize,
          ENEMY_VISUAL_PROFILES.boss_nightborne.centerX,
          ENEMY_VISUAL_PROFILES.boss_nightborne.centerY,
          flipX
        );
        const cloneFrame =
          Math.floor(this.elapsedSec * 12 + e.id) %
          Math.max(1, this.bossNightborneRunSprite.getFrameCount());
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = 'rgba(217, 70, 239, 0.55)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 32, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        this.bossNightborneRunSprite.drawFrameTinted(
          ctx,
          cloneFrame,
          cloneOffset.x,
          cloneOffset.y,
          cloneSize,
          cloneSize,
          '#d946ef',
          flipX,
          0.85
        );
      } else if (e.kind === 'boss_golem') {
        const isCharging = (e.bossBeamCharge ?? 0) > 0;
        const isFiring = (e.bossBeamFireTimer ?? 0) > 0;
        let animator = this.bossGolemIdleSprite;
        if (e.bossInvulnerable) {
          animator = this.bossGolemBlockSprite;
        } else if (isCharging || isFiring) {
          animator = this.bossGolemLaserCastSprite;
        } else if ((e.bossCastAnimTimer ?? 0) > 0) {
          switch (e.bossActionAnim) {
            case 'ranged':
              animator = this.bossGolemRangedSprite;
              break;
            case 'slam':
              animator = this.bossGolemSlamSprite;
              break;
            case 'laser_cast':
              animator = this.bossGolemLaserCastSprite;
              break;
            case 'armor_buff':
              animator = this.bossGolemArmorBuffSprite;
              break;
            default:
              animator = this.bossGolemIdleSprite;
          }
        } else if (e.enraged) {
          animator = this.bossGolemGlowingSprite;
        }

        const hover = Math.sin(e.animPhase * 0.66) * 4;
        const breath = 1 + Math.sin(e.animPhase * 0.92) * 0.025;
        ctx.save();
        ctx.translate(0, hover);
        if (e.enraged && !e.bossInvulnerable) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const runeAura = ctx.createRadialGradient(0, 0, 18, 0, 0, 142);
          runeAura.addColorStop(0, 'rgba(34, 211, 238, 0.2)');
          runeAura.addColorStop(0.55, 'rgba(244, 63, 94, 0.12)');
          runeAura.addColorStop(1, 'rgba(244, 63, 94, 0)');
          ctx.fillStyle = runeAura;
          ctx.beginPath();
          ctx.arc(0, 0, 142, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        ctx.scale(breath, breath);
        const offset = this.getWaveBossSpriteOffset('boss_golem', flipX);
        animator.draw(
          ctx,
          offset.x,
          offset.y,
          drawSize,
          drawSize,
          flipX,
          (c) => {
            c.fillStyle = isFlashing ? '#ffffff' : '#334155';
            c.fillRect(-46, -46, 92, 92);
            c.fillStyle = '#22d3ee';
            c.fillRect(-24, -18, 14, 8);
            c.fillRect(10, -18, 14, 8);
          },
          isFlashing
        );
        ctx.restore();

        if (e.bossInvulnerable) {
          this.drawBossGolemShield(ctx, visual);
        }
      } else if (isWaveBossKind(e.kind)) {
        const dimensions = this.getEnemyDrawDimensions(
          e.kind,
          e.isElite,
          true
        );
        const isCharging = (e.bossBeamCharge ?? 0) > 0;
        const isFiring = (e.bossBeamFireTimer ?? 0) > 0;
        let animator: SpriteAnimator = this.getWaveBossIdleAnimator(
          e.kind,
          e.enraged
        );
        if (e.bossInvulnerable) {
          animator = this.getWaveBossIntermissionAnimator(e.kind);
        } else if (isCharging || isFiring) {
          animator = this.getWaveBossSkillAnimator(e.kind, 'laser_cast');
        } else if ((e.bossCastAnimTimer ?? 0) > 0 && e.bossActionAnim) {
          animator = this.getWaveBossSkillAnimator(e.kind, e.bossActionAnim);
        }

        const defaultLeft = DEFAULT_FACING_LEFT.has(e.kind);
        const shouldFlip = defaultLeft ? e.x < this.width / 2 : flipX;
        const offset = this.getWaveBossSpriteOffset(e.kind, shouldFlip);
        const hover = Math.sin(e.animPhase * 0.7) * 3;
        const breath = 1 + Math.sin(e.animPhase * 0.86) * 0.02;

        ctx.save();
        ctx.translate(0, hover);
        ctx.scale(breath, breath);
        if (isTakingHit) {
          const hitAnimator = this.getEnemyAnimator(e.kind, true);
          const hitProg = Math.min(0.99, 1 - e.hitAnimTimer / 0.16);
          const hitFrame = Math.floor(hitProg * hitAnimator.getFrameCount());
          hitAnimator.drawFrame(
            ctx,
            hitFrame,
            offset.x,
            offset.y,
            dimensions.width,
            dimensions.height,
            shouldFlip,
            1,
            isFlashing
          );
        } else {
          animator.draw(
            ctx,
            offset.x,
            offset.y,
            dimensions.width,
            dimensions.height,
            shouldFlip,
            (c) => {
              c.fillStyle = isFlashing
                ? '#ffffff'
                : ENEMY_ACCENT_COLORS[e.kind];
              c.fillRect(
                -dimensions.width / 2,
                -dimensions.height / 2,
                dimensions.width,
                dimensions.height
              );
            },
            isFlashing
          );
        }
        ctx.restore();

        if (e.bossInvulnerable) {
          this.drawBossGolemShield(ctx, visual);
        }
      } else if (e.kind === 'boss_prism') {
        const isCharging = (e.bossBeamCharge ?? 0) > 0;
        const isFiring = (e.bossBeamFireTimer ?? 0) > 0;
        const isCasting = (e.bossCastAnimTimer ?? 0) > 0;
        const isEmpowering = isCharging || isFiring || isCasting;

        const hoverY =
          Math.sin(e.animPhase * 0.72) * 7 - (isEmpowering ? 6 : 0);
        const tilt = Math.max(-0.14, Math.min(0.14, e.vx * 0.0022));
        const breath = 1 + Math.sin(e.animPhase * 1.15) * 0.035;
        const empowerScale = isFiring ? 1.13 : isEmpowering ? 1.08 : 1;
        const tremorX = isCharging ? (Math.random() - 0.5) * 4.5 : 0;
        const tremorY = isCharging ? (Math.random() - 0.5) * 4.5 : 0;
        const recoilShift = isFiring ? -10 * ((e.bossBeamFireTimer ?? 0) / 0.62) : 0;
        const beamAng = e.bossBeamTargetAngle ?? 0;
        const offsetX = tremorX + Math.cos(beamAng) * recoilShift;
        const offsetY = hoverY + tremorY + Math.sin(beamAng) * recoilShift;

        // 背后旋转星渊法环（施法/蓄力/狂暴时加速并点亮）
        ctx.save();
        ctx.translate(offsetX, offsetY);
        ctx.globalCompositeOperation = 'lighter';
        const haloR = isEmpowering ? 96 : e.enraged ? 88 : 80;
        ctx.rotate(this.elapsedSec * (e.enraged ? 2.4 : isEmpowering ? 1.9 : 0.65));
        ctx.strokeStyle = e.enraged
          ? 'rgba(244, 63, 94, 0.72)'
          : isEmpowering
          ? 'rgba(253, 224, 71, 0.56)'
          : 'rgba(168, 85, 247, 0.34)';
        ctx.lineWidth = e.enraged || isEmpowering ? 2.6 : 1.5;
        ctx.setLineDash([14, 8]);
        ctx.beginPath();
        ctx.arc(0, 0, haloR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        // 4 枚环绕棱镜碎晶（施法/狂暴时扩张提速）
        ctx.save();
        ctx.translate(offsetX, offsetY);
        ctx.globalCompositeOperation = 'lighter';
        for (let s = 0; s < 4; s++) {
          const sa =
            this.elapsedSec * (e.enraged ? 3.4 : isEmpowering ? 2.6 : 1.15) +
            (s * Math.PI) / 2;
          const srX = isEmpowering || e.enraged ? 104 : 88;
          const srY = isEmpowering || e.enraged ? 58 : 46;
          const sx = Math.cos(sa) * srX;
          const sy = Math.sin(sa) * srY;
          ctx.fillStyle = e.enraged
            ? s % 2 === 0
              ? '#fb7185'
              : '#fde047'
            : s % 2 === 0
            ? '#fde047'
            : '#e879f9';
          ctx.beginPath();
          ctx.moveTo(sx, sy - 7);
          ctx.lineTo(sx + 5, sy);
          ctx.lineTo(sx, sy + 7);
          ctx.lineTo(sx - 5, sy);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();

        const baseImg =
          isEmpowering &&
          this.bossPrismCastImg.complete &&
          this.bossPrismCastImg.naturalWidth > 0
            ? this.bossPrismCastImg
            : this.bossPrismIdleImg;

        ctx.save();
        ctx.translate(offsetX, offsetY);
        ctx.rotate(tilt);
        ctx.scale(breath * empowerScale, breath * empowerScale);
        if (baseImg.complete && baseImg.naturalWidth > 0) {
          const drawImg = isFlashing
            ? getWhiteSilhouetteCanvas(baseImg) ?? baseImg
            : baseImg;
          ctx.drawImage(
            drawImg,
            Math.round(-drawSize / 2),
            Math.round(-drawSize / 2),
            drawSize,
            drawSize
          );
        } else {
          ctx.fillStyle = isFlashing ? '#ffffff' : '#c084fc';
          ctx.beginPath();
          ctx.arc(0, 0, e.radius, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      } else {
        let animator: SpriteAnimator;
        if (e.kind === 'boss_wizard') {
          const moving = Math.hypot(e.vx, e.vy) > 12;
          if (isTakingHit) animator = this.bossWizardHitSprite;
          else if ((e.bossCastAnimTimer ?? 0) > 0) animator = this.bossWizardAttackSprite;
          else if (moving || !e.hasEnteredArena) animator = this.bossWizardRunSprite;
          else animator = this.bossWizardIdleSprite;
        } else {
          animator = this.getEnemyAnimator(e.kind, isTakingHit);
        }
        // Kenji 与 Bandits 默认面朝左，其余魔物默认面朝右，统一面向中心玩家
        const defaultLeft = DEFAULT_FACING_LEFT.has(e.kind);
        const shouldFlip = defaultLeft ? e.x < this.width / 2 : flipX;
        const spriteOffsetY = this.getEnemySpriteOffsetY(e);

        if (isTakingHit && animator.isReady()) {
          const hitProg = Math.min(0.99, 1 - e.hitAnimTimer / 0.16);
          const hitFrame = Math.floor(hitProg * animator.getFrameCount());
          animator.drawFrame(
            ctx,
            hitFrame,
            0,
            spriteOffsetY,
            drawSize,
            drawSize,
            shouldFlip,
            1,
            isFlashing
          );
        } else {
          animator.draw(
            ctx,
            0,
            spriteOffsetY,
            drawSize,
            drawSize,
            shouldFlip,
            (c) => {
              if (isFlashing) {
                c.fillStyle = '#ffffff';
                c.fillRect(-e.radius, -e.radius, e.radius * 2, e.radius * 2);
                return;
              }

              if (e.isElite) {
                c.fillStyle = '#b91c1c';
                c.fillRect(-16, -14, 32, 28);
                c.fillStyle = '#fde047';
                c.fillRect(-12, -20, 6, 6);
                c.fillRect(6, -20, 6, 6);
              } else {
                c.fillStyle = '#e11d48';
                c.fillRect(-12, -12, 24, 24);
                c.fillStyle = '#4c0519';
                c.fillRect(-8, -8, 16, 16);
              }
            },
            isFlashing
          );
        }
      }

      // 冰霜冻结覆层：真实像素冰块贴图（fx_ice_block.png）半透明包裹敌人
      if (
        e.freezeTimer > 0 &&
        this.fxIceBlockImg.complete &&
        this.fxIceBlockImg.naturalWidth > 0
      ) {
        const hw = visual.halfW + 7;
        const hh = visual.halfH + 7;
        const icePoints: Array<[number, number]> = [
          [visual.cx - hw * 0.54, visual.cy - hh],
          [visual.cx + hw * 0.54, visual.cy - hh],
          [visual.cx + hw, visual.cy],
          [visual.cx + hw * 0.54, visual.cy + hh],
          [visual.cx - hw * 0.54, visual.cy + hh],
          [visual.cx - hw, visual.cy],
        ];
        ctx.save();
        ctx.beginPath();
        icePoints.forEach(([x, y], i) => {
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.closePath();
        ctx.clip();
        ctx.globalAlpha = 0.52;
        ctx.drawImage(
          this.fxIceBlockImg,
          visual.cx - hw,
          visual.cy - hh,
          hw * 2,
          hh * 2
        );
        ctx.restore();

        ctx.save();
        ctx.beginPath();
        icePoints.forEach(([x, y], i) => {
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.closePath();
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.42)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.restore();
      }

      if (e.isBoss && (e.bossStunTimer ?? 0) > 0) {
        ctx.save();
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.ellipse(0, -visual.halfH - 12, 22, 6, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.font =
          '800 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#fde047';
        ctx.fillText('💫 眩晕', 0, -visual.halfH - 25);
        ctx.restore();
      }

      ctx.restore();
    }
  }

  /** 绘制 Boss 蓄力大招（离子激光 / 暗影死光 / 虚空坍缩奇点，零滤镜/零阴影） */
  private drawBossPrismBeams(ctx: CanvasRenderingContext2D): void {
    const beamLen = Math.hypot(this.width, this.height);
    for (const boss of this.enemies) {
      if (!boss.alive || !boss.isBoss) continue;
      const style = boss.bossBeamStyle ?? 'bringer_void';
      const originX = boss.x;
      const originY = boss.y + 38;
      const ang =
        boss.bossBeamTargetAngle ??
        Math.atan2(this.height / 2 - originY, this.width / 2 - originX);

      // 虚空坍缩（暗夜魔剑士专属）：向内坍缩的奇点圆环 + 全场环形爆破
      if (style === 'night_nova') {
        if ((boss.bossBeamCharge ?? 0) > 0 && (boss.bossBeamChargeMax ?? 0) > 0) {
          const progress = Math.max(
            0,
            Math.min(
              1,
              1 - (boss.bossBeamCharge ?? 0) / (boss.bossBeamChargeMax ?? 1)
            )
          );
          const pulse = 0.8 + Math.sin(this.elapsedSec * 20) * 0.2;
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          for (let ring = 0; ring < 3; ring++) {
            const phase = (progress * 2.2 + ring / 3) % 1;
            const ringR = Math.max(16, (1 - phase) * 185);
            ctx.strokeStyle = `rgba(217, 70, 239, ${(0.25 + phase * 0.55) * pulse})`;
            ctx.lineWidth = 2 + phase * 2.4;
            ctx.beginPath();
            ctx.arc(boss.x, boss.y, ringR, 0, Math.PI * 2);
            ctx.stroke();
          }
          const coreR = 14 + progress * 22;
          const coreGrad = ctx.createRadialGradient(
            boss.x,
            boss.y,
            2,
            boss.x,
            boss.y,
            coreR * 2.1
          );
          coreGrad.addColorStop(0, 'rgba(15, 3, 28, 0.95)');
          coreGrad.addColorStop(0.5, 'rgba(217, 70, 239, 0.82)');
          coreGrad.addColorStop(1, 'rgba(217, 70, 239, 0)');
          ctx.fillStyle = coreGrad;
          ctx.beginPath();
          ctx.arc(boss.x, boss.y, coreR * 2.1, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.arc(
            boss.x,
            boss.y,
            34,
            -Math.PI / 2,
            -Math.PI / 2 + Math.PI * 2 * progress
          );
          ctx.stroke();
          ctx.restore();
        }
        if ((boss.bossBeamFireTimer ?? 0) > 0) {
          const alpha = Math.max(
            0,
            Math.min(1, (boss.bossBeamFireTimer ?? 0) / 0.62)
          );
          const progress = 1 - alpha;
          const radius = Math.hypot(this.width, this.height) * (0.1 + progress * 0.85);
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = `rgba(217, 70, 239, ${0.85 * alpha})`;
          ctx.lineWidth = 26 * alpha;
          ctx.beginPath();
          ctx.arc(boss.x, boss.y, radius, 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = `rgba(255, 255, 255, ${0.9 * alpha})`;
          ctx.lineWidth = 8 * alpha;
          ctx.beginPath();
          ctx.arc(boss.x, boss.y, radius, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
        continue;
      }

      const outerColor =
        style === 'golem_cyan'
          ? '34, 211, 238'
          : '168, 85, 247';
      const innerColor =
        style === 'golem_cyan'
          ? '165, 243, 252'
          : '244, 63, 94';
      const ringAccent = style === 'golem_cyan' ? '#fde047' : '#e879f9';

      // 1) 蓄力阶段：预警走廊 + 聚能脉冲核心 + 充能环
      if ((boss.bossBeamCharge ?? 0) > 0 && (boss.bossBeamChargeMax ?? 0) > 0) {
        const progress = Math.max(
          0,
          Math.min(1, 1 - (boss.bossBeamCharge ?? 0) / (boss.bossBeamChargeMax ?? 1))
        );
        const pulse = 0.78 + Math.sin(this.elapsedSec * 22) * 0.22;
        const endX = originX + Math.cos(ang) * beamLen;
        const endY = originY + Math.sin(ang) * beamLen;

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';

        ctx.strokeStyle = `rgba(${outerColor}, ${0.14 + progress * 0.28})`;
        ctx.lineWidth = Math.max(6, 30 * (1 - progress * 0.55));
        ctx.beginPath();
        ctx.moveTo(originX, originY);
        ctx.lineTo(endX, endY);
        ctx.stroke();

        ctx.strokeStyle = `rgba(255, 255, 255, ${(0.35 + progress * 0.55) * pulse})`;
        ctx.lineWidth = 1.5 + progress * 2.8;
        ctx.beginPath();
        ctx.moveTo(originX, originY);
        ctx.lineTo(endX, endY);
        ctx.stroke();

        const orbR = 10 + progress * 16;
        ctx.fillStyle = `rgba(${innerColor}, ${0.35 + progress * 0.45})`;
        ctx.beginPath();
        ctx.arc(originX, originY, orbR * 1.45, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(originX, originY, orbR * 0.65, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = ringAccent;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(
          originX,
          originY,
          26,
          -Math.PI / 2,
          -Math.PI / 2 + Math.PI * 2 * progress
        );
        ctx.stroke();
        ctx.restore();
      }

      // 2) 发射阶段：贯穿能量光束
      if ((boss.bossBeamFireTimer ?? 0) > 0) {
        const alpha = Math.max(0, Math.min(1, (boss.bossBeamFireTimer ?? 0) / 0.62));
        const endX = originX + Math.cos(ang) * beamLen;
        const endY = originY + Math.sin(ang) * beamLen;

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.lineCap = 'round';

        ctx.strokeStyle = `rgba(${outerColor}, ${0.44 * alpha})`;
        ctx.lineWidth = 54 * (0.65 + 0.35 * alpha);
        ctx.beginPath();
        ctx.moveTo(originX, originY);
        ctx.lineTo(endX, endY);
        ctx.stroke();

        ctx.strokeStyle = `rgba(${innerColor}, ${0.78 * alpha})`;
        ctx.lineWidth = 28 * (0.6 + 0.4 * alpha);
        ctx.beginPath();
        ctx.moveTo(originX, originY);
        ctx.lineTo(endX, endY);
        ctx.stroke();

        ctx.strokeStyle = `rgba(255, 255, 255, ${0.98 * alpha})`;
        ctx.lineWidth = 12 * alpha;
        ctx.beginPath();
        ctx.moveTo(originX, originY);
        ctx.lineTo(endX, endY);
        ctx.stroke();

        ctx.fillStyle = `rgba(255, 255, 255, ${0.95 * alpha})`;
        ctx.beginPath();
        ctx.arc(originX, originY, 26 * alpha, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  /** 获取当前致盲状态下的可视聚光半径（最后 0.85s 平滑散开恢复视野） */
  private getBlindVisionRadius(): number {
    if (this.blindTimer <= 0) return Infinity;
    const baseRadius = 195 + Math.sin(this.elapsedSec * 5.2) * 8;
    if (this.blindTimer < 0.85) {
      const recover = 1 - this.blindTimer / 0.85;
      const fullRadius = Math.hypot(this.width, this.height) * 0.72;
      return baseRadius + (fullRadius - baseRadius) * (recover * recover);
    }
    return baseRadius;
  }

  /** 渲染 Boss 星渊致盲视野受限效果（纯径向渐变暗影帷幕，零滤镜/零阴影） */
  private drawBlindOverlay(ctx: CanvasRenderingContext2D): void {
    const cx = this.width / 2;
    const cy = this.height / 2;
    const maxR = Math.hypot(this.width, this.height) * 0.75;

    if (this.blindTimer > 0) {
      const visionR = this.getBlindVisionRadius();
      const fadeAlpha =
        this.blindTimer < 0.85 ? Math.max(0, this.blindTimer / 0.85) : 1;

      ctx.save();
      const grad = ctx.createRadialGradient(
        cx,
        cy,
        Math.max(40, visionR * 0.52),
        cx,
        cy,
        Math.max(visionR * 1.48, visionR + 80)
      );
      grad.addColorStop(0, 'rgba(6, 4, 16, 0)');
      grad.addColorStop(0.62, `rgba(14, 6, 28, ${0.72 * fadeAlpha})`);
      grad.addColorStop(1, `rgba(5, 3, 12, ${0.95 * fadeAlpha})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, this.width, this.height);

      if (visionR < maxR * 0.85) {
        ctx.strokeStyle = `rgba(192, 132, 252, ${0.26 * fadeAlpha})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(cx, cy, visionR, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    if (this.blindFlashTimer > 0) {
      const flashAlpha = (this.blindFlashTimer / 0.34) * 0.55;
      ctx.save();
      ctx.fillStyle = `rgba(232, 121, 249, ${flashAlpha})`;
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.restore();
    }
  }

  /** 星渊水晶渲染：旋转青紫菱形 + 清晰圆形倒计时环，纯 Canvas 零滤镜/零阴影 */
  private drawBossCrystals(ctx: CanvasRenderingContext2D): void {
    for (const e of this.enemies) {
      if (!e.alive || !e.isBossCrystal) continue;
      const ratio = Math.max(
        0,
        Math.min(
          1,
          (e.crystalTimer ?? 0) / Math.max(0.01, e.crystalMaxTimer ?? 12)
        )
      );
      const pulse = 1 + Math.sin(this.elapsedSec * 4.6 + e.animPhase) * 0.07;
      const ringR = 31;

      ctx.save();
      ctx.translate(Math.round(e.x), Math.round(e.y));
      ctx.globalCompositeOperation = 'lighter';
      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 58);
      glow.addColorStop(0, 'rgba(165, 243, 252, 0.4)');
      glow.addColorStop(0.45, 'rgba(34, 211, 238, 0.2)');
      glow.addColorStop(0.78, 'rgba(168, 85, 247, 0.11)');
      glow.addColorStop(1, 'rgba(168, 85, 247, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, 58, 0, Math.PI * 2);
      ctx.fill();

      ctx.rotate(this.elapsedSec * 1.55 + e.animPhase * 0.4);
      const size = 20 * pulse;
      const fill = ctx.createLinearGradient(-size, -size, size, size);
      fill.addColorStop(0, '#a5f3fc');
      fill.addColorStop(0.38, '#22d3ee');
      fill.addColorStop(0.72, '#a855f7');
      fill.addColorStop(1, '#6d28d9');
      ctx.beginPath();
      ctx.moveTo(0, -size * 1.24);
      ctx.lineTo(size * 0.74, 0);
      ctx.lineTo(0, size * 1.24);
      ctx.lineTo(-size * 0.74, 0);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = 'rgba(240, 253, 255, 0.9)';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.globalAlpha = 0.5;
      ctx.strokeStyle = '#f0fdff';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, -size * 1.06);
      ctx.lineTo(0, size * 1.06);
      ctx.moveTo(-size * 0.62, 0);
      ctx.lineTo(size * 0.62, 0);
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.translate(Math.round(e.x), Math.round(e.y));
      ctx.strokeStyle = 'rgba(6, 16, 30, 0.88)';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(0, 0, ringR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = ratio <= 0.3 ? '#fb7185' : '#67e8f9';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, ringR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(216, 180, 254, 0.34)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, ringR + 4, 0, Math.PI * 2);
      ctx.stroke();

      ctx.font =
        '800 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = ratio <= 0.3 ? '#fecdd3' : '#cffafe';
      ctx.fillText(`${Math.ceil(e.crystalTimer ?? 0)}s`, 0, ringR + 12);
      ctx.restore();
    }
  }

  /** 死亡使者专属：暗影咒柱与连向 Boss 的充能能量连线 */
  private drawBossPillars(ctx: CanvasRenderingContext2D): void {
    for (const e of this.enemies) {
      if (!e.alive || !e.isBossPillar) continue;
      const ratio = Math.max(
        0,
        Math.min(
          1,
          (e.crystalTimer ?? 0) / Math.max(0.01, e.crystalMaxTimer ?? 10)
        )
      );
      const owner =
        e.crystalOwnerId !== undefined
          ? this.enemies.find((b) => b.alive && b.id === e.crystalOwnerId)
          : undefined;
      if (owner) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = 'rgba(168, 85, 247, 0.45)';
        ctx.lineWidth = 3;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(owner.x, owner.y);
        ctx.stroke();
        ctx.restore();
      }

      const ringR = 29;
      ctx.save();
      ctx.translate(Math.round(e.x), Math.round(e.y));
      ctx.globalCompositeOperation = 'lighter';
      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 48);
      glow.addColorStop(0, 'rgba(216, 180, 254, 0.42)');
      glow.addColorStop(0.6, 'rgba(126, 34, 206, 0.2)');
      glow.addColorStop(1, 'rgba(126, 34, 206, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, 48, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.translate(Math.round(e.x), Math.round(e.y));
      ctx.beginPath();
      ctx.moveTo(-10, 20);
      ctx.lineTo(-12, -12);
      ctx.lineTo(0, -24);
      ctx.lineTo(12, -12);
      ctx.lineTo(10, 20);
      ctx.closePath();
      ctx.fillStyle = '#3b0764';
      ctx.fill();
      ctx.strokeStyle = '#d8b4fe';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.fillStyle = '#e879f9';
      ctx.fillRect(-3, -8, 6, 18);

      ctx.strokeStyle = 'rgba(15, 7, 24, 0.9)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, ringR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = ratio <= 0.3 ? '#fb7185' : '#c084fc';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, ringR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
      ctx.stroke();

      ctx.font =
        '800 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = ratio <= 0.3 ? '#fecdd3' : '#e9d5ff';
      ctx.fillText(`${Math.ceil(e.crystalTimer ?? 0)}s`, 0, ringR + 12);
      ctx.restore();
    }
  }

  /** 亡灵处刑者专属：主角脚下倒计时处刑法阵与上方死印菱形 */
  private drawBossDeathMarks(ctx: CanvasRenderingContext2D): void {
    const cx = this.width / 2;
    const cy = this.height / 2;
    for (const e of this.enemies) {
      if (!e.alive || !e.isBossDeathMark) continue;
      const ratio = Math.max(
        0,
        Math.min(
          1,
          (e.crystalTimer ?? 0) / Math.max(0.01, e.crystalMaxTimer ?? 5)
        )
      );
      const pulse = 1 + Math.sin(this.elapsedSec * 10) * 0.04;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(this.elapsedSec * 1.4);
      ctx.strokeStyle = 'rgba(74, 222, 128, 0.72)';
      ctx.lineWidth = 2;
      ctx.setLineDash([12, 8]);
      ctx.beginPath();
      ctx.arc(0, 0, 56 * pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = ratio <= 0.35 ? '#f43f5e' : '#4ade80';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(0, 0, 44, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.translate(Math.round(e.x), Math.round(e.y));
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(12, 0);
      ctx.lineTo(0, 14);
      ctx.lineTo(-12, 0);
      ctx.closePath();
      ctx.fillStyle = ratio <= 0.35 ? '#f43f5e' : '#22c55e';
      ctx.fill();
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.font =
        '800 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = ratio <= 0.35 ? '#fecdd3' : '#bbf7d0';
      ctx.fillText(`${Math.ceil(e.crystalTimer ?? 0)}s`, 0, 24);
      ctx.restore();
    }
  }

  private drawBossMissiles(ctx: CanvasRenderingContext2D): void {
    const missiles = this.enemies.filter(
      (e) =>
        e.alive &&
        e.isBossProjectile &&
        !e.isBossBeamCore &&
        !e.isBossCrystal &&
        !e.isBossDeathMark &&
        !e.isBossPillar
    );
    if (missiles.length === 0) return;

    const armReady =
      this.bossGolemArmImg.complete && this.bossGolemArmImg.naturalWidth > 0;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const e of missiles) {
      const style = e.bossProjectileStyle ?? 'orb';
      const speed = Math.hypot(e.vx, e.vy) || 1;
      const nx = e.vx / speed;
      const ny = e.vy / speed;
      const px = -ny;
      const py = nx;
      const angle = Math.atan2(e.vy, e.vx);

      if (style === 'golem_arm') {
        for (let i = 0; i < 6; i++) {
          const t = i / 6;
          const dist = 12 + t * 38;
          ctx.globalAlpha = (1 - t) * 0.55;
          ctx.fillStyle = i % 2 === 0 ? '#22d3ee' : '#fde047';
          ctx.beginPath();
          ctx.arc(e.x - nx * dist, e.y - ny * dist, 4 - t * 2.4, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.save();
        ctx.globalAlpha = 1;
        ctx.translate(Math.round(e.x), Math.round(e.y));
        ctx.rotate(angle);
        if (armReady) {
          const frame = Math.floor(this.elapsedSec * 14 + e.id) % 6;
          const col = frame % 3;
          const row = Math.floor(frame / 3);
          ctx.drawImage(
            this.bossGolemArmImg,
            col * 100 + 58,
            row * 100 + 28,
            38,
            18,
            -28,
            -13,
            56,
            26
          );
        } else {
          ctx.fillStyle = '#22d3ee';
          ctx.fillRect(-16, -7, 32, 14);
        }
        ctx.restore();
        continue;
      }

      if (style === 'scythe') {
        for (let i = 0; i < 5; i++) {
          const t = i / 5;
          const dist = 8 + t * 34;
          ctx.globalAlpha = (1 - t) * 0.42;
          ctx.fillStyle = i % 2 === 0 ? '#4ade80' : '#f43f5e';
          ctx.beginPath();
          ctx.arc(e.x - nx * dist, e.y - ny * dist, 3.5 - t * 2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.save();
        ctx.globalAlpha = 1;
        ctx.translate(Math.round(e.x), Math.round(e.y));
        ctx.rotate(this.elapsedSec * 12 + e.animPhase);
        ctx.strokeStyle = '#4ade80';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, 0, 16, -0.7, Math.PI * 0.95);
        ctx.stroke();
        ctx.strokeStyle = '#fecdd3';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 13, -0.4, Math.PI * 0.85);
        ctx.stroke();
        ctx.fillStyle = '#22c55e';
        ctx.beginPath();
        ctx.arc(0, 0, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        continue;
      }

      if (style === 'night_blade') {
        for (let i = 0; i < 5; i++) {
          const t = i / 5;
          const dist = 10 + t * 36;
          ctx.globalAlpha = (1 - t) * 0.48;
          ctx.fillStyle = i % 2 === 0 ? '#d946ef' : '#ffffff';
          ctx.beginPath();
          ctx.arc(e.x - nx * dist, e.y - ny * dist, 3 - t * 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.save();
        ctx.globalAlpha = 1;
        ctx.translate(Math.round(e.x), Math.round(e.y));
        ctx.rotate(angle);
        ctx.strokeStyle = '#d946ef';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.arc(-6, 0, 16, -Math.PI * 0.45, Math.PI * 0.45);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(-5, 0, 15, -Math.PI * 0.36, Math.PI * 0.36);
        ctx.stroke();
        ctx.restore();
        continue;
      }

      const pulse = 1 + Math.sin(e.animPhase * 3.4) * 0.08;

      // 拖尾：由暗到亮的紫红能量碎屑与尾焰
      for (let i = 0; i < 7; i++) {
        const t = i / 7;
        const dist = 9 + t * 46;
        const sway = Math.sin(e.animPhase * 2.2 + i * 1.7) * (3 + t * 5);
        const tx = e.x - nx * dist + px * sway;
        const ty = e.y - ny * dist + py * sway;
        const size = Math.max(1.2, (7 - i) * 1.15);
        ctx.globalAlpha = (1 - t) * 0.46;
        ctx.fillStyle = i % 2 === 0 ? '#f43f5e' : '#a855f7';
        ctx.beginPath();
        ctx.arc(tx, ty, size, 0, Math.PI * 2);
        ctx.fill();
      }

      // 能量核心：多层径向渐变 + 旋转符文环
      const core = 15 * pulse;
      const glow = ctx.createRadialGradient(e.x, e.y, 1, e.x, e.y, core * 2.3);
      glow.addColorStop(0, 'rgba(255, 245, 250, 0.95)');
      glow.addColorStop(0.24, 'rgba(244, 63, 94, 0.9)');
      glow.addColorStop(0.6, 'rgba(168, 85, 247, 0.4)');
      glow.addColorStop(1, 'rgba(168, 85, 247, 0)');
      ctx.globalAlpha = 1;
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(e.x, e.y, core * 2.3, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(253, 224, 71, 0.7)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(e.x, e.y, core * 0.94, e.animPhase, e.animPhase + Math.PI * 1.25);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(232, 121, 249, 0.78)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(
        e.x,
        e.y,
        core * 1.28,
        -e.animPhase * 1.4,
        -e.animPhase * 1.4 + Math.PI * 0.8
      );
      ctx.stroke();

      // 三枚环绕火花
      for (let k = 0; k < 3; k++) {
        const ang = e.animPhase * 2.6 + (k * Math.PI * 2) / 3;
        const sx = e.x + Math.cos(ang) * core * 1.35;
        const sy = e.y + Math.sin(ang) * core * 1.35;
        ctx.fillStyle = k === 1 ? '#fde047' : '#f43f5e';
        ctx.globalAlpha = 0.8;
        ctx.beginPath();
        ctx.arc(sx, sy, 1.7, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  /**
   * 敌人头顶单词标签：
   * - 仅渲染已进入视野的敌人，通过多轮 AABB 碰撞排斥彻底消除单词重叠
   * - 锁定目标锚定不动且置顶放大高亮，被排开的标签自动绘制细引导线指向对应敌人
   */
  private drawEnemyWordTags(ctx: CanvasRenderingContext2D): void {
    const cx = this.width / 2;
    const cy = this.height / 2;
    const charWidth = ENEMY_TAG_CHAR_WIDTH;
    const padX = ENEMY_TAG_PAD_X;
    const wordH = ENEMY_TAG_WORD_H;
    const barGap = ENEMY_TAG_BAR_GAP;
    const barH = ENEMY_TAG_BAR_H;
    const enemyTagH = ENEMY_TAG_HEIGHT;
    const margin = 5;

    interface TagBox {
      enemy?: Enemy;
      prop?: ArenaProp;
      x: number;
      y: number;
      radius: number;
      word: string;
      typedIndex: number;
      isLocked: boolean;
      shielded: boolean;
      borderColor: string;
      dist: number;
      bx: number;
      by: number;
      origX: number;
      origY: number;
      boxW: number;
      wordH: number;
      boxH: number;
    }

    const tags: TagBox[] = [];
    for (const e of this.enemies) {
      if (!e.alive || !this.isEnemyVisible(e)) continue;
      if (e.isBoss && e.bossInvulnerable) continue;
      const isLocked = e.id === this.lockedEnemyId;
      const shielded = e.isElite && e.shieldActive;
      const boxW = Math.ceil(
        e.word.length * charWidth + padX * 2 + (shielded ? 11 : 0)
      );
      const origX = Math.round(e.x - boxW / 2);
      const tagLift = e.isBoss
        ? e.kind === 'boss_prism'
          ? ENEMY_TAG_OFFSET_Y + 58
          : ENEMY_TAG_OFFSET_Y + 34
        : e.isBossCrystal
        ? ENEMY_TAG_OFFSET_Y + 16
        : e.isBossPillar
        ? ENEMY_TAG_OFFSET_Y + 14
        : e.isBossDeathMark
        ? ENEMY_TAG_OFFSET_Y + 8
        : ENEMY_TAG_OFFSET_Y;
      const origY = Math.round(
        e.y - e.radius - tagLift
      );
      tags.push({
        enemy: e,
        x: e.x,
        y: e.y,
        radius: e.radius,
        word: e.word,
        typedIndex: e.typedIndex,
        isLocked,
        shielded,
        borderColor: isLocked
          ? '#38bdf8'
          : e.isBossCrystal
          ? '#22d3ee'
          : e.isBossDeathMark
          ? '#4ade80'
          : e.isBossPillar
          ? '#c084fc'
          : e.isBoss
          ? '#fde047'
          : e.isBossProjectile
          ? '#e879f9'
          : e.isElite
          ? '#fde047'
          : 'rgba(148, 163, 184, 0.55)',
        dist: Math.hypot(e.x - cx, e.y - cy),
        bx: origX,
        by: origY,
        origX,
        origY,
        boxW,
        wordH,
        boxH: enemyTagH + (e.isBoss ? BOSS_TAG_SKILL_EXTRA : 0),
      });
    }

    // 同步纳入战场互动机关词框，统一参与防重叠排斥！
    for (const p of this.props) {
      if (!p.alive) continue;
      const isLocked = p.id === this.lockedPropId;
      const boxW = Math.ceil(p.word.length * charWidth + padX * 2);
      const origX = Math.round(p.x - boxW / 2);
      const origY = Math.round(p.y - p.radius - 34);
      const propColor =
        p.kind === 'barrel'
          ? '#fb923c'
          : p.kind === 'frost_totem'
          ? '#7dd3fc'
          : '#fde047';
      tags.push({
        prop: p,
        x: p.x,
        y: p.y,
        radius: p.radius,
        word: p.word,
        typedIndex: p.typedIndex,
        isLocked,
        shielded: false,
        borderColor: propColor,
        dist: Math.hypot(p.x - cx, p.y - cy),
        bx: origX,
        by: origY,
        origX,
        origY,
        boxW,
        wordH,
        boxH: wordH,
      });
    }

    // 按优先级排序：锁定目标最优先锚定，其次按距玩家由近到远
    tags.sort((a, b) => {
      if (a.isLocked !== b.isLocked) return a.isLocked ? -1 : 1;
      return a.dist - b.dist;
    });

    // 4 轮 AABB 排斥求解，彻底消除同屏单词框重叠（Boss 战时避开顶部 Boss 总血条区域）
    const minY = this.wavePhase === 'boss_fight' ? 58 : 10;
    const maxY = this.height - 10;
    for (let iter = 0; iter < 4; iter++) {
      for (let i = 0; i < tags.length; i++) {
        for (let j = i + 1; j < tags.length; j++) {
          const a = tags[i];
          const b = tags[j];
          const overlapX =
            Math.min(a.bx + a.boxW + margin, b.bx + b.boxW + margin) -
            Math.max(a.bx, b.bx);
          const overlapY =
            Math.min(a.by + a.boxH + margin, b.by + b.boxH + margin) -
            Math.max(a.by, b.by);

          if (overlapX > 0 && overlapY > 0) {
            if (overlapY <= overlapX) {
              const dir = b.by >= a.by ? 1 : -1;
              if (a.isLocked) {
                b.by += dir * overlapY;
              } else {
                a.by -= dir * (overlapY * 0.45);
                b.by += dir * (overlapY * 0.55);
              }
            } else {
              const dir = b.bx >= a.bx ? 1 : -1;
              if (a.isLocked) {
                b.bx += dir * overlapX;
              } else {
                a.bx -= dir * (overlapX * 0.45);
                b.bx += dir * (overlapX * 0.55);
              }
            }
          }
        }
      }

      // 钳制在可视区域内
      for (const t of tags) {
        t.bx = Math.max(10, Math.min(this.width - t.boxW - 10, t.bx));
        t.by = Math.max(minY, Math.min(maxY - t.boxH, t.by));
      }
    }

    // 反转绘制顺序，确保锁定目标与近身敌人的单词永远处于最顶层
    const hasLock = this.lockedEnemyId !== null || this.lockedPropId !== null;
    ctx.save();
    ctx.font = '700 15px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';

    for (let idx = tags.length - 1; idx >= 0; idx--) {
      const t = tags[idx];
      const e = t.enemy;
      const bx = Math.round(t.bx);
      const by = Math.round(t.by);

      // 若标签因防重叠被推开，画一条极细引导线指明归属目标
      const shiftDist = Math.hypot(bx - t.origX, by - t.origY);
      if (shiftDist > 10) {
        ctx.save();
        ctx.strokeStyle = t.isLocked
          ? 'rgba(56, 189, 248, 0.55)'
          : 'rgba(148, 163, 184, 0.32)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(bx + t.boxW / 2, by + t.boxH);
        ctx.lineTo(t.x, t.y - t.radius);
        ctx.stroke();
        ctx.restore();
      }

      ctx.save();
      // 致盲期间压暗聚光视野外的非锁定单词框，强化视野受限紧张感
      let tagAlpha = hasLock && !t.isLocked ? 0.78 : 1;
      if (
        this.blindTimer > 0 &&
        !t.isLocked &&
        !e?.isBossBeamCore &&
        !e?.isBossDeathMark
      ) {
        const visionR = this.getBlindVisionRadius();
        if (t.dist > visionR) {
          const over = Math.min(1, (t.dist - visionR) / 95);
          const minAlpha = e?.isBossPillar ? 0.55 : 0.38;
          tagAlpha = Math.min(
            tagAlpha,
            Math.max(minAlpha, 1 - over * (1 - minAlpha))
          );
        }
      }
      ctx.globalAlpha = tagAlpha;

      ctx.save();
      // 低成本偏移底影，替代逐帧高斯模糊阴影。
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      this.roundRect(ctx, bx, by + 2, t.boxW, t.wordH, 6);
      ctx.fill();
      ctx.fillStyle = t.isLocked
        ? 'rgba(12, 22, 38, 0.98)'
        : 'rgba(9, 13, 22, 0.92)';
      this.roundRect(ctx, bx, by, t.boxW, t.wordH, 6);
      ctx.fill();
      ctx.restore();

      // 锁定 / 机关标签加一层低透明外缘柔光，再叠清晰描边。
      if (t.isLocked || t.prop) {
        ctx.save();
        ctx.strokeStyle = t.isLocked
          ? 'rgba(56, 189, 248, 0.24)'
          : `${t.borderColor}40`;
        ctx.lineWidth = 4;
        this.roundRect(ctx, bx, by, t.boxW, t.wordH, 6);
        ctx.stroke();
        ctx.restore();
      }

      ctx.strokeStyle = t.borderColor;
      ctx.lineWidth = t.isLocked || t.prop ? 2 : 1.2;
      this.roundRect(ctx, bx, by, t.boxW, t.wordH, 6);
      ctx.stroke();

      if (t.shielded) {
        this.drawArmorShieldIcon(ctx, bx + 5.5, by + t.wordH / 2);
      }

      // 逐字符着色渲染：已输入大幅压暗+细删除线、当前待敲高亮光标底块、未输入纯白
      let tx = bx + padX + (t.shielded ? 11 : 0);
      const ty = by + t.wordH / 2 + 0.5;
      for (let i = 0; i < t.word.length; i++) {
        const ch = t.word[i];
        if (ch === ' ') {
          const spaceState =
            i < t.typedIndex
              ? 'typed'
              : i === t.typedIndex
              ? t.isLocked
                ? 'locked'
                : 'current'
              : 'upcoming';
          this.drawSpaceMarker(ctx, tx, by, t.wordH, charWidth, spaceState);
          tx += charWidth;
          continue;
        }
        if (i < t.typedIndex) {
          ctx.fillStyle = '#475569';
          ctx.fillText(ch, tx, ty);
          ctx.fillStyle = 'rgba(74, 222, 128, 0.45)';
          ctx.fillRect(tx, Math.round(ty), charWidth - 1, 1);
        } else if (i === t.typedIndex) {
          if (t.isLocked) {
            ctx.fillStyle = '#fde047';
            this.roundRect(ctx, tx - 1, by + 3, charWidth + 1, t.wordH - 6, 3);
            ctx.fill();
            ctx.fillStyle = '#090d16';
            ctx.fillText(ch, tx, ty);
          } else {
            ctx.fillStyle = t.prop ? t.borderColor : '#38bdf8';
            ctx.fillText(ch, tx, ty);
            ctx.fillRect(tx, by + t.wordH - 4, charWidth - 1, 1.5);
          }
        } else {
          ctx.fillStyle = '#ffffff';
          ctx.fillText(ch, tx, ty);
        }
        tx += charWidth;
      }

      // Boss 在单词框上方显示多段血条格子
      if (e?.isBoss && e.bossPhasesTotal && e.bossPhasesRemaining) {
        const segGap = 3;
        const segW = Math.max(
          10,
          Math.floor((t.boxW - segGap * (e.bossPhasesTotal - 1)) / e.bossPhasesTotal)
        );
        for (let s = 0; s < e.bossPhasesTotal; s++) {
          ctx.fillStyle = s < e.bossPhasesRemaining ? '#f43f5e' : '#334155';
          ctx.fillRect(bx + s * (segW + segGap), by - 7, segW, 4);
        }
      }

      // 敌人常驻血条：每敲对一个字母扣一格，剩余血量与单词进度严格一致
      if (e) {
        const barX = bx + 2;
        const barY = by + t.wordH + barGap;
        const barW = t.boxW - 4;
        const remainingRatio = Math.max(
          0,
          (e.word.length - e.typedIndex) / e.word.length
        );
        const fillW = Math.max(
          remainingRatio > 0 ? 2 : 0,
          Math.round(barW * remainingRatio)
        );
        const lowHp = remainingRatio <= 0.34;

        ctx.fillStyle = 'rgba(34, 8, 13, 0.96)';
        this.roundRect(ctx, barX, barY, barW, barH, 2.5);
        ctx.fill();

        if (fillW > 0) {
          ctx.fillStyle = lowHp ? '#fda4af' : '#ef4444';
          this.roundRect(ctx, barX, barY, fillW, barH, Math.min(2.5, fillW / 2));
          ctx.fill();
          ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
          ctx.fillRect(barX + 1, barY + 1, Math.max(0, fillW - 2), 1);
        }

        if (e.flashTimer > 0 && fillW < barW) {
          const damageW = Math.min(barW - fillW, Math.ceil(barW / e.word.length));
          ctx.fillStyle = 'rgba(248, 250, 252, 0.8)';
          ctx.fillRect(barX + fillW, barY, damageW, barH);
        }

        ctx.strokeStyle = lowHp
          ? 'rgba(254, 205, 211, 0.92)'
          : 'rgba(248, 113, 113, 0.62)';
        ctx.lineWidth = 1;
        this.roundRect(ctx, barX - 0.5, barY - 0.5, barW + 1, barH + 1, 3);
        ctx.stroke();

        // Boss 技能充能条：紧贴红色 HP 条下方，从左向右充满后交替施放双技能。
        if (e.isBoss && e.bossSkillCooldown !== undefined) {
          const cdMax = e.bossSkillCooldownMax ?? BOSS_SKILL_COOLDOWN_MAX;
          const cdRatio = Math.max(
            0,
            Math.min(1, (e.bossSkillCooldown ?? cdMax) / cdMax)
          );
          const chargeRatio = 1 - cdRatio;
          const skillBarX = barX;
          const skillBarY = barY + barH + BOSS_SKILL_BAR_GAP;
          const skillBarW = barW;
          const flashing = (e.bossSkillCdFlashTimer ?? 0) > 0;

          ctx.fillStyle = 'rgba(30, 15, 48, 0.96)';
          ctx.fillRect(skillBarX, skillBarY, skillBarW, BOSS_SKILL_BAR_H);
          if (chargeRatio > 0) {
            ctx.fillStyle = flashing
              ? Math.floor(this.elapsedSec * 14) % 2 === 0
                ? '#fde047'
                : '#f43f5e'
              : '#a855f7';
            ctx.fillRect(
              skillBarX,
              skillBarY,
              Math.max(1, Math.round(skillBarW * chargeRatio)),
              BOSS_SKILL_BAR_H
            );
          }
          ctx.strokeStyle = flashing
            ? 'rgba(253, 224, 71, 0.95)'
            : 'rgba(168, 85, 247, 0.55)';
          ctx.lineWidth = 1;
          ctx.strokeRect(
            skillBarX - 0.5,
            skillBarY - 0.5,
            skillBarW + 1,
            BOSS_SKILL_BAR_H + 1
          );
        }
      }

      ctx.restore();
    }

    ctx.restore();
  }

  /** Boss 战顶部压迫感大血条 + 四周星渊氛围暗角（纯 Canvas，零滤镜/零阴影） */
  private drawBossFightBannerAndAtmosphere(ctx: CanvasRenderingContext2D): void {
    const boss = this.enemies.find((e) => e.alive && e.isBoss);
    if (!boss) return;

    const w = this.width;
    const h = this.height;
    const enraged = boss.enraged;

    // 1. 战场边缘星渊/猩红压迫暗角
    ctx.save();
    const edgeGrad = ctx.createRadialGradient(
      w / 2,
      h / 2,
      Math.min(w, h) * 0.34,
      w / 2,
      h / 2,
      Math.max(w, h) * 0.72
    );
    edgeGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
    edgeGrad.addColorStop(
      1,
      enraged ? 'rgba(136, 19, 55, 0.34)' : 'rgba(46, 16, 101, 0.26)'
    );
    ctx.fillStyle = edgeGrad;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();

    // 2. 顶部居中魂系 Boss 总血条 + 下招技能预告充能条
    const phasesTotal = Math.max(1, boss.bossPhasesTotal ?? 5);
    const phasesRem = Math.max(1, boss.bossPhasesRemaining ?? 1);
    const curPhaseRatio = Math.max(
      0,
      (boss.word.length - boss.typedIndex) / Math.max(1, boss.word.length)
    );
    const totalHpRatio = Math.max(
      0,
      Math.min(1, (phasesRem - 1 + curPhaseRatio) / phasesTotal)
    );
    const bossKind = getWaveBossKind(this.wave);
    const bossName = getWaveBossName(bossKind);
    const titleText = boss.bossInvulnerable
      ? `🛡️ ${bossName} · 转阶段 · 击碎星渊水晶!`
      : enraged
      ? `🔥 ${bossName} · P2 狂暴`
      : `✦ ${bossName} · WAVE ${this.wave}`;

    const chargeLabelMap: Record<BossBeamStyle, string> = {
      golem_cyan: '⚡ 离子激光蓄力中',
      bringer_void: '☠️ 暗影死光蓄力中',
      night_nova: '🟣 虚空坍缩蓄力中',
    };
    const nextSkillLabel = boss.bossInvulnerable
      ? '击碎星渊水晶破盾!'
      : (boss.bossStunTimer ?? 0) > 0
      ? '💫 破招眩晕中!'
      : (boss.bossBeamCharge ?? 0) > 0
      ? chargeLabelMap[boss.bossBeamStyle ?? 'bringer_void']
      : getBossNextSkillPreview(bossKind, boss.bossSkillStep ?? 0, enraged);

    const barW = Math.min(420, Math.max(240, Math.round(w * 0.52)));
    const barX = Math.round((w - barW) / 2);
    const barY = 26;
    const barH = 10;

    ctx.save();
    ctx.font = '800 12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.textBaseline = 'bottom';
    ctx.textAlign = 'left';
    ctx.fillStyle = boss.bossInvulnerable
      ? '#a5f3fc'
      : enraged
      ? '#fda4af'
      : '#fde047';
    ctx.fillText(titleText, barX, barY - 4);

    ctx.textAlign = 'right';
    ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.fillStyle = boss.bossInvulnerable
      ? '#67e8f9'
      : (boss.bossBeamCharge ?? 0) > 0
      ? '#fde047'
      : '#d8b4fe';
    ctx.fillText(nextSkillLabel, barX + barW, barY - 4);

    // 血条底槽
    ctx.fillStyle = 'rgba(15, 7, 24, 0.88)';
    this.roundRect(ctx, barX - 2, barY - 2, barW + 4, barH + 4, 4);
    ctx.fill();

    // 血条填充
    const fillW = Math.round(barW * totalHpRatio);
    if (fillW > 0) {
      ctx.fillStyle = boss.bossInvulnerable
        ? '#22d3ee'
        : enraged
        ? '#f43f5e'
        : '#e11d48';
      this.roundRect(ctx, barX, barY, fillW, barH, 3);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
      ctx.fillRect(barX + 1, barY + 1, Math.max(0, fillW - 2), 2);
    }

    // 阶段分割刻度线
    ctx.fillStyle = 'rgba(15, 7, 24, 0.85)';
    for (let s = 1; s < phasesTotal; s++) {
      const sx = Math.round(barX + (barW * s) / phasesTotal);
      ctx.fillRect(sx, barY, 2, barH);
    }

    // 外框描边
    ctx.strokeStyle = enraged
      ? 'rgba(251, 113, 133, 0.92)'
      : 'rgba(253, 224, 71, 0.72)';
    ctx.lineWidth = 1.4;
    this.roundRect(ctx, barX - 2, barY - 2, barW + 4, barH + 4, 4);
    ctx.stroke();

    // 下方紧凑技能充能细条
    if (boss.bossSkillCooldownMax && boss.bossSkillCooldown !== undefined) {
      const cdY = barY + barH + 5;
      const cdH = 4;
      const chargeRatio =
        (boss.bossBeamCharge ?? 0) > 0 && (boss.bossBeamChargeMax ?? 0) > 0
          ? 1 - (boss.bossBeamCharge ?? 0) / (boss.bossBeamChargeMax ?? 1)
          : Math.max(
              0,
              Math.min(1, 1 - boss.bossSkillCooldown / boss.bossSkillCooldownMax)
            );
      ctx.fillStyle = 'rgba(15, 7, 24, 0.8)';
      this.roundRect(ctx, barX, cdY, barW, cdH, 2);
      ctx.fill();
      const cdW = Math.round(barW * chargeRatio);
      if (cdW > 0) {
        const flashing = (boss.bossSkillCdFlashTimer ?? 0) > 0;
        ctx.fillStyle = flashing
          ? '#fde047'
          : (boss.bossBeamCharge ?? 0) > 0
          ? '#fb7185'
          : '#c084fc';
        this.roundRect(ctx, barX, cdY, cdW, cdH, 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  /** 用极简居中圆点（·）表示空格：未敲浅灰、已敲淡绿、待敲高亮金/青色。 */
  private drawSpaceMarker(
    ctx: CanvasRenderingContext2D,
    x: number,
    boxY: number,
    boxH: number,
    charWidth: number,
    state: 'typed' | 'current' | 'locked' | 'upcoming'
  ): void {
    const centerX = x + charWidth / 2;
    const centerY = boxY + boxH / 2 + 0.5;

    if (state === 'locked') {
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(centerX, centerY, 2.6, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    if (state === 'current') {
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(centerX, centerY, 2.3, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    ctx.fillStyle =
      state === 'typed'
        ? 'rgba(74, 222, 128, 0.45)'
        : 'rgba(148, 163, 184, 0.6)';
    ctx.beginPath();
    ctx.arc(centerX, centerY, state === 'typed' ? 1.6 : 2.0, 0, Math.PI * 2);
    ctx.fill();
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
}
