import { rank } from "./project-discovery.js";
import { readdir } from "node:fs/promises";
import lockfile from "proper-lockfile";
import {
  normalizeImageDelivery,
  deliveryDimensions,
} from "../../shared/image-output-delivery.js";
import { sanitizeSvg } from "../../electron/media/svg-artifact.js";

type Rule = {
  name: string;
  prompt: string;
  format?: string;
  size?: string;
  fit?: string;
  kind?: string;
  referencePaths?: string[];
};
type Entry = {
  runId: string;
  id: string;
  file: string;
  prompt?: string;
  kind?: string;
  source?: string;
  width?: number;
  height?: number;
  ready: boolean;
  cache: string;
};
type Labels = { category?: string; tags?: string[]; archived?: boolean };
type Library = {
  schemaVersion: 2;
  templates: (Rule & { version: number })[];
  labels: Record<string, Labels>;
};
type Get = (key: string) => string | undefined;
type IO = {
  read: (file: string) => Promise<Buffer>;
  save: (file: string, value: unknown) => Promise<void>;
  directory: (dir: string) => Promise<string>;
  inspect: (id: string) => Promise<Entry[]>;
};
const file = ".iterlay/library.json";
async function library(read: IO["read"]): Promise<Library> {
  if (!(await readdir(".iterlay")).includes("library.json"))
    return { schemaVersion: 2, templates: [], labels: {} };
  const data = JSON.parse(String(await read(file)));
  if (
    data?.schemaVersion !== 2 ||
    !Array.isArray(data.templates) ||
    !data.labels
  )
    throw Error("项目素材库格式错误");
  return data;
}
function checkRule(rule: Rule) {
  if (
    !rule ||
    typeof rule !== "object" ||
    !rule.name ||
    !rule.prompt ||
    !rule.name.trim() ||
    !rule.prompt.trim()
  )
    throw Error("需要模板名称和提示词");
  for (const [k, v] of Object.entries(rule)) {
    if (k === "referencePaths") {
      if (
        !Array.isArray(v) ||
        v.length > 4 ||
        v.some((ref) => typeof ref !== "string" || !ref.trim())
      )
        throw Error("最多指定四张受管参考图");
    } else if (
      !["name", "prompt", "format", "size", "fit", "kind"].includes(k) ||
      (v !== undefined && (typeof v !== "string" || !v.trim()))
    )
      throw Error("模板字段无效：" + k);
  }
  if (
    !/^[\p{L}\p{N}_-]+$/u.test(rule.name) ||
    (rule.format && !["png", "jpeg", "webp", "svg"].includes(rule.format)) ||
    (rule.kind && !["image", "icon", "svg"].includes(rule.kind))
  )
    throw Error("模板名称、类型或格式无效");
  if (
    (rule.format === "svg" || rule.kind === "svg") &&
    (rule.fit ||
      rule.referencePaths?.length ||
      (rule.format && rule.format !== "svg"))
  )
    throw Error("SVG 模板不支持参考图、位图格式或裁切");
  normalizeImageDelivery({ size: rule.size, fit: rule.fit });
  const dims = deliveryDimensions(rule.size);
  if (rule.kind === "icon" && dims && dims.width !== dims.height)
    throw Error("图标尺寸必须为正方形");
  if (/[{}]{2}/u.test(rule.prompt.replace(/\{\{[\p{L}\p{N}_-]+\}\}/gu, "")))
    throw Error("模板变量请使用 {{名称}}");
}
export async function expandTemplates(
  assets: Record<string, unknown>[],
  read: IO["read"],
) {
  if (!Array.isArray(assets) || !assets.some((a) => a?.recipe !== undefined))
    return;
  const db = await library(read);
  for (const a of assets) {
    if (!a?.recipe) continue;
    if (
      typeof a.recipe !== "string" ||
      a.assetPath !== undefined ||
      a.templateId !== undefined ||
      a.recipeVersion !== undefined ||
      a.referencePaths !== undefined ||
      (a.prompt !== undefined && typeof a.prompt !== "string")
    )
      throw Error("项目模板参数冲突");
    const rule = db.templates.findLast(
      (t) => t.name + "@" + t.version === a.recipe || t.name === a.recipe,
    );
    if (!rule) throw Error("项目模板不存在：" + a.recipe);
    const { version, ...body } = rule;
    checkRule(body);
    const vars = a.vars === undefined ? {} : a.vars;
    if (!vars || typeof vars !== "object" || Array.isArray(vars))
      throw Error("vars 必须为对象");
    const used = new Set<string>();
    const prompt = rule.prompt.replace(
      /\{\{([\p{L}\p{N}_-]+)\}\}/gu,
      (_, key: string) => {
        const v = Object.hasOwn(vars, key)
          ? (vars as Record<string, unknown>)[key]
          : undefined;
        if (typeof v !== "string" || !v.trim())
          throw Error("缺少模板变量：" + key);
        used.add(key);
        return v;
      },
    );
    if (Object.keys(vars).some((k) => !used.has(k)))
      throw Error("提供了未使用的模板变量");
    for (const key of ["size", "kind", "fit"] as const)
      if (rule[key]) {
        if (a[key] !== undefined && a[key] !== rule[key])
          throw Error("输出规格与模板冲突：" + key);
        a[key] = rule[key];
      }
    if (
      rule.format &&
      String(a.file).split(".").at(-1)?.replace(/^jpg$/, "jpeg") !== rule.format
    )
      throw Error("文件格式与模板冲突");
    a.prompt = [prompt, a.prompt].filter(Boolean).join("\n");
    a.recipe = rule.name + "@" + version;
    if (rule.referencePaths?.length) a.referencePaths = rule.referencePaths;
    delete a.vars;
  }
}
export async function manage(action: string, get: Get, io: IO) {
  const release = await lockfile.lock(".iterlay");
  try {
    const db = await library(io.read);
    const name = get("name");
    if (action === "templates")
      return db.templates.filter((t) => !name || t.name === name);
    async function selected() {
      const run = get("run"),
        id = get("id");
      if (!run || !id || !/^[a-f0-9-]{36}$/.test(run))
        throw Error("需要 --run 和 --id");
      const item = (await io.inspect(run)).find((a) => a.id === id);
      if (!item?.ready) throw Error("素材不存在或尚未通过检查");
      return item;
    }
    if (action === "template-save" || action === "template-extract") {
      let rule: Rule;
      if (action === "template-save") {
        if (!get("input")) throw Error("需要 --input 模板文件");
        rule = JSON.parse(String(await io.read(get("input")!)));
      } else {
        const item = await selected();
        const format = item.file.split(".").at(-1)!.replace(/^jpg$/, "jpeg");
        rule = {
          name: name ?? "",
          prompt: get("prompt") ?? item.prompt ?? "参照原图风格，绘制 {{主体}}",
          kind: item.kind,
          format,
          size: item.width + "x" + item.height,
        };
        if (format !== "svg" && item.source)
          rule.referencePaths = [item.source];
        if (format === "svg" && !get("prompt") && !item.prompt)
          throw Error("请用 --prompt 补充 SVG 规则");
      }
      checkRule(rule);
      const previous = db.templates.findLast((t) => t.name === rule.name);
      const next = { ...rule, version: (previous?.version ?? 0) + 1 };
      if (
        db.templates.some(
          (t) => t.name === next.name && t.version === next.version,
        )
      )
        throw Error("模板版本冲突");
      db.templates.push(next);
      await io.save(file, db);
      return next;
    }
    if (action === "assets" || action === "recommend") {
      const items = [];
      const runs = (await readdir(".iterlay")).includes("runs")
        ? await readdir(await io.directory(".iterlay/runs"))
        : [];
      for (const run of runs.filter(
        (id) =>
          /^[a-f0-9-]{36}$/.test(id) && (!get("run") || id === get("run")),
      )) {
        for (const item of await io.inspect(run)) {
          const labels = db.labels[run + "/" + item.id] ?? {};
          if (
            !item.ready ||
            Boolean(labels.archived) !== (get("archived") === "true") ||
            (get("category") && labels.category !== get("category"))
          )
            continue;
          if (
            [
              item.id,
              item.file,
              item.prompt,
              labels.category,
              ...(labels.tags ?? []),
            ]
              .join(" ")
              .toLowerCase()
              .includes(
                action === "recommend"
                  ? ""
                  : (get("query")?.toLowerCase() ?? ""),
              )
          )
            items.push({ ...item, ...labels });
        }
      }
      if (action === "recommend") {
        const query = get("query")?.trim();
        if (!query) throw Error("请提供 --query");
        const latest = [
          ...new Map(db.templates.map((t) => [t.name, t])).values(),
        ];
        return {
          templates: rank(latest, query, (t) =>
            [t.name, t.prompt, t.kind, t.format].join(" "),
          ),
          assets: rank(items, query, (t) =>
            [
              t.id,
              t.file,
              t.prompt,
              t.kind,
              t.category,
              ...(t.tags ?? []),
            ].join(" "),
          ),
        };
      }
      return items;
    }
    if (!["label", "archive", "restore"].includes(action))
      throw Error("未知项目操作");
    const item = await selected();
    const key = item.runId + "/" + item.id;
    const labels = (db.labels[key] ??= {});
    if (action === "label") {
      if (!get("category") && !get("tags"))
        throw Error("需要 --category 或 --tags");
      if (get("category")) labels.category = get("category");
      if (get("tags"))
        labels.tags = [
          ...new Set(
            get("tags")!
              .split(",")
              .map((t) => t.trim())
              .filter(Boolean),
          ),
        ];
    } else labels.archived = action === "archive";
    await io.save(file, db);
    return { key, ...labels };
  } finally {
    await release();
  }
}
export function checkIcon(bytes: Buffer) {
  const source = bytes.toString();
  if (/<(?:image|script|foreignObject|text)\b/iu.test(source))
    throw Error("图标不支持嵌图、脚本、外部对象或文字");
  const icon = sanitizeSvg(bytes);
  const svg = icon.bytes.toString();
  const box = svg
    .match(/^<svg\b[^>]*\bviewBox="([^"]+)"/u)?.[1]
    .trim()
    .split(/[ ,]+/u)
    .map(Number);
  if (
    !box ||
    box.length !== 4 ||
    box.some((n) => !Number.isFinite(n)) ||
    box[0] !== 0 ||
    box[1] !== 0 ||
    box[2] <= 0 ||
    box[2] !== box[3] ||
    icon.width !== icon.height
  )
    throw Error("图标需要正方形尺寸和 0 0 N N 的 viewBox");
  if (!/<(?:path|rect|circle|ellipse|line|polyline|polygon)\b/u.test(svg))
    throw Error("图标缺少矢量图形");
  const strokes = [
    ...new Set(
      [...svg.matchAll(/ stroke-width="([^"]+)"/gu)].map((m) => Number(m[1])),
    ),
  ];
  if (strokes.length > 1 || strokes.some((n) => !Number.isFinite(n) || n <= 0))
    throw Error("请使用统一的正数描边宽度");
  return {
    width: icon.width,
    height: icon.height,
    viewBox: box,
    strokeWidth: strokes[0],
  };
}
