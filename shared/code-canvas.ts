/** Canvas源码在导入、编辑、存储、Agent工具和沙箱中使用同一上限。 */
export const CANVAS_CODE_LIMIT = 5_000_000;
export const CANVAS_FILE_BYTE_LIMIT = CANVAS_CODE_LIMIT * 4;
/** 大型独立HTML常内嵌脚本或素材，避免打开、失焦时自动格式化阻塞界面。 */
export const CANVAS_AUTO_FORMAT_LIMIT = 100_000;
