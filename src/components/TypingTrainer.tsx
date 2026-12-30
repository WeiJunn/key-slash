import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { KeybrEngine } from '../engine/KeybrEngine';
import { Letter, WordListMode } from '../engine/types';
import { audioManager } from '../audio/AudioManager';
import { LetterProgressBar } from './LetterProgressBar';
import { VirtualKeyboard } from './VirtualKeyboard';

interface TypingTrainerProps {
  engine: KeybrEngine;
  focusKey: Letter | null;
  onChangeFocusKey: (letter: Letter | null) => void;
}

const LESSON_WORD_COUNT = 12;
const SHOW_VKB_STORAGE_KEY = 'keyslash_show_vkb_v1';

function readShowKeyboardPref(): boolean {
  try {
    return window.localStorage.getItem(SHOW_VKB_STORAGE_KEY) !== '0';
  } catch {
    return true;
  }
}

export const TypingTrainer: React.FC<TypingTrainerProps> = ({
  engine,
  focusKey,
  onChangeFocusKey,
}) => {
  const [, setVersion] = useState(0);
  const [words, setWords] = useState<string[]>(() =>
    engine.generateLessonWords(LESSON_WORD_COUNT, focusKey)
  );
  const [cursor, setCursor] = useState(0);
  const [hadErrorAtCursor, setHadErrorAtCursor] = useState(false);
  const [errorShakeNonce, setErrorShakeNonce] = useState(0);
  const [lastErrorKey, setLastErrorKey] = useState<string | null>(null);
  const [lastHitKey, setLastHitKey] = useState<string | null>(null);
  const [caretBox, setCaretBox] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
    instant: boolean;
  } | null>(null);
  const [combo, setCombo] = useState(0);
  const [sessionHits, setSessionHits] = useState(0);
  const [sessionTotal, setSessionTotal] = useState(0);
  const [sessionStartMs, setSessionStartMs] = useState<number | null>(null);
  const [unlockToast, setUnlockToast] = useState<Letter | null>(null);
  const [imeWarning, setImeWarning] = useState(false);
  const [showKeyboard, setShowKeyboard] = useState<boolean>(readShowKeyboardPref);
  const [confirmReset, setConfirmReset] = useState(false);

  const streamRef = useRef<HTMLDivElement | null>(null);
  const activeCharRef = useRef<HTMLSpanElement | null>(null);
  const prevLessonTextRef = useRef<string | null>(null);
  const errorTimerRef = useRef<number | null>(null);
  const hitTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const imeTimerRef = useRef<number | null>(null);
  const resetConfirmTimerRef = useRef<number | null>(null);

  const showUnlockToast = useCallback((letter: Letter) => {
    setUnlockToast(letter);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setUnlockToast(null), 3600);
  }, []);

  const triggerHitKey = useCallback((ch: string) => {
    setLastHitKey(ch);
    if (hitTimerRef.current) window.clearTimeout(hitTimerRef.current);
    hitTimerRef.current = window.setTimeout(() => setLastHitKey(null), 140);
  }, []);

  const handleToggleKeyboard = useCallback((btn?: HTMLButtonElement | null) => {
    btn?.blur();
    setShowKeyboard((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SHOW_VKB_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // 忽略本地存储不可用场景
      }
      return next;
    });
  }, []);

  useEffect(() => {
    return () => {
      if (errorTimerRef.current) window.clearTimeout(errorTimerRef.current);
      if (hitTimerRef.current) window.clearTimeout(hitTimerRef.current);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (imeTimerRef.current) window.clearTimeout(imeTimerRef.current);
      if (resetConfirmTimerRef.current) {
        window.clearTimeout(resetConfirmTimerRef.current);
      }
    };
  }, []);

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

  const measureCaret = useCallback((instant: boolean) => {
    const streamEl = streamRef.current;
    const charEl = activeCharRef.current;
    if (!streamEl || !charEl) {
      setCaretBox(null);
      return;
    }
    const streamRect = streamEl.getBoundingClientRect();
    const charRect = charEl.getBoundingClientRect();
    setCaretBox({
      x: charRect.left - streamRect.left - streamEl.clientLeft,
      y: charRect.top - streamRect.top - streamEl.clientTop,
      width: charRect.width,
      height: charRect.height,
      instant,
    });
  }, []);

  useLayoutEffect(() => {
    const textChanged = prevLessonTextRef.current !== lessonText;
    prevLessonTextRef.current = lessonText;
    measureCaret(textChanged || cursor === 0);
  }, [cursor, lessonText, measureCaret]);

  useEffect(() => {
    const streamEl = streamRef.current;
    if (!streamEl) return;
    let active = true;
    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => measureCaret(true))
        : null;
    observer?.observe(streamEl);
    document.fonts?.ready.then(() => {
      if (active) measureCaret(true);
    });
    return () => {
      active = false;
      observer?.disconnect();
    };
  }, [measureCaret]);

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
      // 如果焦点在文本输入框上，避免抢占按键；滑块上敲击字母时自动失焦回到盲打
      const targetEl = e.target as HTMLElement | null;
      const tag = targetEl?.tagName;
      if (tag === 'TEXTAREA') return;
      if (tag === 'INPUT') {
        const inputType = (targetEl as HTMLInputElement).type;
        if (inputType !== 'range') return;
        if (
          e.key === 'ArrowLeft' ||
          e.key === 'ArrowRight' ||
          e.key === 'ArrowUp' ||
          e.key === 'ArrowDown' ||
          e.key === 'Home' ||
          e.key === 'End' ||
          e.key === 'PageUp' ||
          e.key === 'PageDown' ||
          e.key === 'Tab'
        ) {
          return;
        }
        if (e.key.length === 1) {
          targetEl?.blur();
        } else {
          return;
        }
      }

      if (e.key === 'Escape') {
        if (focusKey) {
          onChangeFocusKey(null);
        }
        return;
      }

      if (e.isComposing || e.key === 'Process' || e.keyCode === 229) {
        setImeWarning(true);
        if (imeTimerRef.current) window.clearTimeout(imeTimerRef.current);
        imeTimerRef.current = window.setTimeout(() => setImeWarning(false), 2600);
        return;
      }

      if (e.key.length !== 1) return;
      if (!expectedChar) return;

      setImeWarning(false);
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
          triggerHitKey(' ');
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
          setErrorShakeNonce((n) => n + 1);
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
        triggerHitKey(pressed);
        setSessionHits((h) => h + 1);
        setCombo((c) => c + 1);
        setHadErrorAtCursor(false);

        if (result.newlyUnlocked) {
          audioManager.playUnlockFanfare();
          showUnlockToast(result.newlyUnlocked);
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
        setErrorShakeNonce((n) => n + 1);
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
    showUnlockToast,
    triggerHitKey,
  ]);

  const profile = engine.getProfile();
  const wordListMode = profile.wordListMode;
  const activeUnlockedCount = engine.getActiveUnlockedCount();
  const allStats = engine.getAllStatsInUnlockOrder();
  const weakestKey = engine.getWeakestKey();
  const weakestStat = engine.getKeyStat(weakestKey);
  const unlockedSet = engine.getUnlockedSet();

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

  const handleResetClick = useCallback(
    (btn?: HTMLButtonElement | null) => {
      btn?.blur();
      if (!confirmReset) {
        setConfirmReset(true);
        if (resetConfirmTimerRef.current) {
          window.clearTimeout(resetConfirmTimerRef.current);
        }
        resetConfirmTimerRef.current = window.setTimeout(
          () => setConfirmReset(false),
          3000
        );
        return;
      }
      if (resetConfirmTimerRef.current) {
        window.clearTimeout(resetConfirmTimerRef.current);
      }
      setConfirmReset(false);
      engine.resetProgress();
      onChangeFocusKey(null);
      setCombo(0);
      setSessionHits(0);
      setSessionTotal(0);
      setSessionStartMs(null);
      regenerateLesson();
    },
    [confirmReset, engine, onChangeFocusKey, regenerateLesson]
  );

  const liveWpm = useMemo(() => {
    if (!sessionStartMs || sessionHits < 5) {
      return engine.getAverageWpm();
    }
    const elapsedMin = Math.max((performance.now() - sessionStartMs) / 60000, 0.05);
    return Math.round(sessionHits / 5 / elapsedMin);
  }, [engine, sessionHits, sessionStartMs]);

  const wpmDisplay =
    sessionHits < 5 && profile.totalKeystrokes === 0 ? '—' : liveWpm;

  const liveAcc =
    sessionTotal > 0 ? Math.round((sessionHits / sessionTotal) * 100) : 100;

  return (
    <main className="trainer-page">
      {(unlockToast || imeWarning) && (
        <div className="trainer-toast-stack">
          {unlockToast && (
            <div className="unlock-toast" role="status">
              已解锁 <strong>{unlockToast.toUpperCase()}</strong>
            </div>
          )}
          {imeWarning && (
            <div className="ime-toast" role="alert">
              请切换到英文输入法
            </div>
          )}
        </div>
      )}

      {/* 核心指标与状态条 */}
      <section className="trainer-metrics">
        <div className="metric-card">
          <span className="metric-label">WPM</span>
          <strong className="metric-value accent-cyan">{wpmDisplay}</strong>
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
            {focusKey ? '特训' : '薄弱键'}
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
        <div className="stage-controls">
          <div className="wordlist-switcher" role="group" aria-label="练习词库切换">
            <button
              type="button"
              className={`wordlist-pill ${wordListMode === 'english' ? 'active' : ''}`}
              aria-pressed={wordListMode === 'english'}
              onClick={(e) => handleSwitchWordListMode('english', e.currentTarget)}
            >
              英文
            </button>
            <button
              type="button"
              className={`wordlist-pill ${wordListMode === 'pinyin' ? 'active' : ''}`}
              aria-pressed={wordListMode === 'pinyin'}
              onClick={(e) => handleSwitchWordListMode('pinyin', e.currentTarget)}
            >
              拼音声韵
            </button>
          </div>
          <label className="wpm-slider-label">
            目标 <strong>{profile.targetWpm} WPM</strong>
            <input
              type="range"
              min={20}
              max={80}
              step={5}
              value={profile.targetWpm}
              onChange={(e) => engine.setTargetWpm(Number(e.target.value))}
              onPointerUp={(e) => e.currentTarget.blur()}
            />
          </label>
          <button
            type="button"
            className="ghost-btn"
            aria-pressed={showKeyboard}
            onClick={(e) => handleToggleKeyboard(e.currentTarget)}
          >
            {showKeyboard ? '隐藏键盘' : '显示键盘'}
          </button>
          <button
            type="button"
            className="ghost-btn"
            onClick={(e) => {
              e.currentTarget.blur();
              regenerateLesson();
            }}
          >
            换一组
          </button>
        </div>

        <div ref={streamRef} className="typing-stream" aria-live="polite">
          {caretBox && (
            <span
              aria-hidden="true"
              className={`typing-caret ${caretBox.instant ? 'is-instant' : ''} ${
                hadErrorAtCursor ? 'is-error' : ''
              }`}
              style={{
                transform: `translate3d(${caretBox.x}px, ${caretBox.y}px, 0)`,
                width: `${caretBox.width}px`,
                height: `${caretBox.height}px`,
              }}
            >
              <span
                key={hadErrorAtCursor ? errorShakeNonce : 0}
                className="typing-caret-pill"
              />
            </span>
          )}
          {Array.from(lessonText.matchAll(/\S+ ?/g), (match) => (
            <span className="stream-word" key={match.index}>
              {match[0].split('').map((ch, offset) => {
                const idx = match.index + offset;
                let cls = 'char-pending';
                if (idx < cursor) cls = 'char-done';
                else if (idx === cursor) {
                  cls = hadErrorAtCursor ? 'char-current is-error' : 'char-current';
                }

                const isFocusChar = Boolean(focusKey) && idx >= cursor && ch === focusKey;
                const isWeakHighlight =
                  !focusKey && idx >= cursor && ch === weakestKey;

                return (
                  <span
                    key={idx}
                    ref={idx === cursor ? activeCharRef : undefined}
                    className={`stream-char ${cls} ${
                      isFocusChar ? 'is-focus-char' : ''
                    } ${
                      isWeakHighlight ? 'is-weak-char' : ''
                    } ${ch === ' ' ? 'is-space-char' : ''}`}
                  >
                    {ch === ' ' ? '·' : ch}
                  </span>
                );
              })}
            </span>
          ))}
        </div>
      </section>

      {showKeyboard && (
        <VirtualKeyboard
          expectedChar={expectedChar}
          lastErrorKey={lastErrorKey}
          lastHitKey={lastHitKey}
          statsMap={profile.stats}
          unlockedSet={unlockedSet}
        />
      )}

      <LetterProgressBar
        stats={allStats}
        unlockedCount={activeUnlockedCount}
        weakestKey={weakestKey}
        focusKey={focusKey}
        onSelectFocusKey={onChangeFocusKey}
      >
        <button
          type="button"
          className="ghost-btn"
          onClick={(e) => {
            e.currentTarget.blur();
            const next = engine.manualUnlockNext();
            if (next) {
              audioManager.playUnlockFanfare();
              showUnlockToast(next);
              regenerateLesson();
            }
          }}
          disabled={activeUnlockedCount >= 26}
          title="手动解锁下一个字母"
        >
          + 解锁下一个
        </button>
        <button
          type="button"
          className={`ghost-btn danger reset-btn ${
            confirmReset ? 'is-confirming' : ''
          }`}
          onClick={(e) => handleResetClick(e.currentTarget)}
          title={confirmReset ? '再次点击清空本地进度' : '清空本地盲打统计'}
        >
          {confirmReset ? '确认重置？' : '重置进度'}
        </button>
      </LetterProgressBar>
    </main>
  );
};
