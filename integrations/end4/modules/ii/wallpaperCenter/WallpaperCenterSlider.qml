import qs.modules.common
import qs.modules.common.widgets
import QtQuick
import QtQuick.Layouts

/** Label, value and slider. Reports the value once, when it is released. */
ColumnLayout {
    id: root
    property string text
    property string unit: ""
    property real value
    property real from: 0
    property real to: 100
    property real stepSize: 1
    signal changed(value: real)

    spacing: 0

    RowLayout {
        StyledText {
            Layout.fillWidth: true
            text: root.text
            textFormat: Text.PlainText
            elide: Text.ElideRight
            color: Appearance.colors.colOnLayer1
        }
        StyledText {
            text: `${Number(slider.value.toFixed(2))}${root.unit}`
            color: Appearance.colors.colSubtext
        }
    }
    StyledSlider {
        id: slider
        configuration: StyledSlider.Configuration.XS
        from: root.from
        to: root.to
        stepSize: root.stepSize
        value: root.value
        usePercentTooltip: false
        onPressedChanged: {
            if (!pressed && value !== root.value)
                root.changed(value);
        }
    }
}
