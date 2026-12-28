export function createDefaultSettings() {
  return {
    scaling: 'fill',
    fps: 60,
    quality: 'high',
    volume: 50,
    muted: false,
    playMusic: true,
    pauseMusic: false,
    mouseInteractive: false,
    parallax: false,
    particles: true,
    speed: 1,
    renderMode: 'auto',
    pauseOnFullscreen: true,
    wallpaperProperties: {} // { [wallpaperId]: { [property]: value } }
  };
}

export const SCALING_MODES = ['fill', 'fit', 'stretch', 'default'];