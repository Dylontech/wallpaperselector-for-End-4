export function createUpdateSettings({ settingsRepository, dashboardRepository, events }) {
  return async function updateSettings(partialSettings) {
    const currentSettings = await settingsRepository.load();
    const nextSettings = { ...currentSettings, ...partialSettings };
    await settingsRepository.save(nextSettings);

    const currentDashboard = await dashboardRepository.load();
    const nextDashboard = { ...currentDashboard, settings: nextSettings };
    await dashboardRepository.save(nextDashboard);
    events.emit('dashboard:changed', nextDashboard);

    return nextSettings;
  };
}