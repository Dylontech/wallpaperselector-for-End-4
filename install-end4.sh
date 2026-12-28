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
#   ⚠️  Quickshell se recarga solo al cambiar sus archivos
#   ⚠️  El AppImage requiere ~1.5 GB libres en /tmp para extraerse

set -euo pipefail

# ─── Colores ──────────────────────────────────────────────────────────────────
RED=$'\033[0;31m'
GREEN=$'\033[0;32m'
YELLOW=$'\033[1;33m'
BLUE=$'\033[0;34m'
CYAN=$'\033[0;36m'
BOLD=$'\033[1m'
NC=$'\033[0m' # No Color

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
    local exit_code="${1:-0}"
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
    exit "$exit_code"
}

# Parsear argumentos
for arg in "$@"; do
    case "$arg" in
        --help) usage 0 ;;
        --no-prompt) INTERACTIVE=false ;;
        *) error "Argumento desconocido: $arg"; usage 2 ;;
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
        return 0
    fi
}

check_command "qs" "Quickshell (qs)"
check_command "hyprctl" "Hyprland (hyprctl)"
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
if [ -s "$APPIMAGE_SRC" ]; then
    check "AppImage encontrado: $APPIMAGE_SRC"
else
    cross "No se encontró un AppImage válido en: $APPIMAGE_SRC"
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

CONFIG_QML="$CONFIG_DIR/modules/common/Config.qml"
BAR_QML="$CONFIG_DIR/modules/ii/bar/BarContent.qml"

for required_file in "$CONFIG_QML" "$BAR_QML"; do
    if [ ! -f "$required_file" ]; then
        cross "No se encontró el archivo requerido: $required_file"
        REQUIREMENTS_OK=false
    fi
done

if [ "$REQUIREMENTS_OK" = false ]; then
    error "No se puede continuar: faltan archivos de configuración de end-4."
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
# Copiar y renombrar: sobrescribir un AppImage en ejecución da "Text file busy".
APPIMAGE_TMP="$(mktemp "${APPIMAGE_DST}.tmp.XXXXXX")"
cp "$APPIMAGE_SRC" "$APPIMAGE_TMP"
chmod 755 "$APPIMAGE_TMP"
mv -f "$APPIMAGE_TMP" "$APPIMAGE_DST"
install -m 755 "${SCRIPT_DIR}/scripts/wallpaper-center-favorite" "$INSTALL_DIR/"
ok "AppImage instalado en: $APPIMAGE_DST"

# No iniciar Electron durante la instalación: la aplicación no garantiza que
# --help termine y podría abrir una ventana o bloquear el instalador.
if [ -x "$APPIMAGE_DST" ]; then
    ok "AppImage instalado y ejecutable"
else
    error "No se pudo marcar el AppImage como ejecutable: $APPIMAGE_DST"
    exit 1
fi

# ─── 2. Backup de archivos existentes ─────────────────────────────────────────
header "Respaldando configuración actual"

mkdir -p "$BACKUP_DIR"

backup_file() {
    local source="$1"
    if [ -f "$source" ]; then
        cp -p "$source" "$BACKUP_DIR/"
        ok "Backup de $(basename "$source")"
    fi
}

backup_file "$BAR_QML"
backup_file "$CONFIG_QML"
backup_file "$HOME/.config/hypr/hyprland/keybinds.lua"

# ─── 3. Modificar Config.qml ─────────────────────────────────────────────────
header "Agregando opción showWallpaperCenter a Config.qml"

if grep -Fq "showWallpaperCenter" "$CONFIG_QML" 2>/dev/null; then
    ok "showWallpaperCenter ya existe en Config.qml"
else
    # Buscar la línea donde termina utilButtons y agregar la nueva opción
    if grep -q "property bool showScreenRecord: false" "$CONFIG_QML" 2>/dev/null; then
        CONFIG_TMP="$(mktemp "${CONFIG_QML}.tmp.XXXXXX")"
        sed "s/property bool showScreenRecord: false/property bool showScreenRecord: false\n                    property bool showWallpaperCenter: true/" "$CONFIG_QML" > "$CONFIG_TMP"
        chmod --reference="$CONFIG_QML" "$CONFIG_TMP"
        mv "$CONFIG_TMP" "$CONFIG_QML"
        ok "Opción showWallpaperCenter agregada a Config.qml"
    else
        warn "No se pudo encontrar el lugar para insertar showWallpaperCenter"
        warn "Agregalo manualmente en utilButtons de Config.qml"
    fi
fi

# ─── 4. Modificar BarContent.qml ─────────────────────────────────────────────
header "Agregando botón a la barra (BarContent.qml)"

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

if grep -Fq "wallpaperCenterButton" "$BAR_QML" 2>/dev/null; then
    ok "El botón de Wallpaper Center ya existe en BarContent.qml"
else
    # Insertar después de LeftSidebarButton
    if grep -Fq "LeftSidebarButton" "$BAR_QML" 2>/dev/null; then
        # Buscar el cierre real del componente, teniendo en cuenta bloques anidados.
        BUTTON_TMP="$(mktemp "${BAR_QML}.button.XXXXXX")"
        BAR_TMP="$(mktemp "${BAR_QML}.tmp.XXXXXX")"
        printf '%s\n' "$BUTTON_CODE" > "$BUTTON_TMP"
        awk -v button_file="$BUTTON_TMP" '
        function brace_count(line,    opens, closes) {
            opens = line
            closes = line
            return gsub(/\{/, "", opens) - gsub(/\}/, "", closes)
        }
        /LeftSidebarButton.*\{/ {
            found = 1
            depth = brace_count($0)
            print
            next
        }
        found {
            print
            depth += brace_count($0)
            if (depth <= 0) {
                while ((getline line < button_file) > 0) print line
                close(button_file)
                found = 0
            }
            next
        }
        { print }
        ' "$BAR_QML" > "$BAR_TMP" && chmod --reference="$BAR_QML" "$BAR_TMP" && mv "$BAR_TMP" "$BAR_QML"
        rm -f "$BUTTON_TMP"
        ok "Botón agregado a BarContent.qml"
    else
        warn "No se encontró LeftSidebarButton en BarContent.qml"
        warn "Agregá el botón manualmente (ver END4_INTEGRATION.md)"
    fi
fi

# ─── 5. Keybinding opcional ──────────────────────────────────────────────────
header "Keybinding en Hyprland"

KEYBINDS_FILE="$HOME/.config/hypr/hyprland/keybinds.lua"

# Cada atajo: combinación|comando (en ~/.local/bin)|descripción
KEYBINDS=(
    "SUPER + CTRL + W|wallpaper-center|Abrir Wallpaper Center"
    "SUPER + ALT + Right|wallpaper-center-favorite next|Siguiente wallpaper favorito"
    "SUPER + ALT + Left|wallpaper-center-favorite prev|Wallpaper favorito anterior"
)

if [ -f "$KEYBINDS_FILE" ]; then
    MISSING_BINDS=()
    for entry in "${KEYBINDS[@]}"; do
        IFS='|' read -r combo command description <<< "$entry"
        if grep -Eq "/${command}\"" "$KEYBINDS_FILE"; then
            ok "Ya existe el atajo: $description"
        else
            MISSING_BINDS+=("$entry")
            info "Atajo nuevo: $combo → $description"
        fi
    done

    if [ "${#MISSING_BINDS[@]}" -gt 0 ]; then
        REPLY=s
        if [ "$INTERACTIVE" = true ]; then
            read -r -p "${BOLD}¿Agregar estos atajos a Hyprland? [s/N]${NC} " REPLY
        fi
        if [[ "$REPLY" =~ ^[sSyY]$ ]]; then
            KEYBINDS_TMP="$(mktemp "${KEYBINDS_FILE}.tmp.XXXXXX")"
            cp -p "$KEYBINDS_FILE" "$KEYBINDS_TMP"
            printf '\n%s\n' '-- Wallpaper Center (añadido por install-end4.sh)' >> "$KEYBINDS_TMP"
            for entry in "${MISSING_BINDS[@]}"; do
                IFS='|' read -r combo command description <<< "$entry"
                printf 'hl.bind("%s", hl.dsp.exec_cmd("%s/%s"), { description = "Wallpaper: %s" })\n' \
                    "$combo" "$INSTALL_DIR" "$command" "$description" >> "$KEYBINDS_TMP"
            done
            mv "$KEYBINDS_TMP" "$KEYBINDS_FILE"
            ok "Atajos agregados"
        fi
    fi
else
    warn "No se encontró keybinds.lua en $KEYBINDS_FILE"
    warn "Agregá los atajos manualmente si querés (ver END4_INTEGRATION.md)."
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

# Quickshell vigila sus archivos y se recarga solo. No enviar SIGHUP: qs no lo
# captura y la señal cierra la barra (y cualquier otra instancia de qs).
info "Quickshell detecta los cambios y se recarga solo."
info "Si el botón no aparece, reiniciá la barra: qs kill -c ii; qs -c ii -d"

echo ""
echo -e "${GREEN}¡Disfrutá Wallpaper Center! 🖼️${NC}"
