export function createRefreshMonitors({ monitorProvider, dashboardRepository, events }) {
  return async function refreshMonitors() {
    const monitors = await monitorProvider.listMonitors();
    const current = await dashboardRepository.load();
    const next = { ...current, monitors };
    await dashboardRepository.save(next);
    events.emit('dashboard:changed', next);
    return monitors;
  };
}