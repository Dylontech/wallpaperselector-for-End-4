import qs
import qs.services
import qs.modules.common
import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Wayland
import Quickshell.Hyprland

Scope {
    id: root

    function toggle() {
        GlobalStates.wallpaperCenterOpen = !GlobalStates.wallpaperCenterOpen;
    }

    Loader {
        active: GlobalStates.wallpaperCenterOpen

        sourceComponent: PanelWindow {
            id: panelWindow

            exclusionMode: ExclusionMode.Ignore
            WlrLayershell.namespace: "quickshell:wallpaperCenter"
            WlrLayershell.layer: WlrLayer.Overlay
            WlrLayershell.keyboardFocus: WlrKeyboardFocus.OnDemand
            color: "transparent"

            anchors.top: true
            margins.top: Config.options.bar.vertical ? Appearance.sizes.hyprlandGapsOut : Appearance.sizes.barHeight + Appearance.sizes.hyprlandGapsOut

            implicitWidth: Math.min(1440, screen.width - 40)
            implicitHeight: Math.min(780, screen.height - margins.top - 40)

            mask: Region {
                item: content
            }

            Component.onCompleted: GlobalFocusGrab.addDismissable(panelWindow)
            Component.onDestruction: GlobalFocusGrab.removeDismissable(panelWindow)
            Connections {
                target: GlobalFocusGrab
                function onDismissed() {
                    GlobalStates.wallpaperCenterOpen = false;
                }
            }

            WallpaperCenterContent {
                id: content
                anchors.fill: parent
            }
        }
    }

    IpcHandler {
        target: "wallpaperCenter"

        function toggle(): void {
            root.toggle();
        }
    }

    GlobalShortcut {
        name: "wallpaperCenterToggle"
        description: "Toggle Wallpaper Center"
        onPressed: root.toggle()
    }
}
