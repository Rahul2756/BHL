export class KeyedMutex {
  private static locks = new Map<string, Promise<void>>();

  public static async runExclusive<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const previous = this.locks.get(key) || Promise.resolve();

    let releaseLock!: () => void;
    const current = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });

    const tail = previous.then(() => current);
    this.locks.set(key, tail);

    try {
      await previous;
      return await fn();
    } finally {
      releaseLock();
      if (this.locks.get(key) === tail) {
        this.locks.delete(key);
      }
    }
  }
}
