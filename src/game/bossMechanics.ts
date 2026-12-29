/**
 * Boss 分裂技能 / 多词短语 / 空格路由的纯逻辑。
 * 不依赖 DOM、Canvas 或引擎单例，便于用 node --test 直接验证。
 */

/** 无尽波次轮换出现的 4 位巨型 Boss */
export type WaveBossKind =
  | 'boss_golem'
  | 'boss_executioner'
  | 'boss_bringer'
  | 'boss_nightborne';

/** 严格按 1→石魔、2→亡灵处刑者、3→死亡使者、4→暗夜魔剑士循环 */
export const WAVE_BOSS_ROTATION: readonly WaveBossKind[] = [
  'boss_golem',
  'boss_executioner',
  'boss_bringer',
  'boss_nightborne',
];

export function getWaveBossKind(wave: number): WaveBossKind {
  const safeWave = Math.max(1, Math.floor(wave) || 1);
  return WAVE_BOSS_ROTATION[(safeWave - 1) % WAVE_BOSS_ROTATION.length];
}

const WAVE_BOSS_NAMES: Record<WaveBossKind, string> = {
  boss_golem: '远古机甲石魔',
  boss_executioner: '亡灵处刑者',
  boss_bringer: '死亡使者',
  boss_nightborne: '暗夜魔剑士',
};

export function getWaveBossName(kind: WaveBossKind): string {
  return WAVE_BOSS_NAMES[kind];
}

/** Boss 技能完整冷却（秒） */
export const BOSS_SKILL_COOLDOWN_MAX = 10.5;
/** Boss 刚刷出时的初始技能冷却（秒） */
export const BOSS_SKILL_INITIAL_COOLDOWN = 5.2;
/** 每次打错减少的 Boss 技能冷却（秒） */
export const BOSS_MISTAKE_CD_PENALTY = 1.0;
/** 减 CD / 施放后的短促高亮时长（秒） */
export const BOSS_SKILL_FLASH_DURATION = 0.35;
/** 同屏 Boss 分裂小怪存活上限 */
export const BOSS_MINION_CAP = 4;
/** 单次分裂最多召唤的小怪数量 */
export const BOSS_SPLIT_COUNT = 2;
/** 冰冻时 Boss 技能冷却推进倍率 */
export const BOSS_SKILL_FROZEN_TICK_SCALE = 0.42;
/** P2 狂暴阶段 Boss 技能冷却推进倍率 */
export const BOSS_ENRAGED_CD_TICK_SCALE = 1.18;
/** Boss 召唤物 / 飞弹登场速度缓冲时长（秒） */
export const BOSS_SPAWN_GRACE_SEC = 1.1;
/** 登场缓冲期间移速倍率 */
export const BOSS_SPAWN_GRACE_SPEED_SCALE = 0.45;
/** 半血转阶段星渊水晶数量 */
export const BOSS_CRYSTAL_COUNT = 3;
/** 星渊水晶单词最小长度 */
export const BOSS_CRYSTAL_WORD_MIN_LEN = 4;
/** 星渊水晶单词最大长度 */
export const BOSS_CRYSTAL_WORD_MAX_LEN = 5;
/** 转阶段初始骚扰飞弹冷却（秒） */
export const BOSS_INTERMISSION_INITIAL_HARASS_CD = 4.2;
/** P2 狂暴破盾后初始技能冷却（秒） */
export const BOSS_P2_INITIAL_SKILL_CD = 3.8;

export interface BossPhraseOptions {
  /** 当前已解锁词库（通常来自 KeybrEngine） */
  words: readonly string[];
  /** 当前已解锁字母 */
  unlockedLetters: readonly string[];
  /** 首词需要避开的首字母（同屏唯一） */
  excludeInitials?: ReadonlySet<string>;
  /** 尽量包含的薄弱键 */
  weakestKey?: string | null;
  /** 可注入随机源，便于测试确定性 */
  random?: () => number;
}

export interface ThreeLetterWordOptions {
  words: readonly string[];
  unlockedLetters: readonly string[];
  excludeInitials?: ReadonlySet<string>;
  random?: () => number;
}

export interface ShortMissileWordOptions {
  words: readonly string[];
  unlockedLetters: readonly string[];
  excludeInitials?: ReadonlySet<string>;
  random?: () => number;
}

export interface WaveConfig {
  /** 本波需要刷出的非 Boss 小怪总数 */
  quota: number;
  /** 本波 Boss 的多段词缀数量 */
  bossPhases: number;
  /** Boss 技能完整冷却（秒） */
  bossSkillCooldownMax: number;
  /** Boss 刚登场时的初始技能冷却（秒） */
  bossSkillInitialCooldown: number;
  /** 单次暗影飞弹技能发射的飞弹数量 */
  missileCount: number;
  /** 转阶段星渊水晶自爆倒计时（秒） */
  crystalDuration: number;
  /** 转阶段骚扰飞弹间隔（秒） */
  harassInterval: number;
  /** 虚空光束蓄力时长（秒） */
  beamChargeDuration: number;
  /** 星渊致盲持续时长（秒） */
  blindDuration: number;
}

export type SpacebarAction = 'jam' | 'space' | 'emp';

export interface SpacebarRouteInput {
  /** 当前是否处于卡壳惩罚 */
  jamActive: boolean;
  /** 当前锁定目标（怪物或机关）的下一个字符是否为空格 */
  lockedExpectsSpace: boolean;
  /** 当前是否锁定任意目标 */
  hasLock: boolean;
  /** 未锁定时，场上是否有可见存活敌人正等待空格 */
  visibleEnemyExpectsSpace: boolean;
}

export interface BossSkillTickResult {
  cooldown: number;
  cast: boolean;
}

/**
 * 将 [0, 4) 的巡航进度映射到矩形最外圈，顺时针依次经过上、右、下、左四条边。
 * 超出范围时自动规范化（支持负数与 4 的整数倍）。
 */
export function getPerimeterPoint(
  t: number,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number
): { x: number; y: number } {
  const wrapped = ((t % 4) + 4) % 4;
  const edgeProgress = wrapped % 1;
  const width = maxX - minX;
  const height = maxY - minY;

  if (wrapped < 1) {
    return { x: minX + width * edgeProgress, y: minY };
  }
  if (wrapped < 2) {
    return { x: maxX, y: minY + height * edgeProgress };
  }
  if (wrapped < 3) {
    return { x: maxX - width * edgeProgress, y: maxY };
  }
  return { x: minX, y: maxY - height * edgeProgress };
}

function normalizeWord(word: string): string {
  return word.toLowerCase().replace(/[^a-z]/g, '');
}

function pickRandom<T>(items: readonly T[], random: () => number): T {
  return items[Math.min(items.length - 1, Math.floor(random() * items.length))];
}

function synthWord(
  length: number,
  unlockedLetters: readonly string[],
  firstLetter: string | undefined,
  includeLetter: string | null
): string {
  const letters =
    unlockedLetters.length > 0 ? unlockedLetters.map((l) => l.toLowerCase()) : ['e'];
  const chars: string[] = [];
  if (firstLetter) chars.push(firstLetter);
  if (includeLetter && !chars.includes(includeLetter)) chars.push(includeLetter);
  while (chars.length < length) {
    chars.push(letters[chars.length % letters.length]);
  }
  return chars.slice(0, length).join('');
}

/**
 * 植物大战僵尸式无尽波次配置（纯函数，便于单测）。
 * quota 封顶 34，保证中后期波次依然紧凑；Boss 阶段与技能压力随波次渐强。
 */
export function getWaveConfig(wave: number): WaveConfig {
  const safeWave = Math.max(1, Math.floor(wave) || 1);
  return {
    quota: Math.min(34, 10 + (safeWave - 1) * 4),
    bossPhases: Math.min(6, 4 + Math.floor((safeWave - 1) / 2)),
    bossSkillCooldownMax: Math.max(
      6.8,
      Number((BOSS_SKILL_COOLDOWN_MAX - (safeWave - 1) * 0.55).toFixed(2))
    ),
    bossSkillInitialCooldown: Math.max(
      3.4,
      Number((BOSS_SKILL_INITIAL_COOLDOWN - (safeWave - 1) * 0.3).toFixed(2))
    ),
    missileCount: Math.min(3, 2 + Math.floor((safeWave - 1) / 3)),
    crystalDuration: Math.max(
      9.0,
      Number((12.0 - (safeWave - 1) * 0.45).toFixed(2))
    ),
    harassInterval: Math.max(
      3.6,
      Number((4.8 - (safeWave - 1) * 0.15).toFixed(2))
    ),
    beamChargeDuration: Math.max(
      3.8,
      Number((5.2 - (safeWave - 1) * 0.22).toFixed(2))
    ),
    blindDuration: Math.min(
      4.5,
      Number((3.4 + (safeWave - 1) * 0.18).toFixed(2))
    ),
  };
}

/**
 * 生成 Boss 阶段词：2~3 个已解锁单词以单个空格连接，总长 7~14。
 * 首词避开 excludeInitials；有可用词时至少一词包含 weakestKey。
 */
export function buildBossPhrase(options: BossPhraseOptions): string {
  const random = options.random ?? Math.random;
  const unlocked = new Set(options.unlockedLetters.map((l) => l.toLowerCase()));
  const excluded = new Set(
    Array.from(options.excludeInitials ?? [], (l) => l.toLowerCase())
  );
  const weakestKey = options.weakestKey?.toLowerCase() ?? '';

  const dict = Array.from(
    new Set(
      options.words
        .map(normalizeWord)
        .filter(
          (word) =>
            word.length >= 3 &&
            word.length <= 5 &&
            Array.from(word).every((ch) => unlocked.has(ch))
        )
    )
  );

  const firstPool = dict.filter((word) => !excluded.has(word[0]));

  for (let attempt = 0; attempt < 48; attempt++) {
    const wantThree = attempt < 24 ? random() < 0.5 : attempt % 2 === 1;
    const count = wantThree ? 3 : 2;
    const maxLen = wantThree ? 4 : 5;
    const chosen: string[] = [];
    let total = 0;
    let hasWeakest = weakestKey === '';

    for (let i = 0; i < count; i++) {
      const isFirst = i === 0;
      const remaining = count - i - 1;
      const pool = dict.filter(
        (word) =>
          word.length >= 3 &&
          word.length <= maxLen &&
          (!isFirst || !excluded.has(word[0]))
      );

      let candidates = pool.filter((word) => {
        const separator = i > 0 ? 1 : 0;
        const nextTotal = total + separator + word.length;
        const minProjected = nextTotal + remaining * (1 + 3);
        return nextTotal <= 14 && minProjected <= 14;
      });

      if (!hasWeakest && weakestKey) {
        const focused = candidates.filter((word) => word.includes(weakestKey));
        if (focused.length > 0) candidates = focused;
      }

      if (candidates.length === 0) break;

      const word = pickRandom(candidates, random);
      chosen.push(word);
      total += (i > 0 ? 1 : 0) + word.length;
      hasWeakest = hasWeakest || (weakestKey ? word.includes(weakestKey) : true);
    }

    if (chosen.length === count && total >= 7 && total <= 14 && hasWeakest) {
      return chosen.join(' ');
    }
  }

  // 词典无法组成合规短语时，用已解锁字母合成两个 3 字母词。
  const allowedFirst =
    options.unlockedLetters.find((l) => !excluded.has(l.toLowerCase())) ??
    options.unlockedLetters[0];
  const fallbackFirst = firstPool[0] ?? synthWord(3, options.unlockedLetters, allowedFirst, null);
  const weakLetter =
    weakestKey && unlocked.has(weakestKey) ? weakestKey : null;
  const fallbackSecond = synthWord(3, options.unlockedLetters, undefined, weakLetter);
  return `${fallbackFirst} ${fallbackSecond}`;
}

/**
 * 严格挑选 3 字母小怪词，且首字母不在 excludeInitials。
 * 词库无可用项时用已解锁字母合成；所有已解锁首字母都占用时返回 null。
 */
export function pickThreeLetterWord(
  options: ThreeLetterWordOptions
): string | null {
  const random = options.random ?? Math.random;
  const unlocked = new Set(options.unlockedLetters.map((l) => l.toLowerCase()));
  const excluded = new Set(
    Array.from(options.excludeInitials ?? [], (l) => l.toLowerCase())
  );

  const pool = Array.from(
    new Set(
      options.words
        .map(normalizeWord)
        .filter(
          (word) =>
            word.length === 3 &&
            Array.from(word).every((ch) => unlocked.has(ch)) &&
            !excluded.has(word[0])
        )
    )
  );
  if (pool.length > 0) {
    return pickRandom(pool, random);
  }

  const letters = options.unlockedLetters.map((l) => l.toLowerCase());
  const first = letters.find((letter) => !excluded.has(letter));
  if (!first) return null;

  const rest = letters.filter((letter) => letter !== first);
  const second = rest[0] ?? first;
  const third = rest[1] ?? rest[0] ?? first;
  return `${first}${second}${third}`;
}

/**
 * 暗影飞弹短词：严格 2~3 字母、全部来自已解锁字母，且首字母避开同屏占用。
 * 词库无可用项时用已解锁字母合成；所有可用首字母都被占用时返回 null。
 */
export function pickShortMissileWord(
  options: ShortMissileWordOptions
): string | null {
  const random = options.random ?? Math.random;
  const unlocked = new Set(options.unlockedLetters.map((l) => l.toLowerCase()));
  const excluded = new Set(
    Array.from(options.excludeInitials ?? [], (l) => l.toLowerCase())
  );

  const pool = Array.from(
    new Set(
      options.words
        .map(normalizeWord)
        .filter(
          (word) =>
            word.length >= 2 &&
            word.length <= 3 &&
            Array.from(word).every((ch) => unlocked.has(ch)) &&
            !excluded.has(word[0])
        )
    )
  );
  if (pool.length > 0) {
    return pickRandom(pool, random);
  }

  const letters = options.unlockedLetters.map((l) => l.toLowerCase());
  const first = letters.find((letter) => !excluded.has(letter));
  if (!first) return null;

  const rest = letters.filter((letter) => letter !== first);
  const second = rest[0] ?? first;
  const wantThree = rest.length >= 2 && random() < 0.5;
  if (!wantThree) return `${first}${second}`;
  const third = rest[1] ?? second;
  return `${first}${second}${third}`;
}

/** 打错惩罚：扣减 Boss 剩余技能 CD，最低钳制到 0。 */
export function applyBossSkillMistakePenalty(
  cooldown: number,
  penalty = BOSS_MISTAKE_CD_PENALTY
): number {
  return Math.max(0, cooldown - penalty);
}

/**
 * 推进 Boss 技能冷却；归零时返回 cast=true 并把冷却重置为满 CD。
 * 冰冻状态下按 BOSS_SKILL_FROZEN_TICK_SCALE 倍速推进。
 */
export function tickBossSkillCooldown(
  cooldown: number,
  maxCooldown: number,
  dt: number,
  frozen: boolean
): BossSkillTickResult {
  const scale = frozen ? BOSS_SKILL_FROZEN_TICK_SCALE : 1;
  const next = Math.max(0, cooldown - dt * scale);
  if (next <= 0) {
    return { cooldown: maxCooldown, cast: true };
  }
  return { cooldown: next, cast: false };
}

/**
 * 空格键优先级：卡壳 > 当前目标等待空格 > 未锁定时重新锁定等待空格的敌人 > EMP。
 */
export function resolveSpacebarAction(input: SpacebarRouteInput): SpacebarAction {
  if (input.lockedExpectsSpace) {
    return input.jamActive ? 'jam' : 'space';
  }
  if (!input.hasLock && input.visibleEnemyExpectsSpace) {
    return input.jamActive ? 'jam' : 'space';
  }
  return 'emp';
}
