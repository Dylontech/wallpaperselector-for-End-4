import fs from 'node:fs/promises';
import path from 'node:path';
import { evaluateCondition } from './propertyCondition.js';

const EDITABLE_TYPES = { bool: 'boolean', slider: 'slider', combo: 'combo', color: 'color', textinput: 'textinput' };
const TITLE_TYPES = ['group', 'text'];
const MAX_TITLE_LENGTH = 120;

export function cleanPropertyText(text) {
  return String(text ?? '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
}

const numberOrNull = (value) => (Number.isFinite(value) ? value : null);

// Same formats as the engine prints: 0/1 for booleans, 0-1 floats for colors.
function formatValue(type, value) {
  if (type === 'bool') {
    return value === true || value === 1 || value === '1' || value === 'true' ? '1' : '0';
  }
  if (type === 'color') {
    return String(value ?? '1 1 1').trim().split(/\s+/).map((channel) => Number(channel).toFixed(6)).join(', ');
  }
  return String(value ?? '');
}

function toProperty([name, property]) {
  const type = String(property.type).toLowerCase();
  const title = TITLE_TYPES.includes(type);
  return {
    name,
    type: title ? 'title' : EDITABLE_TYPES[type],
    description: cleanPropertyText(property.text).slice(0, title ? MAX_TITLE_LENGTH : undefined),
    value: title ? null : formatValue(type, property.value),
    min: numberOrNull(property.min),
    max: numberOrNull(property.max),
    step: numberOrNull(property.step) ?? (type === 'slider' && property.fraction !== true ? 1 : null),
    options: Array.isArray(property.options)
      ? property.options.map((option) => ({ value: String(option.value), label: cleanPropertyText(option.label) }))
      : [],
    condition: typeof property.condition === 'string' ? property.condition : ''
  };
}

export async function readProject(folder) {
  const project = JSON.parse((await fs.readFile(path.join(folder, 'project.json'), 'utf8')).replace(/^\uFEFF/, ''));
  const properties = Object.entries(project.general?.properties ?? {})
    .filter(([, property]) => property !== null && typeof property === 'object');
  return { project, properties };
}

// The properties a wallpaper defines, in the order its author chose. Returns
// null when project.json does not have them.
export async function readProjectProperties(folder) {
  const { properties } = await readProject(folder).catch(() => ({ properties: [] }));
  if (properties.length === 0) {
    return null;
  }
  return properties
    .sort(([, a], [, b]) => (a.order ?? 0) - (b.order ?? 0))
    .map(toProperty)
    .filter((property) => property.type && (property.type !== 'title' || property.description));
}

// Conditions compare JavaScript values, not the strings that the engine uses.
function toConditionValue(type, value) {
  if (type === 'boolean') {
    return String(value) === '1' || value === true;
  }
  return type === 'slider' ? Number(value) : value;
}

export function visibleProperties(properties, changedValues = {}) {
  const values = Object.fromEntries(properties.map(({ name, type, value }) => (
    [name, toConditionValue(type, changedValues[name] ?? value)]
  )));
  return properties
    .filter(({ condition }) => evaluateCondition(condition, values))
    .map(({ condition: _condition, ...property }) => property);
}
