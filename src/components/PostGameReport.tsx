import React, { useEffect, useRef } from 'react';
import { Letter } from '../engine/types';
import { GameOverReport } from '../game/types';

interface PostGameReportProps {
  report: GameOverReport;
  onRetry: () => void;
  onTrainLetter: (letter: Letter) => void;
}

export const PostGameReport: React.FC<PostGameReportProps> = ({
  report,
  onRetry,
  onTrainLetter,
}) => {
  const focusKey = report.recommendedFocusKey;
  const readyRef = useRef(false);

  useEffect(() => {
    readyRef.current = false;
    const guardTimer = window.setTimeout(() => {
      readyRef.current = true;
    }, 350);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (!readyRef.current || e.ctrlKey || e.metaKey || e.altKey || e.repeat) {
        return;
      }
      if (e.key === 'Enter') {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'BUTTON') return;
        e.preventDefault();
        onRetry();
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        onRetry();
      } else if (e.key === 't' || e.key === 'T') {
        e.preventDefault();
        onTrainLetter(focusKey);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(guardTimer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [focusKey, onRetry, onTrainLetter]);

  const stats = [
    ['波次', report.wave],
    ['Boss 击杀', report.bossKills],
    ['击杀', report.kills],
    ['存活', `${report.survivedSec}s`],
    ['WPM', report.wpm],
    ['准确率', `${report.accuracy}%`],
    ['最高连击', report.maxCombo],
    ['击键', report.totalKeystrokes],
  ];

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="report-title">
      <div className="report-modal">
        <div className="report-header">
          <h2 id="report-title">
            {report.victory ? '挑战成功' : '战斗结束'}
            {report.isNewRecord && <span className="report-record-pill">新纪录</span>}
          </h2>
          {report.bestWave > 0 && (
            <p className="report-best-line">
              历史最高第 {report.bestWave} 波 · {report.bestKills} 击杀
            </p>
          )}
        </div>

        <dl className="report-stats-grid">
          {stats.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>

        {report.culprits.length > 0 && (
          <table className="culprit-list">
            <thead>
              <tr>
                <th>按键</th>
                <th>失误</th>
                <th>错误率</th>
                <th>命中</th>
                <th>平均延迟</th>
                <th aria-label="操作" />
              </tr>
            </thead>
            <tbody>
              {report.culprits.map((c, idx) => (
                <tr key={c.letter} className={idx === 0 ? 'is-top-culprit' : ''}>
                  <th scope="row"><span className="culprit-key">{c.letter.toUpperCase()}</span></th>
                  <td>{c.misses}</td>
                  <td>{Math.round(c.errorRate * 100)}%</td>
                  <td>{c.hits}</td>
                  <td>{c.avgLatencyMs} ms</td>
                  <td>
                    <button
                      type="button"
                      className="mini-train-btn"
                      aria-label={`特训 ${c.letter.toUpperCase()} 键`}
                      onClick={() => onTrainLetter(c.letter)}
                    >
                      特训
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <div className="report-actions">
          <button
            type="button"
            className="primary-cta-btn"
            onClick={() => onTrainLetter(focusKey)}
          >
            特训 {focusKey.toUpperCase()} 键 <kbd className="btn-kbd">T</kbd>
          </button>
          <button type="button" className="ghost-btn large" onClick={onRetry}>
            再来一局 <kbd className="btn-kbd">Enter</kbd>
          </button>
        </div>
      </div>
    </div>
  );
};
