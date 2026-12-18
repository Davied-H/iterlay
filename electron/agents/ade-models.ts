import type { CreationAgentModel } from "../../shared/creation-agent.js";
import { AdeJsonRpc } from "./ade-json-rpc.js";
import { object } from "./ade-types.js";

/** Catalog lookup only: never starts a thread or sends a model turn. */
export async function listCodexModels(executable: string, cwd: string): Promise<CreationAgentModel[]> {
  const rpc = new AdeJsonRpc(executable, ["app-server", "--listen", "stdio://"], cwd, {
    error: () => undefined, notification: () => undefined, request: async () => { throw new Error("模型查询不支持执行请求。"); }
  });
  try {
    await rpc.request("initialize", { clientInfo: { name: "iterlay", version: "0.1.71" }, capabilities: { experimentalApi: true } });
    rpc.send({ method: "initialized", params: {} });
    const models = new Map<string, CreationAgentModel>();
    let cursor: string | undefined;
    const cursors = new Set<string>();
    do {
      const page = object(await rpc.request("model/list", { limit: 100, includeHidden: false, ...(cursor ? { cursor } : {}) }));
      for (const raw of Array.isArray(page.data) ? page.data : []) {
        const model = object(raw);
        if (typeof model.model !== "string" || !model.model.trim() || model.hidden === true) continue;
        models.set(model.model, { id: model.model, label: typeof model.displayName === "string" ? model.displayName : model.model,
          description: typeof model.description === "string" ? model.description.slice(0, 1000) : undefined, isDefault: model.isDefault === true });
      }
      cursor = typeof page.nextCursor === "string" ? page.nextCursor : undefined;
      if (cursor && cursors.has(cursor)) throw new Error("模型目录分页异常，请重试。");
      if (cursor) cursors.add(cursor);
    } while (cursor && models.size < 1000);
    return [...models.values()];
  } finally { rpc.close(); }
}
