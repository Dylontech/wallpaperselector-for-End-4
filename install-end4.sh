#!/usr/bin/env bash
#
# install-end4.sh — Instala Wallpaper Center en un entorno end-4 (Quickshell ii)
#
# Uso:
#   ./install-end4.sh                     # Instalación interactiva
#   ./install-end4.sh --no-prompt         # Instalación automática (sin confirmaciones)
#   ./install-end4.sh --uninstall         # Quita todo y deja end-4 como estaba
#   ./install-end4.sh --help              # Muestra esta ayuda
#
# Modifica archivos de Quickshell (ii) y de Hyprland. Antes guarda una copia de
# cada uno, y si end-4 cambió y los cambios no encajan, no toca nada.

set -euo pipefail

# ─── Colores ──────────────────────────────────────────────────────────────────
RED=$'\033[0;31m'
GREEN=$'\033[0;32m'
YELLOW=$'\033[1;33m'
BLUE=$'\033[0;34m'
BOLD=$'\033[1m'
NC=$'\033[0m' # No Color

# ─── Configuración ────────────────────────────────────────────────────────────
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APPIMAGE_SRC="${SCRIPT_DIR}/release/wallpaper-center.AppImage"
PATCHER="${SCRIPT_DIR}/scripts/patch-end4.mjs"
INSTALL_DIR="${HOME}/.local/bin"
APPIMAGE_DST="${INSTALL_DIR}/wallpaper-center"
SERVICE_DIR="${HOME}/.local/share/wallpaper-center"
DATA_DIR="${XDG_DATA_HOME:-$HOME/.local/share}"
MENU_ENTRY="${DATA_DIR}/applications/wallpaper-center.desktop"
MENU_ICON="${DATA_DIR}/icons/hicolor/scalable/apps/wallpaper-center.svg"
CONFIG_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/quickshell/ii"
INTERACTIVE=true
UNINSTALL=false
PATCH_ARGS=()

# ─── Funciones auxiliares ─────────────────────────────────────────────────────
info()    { echo -e "${BLUE}[INFO]${NC}  $*"; }
ok()      { echo -e "${GREEN}[OK]${NC}    $*"; }
warn()    { echo -e "${YELLOW}[WARN]${NC}  $*"; }
error()   { echo -e "${RED}[ERROR]${NC} $*"; }
header()  { echo -e "\n${BOLD}━━━ $* ━━━${NC}\n"; }
check()   { echo -e "${GREEN}✓${NC} $*"; }
cross()   { echo -e "${RED}✗${NC} $*"; REQUIREMENTS_OK=false; }

usage() {
    cat <<EOF
${BOLD}USO:${NC}
    $(basename "$0") [OPCIONES]

${BOLD}OPCIONES:${NC}
    --help        Muestra esta ayuda y sale
    --no-prompt   Instalación automática (no pide confirmación)
    --uninstall   Quita Wallpaper Center y deja end-4 como estaba

${BOLD}DESCRIPCIÓN:${NC}
    Instala el panel nativo de Wallpaper Center en Quickshell (ii), el servicio
    que restaura el wallpaper al iniciar sesión, los atajos de Hyprland y la
    ventana completa (AppImage) en ~/.local/bin/, con su entrada en el menú.

${BOLD}REQUISITOS:${NC}
    - Hyprland + Quickshell con config "ii" (end-4 dots)
    - Node.js 22 o posterior y curl
    - El AppImage: viene en el paquete del release, o se compila con
      npm install && npm run build:linux
EOF
    exit "${1:-0}"
}

for arg in "$@"; do
    case "$arg" in
        --help) usage 0 ;;
        --no-prompt) INTERACTIVE=false ;;
        --uninstall) UNINSTALL=true; PATCH_ARGS=(--uninstall) ;;
        *) error "Argumento desconocido: $arg"; usage 2 ;;
    esac
done

# Cierra el servicio de este usuario. El wallpaper animado sigue en pantalla.
stop_service() {
    pkill -U "$(id -u)" -f "^node ${SERVICE_DIR}/daemon/main.js" || true
}

# ─── Requisitos ───────────────────────────────────────────────────────────────
header "Verificando requisitos"
REQUIREMENTS_OK=true

for command in node curl qs hyprctl; do
    if command -v "$command" &>/dev/null; then
        check "$command encontrado"
    else
        cross "$command NO encontrado"
    fi
done
if command -v node &>/dev/null && [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]; then
    cross "Se necesita Node.js 22 o posterior (instalado: $(node --version))"
fi
if [ -d "$CONFIG_DIR" ]; then
    check "Config de Quickshell ii encontrada"
else
    cross "No se encontró la config de Quickshell ii en $CONFIG_DIR"
fi
if [ "$UNINSTALL" = false ]; then
    if [ -s "$APPIMAGE_SRC" ]; then
        check "AppImage encontrado"
    else
        cross "Falta el AppImage. Descargá el paquete del release, o compilalo: npm install && npm run build:linux"
    fi
    for command in linux-wallpaperengine matugen magick; do
        command -v "$command" &>/dev/null || warn "Falta $command: algunas funciones no estarán disponibles"
    done
    command -v fusermount3 &>/dev/null || command -v fusermount &>/dev/null \
        || warn "FUSE no detectado: la ventana completa (AppImage) podría no abrirse"
fi
if [ "$REQUIREMENTS_OK" = false ]; then
    error "Faltan requisitos. No se modificó nada."
    exit 1
fi

# Prepara los cambios sin escribirlos: si no encajan en esta versión de end-4,
# se detiene aquí, antes de instalar.
header "Archivos de end-4 y Hyprland que cambian"
if ! node "$PATCHER" --check "${PATCH_ARGS[@]}"; then
    error "La integración no es compatible con esta versión de end-4."
    exit 1
fi

if [ "$INTERACTIVE" = true ]; then
    echo ""
    read -r -p "${BOLD}Se guarda una copia de cada archivo. ¿Continuar? [s/N]${NC} " REPLY
    if [[ ! "$REPLY" =~ ^[sSyY]$ ]]; then
        info "Cancelado."
        exit 0
    fi
fi

# ─── Desinstalar ──────────────────────────────────────────────────────────────
if [ "$UNINSTALL" = true ]; then
    header "Desinstalando"
    stop_service
    node "$PATCHER" --uninstall
    # En esta carpeta también puede haber wallpapers: quitar solo lo nuestro.
    rm -rf "${SERVICE_DIR:?}/daemon" "${SERVICE_DIR:?}/src" "${SERVICE_DIR:?}/package.json"
    rm -f "$INSTALL_DIR/wallpaper-centerd" "$INSTALL_DIR/wallpaper-center-favorite" "$APPIMAGE_DST"
    rm -f "$MENU_ENTRY" "$MENU_ICON"
    ok "Desinstalado. Se conservan tus favoritos y ajustes."
    exit 0
fi

# ─── 1. Programas ─────────────────────────────────────────────────────────────
header "Instalando los programas"

mkdir -p "$INSTALL_DIR" "$SERVICE_DIR"
# Copiar y renombrar: sobrescribir un AppImage en ejecución da "Text file busy".
APPIMAGE_TMP="$(mktemp "${APPIMAGE_DST}.tmp.XXXXXX")"
cp "$APPIMAGE_SRC" "$APPIMAGE_TMP"
chmod 755 "$APPIMAGE_TMP"
mv -f "$APPIMAGE_TMP" "$APPIMAGE_DST"
ok "Ventana completa: $APPIMAGE_DST"

stop_service
rm -rf "${SERVICE_DIR:?}/daemon" "${SERVICE_DIR:?}/src"
cp -r "$SCRIPT_DIR/daemon" "$SCRIPT_DIR/src" "$SCRIPT_DIR/package.json" "$SERVICE_DIR/"
rm -rf "${SERVICE_DIR:?}/src/renderer" # la interfaz de Electron no hace falta
install -m 755 "$SCRIPT_DIR/scripts/wallpaper-center-favorite" "$INSTALL_DIR/"
printf '#!/bin/sh\nexec node "%s/daemon/main.js" "$@"\n' "$SERVICE_DIR" > "$INSTALL_DIR/wallpaper-centerd"
chmod 755 "$INSTALL_DIR/wallpaper-centerd"
ok "Servicio: $SERVICE_DIR"

install -Dm 644 "$SCRIPT_DIR/build/icon.svg" "$MENU_ICON"
touch "$DATA_DIR/icons/hicolor" # para que los menús vuelvan a leer los iconos
mkdir -p "$(dirname "$MENU_ENTRY")"
cat > "$MENU_ENTRY" <<EOF
[Desktop Entry]
Type=Application
Name=Wallpaper Center
Comment=Animated wallpapers for Hyprland
Comment[es]=Wallpapers animados para Hyprland
Exec="$APPIMAGE_DST"
Icon=wallpaper-center
Terminal=false
Categories=Utility;
StartupWMClass=wallpaper-center
EOF
ok "Entrada del menú: $MENU_ENTRY"

# ─── 2. Panel y atajos ────────────────────────────────────────────────────────
header "Integrando el panel en end-4"
node "$PATCHER"

# ─── 3. Poner en marcha ───────────────────────────────────────────────────────
if [ -n "${HYPRLAND_INSTANCE_SIGNATURE:-}" ]; then
    setsid -f "$INSTALL_DIR/wallpaper-centerd" >/dev/null 2>&1 </dev/null
    # Vuelve a aplicar el wallpaper actual para que use la capa nueva.
    STARTED=false
    for _ in $(seq 50); do
        if "$INSTALL_DIR/wallpaper-centerd" --reapply; then
            STARTED=true
            break
        fi
        sleep 0.2
    done
    if [ "$STARTED" = true ]; then
        ok "Servicio en marcha"
    else
        warn "El servicio no respondió. Se iniciará al volver a entrar en la sesión."
    fi
    hyprctl reload >/dev/null || warn "Para activar los atajos: hyprctl reload"
fi

header "Instalación completada"
echo "  Panel:        SUPER + CTRL + W, o el botón de la barra (clic derecho: ventana completa)"
echo "  Favoritos:    SUPER + ALT + ← / →"
echo "  Desinstalar:  ./install-end4.sh --uninstall"
echo ""
info "Quickshell se recarga solo. Si el panel no aparece: qs kill -c ii; qs -c ii -d"
