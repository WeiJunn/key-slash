import React, { useCallback, useEffect, useRef, useState } from 'react';
import { chiptuneBgm } from '../audio/ChiptuneBgm';
import { KeybrEngine } from '../engine/KeybrEngine';
import { Letter } from '../engine/types';
import { RoguelikeGame } from '../game/RoguelikeGame';
import { GameOverReport, HudSnapshot } from '../game/types';
import { PostGameReport } from './PostGameReport';

interface RoguelikeArenaProps {
  engine: KeybrEngine;
  onBack: () => void;
  muted: boolean;
  onToggleMute: () => void;
  onJumpToTraining: (letter: Letter) => void;
}

const WEAPON_STAGE_LABELS = ['基础形态', '回声斩', '控场展开', '终局形态'] as const;

const INITIAL_HUD: HudSnapshot = {
  hp: 5,
  maxHp: 5,
  level: 1,
  wave: 1,
  waveProgress: 0,
  bossActive: false,
  xp: 0,
  xpToNext: 130,
  kills: 0,
  killStreak: 0,
  combo: 0,
  maxCombo: 0,
  wpm: 35,
  accuracy: 100,
  elapsedSec: 0,
  jamRemaining: 0,
  blindRemaining: 0,
  imeWarning: false,
  empUnlocked: false,
  empCooldownRatio: 0,
  empCooldownSec: 0,
  screenClearCharges: 0,
  slowMoActive: false,
  weakestKey: 'e',
  flow: 0,
  flowTarget: 100,
  weaponStage: 0,
  paused: false,
  gameOver: false,
};

function formatTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safe / 60);
  const rest = safe % 60;
  return `${String(minutes).padStart(2, '0')}:${rest.toString().padStart(2, '0')}`;
}

export const RoguelikeArena: React.FC<RoguelikeArenaProps> = ({
  engine,
  onBack,
  muted,
  onToggleMute,
  onJumpToTraining,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const gameRef = useRef<RoguelikeGame | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [bgmOn, setBgmOn] = useState(() => chiptuneBgm.isEnabled());
  const [report, setReport] = useState<GameOverReport | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const game = new RoguelikeGame(canvas, engine, {
      onHudUpdate: setHud,
      onGameOver: setReport,
    });

    gameRef.current = game;
    game.start();

    const handleResize = () => game.resize();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        game.togglePause();
        return;
      }
      game.handleKeyDown(e);
    };

    window.addEventListener('resize', handleResize);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('keydown', handleKeyDown);
      game.stop();
      gameRef.current = null;
    };
  }, [engine]);

  const handleRetry = useCallback(() => {
    setReport(null);
    gameRef.current?.start();
  }, []);

  const flowPct = hud.weaponStage === 3 ? 100 : Math.min(100, Math.round((hud.flow / Math.max(1, hud.flowTarget)) * 100));
  const stageLabel = WEAPON_STAGE_LABELS[hud.weaponStage];
  const skillKey = hud.bossActive ? 'ENTER' : 'SPACE';
  const showOnboardingHint =
    hud.wave === 1 &&
    hud.elapsedSec < 4 &&
    hud.kills === 0 &&
    !hud.paused &&
    !report;
  const showCombatIndicators =
    showOnboardingHint ||
    hud.imeWarning ||
    hud.slowMoActive ||
    hud.jamRemaining > 0 ||
    hud.blindRemaining > 0 ||
    hud.screenClearCharges > 0 ||
    hud.empUnlocked;
  const waveProgressPct = Math.round(
    Math.max(0, Math.min(1, hud.waveProgress)) * 100
  );
  const empFillPct = Math.round(
    (1 - Math.max(0, Math.min(1, hud.empCooldownRatio))) * 100
  );

  return (
    <main className="arena-page">
      <div className="arena-stage">
        <header className="combat-hud">
          <button
            type="button"
            className="hud-icon-btn"
            onClick={(e) => {
              e.currentTarget.blur();
              onBack();
            }}
            title="返回盲打训练"
            aria-label="返回盲打训练"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M20 12H4m7-7-7 7 7 7" />
            </svg>
          </button>
          <div className="hud-vitals">
            <div
              className="hp-hearts"
              aria-label={`生命值 ${hud.hp}/${hud.maxHp}`}
            >
              {Array.from({ length: hud.maxHp }).map((_, i) => (
                <svg
                  key={i}
                  className={`heart-pip ${i < hud.hp ? 'alive' : 'empty'}`}
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    d="M12 20.5s-7.5-4.7-9.6-9C.9 8.2 2.8 4.5 6.8 4.5c2.1 0 3.9 1.1 5.2 2.9 1.3-1.8 3.1-2.9 5.2-2.9 4 0 5.9 3.7 4.4 7-2.1 4.3-9.6 9-9.6 9z"
                    fill={i < hud.hp ? 'currentColor' : 'none'}
                    stroke="currentColor"
                    strokeWidth={i < hud.hp ? '1.2' : '2'}
                    strokeLinejoin="round"
                  />
                </svg>
              ))}
            </div>
            <time className="hud-timer" aria-label="生存时间">{formatTime(hud.elapsedSec)}</time>
          </div>
          <div className="hud-wave-group">
            <strong className={hud.bossActive ? 'accent-rose' : 'hud-wave'}>
              {hud.bossActive ? `Boss ${hud.wave}` : `第 ${hud.wave} 波`}
            </strong>
            <span className={`hud-stage stage-${hud.weaponStage}`}>
              {stageLabel}
            </span>
          </div>
          <div
            className={`hud-combo ${hud.combo === 0 ? 'is-idle' : ''}`}
            title="连击"
            aria-label={`连击 ${hud.combo}`}
          >
            <span className="hud-combo-label">连击</span>
            <strong>{hud.combo}</strong>
          </div>
          <div className="hud-controls">
            <button
              type="button"
              className={`hud-icon-btn ${!muted ? 'is-on' : ''}`}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              title={muted ? '开启音效' : '关闭音效'}
              aria-label={muted ? '开启音效' : '关闭音效'}
              aria-pressed={!muted}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M11 4 5 9H2v6h3l6 5z" />
                <path d={muted ? 'M16 9l6 6m0-6-6 6' : 'M15 8a6 6 0 0 1 0 8M18 4a11 11 0 0 1 0 16'} />
              </svg>
            </button>
            <button
              type="button"
              className={`hud-icon-btn ${bgmOn ? 'is-on' : ''}`}
              onClick={(e) => {
                e.currentTarget.blur();
                setBgmOn(chiptuneBgm.toggle());
              }}
              title={bgmOn ? '关闭背景音乐' : '开启背景音乐'}
              aria-label={bgmOn ? '关闭背景音乐' : '开启背景音乐'}
              aria-pressed={bgmOn}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M9 18V5l12-2v13" />
                <circle cx="6" cy="18" r="3" />
                <circle cx="18" cy="16" r="3" />
                {!bgmOn && <path d="M3 3l18 18" />}
              </svg>
            </button>
            <button
              type="button"
              className="hud-icon-btn"
              onClick={(e) => {
                e.currentTarget.blur();
                gameRef.current?.togglePause();
              }}
              title={hud.paused ? '继续战斗 (Esc)' : '暂停 (Esc)'}
              aria-label={hud.paused ? '继续战斗' : '暂停'}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                {hud.paused ? (
                  <path d="M7 4l13 8-13 8z" />
                ) : (
                  <>
                    <path d="M8 5v14" />
                    <path d="M16 5v14" />
                  </>
                )}
              </svg>
            </button>
          </div>
        </header>

        <div
          className={`hud-wave-track ${hud.bossActive ? 'is-boss' : ''}`}
          aria-hidden="true"
        >
          <span
            className="hud-wave-fill"
            style={{ width: `${waveProgressPct}%` }}
          />
        </div>

        <div className="arena-canvas-wrap">
          <canvas ref={canvasRef} className="arena-canvas" aria-label={`战场，${stageLabel}，心流 ${flowPct}%`} />

          {showCombatIndicators && (
            <div className="combat-indicators" aria-live="polite">
              {showOnboardingHint && (
                <span className="indicator-badge hint">
                  直接输入单词击杀 · Esc 暂停
                </span>
              )}
              {hud.imeWarning && (
                <span className="indicator-badge ime">
                  请切换英文输入法
                </span>
              )}
              {hud.slowMoActive && (
                <span className="indicator-badge slowmo">子弹时间</span>
              )}
              {hud.jamRemaining > 0 && (
                <span className="indicator-badge jammed">
                  卡壳 {hud.jamRemaining.toFixed(2)}s
                </span>
              )}
              {hud.blindRemaining > 0 && (
                <span className="indicator-badge jammed">
                  致盲 {hud.blindRemaining.toFixed(1)}s
                </span>
              )}
              {hud.screenClearCharges > 0 ? (
                <span className="indicator-badge emp ready">
                  <kbd>{skillKey}</kbd> 清屏 ×{hud.screenClearCharges}
                </span>
              ) : (
                hud.empUnlocked &&
                (hud.empCooldownRatio <= 0 ? (
                  <span className="indicator-badge emp ready">
                    <kbd>{skillKey}</kbd> EMP 就绪
                  </span>
                ) : (
                  <span
                    className="indicator-badge emp cooling"
                    style={
                      { '--emp-progress': `${empFillPct}%` } as React.CSSProperties
                    }
                  >
                    EMP {Math.ceil(hud.empCooldownSec)}s
                  </span>
                ))
              )}
            </div>
          )}

          {hud.killStreak >= 3 && !report && (
            <strong key={hud.killStreak} className="streak-badge" aria-label={`连杀 ${hud.killStreak}`}>
              {hud.killStreak} 连杀
            </strong>
          )}

          {hud.paused && !report && (
            <div className="modal-backdrop">
              <div className="pause-box">
                <h2>已暂停</h2>
                <dl className="pause-stats">
                  <div>
                    <dt>击杀</dt>
                    <dd>{hud.kills}</dd>
                  </div>
                  <div>
                    <dt>薄弱键</dt>
                    <dd className="accent-rose">{hud.weakestKey.toUpperCase()}</dd>
                  </div>
                  <div>
                    <dt>武器阶段</dt>
                    <dd>{stageLabel} <small>{flowPct}%</small></dd>
                  </div>
                </dl>
                <div className="pause-actions">
                  <button
                    type="button"
                    className="primary-cta-btn"
                    onClick={() => gameRef.current?.togglePause()}
                  >
                    继续战斗 (Esc)
                  </button>
                  <button type="button" className="ghost-btn large" onClick={handleRetry}>
                    重开本局
                  </button>
                  <button
                    type="button"
                    className="ghost-btn large"
                    onClick={() => onJumpToTraining(hud.weakestKey)}
                  >
                    特训 {hud.weakestKey.toUpperCase()} 键
                  </button>
                  <div className="pause-audio-row">
                    <button
                      type="button"
                      className="ghost-btn"
                      onClick={onToggleMute}
                      aria-pressed={!muted}
                    >
                      音效 {muted ? '关' : '开'}
                    </button>
                    <button
                      type="button"
                      className="ghost-btn"
                      onClick={() => setBgmOn(chiptuneBgm.toggle())}
                      aria-pressed={bgmOn}
                    >
                      音乐 {bgmOn ? '开' : '关'}
                    </button>
                  </div>
                  <button type="button" className="ghost-btn" onClick={onBack}>
                    返回盲打训练
                  </button>
                </div>
              </div>
            </div>
          )}

          {report && (
            <PostGameReport
              report={report}
              onRetry={handleRetry}
              onTrainLetter={onJumpToTraining}
            />
          )}
        </div>
      </div>
    </main>
  );
};
