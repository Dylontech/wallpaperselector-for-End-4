pragma Singleton
pragma ComponentBehavior: Bound

import QtQuick
import Quickshell
import Quickshell.Io

/**
 * Client of the Wallpaper Center service. The service writes its state to two
 * files in the runtime directory and takes requests over a Unix socket.
 * Installed by Wallpaper Center (install-end4.sh).
 */
Singleton {
    id: root

    readonly property string runtimeDir: Quickshell.env("XDG_RUNTIME_DIR")
    readonly property string binDir: `${Quickshell.env("HOME")}/.local/bin`

    property var library: []
    property var dashboard: ({})
    readonly property var settings: dashboard.settings ?? ({})
    readonly property var favorites: dashboard.favorites ?? []
    readonly property var collections: dashboard.collections ?? []
    readonly property string activeId: dashboard.selectedWallpaper?.wallpaperId ?? ""
    // True while an animated wallpaper is on screen.
    readonly property bool live: dashboard.live ?? false
    property int pending: 0
    property string message: ""

    readonly property bool spanish: Qt.locale().name.startsWith("es")
    function tr(english: string, spanishText: string): string {
        return root.spanish ? spanishText : english;
    }

    function call(method: string, args = [], onResult = null) {
        root.pending += 1;
        requestComponent.createObject(root, { method, args, onResult });
    }

    function apply(wallpaperId: string) {
        root.message = "";
        root.call("applyWallpaper", [{ wallpaperId, mode: "single" }], result => {
            if (!result.started)
                root.message = result.reason ?? root.tr("Could not apply the wallpaper", "No se pudo aplicar el wallpaper");
        });
    }

    function stop() {
        root.call("stopWallpaper");
    }

    function toggleFavorite(wallpaperId: string) {
        root.call("toggleFavorite", [wallpaperId]);
    }

    function updateSettings(changes: var) {
        root.call("updateSettings", [changes]);
    }

    function setWallpaperProperty(wallpaperId: string, name: string, value: var) {
        const all = root.settings.wallpaperProperties ?? {};
        root.updateSettings({
            wallpaperProperties: Object.assign({}, all, {
                [wallpaperId]: Object.assign({}, all[wallpaperId], { [name]: value })
            })
        });
    }

    function resetWallpaperProperties(wallpaperId: string) {
        const all = Object.assign({}, root.settings.wallpaperProperties);
        delete all[wallpaperId];
        root.updateSettings({ wallpaperProperties: all });
    }

    function openWindow() {
        Quickshell.execDetached([`${root.binDir}/wallpaper-center`]);
    }

    function startService() {
        Quickshell.execDetached([`${root.binDir}/wallpaper-centerd`]);
    }

    function parse(text: string, fallback: var): var {
        try {
            return JSON.parse(text);
        } catch (e) {
            return fallback;
        }
    }

    // One request. If the service is not running, start it and try once more.
    Component {
        id: requestComponent

        Process {
            id: request
            required property string method
            required property var args
            property var onResult: null
            property bool retried: false

            function finish(status: string, body: string) {
                if (status === "000" && !request.retried) {
                    request.retried = true;
                    root.startService();
                    retryTimer.start();
                    return;
                }
                root.pending -= 1;
                const result = root.parse(body, null);
                if (status === "200") {
                    if (request.onResult)
                        request.onResult(result);
                } else {
                    root.message = result?.error ?? root.tr("The Wallpaper Center service is not responding", "El servicio de Wallpaper Center no responde");
                }
                request.destroy();
            }

            running: true
            command: ["curl", "-s", "--max-time", "60", "--unix-socket", `${root.runtimeDir}/wallpaper-center.sock`, "-X", "POST", "-w", "\n%{http_code}", "--data-raw", JSON.stringify(request.args), `http://localhost/call/${request.method}`]
            stdout: StdioCollector {
                onStreamFinished: {
                    const split = text.lastIndexOf("\n");
                    request.finish(text.slice(split + 1).trim(), text.slice(0, split));
                }
            }

            property Timer retryTimer: Timer {
                interval: 3000
                onTriggered: request.running = true
            }
        }
    }

    FileView {
        id: libraryFile
        path: `${root.runtimeDir}/wallpaper-center/library.json`
        watchChanges: true
        printErrors: false
        onFileChanged: reload()
        onLoaded: root.library = root.parse(text(), root.library)
    }

    FileView {
        id: stateFile
        path: `${root.runtimeDir}/wallpaper-center/state.json`
        watchChanges: true
        printErrors: false
        onFileChanged: reload()
        onLoaded: root.dashboard = root.parse(text(), root.dashboard)
    }

    // The files cannot be watched until the service has created their directory.
    Timer {
        interval: 2000
        repeat: true
        running: !libraryFile.loaded || !stateFile.loaded
        onTriggered: {
            if (!libraryFile.loaded)
                libraryFile.reload();
            if (!stateFile.loaded)
                stateFile.reload();
        }
    }

    // A picture chosen in the shell's own selector would stay behind the engine.
    Connections {
        target: Wallpapers
        function onChanged() {
            if (root.live)
                root.stop();
        }
    }
}
