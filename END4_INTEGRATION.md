# Integración con end-4 (Illogical Impulse)

Guía para integrar **Wallpaper Center** en tu setup de [end-4 dots-hyprland](https://github.com/end-4/dots-hyprland) (Quickshell «ii»).

---

## 📦 Requisitos

- Sistema Arch Linux con Hyprland + Quickshell
- Configuración **ii** de end-4 funcionando
- Wallpaper Center compilado (ver `README.md`)

---

## 🚀 Instalación rápida

### Opción A — Script automatizado (recomendado)

```bash
chmod +x install-end4.sh
./install-end4.sh
```

El script:
- ✅ Verifica requisitos (qs, hyprctl, FUSE, etc.)
- ✅ Instala el AppImage en `~/.local/bin/`
- ✅ Hace backup de tu configuración antes de modificarla
- ✅ Agrega el botón en la barra de Quickshell
- ✅ Agrega la opción `showWallpaperCenter` en Config.qml
- ✅ Pregunta si querés keybinding + recarga
- ⚠️  Muestra advertencias antes de modificar archivos

Para instalación silenciosa (sin prompts):

```bash
./install-end4.sh --no-prompt
```

### Opción B — Manual

### 1. Copiar el AppImage

```bash
mkdir -p ~/.local/bin
cp ./release/Wallpaper\ Center-0.1.0.AppImage ~/.local/bin/wallpaper-center
chmod +x ~/.local/bin/wallpaper-center
```

> También podés moverlo a otra ruta, solo asegurate de que esté en `$PATH`.

### 2. Verificar que funciona

```bash
wallpaper-center
```

Debería abrirse la ventana con los wallpapers detectados. Si ves una pantalla en negro, revisá la [sección de solución de problemas](#⚠️-solución-de-problemas).

---

## 🔘 Botón en la barra de Quickshell

Agrega un botón con ícono 🖼️ para lanzar Wallpaper Center desde la barra.

### Archivos a modificar

#### `~/.config/quickshell/ii/modules/ii/bar/BarContent.qml`

Después del `LeftSidebarButton`, agregá:

```qml
RippleButton { // Wallpaper Center button
    id: wallpaperCenterButton
    Layout.alignment: Qt.AlignVCenter
    Layout.leftMargin: 2
    implicitWidth: 26
    implicitHeight: 26
    buttonRadius: Appearance.rounding.full
    colBackground: "transparent"
    colBackgroundHover: Appearance.colors.colLayer1Hover
    colRipple: Appearance.colors.colLayer1Active
    visible: Config.options.bar.utilButtons.showWallpaperCenter

    onPressed: {
        Quickshell.execDetached(["/home/USUARIO/.local/bin/wallpaper-center"]);
    }

    MaterialSymbol {
        anchors.centerIn: parent
        fill: 0
        text: "wallpaper"
        iconSize: Appearance.font.pixelSize.large
        color: Appearance.colors.colOnLayer0
    }
}
```

> Reemplazá `USUARIO` por tu nombre de usuario, o usá la ruta completa donde hayas instalado el AppImage.

#### `~/.config/quickshell/ii/modules/common/Config.qml`

Dentro de `utilButtons`, agregá:

```qml
property bool showWallpaperCenter: true
```

Ubicación sugerida (junto a los otros botones):

```qml
property JsonObject utilButtons: JsonObject {
    property bool showScreenSnip: true
    property bool showColorPicker: false
    property bool showMicToggle: false
    property bool showKeyboardToggle: true
    property bool showDarkModeToggle: true
    property bool showPerformanceProfileToggle: false
    property bool showScreenRecord: false
    property bool showWallpaperCenter: true    // <-- agregar esta línea
}
```

### Recargar Quickshell

```bash
killall -HUP qs
```

El botón aparecerá al lado del botón del sidebar izquierdo.

---

## ⌨️ Keybinding en Hyprland

En `~/.config/hypr/hyprland/keybinds.lua`:

```lua
-- Wallpaper Center
keybind({ mod4, "CTRL" }, "W", "exec", "/home/USUARIO/.local/bin/wallpaper-center")
```

Luego recargá Hyprland:

```bash
hyprctl reload
```

---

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

---

## 📦 Re-empaquetar después de cambios

```bash
npm run build:linux
cp "./release/Wallpaper Center-0.1.0.AppImage" ~/.local/bin/wallpaper-center
```

---

## ⚙️ Configuración

El botón se puede activar/desactivar desde la config de ii:

`~/.config/illogical-impulse/config.json`

```json
"utilButtons": {
    "showWallpaperCenter": false
}
```

---

## ⚠️ Solución de problemas

### La ventana se abre pero está en negro

Probá con GPU desactivado:

```bash
WC_ENABLE_GPU=1 wallpaper-center    # Forzar GPU
# o
wallpaper-center                      # Sin GPU (default)
```

### No aparecen mis wallpapers

Comprobá que las rutas de `LOCAL_WALLPAPER_PATHS` en `SteamWorkshopScanner.js` incluyan tus carpetas. Después limpiá la caché y reabrí:

```bash
rm ~/.cache/wallpaper-center/workshop-index.json
wallpaper-center
```

### El botón no abre la app

Verificá que la ruta absoluta en `BarContent.qml` sea correcta. Probá desde la terminal:

```bash
/home/tu-usuario/.local/bin/wallpaper-center
```

Si abrió, el problema es la ruta en el QML. Si no abrió, revisá los procesos zombies:

```bash
pkill -9 -f "wallpaper-center"
```

### Ya hay una instancia abierta y quiero traerla al frente

Hacé clic en el botón de nuevo — la app tiene `singleInstanceLock` que enfoca la ventana existente.
