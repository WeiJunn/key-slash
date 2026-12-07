import React, { useCallback, useEffect, useRef, useState } from 'react';
import { chiptuneBgm } from '../audio/ChiptuneBgm';
import { KeybrEngine } from '../engine/KeybrEngine';
import { Letter } from '../engine/types';
import { RoguelikeGame } from '../game/RoguelikeGame';
import { GameOverReport, HudSnapshot } from '../game/types';
import { getStarterWeaponForHero } from '../game/weapons';
import { PostGameReport } from './PostGameReport';

interface RoguelikeArenaProps {
  engine: KeybrEngine;
  onJumpToTraining: (letter: Letter) => void;
}

const WEAPON_STAGE_LABELS = ['基础形态', '回声斩', '控场展开', '终局形态'] as const;

const INITIAL_HUD: HudSnapshot = {
  heroId: 'samurai',
  heroName: '浪人武士 · 马克',
  hp: 5,
  maxHp: 5,
  level: 1,
  wave: 1,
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
  empUnlocked: false,
  empCooldownRatio: 0,
  screenClearCharges: 0,
  slowMoActive: false,
  weakestKey: 'e',
  flow: 0,
  flowTarget: 100,
  weaponStage: 0,
  weapons: [getStarterWeaponForHero('samurai')],
  activeWeaponIndex: 0,
  paused: false,
  gameOver: false,
};

function formatTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safe / 60);
  const rest = safe % 60;
  return `${minutes}:${rest.toString().padStart(2, '0')}`;
}

export const RoguelikeArena: React.FC<RoguelikeArenaProps> = ({
  engine,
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
    game.start('samurai');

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
    gameRef.current?.start('samurai');
  }, []);

  const flowPct = Math.min(100, Math.round((hud.flow / Math.max(1, hud.flowTarget)) * 100));
  const currentWeapon = hud.weapons[0] ?? getStarterWeaponForHero('samurai');
  const stageLabel = WEAPON_STAGE_LABELS[hud.weaponStage];
  const showCombatIndicators =
    hud.slowMoActive ||
    hud.jamRemaining > 0 ||
    hud.blindRemaining > 0 ||
    hud.screenClearCharges > 0 ||
    (hud.empUnlocked && hud.empCooldownRatio <= 0);

  return (
    <main className="arena-page">
      <div className="arena-stage">
        <header className="combat-hud">
          <div className="hud-vitals">
            <div
              className="hp-hearts"
              aria-label={`生命值 ${hud.hp}/${hud.maxHp}`}
            >
              {Array.from({ length: hud.maxHp }).map((_, i) => (
                <span
                  key={i}
                  className={`heart-pip ${i < hud.hp ? 'alive' : 'empty'}`}
                >
                  ♥
                </span>
              ))}
            </div>
            <div className="hud-timer">
              <span className="hud-stat-label">生存</span>
              <strong>{formatTime(hud.elapsedSec)}</strong>
            </div>
          </div>

          <div className="hud-stats">
            <span className={`hud-stat ${hud.bossActive ? 'is-boss' : ''}`}>
              <span className="hud-stat-label">{hud.bossActive ? 'Boss' : '波次'}</span>
              <strong>{hud.wave}</strong>
            </span>
            <span className="hud-stat is-combo">
              <span className="hud-stat-label">连击</span>
              <strong>{hud.combo}</strong>
            </span>
            <span className="hud-stat">
              <span className="hud-stat-label">击杀</span>
              <strong>{hud.kills}</strong>
            </span>
            <span className="hud-stat is-weak">
              <span className="hud-stat-label">薄弱</span>
              <strong>{hud.weakestKey.toUpperCase()}</strong>
            </span>
          </div>

          <div
            className={`hud-weapon stage-${hud.weaponStage} ${
              currentWeapon.evolved ? 'is-evolved' : ''
            }`}
            style={{ '--rarity-color': currentWeapon.rarityColor } as React.CSSProperties}
            title={`${currentWeapon.name} · ${stageLabel} · 心流 ${flowPct}%`}
          >
            <span className="hud-weapon-icon">
              <img
                src={currentWeapon.iconSrc}
                alt={currentWeapon.name}
                className="pixel-weapon-icon hud-weapon-img"
              />
            </span>
            <span className="hud-weapon-copy">
              <span className="hud-weapon-line">
                <strong
                  className="hud-weapon-name"
                  style={{
                    color: currentWeapon.evolved ? '#fde047' : currentWeapon.rarityColor,
                  }}
                >
                  {currentWeapon.name}
                </strong>
                <span className="hud-stage-chip">{stageLabel}</span>
              </span>
              <span className="hud-flow-row">
                <span className="hud-flow-label">心流</span>
                <span
                  className="hud-flow-track"
                  role="progressbar"
                  aria-label="心流"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={flowPct}
                >
                  <span className="hud-flow-fill" style={{ width: `${flowPct}%` }} />
                </span>
                <span className="hud-flow-pct">{flowPct}%</span>
              </span>
            </span>
          </div>

          <div className="hud-controls">
            <button
              type="button"
              className={`hud-icon-btn ${bgmOn ? 'is-on' : ''}`}
              onClick={() => setBgmOn(chiptuneBgm.toggle())}
              title="独立开关 8-bit 街机背景音乐"
              aria-label={bgmOn ? '关闭背景音乐' : '开启背景音乐'}
              aria-pressed={bgmOn}
            >
              {bgmOn ? '♫' : '🔇'}
            </button>
            <button
              type="button"
              className="hud-icon-btn"
              onClick={() => gameRef.current?.togglePause()}
              title={hud.paused ? '继续战斗 (Esc)' : '暂停 (Esc)'}
              aria-label={hud.paused ? '继续战斗' : '暂停'}
            >
              {hud.paused ? '▶' : '⏸'}
            </button>
            <button
              type="button"
              className="hud-icon-btn"
              onClick={handleRetry}
              title="重开本局"
              aria-label="重开本局"
            >
              ↻
            </button>
          </div>
        </header>

        <div className="arena-canvas-wrap">
          <canvas ref={canvasRef} className="arena-canvas" />

          {showCombatIndicators && (
            <div className="combat-indicators" aria-live="polite">
              {hud.slowMoActive && (
                <span className="indicator-badge slowmo">🎯 心流子弹时间</span>
              )}
              {hud.jamRemaining > 0 && (
                <span className="indicator-badge jammed">
                  ⚠️ 卡壳 {hud.jamRemaining.toFixed(2)}s
                </span>
              )}
              {hud.blindRemaining > 0 && (
                <span className="indicator-badge jammed">
                  👁️ 致盲 {hud.blindRemaining.toFixed(1)}s
                </span>
              )}
              {hud.screenClearCharges > 0 ? (
                <span className="indicator-badge emp ready">
                  🌟 [SPACE] 全屏清屏 ×{hud.screenClearCharges}
                </span>
              ) : (
                hud.empUnlocked &&
                hud.empCooldownRatio <= 0 && (
                  <span className="indicator-badge emp ready">💥 [SPACE] EMP</span>
                )
              )}
            </div>
          )}

          {hud.killStreak >= 3 && !report && (
            <div
              key={hud.killStreak}
              className={`streak-badge ${
                hud.killStreak >= 25
                  ? 'tier-god'
                  : hud.killStreak >= 16
                  ? 'tier-master'
                  : hud.killStreak >= 10
                  ? 'tier-rampage'
                  : hud.killStreak >= 6
                  ? 'tier-iron'
                  : 'tier-hot'
              }`}
              aria-live="polite"
            >
              <span className="streak-title">
                {hud.killStreak >= 25
                  ? '🌟 GODLIKE'
                  : hud.killStreak >= 16
                  ? '👑 剑圣降临'
                  : hud.killStreak >= 10
                  ? '⚔️ 狂暴无双'
                  : hud.killStreak >= 6
                  ? '🔥 斩铁连击'
                  : '⚡ 势如破竹'}
              </span>
              <strong className="streak-num">{hud.killStreak} 连杀</strong>
            </div>
          )}

          {hud.paused && !report && (
            <div className="modal-backdrop">
              <div className="pause-box">
                <h2>战斗已暂停</h2>
                <p>
                  本局只有打字和自动进化，不会弹出升级选择。继续后保持节奏即可。
                </p>
                <div className="pause-actions">
                  <button
                    type="button"
                    className="primary-cta-btn"
                    onClick={() => gameRef.current?.togglePause()}
                  >
                    继续战斗
                  </button>
                  <button
                    type="button"
                    className="ghost-btn large"
                    onClick={() => onJumpToTraining(hud.weakestKey)}
                  >
                    返回盲打训练（薄弱键 {hud.weakestKey.toUpperCase()}）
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
