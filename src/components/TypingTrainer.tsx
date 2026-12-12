import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { KeybrEngine } from '../engine/KeybrEngine';
import { Letter, WordListMode } from '../engine/types';
import { audioManager } from '../audio/AudioManager';
import { LetterProgressBar } from './LetterProgressBar';
import { VirtualKeyboard } from './VirtualKeyboard';

interface TypingTrainerProps {
  engine: KeybrEngine;
  focusKey: Letter | null;
  onChangeFocusKey: (letter: Letter | null) => void;
  onEnterRoguelike: () => void;
}

const LESSON_WORD_COUNT = 12;

export const TypingTrainer: React.FC<TypingTrainerProps> = ({
  engine,
  focusKey,
  onChangeFocusKey,
  onEnterRoguelike,
}) => {
  const [, setVersion] = useState(0);
  const [words, setWords] = useState<string[]>(() =>
    engine.generateLessonWords(LESSON_WORD_COUNT, focusKey)
  );
  const [cursor, setCursor] = useState(0);
  const [hadErrorAtCursor, setHadErrorAtCursor] = useState(false);
  const [lastErrorKey, setLastErrorKey] = useState<string | null>(null);
  const [combo, setCombo] = useState(0);
  const [sessionHits, setSessionHits] = useState(0);
  const [sessionTotal, setSessionTotal] = useState(0);
  const [sessionStartMs, setSessionStartMs] = useState<number | null>(null);
  const [unlockToast, setUnlockToast] = useState<Letter | null>(null);

  const errorTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // 订阅引擎状态变更
  useEffect(() => {
    return engine.subscribe(() => setVersion((v) => v + 1));
  }, [engine]);

  // 切换特训字母时重新生成练习流
  useEffect(() => {
    setWords(engine.generateLessonWords(LESSON_WORD_COUNT, focusKey));
    setCursor(0);
    setHadErrorAtCursor(false);
    engine.resetKeystrokeTimer();
  }, [engine, focusKey]);

  const lessonText = useMemo(() => words.join(' '), [words]);
  const expectedChar = lessonText[cursor] ?? '';

  const regenerateLesson = useCallback(() => {
    setWords(engine.generateLessonWords(LESSON_WORD_COUNT, focusKey));
    setCursor(0);
    setHadErrorAtCursor(false);
    engine.resetKeystrokeTimer();
  }, [engine, focusKey]);

  // 监听全局键盘事件进行盲打判定
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // 如果焦点在输入框/滑块上，避免抢占按键
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.key === 'Escape') {
        if (focusKey) {
          onChangeFocusKey(null);
        }
        return;
      }

      if (e.key.length !== 1) return;
      if (!expectedChar) return;

      e.preventDefault();

      const now = performance.now();
      if (sessionStartMs === null) {
        setSessionStartMs(now);
      }

      const pressed = e.key.toLowerCase();
      setSessionTotal((t) => t + 1);

      if (expectedChar === ' ') {
        if (pressed === ' ') {
          audioManager.playWordComplete();
          engine.recordWordCompleted();
          setSessionHits((h) => h + 1);
          setCombo((c) => c + 1);
          setHadErrorAtCursor(false);
          if (cursor + 1 >= lessonText.length) {
            regenerateLesson();
          } else {
            setCursor((c) => c + 1);
          }
        } else {
          audioManager.playKeyError();
          setCombo(0);
          setHadErrorAtCursor(true);
          setLastErrorKey(pressed);
          if (errorTimerRef.current) window.clearTimeout(errorTimerRef.current);
          errorTimerRef.current = window.setTimeout(
            () => setLastErrorKey(null),
            240
          );
        }
        return;
      }

      const result = engine.recordKeystroke(
        expectedChar,
        pressed,
        now,
        hadErrorAtCursor
      );

      if (result.correct) {
        audioManager.playKeyClick(combo);
        setSessionHits((h) => h + 1);
        setCombo((c) => c + 1);
        setHadErrorAtCursor(false);

        if (result.newlyUnlocked) {
          audioManager.playUnlockFanfare();
          setUnlockToast(result.newlyUnlocked);
          if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
          toastTimerRef.current = window.setTimeout(
            () => setUnlockToast(null),
            3600
          );
        }

        if (cursor + 1 >= lessonText.length) {
          engine.recordWordCompleted();
          audioManager.playWordComplete();
          regenerateLesson();
        } else {
          setCursor((c) => c + 1);
        }
      } else {
        audioManager.playKeyError();
        setCombo(0);
        setHadErrorAtCursor(true);
        setLastErrorKey(pressed);
        if (errorTimerRef.current) window.clearTimeout(errorTimerRef.current);
        errorTimerRef.current = window.setTimeout(
          () => setLastErrorKey(null),
          240
        );
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    combo,
    cursor,
    engine,
    expectedChar,
    focusKey,
    hadErrorAtCursor,
    lessonText.length,
    onChangeFocusKey,
    regenerateLesson,
    sessionStartMs,
  ]);

  const profile = engine.getProfile();
  const wordListMode = profile.wordListMode;
  const activeUnlockedCount = engine.getActiveUnlockedCount();
  const allStats = engine.getAllStatsInUnlockOrder();
  const weakestKey = engine.getWeakestKey();
  const weakestStat = engine.getKeyStat(weakestKey);
  const unlockedSet = engine.getUnlockedSet();
  const poolSize = engine.getUnlockedWordPoolSize();

  const handleSwitchWordListMode = useCallback(
    (nextMode: WordListMode, btn?: HTMLButtonElement | null) => {
      btn?.blur();
      if (engine.getWordListMode() === nextMode) return;
      engine.setWordListMode(nextMode);
      const nextFocusKey = focusKey && engine.isUnlocked(focusKey) ? focusKey : null;
      if (nextFocusKey !== focusKey) {
        onChangeFocusKey(null);
      }
      setWords(engine.generateLessonWords(LESSON_WORD_COUNT, nextFocusKey));
      setCursor(0);
      setHadErrorAtCursor(false);
      engine.resetKeystrokeTimer();
    },
    [engine, focusKey, onChangeFocusKey]
  );

  const liveWpm = useMemo(() => {
    if (!sessionStartMs || sessionHits < 5) {
      return engine.getAverageWpm();
    }
    const elapsedMin = Math.max((performance.now() - sessionStartMs) / 60000, 0.05);
    return Math.round(sessionHits / 5 / elapsedMin);
  }, [engine, sessionHits, sessionStartMs]);

  const liveAcc =
    sessionTotal > 0 ? Math.round((sessionHits / sessionTotal) * 100) : 100;

  return (
    <main className="trainer-page">
      <LetterProgressBar
        stats={allStats}
        unlockedCount={activeUnlockedCount}
        weakestKey={weakestKey}
        focusKey={focusKey}
        onSelectFocusKey={onChangeFocusKey}
      />

      {unlockToast && (
        <div className="unlock-toast" role="status">
          🎉 新字母解锁：<strong>{unlockToast.toUpperCase()}</strong> 已加入高频训练与实战词库！
        </div>
      )}

      {/* 核心指标与状态条 */}
      <section className="trainer-metrics">
        <div className="metric-card">
          <span className="metric-label">实时速度</span>
          <strong className="metric-value accent-cyan">
            {liveWpm} <small>WPM</small>
          </strong>
        </div>
        <div className="metric-card">
          <span className="metric-label">准确率</span>
          <strong className="metric-value accent-green">{liveAcc}%</strong>
        </div>
        <div className="metric-card">
          <span className="metric-label">连击</span>
          <strong className="metric-value accent-amber">{combo}</strong>
        </div>
        <div className="metric-card">
          <span className="metric-label">
            {focusKey ? '定向特训键' : '当前薄弱键'}
          </span>
          <strong className="metric-value accent-rose">
            {(focusKey ?? weakestKey).toUpperCase()}{' '}
            <small>
              {Math.round(
                (focusKey
                  ? engine.getKeyStat(focusKey).proficiency
                  : weakestStat.proficiency) * 100
              )}
              %
            </small>
          </strong>
        </div>
      </section>

      {/* 打字核心画布区 */}
      <section className="typing-stage" aria-label="盲打练习区">
        <div className="typing-stage-top">
          <span className="stage-hint">
            {focusKey
              ? `🎯 正在针对字母 [${focusKey.toUpperCase()}] 进行${
                  wordListMode === 'pinyin' ? '拼音声韵' : '英文'
                }高频特训（按 Esc 退出）`
              : wordListMode === 'pinyin'
                ? `💡 拼音声韵盲打（与英文共享 26 键熟练度）· 当前拼音池 ${poolSize} 词 · 薄弱键 [${weakestKey.toUpperCase()}] 已自动加强`
                : `💡 直接盲打即可 · 当前词库 ${poolSize} 词 · 薄弱键 [${weakestKey.toUpperCase()}] 已自动加强`}
          </span>
          <div className="stage-controls">
            <div className="wordlist-switcher" role="group" aria-label="练习词库切换">
              <button
                type="button"
                className={`wordlist-pill ${wordListMode === 'english' ? 'active' : ''}`}
                onClick={(e) => handleSwitchWordListMode('english', e.currentTarget)}
              >
                英文
              </button>
              <button
                type="button"
                className={`wordlist-pill ${wordListMode === 'pinyin' ? 'active' : ''}`}
                onClick={(e) => handleSwitchWordListMode('pinyin', e.currentTarget)}
              >
                拼音声韵
              </button>
            </div>
            <label className="wpm-slider-label">
              目标 WPM: <strong>{profile.targetWpm}</strong>
              <input
                type="range"
                min={20}
                max={80}
                step={5}
                value={profile.targetWpm}
                onChange={(e) => engine.setTargetWpm(Number(e.target.value))}
              />
            </label>
            <button
              type="button"
              className="ghost-btn"
              onClick={regenerateLesson}
            >
              换一组词
            </button>
            <button
              type="button"
              className="ghost-btn combat-entry"
              onClick={onEnterRoguelike}
              title="前往一次性打字街机检验盲打手感"
            >
              ⚔️ 实战检验 →
            </button>
            <button
              type="button"
              className="ghost-btn"
              onClick={() => {
                const next = engine.manualUnlockNext();
                if (next) {
                  audioManager.playUnlockFanfare();
                  setUnlockToast(next);
                  regenerateLesson();
                }
              }}
              disabled={activeUnlockedCount >= 26}
              title="手动解锁下一个字母（适合进阶玩家或快速体验）"
            >
              + 解锁下个字母
            </button>
            <button
              type="button"
              className="ghost-btn danger"
              onClick={() => {
                if (window.confirm('确定清空本地盲打统计并重置到初始 6 字母吗？')) {
                  engine.resetProgress();
                  onChangeFocusKey(null);
                  setCombo(0);
                  setSessionHits(0);
                  setSessionTotal(0);
                  setSessionStartMs(null);
                  regenerateLesson();
                }
              }}
            >
              重置进度
            </button>
          </div>
        </div>

        <div className="typing-stream" aria-live="polite">
          {lessonText.split('').map((ch, idx) => {
            let cls = 'char-pending';
            if (idx < cursor) cls = 'char-done';
            else if (idx === cursor) {
              cls = hadErrorAtCursor ? 'char-current is-error' : 'char-current';
            }

            const isWeakHighlight =
              idx >= cursor && ch === (focusKey ?? weakestKey);

            return (
              <span
                key={idx}
                className={`stream-char ${cls} ${
                  isWeakHighlight ? 'is-weak-char' : ''
                } ${ch === ' ' ? 'is-space-char' : ''}`}
              >
                {ch === ' ' ? '·' : ch}
              </span>
            );
          })}
        </div>
      </section>

      <VirtualKeyboard
        expectedChar={expectedChar}
        lastErrorKey={lastErrorKey}
        statsMap={profile.stats}
        unlockedSet={unlockedSet}
      />
    </main>
  );
};
