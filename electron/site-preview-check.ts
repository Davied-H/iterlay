import { normalizeCanvasLinkUrl, type SitePreviewCheck } from "../shared/canvas-link.js";
import { fetchSiteResource, type ResourceFetcher, type SiteResource } from "./site-icon-cache.js";

/** 只对确定被拒绝的策略阻止预览，其余仍交给浏览器处理。 */
export function deniesSiteEmbedding(resource: SiteResource, target: URL, parentOrigin: string): boolean {
  const policies = (resource.contentSecurityPolicy ?? "").split(",");
  let hasAncestors = false;
  for (const policy of policies) {
    const directive = policy.split(";").map(value => value.trim()).find(value => /^frame-ancestors(?:\s|$)/iu.test(value));
    if (!directive) continue;
    hasAncestors = true;
    const sources = directive.split(/\s+/u).slice(1);
    if (!sources.length || sources.length === 1 && sources[0].toLowerCase() === "'none'") return true;
    if (sources.every(source => source.toLowerCase() === "'self'" || source.toLowerCase() === "'none'")) {
      if (target.origin !== parentOrigin) return true;
    }
  }
  // 强制frame-ancestors存在时优先于旧的X-Frame-Options。
  if (hasAncestors) return false;
  const frame = (resource.frameOptions ?? "").trim().toUpperCase();
  return frame === "DENY" || frame === "SAMEORIGIN" && target.origin !== parentOrigin;
}

export async function checkSitePreview(input: unknown, parent: unknown, fetcher: ResourceFetcher = fetchSiteResource): Promise<SitePreviewCheck> {
  const normalized = typeof input === "string" && normalizeCanvasLinkUrl(input);
  if (!normalized) return { status: "unknown" };
  const parentOrigin = typeof parent === "string" ? parent : "null";
  let url = new URL(normalized);
  const deadline = Date.now() + 8000;
  try {
    for (let hop = 0; hop < 6; hop++) {
      const result = await fetcher(url, 0, deadline, true);
      if (result.status >= 300 && result.status < 400 && result.location) {
        const next = normalizeCanvasLinkUrl(new URL(result.location, url).href);
        if (!next) return { status: "unavailable", reason: "network" };
        url = new URL(next);
        continue;
      }
      if ([401, 403].includes(result.status)) return { status: "unknown" };
      if (result.status >= 400) return { status: "unavailable", reason: "http" };
      if (deniesSiteEmbedding(result, url, parentOrigin)) return { status: "blocked", reason: "frame-policy" };
      return { status: "available" };
    }
    return { status: "unavailable", reason: "network" };
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
    if (/CERT|TLS|SSL|SELF_SIGNED|UNABLE_TO_VERIFY/iu.test(code)) return { status: "unavailable", reason: "tls" };
    if (["ENOTFOUND", "ECONNREFUSED", "ECONNRESET", "EHOSTUNREACH"].includes(code)) return { status: "unavailable", reason: "network" };
    // 本地网络保护、超时或探测环境差异，不推断浏览器也一定失败。
    return { status: "unknown" };
  }
}
