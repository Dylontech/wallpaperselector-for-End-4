import { createDefaultSettings, sanitizeSettings } from '../../core/domain/Settings.js';

export function createSettingsRepository(store) {
  let value = { ...createDefaultSettings(), ...sanitizeSettings(store.get('settings')) };

  return {
    current: () => value,
    async load() {
      return value;
    },
    async save(nextValue) {
      value = { ...value, ...nextValue };
      store.set('settings', value);
      return value;
    }
  };
}
