export function createMonitor(input) {
  return {
    id: input.id,
    name: input.name,
    description: input.description ?? '',
    width: input.width,
    height: input.height,
    scale: input.scale ?? 1,
    refreshRate: input.refreshRate ?? null,
    activeWorkspace: input.activeWorkspace ?? null,
    isPrimary: Boolean(input.isPrimary)
  };
}