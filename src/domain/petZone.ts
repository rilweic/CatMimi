import type { CatPackManifest, PetAreaSpec, PetEllipse } from './types';

export interface NormalizedPoint {
  /** Normalized horizontal coordinate in [0, 1] of the canvas width. */
  x: number;
  /** Normalized vertical coordinate in [0, 1] of the canvas height. */
  y: number;
}

/**
 * Hit zones used by Cat Packs that predate `petArea`. They mirror the starter-pack
 * geometry (head ellipse + torso ellipse on a 420x300 canvas); packs with custom
 * art are expected to declare their own `petArea` in `manifest.json`.
 */
export const DEFAULT_PET_AREA: PetAreaSpec = {
  head: { cx: 222 / 420, cy: 85.5 / 300, rx: 48.3 / 420, ry: 43.5 / 300 },
  body: { cx: 222 / 420, cy: 175 / 300, rx: 59 / 420, ry: 64 / 300 },
};

export function resolvePetArea(manifest: CatPackManifest): PetAreaSpec {
  return manifest.petArea ?? DEFAULT_PET_AREA;
}

export function isPointInEllipse(point: NormalizedPoint, ellipse: PetEllipse): boolean {
  const dx = (point.x - ellipse.cx) / ellipse.rx;
  const dy = (point.y - ellipse.cy) / ellipse.ry;
  return dx * dx + dy * dy <= 1;
}

/** True when a normalized canvas point lands on the cat's head or body. */
export function isPointOnCat(manifest: CatPackManifest, point: NormalizedPoint): boolean {
  const area = resolvePetArea(manifest);
  return isPointInEllipse(point, area.head) || isPointInEllipse(point, area.body);
}
