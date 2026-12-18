export interface CanvasPlacementRect { x: number; y: number; width: number; height: number }

/** 保留期望位置；发生碰撞时逐个越过障碍物，始终留出间距。 */
export function findVacantCanvasPosition(rect: CanvasPlacementRect, obstacles: readonly CanvasPlacementRect[], gap = 40): { x: number; y: number } {
  let x = rect.x;
  const y = rect.y;
  for (;;) {
    const collisions = obstacles.filter(other =>
      x < other.x + other.width + gap && x + rect.width + gap > other.x &&
      y < other.y + other.height + gap && y + rect.height + gap > other.y
    );
    if (!collisions.length) return { x, y };
    x = Math.max(...collisions.map(other => other.x + other.width + gap));
  }
}
