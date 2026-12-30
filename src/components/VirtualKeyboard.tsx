import React from 'react';
import { KeyStat } from '../engine/types';

type FingerId =
  | 'l-pinky'
  | 'l-ring'
  | 'l-middle'
  | 'l-index'
  | 'r-index'
  | 'r-middle'
  | 'r-ring'
  | 'r-pinky'
  | 'thumb';

interface KeyDef {
  key: string;
  label: string;
  finger: FingerId;
  home?: boolean;
  wide?: boolean;
}

const FINGER_NAMES: Record<FingerId, string> = {
  'l-pinky': '左手小指',
  'l-ring': '左手无名指',
  'l-middle': '左手中指',
  'l-index': '左手食指',
  'r-index': '右手食指',
  'r-middle': '右手中指',
  'r-ring': '右手无名指',
  'r-pinky': '右手小指',
  thumb: '双拇指',
};

const KEYBOARD_ROWS: KeyDef[][] = [
  [
    { key: 'q', label: 'Q', finger: 'l-pinky' },
    { key: 'w', label: 'W', finger: 'l-ring' },
    { key: 'e', label: 'E', finger: 'l-middle' },
    { key: 'r', label: 'R', finger: 'l-index' },
    { key: 't', label: 'T', finger: 'l-index' },
    { key: 'y', label: 'Y', finger: 'r-index' },
    { key: 'u', label: 'U', finger: 'r-index' },
    { key: 'i', label: 'I', finger: 'r-middle' },
    { key: 'o', label: 'O', finger: 'r-ring' },
    { key: 'p', label: 'P', finger: 'r-pinky' },
  ],
  [
    { key: 'a', label: 'A', finger: 'l-pinky' },
    { key: 's', label: 'S', finger: 'l-ring' },
    { key: 'd', label: 'D', finger: 'l-middle' },
    { key: 'f', label: 'F', finger: 'l-index', home: true },
    { key: 'g', label: 'G', finger: 'l-index' },
    { key: 'h', label: 'H', finger: 'r-index' },
    { key: 'j', label: 'J', finger: 'r-index', home: true },
    { key: 'k', label: 'K', finger: 'r-middle' },
    { key: 'l', label: 'L', finger: 'r-ring' },
    { key: ';', label: ';', finger: 'r-pinky' },
  ],
  [
    { key: 'z', label: 'Z', finger: 'l-pinky' },
    { key: 'x', label: 'X', finger: 'l-ring' },
    { key: 'c', label: 'C', finger: 'l-middle' },
    { key: 'v', label: 'V', finger: 'l-index' },
    { key: 'b', label: 'B', finger: 'l-index' },
    { key: 'n', label: 'N', finger: 'r-index' },
    { key: 'm', label: 'M', finger: 'r-index' },
    { key: ',', label: ',', finger: 'r-middle' },
    { key: '.', label: '.', finger: 'r-ring' },
    { key: '/', label: '/', finger: 'r-pinky' },
  ],
  [{ key: ' ', label: 'SPACE', finger: 'thumb', wide: true }],
];

const KEY_TO_FINGER: Record<string, FingerId> = {};
for (const row of KEYBOARD_ROWS) {
  for (const def of row) {
    KEY_TO_FINGER[def.key] = def.finger;
  }
}

interface VirtualKeyboardProps {
  expectedChar: string;
  lastErrorKey: string | null;
  lastHitKey?: string | null;
  statsMap: Record<string, KeyStat>;
  unlockedSet: Set<string>;
}

export const VirtualKeyboard: React.FC<VirtualKeyboardProps> = ({
  expectedChar,
  lastErrorKey,
  lastHitKey = null,
  statsMap,
  unlockedSet,
}) => {
  const expectedLower = expectedChar.toLowerCase();
  const activeFinger = KEY_TO_FINGER[expectedLower];
  const expectedDisplay = expectedLower === ' ' ? 'SPACE' : expectedLower.toUpperCase();

  // 计算当前待敲按键的提示透明度：随熟练度提升逐渐淡化，培养肌肉记忆
  const expectedStat = statsMap[expectedLower];
  const hintOpacity = expectedStat
    ? Math.max(0.22, 1 - expectedStat.proficiency * 0.78)
    : 0.9;

  return (
    <section className="vkb-container" aria-label="八指分区虚拟键盘">
      <div
        className={`vkb-finger-guide ${activeFinger ? `finger-${activeFinger}` : ''}`}
      >
        {activeFinger && (
          <>
            <span className="vkb-finger-dot" aria-hidden="true" />
            <span>
              {FINGER_NAMES[activeFinger]} · {expectedDisplay}
            </span>
          </>
        )}
      </div>

      <div className="vkb-rows">
        {KEYBOARD_ROWS.map((row, rowIdx) => (
          <div key={rowIdx} className={`vkb-row row-${rowIdx}`}>
            {row.map((def) => {
              const isTarget = def.key === expectedLower;
              const isError = lastErrorKey === def.key;
              const isHit = !isError && lastHitKey === def.key;
              const isLetter = /^[a-z]$/.test(def.key);
              const isSpace = def.key === ' ';
              const isInactive = !isLetter && !isSpace;
              const isUnlocked = isSpace || (isLetter && unlockedSet.has(def.key));
              const keyStat = isLetter ? statsMap[def.key] : undefined;
              // 键帽颜色引导透明度：随该键熟练度自然淡出
              const zoneAlpha = keyStat
                ? Math.max(0.18, 1 - keyStat.proficiency * 0.72)
                : 0.65;

              return (
                <div
                  key={def.key}
                  className={`vkb-key finger-${def.finger} ${
                    def.wide ? 'is-space' : ''
                  } ${isTarget ? 'is-target' : ''} ${
                    isError ? 'is-error' : ''
                  } ${isHit ? 'is-hit' : ''} ${
                    isInactive ? 'is-inactive' : !isUnlocked ? 'is-locked' : ''
                  }`}
                  style={
                    {
                      '--zone-alpha': zoneAlpha,
                      '--hint-opacity': isTarget ? hintOpacity : 1,
                    } as React.CSSProperties
                  }
                >
                  <span className="vkb-key-label">{def.label}</span>
                  {def.home && <span className="vkb-home-bump" />}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
};
