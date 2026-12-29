pragma ComponentBehavior: Bound
import qs.services
import qs.modules.common
import qs.modules.common.widgets
import QtQuick
import QtQuick.Layouts

/** Editor for one property defined by the wallpaper itself. */
Loader {
    id: root
    required property var prop
    required property string wallpaperId

    readonly property var value: WallpaperCenter.settings.wallpaperProperties?.[wallpaperId]?.[prop.name] ?? prop.value
    // Untranslated Wallpaper Engine keys look like ui_browse_properties_scheme_color.
    readonly property string label: prop.description && !prop.description.startsWith("ui_") ? prop.description : prop.name

    signal edited(value: var)

    function save(newValue: var) {
        root.edited(newValue);
        WallpaperCenter.setWallpaperProperty(root.wallpaperId, root.prop.name, newValue);
    }

    // The engine prints colors as 0-1 floats and reads "r,g,b" as 0-255 integers.
    function toHex(color: var): string {
        const text = String(color ?? "");
        const scale = text.includes(".") ? 255 : 1;
        const channels = text.split(",").slice(0, 3).map(part => Math.round(parseFloat(part) * scale));
        if (channels.length < 3 || channels.some(channel => !Number.isFinite(channel)))
            return "#ffffff";
        return "#" + channels.map(channel => Math.max(0, Math.min(255, channel)).toString(16).padStart(2, "0")).join("");
    }

    function fromHex(hex: string): string {
        return [1, 3, 5].map(start => parseInt(hex.slice(start, start + 2), 16)).join(",");
    }

    sourceComponent: {
        if (prop.type === "title")
            return titleComponent;
        if (prop.type === "boolean")
            return switchComponent;
        if (prop.type === "slider")
            return sliderComponent;
        if (prop.type === "combo" && prop.options.length > 0)
            return comboComponent;
        return textComponent;
    }

    Component {
        id: titleComponent
        StyledText {
            topPadding: 6
            text: root.label
            textFormat: Text.PlainText
            wrapMode: Text.Wrap
            font.pixelSize: Appearance.font.pixelSize.smaller
            color: Appearance.colors.colSubtext
        }
    }

    Component {
        id: switchComponent
        WallpaperCenterSwitch {
            text: root.label
            checked: String(root.value) === "1"
            onChanged: value => root.save(value ? 1 : 0)
        }
    }

    Component {
        id: sliderComponent
        WallpaperCenterSlider {
            text: root.label
            from: root.prop.min ?? 0
            to: root.prop.max ?? 100
            stepSize: root.prop.step ?? 0
            value: Number(root.value ?? 50)
            onChanged: value => root.save(value)
        }
    }

    Component {
        id: comboComponent
        ColumnLayout {
            spacing: 4
            StyledText {
                Layout.fillWidth: true
                text: root.label
                textFormat: Text.PlainText
                elide: Text.ElideRight
                color: Appearance.colors.colOnLayer1
            }
            StyledComboBox {
                model: root.prop.options
                textRole: "label"
                currentIndex: root.prop.options.findIndex(option => option.value === String(root.value))
                onActivated: index => root.save(root.prop.options[index].value)
            }
        }
    }

    Component {
        id: textComponent
        RowLayout {
            id: textRow
            readonly property bool isColor: root.prop.type === "color"
            spacing: 8
            StyledText {
                Layout.fillWidth: true
                text: root.label
                textFormat: Text.PlainText
                elide: Text.ElideRight
                color: Appearance.colors.colOnLayer1
            }
            Rectangle {
                visible: textRow.isColor
                implicitWidth: 24
                implicitHeight: 24
                radius: Appearance.rounding.full
                color: textRow.isColor ? root.toHex(root.value) : "transparent"
                border.width: 1
                border.color: Appearance.colors.colOutlineVariant
            }
            ToolbarTextField {
                Layout.fillHeight: false
                implicitWidth: 110
                padding: 7
                colBackground: Appearance.colors.colLayer2
                text: textRow.isColor ? root.toHex(root.value) : (root.value ?? "")
                validator: RegularExpressionValidator {
                    regularExpression: textRow.isColor ? /#[0-9a-fA-F]{6}/ : /.*/
                }
                onEditingFinished: {
                    const newValue = textRow.isColor ? root.fromHex(text) : text;
                    const oldValue = textRow.isColor ? root.fromHex(root.toHex(root.value)) : String(root.value ?? "");
                    if (newValue !== oldValue)
                        root.save(newValue);
                }
            }
        }
    }
}
