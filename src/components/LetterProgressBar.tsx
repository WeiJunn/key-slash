import React from 'react';
import { KeyStat, LETTER_UNLOCK_ORDER, Letter } from '../engine/types';

interface LetterProgressBarProps {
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
  stats,
  unlockedCount,
  weakestKey,
  focusKey,
  onSelectFocusKey,
}) => {
  return (
    <section className="letter-bar-wrapper" aria-label="26 字母熟练度进度">
      <div className="letter-bar-header">
        <div className="letter-bar-title">
          <span className="badge-dot" />
          <span>高频字母渐进路线</span>
          <span className="letter-count">
            已解锁 {unlockedCount} / {LETTER_UNLOCK_ORDER.length}
          </span>
        </div>
        <div className="letter-bar-legend">
          <span className="legend-item">
            <i className="swatch tier-locked" />未解锁
          </span>
          <span className="legend-item">
            <i className="swatch tier-weak" />薄弱
          </span>
          <span className="legend-item">
            <i className="swatch tier-mid" />成长中
          </span>
          <span className="legend-item">
            <i className="swatch tier-mastered" />达标 (≥95%)
          </span>
          {focusKey && (
            <button
              type="button"
              className="clear-focus-btn"
              onClick={() => onSelectFocusKey(null)}
            >
              退出 [{focusKey.toUpperCase()}] 特训
            </button>
          )}
        </div>
      </div>

      <div className="letter-tiles">
        {stats.map((stat, index) => {
          const unlocked = index < unlockedCount;
          const isWeakest = unlocked && stat.letter === weakestKey;
          const isFocused = unlocked && stat.letter === focusKey;
          const tier = getTierClass(unlocked, stat);
          const pct = Math.round(stat.proficiency * 100);

          return (
            <button
              key={stat.letter}
              type="button"
              disabled={!unlocked}
              onClick={() => {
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
              {isWeakest && !focusKey && (
                <span className="tile-tag" aria-label="薄弱键">
                  弱
                </span>
              )}
              {isFocused && (
                <span className="tile-tag focus" aria-label="特训中">
                  训
                </span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
};
