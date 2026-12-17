# Changelog

All notable changes to Typst Web Extras. Dates are those of each version's release build.

## [0.8.2] — 2026-12-17

### Fixed

- **Autocomplete** (package imports included), **Go to definition** and tooltips work while Battery saver waits for you to stop typing and while the preview is paused. Typst's compiler refuses them without a main file, so it is now given an empty one of its own (only inside the compiler, your project is not touched) instead of none; its results are dropped, so the preview and the problems keep what the document last gave.
- **Go to definition** is no longer greyed out while the preview is paused.

## [0.8.1] — 2026-12-13

### Fixed

- **Go to definition** of a name defined in a package showed the code without any colour when that file had an empty content block (`[]`).
- **Go to definition** is greyed out while the preview is paused, when Typst's compiler cannot answer it.
- Code of a project file is also coloured from typstyle's syntax tree if the compiler returns no colours for it.

## [0.8.0] — 2026-12-13

### Added

- **Go to definition** in the editor context menu (on a name in code or math), answered by Typst's own compiler and shown in a dialog so you keep your place:
  - your own code: the lines around the definition, coloured like the editor, with an **Open file** button;
  - a package: its file, looked up in the packages the document imports, coloured from typstyle's syntax tree with the rules of Typst's highlighter;
  - the standard library: its page of Typst's documentation, with a link to open it in a new tab.
- **Edit → Next problem (F8) / Previous problem (Shift+F8):** steps through the errors and warnings of every file in the project, opening the file when needed.
- **Preview resolution** (a button on the preview's toolbar, right of "Show preview in popup"): Quality, Balanced, Speed or Draft draw the preview at 100, 85, 65 or 50 % of the screen's pixel ratio.
- **Battery saver** (View menu and the resolution menu): Off, On or **When on battery** (follows whether the computer is plugged in). While on:
  - the preview uses its own resolution (Speed unless you choose another);
  - edits are compiled once you stop typing for a second;
  - nothing is compiled while the page is hidden;
  - page pre-loading, the cursor paragraph mark, word highlight and rainbow brackets are off and greyed out, and your own settings come back when it turns off.
- **View → Pause preview:** stops compiling while you write; Resume compiles once with the current text. While paused, "Scroll preview to cursor position" goes to the heading of the cursor's section.
- **Cancel a long compilation:** after 3 seconds of compiler work, a box over the preview offers **Cancel**. It restarts the compiler and leaves the preview paused.
- **Improve panel → Ignore warnings in packages:** package warnings leave the panel, its counts and the badge on its button. Errors are never hidden.
- `CHANGELOG.md`.

### Changed

- **No access to `packages.typst.org` requested any more.** The Typst Universe index is downloaded by the typst.app page itself, as the app does; the extension only looks for changelogs on `raw.githubusercontent.com`.
- **Floating outline:** a click jumps straight to the heading, without the smooth scroll.
- Privacy policy, store listings and README updated.

## [0.7.0] — 2026-12-13

### Added

- **Editor context menu** (right-click in a `.typ` file; View → Editor context menu): options that depend on what is under the pointer, in the style of Typst's menus.
  - Math: block or inline equation, wrap in `frac`, `sqrt`, `vec`, `abs`, `norm` or `lr`, add an `<eq:…>` label, copy as LaTeX.
  - Text: bold, italic, underline, highlight, `#text`, headings 1–4, lists, turn into math.
  - Package imports: package versions and updates.
  - Always: cut, copy, paste, format, show in preview, Add comment.
  - Shift+right-click keeps the browser's menu.
- **Folder colors** on the projects dashboard (right-click a folder): 12 colors, synced with `chrome.storage.sync`.
- **Whole folder names**, centred on the folder and shrunk to fit.
- **View → Folder names and colors** to turn both off.
- New store screenshots.

## [0.6.0] — 2026-12-13

### Added

- **View → Zen mode** (`Shift-Alt-Z`): only the editor and the preview, in full screen.
- **View → Editor extras ›:**
  - Typewriter scrolling;
  - Focus mode;
  - Highlight word under cursor;
  - Show trailing spaces;
  - Indent guides;
  - Rainbow brackets.
- **View → Floating outline:** the document's headings floating over the preview, folded into dashes until hovered.

### Changed

- View menu entries reordered next to the related Typst entries.
- "Preview click jumps to my text" renamed **Preview click skips template code**.
- Smooth page loading now covers previews the app creates later from their first render.

## [0.5.1] — 2026-12-11

### Added

- **View → Smooth page loading in preview:** pages are drawn about one screen before they scroll into view, with a loading placeholder instead of a stale page.
- Long menus scroll on small screens.
- The title bar of Typst installed as an app follows the theme, with no white flash while loading.

### Fixed

- Compact layout no longer leaves the next page blank until you scroll further.
- After reloading the extension with typst.app open, Format and Check package updates ask you to reload the page instead of failing.

### Changed

- New icon and promotional images.

## [0.5.0] — 2026-12-11

### Added

- **View → Show cursor paragraph in preview.**
- **View → Double-click shows it in preview.**
- More reliable "Scroll on type": the preview also follows deletions, replacements, completions and dead-key accents.

## [0.4.0] — 2026-12-10

### Added

- **View → Preview click jumps to my text:** a click on template or package content jumps to your nearest text.

### Changed

- Compact layout fits user and team avatars in the narrow rail on the dashboard.

## [0.3.0] and earlier — 2026-12-10

### Added

- **Edit → Format** with typstyle (WebAssembly, in the browser).
- **Edit → Check package updates…** for `@preview` and `@local` packages, with changelog links and Update selected.
- **Package versions:** compare and download versions.
- **Upload folder or ZIP to the project root**, with a safety copy.
- **View → Compact layout.**

[0.8.2]: https://github.com/ManuelLlorens/typst-web-extras/releases/tag/v0.8.2
[0.8.1]: https://github.com/ManuelLlorens/typst-web-extras/releases/tag/v0.8.1
[0.8.0]: https://github.com/ManuelLlorens/typst-web-extras/releases/tag/v0.8.0
[0.7.0]: https://github.com/ManuelLlorens/typst-web-extras/releases/tag/v0.7.0
[0.6.0]: https://github.com/ManuelLlorens/typst-web-extras/commits/main
[0.5.1]: https://github.com/ManuelLlorens/typst-web-extras/commits/main
[0.5.0]: https://github.com/ManuelLlorens/typst-web-extras/commits/main
[0.4.0]: https://github.com/ManuelLlorens/typst-web-extras/commits/main
[0.3.0]: https://github.com/ManuelLlorens/typst-web-extras/commits/main
