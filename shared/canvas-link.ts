export interface SiteIconResult {
  origin: string;
  dataUrl: string | null;
}

/** 链接卡片与网页预览共用的HTTP(S)地址规则。 */
export function normalizeCanvasLinkUrl(value: string): string | undefined {
  if (!value.trim() || value.length > 2048) return undefined;
  try {
    const url = new URL(value.trim());
    if (
      !["http:", "https:"].includes(url.protocol) ||
      !url.hostname ||
      url.username ||
      url.password
    )
      return undefined;
    return url.href;
  } catch {
    return undefined;
  }
}

export interface SitePreviewCheck {
  status: "available" | "blocked" | "unavailable" | "unknown";
  reason?: "tls" | "frame-policy" | "http" | "network";
}

/** 地址栏允许省略协议；画板粘贴文本仍沿用严格网址规则。 */
export function normalizeCanvasAddressInput(value: string): string | undefined {
  const text = value.trim();
  const full = normalizeCanvasLinkUrl(text);
  if (full) return full;
  if (/^(?:localhost|(?:[a-z0-9-]+\.)+[a-z0-9-]+)(?::\d{1,5})?(?:[/?#][^\s]*)?$/iu.test(text)) {
    return normalizeCanvasLinkUrl(`https://${text}`);
  }
  return undefined;
}
