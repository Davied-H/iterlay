import { describe, expect, it } from "vitest";
import { findVacantCanvasPosition } from "../src/components/canvas/canvas-vacant-position";

describe("新节点避让", () => {
  it("空白位置保持不动，包括负坐标", () => {
    expect(findVacantCanvasPosition({ x: -500, y: -300, width: 320, height: 220 }, [])).toEqual({ x: -500, y: -300 });
  });
  it("连续越过多个障碍，使用实际高度而非固定正方形", () => {
    expect(findVacantCanvasPosition({ x: 0, y: 500, width: 340, height: 636 }, [
      { x: 0, y: 0, width: 800, height: 900 },
      { x: 900, y: 400, width: 680, height: 500 }
    ])).toEqual({ x: 1620, y: 500 });
  });
  it.each([48, 220, 320, 500, 560, 636])("高度 %s 的新节点与旧节点保留40间距", height => {
    expect(findVacantCanvasPosition({ x: 0, y: 0, width: 680, height }, [
      { x: 0, y: 0, width: 320, height: 220 }
    ])).toEqual({ x: 360, y: 0 });
  });
});
