export interface LinkBrowserSize { width: number; height: number; pixelRatio?: number }
export interface LinkBrowserFrame extends LinkBrowserSize {
  sequence: number;
  image?: string;
  url: string;
  loading: boolean;
  error?: string;
}
export type LinkBrowserInput =
  | { type: "text"; text: string }
  | { type: "key"; key: string; modifiers?: Array<"shift" | "control" | "alt" | "meta"> }
  | { type: "mouseMove" | "mouseDown" | "mouseUp"; x: number; y: number; button?: "left" | "middle" | "right"; clickCount?: number }
  | { type: "wheel"; x: number; y: number; deltaX: number; deltaY: number };

export function normalizeLinkBrowserSize(input: unknown): LinkBrowserSize {
  const value = input as Partial<LinkBrowserSize> | null;
  if (!value || !Number.isFinite(value.width) || !Number.isFinite(value.height)) throw new Error("兼容预览尺寸无效。");
  const width = Math.round(Math.max(240, Math.min(1920, value.width!)));
  const height = Math.round(Math.max(200, Math.min(1440, value.height!)));
  const requested = Number.isFinite(value.pixelRatio) ? Math.max(1, Math.min(2, value.pixelRatio!)) : 2;
  const pixelRatio = Math.max(1, Math.min(requested, Math.sqrt(4_000_000 / (width * height))));
  return { width, height, pixelRatio };
}
