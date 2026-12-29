export const SCALING_MODES = ['fill', 'fit', 'stretch', 'default'];

export function createDefaultSettings() {
  return {
    scaling: 'fill',
    fps: 30,
    playMusic: false,
    volume: 50,
    mouseInteractive: true,
    mousePan: true, // explore wallpapers larger than the screen with the mouse
    parallax: true,
    particles: true,
    pauseOnFullscreen: true,
    systemColors: true, // recolor the desktop from the wallpaper (end-4)
    wallpaperProperties: {} // { [wallpaperId]: { [property]: value } }
  };
}

const isBoolean = (value) => typeof value === 'boolean';
const isNumberBetween = (min, max) => (value) => Number.isFinite(value) && value >= min && value <= max;
const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isPropertyValue = (value) => ['string', 'number', 'boolean'].includes(typeof value);

const VALIDATORS = {
  scaling: (value) => SCALING_MODES.includes(value),
  fps: isNumberBetween(1, 240),
  playMusic: isBoolean,
  volume: isNumberBetween(0, 100),
  mouseInteractive: isBoolean,
  mousePan: isBoolean,
  parallax: isBoolean,
  particles: isBoolean,
  pauseOnFullscreen: isBoolean,
  systemColors: isBoolean,
  wallpaperProperties: (value) => isPlainObject(value)
    && Object.values(value).every((props) => isPlainObject(props) && Object.values(props).every(isPropertyValue))
};

// Keeps only known settings with valid values. Used for anything that comes
// from the renderer or from disk.
export function sanitizeSettings(input) {
  if (!isPlainObject(input)) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(VALIDATORS)
      .filter(([key, isValid]) => Object.hasOwn(input, key) && isValid(input[key]))
      .map(([key]) => [key, input[key]])
  );
}
