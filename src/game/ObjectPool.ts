/**
 * 泛型对象池（Object Pool）
 * 复用 Bullet、Particle、FloatingText 等高频短生命周期对象，避免战斗中 GC 抖动掉帧。
 */
export class ObjectPool<T extends { active: boolean }> {
  private readonly items: T[] = [];
  private readonly factory: () => T;

  constructor(factory: () => T, initialCapacity: number) {
    this.factory = factory;
    for (let i = 0; i < initialCapacity; i++) {
      const item = this.factory();
      item.active = false;
      this.items.push(item);
    }
  }

  /** 获取一个空闲对象（池满时自动扩容） */
  public acquire(): T {
    for (let i = 0; i < this.items.length; i++) {
      if (!this.items[i].active) {
        this.items[i].active = true;
        return this.items[i];
      }
    }
    const created = this.factory();
    created.active = true;
    this.items.push(created);
    return created;
  }

  /** 遍历当前激活对象 */
  public forEachActive(fn: (item: T) => void): void {
    for (let i = 0; i < this.items.length; i++) {
      const item = this.items[i];
      if (item.active) {
        fn(item);
      }
    }
  }

  /** 清空所有激活状态 */
  public clear(): void {
    for (let i = 0; i < this.items.length; i++) {
      this.items[i].active = false;
    }
  }
}
