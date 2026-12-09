# Working on Collection

Start with an interaction you can describe without naming a function: “Right from disc 1 of this set should take me to the first track of disc 3.” Add a fictional case in [keyboard.test.cjs](tests/keyboard.test.cjs). Assert both the intended effect **and the side effect that must not happen**: moving the queue must not change the selected sleeve or start playback.

Work on a branch. Edit the owning script or layout; for design tokens edit [design.json](skin/design.json) and run `npm run sync-design`. Run `npm run check`, inspect the diff, and commit the source and relevant test together. Do not commit generated `dist/` output, component binaries or library exports.

For a native bug, include the operating system, player and component versions, panel width, focus location, and the exact input sequence. State whether a finding comes from a test host or the actual player. Reproduce on invented records rather than sharing a listening history or a screenshot of a personal library. Note any third-party source and its licence separately.
