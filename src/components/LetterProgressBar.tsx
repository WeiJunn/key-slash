import React from 'react';
import { KeyStat, LETTER_UNLOCK_ORDER, Letter } from '../engine/types';

interface LetterProgressBarProps {
  children: React.ReactNode;
  stats: KeyStat[];
  unlockedCount: number;
  weakestKey: Letter;
  focusKey: Letter | null;
  onSelectFocusKey: (letter: Letter | null) => void;
}

/** 根据熟练度映射状态等级：未解锁灰 -> 薄弱红 -> 一般黄 -> 达标绿 */
function getTierClass(unlocked: boolean, stat: KeyStat): string {
  if (!unlocked) return 'tier-locked';
  if (stat.proficiency >= 0.95) return 'tier-mastered';
  if (stat.proficiency >= 0.5) return 'tier-mid';
  return 'tier-weak';
}

export const LetterProgressBar: React.FC<LetterProgressBarProps> = ({
  children,
  stats,
  unlockedCount,
  weakestKey,
  focusKey,
  onSelectFocusKey,
}) => {
  return (
    <section className="letter-bar-wrapper" aria-label="26 字母熟练度进度">
      <div className="letter-bar-header">
        <div className="letter-meta">
          <span className="letter-count" title="已解锁字母熟练度均达到 95% 后自动解锁下一键">
            字母进度 {unlockedCount}/{LETTER_UNLOCK_ORDER.length}
          </span>
          <span className="letter-hint">
            {focusKey
              ? `特训 ${focusKey.toUpperCase()} 中`
              : '点击已解锁字母可特训'}
          </span>
        </div>
        <div className="letter-actions">
          {focusKey && (
            <button
              type="button"
              className="clear-focus-btn"
              onClick={(e) => {
                e.currentTarget.blur();
                onSelectFocusKey(null);
              }}
            >
              退出特训 · Esc
            </button>
          )}
          {children}
        </div>
      </div>

      <div className="letter-tiles">
        {stats.map((stat, index) => {
          const unlocked = index < unlockedCount;
          const isWeakest = unlocked && !focusKey && stat.letter === weakestKey;
          const isFocused = unlocked && stat.letter === focusKey;
          const tier = getTierClass(unlocked, stat);
          const pct = Math.round(stat.proficiency * 100);

          return (
            <button
              key={stat.letter}
              type="button"
              disabled={!unlocked}
              aria-pressed={isFocused}
              aria-label={unlocked ? `特训 ${stat.letter.toUpperCase()}，熟练度 ${pct}%` : `${stat.letter.toUpperCase()} 未解锁`}
              onClick={(e) => {
                e.currentTarget.blur();
                if (!unlocked) return;
                onSelectFocusKey(isFocused ? null : stat.letter);
              }}
              className={`letter-tile ${tier} ${isWeakest ? 'is-weakest' : ''} ${
                isFocused ? 'is-focused' : ''
              }`}
              title={
                unlocked
                  ? `${stat.letter.toUpperCase()} · 熟练度 ${pct}% · ${stat.wpm} WPM · 准确率 ${Math.round(
                      stat.emaAccuracy * 100
                    )}% · 样本 ${stat.samples}（点击切换特训）`
                  : `${stat.letter.toUpperCase()} · 未解锁（当前所有已解锁字母均达 95% 后自动解锁）`
              }
            >
              <span className="tile-char">{stat.letter.toUpperCase()}</span>
              <span className="tile-bar">
                <span
                  className="tile-bar-fill"
                  style={{ width: unlocked ? `${pct}%` : '0%' }}
                />
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
};
