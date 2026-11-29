import type {
  Cat,
  CatPackLayers,
  CatPackLoadWarning,
  CatPackManifest,
} from '../domain/types';

const REQUIRED_LAYER_KEYS: (keyof CatPackLayers)[] = [
  'base',
  'faceIdle',
  'faceBlink',
  'faceSleeping',
  'facePoke',
  'pawLeftUp',
  'pawLeftDown',
  'pawRightUp',
  'pawRightDown',
  'mousePaw',
  'mousePawClick',
];

export type ManifestValidationResult =
  | { ok: true; manifest: CatPackManifest }
  | { ok: false; reason: string };

export function validateCatPackManifest(raw: unknown): ManifestValidationResult {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, reason: 'manifest.json 必须是 JSON 对象' };
  }

  const obj = raw as Record<string, unknown>;
  if (obj.schemaVersion !== 1) {
    return { ok: false, reason: `不支持的 schemaVersion: ${String(obj.schemaVersion)}` };
  }
  if (typeof obj.id !== 'string' || obj.id.trim().length === 0) {
    return { ok: false, reason: '缺少有效的猫包 id' };
  }
  if (typeof obj.name !== 'string' || obj.name.trim().length === 0) {
    return { ok: false, reason: '缺少有效的猫包名称 name' };
  }

  const canvas = obj.canvas as Record<string, unknown> | undefined;
  if (
    !canvas ||
    typeof canvas.width !== 'number' ||
    typeof canvas.height !== 'number' ||
    canvas.width <= 0 ||
    canvas.height <= 0
  ) {
    return { ok: false, reason: 'canvas.width / canvas.height 必须为正数' };
  }

  const layers = obj.layers as Record<string, unknown> | undefined;
  if (!layers || typeof layers !== 'object') {
    return { ok: false, reason: '缺少 layers 定义' };
  }
  for (const key of REQUIRED_LAYER_KEYS) {
    if (typeof layers[key] !== 'string' || layers[key].trim().length === 0) {
      return { ok: false, reason: `缺少必需图层 layers.${key}` };
    }
  }

  const mouseTrack = obj.mouseTrack as Record<string, unknown> | undefined;
  if (
    !mouseTrack ||
    typeof mouseTrack.originX !== 'number' ||
    typeof mouseTrack.originY !== 'number' ||
    typeof mouseTrack.rangeX !== 'number' ||
    typeof mouseTrack.rangeY !== 'number' ||
    typeof mouseTrack.maxTiltDeg !== 'number'
  ) {
    return { ok: false, reason: 'mouseTrack 配置不完整' };
  }

  const anchor = obj.keyBubbleAnchor as Record<string, unknown> | undefined;
  if (
    !anchor ||
    typeof anchor.x !== 'number' ||
    typeof anchor.y !== 'number'
  ) {
    return { ok: false, reason: 'keyBubbleAnchor 配置不完整' };
  }

  if (obj.petArea !== undefined && obj.petArea !== null) {
    const petArea = obj.petArea as Record<string, unknown>;
    for (const zone of ['head', 'body'] as const) {
      const ellipse = petArea[zone] as Record<string, unknown> | undefined;
      const values = ellipse
        ? [ellipse.cx, ellipse.cy, ellipse.rx, ellipse.ry]
        : [];
      if (
        !ellipse ||
        values.some(
          (value) => typeof value !== 'number' || !Number.isFinite(value),
        ) ||
        (ellipse.rx as number) <= 0 ||
        (ellipse.ry as number) <= 0
      ) {
        return { ok: false, reason: `petArea.${zone} 必须包含正的 cx/cy/rx/ry` };
      }
      // Pet areas are normalized to the 420×300 canvas (types.ts), so out-of-range numbers
      // mean the pack author pasted pixel coordinates.
      if (values.some((value) => (value as number) < 0 || (value as number) > 1)) {
        return {
          ok: false,
          reason: `petArea.${zone} 的 cx/cy/rx/ry 必须是 0..1 的归一化坐标`,
        };
      }
    }
  }

  return { ok: true, manifest: raw as CatPackManifest };
}

export interface LoadedCatAssets {
  cat: Cat;
  images: Map<string, HTMLImageElement>;
}

export interface LoadRosterResult {
  roster: LoadedCatAssets[];
  warnings: CatPackLoadWarning[];
}

export async function loadBuiltInRoster(
  packsRootUrl = '/packs',
): Promise<LoadRosterResult> {
  const warnings: CatPackLoadWarning[] = [];
  const roster: LoadedCatAssets[] = [];

  const indexRes = await fetch(`${packsRootUrl}/index.json`);
  if (!indexRes.ok) {
    throw new Error(`无法加载内置猫包索引: ${indexRes.status}`);
  }
  const indexData = (await indexRes.json()) as { packs?: string[] };
  const packIds = Array.isArray(indexData.packs) ? indexData.packs : [];

  for (const packId of packIds) {
    const baseUrl = `${packsRootUrl}/${packId}`;
    const loaded = await tryLoadCatPack(baseUrl);
    if (loaded.ok) {
      roster.push(loaded.assets);
    } else {
      warnings.push({ packPath: baseUrl, reason: loaded.reason });
    }
  }

  return { roster, warnings };
}

export async function tryLoadCatPack(
  baseUrl: string,
): Promise<
  { ok: true; assets: LoadedCatAssets } | { ok: false; reason: string }
> {
  try {
    const manifestRes = await fetch(`${baseUrl}/manifest.json`);
    if (!manifestRes.ok) {
      return { ok: false, reason: `读取 manifest.json 失败 (${manifestRes.status})` };
    }
    const rawManifest: unknown = await manifestRes.json();
    const validation = validateCatPackManifest(rawManifest);
    if (!validation.ok) {
      return { ok: false, reason: validation.reason };
    }

    const manifest = validation.manifest;
    const layerPaths = new Set<string>();
    for (const value of Object.values(manifest.layers)) {
      if (typeof value === 'string' && value.length > 0) {
        layerPaths.add(value);
      }
    }
    if (manifest.keyOverrides) {
      for (const spec of Object.values(manifest.keyOverrides)) {
        if (spec.layer) layerPaths.add(spec.layer);
      }
    }

    const images = new Map<string, HTMLImageElement>();
    await Promise.all(
      Array.from(layerPaths).map(async (relPath) => {
        const img = await loadImage(`${baseUrl}/${relPath}`);
        images.set(relPath, img);
      }),
    );

    const cat: Cat = {
      id: manifest.id,
      name: manifest.name,
      baseUrl,
      manifest,
    };

    return { ok: true, assets: { cat, images } };
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    return { ok: false, reason };
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`加载图片失败: ${src}`));
    img.src = src;
  });
}
