# Collection for foobar2000

Browse records by their sleeves, open an album to move through its discs, or inspect the queue without losing your place on the shelf. Collection is a **skin for foobar2000 on Mac**, not a music player, tagging utility, or component installer.

![Synthetic rendering of the album panel after the selection moves to disc 3](docs/demo/album-disc-navigation.svg)

*Archived public drawing-call example (before the Listening Desk changes), not a foobar2000 screenshot.* On the fictional album **A Winter Page**, Right moves the outline from disc 1 to the first track of disc 3 without playing it. The album deliberately has no artwork. This view excludes the transport, native sliders and window chrome.

## Try the interaction model without a music library

From the repository root on macOS, with Node.js 22 or newer and Python 3:

```sh
env -u SKIN_ROOT npm run check
```

`check` tests the panels and builds the ZIP. Render the SVG separately below. `env -u` unsets `SKIN_ROOT` for one command: otherwise the tests can load another skin while the build packages this checkout and the demo refuses to run.

No npm packages, audio files, or running player are needed. The [keyboard tests](tests/keyboard.test.cjs) send keys to two panels backed by a [fictional library](tests/host.cjs). They exercise these distinctions:

| Where the focus is | Try this | What should happen |
| --- | --- | --- |
| Cover shelf | Right, then Down | Move one sleeve to the right and one row down; don't start playback. |
| Open album | Left or Right | Jump between actual disc labels, even if they're numbered 1, 3 and 10. Up and Down stay within the track list. |
| Selected album track | Q or **Queue track** | Add the selected recording without playing it. A held key does not add twice. |
| Album → Now Playing | Esc | Return to the album, the selected recording and its scroll position. |
| Shelf, then Info | F6, Down, Esc | Scroll the queue, then return to the same selected sleeve. |
| Transport | Press Previous, release over Next | Neither command fires: a click must end on the button where it began. |

**Queue support:** Info (F6) can show the queue with `GetPlaybackQueueHandles` alone. If the host cannot read it, Info shows **Queue unavailable**, not an empty list. Q and **Queue track** also need `AddItemToPlaybackQueue`; the panel checks the queue before it attempts a write. “Added to queue” requires an observed increase for that recording; “Check queue in Info” means the request was not confirmed and is not automatically retried. Physical key handling and native queue timing have not been verified for this candidate.

To render the same fictional scene against the current checkout:

```sh
env -u SKIN_ROOT node tools/render-demo.cjs > ../collection-album-demo.svg
```

The recorder presses Right, checks the selected disc and verifies that navigation did not play or write anything. It translates the resulting JS panel drawing calls to SVG; font measurement, clipping and rasterisation are approximations. No native screenshot is included, and the fixture cannot establish real focus, input-method or accessibility behaviour.

## Try the skin in a separate player setup

1. Install [foobar2000 for Mac](https://www.foobar2000.org/mac) and compatible releases of [Panels UI (Reborn)](https://www.foobar2000.org/components/view/foo_ui_panels) and [JS Panel](https://www.foobar2000.org/components/view/foo_js_panel). The repository does not redistribute any of them.
2. Unzip `dist/Collection-0.1.0-skin.zip`. Keep its **Collection - 0.1.0** folder intact. It contains the layout, its two panel scripts, their shared libraries, and the licence. The ZIP is not a .fb2k-component file.
3. In a test setup, choose **Panels UI (reborn)** under **Preferences → Display** and restart the player, or add **Panels UI** as a layout element if you want to keep the Default UI.
4. Place the extracted folder next to the other skins, not over one of them. In **Preferences → Display → Panels UI (reborn)**, choose the folder containing the skins, select **Collection - 0.1.0**, and choose [main.txt](skin/main.txt) as the main script. The component reads the [panel configuration](skin/foo_ui_panels.ini) beside it.
5. To switch back, choose the previous skin in **View → Panels UI → Skin**. These steps follow the [component author's macOS instructions](https://github.com/santiagorod92/foo_ui_panels); the public skin's own automated tests do not perform a fresh native installation.

Collection groups records by artist, album title, date and edition metadata. Two releases identical in all those fields can appear as one. Installing this source skin does **not** rewrite tags or supply private per-album grouping rules.

## Change one part

- **Layout and native controls:** [main.txt](skin/main.txt) positions the browser, transport, seek and volume controls. [foo_ui_panels.ini](skin/foo_ui_panels.ini) contains native fallback colours.
- **Palette and typography:** edit [design.json](skin/design.json), then run `npm run sync-design` to regenerate the JS tokens.
- **Library, discs and queue:** [browser.js](skin/js/browser.js). **Current track and transport:** [now_playing.js](skin/js/now_playing.js).

Run `env -u SKIN_ROOT npm run check` before submitting changes. The build emits a reproducible ZIP and [per-file hashes](tools/build.py) in `dist/build-receipt.json`. See [Contributing](CONTRIBUTING.md), the [changelog](CHANGELOG.md) and [provenance](PROVENANCE.md). The original skin and tools are [MIT licensed](LICENSE); third-party components retain their own terms.
