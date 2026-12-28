export function createRefreshMonitors({ monitorProvider, dashboardRepository, events }) {
  return async function refreshMonitors() {
    const monitors = await monitorProvider.listMonitors();
    const next = await dashboardRepository.save({ monitors });
    events.emit('dashboard:changed', next);
    return monitors;
  };
}