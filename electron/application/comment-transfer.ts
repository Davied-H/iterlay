import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { isBoardImageNode, type AssetComment, type BoardData } from "../../shared/types.js";
import { MAX_COMMENT_TRANSFER_BYTES, type CommentTransferDocument, type CommentImportResult } from "../../shared/comment-transfer.js";
import type { CommentStore } from "../storage/comment-store.js";

function boardImagePaths(board: BoardData): string[] {
  const images = board.nodes.filter(isBoardImageNode);
  // 同样内容存在于当前图片和旧版本时，优先定位到当前图片。
  return [...new Set([
    ...images.map(node => node.imagePath),
    ...images.flatMap(node => (node.versions ?? []).map(version => version.imagePath))
  ])];
}

async function hashImage(imagePath: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(imagePath)) hash.update(chunk);
  return hash.digest("hex");
}

export async function buildCommentTransfer(board: BoardData, comments: AssetComment[]): Promise<CommentTransferDocument> {
  const paths = new Set(boardImagePaths(board));
  const selected = comments.filter(comment => paths.has(comment.imagePath));
  const hashes = new Map<string, string>();
  for (const imagePath of new Set(selected.map(comment => comment.imagePath))) {
    try { hashes.set(imagePath, await hashImage(imagePath)); }
    catch { throw new Error("评论对应的图片无法读取，请恢复图片后重新导出。"); }
  }
  return {
    format: "iterlay-comments", formatVersion: 1,
    boardName: board.name, exportedAt: new Date().toISOString(),
    comments: selected.map(comment => ({
      id: comment.transferId ?? comment.id,
      imageSha256: hashes.get(comment.imagePath)!,
      text: comment.text, createdAt: comment.createdAt,
      ...(comment.position ? { position: comment.position } : {})
    }))
  };
}

export function parseCommentTransfer(data: Uint8Array): CommentTransferDocument {
  if (data.byteLength > MAX_COMMENT_TRANSFER_BYTES) throw new Error("评论文件过大（最多 10 MB）。");
  let value: unknown;
  try { value = JSON.parse(Buffer.from(data).toString("utf8")); }
  catch { throw new Error("无法读取评论文件，请选择从评论面板导出的 JSON 文件。"); }
  if (!value || typeof value !== "object") throw new Error("这不是有效的 Iterlay 评论文件。");
  const document = value as Record<string, unknown>;
  if (document.format !== "iterlay-comments" || document.formatVersion !== 1) {
    throw new Error("评论文件格式或版本不受支持，请使用当前版本重新导出。");
  }
  if (typeof document.boardName !== "string" || typeof document.exportedAt !== "string"
    || !Array.isArray(document.comments) || document.comments.length > 10000) {
    throw new Error("评论文件内容不完整或评论数量过多。");
  }
  const comments = document.comments.map((value: unknown) => {
    if (!value || typeof value !== "object") throw new Error("评论文件包含无效的评论记录。");
    const comment = value as Record<string, unknown>;
    if (typeof comment.id !== "string" || !comment.id.trim() || comment.id.length > 200
      || typeof comment.imageSha256 !== "string" || !/^[a-f0-9]{64}$/.test(comment.imageSha256)
      || typeof comment.text !== "string" || !comment.text.trim()
      || typeof comment.createdAt !== "string" || !Number.isFinite(Date.parse(comment.createdAt))) {
      throw new Error("评论文件包含无效的评论记录。");
    }
    let position: { x: number; y: number } | undefined;
    if (comment.position !== undefined) {
      const point = comment.position as Record<string, unknown> | null;
      if (!point || typeof point !== "object" || typeof point.x !== "number" || typeof point.y !== "number"
        || !Number.isFinite(point.x) || !Number.isFinite(point.y)
        || point.x < 0 || point.x > 1 || point.y < 0 || point.y > 1) {
        throw new Error("评论文件包含无效的标记位置。");
      }
      position = { x: point.x, y: point.y };
    }
    return {
      id: comment.id, imageSha256: comment.imageSha256, text: comment.text,
      createdAt: comment.createdAt, ...(position ? { position } : {})
    };
  });
  return {
    format: "iterlay-comments", formatVersion: 1,
    boardName: document.boardName, exportedAt: document.exportedAt, comments
  };
}

export async function importCommentTransfer(
  board: BoardData, data: Uint8Array, store: Pick<CommentStore, "importUnique">
): Promise<CommentImportResult> {
  // 先校验全部记录，格式错误时不写入任何评论。
  const document = parseCommentTransfer(data);
  const pathsByHash = new Map<string, string>();
  const needed = new Set(document.comments.map(comment => comment.imageSha256));
  for (const imagePath of boardImagePaths(board)) {
    try {
      const hash = await hashImage(imagePath);
      if (needed.has(hash) && !pathsByHash.has(hash)) pathsByHash.set(hash, imagePath);
    } catch { /* 缺失图片计入 unmatched，不退回到文件名或本机路径匹配。 */ }
    if (pathsByHash.size === needed.size) break;
  }
  const matched: AssetComment[] = [];
  let unmatched = 0;
  for (const comment of document.comments) {
    const imagePath = pathsByHash.get(comment.imageSha256);
    if (!imagePath) { unmatched += 1; continue; }
    matched.push({
      id: comment.id, transferId: comment.id, imagePath,
      text: comment.text, createdAt: comment.createdAt,
      ...(comment.position ? { position: comment.position } : {})
    });
  }
  return { ...await store.importUnique(matched), unmatched };
}
