import qs.modules.common
import qs.modules.common.widgets
import QtQuick
import QtQuick.Layouts

/** Label and switch. `checked` follows its binding; `changed` reports clicks. */
RowLayout {
    id: root
    property string text
    property string icon
    property alias checked: toggle.checked
    signal changed(value: bool)

    spacing: 8

    MaterialSymbol {
        visible: root.icon.length > 0
        text: root.icon
        iconSize: Appearance.font.pixelSize.larger
        color: Appearance.colors.colOnLayer1
    }
    StyledText {
        Layout.fillWidth: true
        text: root.text
        textFormat: Text.PlainText
        elide: Text.ElideRight
        color: Appearance.colors.colOnLayer1
    }
    StyledSwitch {
        id: toggle
        onToggled: root.changed(checked)
    }
}
