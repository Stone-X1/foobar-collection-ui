# Scope and provenance

This repository contains the independently designed **Collection skin** and its original test and build tools. The MIT licence covers the code and documents in this repository; it does not license foobar2000, Panels UI, JS Panel, or official third-party example skins. Install runtime dependencies separately if you choose to test in a local player.

| Item | In this project? |
|---|---|
| Collection’s browser, control bar, visual tokens, panel layout and keyboard behavior | Yes. |
| Generic metadata-only grouping | Yes. It is not a copy of a private music catalogue. |
| Official Albums + JS example files, Panels UI and JS Panel binaries or source, fonts and native toolbar replacements | No. |
| Music, album art, artist or library paths, player backups or actual listening history | No. Test records are invented; no audio files are required. |

An earlier development tree still carried an unused upstream palette. This release omits it. The shared drawing and transport code was independently rewritten where its lineage overlapped an earlier layout. The UI uses public host callback and drawing interfaces; interface names, platform key codes and script directives are not a copy of the host.

Runtime references: [foobar2000 for Mac](https://www.foobar2000.org/mac), [Panels UI (Reborn)](https://www.foobar2000.org/components/view/foo_ui_panels), and [JS Panel](https://www.foobar2000.org/components/view/foo_js_panel).
