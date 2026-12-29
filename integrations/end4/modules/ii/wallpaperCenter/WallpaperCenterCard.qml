import qs.services
import qs.modules.common
import qs.modules.common.widgets
import qs.modules.common.functions
import QtQuick
import QtQuick.Layouts
import Quickshell.Widgets

/** One wallpaper in the grid: click selects it, double click applies it. */
MouseArea {
    id: root
    required property var item
    property bool selected: false
    readonly property bool active: WallpaperCenter.activeId === item.id
    readonly property bool favorite: WallpaperCenter.favorites.includes(item.id)

    signal chosen
    signal activated

    hoverEnabled: true
    cursorShape: Qt.PointingHandCursor
    onClicked: root.chosen()
    onDoubleClicked: root.activated()

    Rectangle {
        anchors.fill: parent
        anchors.margins: 5
        radius: Appearance.rounding.normal
        color: root.selected ? Appearance.colors.colPrimary : root.containsMouse ? Appearance.colors.colLayer1Hover : ColorUtils.transparentize(Appearance.colors.colLayer1Hover, 1)
        Behavior on color {
            animation: Appearance.animation.elementMoveFast.colorAnimation.createObject(this)
        }

        ColumnLayout {
            anchors.fill: parent
            anchors.margins: 5
            spacing: 2

            ClippingRectangle {
                Layout.fillWidth: true
                Layout.fillHeight: true
                radius: Appearance.rounding.small
                color: Appearance.colors.colLayer2

                StyledImage {
                    anchors.fill: parent
                    source: root.item.thumbnailPath ? `file://${root.item.thumbnailPath}` : ""
                    fillMode: Image.PreserveAspectCrop
                    scale: root.containsMouse ? 1.05 : 1
                    Behavior on scale {
                        animation: Appearance.animation.elementMoveFast.numberAnimation.createObject(this)
                    }
                }

                Rectangle { // Shown on the wallpaper that is on screen
                    visible: root.active
                    anchors {
                        left: parent.left
                        top: parent.top
                        margins: 6
                    }
                    implicitWidth: activeRow.implicitWidth + 14
                    implicitHeight: 24
                    radius: Appearance.rounding.full
                    color: Appearance.colors.colPrimaryContainer

                    Row {
                        id: activeRow
                        anchors.centerIn: parent
                        spacing: 4
                        MaterialSymbol {
                            anchors.verticalCenter: parent.verticalCenter
                            text: "check"
                            iconSize: Appearance.font.pixelSize.normal
                            color: Appearance.colors.colOnPrimaryContainer
                        }
                        StyledText {
                            anchors.verticalCenter: parent.verticalCenter
                            text: WallpaperCenter.tr("Active", "Activo")
                            font.pixelSize: Appearance.font.pixelSize.smaller
                            color: Appearance.colors.colOnPrimaryContainer
                        }
                    }
                }

                Rectangle { // Taller than wide: the mouse moves it up and down
                    visible: root.item.portrait ?? false
                    anchors {
                        left: parent.left
                        bottom: parent.bottom
                        margins: 6
                    }
                    implicitWidth: 24
                    implicitHeight: 24
                    radius: Appearance.rounding.full
                    color: Appearance.colors.colLayer0Base
                    MaterialSymbol {
                        anchors.centerIn: parent
                        text: "smartphone"
                        iconSize: Appearance.font.pixelSize.normal
                        color: Appearance.colors.colOnLayer1
                    }
                }

                RippleButton {
                    visible: root.favorite || root.containsMouse || hovered
                    anchors {
                        right: parent.right
                        top: parent.top
                        margins: 4
                    }
                    implicitWidth: 30
                    implicitHeight: 30
                    buttonRadius: Appearance.rounding.full
                    colBackground: Appearance.colors.colLayer0Base
                    colBackgroundHover: Appearance.colors.colLayer2Hover
                    onClicked: WallpaperCenter.toggleFavorite(root.item.id)

                    contentItem: MaterialSymbol {
                        horizontalAlignment: Text.AlignHCenter
                        text: "favorite"
                        fill: root.favorite ? 1 : 0
                        iconSize: Appearance.font.pixelSize.larger
                        color: root.favorite ? Appearance.colors.colPrimary : Appearance.colors.colOnLayer1
                    }
                }
            }

            StyledText {
                Layout.fillWidth: true
                Layout.leftMargin: 6
                Layout.rightMargin: 6
                horizontalAlignment: Text.AlignHCenter
                elide: Text.ElideRight
                maximumLineCount: 1
                font.pixelSize: Appearance.font.pixelSize.smaller
                text: root.item.name
                textFormat: Text.PlainText
                color: root.selected ? Appearance.colors.colOnPrimary : Appearance.colors.colOnLayer0
            }
        }
    }
}
