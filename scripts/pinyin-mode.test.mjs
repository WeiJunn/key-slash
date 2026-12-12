import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// 允许 Node 22 直接解析 src/engine/ 内部的无后缀 TS 相对导入
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      !/\.[a-z]+$/i.test(specifier)
    ) {
      try {
        return nextResolve(`${specifier}.ts`, context);
      } catch {
        // 回退默认解析
      }
    }
    return nextResolve(specifier, context);
  },
});

// 提供最小化的 localStorage mock，便于在 Node 环境直接测试 KeybrEngine
const memoryStorage = new Map();
globalThis.window = {
  localStorage: {
    getItem: (k) => (memoryStorage.has(k) ? memoryStorage.get(k) : null),
    setItem: (k, v) => memoryStorage.set(k, String(v)),
    removeItem: (k) => memoryStorage.delete(k),
  },
};

const { KeybrEngine } = await import('../src/engine/KeybrEngine.ts');
const { PINYIN_WORD_LIST } = await import('../src/engine/pinyinWordlist.ts');
const { LETTER_UNLOCK_ORDER, PINYIN_LETTER_UNLOCK_ORDER } = await import('../src/engine/types.ts');

test('PINYIN_WORD_LIST contains ~400 pure standard single-syllable pinyin entries without duplicates', () => {
  assert.ok(
    PINYIN_WORD_LIST.length >= 390 && PINYIN_WORD_LIST.length <= 420,
    `expected ~405 pure pinyin syllables, got ${PINYIN_WORD_LIST.length}`
  );
  const unique = new Set(PINYIN_WORD_LIST);
  assert.equal(unique.size, PINYIN_WORD_LIST.length);
  for (const word of PINYIN_WORD_LIST) {
    assert.match(word, /^[a-z]{2,6}$/, `invalid pinyin syllable: ${word}`);
  }
});

test('PINYIN_LETTER_UNLOCK_ORDER is a complete 26-letter permutation ending with v', () => {
  assert.equal(PINYIN_LETTER_UNLOCK_ORDER.length, 26);
  assert.deepEqual(
    [...PINYIN_LETTER_UNLOCK_ORDER].sort(),
    [...LETTER_UNLOCK_ORDER].sort()
  );
  assert.deepEqual(PINYIN_LETTER_UNLOCK_ORDER.slice(0, 6), ['i', 'a', 'n', 'e', 'u', 'g']);
  assert.equal(PINYIN_LETTER_UNLOCK_ORDER[25], 'v');
});

test('Pinyin mode uses its own unlock order and provides a rich syllable pool from initial 6 keys', () => {
  memoryStorage.clear();
  const engine = new KeybrEngine({ wordListMode: 'pinyin', initialUnlockedCount: 6 });
  const unlocked = engine.getUnlockedSet();
  const pool = engine.getUnlockedWords();

  assert.equal(engine.getWordListMode(), 'pinyin');
  assert.deepEqual(engine.getUnlockedLetters(), ['i', 'a', 'n', 'e', 'u', 'g']);
  assert.ok(pool.length >= 35, `expected >= 35 initial pinyin syllables, got ${pool.length}`);

  // 确认初期 6 键就有足够的 3 字母音节供肉鸽 Boss 分裂小怪使用
  const threeLetterWords = pool.filter((w) => w.length === 3);
  assert.ok(threeLetterWords.length >= 10, `expected >= 10 three-letter syllables, got ${threeLetterWords.length}`);

  const lesson = engine.generateLessonWords(20);
  assert.equal(lesson.length, 20);
  for (const word of lesson) {
    assert.ok(PINYIN_WORD_LIST.includes(word), `word "${word}" should come from PINYIN_WORD_LIST`);
    for (const ch of word) {
      assert.ok(unlocked.has(ch), `char "${ch}" in "${word}" should be unlocked`);
    }
  }
});

test('English and pinyin share 26-key proficiency while tracking independent unlock progression', () => {
  memoryStorage.clear();
  const engine = new KeybrEngine({ initialUnlockedCount: 6 });
  assert.equal(engine.getWordListMode(), 'english');

  // 在英文模式下敲击字母 e 并手动解锁英文第 7 键 s
  engine.recordKeystroke('e', 'e', 1000, false);
  engine.recordKeystroke('e', 'e', 1200, false);
  const enNext = engine.manualUnlockNext();
  assert.equal(enNext, 's');
  assert.equal(engine.getActiveUnlockedCount(), 7);
  assert.equal(engine.getKeyStat('e').samples, 2);

  // 切换到拼音模式：熟练度共享，但拼音解锁进度按汉语拼音顺序独立（从 6 键起步，下一键是 h）
  engine.setWordListMode('pinyin');
  assert.equal(engine.getActiveUnlockedCount(), 6);
  assert.equal(engine.getKeyStat('e').samples, 2);

  engine.recordKeystroke('e', 'e', 1400, false);
  assert.equal(engine.getKeyStat('e').samples, 3);
  assert.ok(engine.getKeyStat('e').proficiency > 0);

  const pyNext = engine.manualUnlockNext();
  assert.equal(pyNext, 'h');
  assert.equal(engine.getActiveUnlockedCount(), 7);

  // 切回英文模式：保留刚才在拼音模式积累的熟练度，同时英文解锁数仍为 7
  engine.setWordListMode('english');
  assert.equal(engine.getKeyStat('e').samples, 3);
  assert.equal(engine.getActiveUnlockedCount(), 7);
});
