# Integración con end-4 (Illogical Impulse)

Guía para integrar **Wallpaper Center** en [end-4 dots-hyprland](https://github.com/end-4/dots-hyprland) (Quickshell «ii»).

## 📦 Requisitos

- Hyprland + Quickshell con la configuración **ii** de end-4
- Node.js 22 o posterior y `curl`
- `linux-wallpaperengine` para los wallpapers animados, `matugen` para los colores y `magick` para las miniaturas
- El paquete `wallpaper-center-<versión>.tar.gz` del release, descomprimido. Desde el código
  fuente, compilá antes el AppImage: `npm install && npm run build:linux`

## 🚀 Instalación

```bash
./install-end4.sh               # muestra los archivos que cambian y pide confirmación
./install-end4.sh --no-prompt   # sin preguntas
./install-end4.sh --uninstall   # quita todo; conserva favoritos y ajustes
```

Podés volver a ejecutarlo para actualizar. Si end-4 cambió y algún cambio no
encaja, el instalador lo informa y no modifica nada. Las copias de seguridad
quedan en `~/.config/quickshell/ii/.backups/`.

Después de actualizar end-4, ejecutalo otra vez: la actualización reemplaza los
archivos modificados.

## 🖼️ Qué agrega

| Pieza | Dónde | Para qué |
|---|---|---|
| Panel nativo | `ii/modules/ii/wallpaperCenter/`, `ii/services/WallpaperCenter.qml` | Buscar, aplicar, favoritos, colecciones y ajustes |
| Servicio | `~/.local/share/wallpaper-center/`, se inicia desde `~/.config/hypr/custom/execs.lua` | Guarda el estado y restaura el wallpaper al iniciar sesión |
| Ventana completa | `~/.local/bin/wallpaper-center` | La aplicación Electron, conectada al mismo servicio |
| Entrada del menú | `~/.local/share/applications/wallpaper-center.desktop` y su icono | Abrir la ventana desde el menú de aplicaciones |

Cambios en archivos de end-4: `GlobalStates.qml`, `Config.qml`, `Background.qml`,
`BarContent.qml` e `IllogicalImpulseFamily.qml`. Los hace `scripts/patch-end4.mjs`.

Mientras hay un wallpaper animado:

- El fondo de end-4 se vuelve transparente y el motor dibuja debajo, así que el
  reloj y los widgets quedan encima. Fuera de ellos, el ratón llega al wallpaper.
- La barra, la terminal y las apps toman el color del wallpaper (opción «Colores
  del sistema»). Un color de acento elegido por vos en end-4 tiene prioridad.
- La pantalla de bloqueo conserva tu imagen.
- Si elegís una imagen en el selector de end-4, el wallpaper animado se cierra.

## ⌨️ Atajos

| Atajo | Acción |
|---|---|
| `SUPER + CTRL + W` | Abrir el panel |
| `SUPER + ALT + ← / →` | Favorito anterior / siguiente |
| Escribir, flechas, `Enter` | Buscar, moverse y aplicar |
| `Tab` | Cambiar de sección |
| `Ctrl + F` | Marcar como favorito |

Están en `~/.config/hypr/custom/keybinds.lua`. El botón de la barra también abre
el panel; con clic derecho abre la ventana completa. Para ocultarlo, poné
`"showWallpaperCenter": false` en `bar.utilButtons` de
`~/.config/illogical-impulse/config.json`.

## 📁 Directorios de wallpapers escaneados

Por defecto Wallpaper Center busca en:

| Ruta | Fuente |
|---|---|
| `~/.local/share/Steam/steamapps/workshop/content/431960/` | Steam Workshop (Wallpaper Engine) |
| `~/Pictures/Wallpapers/` | Carpeta estándar |
| `~/.local/share/wallpaper-center/wallpapers/` | Carpeta propia de la app |
| `~/Imágenes/Wallpapers/` | Español |
| `~/Imágenes/Personalizacion/Wallpaper/` | Español |

Si tenés wallpapers en otra ruta, agregala en:
`src/infrastructure/steam/SteamWorkshopScanner.js` → `LOCAL_WALLPAPER_PATHS`

Dentro de cada ruta se escanean también las subcarpetas (hasta 2 niveles), así
que podés organizar tus fondos en subcarpetas como
`~/Imágenes/Personalizacion/Wallpaper/Images/`. Las carpetas que contienen un
`project.json` se tratan como proyectos de Wallpaper Engine en lugar de recorrerse.

---

## 🖼️ Cómo se aplican los wallpapers

Wallpaper Center elige el backend según el tipo de wallpaper:

| Tipo de wallpaper | Backend usado |
|---|---|
| Wallpaper Engine (Steam Workshop, o carpeta con `project.json`) | `linux-wallpaperengine` |
| Imagen o video local (`png`, `jpg`, `webp`, `mp4`, `webm`, …) en un entorno end-4 | `switchwall.sh` de ii (los videos usan `mpvpaper`) |
| Imagen local en Hyprland sin ii | `awww` (o `swww`, su nombre anterior) |

**Verticales.** Los wallpapers más altos que anchos llevan la etiqueta «Vertical». Ocupan todo
el ancho sin deformarse y el ratón los mueve hacia arriba y hacia abajo, sea cual sea la escala
elegida. Para verlos enteros, con bordes, apagá «Explorar con el ratón».

**Web.** El motor necesita dos correcciones que se compilan solas la primera vez (hace falta
`cc`) y su `libcef.so`. Si no está en `/opt/linux-wallpaperengine`, indicá la carpeta con
`WC_ENGINE_DIR`. Los visualizadores de audio se ven, pero no reaccionan a la música.

En end-4, Quickshell «ii» dibuja su propio fondo, así que un backend externo
como `awww` quedaría oculto detrás del shell. Por eso los wallpapers locales se
aplican con el mismo script que usa el selector de ii:

```bash
~/.config/quickshell/ii/scripts/colors/switchwall.sh --image /ruta/al/wallpaper.jpg
```

Esto además regenera los colores del tema, igual que si eligieras el wallpaper
desde el selector de ii. Si tu script está en otra ruta, indicála con:

```bash
WC_END4_SWITCHWALL=/ruta/a/switchwall.sh wallpaper-center
```

---

## ⚠️ Solución de problemas

### El panel queda «Esperando la biblioteca»

El servicio no está en marcha. Inicialo desde una terminal para ver el error:

```bash
wallpaper-centerd
```

### La ventana completa falla con la GPU

```bash
WC_DISABLE_GPU=1 wallpaper-center
```

### Un wallpaper no se aplica

El motor no es compatible con todos. El panel muestra el motivo, el wallpaper
anterior se mantiene y el registro completo queda en
`~/.cache/wallpaper-center/logs/linux-wallpaperengine.log`.

### No aparecen mis wallpapers

Comprobá que las rutas de `LOCAL_WALLPAPER_PATHS` en `SteamWorkshopScanner.js` incluyan tus carpetas. Después limpiá la caché y reabrí:

```bash
rm ~/.cache/wallpaper-center/workshop-index.json
wallpaper-center
```

### No puedo aplicar wallpapers locales

En end-4, las imágenes y videos locales se aplican con `switchwall.sh` de ii. Verificá que el script exista y sea ejecutable:

```bash
ls -l ~/.config/quickshell/ii/scripts/colors/switchwall.sh
```

Si está en otra ruta, indicala al abrir la app:

```bash
WC_END4_SWITCHWALL=/ruta/a/switchwall.sh wallpaper-center
```

Si el widget de diagnóstico de la app muestra
`awww no está instalado`, significa que no encontró `switchwall.sh` y cayó al
backend genérico `awww`. Instalá `awww` **o** corregí la ruta del script de ii.

### Los wallpapers de Wallpaper Engine (Steam) no se aplican

Si la app reporta algo como:

```
linux-wallpaperengine falló al iniciar: ./linux-wallpaperengine: error while
loading shared libraries: libavcodec.so.62: cannot open shared object file
```

el binario quedó enlazado contra una versión de **ffmpeg** que ya no está
instalada (por ejemplo, el paquete se compiló contra ffmpeg 8 y el sistema ya
tiene ffmpeg 9, que provee `libavcodec.so.63`). Reconstruí el paquete:

```bash
yay -S --rebuild linux-wallpaperengine-git
```

> Hay que usar `--rebuild`: el `pkgver` (`r627.b016d7d1`) no cambia, así que un
> `yay -S` normal puede considerar el paquete ya actualizado y **no recompilar**,
> dejando el binario enlazado contra la ffmpeg vieja. Es un problema conocido y
> recurrente en cada salto mayor de ffmpeg (issues upstream
> [#368](https://github.com/Almamu/linux-wallpaperengine/issues/368),
> [#648](https://github.com/Almamu/linux-wallpaperengine/issues/648)).

y verificá que ya no falten librerías:

```bash
ldd /opt/linux-wallpaperengine/linux-wallpaperengine | grep "not found"
```
