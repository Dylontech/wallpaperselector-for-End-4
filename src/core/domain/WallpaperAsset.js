export function createWallpaperAsset(input) {
  return {
    id: input.id,
    name: input.name,
    author: input.author ?? 'Unknown',
    tags: Array.isArray(input.tags) ? input.tags : [],
    resolution: input.resolution ?? 'Unknown',
    portrait: input.portrait ?? false, // taller than wide, like a phone wallpaper
    type: input.type ?? 'unknown',
    thumbnailPath: input.thumbnailPath ?? null,
    thumbnailSourcePath: input.thumbnailSourcePath ?? null,
    previewPath: input.previewPath ?? null,
    previewKind: input.previewKind ?? 'file',
    sourcePath: input.sourcePath,
    sourceType: input.sourceType ?? 'local',
    metadata: input.metadata ?? {}
  };
}