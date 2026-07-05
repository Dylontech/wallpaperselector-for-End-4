import { createDefaultSettings } from '../../core/domain/Settings.js';

export function createMemorySettingsRepository() {
  let value = createDefaultSettings();

  return {
    async load() {
      return value;
    },
    async save(nextValue) {
      value = { ...value, ...nextValue };
      return value;
    }
  };
}