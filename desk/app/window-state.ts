import { randomUUID } from "node:crypto";
import { readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import type { Point, Rectangle } from "electron";

export function clampBoundsToWorkArea(bounds: Rectangle, area: Rectangle): Rectangle {
  const width = Math.min(bounds.width, area.width);
  const height = Math.min(bounds.height, area.height);
  return {
    x: Math.max(area.x, Math.min(bounds.x, area.x + area.width - width)),
    y: Math.max(area.y, Math.min(bounds.y, area.y + area.height - height)),
    width,
    height,
  };
}

// Keep the bottom-right corner next to the note when there is room.
export function anchorNearPoint(point: Point, size: Pick<Rectangle, "width" | "height">, area: Rectangle): Rectangle {
  return clampBoundsToWorkArea({
    x: point.x - size.width,
    y: point.y - size.height,
    ...size,
  }, area);
}

export function loadWindowState(file: string): Point | null {
  try {
    const position = JSON.parse(readFileSync(file, "utf8"))?.compactPos;
    return Number.isSafeInteger(position?.x) && Number.isSafeInteger(position?.y)
      ? { x: position.x, y: position.y }
      : null;
  } catch {
    return null;
  }
}

export function saveWindowState(file: string, compactPos: Point): void {
  const temporary = file + "." + randomUUID() + ".tmp";
  try {
    writeFileSync(temporary, JSON.stringify({ compactPos }), { flag: "wx" });
    renameSync(temporary, file);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
}
