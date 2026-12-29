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
npm run build:linux   # solo el AppImage: release/wallpaper-center.AppImage
npm run package       # paquete para publicar: release/wallpaper-center-<versión>.tar.gz
```

El paquete incluye el AppImage, el servicio y el instalador, así que quien lo
descarga no necesita compilar nada:

```bash
tar xf wallpaper-center-<versión>.tar.gz
cd wallpaper-center-<versión>
./install-end4.sh
```

## Integración con end-4

Mirá [`END4_INTEGRATION.md`](./END4_INTEGRATION.md) para integrar Wallpaper Center
en tu setup de end-4 dots-hyprland: panel nativo, colores del sistema, reloj encima del
wallpaper y restauración al iniciar sesión.

## Favoritos desde el teclado

Marcá wallpapers con el corazón y recorrelos en carrusel, con la app abierta o cerrada:

```bash
wallpaper-center-favorite next   # SUPER + ALT + →
wallpaper-center-favorite prev   # SUPER + ALT + ←
```

`install-end4.sh` instala el comando y agrega los atajos a Hyprland.

## Servicio en segundo plano

`npm run daemon` ejecuta la aplicación sin ventana: restaura el último wallpaper y atiende al
panel de end-4, a los atajos y a la ventana de Electron por el socket
`$XDG_RUNTIME_DIR/wallpaper-center.sock`. Sin el servicio, la ventana funciona sola.

## Development

```bash
npm install
npm run dev
```

## Licencia

[GPL-3.0](./LICENSE)
