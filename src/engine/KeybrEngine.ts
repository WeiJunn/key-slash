import {
  LETTER_UNLOCK_ORDER,
  PINYIN_LETTER_UNLOCK_ORDER,
  type KeybrEngineConfig,
  type KeybrProfile,
  type KeyStat,
  type KeystrokeResult,
  type Letter,
  type WordGenerationOptions,
  type WordListMode,
} from './types';
import { CLEAN_WORD_LIST } from './wordlist';
import { PINYIN_WORD_LIST } from './pinyinWordlist';
import {
  clearProfile,
  createDefaultProfile,
  loadProfile,
  saveProfile,
} from './storage';

type EngineListener = () => void;

/**
 * 自适应盲打教学核心引擎（Clean-room 实现）
 * 同时服务于“主线盲打训练”与“一次性打字街机”。
 */
export class KeybrEngine {
  private readonly emaAlpha: number;
  private readonly unlockThreshold: number;
  private readonly minLatencyMs: number;
  private readonly maxLatencyMs: number;
  private readonly initialUnlockedCount: number;

  private profile: KeybrProfile;
  private lastKeyTimestamp: number | null = null;
  private unlockedWordPoolCache: string[] = [];
  private cachedUnlockedCount = -1;
  private cachedWordListMode: WordListMode | null = null;
  private listeners = new Set<EngineListener>();

  constructor(config: KeybrEngineConfig = {}) {
    // 对齐原版 keybr 源码：makeFilter(0.1)、40ms 下限（300WPM）与 confidence >= 1 解锁标准
    this.emaAlpha = config.emaAlpha ?? 0.1;
    this.unlockThreshold = config.unlockThreshold ?? 0.95;
    this.minLatencyMs = config.minLatencyMs ?? 40;
    this.maxLatencyMs = config.maxLatencyMs ?? 3000;
    this.initialUnlockedCount = config.initialUnlockedCount ?? 6;

    const targetWpm = config.targetWpm ?? 35;
    const minSamples = config.minSamples ?? 30;
    const wordListMode = config.wordListMode ?? 'english';

    this.profile = loadProfile(
      this.initialUnlockedCount,
      targetWpm,
      minSamples,
      wordListMode
    );
    this.recomputeAllProficiencies();
    this.rebuildWordPoolCache();
  }

  /** 订阅引擎状态变更 */
  public subscribe(listener: EngineListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  /** 获取当前目标延迟（毫秒/键），公式：60000 / (targetWpm * 5) */
  public getTargetLatencyMs(): number {
    return 60000 / (this.profile.targetWpm * 5);
  }

  /** 获取当前档案只读快照 */
  public getProfile(): KeybrProfile {
    return this.profile;
  }

  /** 获取当前模式对应的 26 字母解锁顺序 */
  public getActiveUnlockOrder(): readonly Letter[] {
    return this.profile.wordListMode === 'pinyin'
      ? PINYIN_LETTER_UNLOCK_ORDER
      : LETTER_UNLOCK_ORDER;
  }

  /** 获取当前模式对应的已解锁字母数量 */
  public getActiveUnlockedCount(): number {
    return this.profile.wordListMode === 'pinyin'
      ? this.profile.pinyinUnlockedCount
      : this.profile.unlockedCount;
  }

  private setActiveUnlockedCount(count: number): void {
    const clamped = Math.max(1, Math.min(LETTER_UNLOCK_ORDER.length, count));
    if (this.profile.wordListMode === 'pinyin') {
      this.profile.pinyinUnlockedCount = clamped;
    } else {
      this.profile.unlockedCount = clamped;
    }
  }

  /** 获取已解锁字母列表（按当前模式解锁顺序） */
  public getUnlockedLetters(): Letter[] {
    return this.getActiveUnlockOrder().slice(0, this.getActiveUnlockedCount());
  }

  /** 获取已解锁字母集合 */
  public getUnlockedSet(): Set<string> {
    return new Set(this.getUnlockedLetters());
  }

  /** 判断某个字母在当前模式下是否已解锁 */
  public isUnlocked(letter: Letter): boolean {
    const idx = this.getActiveUnlockOrder().indexOf(letter);
    return idx >= 0 && idx < this.getActiveUnlockedCount();
  }

  /** 获取单个字母统计 */
  public getKeyStat(letter: Letter): KeyStat {
    return this.profile.stats[letter];
  }

  /** 获取所有 26 个字母的统计（按当前模式高频解锁顺序） */
  public getAllStatsInUnlockOrder(): KeyStat[] {
    return this.getActiveUnlockOrder().map((l) => this.profile.stats[l]);
  }

  /**
   * 实时计算已解锁字母中熟练度最低的字母作为 weakestKey
   * 若存在并列，优先选择样本数更少或较晚解锁的字母
   */
  public getWeakestKey(): Letter {
    const unlocked = this.getUnlockedLetters();
    let weakest: Letter = unlocked[0];
    let lowestProf = Infinity;

    for (const letter of unlocked) {
      const stat = this.profile.stats[letter];
      if (
        stat.proficiency < lowestProf - 1e-6 ||
        (Math.abs(stat.proficiency - lowestProf) <= 1e-6 &&
          stat.samples < this.profile.stats[weakest].samples)
      ) {
        lowestProf = stat.proficiency;
        weakest = letter;
      }
    }
    return weakest;
  }

  /** 获取已解锁字母的历史平均 WPM（用于实战敌人移速动态缩放） */
  public getAverageWpm(): number {
    const unlocked = this.getUnlockedLetters();
    let totalWpm = 0;
    let counted = 0;

    for (const letter of unlocked) {
      const stat = this.profile.stats[letter];
      if (stat.samples > 0 && stat.wpm > 0) {
        totalWpm += stat.wpm;
        counted++;
      }
    }

    if (counted === 0) {
      return Math.max(20, Math.round(this.profile.targetWpm * 0.7));
    }
    return Math.round(totalWpm / counted);
  }

  /** 获取已解锁字母的平均准确率（0~1） */
  public getAverageAccuracy(): number {
    const unlocked = this.getUnlockedLetters();
    let sum = 0;
    let counted = 0;
    for (const letter of unlocked) {
      const stat = this.profile.stats[letter];
      if (stat.samples > 0) {
        sum += stat.emaAccuracy;
        counted++;
      }
    }
    return counted === 0 ? 1 : sum / counted;
  }

  /** 重置计时起点（例如切换模式、暂停后恢复或新开一局） */
  public resetKeystrokeTimer(): void {
    this.lastKeyTimestamp = null;
  }

  /**
   * 照搬原版 keybr.com（TextInput + Histogram + MutableKeyStats + Target）击键记录算法：
   * 1. 按错时（correct === false）不直接扣熟练度、不向滤波器灌入惩罚值，仅等待纠错；
   * 2. 最终敲对当前字符时结算唯一一步：
   *    - 若该位置曾出错（hadErrorAtPos === true）：仅计 1 次 miss，不污染速度滤波；
   *    - 若一次敲对（hadErrorAtPos === false）：用 makeFilter(0.1) 平滑更新 timeToType；
   * 3. 熟练度完全按原版 Target.confidence = speedToTime(targetWpm) / filteredTimeToType 计算，
   *    因此在同一字母上反复按错绝不会导致熟练度一直往下减。
   */
  public recordKeystroke(
    expected: string,
    actual: string,
    nowMs: number = performance.now(),
    hadErrorAtPos = false
  ): KeystrokeResult {
    const exp = expected.toLowerCase();
    const act = actual.toLowerCase();
    const correct = exp === act;

    let clampedLatency: number | null = null;
    if (this.lastKeyTimestamp !== null) {
      const rawDelta = nowMs - this.lastKeyTimestamp;
      if (rawDelta >= this.minLatencyMs && rawDelta <= this.maxLatencyMs) {
        clampedLatency = rawDelta;
      } else if (rawDelta < this.minLatencyMs) {
        clampedLatency = this.minLatencyMs;
      } else {
        clampedLatency = this.maxLatencyMs;
      }
    }

    // 仅在正确推进光标时更新上次有效时间戳（避免纠错期间耗时拉长下一次敲击延迟）
    if (correct) {
      this.lastKeyTimestamp = nowMs;
    }

    let newlyUnlocked: Letter | null = null;

    // 严格照搬 keybr：仅在最终正确完成当前字符时结算统计，按错瞬间绝不反复扣熟练度
    if (correct && this.isValidLetter(exp)) {
      const stat = this.profile.stats[exp];
      stat.samples += 1;
      stat.hits += 1;
      this.profile.totalKeystrokes += 1;

      if (hadErrorAtPos) {
        // 同一光标位置无论连错几次，只记 1 次 miss，且不污染速度滤波（原版 Histogram.from）
        stat.misses += 1;
      } else if (clampedLatency !== null && clampedLatency < this.maxLatencyMs) {
        // 仅一次敲对且非长停顿时，按原版 makeFilter(0.1) 更新平滑延迟
        if (stat.samples === 1 || stat.emaLatency <= 0) {
          stat.emaLatency = clampedLatency;
        } else {
          stat.emaLatency =
            (1 - this.emaAlpha) * stat.emaLatency +
            this.emaAlpha * clampedLatency;
        }
      }

      // 更新展示用准确率 EMA（不参与 confidence 扣分，仅用于界面准确率统计）
      const accSample = hadErrorAtPos ? 0 : 1;
      if (stat.samples === 1) {
        stat.emaAccuracy = accSample;
      } else {
        stat.emaAccuracy =
          (1 - this.emaAlpha) * stat.emaAccuracy + this.emaAlpha * accSample;
      }

      this.recomputeKeyProficiency(stat);
      newlyUnlocked = this.checkAndUnlockNext();
      saveProfile(this.profile);
      this.emit();
    }

    return {
      expected: exp,
      actual: act,
      correct,
      latencyMs: clampedLatency,
      newlyUnlocked,
      weakestKey: this.getWeakestKey(),
    };
  }

  /** 记录完成一个单词 */
  public recordWordCompleted(): void {
    this.profile.totalWordsCompleted += 1;
    saveProfile(this.profile);
    this.emit();
  }

  /**
   * 重新计算单个字母的 WPM 与熟练度（完全照搬原版 keybr Target.confidence）：
   * confidence = targetTimeToType / filteredTimeToType（结合最小样本数平滑起步）
   */
  private recomputeKeyProficiency(stat: KeyStat): void {
    const targetLatency = this.getTargetLatencyMs();
    stat.wpm =
      stat.samples > 0 && stat.emaLatency > 0
        ? Math.round(60000 / (stat.emaLatency * 5))
        : 0;

    if (stat.samples === 0 || stat.emaLatency <= 0) {
      stat.proficiency = 0;
      return;
    }

    const rawConfidence = Math.min(1, targetLatency / Math.max(stat.emaLatency, 1));
    const sampleFactor = Math.min(1, stat.samples / this.profile.minSamples);

    stat.proficiency = Number((rawConfidence * sampleFactor).toFixed(4));
  }

  private recomputeAllProficiencies(): void {
    for (const letter of LETTER_UNLOCK_ORDER) {
      this.recomputeKeyProficiency(this.profile.stats[letter]);
    }
  }

  /**
   * 解锁判定：当当前模式所有已解锁字母熟练度均 >= 0.95 时，自动解锁该模式序列中的下一个字母
   */
  private checkAndUnlockNext(): Letter | null {
    const order = this.getActiveUnlockOrder();
    const count = this.getActiveUnlockedCount();
    if (count >= order.length) {
      return null;
    }

    const unlocked = this.getUnlockedLetters();
    const allMastered = unlocked.every(
      (letter) => this.profile.stats[letter].proficiency >= this.unlockThreshold
    );

    if (allMastered) {
      const nextLetter = order[count];
      this.setActiveUnlockedCount(count + 1);
      this.rebuildWordPoolCache();
      return nextLetter;
    }

    return null;
  }

  /** 获取当前词库模式（english / pinyin） */
  public getWordListMode(): WordListMode {
    return this.profile.wordListMode;
  }

  /** 切换词库模式（英文单词 / 汉语拼音声韵母），共享全部 26 键熟练度与解锁进度 */
  public setWordListMode(mode: WordListMode): void {
    if (this.profile.wordListMode === mode) {
      return;
    }
    this.profile.wordListMode = mode;
    this.rebuildWordPoolCache();
    saveProfile(this.profile);
    this.emit();
  }

  /** 更新目标 WPM 设置 */
  public setTargetWpm(targetWpm: number): void {
    const clamped = Math.max(15, Math.min(120, Math.round(targetWpm)));
    this.profile.targetWpm = clamped;
    this.recomputeAllProficiencies();
    this.checkAndUnlockNext();
    saveProfile(this.profile);
    this.emit();
  }

  /** 手动解锁当前模式序列中的下一个字母（便于进阶玩家跳过或演示测试） */
  public manualUnlockNext(): Letter | null {
    const order = this.getActiveUnlockOrder();
    const count = this.getActiveUnlockedCount();
    if (count >= order.length) {
      return null;
    }
    const nextLetter = order[count];
    this.setActiveUnlockedCount(count + 1);
    this.rebuildWordPoolCache();
    saveProfile(this.profile);
    this.emit();
    return nextLetter;
  }

  /** 重置全部学习进度 */
  public resetProgress(): void {
    clearProfile();
    this.profile = createDefaultProfile(
      this.initialUnlockedCount,
      this.profile.targetWpm,
      this.profile.minSamples,
      this.profile.wordListMode,
      this.initialUnlockedCount
    );
    this.lastKeyTimestamp = null;
    this.rebuildWordPoolCache();
    saveProfile(this.profile);
    this.emit();
  }

  /** 构建仅包含当前模式已解锁字母的词库缓存 */
  private rebuildWordPoolCache(): void {
    const activeCount = this.getActiveUnlockedCount();
    if (
      this.cachedUnlockedCount === activeCount &&
      this.cachedWordListMode === this.profile.wordListMode
    ) {
      return;
    }
    const unlockedSet = this.getUnlockedSet();
    const sourceList =
      this.profile.wordListMode === 'pinyin' ? PINYIN_WORD_LIST : CLEAN_WORD_LIST;
    this.unlockedWordPoolCache = sourceList.filter((word) => {
      for (let i = 0; i < word.length; i++) {
        if (!unlockedSet.has(word[i])) {
          return false;
        }
      }
      return true;
    });
    this.cachedUnlockedCount = activeCount;
    this.cachedWordListMode = this.profile.wordListMode;
  }

  /** 获取当前已解锁词库大小 */
  public getUnlockedWordPoolSize(): number {
    this.rebuildWordPoolCache();
    return this.unlockedWordPoolCache.length;
  }

  /** 获取当前已解锁词库快照（供 Boss 小怪严格 3 字母筛选） */
  public getUnlockedWords(): string[] {
    this.rebuildWordPoolCache();
    return [...this.unlockedWordPoolCache];
  }

  /**
   * 严格去重抽词：当 excludeInitials 占满所有可用首字母时返回 null，绝不回退重复首字母
   */
  public nextUniqueWord(options: WordGenerationOptions = {}): string | null {
    this.rebuildWordPoolCache();
    const targetKey = options.focusKey ?? this.getWeakestKey();
    const excludeInitials = options.excludeInitials;
    const minLen = options.minLength ?? (this.profile.wordListMode === 'pinyin' ? 2 : 3);
    const maxLen = options.maxLength ?? 8;

    let pool = this.unlockedWordPoolCache.filter(
      (w) => w.length >= minLen && w.length <= maxLen
    );
    if (pool.length === 0) {
      pool = this.unlockedWordPoolCache;
    }

    if (excludeInitials && excludeInitials.size > 0) {
      const filtered = pool.filter((w) => !excludeInitials.has(w[0]));
      if (filtered.length === 0) {
        // 尝试放宽长度限制再查一次完整已解锁词库
        const relaxed = this.unlockedWordPoolCache.filter(
          (w) => !excludeInitials.has(w[0])
        );
        if (relaxed.length === 0) {
          return null;
        }
        pool = relaxed;
      } else {
        pool = filtered;
      }
    }

    const focusRatio = options.focusKey ? 0.85 : 0.7;
    if (Math.random() < focusRatio) {
      const focusedPool = pool.filter((w) => w.includes(targetKey));
      if (focusedPool.length > 0) {
        return focusedPool[Math.floor(Math.random() * focusedPool.length)];
      }
    }

    return pool.length > 0
      ? pool[Math.floor(Math.random() * pool.length)]
      : null;
  }

  /**
   * 动态抽取一个单词：
   * - 仅包含已解锁字母
   * - 70% 权重必须包含 weakestKey（或指定 focusKey），30% 随机抽取
   * - 支持排除首字母集合（供实战刷怪去重）
   */
  public nextWord(options: WordGenerationOptions = {}): string {
    this.rebuildWordPoolCache();
    const targetKey = options.focusKey ?? this.getWeakestKey();
    const excludeInitials = options.excludeInitials;
    const minLen = options.minLength ?? (this.profile.wordListMode === 'pinyin' ? 2 : 3);
    const maxLen = options.maxLength ?? 8;

    let pool = this.unlockedWordPoolCache.filter(
      (w) => w.length >= minLen && w.length <= maxLen
    );
    if (pool.length === 0) {
      pool = this.unlockedWordPoolCache;
    }

    // 优先应用首字母去重过滤
    if (excludeInitials && excludeInitials.size > 0) {
      const filtered = pool.filter((w) => !excludeInitials.has(w[0]));
      if (filtered.length > 0) {
        pool = filtered;
      }
    }

    // 70% 概率强制包含目标薄弱键（特训模式下提高到 85%）
    const focusRatio = options.focusKey ? 0.85 : 0.7;
    const wantFocused = Math.random() < focusRatio;

    if (wantFocused) {
      const focusedPool = pool.filter((w) => w.includes(targetKey));
      if (focusedPool.length > 0) {
        return focusedPool[Math.floor(Math.random() * focusedPool.length)];
      }
    }

    if (pool.length > 0) {
      return pool[Math.floor(Math.random() * pool.length)];
    }

    // 极端兜底：用已解锁字母拼出简短练习词
    const unlocked = this.getUnlockedLetters();
    return `${targetKey}${unlocked[0]}${unlocked[1 % unlocked.length]}${targetKey}`;
  }

  /** 生成一组连续练习单词（用于主线盲打流式文本） */
  public generateLessonWords(count: number, focusKey?: Letter | null): string[] {
    const result: string[] = [];
    let prev = '';
    for (let i = 0; i < count; i++) {
      let candidate = this.nextWord({ focusKey });
      let tries = 0;
      while (candidate === prev && tries < 6) {
        candidate = this.nextWord({ focusKey });
        tries++;
      }
      result.push(candidate);
      prev = candidate;
    }
    return result;
  }

  private isValidLetter(ch: string): ch is Letter {
    return (LETTER_UNLOCK_ORDER as readonly string[]).includes(ch);
  }
}

/** 全局单例引擎，贯通主线盲打与实战挑战 */
export const keybrEngine = new KeybrEngine();
