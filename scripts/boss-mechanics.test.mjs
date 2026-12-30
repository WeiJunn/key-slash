import assert from 'node:assert/strict';
import test from 'node:test';

import {
  applyBossSkillMistakePenalty,
  BOSS_CRYSTAL_COUNT,
  BOSS_CRYSTAL_WORD_MAX_LEN,
  BOSS_CRYSTAL_WORD_MIN_LEN,
  BOSS_ENRAGED_CD_TICK_SCALE,
  BOSS_INTERMISSION_INITIAL_HARASS_CD,
  BOSS_MINION_CAP,
  BOSS_MISTAKE_CD_PENALTY,
  BOSS_P2_INITIAL_SKILL_CD,
  BOSS_SKILL_COOLDOWN_MAX,
  BOSS_SKILL_INITIAL_COOLDOWN,
  BOSS_SKILL_KITS,
  BOSS_SPAWN_GRACE_SEC,
  BOSS_SPAWN_GRACE_SPEED_SCALE,
  BOSS_SPLIT_COUNT,
  buildBossPhrase,
  getBossNextSkillPreview,
  getBossPatrolBounds,
  getBossSkillKit,
  getBossSkillLabel,
  getPerimeterPoint,
  getSpriteAnchorOffset,
  getWaveConfig,
  getWaveBossKind,
  getWaveBossName,
  WAVE_BOSS_ROTATION,
  pickShortMissileWord,
  pickThreeLetterWord,
  pickTwoLetterWord,
  resolveSpacebarAction,
  tickBossSkillCooldown,
} from '../src/game/bossMechanics.ts';
import { CLEAN_WORD_LIST } from '../src/engine/wordlist.ts';

const INITIAL_LETTERS = ['e', 'n', 'i', 't', 'r', 'l'];

test('wave boss rotation cycles golem, executioner, bringer and nightborne in order', () => {
  assert.deepEqual(WAVE_BOSS_ROTATION, [
    'boss_golem',
    'boss_executioner',
    'boss_bringer',
    'boss_nightborne',
  ]);
  assert.deepEqual(
    [1, 2, 3, 4, 5, 6, 7, 8, 9].map(getWaveBossKind),
    [
      'boss_golem',
      'boss_executioner',
      'boss_bringer',
      'boss_nightborne',
      'boss_golem',
      'boss_executioner',
      'boss_bringer',
      'boss_nightborne',
      'boss_golem',
    ]
  );
});

test('wave boss kind normalizes invalid wave numbers and remains deterministic', () => {
  assert.equal(getWaveBossKind(0), 'boss_golem');
  assert.equal(getWaveBossKind(-7), 'boss_golem');
  assert.equal(getWaveBossKind(1.9), 'boss_golem');
  assert.equal(getWaveBossKind(2.9), 'boss_executioner');
  assert.equal(getWaveBossKind(Number.NaN), 'boss_golem');
  assert.equal(getWaveBossKind(13), 'boss_golem');
  assert.equal(getWaveBossKind(14), 'boss_executioner');
});

test('wave boss names match the four rotating bosses', () => {
  assert.equal(getWaveBossName('boss_golem'), '远古机甲石魔');
  assert.equal(getWaveBossName('boss_executioner'), '亡灵处刑者');
  assert.equal(getWaveBossName('boss_bringer'), '死亡使者');
  assert.equal(getWaveBossName('boss_nightborne'), '暗夜魔剑士');
});

function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

test('Boss phrases always use 2-3 space-joined unlocked words within 7-14 chars', () => {
  const random = seededRandom(7);
  for (let i = 0; i < 300; i++) {
    const exclude = new Set(
      INITIAL_LETTERS.filter(() => random() < 0.35)
    );
    const weakestKey = INITIAL_LETTERS[i % INITIAL_LETTERS.length];
    const phrase = buildBossPhrase({
      words: CLEAN_WORD_LIST,
      unlockedLetters: INITIAL_LETTERS,
      excludeInitials: exclude,
      weakestKey,
      random,
    });

    const words = phrase.split(' ');
    assert.ok([2, 3].includes(words.length), `word count: ${phrase}`);
    assert.ok(words.every((word) => word.length >= 3), `word length: ${phrase}`);
    assert.ok(phrase.length >= 7 && phrase.length <= 14, `total length: ${phrase}`);
    assert.ok(!exclude.has(phrase[0]), `first initial ${phrase[0]} excluded`);
    assert.ok(phrase.includes(weakestKey), `missing weakest key ${weakestKey}: ${phrase}`);

    for (const ch of phrase.replaceAll(' ', '')) {
      assert.ok(INITIAL_LETTERS.includes(ch), `unlocked letter only: ${phrase}`);
    }
  }
});

test('Boss phrase fallback still joins words with a space and respects first initial', () => {
  const phrase = buildBossPhrase({
    words: ['ant'],
    unlockedLetters: ['a', 'n', 't'],
    excludeInitials: new Set(['a']),
    weakestKey: 'n',
    random: () => 0,
  });
  assert.equal(phrase.split(' ').length, 2);
  assert.ok(phrase.includes(' '));
  assert.notEqual(phrase[0], 'a');
});

test('3-letter minion picker only returns length-3 words with free initials', () => {
  const random = seededRandom(11);
  const dictionary = CLEAN_WORD_LIST.filter((word) => word.length === 3);
  for (let i = 0; i < 300; i++) {
    const unlocked = INITIAL_LETTERS.slice(0, 3 + (i % 4));
    const occupied = new Set(
      unlocked.filter(() => random() < 0.45)
    );
    const word = pickThreeLetterWord({
      words: dictionary,
      unlockedLetters: unlocked,
      excludeInitials: occupied,
      random,
    });
    if (word === null) {
      assert.ok(
        unlocked.every((letter) => occupied.has(letter)),
        'null only when every unlocked initial is occupied'
      );
      continue;
    }
    assert.equal(word.length, 3, `strict length 3: ${word}`);
    assert.ok(!occupied.has(word[0]), `initial not occupied: ${word}`);
    for (const ch of word) {
      assert.ok(unlocked.includes(ch), `unlocked letter only: ${word}`);
    }
  }
});

test('3-letter minion picker synthesizes a unique-initial fallback and can return null', () => {
  const fallback = pickThreeLetterWord({
    words: ['ten'],
    unlockedLetters: INITIAL_LETTERS,
    excludeInitials: new Set(['t']),
    random: () => 0,
  });
  assert.equal(fallback.length, 3);
  assert.notEqual(fallback[0], 't');
  for (const ch of fallback) {
    assert.ok(INITIAL_LETTERS.includes(ch));
  }

  const impossible = pickThreeLetterWord({
    words: ['ten'],
    unlockedLetters: ['e', 'n'],
    excludeInitials: new Set(['e', 'n']),
  });
  assert.equal(impossible, null);
});

test('mistake penalty clamps Boss skill CD at zero and triggers a cast on next tick', () => {
  assert.equal(BOSS_MISTAKE_CD_PENALTY, 1.0);
  assert.equal(
    applyBossSkillMistakePenalty(BOSS_SKILL_INITIAL_COOLDOWN),
    BOSS_SKILL_INITIAL_COOLDOWN - BOSS_MISTAKE_CD_PENALTY
  );
  assert.equal(applyBossSkillMistakePenalty(0.8), 0);
  assert.equal(applyBossSkillMistakePenalty(0), 0);

  const punished = applyBossSkillMistakePenalty(0.8);
  const tick = tickBossSkillCooldown(
    punished,
    BOSS_SKILL_COOLDOWN_MAX,
    1 / 60,
    false
  );
  assert.equal(tick.cast, true);
  assert.equal(tick.cooldown, BOSS_SKILL_COOLDOWN_MAX);
});

test('Boss skill cooldown advances slower while frozen', () => {
  const normal = tickBossSkillCooldown(5, BOSS_SKILL_COOLDOWN_MAX, 1, false);
  const frozen = tickBossSkillCooldown(5, BOSS_SKILL_COOLDOWN_MAX, 1, true);
  assert.equal(normal.cooldown, 4);
  assert.equal(frozen.cooldown, 4.58);
  assert.equal(normal.cast, false);
  assert.equal(frozen.cast, false);
});

test('Spacebar routing consumes spaces before EMP but still allows EMP otherwise', () => {
  assert.equal(
    resolveSpacebarAction({
      jamActive: false,
      lockedExpectsSpace: true,
      hasLock: true,
      visibleEnemyExpectsSpace: false,
    }),
    'space'
  );
  assert.equal(
    resolveSpacebarAction({
      jamActive: true,
      lockedExpectsSpace: true,
      hasLock: true,
      visibleEnemyExpectsSpace: false,
    }),
    'jam'
  );
  assert.equal(
    resolveSpacebarAction({
      jamActive: false,
      lockedExpectsSpace: false,
      hasLock: false,
      visibleEnemyExpectsSpace: true,
    }),
    'space'
  );
  assert.equal(
    resolveSpacebarAction({
      jamActive: false,
      lockedExpectsSpace: false,
      hasLock: false,
      visibleEnemyExpectsSpace: false,
    }),
    'emp'
  );
  assert.equal(
    resolveSpacebarAction({
      jamActive: false,
      lockedExpectsSpace: false,
      hasLock: true,
      visibleEnemyExpectsSpace: true,
    }),
    'emp'
  );
  assert.equal(
    resolveSpacebarAction({
      jamActive: true,
      lockedExpectsSpace: false,
      hasLock: false,
      visibleEnemyExpectsSpace: false,
    }),
    'emp'
  );
  assert.equal(
    resolveSpacebarAction({
      jamActive: false,
      lockedExpectsSpace: false,
      hasLock: false,
      visibleEnemyExpectsSpace: false,
      spaceGuardActive: true,
    }),
    'ignore'
  );
  assert.equal(
    resolveSpacebarAction({
      jamActive: false,
      lockedExpectsSpace: true,
      hasLock: true,
      visibleEnemyExpectsSpace: false,
      spaceGuardActive: true,
    }),
    'space'
  );
  assert.equal(
    resolveSpacebarAction({
      jamActive: false,
      lockedExpectsSpace: false,
      hasLock: false,
      visibleEnemyExpectsSpace: true,
      spaceGuardActive: true,
    }),
    'space'
  );
  assert.equal(
    resolveSpacebarAction({
      jamActive: true,
      lockedExpectsSpace: true,
      hasLock: true,
      visibleEnemyExpectsSpace: false,
      spaceGuardActive: true,
    }),
    'jam'
  );
});

test('endless wave config scales quota, boss phases, cooldowns and missiles', () => {
  assert.deepEqual(getWaveConfig(1), {
    quota: 10,
    bossPhases: 4,
    bossSkillCooldownMax: 10.5,
    bossSkillInitialCooldown: 5.2,
    missileCount: 2,
    crystalDuration: 12,
    harassInterval: 4.8,
    beamChargeDuration: 5.2,
    blindDuration: 3.4,
  });
  assert.equal(getWaveConfig(2).quota, 14);
  assert.equal(getWaveConfig(3).quota, 18);
  assert.equal(getWaveConfig(7).quota, 34);
  assert.equal(getWaveConfig(20).quota, 34);
  assert.equal(getWaveConfig(2).bossPhases, 4);
  assert.equal(getWaveConfig(3).bossPhases, 5);
  assert.equal(getWaveConfig(5).bossPhases, 6);
  assert.equal(getWaveConfig(99).bossPhases, 6);
  assert.ok(Math.abs(getWaveConfig(3).bossSkillCooldownMax - 9.4) < 1e-9);
  assert.equal(getWaveConfig(9).bossSkillCooldownMax, 6.8);
  assert.ok(Math.abs(getWaveConfig(3).bossSkillInitialCooldown - 4.6) < 1e-9);
  assert.equal(getWaveConfig(8).bossSkillInitialCooldown, 3.4);
  assert.deepEqual(
    [1, 2, 3, 4, 5, 6].map((wave) => getWaveConfig(wave).missileCount),
    [2, 2, 2, 3, 3, 3]
  );
  assert.equal(getWaveConfig(3).crystalDuration, 11.1);
  assert.equal(getWaveConfig(10).crystalDuration, 9.0);
  assert.equal(getWaveConfig(3).harassInterval, 4.5);
  assert.equal(getWaveConfig(12).harassInterval, 3.6);
  assert.equal(getWaveConfig(3).beamChargeDuration, 4.76);
  assert.equal(getWaveConfig(10).beamChargeDuration, 3.8);
  assert.equal(getWaveConfig(3).blindDuration, 3.76);
  assert.equal(getWaveConfig(10).blindDuration, 4.5);
});

test('boss tuning and spawn grace constants use softened values', () => {
  assert.equal(BOSS_SPAWN_GRACE_SEC, 1.1);
  assert.equal(BOSS_SPAWN_GRACE_SPEED_SCALE, 0.45);
  assert.equal(BOSS_SPLIT_COUNT, 2);
  assert.equal(BOSS_MINION_CAP, 4);
  assert.equal(BOSS_CRYSTAL_COUNT, 3);
  assert.equal(BOSS_CRYSTAL_WORD_MIN_LEN, 4);
  assert.equal(BOSS_CRYSTAL_WORD_MAX_LEN, 5);
  assert.equal(BOSS_ENRAGED_CD_TICK_SCALE, 1.18);
  assert.equal(BOSS_INTERMISSION_INITIAL_HARASS_CD, 4.2);
  assert.equal(BOSS_P2_INITIAL_SKILL_CD, 3.8);
});

test('perimeter point walks clockwise across top, right, bottom and left edges', () => {
  const minX = 76;
  const maxX = 884;
  const minY = 128;
  const maxY = 508;

  assert.deepEqual(getPerimeterPoint(0, minX, maxX, minY, maxY), {
    x: minX,
    y: minY,
  });
  assert.deepEqual(getPerimeterPoint(0.5, minX, maxX, minY, maxY), {
    x: (minX + maxX) / 2,
    y: minY,
  });
  assert.deepEqual(getPerimeterPoint(1, minX, maxX, minY, maxY), {
    x: maxX,
    y: minY,
  });
  assert.deepEqual(getPerimeterPoint(1.5, minX, maxX, minY, maxY), {
    x: maxX,
    y: (minY + maxY) / 2,
  });
  assert.deepEqual(getPerimeterPoint(2, minX, maxX, minY, maxY), {
    x: maxX,
    y: maxY,
  });
  assert.deepEqual(getPerimeterPoint(2.5, minX, maxX, minY, maxY), {
    x: (minX + maxX) / 2,
    y: maxY,
  });
  assert.deepEqual(getPerimeterPoint(3, minX, maxX, minY, maxY), {
    x: minX,
    y: maxY,
  });
  assert.deepEqual(getPerimeterPoint(3.5, minX, maxX, minY, maxY), {
    x: minX,
    y: (minY + maxY) / 2,
  });
});

test('perimeter point wraps normalized progress and keeps clockwise direction', () => {
  const minX = 0;
  const maxX = 100;
  const minY = 0;
  const maxY = 50;

  assert.deepEqual(getPerimeterPoint(4, minX, maxX, minY, maxY), {
    x: 0,
    y: 0,
  });
  assert.deepEqual(getPerimeterPoint(-0.25, minX, maxX, minY, maxY), {
    x: 0,
    y: 12.5,
  });

  const top = getPerimeterPoint(0.25, minX, maxX, minY, maxY);
  const right = getPerimeterPoint(1.25, minX, maxX, minY, maxY);
  const bottom = getPerimeterPoint(2.25, minX, maxX, minY, maxY);
  const left = getPerimeterPoint(3.25, minX, maxX, minY, maxY);
  assert.ok(top.x > 0 && top.y === minY);
  assert.ok(right.x === maxX && right.y > minY);
  assert.ok(bottom.x < maxX && bottom.y === maxY);
  assert.ok(left.x === minX && left.y < maxY);
});

test('short missile picker returns 2-3 unlocked letters with free initials', () => {
  const random = seededRandom(17);
  const dictionary = CLEAN_WORD_LIST.filter(
    (word) => word.length >= 2 && word.length <= 3
  );
  for (let i = 0; i < 400; i++) {
    const unlocked = INITIAL_LETTERS.slice(0, 2 + (i % 5));
    const occupied = new Set(unlocked.filter(() => random() < 0.45));
    const word = pickShortMissileWord({
      words: dictionary,
      unlockedLetters: unlocked,
      excludeInitials: occupied,
      random,
    });
    if (word === null) {
      assert.ok(
        unlocked.every((letter) => occupied.has(letter)),
        'null only when every unlocked initial is occupied'
      );
      continue;
    }
    assert.ok(word.length >= 2 && word.length <= 3, `length 2-3: ${word}`);
    assert.ok(!occupied.has(word[0]), `initial not occupied: ${word}`);
    for (const ch of word) {
      assert.ok(unlocked.includes(ch), `unlocked letter only: ${word}`);
    }
  }
});

test('short missile picker synthesizes a short fallback and can return null', () => {
  const fallback = pickShortMissileWord({
    words: ['ten'],
    unlockedLetters: INITIAL_LETTERS,
    excludeInitials: new Set(['t']),
    random: () => 0.2,
  });
  assert.ok(fallback.length >= 2 && fallback.length <= 3);
  assert.notEqual(fallback[0], 't');
  for (const ch of fallback) {
    assert.ok(INITIAL_LETTERS.includes(ch));
  }

  const impossible = pickShortMissileWord({
    words: [],
    unlockedLetters: ['e', 'n'],
    excludeInitials: new Set(['e', 'n']),
  });
  assert.equal(impossible, null);
});

test('sprite anchor offset centers asymmetric boss frames in both orientations', () => {
  const unflipped = getSpriteAnchorOffset(310, 206, 0.242, 0.192, false);
  const flipped = getSpriteAnchorOffset(310, 206, 0.242, 0.192, true);
  assert.ok(Math.abs(unflipped.x - -75.02) < 1e-6);
  assert.ok(Math.abs(unflipped.y - -39.552) < 1e-6);
  assert.ok(Math.abs(flipped.x - 75.02) < 1e-6);
  assert.ok(Math.abs(flipped.y - -39.552) < 1e-6);

  // 可见中心在未镜像时位于 +centerX*w，镜像后位于 -centerX*w，叠加偏移后均归零
  assert.ok(Math.abs(unflipped.x + 0.242 * 310) < 1e-6);
  assert.ok(Math.abs(flipped.x - 0.242 * 310) < 1e-6);
  assert.ok(Math.abs(unflipped.y + 0.192 * 206) < 1e-6);
});

test('boss patrol bounds scale with viewport and stay valid on compact screens', () => {
  assert.deepEqual(getBossPatrolBounds(960, 600), {
    minX: 96,
    maxX: 864,
    minY: 142,
    maxY: 504,
  });
  assert.deepEqual(getBossPatrolBounds(1920, 900), {
    minX: 500,
    maxX: 1420,
    minY: 144,
    maxY: 770,
  });
  assert.deepEqual(getBossPatrolBounds(1920, 1200), {
    minX: 500,
    maxX: 1420,
    minY: 280,
    maxY: 920,
  });

  const compact = getBossPatrolBounds(320, 240);
  assert.ok(compact.minX >= 0 && compact.minX <= compact.maxX && compact.maxX <= 320);
  assert.ok(compact.minY >= 0 && compact.minY <= compact.maxY && compact.maxY <= 240);
});

test('all four wave bosses have distinct non-overlapping skill kits and previews', () => {
  const seenSkills = new Set();
  for (const kind of WAVE_BOSS_ROTATION) {
    const kit = getBossSkillKit(kind);
    assert.deepEqual(kit, BOSS_SKILL_KITS[kind]);
    assert.equal(kit.p1Rotation.length, 3);
    assert.equal(kit.p2Combos.length, 2);

    const ownSkills = new Set(kit.p1Rotation);
    assert.equal(ownSkills.size, 3, `unique P1 skills for ${kind}`);

    for (const skill of kit.p1Rotation) {
      assert.ok(!seenSkills.has(skill), `duplicate skill across bosses: ${skill}`);
      seenSkills.add(skill);
      assert.ok(getBossSkillLabel(skill).length > 0);
    }

    for (const combo of kit.p2Combos) {
      assert.equal(combo.length, 2);
      assert.ok(ownSkills.has(combo[0]), `${kind} combo[0] belongs to kit`);
      assert.ok(ownSkills.has(combo[1]), `${kind} combo[1] belongs to kit`);
    }

    const p1Preview = getBossNextSkillPreview(kind, 0, false);
    const p2Preview = getBossNextSkillPreview(kind, 0, true);
    assert.ok(p1Preview.startsWith('下招 · '));
    assert.ok(p1Preview.includes(getBossSkillLabel(kit.p1Rotation[0])));
    assert.ok(p2Preview.startsWith('狂暴 · '));
    assert.ok(p2Preview.includes(getBossSkillLabel(kit.p2Combos[0][0])));
    assert.ok(p2Preview.includes(getBossSkillLabel(kit.p2Combos[0][1])));
  }
  assert.equal(seenSkills.size, 12);
});

test('two-letter blade picker returns length-2 unlocked words with free initials', () => {
  const random = seededRandom(23);
  const dictionary = CLEAN_WORD_LIST.filter((word) => word.length === 2);
  for (let i = 0; i < 300; i++) {
    const unlocked = INITIAL_LETTERS.slice(0, 2 + (i % 5));
    const occupied = new Set(unlocked.filter(() => random() < 0.45));
    const word = pickTwoLetterWord({
      words: dictionary,
      unlockedLetters: unlocked,
      excludeInitials: occupied,
      random,
    });
    if (word === null) {
      assert.ok(
        unlocked.every((letter) => occupied.has(letter)),
        'null only when every unlocked initial is occupied'
      );
      continue;
    }
    assert.equal(word.length, 2, `strict length 2: ${word}`);
    assert.ok(!occupied.has(word[0]), `initial not occupied: ${word}`);
    for (const ch of word) {
      assert.ok(unlocked.includes(ch), `unlocked letter only: ${word}`);
    }
  }

  const fallback = pickTwoLetterWord({
    words: ['at'],
    unlockedLetters: ['e', 'n', 'i'],
    excludeInitials: new Set(['e']),
  });
  assert.equal(fallback?.length, 2);
  assert.notEqual(fallback?.[0], 'e');

  const impossible = pickTwoLetterWord({
    words: [],
    unlockedLetters: ['e', 'n'],
    excludeInitials: new Set(['e', 'n']),
  });
  assert.equal(impossible, null);
});
