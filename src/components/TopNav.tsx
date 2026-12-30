import React from 'react';

export type AppMode = 'trainer' | 'roguelike';

interface TopNavProps {
  mode: AppMode;
  muted: boolean;
  onSwitchMode: (mode: AppMode) => void;
  onToggleMute: () => void;
}

export const TopNav: React.FC<TopNavProps> = ({
  mode,
  muted,
  onSwitchMode,
  onToggleMute,
}) => {
  return (
    <header className="top-nav">
      <div className="brand">
        <h1>KeySlash</h1>
      </div>

      <nav className="mode-tabs" aria-label="模式切换">
        <button
          type="button"
          className={`mode-tab ${mode === 'trainer' ? 'active' : ''}`}
          onClick={(e) => {
            e.currentTarget.blur();
            onSwitchMode('trainer');
          }}
        >
          盲打训练
        </button>
        <button
          type="button"
          className={`mode-tab combat-tab ${mode === 'roguelike' ? 'active' : ''}`}
          onClick={(e) => {
            e.currentTarget.blur();
            onSwitchMode('roguelike');
          }}
        >
          实战挑战
        </button>
      </nav>

      <button
        type="button"
        className="ghost-btn sound-toggle"
        aria-label={muted ? '开启音效' : '静音'}
        onClick={(e) => {
          e.currentTarget.blur();
          onToggleMute();
        }}
        title={muted ? '开启音效' : '静音'}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M11 4 5 9H2v6h3l6 5z" />
          <path d={muted ? 'M16 9l6 6m0-6-6 6' : 'M15 8a6 6 0 0 1 0 8M18 4a11 11 0 0 1 0 16'} />
        </svg>
      </button>
    </header>
  );
};
