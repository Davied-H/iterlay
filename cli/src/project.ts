import { detectProject } from "./project-discovery.js";
import { preview } from "./project-preview.js";
import { iconSet } from "./icon-set.js";
import { manage, expandTemplates, checkIcon } from "./project-library.js";
import { createHash, randomUUID } from "node:crypto";
import {
  mkdir,
  rm,
  readFile,
  writeFile,
  rename,
  lstat,
} from "node:fs/promises";
import path from "node:path";
import lockfile from "proper-lockfile";
import { normalizeImageDelivery } from "../../shared/image-output-delivery.js";
import { imageDimensionsFromHeader } from "../../electron/media/image-metadata.js";
import { sanitizeSvg } from "../../electron/media/svg-artifact.js";
import { detectGeneratedImageMime } from "../../electron/media/image-artifact.js";

type Call = (
  method: string,
  args?: Record<string, unknown>,
) => Promise<unknown>;
type Options = {
  get: (key: string) => string | undefined;
  workspace: string;
  timeout: number;
  connect: () => Promise<Call>;
};
type Spec = {
  id: string;
  file: string;
  candidates?: number;
  prompt?: string;
  assetPath?: string;
  recipe?: string;
  referencePaths?: string[];
  templateId?: string;
  size?: string;
  fit?: string;
  kind?: string;
};
type Project = {
  schemaVersion: 1;
  name: string;
  out: string;
  boardId?: string;
  templateId?: string;
  style?: string;
  providerId?: string;
  model?: string;
};
type Result = {
  extra?: string;
  requestId?: string;
  taskId?: string;
  jobId?: string;
  sessionId?: string;
  source?: string;
  templateHash?: string;
  error?: string;
  sha256?: string;
  width?: number;
  height?: number;
  exported?: string[];
};
type Plan = {
  schemaVersion: 1;
  runId: string;
  project: Project;
  assets: Spec[];
};
type State = {
  alternates?: Result[][];
  selected?: (number | null)[];
  local?: boolean;
  workspace?: string;
  boardId?: string;
  results: Result[];
};
const hash = (data: string | Buffer) =>
  createHash("sha256").update(data).digest("hex");
const json = (value: unknown) => JSON.stringify(value, null, 2) + "\n";
const info = async (file: string) =>
  lstat(file).catch((e: NodeJS.ErrnoException) => {
    if (e.code !== "ENOENT") throw e;
    return undefined;
  });
async function directory(dir: string, create = false) {
  let current = ".";
  for (const part of dir.split("/")) {
    if (
      (!/^[\p{L}\p{N}_-][\p{L}\p{N}_.-]*$/u.test(part) &&
        part !== ".iterlay") ||
      part.endsWith(".")
    )
      throw Error("目录必须是安全的项目相对路径");
    current = path.join(current, part);
    if (create && !(await info(current)))
      await mkdir(current, { recursive: true });
    if (!(await info(current))?.isDirectory())
      throw Error("目录不存在或为符号链接：" + current);
  }
  return current;
}
async function read(file: string) {
  if (!(await info(file))?.isFile()) throw Error("找不到普通文件：" + file);
  return readFile(file);
}
async function save(file: string, value: unknown) {
  const tmp = file + "." + randomUUID();
  await writeFile(tmp, json(value), { flag: "wx", mode: 0o600 });
  await rename(tmp, file);
}
function fields(obj: object, allowed: string[]) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj))
    throw Error("需要 JSON 对象");
  for (const [key, value] of Object.entries(obj))
    if (
      value !== undefined &&
      (!allowed.includes(key) || typeof value !== "string" || !value.trim())
    )
      throw Error("未知字段或值无效：" + key);
}
function checkProject(project: Project) {
  const { schemaVersion, ...rest } = project;
  if (schemaVersion !== 1 || !project.name || !project.out)
    throw Error("项目配置无效");
  fields(rest, [
    "name",
    "out",
    "boardId",
    "templateId",
    "style",
    "providerId",
    "model",
  ]);
  checkOut(project.out);
}
function checkOut(out: string) {
  if (
    out
      .split("/")
      .some(
        (p) =>
          !/^([\p{L}\p{N}_-][\p{L}\p{N}_.-]*)$/u.test(p) || p.endsWith("."),
      )
  )
    throw Error("导出目录须在项目内，使用 / 分隔");
}
function format(a: Spec) {
  return path.extname(a.file).slice(1).replace(/^jpg$/, "jpeg");
}
function checkAssets(assets: Spec[]) {
  if (!Array.isArray(assets) || !assets.length || assets.length > 128)
    throw Error("assets 需要 1–128 项");
  const ids = new Set(),
    files = new Set();
  for (const a of assets) {
    const { referencePaths, candidates, ...plain } = a;
    if (
      candidates !== undefined &&
      (!Number.isInteger(candidates) ||
        candidates < 1 ||
        candidates > 4 ||
        !a.prompt)
    )
      throw Error("只有生成任务可设 candidates，范围为 1–4");
    if (!a.file || typeof a.file !== "string") throw Error("缺少素材文件名");
    if (
      referencePaths !== undefined &&
      (!Array.isArray(referencePaths) ||
        referencePaths.length > 4 ||
        referencePaths.some((ref) => typeof ref !== "string" || !ref.trim()) ||
        a.assetPath ||
        format(a) === "svg")
    )
      throw Error("参考图参数不合法，仅位图生成可用");
    fields(plain, [
      "recipe",
      "id",
      "file",
      "prompt",
      "assetPath",
      "templateId",
      "size",
      "fit",
      "kind",
    ]);
    if (!a.id || !/^[-a-zA-Z0-9_]+$/.test(a.id) || ids.has(a.id))
      throw Error("素材 ID 无效或重复");
    if (
      !a.file ||
      !/^[-\p{L}\p{N}_]+\.(png|jpg|jpeg|webp|svg)$/u.test(a.file) ||
      files.has(a.file.normalize().toLowerCase())
    )
      throw Error("文件名无效或重复：" + a.file);
    ids.add(a.id);
    files.add(a.file.normalize().toLowerCase());
    if (
      Boolean(a.prompt) === Boolean(a.assetPath) ||
      (a.assetPath && (a.templateId || a.fit))
    )
      throw Error("请提供生成提示词或现有素材路径，二选一");
    if (
      (a.kind && !["image", "svg", "icon"].includes(a.kind)) ||
      (a.kind === "svg" && format(a) !== "svg")
    )
      throw Error("素材类型与格式不匹配");
    if (
      a.recipe &&
      (!a.prompt ||
        a.templateId ||
        !/^[-\p{L}\p{N}_]+@[1-9]\d*$/u.test(a.recipe))
    )
      throw Error("项目模板版本无效");
    if (
      a.kind === "icon" &&
      a.size &&
      a.size !== "auto" &&
      a.size.split("x")[0] !== a.size.split("x")[1]
    )
      throw Error("图标必须是正方形");
    if (a.fit && format(a) === "svg") throw Error("SVG 不支持位图裁切");
    normalizeImageDelivery({ size: a.size, fit: a.fit });
  }
}
function validate(a: Spec, bytes: Buffer) {
  const ext = format(a);
  if (ext === "svg") {
    if (/<image(?:\s|\/|>)/iu.test(bytes.toString()))
      throw Error("不接受嵌入图片的 SVG");
    if (a.kind === "icon") checkIcon(bytes);
    bytes = sanitizeSvg(bytes).bytes;
    if (
      !/<(?:path|rect|circle|ellipse|line|polyline|polygon|text|use)\b/u.test(
        bytes.toString(),
      )
    )
      throw Error("SVG 缺少绘图元素");
  }
  const dims = imageDimensionsFromHeader(bytes);
  if (
    !dims ||
    detectGeneratedImageMime(bytes) !==
      (ext === "svg" ? "image/svg+xml" : "image/" + ext)
  )
    throw Error("文件内容与目标格式不符：" + a.file);
  if (a.size && a.size !== "auto" && a.size !== dims.width + "x" + dims.height)
    throw Error("尺寸不符：" + a.file);
  if (a.kind === "icon" && dims.width !== dims.height)
    throw Error("图标须为正方形");
  return { bytes, ...dims, sha256: hash(bytes) };
}

async function produce(
  a: Spec,
  r: Result,
  plan: Plan,
  state: State,
  call: Call,
  saveState: () => Promise<void>,
  timeout: number,
) {
  const p = plan.project;
  if (!r.source && !a.assetPath) {
    if (!r.requestId) {
      const templateId = a.recipe ? undefined : (a.templateId ?? p.templateId);
      if (a.recipe) r.templateHash = hash(json(a));
      if (templateId) {
        const template = (await call("get_template", { templateId })) as {
          prompt: string;
          mode: string;
        };
        if (template?.mode !== "generate") throw Error("需要生成模式的模板");
        r.templateHash = hash(template.prompt);
      }
      r.requestId = randomUUID();
      await saveState();
      const svg = format(a) === "svg";
      const submitted = (await call("generate_image", {
        requestId: r.requestId,
        boardId: state.boardId,
        providerId: p.providerId,
        model: p.model,
        templateId,
        referencePaths: a.referencePaths,
        prompt: [p.style, a.prompt].filter(Boolean).join("\n"),
        n: 1,
        outputFormat: svg ? "svg" : "png",
        delivery: svg
          ? undefined
          : normalizeImageDelivery({
              format: format(a),
              size: a.size,
              fit: a.fit,
            }),
      })) as { generationId: string };
      r.taskId = submitted.generationId;
      await saveState();
    }
    // 已发出的请求只能查询，避免响应丢失后重复计费。
    const deadline = Date.now() + timeout * 1000;
    while (true) {
      const task = (await call("get_generation_status", {
        generationId: r.taskId ?? r.requestId,
      })) as {
        status: string;
        error?: string;
        sessionId?: string;
        job?: { id: string; delivery?: { status: string } };
        images?: { path: string }[];
      };
      r.jobId = task.job?.id;
      r.sessionId = task.sessionId;
      if (task.job?.delivery?.status === "failed")
        throw Error("请用 image deliver 恢复原任务 " + r.jobId);
      if (task.status === "succeeded") {
        r.source = task.images?.[0]?.path;
        if (!r.source) throw Error("任务未返回图片");
        break;
      }
      if (
        !["queued", "pending", "running", "processing", "submitted"].includes(
          task.status,
        )
      )
        throw Error(task.error || task.status || "待核对");
      if (Date.now() >= deadline) throw Error("等待超时，请继续原计划");
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  r.source ??= a.assetPath;
  await saveState();
  const { dataUrl } = (await call("read_asset", { path: r.source })) as {
    dataUrl: string;
  };
  if (!/^data:image\/[^;]+;base64,/.test(dataUrl)) throw Error("素材数据无效");
  return validate(
    a,
    Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64"),
  );
}

export async function projectCommand(
  command: string,
  { get, workspace, timeout, connect }: Options,
) {
  if (command === "project-detect") return detectProject();
  const manifest = ".iterlay/manifest.json";
  await directory(".iterlay", command === "project");
  if (command.startsWith("project-")) {
    checkProject(JSON.parse(String(await read(manifest))));
    return manage(command.slice(8), get, {
      read,
      save,
      directory,
      inspect: async (runId) => {
        const data = await processRun("inspect", {
          get: (key) => (key === "run" ? runId : undefined),
          workspace,
          timeout,
          connect,
        });
        return data.items.map((item) => ({ ...item, runId: data.runId }));
      },
    });
  }
  if (command === "project") {
    const project: Project = {
      schemaVersion: 1,
      name: get("name") ?? path.basename(process.cwd()),
      out: get("out") ?? "src/assets",
      boardId: get("board"),
      templateId: get("template"),
      providerId: get("provider"),
      model: get("model"),
      style: get("style"),
    };
    checkProject(project);
    if (!(await info(".iterlay/.gitignore")))
      await writeFile(".iterlay/.gitignore", "runs/\n", { flag: "wx" });
    await writeFile(manifest, json(project), { flag: "wx" });
    return { manifest, project };
  }
  if (command === "pack-import" || command === "icon-set") {
    const project: Project = JSON.parse(String(await read(manifest)));
    checkProject(project);
    const local =
      command === "icon-set" ? iconSet(get) : await unpack(get("input"));
    const assets = local.map(({ id, file, kind }) => ({
      id,
      file,
      kind,
      assetPath: "local:" + file,
    }));
    checkAssets(assets);
    const runId = randomUUID();
    const plan: Plan = { schemaVersion: 1, runId, project, assets };
    const root = await directory(".iterlay/runs", true);
    const tmp = path.join(root, ".import-" + runId);
    await mkdir(tmp);
    try {
      const results: Result[] = [];
      for (const [i, a] of assets.entries()) {
        const { bytes, ...meta } = validate(a, local[i].bytes);
        await writeFile(path.join(tmp, a.file), bytes, { flag: "wx" });
        results.push(meta);
      }
      await save(path.join(tmp, "plan.json"), plan);
      await save(path.join(tmp, "state.json"), {
        local: true,
        planHash: hash(json(plan)),
        results,
      });
      await rename(tmp, path.join(root, runId));
    } catch (e) {
      await rm(tmp, { recursive: true, force: true });
      throw e;
    }
    return processRun("inspect", {
      get: (k) => (k === "run" ? runId : undefined),
      workspace,
      timeout,
      connect,
    });
  }
  if (command === "plan") {
    const project: Project = JSON.parse(String(await read(manifest)));
    checkProject(project);
    if (!get("input")) throw Error("需要 --input task.json");
    const input = JSON.parse(String(await read(get("input")!)));
    if (!input || Object.keys(input).join() !== "assets")
      throw Error("任务文件只接受 assets 数组");
    await expandTemplates(input.assets, read);
    checkAssets(input.assets);
    const runId = randomUUID();
    const dir = await directory(".iterlay/runs/" + runId, true);
    const plan: Plan = {
      schemaVersion: 1,
      runId,
      project,
      assets: input.assets,
    };
    const planPath = path.join(dir, "plan.json");
    await writeFile(planPath, json(plan), { flag: "wx", mode: 0o600 });
    await save(path.join(dir, "state.json"), {
      planHash: hash(json(plan)),
      results: plan.assets.map(() => ({})),
    });
    return {
      ...plan,
      planPath,
      requests: plan.assets.reduce(
        (n, a) => n + (a.prompt ? (a.candidates ?? 1) : 0),
        0,
      ),
    };
  }
  return processRun(command, { get, workspace, timeout, connect });
}

async function processRun(
  command: string,
  { get, workspace, timeout, connect }: Options,
) {
  const value = get(command === "run" ? "plan" : "run") ?? "";
  const runId =
    path.basename(value) === "plan.json"
      ? path.basename(path.dirname(value))
      : value;
  if (!/^[a-f0-9-]{36}$/.test(runId))
    throw Error("请使用 plan 返回的计划路径或 runId");
  const dir = await directory(".iterlay/runs/" + runId);
  const planPath = path.join(dir, "plan.json");
  if (value !== runId && path.resolve(value) !== path.resolve(planPath))
    throw Error("计划必须来自当前项目");
  const release = command === "inspect" ? undefined : await lockfile.lock(dir);
  try {
    const statePath = path.join(dir, "state.json");
    const state: State & { planHash: string } = JSON.parse(
      String(await read(statePath)),
    );
    const raw = await read(planPath);
    const plan: Plan = JSON.parse(String(raw));
    if (
      plan.runId !== runId ||
      plan.schemaVersion !== 1 ||
      hash(raw) !== state.planHash ||
      state.results.length !== plan.assets.length
    )
      throw Error("计划已更改或记录不完整");
    checkProject(plan.project);
    checkAssets(plan.assets);
    const saveState = () => save(statePath, state);
    state.alternates ??= plan.assets.map((a) =>
      Array.from({ length: (a.candidates ?? 1) - 1 }, () => ({})),
    );
    const versions = state.results.map((r, i) => [r, ...state.alternates![i]]);
    state.selected ??= versions.map((v) => (v.length === 1 ? 1 : null));
    const cache = (i: number, n: number) =>
      path.join(dir, (n === 1 ? "" : "v" + n + ".") + plan.assets[i].file);
    const checked = async (i: number, n: number) => {
      const r = versions[i][n - 1];
      if (!r?.sha256 || r.error) throw Error("候选尚不可用");
      const bytes = await read(cache(i, n));
      if (hash(bytes) !== r.sha256)
        throw Error("缓存校验失败：" + plan.assets[i].file);
      return bytes;
    };
    const target = plan.assets.findIndex((a) => a.id === get("id"));
    if (
      (command === "redo" || (command === "approve" && !get("input"))) &&
      target < 0
    )
      throw Error("请用 --id 指定本批次素材");
    if (command === "approve" && get("input")) {
      if (get("candidate") || get("id")) throw Error("清单与单项选择不能混用");
      const data = JSON.parse(String(await read(get("input")!)));
      if (
        data?.runId !== runId ||
        !Array.isArray(data.selections) ||
        data.selections.length !== versions.length
      )
        throw Error("选择清单批次错误或不完整");
      const selected: number[] = [];
      for (const row of data.selections) {
        const i = plan.assets.findIndex((a) => a.id === row?.id);
        const n = row?.candidate;
        if (
          i < 0 ||
          selected[i] ||
          !Number.isInteger(n) ||
          n < 1 ||
          n > versions[i].length ||
          versions[i][n - 1].sha256 !== row.sha256
        )
          throw Error("选择清单含重复项、错误版本或摘要不符");
        await checked(i, n);
        selected[i] = n;
      }
      state.selected = selected;
      await saveState();
    } else if (command === "approve") {
      const n = Number(get("candidate"));
      if (!Number.isInteger(n) || n < 1 || n > versions[target].length)
        throw Error("候选序号无效");
      await checked(target, n);
      state.selected[target] = n;
      await saveState();
    }
    const pending: { i: number; n: number; r: Result }[] = [];
    if (command === "redo") {
      if (!plan.assets[target].prompt || state.local)
        throw Error("仅生成项支持重做");
      if (!versions[target][0].requestId) throw Error("请先执行原计划");
      const r: Result = { extra: get("prompt") };
      state.alternates[target].push(r);
      const n = versions[target].push(r);
      state.selected[target] = null;
      pending.push({ i: target, n, r });
    }
    if (command === "run" && !state.local) {
      for (const [i, list] of versions.entries())
        for (const [index, r] of list.entries()) {
          try {
            await checked(i, index + 1);
          } catch {
            pending.push({ i, n: index + 1, r });
          }
        }
    }
    if (pending.length) {
      if (state.workspace && state.workspace !== hash(workspace))
        throw Error("请沿用原工作区");
      const call = await connect();
      state.workspace = hash(workspace);
      if (plan.assets.some((a) => a.prompt)) {
        if (
          plan.assets.some((a) => a.prompt && format(a) !== "svg") &&
          ((await call("status")) as { imageDeliveryVersion?: number })
            .imageDeliveryVersion !== 1
        )
          throw Error("请升级后台以支持图片交付");
        state.boardId ??=
          plan.project.boardId ??
          ((await call("resolve_generation_board")) as { boardId: string })
            .boardId;
      }
      await saveState();
      for (const { i, n, r } of pending) {
        const original = plan.assets[i];
        const a = r.extra
          ? { ...original, prompt: original.prompt + "\n" + r.extra }
          : original;
        try {
          const { bytes, ...meta } = await produce(
            a,
            r,
            plan,
            state,
            call,
            saveState,
            timeout,
          );
          if (r.sha256 && r.sha256 !== meta.sha256)
            throw Error("原素材已改变，不能恢复相同版本");
          const tmp = cache(i, n) + "." + randomUUID();
          await writeFile(tmp, bytes, { flag: "wx", mode: 0o600 });
          await rename(tmp, cache(i, n));
          Object.assign(r, meta);
          delete r.error;
        } catch (e) {
          r.error = e instanceof Error ? e.message : String(e);
        }
        await saveState();
      }
    }
    const items = [];
    for (const [i, a] of plan.assets.entries()) {
      const choices = [];
      for (const [index, r] of versions[i].entries()) {
        const n = index + 1;
        let error = r.error;
        if (r.sha256)
          try {
            await checked(i, n);
          } catch (e) {
            error = String(e);
          }
        choices.push({
          ...r,
          candidate: n,
          cache: cache(i, n),
          ready: Boolean(r.sha256 && !error),
          error,
        });
      }
      const selected = state.selected[i];
      const picked = selected ? choices[selected - 1] : undefined;
      const current = picked ?? choices[0];
      items.push({
        ...a,
        ...current,
        selected,
        choices,
        ready: Boolean(picked?.ready),
        prompt: current.extra ? a.prompt + "\n" + current.extra : a.prompt,
      });
    }
    const ready = items.every((item) => item.ready);
    const complete = items.every((item) => item.choices.every((c) => c.ready));
    if (command === "preview")
      return { ...(await preview(dir, runId, items)), items, ready, complete };
    if (command === "pack-export") {
      if (!ready) throw Error("请先选定所有交付版本");
      const out = get("out");
      if (!out) throw Error("需要 --out 新目录");
      checkOut(out);
      if (await info(out)) throw Error("素材包目录已存在");
      const parent = out.split("/").slice(0, -1).join("/");
      if (parent) await directory(parent, true);
      const tmp = out + ".tmp-" + randomUUID();
      await mkdir(tmp);
      try {
        for (const [i, item] of items.entries())
          await writeFile(
            path.join(tmp, item.file),
            await checked(i, item.selected!),
            { flag: "wx" },
          );
        await save(path.join(tmp, "pack.json"), {
          schemaVersion: 1,
          runId,
          assets: items.map(
            ({ id, file, kind, width, height, sha256, selected }) => ({
              id,
              file,
              kind,
              width,
              height,
              sha256,
              selected,
            }),
          ),
        });
        await rename(tmp, out);
      } catch (e) {
        await rm(tmp, { recursive: true, force: true });
        throw e;
      }
      return { runId, ready, complete, items, pack: out };
    }
    if (command === "export") {
      if (!ready) throw Error("还有未完成或校验失败的素材，请先 inspect");
      const out = get("out") ?? plan.project.out;
      checkOut(out);
      await directory(out, true);
      const targets = items.map((item) => path.join(out, item.file));
      for (const [i, target] of targets.entries()) {
        if (
          (await info(target)) &&
          hash(await read(target)) !== items[i].sha256
        )
          throw Error("目标文件已存在且内容不同：" + target);
      }
      for (const [i, target] of targets.entries()) {
        if (!(await info(target)))
          await writeFile(target, await checked(i, items[i].selected!), {
            flag: "wx",
          });
        if (hash(await read(target)) !== items[i].sha256)
          throw Error("导出校验失败：" + target);
        const exported = (versions[i][items[i].selected! - 1].exported ??= []);
        if (!exported.includes(target)) exported.push(target);
        items[i].exported = exported;
        await saveState();
      }
    }
    return {
      runId,
      planPath,
      project: plan.project,
      boardId: state.boardId,
      ready,
      complete,
      items,
    };
  } finally {
    await release?.();
  }
}

async function unpack(input?: string) {
  if (!input || !(await info(input))?.isDirectory())
    throw Error("请用 --input 指定素材包目录");
  const pack = JSON.parse(String(await read(path.join(input, "pack.json"))));
  if (pack?.schemaVersion !== 1 || !Array.isArray(pack.assets))
    throw Error("素材包格式无效");
  const entries = pack.assets as {
    id: string;
    file: string;
    kind?: string;
    sha256: string;
  }[];
  checkAssets(
    entries.map(({ id, file, kind }) => ({
      id,
      file,
      kind,
      assetPath: "local",
    })),
  );
  const list = [];
  let total = 0;
  for (const { id, file, kind, sha256 } of entries) {
    const name = path.join(input, file);
    const size = (await info(name))?.size ?? 0;
    total += size;
    if (size > 32 * 1024 * 1024 || total > 256 * 1024 * 1024)
      throw Error("素材包超过单文件 32 MiB 或合计 256 MiB");
    const bytes = await read(name);
    if (hash(bytes) !== sha256) throw Error("素材包校验失败：" + file);
    list.push({ id, file, kind, bytes });
  }
  return list;
}
