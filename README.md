<div align="center">

<img src="build/icon.svg" alt="" width="112">

# Wallpaper Center

Wallpapers animados de Wallpaper Engine, videos e imágenes para Hyprland,
integrados en [end-4 dots-hyprland](https://github.com/end-4/dots-hyprland).

[![CI](https://github.com/Dylontech/wallpaperselector-for-End-4/actions/workflows/ci.yml/badge.svg)](https://github.com/Dylontech/wallpaperselector-for-End-4/actions/workflows/ci.yml)
[![Licencia: GPL-3.0](https://img.shields.io/badge/licencia-GPL--3.0-8f7bff)](./LICENSE)

</div>

![Panel de Wallpaper Center en end-4, con la sección de favoritos abierta](docs/Panel.png)

![Reloj de end-4 sobre un wallpaper animado](docs/Escritorio.png)

## Qué hace

- **Panel nativo en end-4.** Buscá, filtrá y aplicá wallpapers sin salir del shell.
- **Reloj y widgets a la vista.** El wallpaper animado se dibuja debajo de ellos.
- **Colores del sistema.** La barra, la terminal y las apps toman el color del wallpaper.
- **Favoritos y colecciones.** Recorré tus favoritos con el teclado, sin abrir nada.
- **Ajustes por wallpaper.** Cambiá las propiedades que ofrece cada autor, además de los FPS,
  el sonido, las partículas y el parallax.
- **Wallpapers verticales.** Ocupan todo el ancho y se recorren moviendo el ratón.
- **Vuelve solo.** El último wallpaper se restaura al iniciar sesión, y se pausa cuando hay una
  ventana en pantalla completa.

## Requisitos

| Necesitás | Para qué |
|---|---|
| Hyprland y end-4 con la configuración **ii** de Quickshell | El panel y la integración |
| Node.js 22 o posterior y `curl` | El servicio y los atajos |
| [`linux-wallpaperengine`](https://github.com/Almamu/linux-wallpaperengine) y Wallpaper Engine instalado en Steam | Los wallpapers animados |
| `matugen` | Los colores del sistema |
| `magick` y `ffmpeg` | Las miniaturas |
| `mpvpaper` | Los videos locales |
| Un compilador de C (`cc`) | Los wallpapers web y el movimiento con el ratón |

Solo las dos primeras filas son obligatorias; sin las demás, la función correspondiente no está
disponible.

## Instalación

Descargá `wallpaper-center-<versión>.tar.gz` de la
[página de releases](https://github.com/Dylontech/wallpaperselector-for-End-4/releases) y ejecutá:

```bash
tar xf wallpaper-center-*.tar.gz
cd wallpaper-center-*/
./install-end4.sh
```

El instalador muestra qué archivos de end-4 y Hyprland va a cambiar, pide confirmación y guarda
una copia de cada uno. Si tu versión de end-4 no es compatible, no modifica nada.

- **Actualizar:** ejecutá el instalador de la versión nueva. Repetilo también después de
  actualizar end-4, porque reemplaza los archivos modificados.
- **Desinstalar:** `./install-end4.sh --uninstall`. Conserva tus favoritos y ajustes.

## Uso

| Atajo | Acción |
|---|---|
| `SUPER + CTRL + W` | Abrir el panel |
| `SUPER + ALT + ←` / `→` | Favorito anterior / siguiente |
| `Enter` | Aplicar el wallpaper elegido |
| `Tab` | Cambiar de sección |
| `Ctrl + F` | Marcar como favorito |

El botón de la barra también abre el panel; con clic derecho abre la ventana completa,
que también está en el menú de aplicaciones.

La biblioteca reúne tus suscripciones de Steam Workshop y los archivos de
`~/Pictures/Wallpapers`, `~/Imágenes/Wallpapers` y `~/.local/share/wallpaper-center/wallpapers`.

La [guía de integración](./END4_INTEGRATION.md) explica qué cambia en end-4, cómo se aplica cada
tipo de wallpaper y cómo resolver los problemas más comunes.

## Limitaciones

- Con varios monitores, un mismo wallpaper animado se extiende por todos. Todavía no se puede
  elegir uno para cada pantalla.
- Al conectar un monitor hay que volver a aplicar el wallpaper.
- Los visualizadores de audio de los wallpapers web se ven, pero no reaccionan a la música.
- `linux-wallpaperengine` no es compatible con todos los wallpapers. Si uno falla, se mantiene
  el anterior y el panel muestra el motivo.
- La ventana completa está en inglés. El panel usa español o inglés según tu sistema.

## Desarrollo

```bash
npm install
npm run dev       # ventana con recarga automática
npm run daemon    # servicio sin ventana, el que usa el panel
npm run lint
npm test
npm run package   # release/wallpaper-center-<versión>.tar.gz
```

| Carpeta | Contenido |
|---|---|
| `src/core` | Reglas de la aplicación, sin dependencias del sistema |
| `src/infrastructure` | Hyprland, Steam, end-4, almacenamiento y motores de wallpaper |
| `src/renderer`, `electron` | Ventana completa (Svelte y Electron) |
| `daemon` | Servicio en segundo plano |
| `integrations/end4` | Panel de Quickshell (QML) |

El servicio guarda el estado y atiende al panel, a los atajos y a la ventana por el socket
`$XDG_RUNTIME_DIR/wallpaper-center.sock`. Si no está en marcha, la ventana funciona sola.

Al subir un tag `v*`, GitHub Actions genera el paquete y publica el release.

## Licencia

[GPL-3.0](./LICENSE). Este proyecto no está afiliado a Wallpaper Engine ni a end-4.
