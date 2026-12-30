import React, { useCallback, useState } from 'react';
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
      {mode === 'trainer' ? (
        <>
          <TopNav
            mode={mode}
            muted={muted}
            onSwitchMode={setMode}
            onToggleMute={handleToggleMute}
          />
          <TypingTrainer
            engine={keybrEngine}
            focusKey={focusKey}
            onChangeFocusKey={setFocusKey}
          />
        </>
      ) : (
        <RoguelikeArena
          engine={keybrEngine}
          onBack={() => setMode('trainer')}
          muted={muted}
          onToggleMute={handleToggleMute}
          onJumpToTraining={handleJumpToTraining}
        />
      )}
    </div>
  );
};

export default App;
