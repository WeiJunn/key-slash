import {
  LETTER_UNLOCK_ORDER,
  type KeybrProfile,
  type KeyStat,
  type Letter,
  type WordListMode,
} from './types';

const STORAGE_KEY = 'keyslash_keybr_profile_v1';
const ARCADE_RECORD_KEY = 'keyslash_arcade_record_v1';
const CURRENT_VERSION = 1;

export interface ArcadeRecord {
  bestWave: number;
  bestKills: number;
  bestBossKills: number;
}

/** 读取街机无尽模式历史最高纪录 */
export function loadArcadeRecord(): ArcadeRecord {
  try {
    if (typeof window === 'undefined') {
      return { bestWave: 0, bestKills: 0, bestBossKills: 0 };
    }
    const raw = window.localStorage.getItem(ARCADE_RECORD_KEY);
    if (!raw) {
      return { bestWave: 0, bestKills: 0, bestBossKills: 0 };
    }
    const parsed = JSON.parse(raw) as Partial<ArcadeRecord>;
    return {
      bestWave: Math.max(0, Number(parsed?.bestWave) || 0),
      bestKills: Math.max(0, Number(parsed?.bestKills) || 0),
      bestBossKills: Math.max(0, Number(parsed?.bestBossKills) || 0),
    };
  } catch {
    return { bestWave: 0, bestKills: 0, bestBossKills: 0 };
  }
}

/** 更新并持久化街机历史最高纪录 */
export function updateArcadeRecord(
  wave: number,
  kills: number,
  bossKills: number
): { record: ArcadeRecord; isNewRecord: boolean } {
  const prev = loadArcadeRecord();
  const safeWave = Math.max(0, Math.floor(wave) || 0);
  const safeKills = Math.max(0, Math.floor(kills) || 0);
  const safeBossKills = Math.max(0, Math.floor(bossKills) || 0);
  const isNewRecord =
    safeKills > 0 &&
    (safeWave > prev.bestWave ||
      (safeWave === prev.bestWave && safeKills > prev.bestKills));
  const record: ArcadeRecord = {
    bestWave: Math.max(prev.bestWave, safeWave),
    bestKills: Math.max(prev.bestKills, safeKills),
    bestBossKills: Math.max(prev.bestBossKills, safeBossKills),
  };
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(ARCADE_RECORD_KEY, JSON.stringify(record));
    }
  } catch {
    // 忽略隐私模式或配额超限错误
  }
  return { record, isNewRecord };
}

/** 创建单个字母的初始统计 */
export function createInitialKeyStat(letter: Letter, targetWpm: number): KeyStat {
  // 初始延迟设为较保守的 900ms，鼓励用户通过真实击键提升熟练度
  return {
    letter,
    samples: 0,
    hits: 0,
    misses: 0,
    emaLatency: Math.max(600, Math.round(60000 / (targetWpm * 5) * 2.2)),
    emaAccuracy: 1,
    proficiency: 0,
    wpm: 0,
  };
}

/** 创建默认用户档案 */
export function createDefaultProfile(
  initialUnlockedCount = 6,
  targetWpm = 35,
  minSamples = 30,
  wordListMode: WordListMode = 'english',
  initialPinyinUnlockedCount = initialUnlockedCount
): KeybrProfile {
  const stats: Record<string, KeyStat> = {};
  for (const letter of LETTER_UNLOCK_ORDER) {
    stats[letter] = createInitialKeyStat(letter, targetWpm);
  }
  const clampCount = (n: number) =>
    Math.max(1, Math.min(LETTER_UNLOCK_ORDER.length, n));
  return {
    version: CURRENT_VERSION,
    unlockedCount: clampCount(initialUnlockedCount),
    pinyinUnlockedCount: clampCount(initialPinyinUnlockedCount),
    targetWpm,
    minSamples,
    stats,
    totalWordsCompleted: 0,
    totalKeystrokes: 0,
    wordListMode,
    updatedAt: Date.now(),
  };
}

/** 从 localStorage 加载用户档案 */
export function loadProfile(
  initialUnlockedCount = 6,
  targetWpm = 35,
  minSamples = 30,
  wordListMode: WordListMode = 'english'
): KeybrProfile {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return createDefaultProfile(initialUnlockedCount, targetWpm, minSamples, wordListMode);
    }
    const parsed = JSON.parse(raw) as Partial<KeybrProfile>;
    if (!parsed || typeof parsed !== 'object') {
      return createDefaultProfile(initialUnlockedCount, targetWpm, minSamples, wordListMode);
    }

    const resolvedMode: WordListMode =
      parsed.wordListMode === 'pinyin' || parsed.wordListMode === 'english'
        ? parsed.wordListMode
        : wordListMode;

    const base = createDefaultProfile(
      parsed.unlockedCount ?? initialUnlockedCount,
      parsed.targetWpm ?? targetWpm,
      parsed.minSamples ?? minSamples,
      resolvedMode,
      parsed.pinyinUnlockedCount ?? initialUnlockedCount
    );

    if (parsed.stats && typeof parsed.stats === 'object') {
      for (const letter of LETTER_UNLOCK_ORDER) {
        const saved = parsed.stats[letter];
        if (saved && typeof saved === 'object') {
          base.stats[letter] = {
            letter,
            samples: Number(saved.samples) || 0,
            hits: Number(saved.hits) || 0,
            misses: Number(saved.misses) || 0,
            emaLatency: Number(saved.emaLatency) || base.stats[letter].emaLatency,
            emaAccuracy:
              typeof saved.emaAccuracy === 'number' ? saved.emaAccuracy : 1,
            proficiency: Number(saved.proficiency) || 0,
            wpm: Number(saved.wpm) || 0,
          };
        }
      }
    }

    base.totalWordsCompleted = Number(parsed.totalWordsCompleted) || 0;
    base.totalKeystrokes = Number(parsed.totalKeystrokes) || 0;
    base.updatedAt = Number(parsed.updatedAt) || Date.now();
    return base;
  } catch {
    return createDefaultProfile(initialUnlockedCount, targetWpm, minSamples);
  }
}

/** 将用户档案保存到 localStorage */
export function saveProfile(profile: KeybrProfile): void {
  try {
    profile.updatedAt = Date.now();
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // 忽略隐私模式或配额超限错误
  }
}

/** 清空本地存储档案 */
export function clearProfile(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // 忽略错误
  }
}
