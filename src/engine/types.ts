/**
 * 盲打教学引擎核心类型定义
 */

/** 按英语高频顺序排列的 26 个字母解锁序列 */
export const LETTER_UNLOCK_ORDER = [
  'e', 'n', 'i', 't', 'r', 'l',
  's', 'a', 'u', 'o', 'd', 'y',
  'c', 'h', 'g', 'm', 'p', 'b',
  'k', 'v', 'w', 'f', 'z', 'x',
  'q', 'j',
] as const;

export type Letter = (typeof LETTER_UNLOCK_ORDER)[number];

/**
 * 按现代汉语拼音声韵母高频顺序排列的 26 个字母解锁序列：
 * - 初期 6 键 (i, a, n, e, u, g) 即涵盖 37 个高频纯正音节；
 * - 第 7~9 键迅速解锁 h, s, z，覆盖 sh / zh 常用翘舌声母；
 * - 仅在 lv / nv / lve / nve 出现的 v 置于末尾，不卡学习进度。
 */
export const PINYIN_LETTER_UNLOCK_ORDER: readonly Letter[] = [
  'i', 'a', 'n', 'e', 'u', 'g',
  'h', 's', 'z', 'o', 'd', 'l',
  'y', 'c', 'j', 'x', 'b', 'w',
  'm', 't', 'r', 'k', 'f', 'p',
  'q', 'v',
] as const;

/** 盲打词库模式：英文单词 或 汉语拼音声韵母 */
export type WordListMode = 'english' | 'pinyin';

/** 单键统计数据（EMA 指数移动平均） */
export interface KeyStat {
  /** 字母 */
  letter: Letter;
  /** 累计有效击键样本数 */
  samples: number;
  /** 正确次数 */
  hits: number;
  /** 错误次数 */
  misses: number;
  /** 击键延迟 EMA（毫秒） */
  emaLatency: number;
  /** 准确率 EMA（0 ~ 1） */
  emaAccuracy: number;
  /** 综合熟练度（0 ~ 1） */
  proficiency: number;
  /** 估算单键 WPM */
  wpm: number;
}

/** 持久化存储结构 */
export interface KeybrProfile {
  /** 数据版本 */
  version: number;
  /** 英文模式已解锁字母数量（初始为 6） */
  unlockedCount: number;
  /** 拼音声韵模式已解锁字母数量（初始为 6，按汉语拼音字频顺序解锁） */
  pinyinUnlockedCount: number;
  /** 达标目标 WPM（默认 35） */
  targetWpm: number;
  /** 单键达标最小样本数（默认 30） */
  minSamples: number;
  /** 各字母统计数据 */
  stats: Record<string, KeyStat>;
  /** 累计完成单词数 */
  totalWordsCompleted: number;
  /** 累计正确击键数 */
  totalKeystrokes: number;
  /** 词库模式（默认 english，与 26 键熟练度完全共享） */
  wordListMode: WordListMode;
  /** 最近一次更新时间 */
  updatedAt: number;
}

/** 单次击键评估结果 */
export interface KeystrokeResult {
  /** 目标字母 */
  expected: string;
  /** 实际敲击字母 */
  actual: string;
  /** 是否正确 */
  correct: boolean;
  /** 截断后的有效延迟（毫秒），首键为 null */
  latencyMs: number | null;
  /** 本次击键是否触发了新字母解锁 */
  newlyUnlocked: Letter | null;
  /** 当前最薄弱字母 */
  weakestKey: Letter;
}

/** 抽词配置 */
export interface WordGenerationOptions {
  /** 强制聚焦的字母（如战后特训模式） */
  focusKey?: Letter | null;
  /** 排除的首字母集合（用于实战刷怪防重复） */
  excludeInitials?: Set<string>;
  /** 为 true 时严格禁止回退到重复首字母，无可用词时返回 null */
  strictExcludeInitials?: boolean;
  /** 偏好最小长度 */
  minLength?: number;
  /** 偏好最大长度 */
  maxLength?: number;
}

/** 引擎配置参数 */
export interface KeybrEngineConfig {
  /** EMA 平滑系数，默认 0.15 */
  emaAlpha?: number;
  /** 默认目标 WPM，默认 35 */
  targetWpm?: number;
  /** 单键最小样本数，默认 30 */
  minSamples?: number;
  /** 解锁阈值，默认 0.95 */
  unlockThreshold?: number;
  /** 最小有效延迟（毫秒），默认 30 */
  minLatencyMs?: number;
  /** 最大有效延迟（毫秒），默认 2000 */
  maxLatencyMs?: number;
  /** 初始解锁字母数，默认 6 */
  initialUnlockedCount?: number;
  /** 初始词库模式，默认 english */
  wordListMode?: WordListMode;
}
