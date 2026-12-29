pragma ComponentBehavior: Bound
import qs
import qs.services
import qs.modules.common
import qs.modules.common.widgets
import qs.modules.common.functions
import QtQuick
import QtQuick.Layouts
import Quickshell

Item {
    id: root

    readonly property var categories: [
        { key: "all", icon: "wallpaper", label: WallpaperCenter.tr("All", "Todos") },
        { key: "favorites", icon: "favorite", label: WallpaperCenter.tr("Favorites", "Favoritos") },
        { key: "scene", icon: "landscape", label: WallpaperCenter.tr("Scenes", "Escenas") },
        { key: "portrait", icon: "smartphone", label: WallpaperCenter.tr("Vertical", "Verticales") },
        { key: "video", icon: "movie", label: "Videos" },
        { key: "web", icon: "language", label: "Web" },
        { key: "local", icon: "folder", label: WallpaperCenter.tr("Local", "Locales") }
    ]
    readonly property var sections: [...categories, ...WallpaperCenter.collections.map(collection => ({
                key: collection.id,
                icon: "bookmark",
                label: collection.name,
                collection: true
            }))]
    property string section: "all"
    property string selectedId: WallpaperCenter.activeId
    readonly property var selectedItem: items.find(item => item.id === selectedId) ?? items[0] ?? null

    function belongsTo(item: var, key: string): bool {
        const type = String(item.type).toLowerCase();
        switch (key) {
        case "all":
            return true;
        case "favorites":
            return WallpaperCenter.favorites.includes(item.id);
        case "scene":
        case "video":
            return type === key;
        case "portrait":
            return item.portrait ?? false;
        case "web":
            return type === "web" || type === "html";
        case "local":
            return item.sourceType !== "steam-workshop";
        default:
            return WallpaperCenter.collections.find(collection => collection.id === key)?.wallpaperIds.includes(item.id) ?? false;
        }
    }

    readonly property var sectionItems: WallpaperCenter.library.filter(item => belongsTo(item, section))
    readonly property var items: {
        const words = searchField.text.toLowerCase().split(" ").filter(word => word.length > 0);
        return words.length === 0 ? sectionItems : sectionItems.filter(item => words.every(word => item.name.toLowerCase().includes(word)));
    }

    function select(index: int) {
        if (items.length === 0)
            return;
        const next = Math.max(0, Math.min(items.length - 1, index));
        selectedId = items[next].id;
        grid.positionViewAtIndex(next, GridView.Contain);
    }

    function move(delta: int) {
        const current = items.findIndex(item => item.id === selectedItem?.id);
        select(current < 0 ? 0 : current + delta);
    }

    function moveSection(delta: int) {
        const current = sections.findIndex(entry => entry.key === section);
        section = sections[(current + delta + sections.length) % sections.length].key;
    }

    function applyRandom() {
        if (items.length === 0)
            return;
        select(Math.floor(Math.random() * items.length));
        details.apply();
    }

    function handleKey(event: var) {
        const control = event.modifiers & Qt.ControlModifier;
        event.accepted = true;
        if (event.key === Qt.Key_Escape)
            GlobalStates.wallpaperCenterOpen = false;
        else if (event.key === Qt.Key_Return || event.key === Qt.Key_Enter)
            details.item ? details.apply() : undefined;
        else if (event.key === Qt.Key_Up)
            root.move(-grid.columns);
        else if (event.key === Qt.Key_Down)
            root.move(grid.columns);
        else if (event.key === Qt.Key_Left && searchField.text.length === 0)
            root.move(-1);
        else if (event.key === Qt.Key_Right && searchField.text.length === 0)
            root.move(1);
        else if (event.key === Qt.Key_PageUp)
            root.move(-grid.columns * 3);
        else if (event.key === Qt.Key_PageDown)
            root.move(grid.columns * 3);
        else if (event.key === Qt.Key_Tab)
            root.moveSection(1);
        else if (event.key === Qt.Key_Backtab)
            root.moveSection(-1);
        else if (control && event.key === Qt.Key_F && details.item)
            WallpaperCenter.toggleFavorite(details.item.id);
        else
            event.accepted = false;
    }

    Component.onCompleted: {
        WallpaperCenter.message = "";
        searchField.forceActiveFocus();
        const index = items.findIndex(item => item.id === selectedId);
        Qt.callLater(() => grid.positionViewAtIndex(Math.max(0, index), GridView.Center));
    }

    StyledRectangularShadow {
        target: background
    }

    Rectangle {
        id: background
        anchors.fill: parent
        anchors.margins: Appearance.sizes.elevationMargin
        color: Appearance.colors.colLayer0
        border.width: 1
        border.color: Appearance.colors.colLayer0Border
        radius: Appearance.rounding.screenRounding

        RowLayout {
            anchors.fill: parent
            anchors.margins: 12
            spacing: 12

            // ── Sections and collections ──
            ColumnLayout {
                Layout.fillHeight: true
                Layout.preferredWidth: 180
                Layout.maximumWidth: 180
                spacing: 2

                StyledText {
                    Layout.margins: 8
                    text: "Wallpaper Center"
                    font {
                        family: Appearance.font.family.title
                        pixelSize: Appearance.font.pixelSize.larger
                        variableAxes: Appearance.font.variableAxes.title
                    }
                    color: Appearance.colors.colOnLayer0
                }

                StyledFlickable {
                    id: sectionList
                    Layout.fillWidth: true
                    Layout.fillHeight: true
                    clip: true
                    contentHeight: sectionColumn.implicitHeight

                    ColumnLayout {
                        id: sectionColumn
                        width: sectionList.width
                        spacing: 2

                        Repeater {
                            model: root.sections
                            RippleButton {
                                id: sectionButton
                                required property var modelData
                                // Deleting a collection takes two clicks.
                                property bool confirming: false

                                Layout.fillWidth: true
                                implicitHeight: 38
                                buttonRadius: Appearance.rounding.full
                                toggled: root.section === modelData.key
                                colBackgroundToggled: Appearance.colors.colSecondaryContainer
                                colBackgroundToggledHover: Appearance.colors.colSecondaryContainerHover
                                colRippleToggled: Appearance.colors.colSecondaryContainerActive
                                onClicked: root.section = modelData.key
                                onHoveredChanged: if (!hovered) confirming = false

                                contentItem: RowLayout {
                                    spacing: 10
                                    MaterialSymbol {
                                        Layout.leftMargin: 6
                                        text: sectionButton.modelData.icon
                                        fill: sectionButton.toggled ? 1 : 0
                                        iconSize: Appearance.font.pixelSize.larger
                                        color: sectionButton.toggled ? Appearance.colors.colOnSecondaryContainer : Appearance.colors.colOnLayer0
                                    }
                                    StyledText {
                                        Layout.fillWidth: true
                                        text: sectionButton.confirming ? WallpaperCenter.tr("Delete?", "¿Borrar?") : sectionButton.modelData.label
                                        textFormat: Text.PlainText
                                        elide: Text.ElideRight
                                        color: sectionButton.toggled ? Appearance.colors.colOnSecondaryContainer : Appearance.colors.colOnLayer0
                                    }
                                    StyledText {
                                        visible: !deleteButton.visible
                                        Layout.rightMargin: 6
                                        text: WallpaperCenter.library.filter(item => root.belongsTo(item, sectionButton.modelData.key)).length
                                        font.pixelSize: Appearance.font.pixelSize.smaller
                                        color: Appearance.colors.colSubtext
                                    }
                                }

                                RippleButton {
                                    id: deleteButton
                                    visible: (sectionButton.modelData.collection ?? false) && sectionButton.hovered
                                    anchors {
                                        right: parent.right
                                        rightMargin: 4
                                        verticalCenter: parent.verticalCenter
                                    }
                                    implicitWidth: 28
                                    implicitHeight: 28
                                    buttonRadius: Appearance.rounding.full
                                    colBackgroundHover: Appearance.colors.colErrorContainer
                                    onClicked: {
                                        if (!sectionButton.confirming) {
                                            sectionButton.confirming = true;
                                            return;
                                        }
                                        const id = sectionButton.modelData.key;
                                        if (root.section === id)
                                            root.section = "all";
                                        WallpaperCenter.call("deleteCollection", [id]);
                                    }
                                    contentItem: MaterialSymbol {
                                        horizontalAlignment: Text.AlignHCenter
                                        text: sectionButton.confirming ? "check" : "delete"
                                        iconSize: Appearance.font.pixelSize.large
                                        color: Appearance.colors.colOnLayer0
                                    }
                                }
                            }
                        }
                    }
                }

                ToolbarTextField {
                    id: collectionField
                    Layout.fillWidth: true
                    Layout.fillHeight: false
                    placeholderText: WallpaperCenter.tr("New collection…", "Nueva colección…")
                    onAccepted: {
                        WallpaperCenter.call("createCollection", [text]);
                        text = "";
                        searchField.forceActiveFocus();
                    }
                    Keys.onEscapePressed: searchField.forceActiveFocus()
                }
            }

            // ── Wallpapers ──
            Rectangle {
                Layout.fillWidth: true
                Layout.fillHeight: true
                color: Appearance.colors.colLayer1
                radius: Appearance.rounding.normal

                GridView {
                    id: grid
                    readonly property int columns: Math.max(2, Math.floor(width / 210))
                    anchors.fill: parent
                    anchors.margins: 6
                    clip: true
                    cellWidth: Math.floor(width / columns)
                    cellHeight: Math.round(cellWidth * 0.72)
                    bottomMargin: 76
                    cacheBuffer: cellHeight * 2
                    boundsBehavior: Flickable.StopAtBounds
                    model: ScriptModel {
                        values: root.items
                        objectProp: "id"
                    }
                    delegate: WallpaperCenterCard {
                        required property var modelData
                        item: modelData
                        width: grid.cellWidth
                        height: grid.cellHeight
                        selected: root.selectedItem?.id === modelData.id
                        onChosen: {
                            root.selectedId = modelData.id;
                            searchField.forceActiveFocus();
                        }
                        onActivated: details.apply()
                    }
                }

                PagePlaceholder {
                    shown: root.items.length === 0
                    icon: WallpaperCenter.library.length === 0 ? "hourglass_empty" : root.section === "favorites" ? "favorite" : "search_off"
                    title: {
                        if (WallpaperCenter.library.length === 0)
                            return WallpaperCenter.tr("Waiting for the library", "Esperando la biblioteca");
                        if (searchField.text.length > 0)
                            return WallpaperCenter.tr("No results", "Sin resultados");
                        return WallpaperCenter.tr("Nothing here yet", "Aquí todavía no hay nada");
                    }
                }

                Rectangle {
                    visible: WallpaperCenter.message.length > 0
                    anchors {
                        horizontalCenter: parent.horizontalCenter
                        bottom: toolbar.top
                        bottomMargin: 8
                    }
                    width: Math.min(messageText.implicitWidth + 32, parent.width - 40)
                    height: messageText.implicitHeight + 16
                    radius: Appearance.rounding.small
                    color: Appearance.colors.colErrorContainer
                    StyledText {
                        id: messageText
                        anchors.fill: parent
                        anchors.margins: 8
                        horizontalAlignment: Text.AlignHCenter
                        wrapMode: Text.Wrap
                        text: WallpaperCenter.message
                        textFormat: Text.PlainText
                        color: Appearance.colors.colOnErrorContainer
                    }
                    MouseArea {
                        anchors.fill: parent
                        onClicked: WallpaperCenter.message = ""
                    }
                }

                Toolbar {
                    id: toolbar
                    anchors {
                        horizontalCenter: parent.horizontalCenter
                        bottom: parent.bottom
                        bottomMargin: 10
                    }

                    IconToolbarButton {
                        Layout.fillHeight: true
                        text: "shuffle"
                        onClicked: root.applyRandom()
                        StyledToolTip {
                            text: WallpaperCenter.tr("Random from this list", "Uno al azar de esta lista")
                        }
                    }
                    ToolbarTextField {
                        id: searchField
                        implicitWidth: 240
                        placeholderText: WallpaperCenter.tr("Search…", "Buscar…")
                        Keys.onPressed: event => root.handleKey(event)
                    }
                    IconToolbarButton {
                        Layout.fillHeight: true
                        text: "refresh"
                        enabled: WallpaperCenter.pending === 0
                        onClicked: WallpaperCenter.call("scanLibrary")
                        StyledToolTip {
                            text: WallpaperCenter.tr("Look for new wallpapers", "Buscar wallpapers nuevos")
                        }
                    }
                    IconToolbarButton {
                        Layout.fillHeight: true
                        text: "stop_circle"
                        enabled: WallpaperCenter.live
                        onClicked: WallpaperCenter.stop()
                        StyledToolTip {
                            text: WallpaperCenter.tr("Remove the animated wallpaper", "Quitar el wallpaper animado")
                        }
                    }
                    IconToolbarButton {
                        Layout.fillHeight: true
                        text: "open_in_new"
                        onClicked: {
                            GlobalStates.wallpaperCenterOpen = false;
                            WallpaperCenter.openWindow();
                        }
                        StyledToolTip {
                            text: WallpaperCenter.tr("Open the full window", "Abrir la ventana completa")
                        }
                    }
                }
            }

            WallpaperCenterDetails {
                id: details
                Layout.fillHeight: true
                Layout.preferredWidth: 320
                Layout.maximumWidth: 320
                item: root.selectedItem
            }
        }
    }
}
