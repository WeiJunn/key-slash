import React from 'react';
import { WordListMode } from '../engine/types';

export type AppMode = 'trainer' | 'roguelike';

interface TopNavProps {
  mode: AppMode;
  muted: boolean;
  unlockedCount: number;
  wordListMode: WordListMode;
  onSwitchMode: (mode: AppMode) => void;
  onToggleMute: () => void;
}

export const TopNav: React.FC<TopNavProps> = ({
  mode,
  muted,
  unlockedCount,
  wordListMode,
  onSwitchMode,
  onToggleMute,
}) => {
  return (
    <header className="top-nav">
      <div className="brand">
        <span className="brand-logo">⌨️</span>
        <div>
          <h1>KeySlash</h1>
          <span className="brand-sub">自适应盲打 · 一次性打字街机</span>
        </div>
      </div>

      <nav className="mode-tabs" aria-label="模式切换">
        <button
          type="button"
          className={`mode-tab ${mode === 'trainer' ? 'active' : ''}`}
          onClick={() => onSwitchMode('trainer')}
        >
          ⌨️ 盲打训练
        </button>
        <button
          type="button"
          className={`mode-tab combat-tab ${mode === 'roguelike' ? 'active' : ''}`}
          onClick={() => onSwitchMode('roguelike')}
        >
          ⚔️ 实战挑战
        </button>
      </nav>

      <div className="nav-right">
        <span className="nav-progress-badge">
          {wordListMode === 'pinyin' ? '拼音' : '已解锁'} {unlockedCount}/26 键
        </span>
        <button
          type="button"
          className="ghost-btn"
          onClick={onToggleMute}
          title={muted ? '开启合成音效' : '静音'}
        >
          {muted ? '🔇 已静音' : '🔊 音效开'}
        </button>
      </div>
    </header>
  );
};
