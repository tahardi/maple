import type { WindowBounds } from './savedNoteWindow';

export function onScreen(bounds: WindowBounds, workAreas: readonly WindowBounds[]): boolean {
  return workAreas.some(
    (area) =>
      bounds.x < area.x + area.width &&
      bounds.x + bounds.width > area.x &&
      bounds.y < area.y + area.height &&
      bounds.y + bounds.height > area.y,
  );
}
