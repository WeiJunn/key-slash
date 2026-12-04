import React, { useCallback, useEffect, useState } from 'react';
import { audioManager } from './audio/AudioManager';
import { RoguelikeArena } from './components/RoguelikeArena';
import { AppMode, TopNav } from './components/TopNav';
import { TypingTrainer } from './components/TypingTrainer';
import { keybrEngine } from './engine/KeybrEngine';
import { Letter } from './engine/types';

export const App: React.FC = () => {
  const [mode, setMode] = useState<AppMode>('trainer');
  const [focusKey, setFocusKey] = useState<Letter | null>(null);
  const [muted, setMuted] = useState(false);
  const [unlockedCount, setUnlockedCount] = useState(
    () => keybrEngine.getProfile().unlockedCount
  );

  useEffect(() => {
    return keybrEngine.subscribe(() => {
      setUnlockedCount(keybrEngine.getProfile().unlockedCount);
    });
  }, []);

  const handleToggleMute = useCallback(() => {
    const next = audioManager.toggleMute();
    setMuted(next);
  }, []);

  const handleJumpToTraining = useCallback((letter: Letter) => {
    setFocusKey(letter);
    setMode('trainer');
  }, []);

  return (
    <div className={`app-shell ${mode === 'roguelike' ? 'is-roguelike' : ''}`}>
      <TopNav
        mode={mode}
        muted={muted}
        unlockedCount={unlockedCount}
        onSwitchMode={setMode}
        onToggleMute={handleToggleMute}
      />

      {mode === 'trainer' ? (
        <TypingTrainer
          engine={keybrEngine}
          focusKey={focusKey}
          onChangeFocusKey={setFocusKey}
          onEnterRoguelike={() => setMode('roguelike')}
        />
      ) : (
        <RoguelikeArena
          engine={keybrEngine}
          onJumpToTraining={handleJumpToTraining}
        />
      )}
    </div>
  );
};

export default App;
