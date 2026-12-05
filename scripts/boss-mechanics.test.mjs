import assert from 'node:assert/strict';
import test from 'node:test';

import {
  applyBossSkillMistakePenalty,
  BOSS_SKILL_COOLDOWN_MAX,
  BOSS_SKILL_INITIAL_COOLDOWN,
  buildBossPhrase,
  pickThreeLetterWord,
  resolveSpacebarAction,
  tickBossSkillCooldown,
} from '../src/game/bossMechanics.ts';
import { CLEAN_WORD_LIST } from '../src/engine/wordlist.ts';

const INITIAL_LETTERS = ['e', 'n', 'i', 't', 'r', 'l'];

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
  assert.equal(
    applyBossSkillMistakePenalty(BOSS_SKILL_INITIAL_COOLDOWN),
    BOSS_SKILL_INITIAL_COOLDOWN - 1.5
  );
  assert.equal(applyBossSkillMistakePenalty(1.2), 0);
  assert.equal(applyBossSkillMistakePenalty(0), 0);

  const punished = applyBossSkillMistakePenalty(1.0);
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
});
