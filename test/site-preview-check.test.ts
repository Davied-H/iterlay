import { describe, expect, it, vi } from "vitest";
import { checkSitePreview, deniesSiteEmbedding } from "../electron/site-preview-check";
import type { SiteResource } from "../electron/site-icon-cache";
const response = (patch: Partial<SiteResource> = {}): SiteResource => ({ status: 200, contentType: "text/html", bytes: Buffer.alloc(0), ...patch });

describe("网页预览诊断", () => {
  it.each(["ERR_TLS_CERT_ALTNAME_INVALID", "CERT_HAS_EXPIRED", "DEPTH_ZERO_SELF_SIGNED_CERT"])("证书错误%s明确返回TLS失败", async code => {
    const fetcher = vi.fn(async () => { throw Object.assign(new Error("certificate"), { code }); });
    await expect(checkSitePreview("https://example.com", "http://127.0.0.1:5180", fetcher)).resolves.toEqual({ status: "unavailable", reason: "tls" });
  });
  it("识别拒绝嵌入，同源允许，CSP祖先规则优先于XFO", () => {
    const target = new URL("https://example.com");
    expect(deniesSiteEmbedding(response({ frameOptions: "DENY" }), target, "https://example.com")).toBe(true);
    expect(deniesSiteEmbedding(response({ frameOptions: "SAMEORIGIN" }), target, "http://localhost:5180")).toBe(true);
    expect(deniesSiteEmbedding(response({ frameOptions: "SAMEORIGIN" }), target, target.origin)).toBe(false);
    expect(deniesSiteEmbedding(response({ contentSecurityPolicy: "default-src 'self'; frame-ancestors 'none'" }), target, target.origin)).toBe(true);
    expect(deniesSiteEmbedding(response({ contentSecurityPolicy: "frame-ancestors 'self'" }), target, "null")).toBe(true);
    expect(deniesSiteEmbedding(response({ contentSecurityPolicy: "frame-ancestors *", frameOptions: "DENY" }), target, "null")).toBe(false);
  });
  it("逐跳请求只读取响应头，按最终页面检查策略", async () => {
    const fetcher = vi.fn(async (url: URL) => url.pathname === "/"
      ? response({ status: 302, location: "/login" }) : response({ frameOptions: "DENY" }));
    await expect(checkSitePreview("https://example.com", "null", fetcher)).resolves.toEqual({ status: "blocked", reason: "frame-policy" });
    expect(fetcher.mock.calls[1][0].pathname).toBe("/login");
    expect(fetcher).toHaveBeenLastCalledWith(expect.any(URL), 0, expect.any(Number), true);
  });
  it("不会将无登录态或探测超时误判为浏览器不可访问", async () => {
    await expect(checkSitePreview("https://example.com", "null", async () => response({ status: 401 }))).resolves.toEqual({ status: "unknown" });
    await expect(checkSitePreview("https://example.com", "null", async () => { throw new Error("网站请求超时。"); })).resolves.toEqual({ status: "unknown" });
    const fetcher = vi.fn();
    await expect(checkSitePreview("file:///tmp/test.html", "null", fetcher)).resolves.toEqual({ status: "unknown" });
    expect(fetcher).not.toHaveBeenCalled();
  });
});
