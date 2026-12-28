import { sanitizeSettings } from '../domain/Settings.js';

export function createUpdateSettings({ settingsRepository, dashboardRepository, events }) {
  return async function updateSettings(partialSettings) {
    const settings = await settingsRepository.save(sanitizeSettings(partialSettings));
    const next = await dashboardRepository.save({ settings });
    events.emit('dashboard:changed', next);
    return settings;
  };
}
