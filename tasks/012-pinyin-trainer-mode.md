# 012 · 盲打训练与实战全局融入汉语拼音声韵模式（共享 26 键熟练度 + 拼音专属解锁序列）

## 目标
- 在主线「盲打训练」中直接提供 `英文 | 拼音声韵` 切换，并全局同步至「实战挑战（肉鸽打怪）」，无需切换系统中文输入法。
- 仅保留**纯标准单音节汉语拼音（声母 + 韵母，约 405 个）**，保持 Keybr 极简纯字母流，无生造拼词。
- **共享 26 键熟练度（`profile.stats`）**，同时为拼音模式提供专属的**汉语拼音高频解锁序列**（`i a n e u g h s z o d l y c j x b w m t r k f p q v`），初期 6 键即覆盖 37 个纯正音节、`v` 置于末尾不卡进度。

## 改动范围
- [src/engine/pinyinWordlist.ts](../src/engine/pinyinWordlist.ts)：精简为纯标准汉语拼音单音节词库（约 405 个 2~6 字母声韵组合）。
- [src/engine/types.ts](../src/engine/types.ts) & [src/engine/storage.ts](../src/engine/storage.ts)：新增 `WordListMode`、`PINYIN_LETTER_UNLOCK_ORDER` 与 `pinyinUnlockedCount` 持久化字段（向后兼容旧存档）。
- [src/engine/KeybrEngine.ts](../src/engine/KeybrEngine.ts)：支持 `getWordListMode()` / `setWordListMode()`、`getActiveUnlockOrder()` / `getActiveUnlockedCount()`，按当前模式切换词池缓存与解锁序列，26 键熟练度 100% 共享并全局联动肉鸽实战。
- [src/components/TypingTrainer.tsx](../src/components/TypingTrainer.tsx)、[src/App.tsx](../src/App.tsx)、[src/components/TopNav.tsx](../src/components/TopNav.tsx) & [src/index.css](../src/index.css)：新增 `英文 | 拼音声韵` 切换胶囊按钮，同步顶部进度条与 26 键进度栏顺序。
- [scripts/pinyin-mode.test.mjs](../scripts/pinyin-mode.test.mjs)：验证纯单音节词库、拼音 26 键解锁顺序、初期词池与中英共享熟练度/独立解锁进度。

## 验证结果
- `node --experimental-strip-types --test scripts/pinyin-mode.test.mjs scripts/boss-mechanics.test.mjs`：**20/20 通过**
- `npx tsc --noEmit --noUnusedLocals --noUnusedParameters`：**0 错误**
- `npm run build`：**通过**
