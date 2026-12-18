import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createInterface } from "node:readline";
import { sanitizeAssistantToolDetails } from "../../shared/assistant-display.js";
import { object } from "./ade-types.js";

interface PendingRequest {
  resolve: (result: unknown) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

/** 每次执行拥有独立的 stdio 连接；恢复只使用宿主保存的会话 ID。 */
export class AdeJsonRpc {
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly pending = new Map<number, PendingRequest>();
  private nextId = 0;
  private closed = false;
  private stderr = "";

  constructor(executable: string, args: string[], cwd: string, handlers: {
    notification: (method: string, params: Record<string, unknown>) => void;
    request: (method: string, params: Record<string, unknown>) => Promise<unknown>;
    error: (error: Error) => void;
  }) {
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    this.child = spawn(executable, args, { cwd, env, stdio: "pipe", windowsHide: true,
      shell: process.platform === "win32" && /\.(?:cmd|bat)$/iu.test(executable) });
    this.child.stderr.on("data", chunk => { this.stderr = (this.stderr + String(chunk)).slice(-8000); });
    const lines = createInterface({ input: this.child.stdout });
    lines.on("line", line => {
      if (this.closed || !line.trim()) return;
      try {
        const message = object(JSON.parse(line));
        if (typeof message.method === "string") {
          if (message.id !== undefined) {
            void handlers.request(message.method, object(message.params)).then(
              result => this.send({ id: message.id, result }),
              error => this.send({ id: message.id, error: { code: -32603, message: sanitizeAssistantToolDetails(String(error)) } })
            );
          } else handlers.notification(message.method, object(message.params));
        } else if (typeof message.id === "number") {
          const pending = this.pending.get(message.id);
          if (!pending) return;
          this.pending.delete(message.id);
          clearTimeout(pending.timer);
          if (message.error) pending.reject(new Error(sanitizeAssistantToolDetails(object(message.error).message ?? message.error)));
          else pending.resolve(message.result);
        }
      } catch (error) { fail(new Error(`Agent 通信格式无效：${sanitizeAssistantToolDetails(String(error))}`)); }
    });
    const fail = (error: Error): void => {
      if (this.closed) return;
      handlers.error(error);
      this.close(error);
    };
    this.child.once("error", fail);
    this.child.stdin.on("error", fail);
    this.child.once("exit", code => fail(new Error(`Agent 进程已退出（${code ?? "signal"}）。${sanitizeAssistantToolDetails(this.stderr)}`)));
    this.child.once("close", () => lines.close());
  }

  send(message: Record<string, unknown>): void {
    if (!this.closed && this.child.stdin.writable) this.child.stdin.write(JSON.stringify(message) + "\n");
  }

  request(method: string, params: unknown): Promise<unknown> {
    if (this.closed) return Promise.reject(new Error("Agent 连接已关闭。"));
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`Agent 响应超时：${method}`)); }, 60_000);
      this.pending.set(id, { resolve, reject, timer });
      this.send({ id, method, params });
    });
  }

  close(error = new Error("Agent 连接已关闭。")): void {
    if (this.closed) return;
    this.closed = true;
    for (const pending of this.pending.values()) { clearTimeout(pending.timer); pending.reject(error); }
    this.pending.clear();
    this.child.stdin.end();
    this.child.kill("SIGTERM");
    if (this.child.exitCode === null && this.child.signalCode === null) {
      const timer = setTimeout(() => this.child.kill("SIGKILL"), 1500);
      timer.unref();
      this.child.once("exit", () => clearTimeout(timer));
    }
  }
}
