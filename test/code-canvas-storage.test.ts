import { describe, expect, it } from "vitest";
import { createContext, runInContext } from "node:vm";
import { createSandboxStorage, installSandboxStorage } from "@/components/code-canvas/sandbox-storage";

describe("Canvas隔离临时存储", () => {
  it("原存储getter抛SecurityError时，安装兼容层后页面脚本可正常读写", () => {
    const sandbox = createContext({});
    sandbox.window = sandbox;
    sandbox.document = { documentElement: { innerHTML: "" } };
    for (const name of ["localStorage", "sessionStorage"]) Object.defineProperty(sandbox, name, {
      configurable: true, get: () => { throw new DOMException("The document is sandboxed and lacks allow-same-origin.", "SecurityError"); }
    });
    expect(() => Object.getOwnPropertyDescriptor(sandbox, "localStorage")!.get!()).toThrow(expect.objectContaining({ name: "SecurityError" }));
    expect(() => Object.getOwnPropertyDescriptor(sandbox, "sessionStorage")!.get!()).toThrow(expect.objectContaining({ name: "SecurityError" }));
    installSandboxStorage(sandbox as Pick<Window, "localStorage" | "sessionStorage">);
    expect(runInContext(`localStorage.setItem('state', JSON.stringify({ n: 1 })); JSON.parse(window.localStorage.getItem('state')).n`, sandbox)).toBe(1);
    expect(runInContext(`sessionStorage.setItem('tab', 'passport'); sessionStorage.getItem('tab')`, sandbox)).toBe("passport");
    runInContext(`document.documentElement.innerHTML = '<body>替换页面DOM</body>'`, sandbox);
    expect(runInContext(`localStorage.getItem('state')`, sandbox)).toBe('{"n":1}');
  });
  it("支持方法、属性读写、枚举及删除，不把方法混入数据键", () => {
    const storage = createSandboxStorage();
    storage.setItem("a", "1"); storage.b = 2;
    expect(storage.length).toBe(2);
    expect(storage.getItem("b")).toBe("2");
    expect(storage.a).toBe("1");
    expect(storage.key(0)).toBe("a"); expect(storage.key(99)).toBeNull();
    expect(Object.keys(storage)).toEqual(["a", "b"]);
    expect("b" in storage).toBe(true);
    delete storage.a; storage.removeItem("b");
    expect(storage.length).toBe(0); expect(storage.getItem("missing")).toBeNull(); expect(storage.missing).toBeUndefined();
    storage.setItem("__proto__", "safe");
    expect(storage.getItem("__proto__")).toBe("safe");
    storage.clear(); expect(Object.keys(storage)).toEqual([]);
  });
  it("超出配额不破坏旧值，删除和clear能释放空间", () => {
    const storage = createSandboxStorage(10);
    storage.setItem("a", "1234");
    expect(() => storage.setItem("a", "12345")).toThrow(expect.objectContaining({ name: "QuotaExceededError" }));
    expect(storage.getItem("a")).toBe("1234");
    storage.removeItem("a"); storage.setItem("b", "1234");
    storage.clear(); storage.setItem("c", "1234");
    expect(storage.length).toBe(1);
  });
  it("不同预览和local/session各自隔离，安装过程不调用原存储getter", () => {
    const one = Object.defineProperties({}, {
      localStorage: { configurable: true, get: () => { throw new Error("禁止读取原存储"); } },
      sessionStorage: { configurable: true, get: () => { throw new Error("禁止读取原存储"); } }
    }) as Pick<Window, "localStorage" | "sessionStorage">;
    const two = {} as Pick<Window, "localStorage" | "sessionStorage">;
    installSandboxStorage(one); installSandboxStorage(two);
    one.localStorage.setItem("state", "only-one");
    expect(one.sessionStorage.getItem("state")).toBeNull();
    expect(two.localStorage.getItem("state")).toBeNull();
  });
});
