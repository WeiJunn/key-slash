import React from 'react';
import { Letter } from '../engine/types';
import { GameOverReport } from '../game/types';

interface PostGameReportProps {
  report: GameOverReport;
  onRetry: () => void;
  onTrainLetter: (letter: Letter) => void;
}

/**
 * 战后盲打诊断报告
 * 统计本局延迟最高/错误最多的字母，标明“阵亡罪魁祸首”，并提供一键跳转特训。
 */
export const PostGameReport: React.FC<PostGameReportProps> = ({
  report,
  onRetry,
  onTrainLetter,
}) => {
  const topCulprit = report.culprits[0];
  const focusKey = report.recommendedFocusKey;
  const stageLabel = ['基础形态', '回声斩', '控场展开', '终局形态'][report.weaponStage];
  const hasMissedKeys = report.culprits.some((culprit) => culprit.misses > 0);

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="report-modal">
        <div className="report-header">
          <span className="report-badge">
            {report.victory ? '挑战完成 · 本局表现' : '战斗结束 · 战后盲打诊断'}
          </span>
          <h2>
            {report.victory
              ? `存活到终局 · 武器进化 ${report.weaponStage}`
              : topCulprit && topCulprit.misses > 0
              ? `阵亡罪魁祸首：字母 [${topCulprit.letter.toUpperCase()}]`
              : topCulprit
              ? '战斗节奏失守 · 按键表现稳定'
              : report.totalKeystrokes > 0
              ? `建议回归特训：字母 [${focusKey.toUpperCase()}]`
              : '战斗结束 · 尚未建立输入节奏'}
          </h2>
          <p>
            {report.victory
              ? `你在 ${report.survivedSec}s 内完成 ${report.kills} 次处决，最高连击 ${report.maxCombo}。本局武器形态：${stageLabel}。`
              : topCulprit && topCulprit.misses > 0
              ? `本局中 [${topCulprit.letter.toUpperCase()}] 键错误 ${topCulprit.misses} 次、平均反应 ${topCulprit.avgLatencyMs}ms，导致节奏中断与卡壳。`
              : topCulprit
              ? `本局没有明显错键，[${topCulprit.letter.toUpperCase()}] 平均反应 ${topCulprit.avgLatencyMs}ms。战斗压力来自漏掉近身目标；下一局优先敲掉最靠近中心的单词。`
              : report.totalKeystrokes > 0
              ? '你的盲打节奏很稳！针对薄弱键再强化一轮即可更快解锁新字母。'
              : '本局还没有足够的击键样本。先回训练模式敲完几轮单词，再回来挑战会自动校准单词难度。'}
          </p>
        </div>

        <div className="report-stats-grid">
          <div className="r-stat">
            <span>存活时长</span>
            <strong>{report.survivedSec}s</strong>
          </div>
          <div className="r-stat">
            <span>总击杀 / 精英</span>
            <strong>
              {report.kills} <small>/ {report.eliteKills}</small>
            </strong>
          </div>
          <div className="r-stat">
            <span>实战 WPM</span>
            <strong className="accent-cyan">{report.wpm}</strong>
          </div>
          <div className="r-stat">
            <span>准确率 / 最高连击</span>
            <strong className="accent-green">
              {report.accuracy}% <small>/ {report.maxCombo}</small>
            </strong>
          </div>
          <div className="r-stat">
            <span>武器进化</span>
            <strong className="accent-amber">
              {report.weaponStage} <small>· {stageLabel}</small>
            </strong>
          </div>
        </div>

        {report.culprits.length > 0 && (
          <div className="culprit-list">
            <h3>{hasMissedKeys ? '本局高风险按键排行' : '本局按键延迟排行'}</h3>
            <div className="culprit-rows">
              {report.culprits.map((c, idx) => (
                <div key={c.letter} className="culprit-row">
                  <div className="culprit-left">
                    <span className="culprit-rank">#{idx + 1}</span>
                    <span className="culprit-key">
                      {c.letter.toUpperCase()}
                    </span>
                    <span className="culprit-detail">
                      错 {c.misses} 次 · 命中 {c.hits} 次 · 均延迟 {c.avgLatencyMs}ms
                    </span>
                  </div>
                  <button
                    type="button"
                    className="mini-train-btn"
                    onClick={() => onTrainLetter(c.letter)}
                  >
                    特训 [{c.letter.toUpperCase()}]
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="report-actions">
          <button
            type="button"
            className="primary-cta-btn"
            onClick={() => onTrainLetter(focusKey)}
          >
            🎯 一键跳转 [{focusKey.toUpperCase()}] 字母特训
          </button>
          <button type="button" className="ghost-btn large" onClick={onRetry}>
            ⚔️ 再来一局
          </button>
        </div>
      </div>
    </div>
  );
};
