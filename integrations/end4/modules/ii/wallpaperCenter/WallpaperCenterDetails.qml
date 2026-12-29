pragma ComponentBehavior: Bound
import qs.services
import qs.modules.common
import qs.modules.common.widgets
import QtQuick
import QtQuick.Layouts
import Quickshell.Widgets

/** Preview, actions and settings of the selected wallpaper. */
Rectangle {
    id: root
    property var item: null
    readonly property bool usesEngine: ["steam-workshop", "local-folder"].includes(item?.sourceType)
    readonly property bool active: item !== null && WallpaperCenter.activeId === item.id
    readonly property bool favorite: item !== null && WallpaperCenter.favorites.includes(item.id)
    readonly property var settings: WallpaperCenter.settings
    property bool changedSinceApply: false

    property var properties: null
    property int propertyRequest: 0

    readonly property string itemId: item?.id ?? ""
    onItemIdChanged: {
        root.properties = null;
        root.changedSinceApply = false;
        flickable.contentY = 0;
        if (root.usesEngine)
            root.loadProperties(root.savedValues());
    }

    function savedValues(): var {
        return root.settings.wallpaperProperties?.[root.itemId] ?? {};
    }

    function apply() {
        root.changedSinceApply = false;
        WallpaperCenter.apply(root.item.id);
    }

    function save(changes: var) {
        root.changedSinceApply = true;
        WallpaperCenter.updateSettings(changes);
    }

    // Some properties only show up for certain values of the others.
    function loadProperties(values: var) {
        const request = ++root.propertyRequest;
        WallpaperCenter.call("getWallpaperProperties", [root.item.sourcePath, values], result => {
            if (request !== root.propertyRequest)
                return; // another wallpaper or value was chosen meanwhile
            // Replacing the list recreates every control: only when it changes.
            if (JSON.stringify(result) !== JSON.stringify(root.properties))
                root.properties = result;
        });
    }

    color: Appearance.colors.colLayer1
    radius: Appearance.rounding.normal

    component SectionTitle: StyledText {
        Layout.topMargin: 8
        font.pixelSize: Appearance.font.pixelSize.smaller
        color: Appearance.colors.colPrimary
    }

    component Chip: RippleButton {
        id: chip
        property string label
        implicitHeight: 30
        implicitWidth: Math.min(chipText.implicitWidth + 24, 240)
        buttonRadius: Appearance.rounding.full
        colBackground: Appearance.colors.colLayer2
        colBackgroundHover: Appearance.colors.colLayer2Hover
        contentItem: StyledText {
            id: chipText
            horizontalAlignment: Text.AlignHCenter
            elide: Text.ElideRight
            text: chip.label
            textFormat: Text.PlainText
            font.pixelSize: Appearance.font.pixelSize.smaller
            color: chip.toggled ? Appearance.colors.colOnPrimary : Appearance.colors.colOnLayer2
        }
    }

    ColumnLayout {
        anchors.fill: parent
        anchors.margins: 12
        spacing: 10
        visible: root.item !== null

        ClippingRectangle {
            Layout.fillWidth: true
            implicitHeight: width * 9 / 16
            radius: Appearance.rounding.small
            color: Appearance.colors.colLayer2

            StyledImage {
                anchors.fill: parent
                source: root.item?.thumbnailPath ? `file://${root.item.thumbnailPath}` : ""
                fillMode: Image.PreserveAspectCrop
            }
            AnimatedImage { // Workshop previews are often animated
                anchors.fill: parent
                visible: status === AnimatedImage.Ready
                asynchronous: true
                cache: false
                source: /\.gif$/i.test(root.item?.previewPath ?? "") ? `file://${root.item.previewPath}` : ""
                fillMode: Image.PreserveAspectCrop
            }
        }

        StyledText {
            Layout.fillWidth: true
            text: root.item?.name ?? ""
            textFormat: Text.PlainText
            wrapMode: Text.Wrap
            maximumLineCount: 2
            elide: Text.ElideRight
            font.pixelSize: Appearance.font.pixelSize.larger
            color: Appearance.colors.colOnLayer1
        }

        RowLayout {
            Layout.fillWidth: true
            spacing: 6

            RippleButton {
                Layout.fillWidth: true
                implicitHeight: 40
                buttonRadius: Appearance.rounding.full
                toggled: !root.active || root.changedSinceApply
                colBackground: Appearance.colors.colSecondaryContainer
                colBackgroundHover: Appearance.colors.colSecondaryContainerHover
                onClicked: root.apply()
                contentItem: StyledText {
                    horizontalAlignment: Text.AlignHCenter
                    text: !root.active ? WallpaperCenter.tr("Apply", "Aplicar") : root.changedSinceApply ? WallpaperCenter.tr("Apply changes", "Aplicar cambios") : WallpaperCenter.tr("Active", "Activo")
                    color: parent.toggled ? Appearance.colors.colOnPrimary : Appearance.colors.colOnSecondaryContainer
                }
            }
            RippleButton {
                implicitWidth: 40
                implicitHeight: 40
                buttonRadius: Appearance.rounding.full
                colBackground: Appearance.colors.colLayer2
                colBackgroundHover: Appearance.colors.colLayer2Hover
                onClicked: WallpaperCenter.toggleFavorite(root.item.id)
                contentItem: MaterialSymbol {
                    horizontalAlignment: Text.AlignHCenter
                    text: "favorite"
                    fill: root.favorite ? 1 : 0
                    iconSize: 22
                    color: root.favorite ? Appearance.colors.colPrimary : Appearance.colors.colOnLayer2
                }
                StyledToolTip {
                    text: WallpaperCenter.tr("Favorite (Ctrl+F)", "Favorito (Ctrl+F)")
                }
            }
        }

        StyledFlickable {
            id: flickable
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            contentHeight: options.implicitHeight

            ColumnLayout {
                id: options
                width: flickable.width - 10
                spacing: 8

                SectionTitle {
                    visible: WallpaperCenter.collections.length > 0
                    text: WallpaperCenter.tr("Collections", "Colecciones")
                }
                Flow {
                    visible: WallpaperCenter.collections.length > 0
                    Layout.fillWidth: true
                    spacing: 6
                    Repeater {
                        model: WallpaperCenter.collections
                        Chip {
                            required property var modelData
                            label: modelData.name
                            toggled: modelData.wallpaperIds.includes(root.itemId)
                            onClicked: WallpaperCenter.call("toggleInCollection", [modelData.id, root.itemId])
                        }
                    }
                }

                ColumnLayout {
                    visible: root.usesEngine
                    spacing: 8

                    RowLayout {
                        visible: (root.properties?.length ?? 0) > 0
                        SectionTitle {
                            Layout.fillWidth: true
                            text: WallpaperCenter.tr("Customize this wallpaper", "Personalizar este wallpaper")
                        }
                        Chip {
                            visible: Object.keys(root.savedValues()).length > 0
                            label: WallpaperCenter.tr("Reset", "Restablecer")
                            onClicked: {
                                root.changedSinceApply = true;
                                WallpaperCenter.resetWallpaperProperties(root.itemId);
                                root.loadProperties({});
                            }
                        }
                    }
                    Repeater {
                        model: root.properties ?? []
                        WallpaperCenterProperty {
                            required property var modelData
                            Layout.fillWidth: true
                            prop: modelData
                            wallpaperId: root.itemId
                            onEdited: value => {
                                root.changedSinceApply = true;
                                root.loadProperties(Object.assign({}, root.savedValues(), { [modelData.name]: value }));
                            }
                        }
                    }

                    SectionTitle {
                        text: WallpaperCenter.tr("Playback (all wallpapers)", "Reproducción (todos los wallpapers)")
                    }
                    StyledComboBox {
                        readonly property var modes: ["fill", "fit", "stretch", "default"]
                        buttonIcon: "aspect_ratio"
                        model: WallpaperCenter.spanish ? ["Rellenar", "Ajustar", "Estirar", "Original"] : ["Fill", "Fit", "Stretch", "Default"]
                        currentIndex: modes.indexOf(root.settings.scaling)
                        onActivated: index => root.save({ scaling: modes[index] })
                    }
                    WallpaperCenterSlider {
                        text: WallpaperCenter.tr("FPS limit", "Límite de FPS")
                        from: 10
                        to: 144
                        value: root.settings.fps ?? 30
                        onChanged: value => root.save({ fps: value })
                    }
                    WallpaperCenterSwitch {
                        icon: "music_note"
                        text: WallpaperCenter.tr("Sound", "Sonido")
                        checked: root.settings.playMusic ?? false
                        onChanged: value => root.save({ playMusic: value })
                    }
                    WallpaperCenterSlider {
                        visible: root.settings.playMusic ?? false
                        text: WallpaperCenter.tr("Volume", "Volumen")
                        unit: "%"
                        value: root.settings.volume ?? 50
                        onChanged: value => root.save({ volume: value })
                    }
                    WallpaperCenterSwitch {
                        icon: "grain"
                        text: WallpaperCenter.tr("Particles", "Partículas")
                        checked: root.settings.particles ?? true
                        onChanged: value => root.save({ particles: value })
                    }
                    WallpaperCenterSwitch {
                        icon: "layers"
                        text: "Parallax"
                        checked: root.settings.parallax ?? true
                        onChanged: value => root.save({ parallax: value })
                    }
                    WallpaperCenterSwitch {
                        icon: "mouse"
                        text: WallpaperCenter.tr("Mouse interaction", "Interacción con el ratón")
                        checked: root.settings.mouseInteractive ?? true
                        onChanged: value => root.save({ mouseInteractive: value })
                    }
                    WallpaperCenterSwitch {
                        visible: (root.settings.mouseInteractive ?? true) && ((root.item?.portrait ?? false) || !["fit", "stretch"].includes(root.settings.scaling))
                        icon: "pan_tool"
                        text: WallpaperCenter.tr("Explore with mouse", "Explorar con el ratón")
                        checked: root.settings.mousePan ?? true
                        onChanged: value => root.save({ mousePan: value })
                    }

                    // The service applies these two by itself.
                    SectionTitle {
                        text: WallpaperCenter.tr("Desktop", "Escritorio")
                    }
                    WallpaperCenterSwitch {
                        icon: "palette"
                        text: WallpaperCenter.tr("System colors", "Colores del sistema")
                        checked: root.settings.systemColors ?? true
                        onChanged: value => WallpaperCenter.updateSettings({ systemColors: value })
                    }
                    WallpaperCenterSwitch {
                        icon: "fullscreen"
                        text: WallpaperCenter.tr("Pause in fullscreen", "Pausar en pantalla completa")
                        checked: root.settings.pauseOnFullscreen ?? true
                        onChanged: value => WallpaperCenter.updateSettings({ pauseOnFullscreen: value })
                    }
                }
            }
        }
    }
}
