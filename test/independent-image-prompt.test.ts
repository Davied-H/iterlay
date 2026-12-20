import { describe, expect, it } from "vitest";
import { independentImagePrompt, SINGLE_IMAGE_OUTPUT_CONSTRAINT } from "../src/lib/independent-image-prompt";

describe("independent image prompt", () => {
  it("adds a strict single-image constraint", () => {
    const prompt = independentImagePrompt("咖啡杯特写，暖色棚拍");
    expect(prompt).toContain("只生成一张独立图片");
    expect(prompt).toContain("禁止四宫格");
    expect(prompt).toContain("咖啡杯特写，暖色棚拍");
  });

  it("does not duplicate the constraint", () => {
    expect(independentImagePrompt(`${SINGLE_IMAGE_OUTPUT_CONSTRAINT}\n咖啡杯`)).toBe(`${SINGLE_IMAGE_OUTPUT_CONSTRAINT}\n咖啡杯`);
  });
});
