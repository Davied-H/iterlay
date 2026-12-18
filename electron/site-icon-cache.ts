import { createHash, randomUUID } from "node:crypto";
import { lookup } from "node:dns/promises";
import {
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP } from "node:net";
import path from "node:path";
import { parse } from "node-html-parser";
import {
  normalizeCanvasLinkUrl,
  type SiteIconResult,
} from "../shared/canvas-link.js";
import { sanitizeSvg } from "./media/svg-artifact.js";
import { detectRemoteImageMime } from "./remote-image.js";

const ICON_LIMIT = 512 * 1024;
const PAGE_LIMIT = 1024 * 1024;
const SUCCESS_TTL = 7 * 24 * 60 * 60 * 1000;
const RETRY_TTL = 60 * 60 * 1000;
const MAX_ENTRIES = 256;
const blocked = new BlockList();
for (const [ip, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3],
] as const)
  blocked.addSubnet(ip, bits, "ipv4");
const ipv6Global = new BlockList();
ipv6Global.addSubnet("2000::", 3, "ipv6");
blocked.addSubnet("2001::", 23, "ipv6");
blocked.addSubnet("2001:db8::", 32, "ipv6");
blocked.addSubnet("2002::", 16, "ipv6");

export function isPublicSiteAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !blocked.check(address, "ipv4");
  return (
    family === 6 &&
    ipv6Global.check(address, "ipv6") &&
    !blocked.check(address, "ipv6")
  );
}

function resourceUrl(value: string): URL {
  const normalized = normalizeCanvasLinkUrl(value);
  if (!normalized) throw new Error("网站地址无效。");
  const url = new URL(normalized);
  const host = url.hostname.replace(/^\[|\]$/gu, "").toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    (isIP(host) && !isPublicSiteAddress(host))
  )
    throw new Error("不自动读取本地网络图标。");
  return url;
}

export interface SiteResource {
  status: number;
  location?: string;
  contentType: string;
  bytes: Buffer;
  frameOptions?: string;
  contentSecurityPolicy?: string;
}
export type ResourceFetcher = (
  url: URL,
  limit: number,
  deadline: number,
  headersOnly?: boolean,
) => Promise<SiteResource>;

/** 每跳独立校验并将DNS结果绑定到连接，自动图标请求不携带Cookie或凭据。 */
export const fetchSiteResource: ResourceFetcher = async (
  url,
  limit,
  deadline,
  headersOnly = false,
) => {
  const checked = resourceUrl(url.href);
  const host = checked.hostname.replace(/^\[|\]$/gu, "");
  let dnsTimer: ReturnType<typeof setTimeout> | undefined;
  let addresses: Array<{ address: string; family: number }>;
  try {
    addresses = isIP(host)
      ? [{ address: host, family: isIP(host) }]
      : await Promise.race([
          lookup(host, { all: true }),
          new Promise<never>((_, reject) => {
            dnsTimer = setTimeout(
              () => reject(new Error("网站解析超时。")),
              Math.max(1, deadline - Date.now()),
            );
          }),
        ]);
  } finally {
    clearTimeout(dnsTimer);
  }
  if (
    !addresses.length ||
    addresses.some((item) => !isPublicSiteAddress(item.address))
  )
    throw new Error("网站地址不允许自动读取。");
  const address = addresses[0];
  const remaining = deadline - Date.now();
  if (remaining <= 0) throw new Error("网站请求超时。");
  return new Promise((resolve, reject) => {
    const req = (checked.protocol === "https:" ? httpsRequest : httpRequest)(
      checked,
      {
        method: "GET",
        agent: false,
        family: address.family,
        lookup: (_hostname, _options, callback) =>
          callback(null, address.address, address.family),
        headers: {
          Accept: "text/html,image/*;q=0.9,*/*;q=0.1",
          "Accept-Encoding": "identity",
          "User-Agent": "Iterlay/1.0 SiteIcon",
        },
      },
      (response) => {
        const status = response.statusCode ?? 0;
        const contentType = String(response.headers["content-type"] ?? "")
          .split(";", 1)[0]
          .toLowerCase();
        if (status >= 300 && status < 400) {
          response.destroy();
          resolve({
            status,
            location: response.headers.location,
            contentType,
            bytes: Buffer.alloc(0),
          });
          return;
        }
        if (headersOnly) {
          response.destroy();
          resolve({ status, contentType, bytes: Buffer.alloc(0),
            frameOptions: String(response.headers["x-frame-options"] ?? ""),
            contentSecurityPolicy: String(response.headers["content-security-policy"] ?? "") });
          return;
        }
        if (Number(response.headers["content-length"]) > limit) {
          req.destroy(new Error("网站资源过大。"));
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        response.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > limit) {
            req.destroy(new Error("网站资源过大。"));
            return;
          }
          chunks.push(chunk);
        });
        response.on("end", () =>
          resolve({ status, contentType, bytes: Buffer.concat(chunks) }),
        );
        response.on("error", reject);
      },
    );
    const timer = setTimeout(
      () => req.destroy(new Error("网站请求超时。")),
      remaining,
    );
    req.on("close", () => clearTimeout(timer));
    req.on("error", reject);
    req.end();
  });
};

interface CacheEntry extends SiteIconResult {
  expiresAt: number;
}
interface SiteIconOptions {
  fetcher?: ResourceFetcher;
  now?: () => number;
}

export class SiteIconCache {
  private readonly pending = new Map<string, Promise<SiteIconResult>>();
  private active = 0;
  private readonly waiting: Array<() => void> = [];
  constructor(
    private readonly directory: string,
    private readonly options: SiteIconOptions = {},
  ) {}

  async get(input: unknown): Promise<SiteIconResult> {
    if (typeof input !== "string") throw new Error("网站地址无效。");
    const normalized = normalizeCanvasLinkUrl(input);
    if (!normalized) throw new Error("网站地址无效。");
    const origin = new URL(normalized).origin;
    const pending = this.pending.get(origin);
    if (pending) return pending;
    const task = this.load(origin).finally(() => this.pending.delete(origin));
    this.pending.set(origin, task);
    return task;
  }

  private async load(origin: string): Promise<SiteIconResult> {
    const key = createHash("sha256").update(origin).digest("hex");
    const file = path.join(this.directory, key + ".json");
    let cached: CacheEntry | undefined;
    try {
      if ((await stat(file)).size <= ICON_LIMIT * 2) {
        const entry = JSON.parse(await readFile(file, "utf8")) as CacheEntry;
        if (
          entry.origin === origin &&
          typeof entry.expiresAt === "number" &&
          Number.isFinite(entry.expiresAt) &&
          (entry.dataUrl === null ||
            (typeof entry.dataUrl === "string" &&
              /^data:image\/(?:png|jpeg|webp|gif|x-icon|svg\+xml);base64,[A-Za-z0-9+/=]+$/u.test(
                entry.dataUrl,
              )))
        )
          cached = entry;
      }
    } catch {
      /* 缓存缺失或损坏时重新获取。 */
    }
    const now = this.options.now ?? Date.now;
    if (cached && cached.expiresAt > now())
      return { origin, dataUrl: cached.dataUrl };
    await this.acquire();
    let dataUrl = cached?.dataUrl ?? null;
    let ttl = RETRY_TTL;
    try {
      dataUrl = await this.discover(origin);
      ttl = SUCCESS_TTL;
    } catch {
      /* 保留过期但可用的图标，失败一小时后再试。 */
    } finally {
      this.release();
    }
    const result = { origin, dataUrl };
    const temporary = file + "." + randomUUID() + ".tmp";
    try {
      await mkdir(this.directory, { recursive: true });
      await writeFile(
        temporary,
        JSON.stringify({ ...result, expiresAt: now() + ttl }),
        { mode: 0o600 },
      );
      await rename(temporary, file);
      await this.prune();
    } catch {
      /* 缓存写入失败不影响本次图标显示。 */
    } finally {
      await rm(temporary, { force: true }).catch(() => undefined);
    }
    return result;
  }

  private async discover(origin: string): Promise<string> {
    const deadline = Date.now() + 12_000;
    let candidates: string[] = [];
    try {
      const page = await this.download(origin + "/", PAGE_LIMIT, deadline);
      if (
        page.resource.status === 200 &&
        ["text/html", "application/xhtml+xml"].includes(
          page.resource.contentType,
        )
      ) {
        const document = parse(page.resource.bytes.toString("utf8"));
        const baseHref = document
          .querySelector("base[href]")
          ?.getAttribute("href");
        const base = new URL(baseHref ?? page.url, page.url);
        candidates = document
          .querySelectorAll("link[rel][href]")
          .filter((link) =>
            /(?:^|\s)(?:icon|apple-touch-icon)(?:$|\s)/iu.test(
              link.getAttribute("rel") ?? "",
            ),
          )
          .slice(0, 6)
          .map((link) => new URL(link.getAttribute("href")!, base).href);
      }
    } catch {
      /* 根页不可用时仍尝试默认favicon。 */
    }
    candidates.push(origin + "/favicon.ico");
    for (const candidate of [...new Set(candidates)].slice(0, 7)) {
      try {
        const { resource } = await this.download(
          candidate,
          ICON_LIMIT,
          deadline,
        );
        if (resource.status !== 200 || !resource.bytes.length) continue;
        let bytes = resource.bytes;
        let mime = detectRemoteImageMime(bytes);
        if (
          !mime &&
          bytes.length >= 6 &&
          bytes.readUInt32LE(0) === 0x00010000 &&
          bytes.readUInt16LE(4) > 0
        )
          mime = "image/x-icon";
        if (
          !mime &&
          (resource.contentType === "image/svg+xml" ||
            /<svg[\s>]/iu.test(bytes.toString("utf8", 0, 256)))
        ) {
          bytes = sanitizeSvg(bytes).bytes;
          mime = "image/svg+xml";
        }
        if (mime) return `data:${mime};base64,${bytes.toString("base64")}`;
      } catch {
        /* 单个候选失败时继续默认图标。 */
      }
    }
    throw new Error("未找到网站图标。");
  }

  private async download(
    input: string,
    limit: number,
    deadline: number,
  ): Promise<{ url: string; resource: SiteResource }> {
    let url = resourceUrl(input);
    for (let redirects = 0; redirects <= 4; redirects++) {
      if (Date.now() >= deadline) throw new Error("网站请求超时。");
      const resource = await (this.options.fetcher ?? fetchSiteResource)(
        url,
        limit,
        deadline,
      );
      if (resource.bytes.length > limit) throw new Error("网站资源过大。");
      if (
        resource.status >= 300 &&
        resource.status < 400 &&
        resource.location
      ) {
        url = resourceUrl(new URL(resource.location, url).href);
        continue;
      }
      return { url: url.href, resource };
    }
    throw new Error("网站重定向过多。");
  }

  private async acquire(): Promise<void> {
    if (this.active >= 4)
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    else this.active++;
  }
  private release(): void {
    const next = this.waiting.shift();
    if (next) next();
    else this.active--;
  }
  private async prune(): Promise<void> {
    const names = (await readdir(this.directory)).filter((name) =>
      /^[a-f0-9]{64}\.json$/u.test(name),
    );
    if (names.length <= MAX_ENTRIES) return;
    const files = await Promise.all(
      names.map(async (name) => ({
        name,
        time: (await stat(path.join(this.directory, name))).mtimeMs,
      })),
    );
    files.sort((a, b) => a.time - b.time);
    await Promise.all(
      files
        .slice(0, files.length - MAX_ENTRIES)
        .map((file) =>
          rm(path.join(this.directory, file.name), { force: true }),
        ),
    );
  }
}
