    PanelWindow {
        required property var modelData
        WlrLayershell.layer: (GlobalStates.screenLocked && !scaleAnim.running) ? WlrLayer.Overlay : WlrLayer.Bottom
        // WlrLayershell.layer: WlrLayer.Bottom
                opacity: (status === Image.Ready && !bgRoot.wallpaperIsVideo) ? 1 : 0
                        id: scaleAnim
                FadeLoader {
                    shown: Config.options.background.widgets.weather.enable
                }
                FadeLoader {
                    shown: Config.options.background.widgets.clock.enable
                }
    }
