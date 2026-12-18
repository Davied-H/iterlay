/** 评论文件只包含文本、图片内容指纹和标记位置，不携带图片或本机路径。 */
export interface CommentTransferDocument {
  format: "iterlay-comments";
  formatVersion: 1;
  boardName: string;
  exportedAt: string;
  comments: Array<{
    id: string;
    imageSha256: string;
    text: string;
    createdAt: string;
    position?: { x: number; y: number };
  }>;
}

export interface CommentImportResult {
  imported: number;
  duplicates: number;
  unmatched: number;
}

export const MAX_COMMENT_TRANSFER_BYTES = 10 * 1024 * 1024;
