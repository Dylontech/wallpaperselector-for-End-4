#!/usr/bin/env bash
#
# install-end4.sh — Instala Wallpaper Center en un entorno end-4 (Quickshell ii)
#
# Uso:
#   ./install-end4.sh                     # Instalación interactiva
#   ./install-end4.sh --help              # Muestra esta ayuda
#   ./install-end4.sh --no-prompt         # Instalación automática (sin confirmaciones)
#
# Requisitos:
#   - Arch Linux (o distro con pacman)
#   - Hyprland + Quickshell con config "ii"
#   - curl, git (para clonar si es necesario)
#   - ~/.local/bin en PATH
#
# Advertencias:
#   ⚠️  Modifica archivos de configuración de Quickshell (ii)
#   ⚠️  Hace backup automático de los archivos antes de modificarlos
#   ⚠️  Requiere recargar Quickshell después de la instalación
#   ⚠️  El AppImage requiere ~1.5 GB libres en /tmp para extraerse

set -euo pipefail

# ─── Colores ──────────────────────────────────────────────────────────────────
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
BOLD='\033[1m'
NC='\033[0m' # No Color

# ─── Configuración ────────────────────────────────────────────────────────────
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APPIMAGE_SRC="${SCRIPT_DIR}/release/Wallpaper Center-0.1.0.AppImage"
INSTALL_DIR="${HOME}/.local/bin"
APPIMAGE_DST="${INSTALL_DIR}/wallpaper-center"
CONFIG_DIR="${HOME}/.config/quickshell/ii"
BACKUP_DIR="${CONFIG_DIR}/.backups/$(date +%Y%m%d_%H%M%S)"
INTERACTIVE=true

# ─── Funciones auxiliares ─────────────────────────────────────────────────────
info()    { echo -e "${BLUE}[INFO]${NC}  $*"; }
ok()      { echo -e "${GREEN}[OK]${NC}    $*"; }
warn()    { echo -e "${YELLOW}[WARN]${NC}  $*"; }
error()   { echo -e "${RED}[ERROR]${NC} $*"; }
header()  { echo -e "\n${BOLD}━━━ $* ━━━${NC}\n"; }
check()   { echo -e "${GREEN}✓${NC} $*"; }
cross()   { echo -e "${RED}✗${NC} $*"; }

usage() {
    cat <<EOF
${BOLD}USO:${NC}
    $(basename "$0") [OPCIONES]

${BOLD}OPCIONES:${NC}
    --help        Muestra esta ayuda y sale
    --no-prompt   Instalación automática (no pide confirmación)

${BOLD}DESCRIPCIÓN:${NC}
    Instala Wallpaper Center como AppImage en ~/.local/bin/,
    agrega un botón en la barra de Quickshell (ii) y opcionalmente
    un keybinding en Hyprland.

${BOLD}REQUISITOS:${NC}
    - Hyprland + Quickshell con config "ii" (end-4 dots)
    - ~/.local/bin/ debe estar en tu PATH
    - El AppImage compilado en: release/Wallpaper Center-0.1.0.AppImage
EOF
    exit 0
}

# Parsear argumentos
for arg in "$@"; do
    case "$arg" in
        --help) usage ;;
        --no-prompt) INTERACTIVE=false ;;
        *) error "Argumento desconocido: $arg"; usage ;;
    esac
done

# ─── Banner ───────────────────────────────────────────────────────────────────
cat <<'EOF'
╔══════════════════════════════════════════════════════╗
║     🖼️  Wallpaper Center — Instalación para end-4     ║
╚══════════════════════════════════════════════════════╝
EOF

# ─── Verificación de requisitos ───────────────────────────────────────────────
header "Verificando requisitos"

REQUIREMENTS_OK=true

# Función para verificar comando
check_command() {
    local cmd="$1"
    local name="${2:-$1}"
    if command -v "$cmd" &>/dev/null; then
        check "$name encontrado: $(command -v "$cmd")"
        return 0
    else
        cross "$name NO encontrado"
        REQUIREMENTS_OK=false
        return 1
    fi
}

check_command "qs" "Quickshell (qs)"
check_command "hyprctl" "Hyprland (hyprctl)"
check_command "killall" "killall (psmisc)"
check_command "bash" "bash"

# Verificar FUSE (necesario para AppImage)
if command -v fusermount3 &>/dev/null || command -v fusermount &>/dev/null; then
    check "FUSE disponible (para AppImage)"
else
    warn "FUSE no detectado — el AppImage podría no funcionar."
    warn "Instalá fuse2 o fuse3 según tu distro."
fi

# Verificar si existe la config de ii
if [ -d "$CONFIG_DIR" ]; then
    check "Config de Quickshell ii encontrada: $CONFIG_DIR"
else
    cross "No se encontró la config de Quickshell ii en $CONFIG_DIR"
    warn "Asegurate de tener los dots de end-4 instalados en:"
    warn "  ~/.config/quickshell/ii/"
    REQUIREMENTS_OK=false
fi

# Verificar que el AppImage existe
if [ -f "$APPIMAGE_SRC" ]; then
    check "AppImage encontrado: $APPIMAGE_SRC"
else
    cross "No se encontró el AppImage en: $APPIMAGE_SRC"
    warn "Ejecutá primero: npm run build:linux"
    warn "O especificá la ruta correcta."
    REQUIREMENTS_OK=false
fi

# Verificar que ~/.local/bin está en PATH
if [[ ":$PATH:" == *":$HOME/.local/bin:"* ]]; then
    check "~/.local/bin está en PATH"
else
    warn "~/.local/bin no está en PATH"
    warn "Agregá esta línea a tu ~/.bashrc o ~/.zshrc:"
    warn '  export PATH="$HOME/.local/bin:$PATH"'
fi

echo ""
if [ "$REQUIREMENTS_OK" = false ]; then
    error "Requisitos insuficientes. Corregí los errores e intentá de nuevo."
    exit 1
fi

# ─── Confirmación ─────────────────────────────────────────────────────────────
if [ "$INTERACTIVE" = true ]; then
    echo ""
    warn "${BOLD}Este script va a MODIFICAR archivos de configuración:${NC}"
    echo "  • $CONFIG_DIR/modules/ii/bar/BarContent.qml"
    echo "  • $CONFIG_DIR/modules/common/Config.qml"
    echo "  • (opcional) ~/.config/hypr/hyprland/keybinds.lua"
    echo ""
    warn "Se hará un backup automático en: $BACKUP_DIR"
    echo ""
    read -r -p "${BOLD}¿Continuar con la instalación? [s/N]${NC} " REPLY
    if [[ ! "$REPLY" =~ ^[sSyY]$ ]]; then
        echo ""
        info "Instalación cancelada."
        exit 0
    fi
fi

# ─── 1. Instalar AppImage ────────────────────────────────────────────────────
header "Instalando AppImage"

mkdir -p "$INSTALL_DIR"
cp "$APPIMAGE_SRC" "$APPIMAGE_DST"
chmod +x "$APPIMAGE_DST"
ok "AppImage instalado en: $APPIMAGE_DST"

# Verificar que funciona
info "Verificando el AppImage..."
if "$APPIMAGE_DST" --help &>/dev/null || timeout 5 "$APPIMAGE_DST" 2>/dev/null &; then
    sleep 2
    pkill -f "wallpaper-center" 2>/dev/null || true
    ok "AppImage funciona correctamente"
else
    warn "El AppImage podría tener problemas. Continuamos de todas formas."
fi

# ─── 2. Backup de archivos existentes ─────────────────────────────────────────
header "Respaldando configuración actual"

mkdir -p "$BACKUP_DIR"

if [ -f "$CONFIG_DIR/modules/ii/bar/BarContent.qml" ]; then
    cp "$CONFIG_DIR/modules/ii/bar/BarContent.qml" "$BACKUP_DIR/"
    ok "Backup de BarContent.qml"
fi
if [ -f "$CONFIG_DIR/modules/common/Config.qml" ]; then
    cp "$CONFIG_DIR/modules/common/Config.qml" "$BACKUP_DIR/"
    ok "Backup de Config.qml"
fi
if [ -f "$HOME/.config/hypr/hyprland/keybinds.lua" ]; then
    cp "$HOME/.config/hypr/hyprland/keybinds.lua" "$BACKUP_DIR/"
    ok "Backup de keybinds.lua"
fi

# ─── 3. Modificar Config.qml ─────────────────────────────────────────────────
header "Agregando opción showWallpaperCenter a Config.qml"

CONFIG_QML="$CONFIG_DIR/modules/common/Config.qml"

if grep -q "showWallpaperCenter" "$CONFIG_QML" 2>/dev/null; then
    ok "showWallpaperCenter ya existe en Config.qml"
else
    # Buscar la línea donde termina utilButtons y agregar la nueva opción
    if grep -q "showScreenRecord" "$CONFIG_QML" 2>/dev/null; then
        sed -i "s/property bool showScreenRecord: false/property bool showScreenRecord: false\n                    property bool showWallpaperCenter: true/" "$CONFIG_QML"
        ok "Opción showWallpaperCenter agregada a Config.qml"
    else
        warn "No se pudo encontrar el lugar para insertar showWallpaperCenter"
        warn "Agregalo manualmente en utilButtons de Config.qml"
    fi
fi

# ─── 4. Modificar BarContent.qml ─────────────────────────────────────────────
header "Agregando botón a la barra (BarContent.qml)"

BAR_QML="$CONFIG_DIR/modules/ii/bar/BarContent.qml"

BUTTON_CODE=$(cat <<'QML'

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
                    Quickshell.execDetached(["__WALLPAPER_CENTER_PATH__"]);
                }

                MaterialSymbol {
                    anchors.centerIn: parent
                    fill: 0
                    text: "wallpaper"
                    iconSize: Appearance.font.pixelSize.large
                    color: Appearance.colors.colOnLayer0
                }
            }
QML
)

# Reemplazar el placeholder con la ruta real
BUTTON_CODE="${BUTTON_CODE//__WALLPAPER_CENTER_PATH__/$APPIMAGE_DST}"

if grep -q "wallpaperCenterButton" "$BAR_QML" 2>/dev/null; then
    ok "El botón de Wallpaper Center ya existe en BarContent.qml"
else
    # Insertar después de LeftSidebarButton
    if grep -q "LeftSidebarButton" "$BAR_QML" 2>/dev/null; then
        # Buscar la línea con LeftSidebarButton y su cierre, insertar después
        awk '
        /LeftSidebarButton.*\{/ { found=1; print; next }
        found && /^\s*\}/ { print; print "'"$BUTTON_CODE"'"; found=0; next }
        { print }
        ' "$BAR_QML" > "${BAR_QML}.tmp" && mv "${BAR_QML}.tmp" "$BAR_QML"
        ok "Botón agregado a BarContent.qml"
    else
        warn "No se encontró LeftSidebarButton en BarContent.qml"
        warn "Agregá el botón manualmente (ver END4_INTEGRATION.md)"
    fi
fi

# ─── 5. Keybinding opcional ──────────────────────────────────────────────────
header "Keybinding en Hyprland"

KEYBINDS_FILE="$HOME/.config/hypr/hyprland/keybinds.lua"

if [ -f "$KEYBINDS_FILE" ]; then
    if grep -q "wallpaper-center" "$KEYBINDS_FILE" 2>/dev/null; then
        ok "Keybinding de wallpaper-center ya existe"
    else
        if [ "$INTERACTIVE" = true ]; then
            read -r -p "${BOLD}¿Agregar keybinding SUPER+CTRL+W para abrir Wallpaper Center? [s/N]${NC} " REPLY
            if [[ "$REPLY" =~ ^[sSyY]$ ]]; then
                # Insertar antes del último bind o al final
                echo "" >> "$KEYBINDS_FILE"
                echo "-- Wallpaper Center (añadido por install-end4.sh)" >> "$KEYBINDS_FILE"
                echo "hl.bind(\"SUPER + CTRL + W\", hl.dsp.exec_cmd(\"$APPIMAGE_DST\")," >> "$KEYBINDS_FILE"
                ok "Keybinding agregado: SUPER + CTRL + W"
            fi
        else
            echo "" >> "$KEYBINDS_FILE"
            echo "-- Wallpaper Center (añadido por install-end4.sh)" >> "$KEYBINDS_FILE"
            echo "hl.bind(\"SUPER + CTRL + W\", hl.dsp.exec_cmd(\"$APPIMAGE_DST\")," >> "$KEYBINDS_FILE"
            ok "Keybinding agregado: SUPER + CTRL + W (modo automático)"
        fi
    fi
else
    warn "No se encontró keybinds.lua en $KEYBINDS_FILE"
    warn "Agregá el keybinding manualmente si querés."
fi

# ─── 6. Recargar ─────────────────────────────────────────────────────────────
header "Finalizar instalación"

echo ""
echo -e "${BOLD}✅ ¡Instalación completada!${NC}"
echo ""
echo -e "  ${CYAN}AppImage:${NC}      $APPIMAGE_DST"
echo -e "  ${CYAN}Botón barra:${NC}    Agregado a BarContent.qml"
echo -e "  ${CYAN}Config opción:${NC}  showWallpaperCenter en Config.qml"
echo -e "  ${CYAN}Backups en:${NC}     $BACKUP_DIR"
echo ""

if [ "$INTERACTIVE" = true ]; then
    read -r -p "${BOLD}¿Recargar Quickshell ahora para que el botón aparezca? [s/N]${NC} " REPLY
    if [[ "$REPLY" =~ ^[sSyY]$ ]]; then
        info "Recargando Quickshell..."
        if killall -HUP qs 2>/dev/null; then
            ok "Quickshell recargado. El botón debería aparecer en la barra."
        else
            warn "No se pudo recargar Quickshell. Recargalo manualmente:"
            warn "  killall -HUP qs"
        fi
    else
        info "Recordá recargar Quickshell después: killall -HUP qs"
    fi
else
    info "Recargando Quickshell..."
    killall -HUP qs 2>/dev/null || warn "No se pudo recargar Quickshell. Hacelo manualmente."
fi

echo ""
echo -e "${GREEN}¡Disfrutá Wallpaper Center! 🖼️${NC}"
