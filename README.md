# Wallpaper Center

Desktop app for Linux wallpaper management focused on Hyprland and animated wallpaper engines.

## Stack

- Electron as the desktop shell
- Svelte for the UI
- Node.js in pure JavaScript for backend logic

## Current scope

- Project architecture and shell
- Monitor and Steam Workshop adapters
- UI foundation with a native-looking dark layout
- IPC bridge between renderer and backend

## Empaquetado

```bash
npm run build:linux
# genera: release/Wallpaper Center-0.1.0.AppImage
```

## Integración con end-4

Mirá [`END4_INTEGRATION.md`](./END4_INTEGRATION.md) para integrar Wallpaper Center
en tu setup de end-4 dots-hyprland (botón en la barra de Quickshell + keybinding).

## Development

```bash
npm install
npm run dev
```