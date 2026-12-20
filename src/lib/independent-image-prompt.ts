const SINGLE_IMAGE_OUTPUT_CONSTRAINT = [
  "输出要求：只生成一张独立图片。",
  "不要把多个主体、多个版本或多个角度放在同一张图里。",
  "禁止四宫格、拼图、联系表或分栏组合画面。"
].join("\n");

export function independentImagePrompt(prompt: string): string {
  const trimmed = prompt.trim();
  if (!trimmed) return SINGLE_IMAGE_OUTPUT_CONSTRAINT;
  if (trimmed.includes(SINGLE_IMAGE_OUTPUT_CONSTRAINT)) return trimmed;
  return `${trimmed}\n\n${SINGLE_IMAGE_OUTPUT_CONSTRAINT}`;
}

export { SINGLE_IMAGE_OUTPUT_CONSTRAINT };
