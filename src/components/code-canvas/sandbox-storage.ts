const STORAGE_BYTE_LIMIT = 5 * 1024 * 1024;

/** 只存在于单个预览Window，不读取宿主存储，也不建立宿主消息桥。 */
export function createSandboxStorage(byteLimit = STORAGE_BYTE_LIMIT): Storage {
  class MemoryStorage implements Storage {
    #values = new Map<string, string>();
    #bytes = 0;
    get length(): number { return this.#values.size; }
    get [Symbol.toStringTag](): string { return "Storage"; }
    key(index: number): string | null { return Array.from(this.#values.keys())[Number(index) >>> 0] ?? null; }
    getItem(key: string): string | null { return this.#values.get(String(key)) ?? null; }
    setItem(key: string, value: string): void {
      const name = String(key);
      const text = String(value);
      const old = this.#values.get(name);
      const bytes = this.#bytes - (old === undefined ? 0 : (name.length + old.length) * 2) + (name.length + text.length) * 2;
      if (bytes > byteLimit) throw new DOMException("Canvas 临时存储已满。", "QuotaExceededError");
      this.#values.set(name, text);
      this.#bytes = bytes;
    }
    removeItem(key: string): void {
      const name = String(key);
      const old = this.#values.get(name);
      if (old === undefined) return;
      this.#bytes -= (name.length + old.length) * 2;
      this.#values.delete(name);
    }
    clear(): void { this.#values.clear(); this.#bytes = 0; }
  }
  const target = new MemoryStorage();
  const methods = new Map<PropertyKey, unknown>();
  return new Proxy(target, {
    get(storage, key) {
      if (Reflect.has(storage, key)) {
        const value = Reflect.get(storage, key, storage);
        if (typeof value !== "function") return value;
        if (!methods.has(key)) methods.set(key, value.bind(storage));
        return methods.get(key);
      }
      return typeof key === "string" ? storage.getItem(key) ?? undefined : undefined;
    },
    set(storage, key, value) {
      if (typeof key !== "string") return false;
      storage.setItem(key, value);
      return true;
    },
    deleteProperty(storage, key) {
      if (typeof key === "string") storage.removeItem(key);
      return true;
    },
    has: (storage, key) => Reflect.has(storage, key) || typeof key === "string" && storage.getItem(key) !== null,
    ownKeys: storage => Array.from({ length: storage.length }, (_, index) => storage.key(index)!),
    getOwnPropertyDescriptor(storage, key) {
      if (typeof key !== "string" || storage.getItem(key) === null) return undefined;
      return { value: storage.getItem(key), writable: true, enumerable: true, configurable: true };
    },
    defineProperty(storage, key, descriptor) {
      if (typeof key !== "string" || !("value" in descriptor)) return false;
      storage.setItem(key, descriptor.value);
      return true;
    }
  });
}

export function installSandboxStorage(target: Pick<Window, "localStorage" | "sessionStorage">): void {
  for (const name of ["localStorage", "sessionStorage"] as const) {
    const storage = createSandboxStorage();
    // 不先求值原getter：opaque-origin中的原getter本身就会抛SecurityError。
    Object.defineProperty(target, name, { get: () => storage, configurable: true, enumerable: true });
  }
}
